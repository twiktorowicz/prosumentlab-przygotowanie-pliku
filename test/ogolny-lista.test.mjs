// Lista kolumn trybu ogólnego do pokazania na stronie (app/lib/ogolny-lista.js): grupy kolejnych
// kolumn jako jedna pozycja, rozwijanie grupy, przycinanie tekstów z pliku. Dane tylko z generatora.
//
// Testy: N40a (24 kolumny godzin jako jedna pozycja z jednym polem wyboru, po rozwinięciu 24 pozycje;
// trzy kolumny osobno; kolumna z inną propozycją dzieli grupę), przycinanie nazwy do 60 znaków.

import { test } from "node:test";
import assert from "node:assert/strict";

import { odczytajPlik, widok, zmienKolumny } from "../app/lib/ogolny.js";
import { MAKS_ZNAKOW_PODGLADU, przytnij, wierszeKolumn } from "../app/lib/ogolny-lista.js";
import { generujPgeEbok, generujTabele } from "../narzedzia/generator.mjs";

const stanZ = async (bajty) => {
  const w = await odczytajPlik(bajty);
  assert.equal(w.ok, true, w.kod);
  return w.stan;
};
const godziny = (od, doN) => Array.from({ length: doN - od + 1 }, (_, i) => `H${String(od + i).padStart(2, "0")}`);
const tabelaZGodzinami = (naglowki) =>
  generujTabele({
    naglowki: ["Data", ...naglowki],
    wiersze: Array.from({ length: 4 }, (_, i) => [`2026-10-0${i + 1}`, ...naglowki.map((_, j) => `${i + j},5`)]),
  });

test("N40a: plik PGE: 24 kolumny godzin to jedna pozycja, po rozwinięciu 24 osobne pozycje; decyzja klienta w układzie rozpoznanym jest bez skutku", async () => {
  const stan = await stanZ(generujPgeEbok({ od: "2026-10-01", do: "2026-10-05" }).bajty);
  const v = widok(stan);
  const wiersze = wierszeKolumn(v);
  assert.deepEqual(wiersze.map((w) => w.nazwa), ["KodPP", "DataOdczytu", "Kierunek", "H01 – H24"]);
  const grupa = wiersze[3];
  assert.deepEqual(grupa.grupa, { od: "H01", do: "H24", liczba: 24 });
  assert.equal(grupa.indeksy.length, 24);
  assert.equal(grupa.zostaje, true);
  assert.equal(grupa.rola, "godziny_doby");
  assert.equal(grupa.kluczRodzaju, "ogolny_rodzaj_liczba");
  assert.deepEqual(grupa.probka, v.kolumny[grupa.indeksy[0]].probka, "wartości z pierwszej kolumny");
  // KodPP: usunięta bez możliwości przywrócenia, z powodem.
  assert.deepEqual([wiersze[0].zostaje, wiersze[0].mozeWrocic, wiersze[0].kluczPowodu, wiersze[0].probka], [false, false, "ogolny_powod_punkt", []]);
  // Rozwinięcie grupy (pierwsza kolumna w zbiorze): 27 pozycji, bez grup.
  const osobno = wierszeKolumn(v, new Set([grupa.indeksy[0]]));
  assert.equal(osobno.length, 27);
  assert.equal(osobno.every((w) => w.grupa === null), true);
  assert.deepEqual(osobno.slice(3, 6).map((w) => w.nazwa), ["H01", "H02", "H03"]);
  // Układ rozpoznany ma kolumny stałe: grupa nie jest do zmiany, a próba usunięcia jej nic nie zmienia.
  assert.equal(grupa.mozeWrocic, false);
  const po = widok(zmienKolumny(stan, grupa.indeksy, { zostaje: false }));
  const poGrupa = wierszeKolumn(po)[3];
  assert.deepEqual([poGrupa.zostaje, poGrupa.mozeWrocic, poGrupa.kluczPowodu], [true, false, null]);
});

test("N40a: grupa 24 kolumn godzin w pliku nieznanym: decyzja klienta dla całej grupy dotyczy wszystkich 24 kolumn, bez dopisku powodu", async () => {
  const stan = await stanZ(tabelaZGodzinami(godziny(1, 24)));
  const grupa = wierszeKolumn(widok(stan))[1];
  assert.deepEqual([grupa.grupa.liczba, grupa.zostaje, grupa.mozeWrocic], [24, true, true]);
  const po = widok(zmienKolumny(stan, grupa.indeksy, { zostaje: false }));
  const poGrupa = wierszeKolumn(po)[1];
  assert.deepEqual([poGrupa.zostaje, poGrupa.mozeWrocic, poGrupa.kluczPowodu], [false, true, null], "usunięta przez klienta: bez dopisku powodu");
});

test("N40a: trzy kolejne kolumny H01–H03 są osobnymi pozycjami; kolumna z inną propozycją dzieli grupę", async () => {
  const trzy = widok(await stanZ(tabelaZGodzinami(godziny(1, 3))));
  assert.deepEqual(wierszeKolumn(trzy).map((w) => w.nazwa), ["Data", "H01", "H02", "H03"]);
  assert.equal(wierszeKolumn(trzy).every((w) => w.grupa === null), true);
  // Osiem kolumn, jedna w środku z tą samą wartością w każdym wierszu (inna propozycja: usunięta).
  const naglowki = godziny(1, 8);
  const tabela = generujTabele({
    naglowki: ["Data", ...naglowki],
    wiersze: Array.from({ length: 4 }, (_, i) => [`2026-10-0${i + 1}`, ...naglowki.map((n, j) => (n === "H05" ? "7,5" : `${i + j},5`))]),
  });
  const v = widok(await stanZ(tabela));
  assert.equal(v.kolumny.find((k) => k.nazwa === "H05").zostaje, false);
  const wiersze = wierszeKolumn(v);
  assert.deepEqual(wiersze.map((w) => w.nazwa), ["Data", "H01 – H04", "H05", "H06", "H07", "H08"]);
  assert.equal(wiersze[1].grupa.liczba, 4);
  assert.equal(wiersze[2].zostaje, false);
  assert.equal(wiersze[2].kluczPowodu, "ogolny_powod_stala");
});

test("pusta kolumna nie ma dopisku powodu, tylko rodzaj", async () => {
  const tabela = generujTabele({ naglowki: ["Data", "Pobór [kWh]", "Uwagi"], wiersze: Array.from({ length: 4 }, (_, i) => [`2026-10-0${i + 1}`, `${i},5`, ""]) });
  const wiersze = wierszeKolumn(widok(await stanZ(tabela)));
  const pusta = wiersze.find((w) => w.nazwa === "Uwagi");
  assert.deepEqual([pusta.zostaje, pusta.kluczRodzaju, pusta.kluczPowodu], [false, "ogolny_rodzaj_pusta", null]);
});

test("przytnij: tekst z pliku do 60 znaków z wielokropkiem, bez ucinania w środku pary zastępczej", () => {
  assert.equal(MAKS_ZNAKOW_PODGLADU, 60);
  assert.equal(przytnij("krótka nazwa"), "krótka nazwa");
  assert.equal(przytnij("x".repeat(60)), "x".repeat(60));
  assert.equal(przytnij("x".repeat(61)), `${"x".repeat(60)}…`);
  const emoji = "\u{1F600}".repeat(61);
  assert.equal([...przytnij(emoji)].length, 61, "60 znaków i wielokropek");
  assert.equal(przytnij(emoji).endsWith("…"), true);
  assert.equal(przytnij("abcdef", 3), "abc…");
  assert.equal(przytnij(12), "12");
});

test("grupa kolumn ma jedną rolę: kolumna z inną propozycją roli (liczby całkowite w kolumnie godziny) dzieli grupę", async () => {
  const naglowki = ["Godz1", "Godz2", "Godz3", "Godz4", "Godz5"];
  const tabela = generujTabele({
    naglowki: ["Data", ...naglowki],
    wiersze: Array.from({ length: 6 }, (_, i) => [`2026-10-0${i + 1}`, String(i + 1), `${i},5`, `${i},6`, `${i},7`, `${i},8`]),
  });
  const v = widok(await stanZ(tabela));
  // Pierwsza kolumna ma wartości całkowite od 0 do 24 i rolę „godzina”, pozostałe nie.
  assert.deepEqual(v.kolumny.map((k) => k.rola), ["data", "godzina", "nie_wiem", "nie_wiem", "nie_wiem", "nie_wiem"]);
  const wiersze = wierszeKolumn(v);
  assert.deepEqual(wiersze.map((w) => w.nazwa), ["Data", "Godz1", "Godz2 – Godz5"]);
  assert.equal(wiersze[2].grupa.liczba, 4);
  assert.equal(wiersze[2].rola, "nie_wiem");
  assert.equal(wiersze[1].rola, "godzina");
  // Każda pozycja grupy ma jedną rolę i jedno źródło roli.
  for (const w of wiersze.filter((x) => x.grupa)) assert.equal(new Set(w.indeksy.map((i) => `${v.kolumny[i].rola}/${v.kolumny[i].rolaZrodlo}`)).size, 1);
});

test("plik wyjściowy nie jest składany od nowa, gdy zbiór kolumn się nie zmienił (zmiana roli i jednostki), a zmiana kolumn daje nowy plik", async () => {
  const { plikWyjsciowy, zmienJednostke, zmienRole } = await import("../app/lib/ogolny.js");
  const tabela = generujTabele({ naglowki: ["Data i godzina", "Pobór [kWh]", "Oddanie [kWh]"], wiersze: Array.from({ length: 6 }, (_, i) => [`2026-10-0${i + 1} 01:00`, `${i},5`, `${i},6`]) });
  const stan = await stanZ(tabela);
  const wynik = plikWyjsciowy(stan);
  assert.equal(wynik.ok, true);
  const poRoli = zmienRole(stan, [1], "nie_wiem");
  const poJednostce = zmienJednostke(poRoli, "Wh");
  assert.notEqual(poJednostce, stan);
  assert.equal(plikWyjsciowy(poRoli), wynik, "ten sam obiekt wyniku, bez ponownego bezpiecznika");
  assert.equal(plikWyjsciowy(poJednostce), wynik);
  const bezOddania = zmienKolumny(stan, [2], { zostaje: false });
  const inny = plikWyjsciowy(bezOddania);
  assert.notEqual(inny, wynik);
  assert.equal(inny.tekst.split("\n")[0], "Data i godzina;Pobór [kWh]");
  // Powrót do poprzedniego zbioru kolumn daje poprzedni wynik, a plik tej samej tabeli z innym zbiorem nie myli się z nim.
  assert.equal(plikWyjsciowy(zmienKolumny(bezOddania, [2], { zostaje: true })), wynik);
});
