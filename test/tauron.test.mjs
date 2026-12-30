// Odczyt pliku z eLicznika Taurona: dekodowanie, rozpoznanie, sprawdzenia, usunięcie kolumn
// i bezpiecznik. Dane wyłącznie z generatora.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { dekoduj, podzielNaLinie, LIMIT_BAJTOW } from "../app/lib/dekodowanie.js";
import { czytajTauron, LIMIT_WIERSZY, NAGLOWEK_BEZ_NUMEROW } from "../app/lib/tauron.js";
import { sprawdzBezpiecznik } from "../app/lib/bezpiecznik.js";
import { generuj, PPE_FIKCYJNE, PLATNICY_FIKCYJNI, SERIE_DODATKOWE, SERIE_BIERNE } from "../narzedzia/generator.mjs";

const WZORZEC_N1 = readFileSync(fileURLToPath(new URL("wzorce/n1_wyjscie.csv", import.meta.url)));
const N1 = { od: "2025-06-06", do: "2025-06-07", taryfa: "G13", ziarno: 1 };
const DZIEN = { od: "2025-02-03", do: "2025-02-03", ziarno: 1 };

const utf8 = (t) => new TextEncoder().encode(t);

function czytaj(bajty) {
  const d = dekoduj(bajty);
  if (!d.ok) return d;
  const w = czytajTauron(d.tekst);
  return w.ok ? { ...w, kodowanie: d.kodowanie } : w;
}

// Numer linii (od 1) pierwszej linii pliku surowego z daną serią i znacznikiem.
function liniaZ(bajty, znacznik, seria) {
  const linie = new TextDecoder("iso-8859-2").decode(bajty).split("\r\n");
  return linie.findIndex((l) => l.includes(`;${seria};${znacznik};`)) + 1;
}

test("N1: plik surowy ISO-8859-2, CRLF, 2 doby G13 daje plik wzorcowy co do bajtu", () => {
  const w = czytaj(generuj(N1).surowy);
  assert.equal(w.ok, true);
  assert.equal(w.wariant, "surowy");
  assert.equal(w.kodowanie, "iso-8859-2");
  assert.deepEqual(Buffer.from(utf8(w.wynik)), WZORZEC_N1);
  assert.deepEqual(w.identyfikatory, { platnik: PLATNICY_FIKCYJNI[0], ppe: `PPE:${PPE_FIKCYJNE[0]}` });
  assert.deepEqual(w.usunieteKolumny, ["Nr platnika", "Nr punktu poboru energii"]);
  assert.equal(w.wierszeDanych, 96);
  assert.equal(w.pierwszyZnacznik, "2025-06-06 01:00");
  assert.equal(w.ostatniZnacznik, "2025-06-08 00:00");
  assert.deepEqual(w.uwagi, []);
});

test("N2: plik bez numerów UTF-8, LF wychodzi bez zmian i bez identyfikatorów", () => {
  const wejscie = generuj(N1).bezNumerow;
  const w = czytaj(wejscie);
  assert.equal(w.ok, true);
  assert.equal(w.wariant, "bez_numerow");
  assert.equal(w.kodowanie, "utf-8");
  assert.deepEqual(utf8(w.wynik), wejscie);
  assert.equal(w.identyfikatory, null);
  assert.deepEqual(w.usunieteKolumny, []);
});

test("N3: plik z BOM UTF-8 i plik surowy w UTF-8 dają ten sam wynik co N1", () => {
  const bom = czytaj(generuj({ ...N1, kodowanie: "utf-8-bom" }).surowy);
  const bezBom = czytaj(generuj({ ...N1, kodowanie: "utf-8" }).surowy);
  const lf = czytaj(generuj({ ...N1, kodowanie: "utf-8", koniecLinii: "\n" }).surowy);
  assert.equal(bom.kodowanie, "utf-8-bom");
  assert.equal(bezBom.kodowanie, "utf-8");
  for (const w of [bom, bezBom, lf]) assert.deepEqual(Buffer.from(utf8(w.wynik)), WZORZEC_N1);
  const bezNumerowBom = new Uint8Array([0xef, 0xbb, 0xbf, ...generuj(N1).bezNumerow]);
  assert.deepEqual(Buffer.from(utf8(czytaj(bezNumerowBom).wynik)), WZORZEC_N1);
});

// eLicznik zapisuje pliki w ISO-8859-2: „ś” to bajt B6, „ł” to B3. W Windows-1250 „ś” to 9C,
// a B6 to znak akapitu. Bajty podane wprost, bez tablicy kodowania z generatora.
function plikZBajtami(bajtS) {
  const ascii = (t) => [...t].map((z) => z.charCodeAt(0));
  const linie = [
    ascii("Rodzaj energii;Data i godzina;Strefa;Wartosc[kWh/kvar];Kompletnosc[%]"),
    [...ascii("energia bierna pojemno"), bajtS, ...ascii("ciowa pobrana;2025-06-06 01:00;Reszta dnia;0,012;100,00")],
    [...ascii("energia czynna oddana netto;2025-06-06 01:00;Szczyt popo"), 0xb3, ...ascii("udniowy;0,000;100,00")],
    ascii("energia czynna pobrana netto;2025-06-06 01:00;Reszta dnia;0,315;100,00"),
  ];
  return new Uint8Array(linie.flatMap((l) => [...l, 0x0d, 0x0a]));
}

test("kodowanie eLicznika ISO-8859-2: „ś” jako bajt B6 daje znaną serię, którą narzędzie usuwa z wyniku", () => {
  const w = czytaj(plikZBajtami(0xb6));
  assert.equal(w.ok, true, JSON.stringify(w));
  assert.equal(w.kodowanie, "iso-8859-2");
  assert.deepEqual(w.uwagi, []);
  assert.deepEqual(w.usunieteSerie, ["energia bierna pojemnościowa pobrana"]);
  assert.ok(!w.wynik.includes("bierna"));
  assert.ok(w.wynik.includes(";Szczyt popołudniowy;"));
});

test("ten sam plik z bajtem 9C (Windows-1250, np. po zapisie w arkuszu) dostaje blad_seria", () => {
  assert.deepEqual(czytaj(plikZBajtami(0x9c)), { ok: false, kod: "blad_seria", wiersz: 2 });
});

test("N4: BOM UTF-16 LE i BE odrzucony przed dekodowaniem", () => {
  for (const bom of [[0xff, 0xfe], [0xfe, 0xff]]) {
    assert.deepEqual(dekoduj(new Uint8Array([...bom, 0x52, 0x00, 0x6f, 0x00])), { ok: false, kod: "blad_kodowanie" });
  }
});

test("N32: pliki arkusza .xlsx i .xls (także .ods) dostają blad_arkusz", () => {
  const xlsx = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]);
  const xls = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  assert.deepEqual(dekoduj(xlsx), { ok: false, kod: "blad_arkusz" });
  assert.deepEqual(dekoduj(xls), { ok: false, kod: "blad_arkusz" });
});

test("inny plik binarny: blad_nieznany; plik za duży: blad_za_duzy", () => {
  assert.deepEqual(dekoduj(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01])), { ok: false, kod: "blad_nieznany" });
  assert.deepEqual(dekoduj(new Uint8Array(LIMIT_BAJTOW + 1)), { ok: false, kod: "blad_za_duzy" });
  assert.equal(LIMIT_BAJTOW, 10 * 1024 * 1024);
});

test("N33: nagłówek innego operatora i inny raport z eLicznika", () => {
  assert.deepEqual(czytaj(utf8("Data;Godzina;Zużycie [kWh]\n2025-01-01;01:00;0,5\n")), { ok: false, kod: "blad_inny_operator" });
  assert.deepEqual(czytaj(utf8("Data,Wartość\n2025-01-01,1\n")), { ok: false, kod: "blad_inny_operator" });
  assert.deepEqual(
    czytaj(utf8("Rodzaj energii;Data;Wartosc[kWh/kvar]\nenergia czynna pobrana netto;2025-01-01;1,000\n")),
    { ok: false, kod: "blad_naglowek" },
  );
});

test("końce linii: LF poprzedzony dowolną liczbą CR (plik po przejściu przez pocztę ma \\r\\r\\n)", () => {
  const crlf = generuj(N1).surowy;
  const tekst = new TextDecoder("iso-8859-2").decode(crlf);
  const wzor = czytajTauron(tekst);
  assert.equal(wzor.ok, true);
  assert.deepEqual(Buffer.from(utf8(wzor.wynik)), WZORZEC_N1);
  for (const koniec of ["\n", "\r\r\n", "\r\r\r\n"]) {
    const w = czytajTauron(tekst.replaceAll("\r\n", koniec));
    assert.equal(w.ok, true, JSON.stringify(koniec));
    assert.equal(w.wynik, wzor.wynik, JSON.stringify(koniec));
    assert.equal(w.wierszeDanych, wzor.wierszeDanych);
  }
  // Numer wiersza w komunikacie liczy linie tak samo przy każdym końcu linii.
  const linie = tekst.split("\r\n");
  linie[5] = `${linie[5]};x`;
  for (const koniec of ["\r\n", "\r\r\n"]) {
    assert.deepEqual(czytajTauron(linie.join(koniec)), { ok: false, kod: "blad_wiersz", wiersz: 6 }, JSON.stringify(koniec));
  }
});

test("pusty plik: zero bajtów albo same puste linie dają blad_nieznany", () => {
  assert.deepEqual(czytaj(new Uint8Array(0)), { ok: false, kod: "blad_nieznany" });
  assert.deepEqual(czytaj(utf8("\n\r\n   \n\t\n")), { ok: false, kod: "blad_nieznany" });
  assert.deepEqual(czytaj(new Uint8Array([0xef, 0xbb, 0xbf])), { ok: false, kod: "blad_nieznany" }, "sam znacznik BOM");
});

test("N5: drugi PPE w środku pliku to blokada blad_wiele_ppe", () => {
  assert.deepEqual(czytaj(generuj({ ...DZIEN, drugiPpe: true }).surowy), { ok: false, kod: "blad_wiele_ppe", blokada: true });
  const linie = new TextDecoder("iso-8859-2").decode(generuj(DZIEN).surowy).split("\r\n");
  const ostatni = linie.length - 2; // po ostatnim CRLF zostaje pusty element
  assert.match(linie[ostatni], /^10000001;/);
  linie[ostatni] = linie[ostatni].replace(/^10000001;/, `${PLATNICY_FIKCYJNI[1]};`);
  assert.deepEqual(czytaj(utf8(linie.join("\r\n"))), { ok: false, kod: "blad_wiele_ppe", blokada: true });
});

test("N7: PPE w kolumnie Strefa, słowo PPE, ciąg 12 cyfr, adres e-mail: każdy osobno blokuje z numerem wiersza", () => {
  const z = "2025-02-03 05:00";
  const przypadki = {
    "PPE w Strefa": { ppeWStrefie: { znacznik: z, seria: "pobor" } },
    "same cyfry PPE bez przedrostka w Strefa": { podmien: [{ znacznik: z, seria: "pobor", pole: "strefa", tekst: PPE_FIKCYJNE[0] }] },
    "słowo PPE": { podmien: [{ znacznik: z, seria: "pobor", pole: "strefa", tekst: "Reszta dnia PPE" }] },
    "słowo ppe małymi literami": { podmien: [{ znacznik: z, seria: "pobor", pole: "strefa", tekst: "nr ppe" }] },
    "ciąg 12 cyfr": { podmien: [{ znacznik: z, seria: "pobor", pole: "strefa", tekst: "7".repeat(12) }] },
    "adres e-mail": { podmien: [{ znacznik: z, seria: "pobor", pole: "strefa", tekst: ["jan", "example.invalid"].join("@") }] },
    // Ciąg udający PPE składany z części, żeby nie stał w kodzie jako 18 cyfr. Cyfra kontrolna
    // GS1 jest celowo błędna (poprawna byłaby 9, a jest 5), więc to nie jest numer żadnego punktu.
    "PPE GS1 ze spacjami": { podmien: [{ znacznik: z, seria: "pobor", pole: "strefa", tekst: ["590", "1234", "5678", "9012", "345"].join(" ") }] },
    "PPE GS1 z myślnikami": { podmien: [{ znacznik: z, seria: "pobor", pole: "strefa", tekst: ["590", "1234", "5678", "9012", "345"].join("-") }] },
  };
  for (const [nazwa, opcje] of Object.entries(przypadki)) {
    const bajty = generuj({ ...DZIEN, ...opcje }).surowy;
    const linia = liniaZ(bajty, z, "energia czynna pobrana netto");
    assert.ok(linia > 1);
    assert.deepEqual(czytaj(bajty), { ok: false, kod: "blad_bezpiecznik", wiersz: linia, blokada: true }, nazwa);
  }
});

test("reguła 6: numer zapisany z odstępami albo kropkami w innym polu blokuje", () => {
  const z = "2025-02-03 05:00";
  const wStrefie = (tekst) => generuj({ ...DZIEN, podmien: [{ znacznik: z, seria: "pobor", pole: "strefa", tekst }] }).surowy;
  const przypadki = {
    "numer płatnika z odstępami": PLATNICY_FIKCYJNI[0].match(/.{2}/g).join(" "),
    "PPE z kropkami co cztery cyfry": PPE_FIKCYJNE[0].match(/.{1,4}/g).join("."),
    "12 cyfr w grupach po cztery": ["7777", "7777", "7777"].join(" "),
    "numer płatnika z ukośnikami": PLATNICY_FIKCYJNI[0].match(/.{4}/g).join("/"),
  };
  for (const [nazwa, tekst] of Object.entries(przypadki)) {
    const bajty = wStrefie(tekst);
    const linia = liniaZ(bajty, z, "energia czynna pobrana netto");
    assert.deepEqual(czytaj(bajty), { ok: false, kod: "blad_bezpiecznik", wiersz: linia, blokada: true }, nazwa);
  }
});

test("reguła 6: zwykłe pliki z generatora nadal przechodzą", () => {
  for (const opcje of [
    { od: "2025-01-01", do: "2025-12-31", ziarno: 21 },
    { od: "2024-01-01", do: "2024-12-31", ziarno: 22, bierna: true },
    { od: "2025-01-01", do: "2025-03-31", ziarno: 23, ppe: PPE_FIKCYJNE[1], platnik: PLATNICY_FIKCYJNI[1] },
  ]) {
    assert.equal(czytaj(generuj(opcje).surowy).ok, true, JSON.stringify(opcje));
  }
});

test("same cyfry PPE w kolumnie wartości: plik odrzucony wcześniej, nie trafia do ZIP-a", () => {
  const bajty = generuj({ ...DZIEN, podmien: [{ znacznik: "2025-02-03 05:00", seria: "pobor", pole: "wartosc", tekst: PPE_FIKCYJNE[0] }] }).surowy;
  assert.equal(czytaj(bajty).kod, "blad_wartosc");
});

test("bezpiecznik: reguły osobno, w tym usunięte wartości od 6 znaków i granice słowa PPE", () => {
  const linie = (...t) => t.map((tekst, i) => ({ tekst, linia: i + 1 }));
  assert.equal(sprawdzBezpiecznik(linie("a;b", "c;d"), []), null);
  assert.deepEqual(sprawdzBezpiecznik(linie("a;b", "x;10000001;y"), ["10000001"]), { linia: 2 });
  assert.equal(sprawdzBezpiecznik(linie("a;12345;b"), ["12345"]), null, "wartość krótsza niż 6 znaków nie jest szukana");
  // Kolumna PPE ma postać "PPE:" i cyfry. Same cyfry bez przedrostka, które przeciekły do innej
  // kolumny, też są szukane, nawet gdy są za krótkie dla reguły 12 cyfr i wzorca GS1.
  assert.deepEqual(sprawdzBezpiecznik(linie("a;b", `x;${PLATNICY_FIKCYJNI[1]};y`), [`PPE:${PLATNICY_FIKCYJNI[1]}`]), { linia: 2 });
  assert.deepEqual(sprawdzBezpiecznik(linie(`x;${PPE_FIKCYJNE[0]};y`), [`PPE:${PPE_FIKCYJNE[0]}`]), { linia: 1 });
  assert.deepEqual(sprawdzBezpiecznik(linie("strefa PPE;1"), []), { linia: 1 });
  assert.deepEqual(sprawdzBezpiecznik(linie("strefa (ppe);1"), []), { linia: 1 });
  assert.equal(sprawdzBezpiecznik(linie("PPEX;1", "PPEŁ;1", "APPE;1"), []), null);
  assert.deepEqual(sprawdzBezpiecznik(linie("1;2", `a;${"1".repeat(13)};b`), []), { linia: 2 });
  assert.equal(sprawdzBezpiecznik(linie(`a;${"1".repeat(11)};b`), []), null, "11 cyfr nie blokuje");
  assert.deepEqual(sprawdzBezpiecznik(linie(`x;${["a.b", "example.invalid"].join("@")}`), []), { linia: 1 });
  assert.equal(sprawdzBezpiecznik(linie("x;a@b;c"), []), null);
});

test("bezpiecznik, reguła 6: cyfry w każdym polu poza znacznikiem", () => {
  const linie = (...t) => t.map((tekst, i) => ({ tekst, linia: i + 1 }));
  const opcje = { poleZnacznika: 1 };
  // Znacznik daje 12 cyfr i mógłby przypadkiem zawierać usunięty numer, więc jest pominięty.
  // Usunięta wartość w tym teście to cyfry samego znacznika od miesiąca do godziny.
  const cyfryZnacznika = "2025-06-06 01:00".slice(5).replace(/\D/g, "");
  assert.equal(sprawdzBezpiecznik(linie("seria;2025-06-06 01:00;Reszta dnia;0,500;100,00"), [cyfryZnacznika], opcje), null);
  assert.deepEqual(
    sprawdzBezpiecznik(linie("seria;2025-06-06 01:00;06.06.01.00;0,500;100,00"), [cyfryZnacznika], opcje),
    { linia: 1 },
    "te same cyfry w polu strefy blokują",
  );
  assert.deepEqual(sprawdzBezpiecznik(linie("a;b", "s;2025-01-01 01:00;12-34-56;1,000;100,00"), ["PPE:123456"], opcje), { linia: 2 });
  assert.equal(sprawdzBezpiecznik(linie("s;2025-01-01 01:00;12-34-5;1,000;100,00"), ["PPE:123456"], opcje), null, "5 cyfr to za mało");
  assert.deepEqual(sprawdzBezpiecznik(linie("s;2025-01-01 01:00;1.2.3.4.5.6.7.8.9.0.1.2;1,000;100,00"), [], opcje), { linia: 1 });
  assert.equal(sprawdzBezpiecznik(linie("s;2025-01-01 01:00;1.2.3.4.5.6.7.8.9.0.1;1,000;100,00"), [], opcje), null);
});

test("bezpiecznik bez reguły 6 (pliki JSON): reguły 1–5 działają, cyfry rozdzielone znakami nie", () => {
  const linie = (...t) => t.map((tekst, i) => ({ tekst, linia: i + 1 }));
  const bez6 = { regula6: false };
  assert.deepEqual(sprawdzBezpiecznik(linie('{', `  "nazwa": "x ${PLATNICY_FIKCYJNI[0]}"`), [PLATNICY_FIKCYJNI[0]], bez6), { linia: 2 }, "reguła 1");
  assert.deepEqual(sprawdzBezpiecznik(linie(`"a": "${"1".repeat(12)}"`), [], bez6), { linia: 1 }, "reguła 2");
  assert.deepEqual(sprawdzBezpiecznik(linie('"nazwa": "Opłata PPE"'), [], bez6), { linia: 1 }, "reguła 3");
  assert.deepEqual(sprawdzBezpiecznik(linie(`"a": "${["590", "1234", "5678", "9012", "345"].join(" ")}"`), [], bez6), { linia: 1 }, "reguła 4");
  assert.deepEqual(sprawdzBezpiecznik(linie(`"a": "${["jan", "example.invalid"].join("@")}"`), [], bez6), { linia: 1 }, "reguła 5");
  assert.equal(sprawdzBezpiecznik(linie('"ppe_porownane": true,'), [], bez6), null, "klucz z podkreśleniem to nie słowo PPE");
  assert.equal(sprawdzBezpiecznik(linie('"okres_od": "2025-06-01", "okres_do": "2025-06-30"'), [], bez6), null);
  assert.deepEqual(sprawdzBezpiecznik(linie('"a": "2025-06-01", "b": "2025-06-30"'), []), { linia: 1 }, "z regułą 6 te same daty dałyby trafienie");
});

test("wiersz z inną liczbą kolumn: blad_wiersz z numerem linii pliku", () => {
  const tekst = new TextDecoder().decode(generuj({ ...DZIEN, kodowanie: "utf-8", koniecLinii: "\n" }).surowy).split("\n");
  tekst[5] += ";nadmiar";
  assert.deepEqual(czytajTauron(tekst.join("\n")), { ok: false, kod: "blad_wiersz", wiersz: 6 });
});

test("puste linie są pomijane, a numer wiersza to numer linii w pliku", () => {
  const linie = new TextDecoder().decode(generuj({ ...DZIEN, kodowanie: "utf-8", koniecLinii: "\n" }).surowy).split("\n");
  linie.splice(3, 0, "", "  ");
  const w = czytajTauron(linie.join("\n"));
  assert.equal(w.ok, true);
  assert.equal(w.wierszeDanych, 48);
  linie[10] = linie[10].replace(/;\d+,\d{3};/, ";1.5;");
  assert.deepEqual(czytajTauron(linie.join("\n")), { ok: false, kod: "blad_wartosc", wiersz: 11 });
});

test("błędy wartości, znacznika i serii", () => {
  const z = "2025-02-03 05:00";
  const przypadek = (pole, tekstPola, seria = "pobor") =>
    czytaj(generuj({ ...DZIEN, podmien: [{ znacznik: z, seria, pole, tekst: tekstPola }] }).surowy);
  for (const zla of ["1.500", "1,5000", "-1,000", "1000,000", "1000", "", "1,"]) {
    assert.equal(przypadek("wartosc", zla).kod, "blad_wartosc", zla);
  }
  assert.equal(przypadek("wartosc", "1").ok, true, "wartość bez części dziesiętnej jest dozwolona");
  assert.equal(przypadek("wartosc", "999,5").ok, true);
  assert.equal(przypadek("wartosc", "999,999").ok, true, "najwyżej trzy cyfry przed przecinkiem");
  assert.equal(przypadek("kompletnosc", "abc").kod, "blad_wartosc");
  for (const zla of ["100,01", "100,5", "150", "999,99"]) {
    assert.equal(przypadek("kompletnosc", zla).kod, "blad_wartosc", `kompletność ${zla} powyżej 100`);
  }
  for (const dobra of ["100", "100,00", "0", "0,00", "87,5"]) assert.equal(przypadek("kompletnosc", dobra).ok, true, dobra);
  assert.equal(przypadek("znacznik", "2025-02-03 05:15").kod, "blad_nie_godzinowe");
  assert.equal(przypadek("znacznik", "2025-02-30 05:00").kod, "blad_data");
  assert.equal(przypadek("znacznik", "03.02.2025 05:00").kod, "blad_data");
  assert.equal(przypadek("znacznik", "2009-12-31 05:00").kod, "blad_data", "rok przed 2010");
  assert.equal(przypadek("znacznik", "2100-01-01 05:00").kod, "blad_data", "rok po 2099");
  assert.equal(przypadek("znacznik", "1970-01-01 05:00").kod, "blad_data");
  assert.equal(przypadek("seria", "energia czynna inna").kod, "blad_seria");
  for (const nazwa of SERIE_DODATKOWE) assert.equal(przypadek("seria", nazwa).ok, true, `${nazwa}: seria z eLicznika nie jest błędem`);
});

test("nazwa serii: dokładnie jedna z sześciu nazw z eLicznika, każda inna to blad_seria z numerem wiersza", () => {
  const z = "2025-02-03 05:00";
  const bajty = (nazwa) => generuj({ ...DZIEN, podmien: [{ znacznik: z, seria: "pobor", pole: "seria", tekst: nazwa }] }).surowy;
  for (const nazwa of [
    "energia bierna pobrana",
    "energia bierna indukcyjna pobrana Jan Kowalski",
    "energia bierna indukcyjna pobrana 000 000 000",
    "energia bierna",
    "energia czynna pobrana Jan Kowalski",
    "energia czynna oddana netto 000 000 000",
    "Energia czynna pobrana",
    "Energia czynna pobrana netto",
    "energia czynna pobrana netto ",
  ]) {
    const b = bajty(nazwa);
    const linia = new TextDecoder("iso-8859-2").decode(b).split("\r\n").findIndex((l) => l.includes(`;${nazwa};${z};`)) + 1;
    assert.ok(linia > 1, nazwa);
    assert.deepEqual(czytaj(b), { ok: false, kod: "blad_seria", wiersz: linia }, nazwa);
  }
});

test("kolumna strefy: litera na początku, dalej litery, cyfry (najwyżej 2), pojedyncze spacje i myślniki, 2–40 znaków; inaczej blad_strefa", () => {
  const z = "2025-02-03 05:00";
  const strefa = (tekst) => generuj({ ...DZIEN, podmien: [{ znacznik: z, seria: "pobor", pole: "strefa", tekst }] }).surowy;
  const przypadki = {
    "imię z adresem": "Jan Kowalski ul. Polna 5",
    "znak równości na początku (formuła arkusza)": "=SUMA",
    "myślnik na początku": "-noc",
    "trzy cyfry": "Strefa 123",
    "cyfry w dwóch miejscach, razem trzy": "S1 strefa 23",
    "spacja na końcu": "Reszta dnia ",
    "numer telefonu z odstępami (same zera, taki nie istnieje)": "000 000 000",
    "11 cyfr": "1".repeat(11),
    "8 cyfr innych niż numer płatnika w pliku": PLATNICY_FIKCYJNI[1],
    "podwójna spacja": "Reszta  dnia",
    "spacja na początku": " Reszta dnia",
    "jeden znak": "A",
    "41 liter": "a".repeat(41),
    "znak spoza liter": "Reszta_dnia",
    "twarda spacja": "Reszta\u00a0dnia",
  };
  for (const [nazwa, tekst] of Object.entries(przypadki)) {
    const b = strefa(tekst);
    const linia = liniaZ(b, z, "energia czynna pobrana netto");
    assert.deepEqual(czytaj(b), { ok: false, kod: "blad_strefa", wiersz: linia }, nazwa);
  }
  for (const dobra of ["Reszta dnia", "Szczyt przedpołudniowy", "ab", "a".repeat(40), "Strefa nocna", "Strefa 1", "T1", "Pozaszczyt - noc", "Strefa 12", "G12w-dzien"]) {
    assert.equal(czytaj(strefa(dobra)).ok, true, dobra);
  }
});

test("kolumna strefy: najwyżej 8 różnych etykiet w pliku; dziewiąta to blad_strefa w jej wierszu", () => {
  const nazwy = ["Alfa", "Beta", "Gamma", "Delta", "Epsilon", "Zeta"];
  // Plik G13 ma już 3 etykiety; 5 nowych daje 8, szósta nowa to dziewiąta etykieta w pliku.
  const podmien = (ile) => nazwy.slice(0, ile).map((tekst, i) => ({ znacznik: `2025-02-03 0${i + 1}:00`, seria: "pobor", pole: "strefa", tekst }));
  assert.equal(czytaj(generuj({ ...DZIEN, podmien: podmien(5) }).surowy).ok, true, "8 etykiet");
  const b = generuj({ ...DZIEN, podmien: podmien(6) }).surowy;
  const linia = liniaZ(b, "2025-02-03 06:00", "energia czynna pobrana netto");
  assert.deepEqual(czytaj(b), { ok: false, kod: "blad_strefa", wiersz: linia });
});

test("brak jednej z serii czynnych: blad_brak_serii", () => {
  const linie = new TextDecoder().decode(generuj({ ...DZIEN, kodowanie: "utf-8", koniecLinii: "\n" }).surowy).split("\n");
  const bezPoboru = linie.filter((l) => !l.includes("pobrana")).join("\n");
  assert.deepEqual(czytajTauron(bezPoboru), { ok: false, kod: "blad_brak_serii" });
});

// Wszystkie 16 kombinacji serii dodatkowych (od 0 do 4 spośród czterech nazw z eLicznika).
const KOMBINACJE = Array.from({ length: 16 }, (_, maska) => SERIE_DODATKOWE.filter((_, i) => maska & (1 << i)));

test("N36: każda kombinacja serii dodatkowych przy obu seriach „netto”: przyjęte, wynik jak dla samych serii „netto”, usunięte serie z listą", () => {
  const baza = czytaj(generuj(DZIEN).surowy);
  assert.equal(baza.ok, true);
  assert.deepEqual(baza.usunieteSerie, []);
  assert.equal(KOMBINACJE.length, 16);
  for (const dodatkowe of KOMBINACJE) {
    const w = czytaj(generuj({ ...DZIEN, dodatkowe }).surowy);
    const opis = JSON.stringify(dodatkowe);
    assert.equal(w.ok, true, opis);
    assert.equal(w.wynik, baza.wynik, `wynik bajt w bajt jak dla samych serii „netto”: ${opis}`);
    assert.equal(w.wierszeDanych, baza.wierszeDanych, opis);
    // Numery linii pliku wejściowego różnią się (bloki serii dodatkowych stoją przed seriami „netto”).
    const bezLinii = (wiersze) => wiersze.map(({ linia, ...reszta }) => reszta);
    assert.deepEqual(bezLinii(w.wiersze), bezLinii(baza.wiersze), `wiersze do kontroli i zakresu tylko z serii „netto”: ${opis}`);
    assert.deepEqual(w.uwagi, baza.uwagi, opis);
    assert.deepEqual([w.pierwszyZnacznik, w.ostatniZnacznik, w.pierwszyPorzadek, w.ostatniPorzadek], [baza.pierwszyZnacznik, baza.ostatniZnacznik, baza.pierwszyPorzadek, baza.ostatniPorzadek], opis);
    assert.deepEqual(w.usunieteSerie, dodatkowe, `usunięte serie w kolejności alfabetycznej: ${opis}`);
    assert.deepEqual(w.usunieteWartosci, baza.usunieteWartosci, opis);
    assert.equal(w.wynik.includes("bierna"), false, opis);
  }
});

test("N36: wynik nie zależy od kolejności bloków ani od wariantu pliku; wynik zawsze ma tylko dwie serie „netto”", () => {
  const wszystkie = { ...DZIEN, dodatkowe: SERIE_DODATKOWE };
  const z = czytaj(generuj(wszystkie).bezNumerow);
  assert.equal(z.ok, true);
  assert.equal(z.wariant, "bez_numerow");
  assert.deepEqual(z.usunieteSerie, SERIE_DODATKOWE);
  assert.deepEqual(z.usunieteKolumny, []);
  const serie = new Set(z.wynik.split("\n").slice(1, -1).map((l) => l.split(";")[0]));
  assert.deepEqual([...serie].sort(), ["energia czynna oddana netto", "energia czynna pobrana netto"]);
  // Bloki w odwrotnej kolejności: ten sam wynik i ta sama lista (alfabetycznie, nie według pliku).
  const linie = new TextDecoder().decode(generuj({ ...wszystkie, kodowanie: "utf-8", koniecLinii: "\n" }).surowy).split("\n");
  const bloki = Map.groupBy(linie.slice(1, -1), (l) => l.split(";")[2]);
  const odwrocone = [linie[0], ...[...bloki.values()].reverse().flat(), ""].join("\n");
  const o = czytajTauron(odwrocone);
  assert.equal(o.ok, true);
  assert.deepEqual(o.usunieteSerie, SERIE_DODATKOWE);
});

test("N36: rok z sześcioma seriami (52 704 wiersze w roku przestępnym) mieści się w limicie wierszy", () => {
  const rok = generuj({ od: "2024-01-01", do: "2024-12-31", ziarno: 5, dodatkowe: SERIE_DODATKOWE });
  const baza = generuj({ od: "2024-01-01", do: "2024-12-31", ziarno: 5 });
  const w = czytaj(rok.surowy);
  assert.equal(w.ok, true, JSON.stringify(w));
  assert.equal(w.wierszeDanych, 17568);
  assert.equal(w.wynik, czytaj(baza.surowy).wynik);
  assert.ok(new TextDecoder("iso-8859-2").decode(rok.surowy).split("\r\n").length - 2 === 52704, "plik wejściowy ma 52 704 wiersze danych");
});

test("N37: brak jednej serii „netto” przy seriach dodatkowych: blad_serie_mieszane; brak obu: plik przed zbilansowaniem", () => {
  const linie = new TextDecoder().decode(generuj({ ...DZIEN, dodatkowe: SERIE_DODATKOWE, kodowanie: "utf-8", koniecLinii: "\n" }).surowy).split("\n");
  const bez = (nazwy) => linie.filter((l) => !nazwy.some((n) => l.includes(`;${n};`))).join("\n");
  const POBOR = "energia czynna pobrana netto";
  const ODDANIE = "energia czynna oddana netto";
  // Druga energia jest w pliku, tylko bez zbilansowania.
  for (const [nazwy, opis] of [[[POBOR], "bez pobranej netto"], [[ODDANIE], "bez oddanej netto"]]) {
    assert.deepEqual(czytajTauron(bez(nazwy)), { ok: false, kod: "blad_serie_mieszane" }, opis);
  }
  // Drugiej energii nie ma w żadnej postaci.
  assert.deepEqual(czytajTauron(bez([POBOR, "energia czynna pobrana"])), { ok: false, kod: "blad_brak_serii" });
  assert.deepEqual(czytajTauron(bez([ODDANIE, "energia czynna oddana"])), { ok: false, kod: "blad_brak_serii" });
  // Bez obu serii „netto”, z kompletem bez zbilansowania: przyjęty (szczegóły w przed-bilansem.test.mjs).
  for (const nazwy of [[POBOR, ODDANIE], [POBOR, ODDANIE, ...SERIE_BIERNE]]) {
    const w = czytajTauron(bez(nazwy));
    assert.deepEqual([w.ok, w.przedBilansem], [true, true]);
  }
});

test("N38: obie serie „netto” i seria o nieznanej nazwie przy seriach dodatkowych: blad_seria z numerem wiersza", () => {
  const z = "2025-02-03 05:00";
  const nazwa = "energia czynna inna";
  const bajty = generuj({ ...DZIEN, dodatkowe: SERIE_DODATKOWE, podmien: [{ znacznik: z, seria: "pobor", pole: "seria", tekst: nazwa }] }).surowy;
  const linia = liniaZ(bajty, z, nazwa);
  assert.ok(linia > 1);
  assert.deepEqual(czytaj(bajty), { ok: false, kod: "blad_seria", wiersz: linia });
  // Nieznana nazwa w bloku serii dodatkowej: także odrzucenie.
  const wDodatkowej = generuj({ ...DZIEN, dodatkowe: SERIE_DODATKOWE, podmien: [{ znacznik: z, seria: "pobrana_brutto", pole: "seria", tekst: nazwa }] }).surowy;
  assert.deepEqual(czytaj(wDodatkowej), { ok: false, kod: "blad_seria", wiersz: liniaZ(wDodatkowej, z, nazwa) });
});

test("wiersz serii dodatkowej z błędną wartością albo datą też odrzuca plik, ale jego treść nie trafia do wyniku", () => {
  const z = "2025-02-03 05:00";
  const zla = (pole, tekst) => czytaj(generuj({ ...DZIEN, dodatkowe: SERIE_DODATKOWE, podmien: [{ znacznik: z, seria: "pobrana_brutto", pole, tekst }] }).surowy);
  assert.equal(zla("wartosc", "abc").kod, "blad_wartosc");
  assert.equal(zla("znacznik", "2025-02-30 05:00").kod, "blad_data");
  // Etykieta strefy w serii usuwanej nie trafia nigdzie, więc nie jest sprawdzana jak etykieta wyniku.
  const dziwna = zla("strefa", "Strefa 1 i 2 oraz 3");
  assert.equal(dziwna.ok, true);
  assert.equal(dziwna.wynik.includes("Strefa 1 i 2"), false);
});

test("numer w wierszu serii dodatkowej: wiersz nie trafia do wyniku, a numer z kolumn numerów dalej jest usuwany i sprawdzany", () => {
  const z = "2025-02-03 05:00";
  const w = czytaj(generuj({ ...DZIEN, dodatkowe: SERIE_DODATKOWE, podmien: [{ znacznik: z, seria: "oddana_brutto", pole: "strefa", tekst: PPE_FIKCYJNE[0] }] }).surowy);
  assert.equal(w.ok, true);
  assert.equal(w.wynik.includes(PPE_FIKCYJNE[0]), false);
  assert.deepEqual(w.usunieteWartosci, czytaj(generuj(DZIEN).surowy).usunieteWartosci);
  // Różne punkty poboru w wierszach serii usuwanej to nadal kilka punktów poboru.
  const dwa = czytaj(generuj({ ...DZIEN, dodatkowe: SERIE_DODATKOWE, drugiPpe: true }).surowy);
  assert.deepEqual(dwa, { ok: false, kod: "blad_wiele_ppe", blokada: true });
});

test("kompletność poniżej 100: uwaga z liczbą godzin", () => {
  const w = czytaj(generuj({
    ...DZIEN,
    niepelne: [{ znacznik: "2025-02-03 05:00", kompletnosc: "87,50" }, { znacznik: "2025-02-03 06:00", kompletnosc: "0,00" }],
  }).surowy);
  assert.deepEqual(w.uwagi, [{ kod: "UWAGA_KOMPLETNOSC", n: 2 }]);
  assert.ok(w.wynik.includes(";87,50\n"));
});

test("limit 60 000 wierszy danych, liczonych razem z seriami usuwanymi", () => {
  assert.equal(LIMIT_WIERSZY, 60000);
  assert.ok(LIMIT_WIERSZY > 52704, "rok przestępny z sześcioma seriami się mieści");
  const wiersz = "energia czynna pobrana netto;2025-01-01 01:00;Reszta dnia;0,100;100,00\n";
  const naglowek = "Rodzaj energii;Data i godzina;Strefa;Wartosc[kWh/kvar];Kompletnosc[%]\n";
  assert.deepEqual(czytajTauron(naglowek + wiersz.repeat(60001)), { ok: false, kod: "blad_za_duzy" });
  // Wiersze serii usuwanych też się liczą: plik z samych takich wierszy i dwiema seriami „netto”.
  const dodatkowy = "energia bierna indukcyjna pobrana;2025-01-01 01:00;Reszta dnia;0,100;100,00\n";
  const netto = wiersz + wiersz.replace("pobrana", "oddana");
  assert.deepEqual(czytajTauron(naglowek + netto + dodatkowy.repeat(60000)), { ok: false, kod: "blad_za_duzy" });
  assert.equal(czytajTauron(naglowek + netto + dodatkowy.repeat(59998)).ok, true);
});

test("wystąpienia godziny 03:00 w dobie 25-godzinnej według sąsiedniego wiersza tej samej serii", () => {
  const wyst = (opcje) => {
    const w = czytaj(generuj({ ziarno: 3, ...opcje }).surowy);
    return w.wiersze.filter((x) => x.seria === "pobor" && x.znacznik === "2025-10-26 03:00").map((x) => x.wystapienie);
  };
  assert.deepEqual(wyst({ od: "2025-10-26", do: "2025-10-26" }), [1, 2], "para w kolejności z pliku");
  // Plik kończy się na pierwszym wierszu 03:00: poprzedni wiersz serii to 02:00.
  assert.deepEqual(wyst({ od: "2025-10-26", do: "2025-10-26", obetnijKoniec: 22 }), [1]);
  // Plik zaczyna się od drugiego wiersza 03:00: następny wiersz serii to 04:00.
  assert.deepEqual(wyst({ od: "2025-10-26", do: "2025-10-26", obetnijPoczatek: 3 }), [2]);
  // Jeden wiersz 03:00 w środku, między 02:00 a 04:00: pierwsze wystąpienie, drugiego brak.
  const bezDrugiego = new TextDecoder("iso-8859-2")
    .decode(generuj({ od: "2025-10-26", do: "2025-10-26", ziarno: 3 }).surowy)
    .split("\r\n");
  const druga = bezDrugiego.findLastIndex((l) => l.includes("pobrana netto;2025-10-26 03:00;"));
  bezDrugiego.splice(druga, 1);
  const w = czytajTauron(bezDrugiego.join("\r\n"));
  assert.deepEqual(w.wiersze.filter((x) => x.seria === "pobor" && x.znacznik === "2025-10-26 03:00").map((x) => x.wystapienie), [1]);
});

test("wiersze wyniku niosą godzinę, porządek i wartość w Wh", () => {
  const w = czytaj(generuj(N1).surowy);
  const pierwszy = w.wiersze[0];
  assert.equal(pierwszy.seria, "oddanie");
  assert.deepEqual(pierwszy.doba, { rok: 2025, miesiac: 6, dzien: 6 });
  assert.equal(pierwszy.godzina, 0);
  assert.equal(pierwszy.wystapienie, 1);
  assert.equal(pierwszy.linia, 2);
  const zWartoscia = w.wiersze.find((x) => x.seria === "oddanie" && x.znacznik === "2025-06-06 08:00");
  assert.equal(zWartoscia.wh, 4242);
  assert.equal(w.wiersze.at(-1).seria, "pobor");
  assert.deepEqual(w.wiersze.at(-1).doba, { rok: 2025, miesiac: 6, dzien: 7 });
  assert.equal(w.wiersze.at(-1).godzina, 23);
});

test("nazwa serii tylko spośród własnych nazw: nazwy wbudowane w obiekty JS dają blad_seria", () => {
  const z = "2025-02-03 05:00";
  for (const nazwa of ["constructor", "toString", "valueOf", "__proto__", "hasOwnProperty"]) {
    const b = generuj({ ...DZIEN, podmien: [{ znacznik: z, seria: "pobor", pole: "seria", tekst: nazwa }] }).surowy;
    assert.deepEqual(czytaj(b), { ok: false, kod: "blad_seria", wiersz: liniaZ(b, z, nazwa) }, nazwa);
  }
  // Także jako pierwszy wiersz danych, zaraz po nagłówku.
  const pierwszy = generuj({ ...DZIEN, podmien: [{ znacznik: "2025-02-03 01:00", seria: "oddanie", pole: "seria", tekst: "toString" }] }).surowy;
  assert.deepEqual(czytaj(pierwszy), { ok: false, kod: "blad_seria", wiersz: 2 });
});

test("pusta kolumna płatnika albo PPE: plik przyjęty bez numerów do porównania, obecny numer dalej w bezpieczniku", () => {
  for (const opcje of [{ platnik: "" }, { ppe: "" }, { platnik: "", ppe: "" }]) {
    const w = czytaj(generuj({ ...DZIEN, ...opcje }).surowy);
    assert.equal(w.ok, true, JSON.stringify(opcje));
    assert.equal(w.wariant, "surowy");
    assert.equal(w.identyfikatory, null, "bez kompletu numerów plik nie bierze udziału w porównaniu");
    assert.deepEqual(w.usunieteKolumny, ["Nr platnika", "Nr punktu poboru energii"]);
  }
  const z = "2025-02-03 05:00";
  const bezPpe = generuj({ ...DZIEN, ppe: "", podmien: [{ znacznik: z, seria: "pobor", pole: "strefa", tekst: PLATNICY_FIKCYJNI[0] }] }).surowy;
  assert.deepEqual(czytaj(bezPpe), { ok: false, kod: "blad_bezpiecznik", wiersz: liniaZ(bezPpe, z, "energia czynna pobrana netto"), blokada: true });
  const cyfryPpe = generuj({ ...DZIEN, platnik: "", podmien: [{ znacznik: z, seria: "pobor", pole: "strefa", tekst: PPE_FIKCYJNE[0] }] }).surowy;
  assert.equal(czytaj(cyfryPpe).kod, "blad_bezpiecznik");
});

test("doba zmiany czasu na zimowy z seriami dodatkowymi: wystąpienia godziny 03:00 tylko w seriach „netto”, jak bez serii dodatkowych", () => {
  const opcje = { od: "2025-10-26", do: "2025-10-26", ziarno: 3 };
  const w = czytaj(generuj({ ...opcje, dodatkowe: SERIE_DODATKOWE }).surowy);
  assert.equal(w.ok, true);
  const serie = [...new Set(w.wiersze.map((x) => x.seria))].sort();
  assert.deepEqual(serie, ["oddanie", "pobor"]);
  for (const s of serie) {
    const wyst = w.wiersze.filter((x) => x.seria === s && x.znacznik === "2025-10-26 03:00").map((x) => x.wystapienie);
    assert.deepEqual(wyst, [1, 2], s);
  }
  const bezLinii = (wiersze) => wiersze.map(({ linia, ...reszta }) => reszta);
  assert.deepEqual(bezLinii(w.wiersze), bezLinii(czytaj(generuj(opcje).surowy).wiersze));
});

test("pierwsza i ostatnia godzina pliku tylko z serii „netto”, także gdy serie dodatkowe mają skrajne godziny", () => {
  const linie = new TextDecoder("iso-8859-2").decode(generuj({ ...DZIEN, dodatkowe: SERIE_DODATKOWE }).surowy).split("\r\n");
  const bezSkrajnychCzynnych = linie.filter((l) => !/;energia czynna [a-z]+ netto;(2025-02-03 01:00|2025-02-04 00:00);/.test(l));
  assert.equal(bezSkrajnychCzynnych.length, linie.length - 4);
  assert.ok(bezSkrajnychCzynnych.some((l) => l.includes("energia czynna pobrana;2025-02-03 01:00;")), "serie dodatkowe zostały");
  const w = czytajTauron(bezSkrajnychCzynnych.join("\r\n"));
  assert.equal(w.ok, true);
  assert.equal(w.pierwszyZnacznik, "2025-02-03 02:00");
  assert.equal(w.ostatniZnacznik, "2025-02-03 23:00");
});

// Opcja timeout z node:test nie przerywa kodu synchronicznego, więc test mierzy czas sam.
// Przypisanie wystąpień liczone dla każdego wiersza osobno zajmowało przy tym pliku ponad minutę.
const LIMIT_MS = 5000;
test("50 000 wierszy godziny 03:00 doby zmiany czasu na zimowy: odczyt do końca w limicie czasu", () => {
  const naglowek = "Rodzaj energii;Data i godzina;Strefa;Wartosc[kWh/kvar];Kompletnosc[%]\n";
  const wiersz = (seria) => `energia czynna ${seria} netto;2025-10-26 03:00;Reszta dnia;0,100;100,00\n`;
  // Obie serie energii czynnej, po 25 000 wierszy: plik przechodzi odczyt do końca.
  const tekst = naglowek + wiersz("oddana").repeat(25000) + wiersz("pobrana").repeat(25000);
  const t0 = performance.now();
  const w = czytajTauron(tekst);
  const czas = performance.now() - t0;
  assert.ok(czas < LIMIT_MS, `odczyt trwał ${czas.toFixed(0)} ms`);
  assert.equal(w.ok, true, JSON.stringify(w.ok ? "" : w));
  assert.equal(w.wierszeDanych, 50000);
  for (const s of ["oddanie", "pobor"]) {
    const wyst = w.wiersze.filter((x) => x.seria === s).map((x) => x.wystapienie);
    assert.equal(wyst[0], 1, `${s}: pierwszy wiersz w pliku to pierwsze wystąpienie`);
    assert.ok(wyst.slice(1).every((x) => x === 2), `${s}: pozostałe to drugie wystąpienie`);
  }
});

test("kolumna strefy: etykieta dłuższa niż 80 jednostek UTF-16 to blad_strefa, 40 liter spoza BMP przechodzi", () => {
  const plik = (strefa) => `${NAGLOWEK_BEZ_NUMEROW}\nenergia czynna oddana netto;2025-02-03 01:00;${strefa};0,100;100,00\n` +
    "energia czynna pobrana netto;2025-02-03 01:00;Reszta dnia;0,000;100,00\n";
  // Litera matematyczna U+1D400 to jedna litera i dwie jednostki UTF-16.
  assert.equal(czytajTauron(plik("\u{1D400}".repeat(40))).ok, true, "40 liter, 80 jednostek");
  assert.deepEqual(czytajTauron(plik(`a${"\u{1D400}".repeat(40)}`)), { ok: false, kod: "blad_strefa", wiersz: 2 }, "81 jednostek");
  assert.deepEqual(czytajTauron(plik("a".repeat(81))), { ok: false, kod: "blad_strefa", wiersz: 2 });
});

test("pierwsza i ostatnia godzina pliku pomijają nieistniejącą godzinę 03:00 doby zmiany czasu na letni", () => {
  // 2026-03-29: po 02:00 jest 04:00. Wiersz 03:00 na początku albo na końcu pliku nie wyznacza
  // pierwszej ani ostatniej godziny, tak jak nie liczy się w zakresie.
  const zamien = (opcje, z) => generuj({ ...opcje, ziarno: 1, podmien: ["oddanie", "pobor"].map((seria) => ({ znacznik: z, seria, pole: "znacznik", tekst: "2026-03-29 03:00" })) }).surowy;
  const poczatek = czytaj(zamien({ od: "2026-03-29", do: "2026-03-29", obetnijPoczatek: 1 }, "2026-03-29 02:00"));
  assert.equal(poczatek.ok, true);
  assert.equal(poczatek.pierwszyZnacznik, "2026-03-29 04:00");
  assert.equal(poczatek.ostatniZnacznik, "2026-03-30 00:00");
  const koniec = czytaj(zamien({ od: "2026-03-28", do: "2026-03-29", obetnijKoniec: 20 }, "2026-03-29 04:00"));
  assert.equal(koniec.ok, true);
  assert.equal(koniec.pierwszyZnacznik, "2026-03-28 01:00");
  assert.equal(koniec.ostatniZnacznik, "2026-03-29 02:00");
  assert.ok(koniec.ostatniPorzadek < poczatek.pierwszyPorzadek, "porządek z godzin istniejących");
});

test("podział na linie: ten sam wynik co split(/\\r*\\n/) dla wejść granicznych", () => {
  assert.deepEqual(podzielNaLinie("a\r\r\nb"), ["a", "b"]);
  assert.deepEqual(podzielNaLinie("a\rb\n"), ["a\rb", ""]);
  assert.deepEqual(podzielNaLinie("x\r"), ["x\r"], "ostatnia linia bez \\n po niej zostaje nietknięta");
  assert.deepEqual(podzielNaLinie("\r".repeat(1000) + "\n"), ["", ""]);
  assert.deepEqual(podzielNaLinie(""), [""]);
  assert.deepEqual(podzielNaLinie("a\n\r\n"), ["a", "", ""]);
});

test("podział na linie: wszystkie ciągi z {a, CR, LF} o długości 0–8 dają to samo co split(/\\r*\\n/)", () => {
  const alfabet = ["a", "\r", "\n"];
  let ciagi = [""];
  let razem = 0;
  for (let dlugosc = 0; dlugosc <= 8; dlugosc++) {
    for (const tekst of ciagi) assert.deepEqual(podzielNaLinie(tekst), tekst.split(/\r*\n/), JSON.stringify(tekst));
    razem += ciagi.length;
    if (dlugosc < 8) ciagi = ciagi.flatMap((tekst) => alfabet.map((znak) => tekst + znak));
  }
  assert.equal(razem, 9841);
});

test("ciąg 200 tys. CR bez LF po nagłówku: odczyt w limicie czasu (stare wyrażenie potrzebowało na to kilkunastu sekund)", () => {
  const t0 = performance.now();
  const wynik = czytajTauron(`${NAGLOWEK_BEZ_NUMEROW}\r\n${"\r".repeat(200_000)}`);
  const czas = performance.now() - t0;
  assert.ok(czas < 2000, `odczyt trwał ${czas.toFixed(0)} ms`);
  assert.equal(wynik.ok, false);
});

test("długi ciąg CR bez LF po nagłówku: odczyt w limicie czasu (bez czasu kwadratowego)", () => {
  // Cały plik pod limitem 10 MB. Timeout z node:test nie przerywa kodu synchronicznego, więc czas
  // mierzy sam test.
  const tekst = `${NAGLOWEK_BEZ_NUMEROW}\r\n${"\r".repeat(9_900_000)}`;
  assert.ok(tekst.length < LIMIT_BAJTOW);
  const t0 = performance.now();
  const wynik = czytajTauron(tekst);
  const czas = performance.now() - t0;
  assert.ok(czas < 2000, `odczyt trwał ${czas.toFixed(0)} ms`);
  assert.equal(wynik.ok, false);
});
