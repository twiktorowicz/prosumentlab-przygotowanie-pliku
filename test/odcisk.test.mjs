// Opis układu pliku (odcisk) i zgłoszenie z samym komentarzem (app/lib/odcisk.js,
// app/lib/zgloszenie-ogolny.js: zlozZgloszenieKomentarz). Dane tylko z generatora; ciągi 8 i więcej
// cyfr budujemy w kodzie z krótszych części albo bierzemy z generatora (fikcyjne numery PPE).
//
// Testy: N61 (zgłoszenie z samym komentarzem, z opisem układu i bez), N62 (nagłówek z numerem
// i nagłówek 80 znaków), N74 (U+2028 w komentarzu, U+202E w nagłówku), N107 (arkusz odczytany
// i arkusz z błędem XML), wartości z komórek i nazwa pliku nigdy w opisie.

import { test } from "node:test";
import assert from "node:assert/strict";

import { MAKS_ODCISK, odciskPliku, odciskPlikow } from "../app/lib/odcisk.js";
import { przygotujKomentarz } from "../app/lib/komentarz.js";
import { OPERATORZY } from "../app/lib/ogolny.js";
import { utworzZipZgloszenia } from "../app/lib/zgloszenie.js";
import { zlozZgloszenieKomentarz } from "../app/lib/zgloszenie-ogolny.js";
import { generuj, generujEneaPortal, generujElicznikDane, generujPgeEbok, generujTabele, PPE_FIKCYJNE, ukladNieznany } from "../narzedzia/generator.mjs";
import { czytajZip } from "./pomoc/czytnik-zip.mjs";
import { czesciZip, zbudujZip } from "./pomoc/zip-warianty.mjs";

const NUMER = "K7M3-Q9TX";
const DATA = "2026-12-01";
const utf8 = (t) => new TextEncoder().encode(t);
const tekstPliku = (bajty) => new TextDecoder("utf-8", { fatal: true }).decode(bajty);
const RLO = String.fromCharCode(0x202e);
const LS = String.fromCharCode(0x2028);

// Tabela z danymi o wartościach, których w opisie nie może być (unikalne słowa).
const WARTOSCI_Z_KOMOREK = ["Zażółćwartość", "KomorkaSekret", "Odbiorcawiersza"];
const tabelaZeSlowami = (naglowki = ["Data i godzina", "Pobór [kWh]", "Odbiorca"]) =>
  generujTabele({
    naglowki,
    wiersze: Array.from({ length: 12 }, (_, i) => [`2026-10-01 ${String(i + 1).padStart(2, "0")}:00`, `${i + 1},5`, WARTOSCI_Z_KOMOREK[i % 3]]),
  });

test("odcisk: plik tekstowy z tabelą: kod, kodowanie, separator, liczby i lista kolumn z rodzajem i rolą, bez wartości z komórek", async () => {
  const wpis = await odciskPliku(tabelaZeSlowami());
  assert.deepEqual(wpis, {
    rodzaj_pliku: "tekst",
    wynik: "PRZYJETY",
    kodowanie_wejscia: "utf-8",
    separator: "srednik",
    wiersze_danych: 12,
    odrzucone_wiersze_przed_naglowkiem: 0,
    odrzucone_wiersze_po_tabeli: 0,
    kolumny: [
      { nazwa: "Data i godzina", rodzaj: "czas", rola: "data_godzina" },
      { nazwa: "Pobór [kWh]", rodzaj: "liczba", rola: "pobor" },
      { nazwa: "Odbiorca", rodzaj: "etykieta", rola: "nie_wiem" },
    ],
  });
  for (const slowo of WARTOSCI_Z_KOMOREK) assert.equal(JSON.stringify(wpis).includes(slowo), false, slowo);
  // Kolejność kluczy jak w opisie formatu.
  assert.deepEqual(Object.keys(wpis), ["rodzaj_pliku", "wynik", "kodowanie_wejscia", "separator", "wiersze_danych", "odrzucone_wiersze_przed_naglowkiem", "odrzucone_wiersze_po_tabeli", "kolumny"]);
});

test("odcisk: wiersze opisu przed tabelą i suma pod nią to tylko liczby, ich treści w opisie nie ma", async () => {
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-01" });
  const bajty = generujTabele({
    opis: [["Raport KlientTajny"], ["Operator", "OperatorSekret"], ["Okres", "październik"]],
    naglowki: mala.naglowki, wiersze: mala.wiersze, suma: ["Suma", "3,5", "7,5"],
  });
  const wpis = await odciskPliku(bajty);
  assert.deepEqual([wpis.odrzucone_wiersze_przed_naglowkiem, wpis.odrzucone_wiersze_po_tabeli, wpis.wiersze_danych], [3, 1, 24]);
  const tekst = JSON.stringify(wpis);
  for (const slowo of ["KlientTajny", "OperatorSekret", "październik", "Suma"]) assert.equal(tekst.includes(slowo), false, slowo);
});

test("N62: nagłówek z 18 cyframi to (nazwa usunięta), nagłówek 80 znaków jest ucięty do 60", async () => {
  const numer = ["590", "000", "000", "000", "000", "010"].join("");
  assert.equal(numer.length, 18);
  const dlugi = "Ilość energii pobranej w godzinie ".repeat(3).slice(0, 80);
  assert.equal(dlugi.length, 80);
  const wpis = await odciskPliku(tabelaZeSlowami([`Nr ${numer}`, dlugi, "Odbiorca"]));
  assert.equal(wpis.kolumny[0].nazwa, "(nazwa usunięta)");
  assert.equal(wpis.kolumny[1].nazwa, dlugi.slice(0, 60));
  assert.equal([...wpis.kolumny[1].nazwa].length, 60);
  assert.equal(JSON.stringify(wpis).includes(numer), false);
  assert.equal(JSON.stringify(wpis).includes("PPE"), false);
});

test("N62: nagłówek ze słowem PPE i z adresem e-mail też jest zastąpiony", async () => {
  const wpis = await odciskPliku(tabelaZeSlowami(["Kod PPE", ["jan", "@", "przyklad.pl"].join(""), "Odbiorca"]));
  assert.deepEqual(wpis.kolumny.map((k) => k.nazwa), ["(nazwa usunięta)", "(nazwa usunięta)", "Odbiorca"]);
});

test("N74: nagłówek ze znakiem U+202E w pliku z OGOLNY_ZNAKI: opis ma nazwy bez znaków formatujących i wynik OGOLNY_ZNAKI", async () => {
  const bajty = generujTabele({
    naglowki: ["Data i godzina", `Pobór${RLO} [kWh]`, "Odbiorca"],
    wiersze: Array.from({ length: 6 }, (_, i) => [`2026-10-01 0${i + 1}:00`, `${i + 1},5`, `Wartość${RLO}${i}`]),
  });
  const wpis = await odciskPliku(bajty);
  assert.equal(wpis.wynik, "OGOLNY_ZNAKI");
  assert.equal(wpis.rodzaj_pliku, "tekst");
  assert.deepEqual(wpis.kolumny.map((k) => k.nazwa), ["Data i godzina", "Pobór [kWh]", "Odbiorca"]);
  assert.doesNotMatch(JSON.stringify(wpis), /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u, "w opisie nie ma znaków sterujących ani formatujących");
});

test("odcisk: plik bez tabeli, plik binarny i plik UTF-16 to rodzaj pliku, wynik i rozmiar", async () => {
  const tekst = utf8("Tu nie ma żadnej tabeli, tylko zdanie.\nDrugie zdanie.\n");
  assert.deepEqual(await odciskPliku(tekst), { rodzaj_pliku: "tekst", wynik: "OGOLNY_NIE_ODCZYTANO", rozmiar: tekst.length });
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x01, 0x02]);
  assert.deepEqual(await odciskPliku(pdf), { rodzaj_pliku: "binarny", wynik: "OGOLNY_NIE_ODCZYTANO", rozmiar: pdf.length });
  const zerowy = new Uint8Array([0x41, 0x00, 0x42]);
  assert.deepEqual(await odciskPliku(zerowy), { rodzaj_pliku: "binarny", wynik: "OGOLNY_NIE_ODCZYTANO", rozmiar: 3 });
  const utf16 = new Uint8Array([0xff, 0xfe, 0x41, 0x00]);
  assert.deepEqual(await odciskPliku(utf16), { rodzaj_pliku: "tekst", wynik: "OGOLNY_KODOWANIE", rozmiar: 4 });
});

test("N107: arkusz odczytany: rodzaj arkusz, klucz arkusz bez nazwy, role kolumn; bez kodowania i separatora", async () => {
  const e = await generujEneaPortal({ nazwaArkusza: ["Jan", "Kowalski"].join(" ") });
  const wpis = await odciskPliku(e.xlsx);
  assert.deepEqual(wpis, {
    rodzaj_pliku: "arkusz",
    wynik: "PRZYJETY",
    arkusz: { liczba: 1, numer: 1, daty_z_liczb: false, pominiete_komorki: 0 },
    wiersze_danych: 745,
    odrzucone_wiersze_przed_naglowkiem: 2,
    odrzucone_wiersze_po_tabeli: 1,
    kolumny: [
      { nazwa: "Dzień", rodzaj: "czas", rola: "data_godzina" },
      { nazwa: "Energia czynna pobrana (1.8.0) po bilansowaniu", rodzaj: "liczba", rola: "pobor" },
      { nazwa: "Energia czynna oddana (2.8.0) po bilansowaniu", rodzaj: "liczba", rola: "oddanie" },
    ],
  });
  const tekst = JSON.stringify(wpis);
  assert.equal(tekst.includes("Kowalski"), false, "nazwy arkusza w opisie nie ma");
  assert.equal(tekst.includes(PPE_FIKCYJNE[0]), false, "numeru z wiersza opisu nad tabelą w opisie nie ma");
});

test("N107: arkusz z błędem XML, ZIP, który nie jest skoroszytem, XLS i arkusz z hasłem: rodzaj arkusz, rozmiar i kod, bez nazw części", async () => {
  const e = await generujEneaPortal({ od: "2026-10-01", do: "2026-10-01" });
  const uszkodzony = zbudujZip(czesciZip(e.xlsx).map((c) => (c.nazwa === "xl/worksheets/sheet1.xml" ? { ...c, bajty: utf8(tekstPliku(c.bajty).replace("?>", "?><!DOCTYPE x>")) } : c)));
  const xml = await odciskPliku(uszkodzony);
  assert.deepEqual(xml, { rodzaj_pliku: "arkusz", rozmiar: uszkodzony.length, wynik: "ARKUSZ_XML" });
  assert.deepEqual(Object.keys(xml), ["rodzaj_pliku", "rozmiar", "wynik"], "kolejność jak w opisie formatu");
  const nieSkoroszyt = zbudujZip([{ nazwa: "pomiary_1.csv", bajty: utf8("a;b\n1;2\n") }]);
  assert.deepEqual(await odciskPliku(nieSkoroszyt), { rodzaj_pliku: "arkusz", wynik: "OGOLNY_NIE_ODCZYTANO", rozmiar: nieSkoroszyt.length });
  const xls = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
  assert.deepEqual(await odciskPliku(xls), { rodzaj_pliku: "arkusz", wynik: "ARKUSZ_INNY_FORMAT", rozmiar: xls.length });
  // Nazw części ZIP-a ani niczego z ich treści w opisie nie ma.
  assert.equal(JSON.stringify(xml).includes("sheet1"), false);
});

test("odcisk: plik z eLicznika: przyjęty bez listy kolumn; z błędem: kod wielkimi literami, bez numeru wiersza ani treści", async () => {
  const dobry = generuj({ od: "2025-06-06", do: "2025-06-07", taryfa: "G13", ziarno: 1 }).surowy;
  const wpis = await odciskPliku(dobry);
  assert.deepEqual(Object.keys(wpis), ["rodzaj_pliku", "wynik", "kodowanie_wejscia", "separator", "wiersze_danych"]);
  assert.deepEqual([wpis.rodzaj_pliku, wpis.wynik, wpis.separator, wpis.wiersze_danych], ["tekst", "PRZYJETY", "srednik", 96]);
  const zepsuty = utf8(tekstPliku(generuj({ od: "2025-06-06", do: "2025-06-07", ziarno: 1 }).bezNumerow).replace("2025-06-06 01:00", "wczoraj rano"));
  const blad = await odciskPliku(zepsuty);
  assert.deepEqual([blad.rodzaj_pliku, blad.wynik, blad.rozmiar], ["tekst", "BLAD_DATA", zepsuty.length]);
  assert.equal(JSON.stringify(blad).includes("wczoraj"), false);
});

test("odcisk: plik z numerem punktu poboru w kilku punktach: opis tabeli z wynikiem OGOLNY_WIELE_PUNKTOW", async () => {
  const wpis = await odciskPliku(generujPgeEbok({ od: "2026-10-01", do: "2026-10-31", kody: PPE_FIKCYJNE }).bajty);
  assert.equal(wpis.wynik, "OGOLNY_WIELE_PUNKTOW");
  assert.equal(wpis.kolumny.length, 27);
  assert.equal(JSON.stringify(wpis).includes(PPE_FIKCYJNE[0]), false);
  assert.equal(JSON.stringify(wpis).includes(PPE_FIKCYJNE[1]), false);
});

test("odcisk: układy rozpoznane mają role z układu, kolumna z kodem punktu rolę nie_wiem", async () => {
  const pge = await odciskPliku(generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" }).bajty);
  assert.deepEqual(pge.kolumny.slice(0, 4).map((k) => k.rola), ["nie_wiem", "data", "kierunek", "godziny_doby"]);
  const dane = await odciskPliku(generujElicznikDane({ od: "2026-10-01", do: "2026-10-31" }).bajty);
  assert.deepEqual(dane.kolumny.map((k) => k.rola), ["data_godzina", "strefa", "wartosc", "kierunek", "inna"]);
});

test("odciskPlikow: najwyżej 12 ostatnich plików, w kolejności", async () => {
  const pliki = Array.from({ length: 14 }, (_, i) => utf8(`Zdanie numer ${i}\n`.repeat(3)));
  const wpisy = await odciskPlikow(pliki);
  assert.equal(MAKS_ODCISK, 12);
  assert.equal(wpisy.length, 12);
  assert.deepEqual(wpisy.map((w) => w.rozmiar), pliki.slice(2).map((p) => p.length));
  assert.deepEqual(await odciskPlikow([]), []);
});

// --- Zgłoszenie z samym komentarzem ----------------------------------------------------------------

test("N61: zgłoszenie z samym komentarzem bez opisu układu: ZIP z dwoma plikami, tryb komentarz, bez pliki i pomiarów", async () => {
  const w = zlozZgloszenieKomentarz({ komentarz: "Mój plik nie został przyjęty.", numer: NUMER, utworzono: DATA });
  assert.equal(w.moznaZapisac, true, w.powod);
  assert.deepEqual(w.zawartosc.map((p) => p.nazwa), ["zgloszenie.json", "komentarz.txt"]);
  const zgloszenie = JSON.parse(tekstPliku(w.zawartosc[0].bajty));
  assert.deepEqual(zgloszenie, {
    format: "prosumentlab/zgloszenie", wersja_formatu: 1, narzedzie: zgloszenie.narzedzie, numer: NUMER, utworzono: DATA,
    zgoda_przypadek_testowy: false, tryb: "komentarz",
  });
  assert.match(zgloszenie.narzedzie, /^\d+\.\d+\.\d+$/);
  assert.equal(tekstPliku(w.zawartosc[1].bajty), "Mój plik nie został przyjęty.\n");
  const zip = await utworzZipZgloszenia(w);
  const pliki = czytajZip(zip);
  assert.deepEqual(pliki.map((p) => p.nazwa), ["zgloszenie.json", "komentarz.txt"]);
  assert.equal(w.nazwaZip, "prosumentlab_K7M3-Q9TX.zip");
  assert.equal("operator" in zgloszenie, false, "bez operatora, gdy klient go nie wybrał");
  assert.equal("odcisk" in zgloszenie, false, "bez opisu układu, gdy klient go nie zaznaczył");
});

test("N61: zgłoszenie z samym komentarzem z operatorem i opisem układu: odcisk po operatorze, klucze w kolejności z przykładu", async () => {
  const odcisk = [await odciskPliku(tabelaZeSlowami()), await odciskPliku(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))];
  const w = zlozZgloszenieKomentarz({ komentarz: "Plik z Enei.", operator: "enea_operator", odcisk, numer: NUMER, utworzono: DATA });
  assert.equal(w.moznaZapisac, true, w.powod);
  const zgloszenie = JSON.parse(tekstPliku(w.zawartosc[0].bajty));
  assert.deepEqual(Object.keys(zgloszenie), ["format", "wersja_formatu", "narzedzie", "numer", "utworzono", "zgoda_przypadek_testowy", "tryb", "operator", "odcisk"]);
  assert.equal(zgloszenie.operator, "enea_operator");
  assert.equal(zgloszenie.zgoda_przypadek_testowy, false);
  assert.deepEqual(zgloszenie.odcisk, odcisk);
  // W opisie nie ma żadnej wartości z komórek ani nazwy pliku (do funkcji nazwy plików nie docierają).
  const tekst = tekstPliku(w.zawartosc[0].bajty);
  for (const slowo of WARTOSCI_Z_KOMOREK) assert.equal(tekst.includes(slowo), false, slowo);
  const zip = czytajZip(await utworzZipZgloszenia(w));
  assert.equal(zip.length, 2);
  assert.ok(zip.every((p) => p.metoda === 8));
});

test("N61: pusty opis układu (nic nie próbowano dodać) nie daje klucza odcisk; operator spoza listy to błąd pola", () => {
  const pusty = zlozZgloszenieKomentarz({ komentarz: "x", odcisk: [], numer: NUMER, utworzono: DATA });
  assert.equal("odcisk" in JSON.parse(tekstPliku(pusty.zawartosc[0].bajty)), false);
  const zly = zlozZgloszenieKomentarz({ komentarz: "x", operator: "wymyslony", numer: NUMER, utworzono: DATA });
  assert.equal(zly.moznaZapisac, false);
  assert.deepEqual(zly.bledyPol, [{ pole: "operator", kod: "blad_wyboru" }]);
  for (const operator of OPERATORZY) {
    const w = zlozZgloszenieKomentarz({ komentarz: "x", operator, numer: NUMER, utworzono: DATA });
    assert.equal(JSON.parse(tekstPliku(w.zawartosc[0].bajty)).operator, operator);
  }
  assert.equal(JSON.parse(tekstPliku(zlozZgloszenieKomentarz({ komentarz: "x", operator: "", numer: NUMER, utworzono: DATA }).zawartosc[0].bajty)).operator, undefined);
});

test("N61: wiadomość jest obowiązkowa: pusta to komentarz_tylko_pusty, za długa komentarz_tylko_za_dlugi, zapis zablokowany", () => {
  for (const pusty of ["", "   \n", undefined]) {
    const w = zlozZgloszenieKomentarz({ komentarz: pusty, numer: NUMER, utworzono: DATA });
    assert.deepEqual([w.moznaZapisac, w.powod, w.bledyPol], [false, "bledy_pol", [{ pole: "komentarz", kod: "komentarz_tylko_pusty" }]]);
    assert.equal(w.zawartosc.some((p) => p.nazwa === "komentarz.txt"), false);
  }
  const za_dlugi = zlozZgloszenieKomentarz({ komentarz: "a".repeat(1001), numer: NUMER, utworzono: DATA });
  assert.deepEqual([za_dlugi.moznaZapisac, za_dlugi.bledyPol], [false, [{ pole: "komentarz", kod: "komentarz_tylko_za_dlugi" }]]);
  assert.equal(zlozZgloszenieKomentarz({ komentarz: "a".repeat(1000), numer: NUMER, utworzono: DATA }).moznaZapisac, true);
});

test("N74: komentarz z U+2028 trafia do pliku jako LF, bez znaków formatujących; opis układu z U+202E w nagłówku nie blokuje zapisu", async () => {
  const bajty = generujTabele({
    naglowki: ["Data i godzina", `Pobór${RLO} [kWh]`, "Odbiorca"],
    wiersze: Array.from({ length: 6 }, (_, i) => [`2026-10-01 0${i + 1}:00`, `${i + 1},5`, `x${i}`]),
  });
  const odcisk = [await odciskPliku(bajty)];
  const w = zlozZgloszenieKomentarz({ komentarz: `Pierwsza linia${LS}Druga linia`, odcisk, numer: NUMER, utworzono: DATA });
  assert.equal(w.moznaZapisac, true, w.powod);
  assert.equal(tekstPliku(w.zawartosc[1].bajty), "Pierwsza linia\nDruga linia\n");
  const zip = czytajZip(await utworzZipZgloszenia(w));
  for (const p of zip) assert.doesNotMatch(tekstPliku(p.bajty).replace(/\n/g, ""), /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u, p.nazwa);
});

test("N61: ten sam komentarz po normalizacji daje ten sam plik; zgłoszenie z komentarzem z numerem w treści nie jest blokowane", () => {
  const numerWTresci = ["1234", "5678", "9012", "3456"].join("");
  const w = zlozZgloszenieKomentarz({ komentarz: `Licznik ${numerWTresci}`, numer: NUMER, utworzono: DATA });
  assert.equal(w.moznaZapisac, true);
  assert.deepEqual(w.zawartosc[1].bajty, przygotujKomentarz(`Licznik ${numerWTresci}`).bajty);
});

test("opis układu powyżej 64 KiB: narzędzie opuszcza najstarsze pliki, aż zgloszenie.json się zmieści, i wysyła wiadomość bez zatrzymania", async () => {
  const szeroki = generujTabele({
    naglowki: ["Data i godzina", ...Array.from({ length: 63 }, (_, i) => `Kolumna ${"x".repeat(40)} ${i}`)],
    wiersze: Array.from({ length: 4 }, (_, i) => [`2026-10-01 0${i + 1}:00`, ...Array.from({ length: 63 }, (_, j) => `${i + j},5`)]),
  });
  const odcisk = [];
  for (let i = 0; i < MAKS_ODCISK; i++) {
    // Każdy plik ma inną liczbę wierszy w opisie, żeby było widać, który został.
    const wpis = await odciskPliku(szeroki);
    odcisk.push({ ...wpis, wiersze_danych: 100 + i });
  }
  const bezOpuszczenia = JSON.stringify(odcisk).length;
  assert.ok(bezOpuszczenia > 65_536, "opis wszystkich plików nie mieści się w 64 KiB");
  const w = zlozZgloszenieKomentarz({ komentarz: "x", odcisk, numer: NUMER, utworzono: DATA });
  assert.equal(w.moznaZapisac, true);
  assert.equal(w.powod, null);
  assert.deepEqual(w.zatrzymania, [], "bez zatrzymania i bez komunikatu zgloszenie_za_duzy_opis");
  assert.ok(w.zawartosc[0].bajty.length <= 65_536, "zgloszenie.json mieści się w limicie");
  // Zostały najnowsze pliki (koniec listy), najstarsze odpadły; opis w wyniku to dokładnie to, co jest w zgłoszeniu.
  const zapisane = JSON.parse(tekstPliku(w.zawartosc[0].bajty)).odcisk;
  assert.ok(zapisane.length > 0 && zapisane.length < odcisk.length, `zapisano ${zapisane.length} z ${odcisk.length}`);
  assert.deepEqual(zapisane, odcisk.slice(-zapisane.length));
  assert.deepEqual(w.odcisk, zapisane);
  // Opuszczono tyle, ile trzeba: z jednym plikiem więcej zgloszenie.json przekroczyłoby limit.
  const zJednymWiecej = zlozZgloszenieKomentarz({ komentarz: "x", odcisk: odcisk.slice(-(zapisane.length + 1)), numer: NUMER, utworzono: DATA });
  assert.equal(zJednymWiecej.odcisk.length, zapisane.length);
  // Opis, który się mieści, zostaje w całości; pojedynczy plik też.
  const maly = zlozZgloszenieKomentarz({ komentarz: "x", odcisk: [odcisk[0]], numer: NUMER, utworzono: DATA });
  assert.equal(maly.moznaZapisac, true);
  assert.deepEqual(maly.odcisk, [odcisk[0]]);
  // Bez opisu: wynik bez klucza odcisk.
  assert.equal(zlozZgloszenieKomentarz({ komentarz: "x", numer: NUMER, utworzono: DATA }).odcisk, undefined);
});

test("odcisk: plik większy niż limit odczytu: rodzaj z początku pliku, rozmiar z podanej wartości, wynik OGOLNY_ZA_DUZY (strona nie czyta całego pliku)", async () => {
  const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
  assert.deepEqual(await odciskPliku(zip, 12_000_000), { rodzaj_pliku: "arkusz", rozmiar: 12_000_000, wynik: "OGOLNY_ZA_DUZY" });
  assert.deepEqual(await odciskPliku(utf8("Data;Pobór\n"), 11_000_000), { rodzaj_pliku: "tekst", rozmiar: 11_000_000, wynik: "OGOLNY_ZA_DUZY" });
  assert.deepEqual(await odciskPliku(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0]), 11_000_000), { rodzaj_pliku: "binarny", rozmiar: 11_000_000, wynik: "OGOLNY_ZA_DUZY" });
  // Bez drugiego argumentu rozmiar to długość bajtów, jak dotąd.
  assert.equal((await odciskPliku(zip)).wynik, "ARKUSZ_ZIP");
  assert.deepEqual(await odciskPlikow([{ bajty: zip, rozmiar: 12_000_000 }, utf8("a")]).then((w) => w[0]), { rodzaj_pliku: "arkusz", rozmiar: 12_000_000, wynik: "OGOLNY_ZA_DUZY" });
});
