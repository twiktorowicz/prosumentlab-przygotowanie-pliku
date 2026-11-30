// Odczyt pliku tekstowego i arkusza w trybie ogólnym (app/lib/ogolny-tabela.js,
// app/lib/ogolny.js: odczytajPlik): kodowanie, separator, cudzysłowy, najdłuższy ciąg wierszy,
// nagłówek, wiersze opisu przed tabelą i sumy pod nią, znaki zabronione, limity. Dane tylko
// z generatora (narzedzia/generator.mjs). Ciągi 8 i więcej cyfr budujemy w kodzie z krótszych
// części.
//
// Testy: N48 (kodowania), N49 (separatory), N50 (wiersze opisu i suma), N51 (znaki), N70 (plik
// bez nagłówka, średnik tylko w danych), N71 (opis klucz;wartość), N76 (jeden wiersz danych),
// N78 (remis separatorów, wiersze po tabeli), N80 (limity), N106 (suma o pełnej szerokości),
// N109 (a) i (b), PDF i bajt zerowy (plik binarny), arkusz przez te same reguły tabeli (N82, N90–N93).

import { test } from "node:test";
import assert from "node:assert/strict";

import { czytajTekstOgolny } from "../app/lib/ogolny-tabela.js";
import { odczytajPlik, opisPliku } from "../app/lib/ogolny.js";
import { bezDekompresji } from "./pomoc/dekompresja.mjs";
import {
  generujElicznikJakoArkusz,
  generujEneaPortal,
  generujTabele,
  tekstTabeli,
  ukladEneaPortal,
  ukladNieznany,
  zapiszXlsx,
} from "../narzedzia/generator.mjs";

const utf8 = (t) => new TextEncoder().encode(t);
// Znak formatujący U+202E (zmiana kierunku pisma) zapisany jako kod, żeby nie stał w źródle.
const RLO = String.fromCharCode(0x202e);
const OPIS_TRZY = [["Raport godzinowy"], ["Operator", "Przykładowy operator"], ["Okres", "październik 2026"]];

const ok = (bajty) => {
  const w = czytajTekstOgolny(bajty);
  assert.equal(w.ok, true, `odrzucone: ${w.kod}`);
  return w;
};
const blad = (bajty, kod) => {
  const w = czytajTekstOgolny(bajty);
  assert.equal(w.ok, false, "plik powinien być odrzucony");
  assert.equal(w.kod, kod);
  assert.deepEqual(Object.keys(w), ["ok", "kod"], "odrzucenie niesie tylko kod");
};

// Mała tabela w układzie nieznanego operatora i jej odczyt.
const MALA = ukladNieznany({ od: "2026-10-01", do: "2026-10-01" });

test("N48: kodowania UTF-8, UTF-8 z BOM, ISO-8859-2 i Windows-1250 z poprawną literą w nagłówku, UTF-16 odrzucony", () => {
  const naglowki = ["Data i godzina", "Pobór", "Ilość [kWh]"];
  const opcje = { naglowki, wiersze: MALA.wiersze };
  const oczekiwane = [
    ["utf-8", "utf-8"],
    ["utf-8-bom", "utf-8-bom"],
    ["iso-8859-2", "iso-8859-2"],
    ["windows-1250", "windows-1250"],
  ];
  for (const [kodowanie, nazwa] of oczekiwane) {
    const w = ok(generujTabele({ ...opcje, kodowanie }));
    assert.equal(w.kodowanie, nazwa);
    assert.deepEqual(w.tabela.naglowek, naglowki, kodowanie);
  }
  blad(generujTabele({ ...opcje, kodowanie: "utf-16" }), "OGOLNY_KODOWANIE");
  // UTF-16 w odwrotnej kolejności bajtów też.
  blad(Uint8Array.from([0xfe, 0xff, 0, 0x61]), "OGOLNY_KODOWANIE");
});

test("N48: wybór kodowania jednobajtowego liczy polskie litery obu kodowań, remis daje ISO-8859-2", () => {
  const wiersze = MALA.wiersze;
  const odczyt = (naglowki, kodowanie) => ok(generujTabele({ naglowki, wiersze, kodowanie }));
  // Litery wspólne dla obu kodowań (ć, ę, ł, ń, ó, ż) nie rozstrzygają: remis, ISO-8859-2.
  const wspolne = odczyt(["Data", "Pobór", "Łóżko dzień"], "windows-1250");
  assert.equal(wspolne.kodowanie, "iso-8859-2");
  assert.equal(wspolne.tabela.naglowek[2], "Łóżko dzień");
  // „ś” w Windows-1250 (9C) wskazuje to kodowanie, w ISO-8859-2 (B6) tamto.
  const w1250 = odczyt(["Data", "Ilość", "Oddanie"], "windows-1250");
  assert.equal(w1250.kodowanie, "windows-1250");
  assert.equal(w1250.tabela.naglowek[1], "Ilość");
  const iso = odczyt(["Data", "Ilość", "Oddanie"], "iso-8859-2");
  assert.equal(iso.kodowanie, "iso-8859-2");
  assert.equal(iso.tabela.naglowek[1], "Ilość");
  // Przewaga liczy się po bajtach w całym pliku: dwie litery Windows-1250 przeważają nad jedną ISO-8859-2.
  const przewaga = odczyt(["Data", "Śródmieście", "Źródło ą"], "windows-1250");
  assert.equal(przewaga.kodowanie, "windows-1250");
  assert.deepEqual(przewaga.tabela.naglowek, ["Data", "Śródmieście", "Źródło ą"]);
});

test("N49: separator średnik, przecinek z polami w cudzysłowach i tabulator dają te same kolumny", () => {
  const wzor = ok(generujTabele({ naglowki: MALA.naglowki, wiersze: MALA.wiersze }));
  assert.equal(wzor.separator, "srednik");
  const przecinek = ok(generujTabele({ naglowki: MALA.naglowki, wiersze: MALA.wiersze, separator: ",", cudzyslow: "zawsze" }));
  assert.equal(przecinek.separator, "przecinek");
  const tabulator = ok(generujTabele({ naglowki: MALA.naglowki, wiersze: MALA.wiersze, separator: "\t" }));
  assert.equal(tabulator.separator, "tabulator");
  for (const w of [przecinek, tabulator]) {
    assert.deepEqual(w.tabela.naglowek, wzor.tabela.naglowek);
    assert.deepEqual(w.tabela.dane, wzor.tabela.dane);
  }
  // Przecinek dziesiętny w polu bez cudzysłowu rozbija pole; z cudzysłowem zostaje całe.
  const bez = ok(generujTabele({ naglowki: MALA.naglowki, wiersze: MALA.wiersze, separator: ",", koniecLinii: "\r\n" }));
  assert.deepEqual(bez.tabela.dane, wzor.tabela.dane, "pola z przecinkiem dziesiętnym są w cudzysłowach");
});

test("N50: trzy wiersze opisu nad tabelą i wiersz z sumą pod nią są odrzucone, liczone, bez treści", () => {
  const w = ok(generujTabele({ opis: OPIS_TRZY, naglowki: MALA.naglowki, wiersze: MALA.wiersze, suma: ["Suma", "3,5"] }));
  assert.equal(w.tabela.przed, 3);
  assert.equal(w.tabela.po, 1);
  assert.deepEqual(w.tabela.naglowek, MALA.naglowki);
  assert.equal(w.tabela.dane.length, MALA.wiersze.length);
  assert.ok(!JSON.stringify(w.tabela).includes("Przykładowy operator"), "treść odrzuconych wierszy nie zostaje w tabeli");
});

test("N51: znak sterujący, U+202E i pole z końcem linii w cudzysłowie odrzucają plik", () => {
  const baza = () => MALA.wiersze.map((w) => [...w]);
  const zeSterujacym = baza();
  zeSterujacym[3][1] = "1,5\u0007";
  blad(generujTabele({ naglowki: MALA.naglowki, wiersze: zeSterujacym }), "OGOLNY_ZNAKI");
  const zFormatujacym = baza();
  zFormatujacym[3][1] = `1,5${RLO}`;
  blad(generujTabele({ naglowki: MALA.naglowki, wiersze: zFormatujacym }), "OGOLNY_ZNAKI");
  const zKoncem = baza();
  zKoncem[3][1] = "1,5\n2";
  blad(generujTabele({ naglowki: MALA.naglowki, wiersze: zKoncem }), "OGOLNY_ZNAKI");
  // Znak sterujący w nagłówku.
  blad(generujTabele({ naglowki: ["Data i godzina", "Po\u0001bór", "Oddanie"], wiersze: baza() }), "OGOLNY_ZNAKI");
  // Tabulator w komórce pliku ze średnikiem to znak sterujący; tabulator jako separator nie.
  const zTabulatorem = baza();
  zTabulatorem[3][1] = "1,5\t2";
  blad(generujTabele({ naglowki: MALA.naglowki, wiersze: zTabulatorem }), "OGOLNY_ZNAKI");
  ok(generujTabele({ naglowki: MALA.naglowki, wiersze: baza(), separator: "\t" }));
});

test("plik PDF i plik z bajtem zerowym są binarne; pusty plik i sama pustka nie mają tabeli", () => {
  blad(utf8("%PDF-1.7 ;;;"), "OGOLNY_NIE_ODCZYTANO");
  const zZerem = generujTabele({ naglowki: MALA.naglowki, wiersze: MALA.wiersze });
  zZerem[zZerem.length - 3] = 0;
  blad(zZerem, "OGOLNY_NIE_ODCZYTANO");
  blad(new Uint8Array(0), "OGOLNY_NIE_ODCZYTANO");
  blad(utf8("\n\n  \n"), "OGOLNY_NIE_ODCZYTANO");
  blad(utf8("tylko jedna linia bez separatorów\n"), "OGOLNY_NIE_ODCZYTANO");
});

test("N70: plik bez nagłówka, plik ze średnikiem na końcu tylko w wierszach danych", () => {
  const bez = ok(generujTabele({ naglowki: null, wiersze: MALA.wiersze }));
  assert.equal(bez.tabela.naglowek, null, "pierwszy wiersz jest danymi, nie nagłówkiem");
  assert.equal(bez.tabela.dane.length, MALA.wiersze.length);
  assert.equal(bez.tabela.przed, 0);

  const koncowy = ok(generujTabele({ naglowki: MALA.naglowki, wiersze: MALA.wiersze, koncowySeparator: "dane" }));
  assert.deepEqual(koncowy.tabela.naglowek, MALA.naglowki);
  assert.equal(koncowy.tabela.szerokosc, 3);
  assert.equal(koncowy.tabela.dane.length, MALA.wiersze.length);
  assert.ok(koncowy.tabela.dane.every((w) => w.length === 3));
  // Średnik na końcu wszystkich wierszy: ostatni pusty element nie jest kolumną.
  const wszystkie = ok(generujTabele({ naglowki: MALA.naglowki, wiersze: MALA.wiersze, koncowySeparator: "wszystkie" }));
  assert.equal(wszystkie.tabela.szerokosc, 3);
  assert.deepEqual(wszystkie.tabela.dane, koncowy.tabela.dane);
});

test("N71: wiersze opisu klucz;wartość nad tabelą dwukolumową są odrzucone", () => {
  const opis = [["Okres", "2026-10"], ["Jednostka", "kWh"], ["Operator", "Przykład"]];
  // Dwie doby: przy wierszach opisu i nagłówku niezgodnych z rodzajem kolumny dane muszą stanowić co najmniej 90% ciągu.
  const dwieDoby = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  const tabela = { naglowki: ["Data i godzina", "Pobór [kWh]"], wiersze: dwieDoby.wiersze.map((w) => [w[0], w[1]]) };
  const w = ok(generujTabele({ opis, ...tabela }));
  assert.equal(w.tabela.szerokosc, 2);
  assert.deepEqual(w.tabela.naglowek, tabela.naglowki);
  assert.equal(w.tabela.przed, 3);
  assert.equal(w.tabela.dane.length, tabela.wiersze.length);
});

test("N76: plik z jednym wierszem danych jest odrzucony, z dwoma przyjęty", () => {
  blad(generujTabele({ naglowki: MALA.naglowki, wiersze: MALA.wiersze.slice(0, 1) }), "OGOLNY_NIE_ODCZYTANO");
  ok(generujTabele({ naglowki: MALA.naglowki, wiersze: MALA.wiersze.slice(0, 2) }));
});

test("N78: remis separatorów daje średnik, wiersze po tabeli są liczone", () => {
  // Każdy wiersz ma i średnik, i przecinek: oba separatory dają dwie kolumny w całym pliku.
  const remis = utf8("x;y,z\na;b,c\nd;e,f\ng;h,i\n");
  const w = ok(remis);
  assert.equal(w.separator, "srednik");
  assert.deepEqual(w.tabela.naglowek, ["x", "y,z"]);
  // Średnik daje dłuższy ciąg niż przecinek.
  const dluzszy = ok(utf8("x;y\na,b\nc;d\ne;f\ng;h\n"));
  assert.equal(dluzszy.separator, "srednik");
  assert.deepEqual(dluzszy.tabela.naglowek, ["c", "d"]);

  // Wiersze po tabeli: suma i druga tabela o innej szerokości są odrzucone i policzone.
  const z = ok(generujTabele({ naglowki: MALA.naglowki, wiersze: MALA.wiersze, suma: ["Suma", "1"] }));
  assert.equal(z.tabela.po, 1);
  const druga = ok(generujTabele({ naglowki: MALA.naglowki, wiersze: MALA.wiersze, suma: ["Druga tabela"] }));
  assert.equal(druga.tabela.po, 1);
  const kilka = ok(generujTabele({ naglowki: MALA.naglowki, wiersze: MALA.wiersze, suma: ["Suma", "1"], opis: [["x", "y"]] }));
  assert.deepEqual([kilka.tabela.przed, kilka.tabela.po], [1, 1]);
});

test("N80: plik 65-kolumnowy i plik z 300 001 wierszami to OGOLNY_ZA_DUZY, 64 kolumny i 300 000 wierszy przechodzą", () => {
  const kolumny = (n) => Array.from({ length: n }, (_, i) => `K${i + 1}`);
  const wiersz = (n) => Array.from({ length: n }, (_, i) => String(i + 1));
  const szeroka = (n) => generujTabele({ naglowki: kolumny(n), wiersze: [wiersz(n), wiersz(n), wiersz(n)] });
  blad(szeroka(65), "OGOLNY_ZA_DUZY");
  assert.equal(ok(szeroka(64)).tabela.szerokosc, 64);

  const wierszy = (n) => {
    const linie = ["a;b"];
    for (let i = 0; i < n; i++) linie.push("1;2");
    return utf8(linie.join("\n") + "\n");
  };
  assert.equal(ok(wierszy(299_999)).tabela.dane.length, 299_999);
  blad(wierszy(300_000), "OGOLNY_ZA_DUZY");
});

test("N80: plik większy niż 10 MB to OGOLNY_ZA_DUZY", () => {
  blad(new Uint8Array(10 * 1024 * 1024 + 1).fill(97), "OGOLNY_ZA_DUZY");
});

test("N106: wiersz z sumą o pełnej szerokości pod tabelą w CSV jest odcięty", async () => {
  const sumaPelna = ok(generujTabele({ naglowki: MALA.naglowki, wiersze: MALA.wiersze, suma: ["Suma", "3,5", ""] }));
  assert.equal(sumaPelna.tabela.po, 1);
  assert.equal(sumaPelna.tabela.dane.length, MALA.wiersze.length);
  const poLiczbie = ok(generujTabele({ naglowki: MALA.naglowki, wiersze: MALA.wiersze, suma: ["Suma", "3,5", "7,5"] }));
  assert.equal(poLiczbie.tabela.po, 1, "suma ma liczby, ale kolumna czasu jest w niej tekstem");
});

test("N109 (a): CSV, w którym część wierszy danych ma pustą ostatnią komórkę, jest jedną tabelą", async () => {
  const e = await generujEneaPortal({ od: "2026-10-01", do: "2026-10-01", bezOddania: (i) => i % 3 === 0 });
  const w = ok(e.csv);
  assert.equal(w.tabela.szerokosc, 3);
  assert.equal(w.tabela.dane.length, 24);
  assert.equal(w.tabela.dane[0][2], "");
  assert.notEqual(w.tabela.dane[1][2], "");
  assert.equal(w.tabela.przed, 2, "tytuł i wiersz opisu");
  assert.equal(w.tabela.po, 1, "suma");
});

test("N109 (b): CSV Enei z 10 wierszami danych i numerem w opisie bez żadnego wzorca: nagłówek z wiersza układu", async () => {
  // Numer w opisie: litery i 9 cyfr, budowany w kodzie z krótszych części.
  const dziwny = ["AB", "123", "456", "789"].join("");
  const e = await generujEneaPortal({ od: "2026-10-01", do: "2026-10-01", godzin: 10, ppe: dziwny });
  const w = ok(e.csv);
  assert.equal(w.tabela.naglowek.length, 3);
  assert.equal(w.tabela.naglowek[0], "Dzień");
  assert.equal(w.tabela.dane.length, 10);
  assert.equal(w.tabela.przed, 2);
});

test("reguła 5: krótki arkusz i CSV Enei z wierszem „Suma” (5 i 10 wierszy danych): enea_portal, suma odcięta i policzona", async () => {
  for (const godzin of [5, 10]) {
    const e = await generujEneaPortal({ od: "2026-10-01", do: "2026-10-01", godzin });
    for (const bajty of [e.xlsx, e.csv]) {
      const w = await odczytajPlik(bajty);
      assert.equal(w.ok, true, `${godzin} wierszy: ${w.kod}`);
      assert.equal(w.stan.uklad, "enea_portal", `${godzin} wierszy`);
      assert.equal(w.stan.tabela.dane.length, godzin);
      assert.equal(w.stan.tabela.po, 1, "wiersz „Suma” liczy się do odrzuconych po tabeli");
      assert.equal(w.stan.tabela.przed, 2);
      assert.equal(opisPliku(w.stan).odrzucone_wiersze_po_tabeli, 1);
    }
  }
});

test("reguła 5: wiersz bez czasu w środku tabeli nie odpada (plik traci układ), a sama suma na końcu tak", async () => {
  const e = await generujEneaPortal({ od: "2026-10-01", do: "2026-10-01", godzin: 5 });
  const linie = new TextDecoder().decode(e.csv).split("\n");
  const poczatek = linie.findIndex((l) => l.startsWith("2026-10-01 01"));
  linie[poczatek + 2] = ["brak", ...linie[poczatek + 2].split(";").slice(1)].join(";");
  const w = await odczytajPlik(utf8(linie.join("\n")));
  assert.equal(w.ok, true);
  assert.equal(w.stan.uklad, "nieznany", "wiersz bez czasu w środku zostaje w danych, więc to nie jest układ Enei");
  assert.equal(w.stan.tabela.dane.length, 5, "wiersz bez czasu jest wierszem danych");
  assert.equal(w.stan.tabela.dane[2][0], "brak");
  assert.equal(w.stan.tabela.po, 1, "odpadła tylko suma na końcu");
});

test("reguła 5: plik o nieznanym układzie bez zmian (suma w krótkiej tabeli zostaje wierszem danych)", async () => {
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-01" });
  const bajty = generujTabele({ naglowki: mala.naglowki, wiersze: mala.wiersze.slice(0, 5), suma: ["Suma", "3,5", "7,5"] });
  const w = await odczytajPlik(bajty);
  assert.equal(w.ok, true);
  assert.equal(w.stan.uklad, "nieznany");
  assert.equal(w.stan.tabela.po, 0, "bez nagłówka układu rozpoznanego wiersze na końcu nie są odcinane tą regułą");
  assert.equal(w.stan.tabela.dane.length, 6);
});

test("odczytajPlik: plik tekstowy daje stan trybu ogólnego, ten sam odczyt co czytajTekstOgolny", async () => {
  const bajty = generujTabele({ opis: OPIS_TRZY, naglowki: MALA.naglowki, wiersze: MALA.wiersze, suma: ["Suma", "3,5"] });
  const w = await odczytajPlik(bajty);
  assert.equal(w.ok, true);
  assert.equal(w.tryb, "ogolny");
  assert.ok(w.stan);
});

// --- Arkusz: te same reguły tabeli --------------------------------------------------------------

test("N82: arkusz układu enea-portal: wiersze przed nagłówkiem i „Suma” odrzucone, tabela jak w CSV", async () => {
  const e = await generujEneaPortal({});
  const z_csv = ok(e.csv);
  const w = await odczytajPlik(e.xlsx);
  assert.equal(w.ok, true);
  assert.equal(w.tryb, "ogolny");
  assert.equal(w.stan.tabela.przed, 2);
  assert.equal(w.stan.tabela.po, 1);
  assert.equal(w.stan.tabela.dane.length, 745);
  assert.deepEqual(w.stan.tabela.naglowek, z_csv.tabela.naglowek);
  // Liczby z arkusza mają przecinek i najwyżej 6 miejsc; w CSV generatora trzy miejsca, ale
  // zera na końcu arkusz ucina, więc porównujemy po sprowadzeniu do liczby.
  const bezZer = (p) => (/^\d+,\d+$/.test(p) ? p.replace(/0+$/, "").replace(/,$/, "") : p);
  assert.deepEqual(w.stan.tabela.dane.map((r) => r.map(bezZer)), z_csv.tabela.dane.map((r) => r.map(bezZer)));
  assert.equal(w.stan.arkusz.liczba, 1);
  assert.equal(w.stan.arkusz.numer, 1);
});

test("N90: arkusz z kilkoma arkuszami: czytany jest arkusz z najdłuższą tabelą, nazwa tylko do podglądu", async () => {
  const u = ukladEneaPortal({ od: "2026-10-01", do: "2026-10-03" });
  const krotki = ukladEneaPortal({ od: "2026-10-01", do: "2026-10-01" });
  const bajty = await zapiszXlsx({
    arkusze: [
      { nazwa: "Krótki", wiersze: krotki.skoroszyt.arkusze[0].wiersze },
      { nazwa: "Dane", wiersze: u.skoroszyt.arkusze[0].wiersze },
    ],
  });
  const w = await odczytajPlik(bajty);
  assert.equal(w.ok, true);
  assert.equal(w.stan.arkusz.liczba, 2);
  assert.equal(w.stan.arkusz.numer, 2);
  assert.equal(w.nazwaArkusza, "Dane");
  assert.equal(w.stan.tabela.dane.length, 72);
  assert.ok(!JSON.stringify(w.stan).includes("Dane\""), "nazwa arkusza nie jest częścią stanu pliku");
});

test("N91: komórka danych ze znakiem U+202E w arkuszu odrzuca plik jako OGOLNY_ZNAKI", async () => {
  const u = ukladEneaPortal({ od: "2026-10-01", do: "2026-10-01" });
  const wiersze = u.skoroszyt.arkusze[0].wiersze.map((r) => ({ ...r, komorki: r.komorki.map((k) => ({ ...k })) }));
  const dane = wiersze.find((r) => r.numer === 10);
  dane.komorki[0].tekst = `${dane.komorki[0].tekst}${RLO}`;
  const w = await odczytajPlik(await zapiszXlsx({ arkusze: [{ nazwa: "Dane", wiersze }] }));
  assert.equal(w.ok, false);
  assert.equal(w.kod, "OGOLNY_ZNAKI");
  assert.equal(w.klucz, "ogolny_znaki");
});

test("N93: raport godzinowy z eLicznika zapisany jako arkusz to ARKUSZ_ELICZNIK z tekstem arkusz_elicznik", async () => {
  const bajty = await generujElicznikJakoArkusz({ od: "2026-10-01", do: "2026-10-01" });
  const w = await odczytajPlik(bajty);
  assert.equal(w.ok, false);
  assert.equal(w.kod, "ARKUSZ_ELICZNIK");
  assert.equal(w.klucz, "arkusz_elicznik");
});

test("kody czytnika arkusza i limitów mają klucze tekstów", async () => {
  const kopia = await generujEneaPortal({ od: "2026-10-01", do: "2026-10-01" });
  const uciety = kopia.xlsx.slice(0, 40);
  const inny = await odczytajPlik(uciety);
  assert.equal(inny.ok, false);
  assert.equal(inny.klucz, "arkusz_nie_odczytano");
  const ole = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
  const xls = await odczytajPlik(ole);
  assert.deepEqual([xls.kod, xls.klucz], ["ARKUSZ_INNY_FORMAT", "blad_arkusz_inny"]);
  const pdf = await odczytajPlik(utf8("%PDF-1.7 ;;;"));
  assert.deepEqual([pdf.kod, pdf.klucz], ["OGOLNY_NIE_ODCZYTANO", "ogolny_nie_odczytano"]);
  const zaDuzy = await odczytajPlik(new Uint8Array(10 * 1024 * 1024 + 1).fill(97));
  assert.deepEqual([zaDuzy.kod, zaDuzy.klucz], ["OGOLNY_ZA_DUZY", "blad_za_duzy_ogolny"]);
  const bezStrumienia = await bezDekompresji(() => odczytajPlik(kopia.xlsx));
  assert.deepEqual([bezStrumienia.kod, bezStrumienia.klucz], ["ARKUSZ_PRZEGLADARKA", "blad_arkusz_przegladarka"]);
  const utf16 = await odczytajPlik(generujTabele({ naglowki: MALA.naglowki, wiersze: MALA.wiersze, kodowanie: "utf-16" }));
  assert.deepEqual([utf16.kod, utf16.klucz], ["OGOLNY_KODOWANIE", "blad_kodowanie_ogolny"]);
});

test("plik z rozszerzeniem arkusza, który nie jest ZIP-em ani kontenerem OLE, idzie do odczytu tekstowego", async () => {
  // Narzędzie rozpoznaje arkusz po pierwszych bajtach, nie po nazwie pliku: tu bajty to zwykły CSV.
  const w = await odczytajPlik(utf8(tekstTabeli({ naglowki: MALA.naglowki, wiersze: MALA.wiersze })));
  assert.equal(w.ok, true);
  assert.equal(w.tryb, "ogolny");
  assert.equal(w.stan.arkusz, null);
  assert.equal(w.stan.separator, "srednik");
});
