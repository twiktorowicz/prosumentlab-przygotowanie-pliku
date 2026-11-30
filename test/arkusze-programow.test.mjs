// N83: czytnik arkuszy na plikach zapisanych przez prawdziwe programy (test/arkusze-programow/).
// Każdy plik to ten sam arkusz z generatora (układ `enea-portal`, wartości „osminy”), otwarty w
// programie i zapisany jako XLSX, z nazwą programu wpisaną w komórce A2 (to wiersz przed nagłówkiem).
// Pliku źródłowego nie ma w repozytorium: test buduje go w pamięci generatorem z tymi samymi opcjami.
//
// Plik idzie tą samą drogą co w aplikacji: odczytajPlik (czytnik arkusza, tabela, układ i role trybu
// ogólnego), potem widok kolumn i plik wyjściowy. Wynik ma mieć te same wiersze danych co odczyt
// pliku źródłowego, znak w znak: nagłówek, dane, wiersz po danych, kolumny z rolami i plik wyjściowy.
// Różnić się mogą tylko liczba wierszy odrzuconych przed nagłówkiem oraz opis arkusza (liczba i
// numer arkusza, znacznik dat z liczb), bo program może dodać własny arkusz albo zapisać daty
// jako liczby. Lista sześciu nazw jest zamknięta: brak pliku też oblewa test.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

import { odczytajPlik, plikWyjsciowy, widok } from "../app/lib/ogolny.js";
import { generujEneaPortal } from "../narzedzia/generator.mjs";

const KATALOG = fileURLToPath(new URL("./arkusze-programow/", import.meta.url));
const OCZEKIWANE = ["arkusze-google.xlsx", "excel-komputer.xlsx", "excel-przegladarka.xlsx", "gridcraft.xlsx", "libreoffice.xlsx", "numbers.xlsx"];

const wczytaj = (nazwa) => new Uint8Array(readFileSync(join(KATALOG, nazwa)));
const zrodlo = await generujEneaPortal({ wartosci: "osminy" });
const odczytZrodla = await odczytajPlik(zrodlo.xlsx);

test("N83: katalog ma dokładnie sześć plików .xlsx z oczekiwanymi nazwami", () => {
  const pliki = readdirSync(KATALOG).filter((n) => /\.xlsx$/i.test(n)).sort();
  assert.deepEqual(pliki, OCZEKIWANE);
});

test("N83: plik źródłowy z generatora jest odczytany jako układ enea_portal w trybie ogólnym", () => {
  assert.equal(odczytZrodla.ok, true);
  assert.equal(odczytZrodla.tryb, "ogolny");
  assert.equal(odczytZrodla.stan.uklad, "enea_portal");
  assert.ok(odczytZrodla.stan.tabela.dane.length > 700, "dane z całego miesiąca");
  assert.equal(odczytZrodla.stan.tabela.po, 1, "wiersz „Suma” pod danymi");
});

// Wzorzec niezależny od czytnika: wiersze csv, które zwraca to samo wywołanie generatora co plik źródłowy
// (te same dane, zapisane jako tekst, bez czytnika arkuszy). Nagłówek i wiersze danych z odczytu pliku
// źródłowego mają być znak w znak takie same, więc błąd czytnika wspólny dla pliku źródłowego i plików z
// programów (oba idą tą samą drogą) nie przejdzie niezauważony.
test("N83: nagłówek i wiersze danych z odczytu pliku źródłowego równają się wierszom csv z tego samego wywołania generatora", () => {
  const wiersze = new TextDecoder().decode(zrodlo.csv).split("\n").map((w) => w.split(";"));
  const { naglowek, dane, po } = odczytZrodla.stan.tabela;
  const poczatek = wiersze.findIndex((w) => w.join(";") === naglowek.join(";"));
  assert.ok(poczatek >= 0, "nagłówek jest w csv");
  assert.equal(wiersze.filter((w) => w.join(";") === naglowek.join(";")).length, 1, "nagłówek raz");
  assert.ok(dane.length > 700);
  assert.deepEqual(wiersze.slice(poczatek + 1, poczatek + 1 + dane.length), dane, "wiersze danych");
  // Po danych w csv jest tylko to, co czytnik uznał za wiersze po danych, i pusta linia po ostatnim LF.
  assert.equal(wiersze.length, poczatek + 1 + dane.length + po + 1);
  assert.deepEqual(wiersze.at(-1), [""]);
  assert.ok(!new TextDecoder().decode(zrodlo.csv).includes('"'), "csv bez cudzysłowów: podział po średniku wystarcza");
});

for (const nazwa of OCZEKIWANE) {
  test(`N83: ${nazwa}: te same wiersze danych i ten sam układ co plik źródłowy`, async () => {
    const o = await odczytajPlik(wczytaj(nazwa));
    assert.equal(o.ok, true, `odczyt: ${o.kod}`);
    assert.equal(o.tryb, "ogolny");
    const stan = o.stan;
    const wzor = odczytZrodla.stan;
    assert.equal(stan.uklad, wzor.uklad, "rozpoznany układ");

    // Tabela: wszystko poza liczbą wierszy przed nagłówkiem jest takie samo, znak w znak.
    const { przed, ...tabela } = stan.tabela;
    const { przed: przedWzoru, ...tabelaWzoru } = wzor.tabela;
    assert.ok(Number.isInteger(przed) && przed >= 0, "liczba wierszy przed nagłówkiem");
    assert.ok(Number.isInteger(przedWzoru));
    assert.deepEqual(tabela, tabelaWzoru);
    assert.deepEqual(stan.ppe, wzor.ppe, "numer punktu poboru z opisu");
    assert.deepEqual(stan.kolumny, wzor.kolumny, "kolumny i role z układu");

    // Opis arkusza: liczba, numer i znacznik dat z liczb mogą się różnić; pominięte komórki nie.
    assert.ok(Number.isInteger(stan.arkusz.liczba) && stan.arkusz.liczba >= 1, "liczba arkuszy");
    assert.ok(Number.isInteger(stan.arkusz.numer) && stan.arkusz.numer >= 1 && stan.arkusz.numer <= stan.arkusz.liczba, "numer arkusza");
    assert.equal(typeof stan.arkusz.datyZLiczb, "boolean");
    assert.equal(stan.arkusz.pominieteKomorki, wzor.arkusz.pominieteKomorki);

    // Widok trybu ogólnego: poza liczbą odrzuconych wierszy przed nagłówkiem i opisem arkusza taki sam.
    const { odrzuconePrzed, arkusz, komunikaty, ...reszta } = widok(stan);
    const { odrzuconePrzed: przedWidoku, arkusz: arkuszWzoru, komunikaty: komunikatyWzoru, ...restaWzoru } = widok(wzor);
    assert.equal(odrzuconePrzed, przed);
    assert.equal(przedWidoku, przedWzoru);
    assert.deepEqual(reszta, restaWzoru);
    assert.deepEqual(
      komunikaty.map((k) => k.klucz).filter((k) => k !== "ogolny_pominiete"),
      komunikatyWzoru.map((k) => k.klucz).filter((k) => k !== "ogolny_pominiete"),
    );
    assert.ok(arkusz && arkuszWzoru);

    // Plik wyjściowy (to, co trafia do zgłoszenia): bajt w bajt taki sam.
    const wyjscie = plikWyjsciowy(stan);
    const wyjscieWzoru = plikWyjsciowy(wzor);
    assert.equal(wyjscie.ok, true);
    assert.equal(wyjscieWzoru.ok, true);
    assert.equal(wyjscie.tekst, wyjscieWzoru.tekst);
    assert.equal(wyjscie.crc, wyjscieWzoru.crc);
  });
}
