// Numery punktu poboru z nietypowymi odstępami, słowo „PPE” w komórce, nazwa nagłówka ze znakiem
// niewidocznym, reguła 5 w pliku o nieznanym układzie, czas wzorca numeru i wystąpienie godziny
// 3:00 w układzie Enei (app/lib/ogolny*.js, bezpiecznik.js). Dane tylko z generatora; fikcyjne numery
// PPE budujemy w kodzie z numeru z generatora.
//
// Testy: odstępy w numerze (komórka i nagłówek), czyszczenie nagłówka przed wzorcami, reguła
// usuwania wierszy tylko dla układu rozpoznanego, czas wzorca końcówki liczbowej, słowo PPE
// w trybie ogólnym i plik „Pobierz dane” z jedną serią.

import { test } from "node:test";
import assert from "node:assert/strict";

import { odczytajPlik, opisPliku, plikWyjsciowy, widok, zmienKolumny } from "../app/lib/ogolny.js";
import { przygotujZestaw } from "../app/lib/ogolny-zestaw.js";
import { czyKodPocztowy, czyPpe, numeryPpe, trafienieWzorca } from "../app/lib/ogolny-wzorce.js";
import { sprawdzBezpiecznik } from "../app/lib/bezpiecznik.js";
import { daneZakresu } from "../app/lib/ogolny-uklady.js";
import { porzadek } from "../app/lib/kalendarz.js";
import { zlozZgloszenieZestawu } from "../app/lib/zgloszenie-ogolny.js";
import { generujElicznikDane, generujEneaPortal, generujTabele, PPE_FIKCYJNE, ukladNieznany } from "../narzedzia/generator.mjs";

const NBSP = String.fromCharCode(0xa0);
const WASKA = String.fromCharCode(0x202f);
const ZWSP = String.fromCharCode(0x200b);
const PPE = PPE_FIKCYJNE[0];
const grupy = PPE.match(/.{1,3}/g);
// Numer z odstępami innymi niż pojedyncza spacja.
const ODSTEPY = { nbsp: NBSP, waska_spacja: WASKA, kropka: ".", ukosnik: "/", dwie_spacje: "  ", spacja_i_kropka: " . ", myslnik: "-", podkreslnik: "_" };
const zapis = (odstep) => grupy.join(odstep);
const utf8 = (t) => new TextEncoder().encode(t);

const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
const tabela = (dodatkowe) =>
  generujTabele({
    naglowki: [...mala.naglowki, ...dodatkowe.map((d) => d.naglowek)],
    wiersze: mala.wiersze.map((w, i) => [...w, ...dodatkowe.map((d) => d.wartosc(i))]),
  });
const stanZ = async (bajty) => {
  const w = await odczytajPlik(bajty);
  assert.equal(w.ok, true, w.kod);
  return w.stan;
};
const kolumna = (stan, nazwa) => widok(stan).kolumny.find((k) => k.nazwa === nazwa);

test("numer PPE z odstępem innym niż pojedyncza spacja w każdym wierszu: kolumna usunięta bez możliwości przywrócenia, plik bez numeru", async () => {
  for (const [nazwa, odstep] of Object.entries(ODSTEPY)) {
    const stan = await stanZ(tabela([{ naglowek: "Odbiorca energii", wartosc: () => zapis(odstep) }]));
    const k = kolumna(stan, "Odbiorca energii");
    assert.deepEqual([k.zostaje, k.mozeWrocic, k.powod], [false, false, "punkt_poboru"], nazwa);
    assert.equal(stan.ppe, PPE, `${nazwa}: numer do porównania plików bez odstępów`);
    // Klient nie może jej przywrócić, a plik wyjściowy nie ma żadnej cyfry numeru.
    const po = zmienKolumny(stan, [k.indeks], { zostaje: true });
    assert.equal(kolumna(po, "Odbiorca energii").zostaje, false, nazwa);
    const wyjscie = plikWyjsciowy(po);
    assert.equal(wyjscie.ok, true, nazwa);
    assert.equal(wyjscie.tekst.includes(grupy[0]), false, nazwa);
  }
});

test("numer PPE z odstępem w części wierszy to trafienie wzorca (wzorzec), kolumna bez możliwości przywrócenia", async () => {
  for (const [nazwa, odstep] of Object.entries(ODSTEPY)) {
    const stan = await stanZ(tabela([{ naglowek: "Uwagi licznika", wartosc: (i) => (i % 4 === 0 ? `punkt ${zapis(odstep)} koniec` : "brak uwag") }]));
    const k = kolumna(stan, "Uwagi licznika");
    assert.deepEqual([k.zostaje, k.mozeWrocic, k.powod], [false, false, "wzorzec"], nazwa);
    assert.equal(trafienieWzorca(`punkt ${zapis(odstep)} koniec`) !== null, true, nazwa);
  }
});

test("wzorce numerów: czyPpe i numeryPpe znają każdy odstęp, a zapis z samych cyfr dalej jest numerem", () => {
  for (const odstep of Object.values(ODSTEPY)) {
    assert.equal(czyPpe(zapis(odstep)), true, JSON.stringify(odstep));
    assert.deepEqual(numeryPpe(`numer: ${zapis(odstep)}`), [PPE], JSON.stringify(odstep));
  }
  assert.equal(czyPpe(PPE), true);
  // Liczba z kropką, nawet z 15 cyframi, nie jest numerem; data i godzina też nie.
  assert.equal(trafienieWzorca(["123456789", "123456"].join(".")), null);
  assert.equal(trafienieWzorca("2026-10-01 01:00:00"), null);
  assert.equal(trafienieWzorca("Szczyt popołudniowy"), null);
});

test("nagłówek z numerem z twardą spacją, wąską spacją, kropkami i ukośnikami to kolumna_<n> w pliku i (nazwa usunięta) w zapisie", async () => {
  for (const [nazwa, odstep] of Object.entries(ODSTEPY)) {
    const naglowki = [mala.naglowki[0], `Pobór ${zapis(odstep)}`, mala.naglowki[2]];
    const stan = await stanZ(generujTabele({ naglowki, wiersze: mala.wiersze }));
    const k = widok(stan).kolumny[1];
    assert.deepEqual([k.nazwaWyjscie, k.nazwaZapis, k.naglowekZastapiony, k.zostaje], ["kolumna_2", "(nazwa usunięta)", true, true], nazwa);
    const wyjscie = plikWyjsciowy(stan);
    assert.equal(wyjscie.ok, true, nazwa);
    assert.equal(wyjscie.tekst.split("\n")[0], `${mala.naglowki[0]};kolumna_2;${mala.naglowki[2]}`, nazwa);
    const opis = opisPliku(stan);
    assert.equal(opis.kolumny[1].nazwa, "(nazwa usunięta)", nazwa);
    assert.equal(JSON.stringify(opis).includes(grupy[0]), false, nazwa);
  }
});

test("reguła 12 i więcej cyfr po usunięciu znaków niecyfrowych w pliku wyjściowym i w nagłówku (numer z przecinkami)", async () => {
  // Cyfry rozdzielone przecinkami nie są ciągiem wzorca, ale po usunięciu znaków niecyfrowych dają 12 cyfr.
  const grupki = ["123", "456", "789", "012"].join(",");
  const stan = await stanZ(tabela([{ naglowek: "Opis odczytu", wartosc: (i) => (i % 3 === 0 ? `stan ${grupki}` : "zwykły") }]));
  const k = kolumna(stan, "Opis odczytu");
  assert.equal(k.zostaje, false);
  assert.equal(k.mozeWrocic, true, "nie jest trafieniem wzorca, więc można przywrócić");
  const przywrocony = zmienKolumny(stan, [k.indeks], { zostaje: true });
  assert.deepEqual(plikWyjsciowy(przywrocony), { ok: false, kod: "blad_bezpiecznik", wiersz: 2 }, "straż pliku wyjściowego łapie numer po usunięciu znaków niecyfrowych");
  const naglowek = await stanZ(generujTabele({ naglowki: [mala.naglowki[0], `Seria ${grupki}`, mala.naglowki[2]], wiersze: mala.wiersze }));
  assert.equal(widok(naglowek).kolumny[1].nazwaZapis, "(nazwa usunięta)");
  assert.equal(plikWyjsciowy(naglowek).ok, true);
  // Daty, godziny i liczby nie wywołują reguły: mają do 15 cyfr z samej budowy.
  const bezpieczna = await stanZ(tabela([{ naglowek: "Stan", wartosc: (i) => `${123456789 + i},${123456 + i}` }]));
  assert.equal(plikWyjsciowy(bezpieczna).ok, true);
});

test("nagłówek ze znakiem niewidocznym w numerze jest czyszczony przed wzorcami: (nazwa usunięta)", async () => {
  const cyfry = ["12345", ZWSP, "67890"].join("");
  const wpis = (await przygotujOdcisk(generujTabele({ naglowki: [mala.naglowki[0], `Licznik ${cyfry}`, mala.naglowki[2]], wiersze: mala.wiersze })));
  assert.equal(wpis.kolumny[1].nazwa, "(nazwa usunięta)");
  assert.equal(JSON.stringify(wpis).includes(["12345", "67890"].join("")), false);
});

async function przygotujOdcisk(bajty) {
  const { odciskPliku } = await import("../app/lib/odcisk.js");
  return odciskPliku(bajty);
}

test("reguła usuwania wierszy bez czasu pod tabelą tylko dla układu rozpoznanego: Enea co 15 minut zachowuje wszystkie wiersze (plik nieznany)", async () => {
  const e = await generujEneaPortal({ od: "2026-10-01", do: "2026-10-01", krokMinut: 15 });
  const stan = await stanZ(e.csv);
  assert.equal(stan.uklad, "nieznany", "dane co 15 minut to nie układ Enei");
  assert.equal(stan.tabela.dane.length, 96, "wszystkie wiersze danych, bez ucięcia znaczników z minutami");
  assert.equal(stan.tabela.po, 1, "odpadła tylko suma");
  const arkusz = await stanZ(e.xlsx);
  assert.equal(arkusz.tabela.dane.length, 96);
  // Układ rozpoznany dalej traci wiersz „Suma” także przy krótkiej tabeli (reguła 5).
  const krotki = await generujEneaPortal({ od: "2026-10-01", do: "2026-10-01", godzin: 5 });
  const rozpoznany = await stanZ(krotki.csv);
  assert.deepEqual([rozpoznany.uklad, rozpoznany.tabela.dane.length, rozpoznany.tabela.po], ["enea_portal", 5, 1]);
});

test("końcówka liczbowa nazwy kolumny: nagłówek z 40 000 cyfr nie ma czasu kwadratowego (próg 2000 ms)", async () => {
  // Cyfry i litera na końcu: dla dawnego wzorca z leniwym przedrostkiem to najgorszy przypadek (ok. 0,8 s).
  const dlugi = `Wartość ${"7".repeat(40_000)}x`;
  const t0 = performance.now();
  const stan = await stanZ(generujTabele({ naglowki: [mala.naglowki[0], dlugi, mala.naglowki[2]], wiersze: mala.wiersze }));
  const v = widok(stan);
  const czas = performance.now() - t0;
  assert.equal(v.kolumny.length, 3);
  assert.ok(czas < 2000, `${Math.round(czas)} ms`);
  // Grupy kolejnych kolumn o nazwach różniących się liczbą na końcu działają jak dotąd.
  const kolumny = Array.from({ length: 24 }, (_, i) => `H${String(i + 1).padStart(2, "0")}`);
  const doba = await stanZ(generujTabele({ naglowki: ["Data", ...kolumny], wiersze: Array.from({ length: 3 }, (_, d) => [`2026-10-0${d + 1}`, ...kolumny.map((_, i) => `${i + d},5`)]) }));
  assert.equal(widok(doba).grupy.length, 1);
  assert.equal(widok(doba).grupy[0].liczba, 24);
});

test("wystąpienie godziny 3:00: plik zaczynający się od drugiej godziny 3:00 (czasu zimowego) ma pierwszy porządek tej godziny", async () => {
  const wiersze = ["2026-10-25 03:00:00 czasu zimowego;1,5;0", "2026-10-25 05:00:00;0;2,5", "2026-10-25 06:00:00;0;1,5"];
  const csv = ["Dzień;Energia czynna pobrana (1.8.0) po bilansowaniu;Energia czynna oddana (2.8.0) po bilansowaniu", ...wiersze].join("\n") + "\n";
  const stan = await stanZ(utf8(csv));
  assert.equal(stan.uklad, "enea_portal");
  const dane = daneZakresu(stan.uklad, stan.tabela);
  assert.equal(dane.pierwszyPorzadek, porzadek({ rok: 2026, miesiac: 10, dzien: 25 }, 2, 2));
  assert.ok(dane.wiersze.every((w) => w.porzadek >= dane.pierwszyPorzadek && w.porzadek <= dane.ostatniPorzadek));
});

// --- Punkt 20: słowo PPE w trybie ogólnym ---------------------------------------------------------------

const FORMULARZ = {};
const skladaj = async (bajty) => {
  const zestaw = await przygotujZestaw([bajty], { operator: "inny" });
  return { zestaw, w: zlozZgloszenieZestawu({ zestaw, formularz: FORMULARZ, numer: "K7M3-Q9TX", utworzono: "2026-12-01", potwierdzenie: true }) };
};
const typ = (i) => (i % 2 === 0 ? "odczyt PPE" : "odczyt licznika");

test("20: kolumna Typ z „odczyt PPE” zostaje, plik wyjściowy powstaje, zgłoszenie można zapisać", async () => {
  const { zestaw, w } = await skladaj(tabela([{ naglowek: "Typ", wartosc: typ }]));
  const k = kolumna(zestaw.przyjete[0].stanPliku, "Typ");
  assert.deepEqual([k.zostaje, k.rodzaj], [true, "etykieta"]);
  assert.equal(zestaw.przyjete[0].wyjscie.ok, true);
  assert.ok(zestaw.przyjete[0].wyjscie.tekst.includes("odczyt PPE"));
  assert.equal(w.moznaZapisac, true, w.powod);
  assert.deepEqual(w.blokady, []);
});

test("20: ten sam plik z numerem PPE w komórce (także z twardą spacją) ma kolumnę usuniętą bez możliwości przywrócenia", async () => {
  for (const odstep of [" ", NBSP, WASKA, ".", ""]) {
    const bajty = tabela([{ naglowek: "Typ", wartosc: (i) => (i % 2 === 0 ? `odczyt PPE ${zapis(odstep)}` : "odczyt licznika") }]);
    const { zestaw, w } = await skladaj(bajty);
    const stan = zestaw.przyjete[0].stanPliku;
    const k = kolumna(stan, "Typ");
    assert.deepEqual([k.zostaje, k.mozeWrocic], [false, false], JSON.stringify(odstep));
    const po = zmienKolumny(stan, [k.indeks], { zostaje: true });
    assert.equal(kolumna(po, "Typ").zostaje, false);
    assert.equal(w.moznaZapisac, true, "kolumna z numerem jest usunięta, a reszta pliku przechodzi");
    assert.equal(w.zawartosc.some((p) => new TextDecoder().decode(p.bajty).includes(grupy[0])), false);
  }
});

test("20: bezpiecznik: opcja slowoPpe false wyłącza tylko regułę słowa, numer i adres dalej blokują; domyślnie słowo blokuje (tryb Taurona)", () => {
  const linie = (t) => [{ tekst: t, linia: 1 }];
  assert.deepEqual(sprawdzBezpiecznik(linie("odczyt PPE"), []), { linia: 1 });
  assert.equal(sprawdzBezpiecznik(linie("odczyt PPE"), [], { slowoPpe: false }), null);
  assert.deepEqual(sprawdzBezpiecznik(linie(`odczyt ${PPE}`), [], { slowoPpe: false }), { linia: 1 });
  assert.deepEqual(sprawdzBezpiecznik(linie(`PPE: ${PPE}`), [], { slowoPpe: false }), { linia: 1 });
  assert.deepEqual(sprawdzBezpiecznik(linie(["jan", "@", "przyklad.pl PPE"].join("")), [], { slowoPpe: false }), { linia: 1 });
  assert.equal(czyKodPocztowy("00-950"), true);
});

// --- Punkt 21: elicznik_dane z jedną serią -------------------------------------------------------------

test("21: elicznik_dane z jedną serią (tylko pobrana albo tylko oddana): brak klucza zakres, uwaga ZAKRES_BRAK_KIERUNKU, tekst ogolny_zakres_kierunek", async () => {
  const dane = generujElicznikDane({ od: "2026-10-01", do: "2026-10-31" });
  const linie = dane.tekst.split("\n");
  for (const seria of ["pobrana po", "oddana po"]) {
    const bajty = utf8(`${[linie[0], ...linie.slice(1).filter((l) => l.includes(seria))].join("\n")}\n`);
    const zestaw = await przygotujZestaw([bajty]);
    assert.equal(zestaw.uklad, "elicznik_dane", seria);
    assert.equal(zestaw.zakres, null, seria);
    assert.equal(zestaw.zakresKlucz, "ogolny_zakres_kierunek", seria);
    assert.deepEqual(zestaw.uwagi, [{ kod: "ZAKRES_BRAK_KIERUNKU", gdzie: "zakres" }], seria);
    const w = zlozZgloszenieZestawu({ zestaw, formularz: {}, numer: "K7M3-Q9TX", utworzono: "2026-12-01", potwierdzenie: true });
    const z = JSON.parse(new TextDecoder().decode(w.zawartosc[0].bajty));
    assert.equal("zakres" in z, false, seria);
    assert.ok(z.uwagi.some((u) => u.kod === "ZAKRES_BRAK_KIERUNKU"), seria);
  }
});
