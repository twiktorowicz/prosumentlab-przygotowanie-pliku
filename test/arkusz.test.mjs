// Czytnik arkuszy XLSX (app/lib/arkusz.js): testy N82, N84–N94 i N109 na danych z generatora
// (narzedzia/generator.mjs). Czytnik daje tabelę komórek-tekstów albo kod odrzucenia; tryb
// ogólny (nagłówek, układ, zakres, role, bezpiecznik) działa dopiero na tej tabeli i ma
// osobne testy, więc tu sprawdzamy to, co wyznacza sam czytnik:
// - N82: tabela układu `enea-portal` (wiersze przed nagłówkiem i „Suma” są jeszcze w tabeli),
//   liczby z szumem zapisane według reguły tekstowej;
// - N84: warianty zapisu XML dają tę samą tabelę; N85: daty z liczb; N86: zapis liczb;
// - N87: warianty ZIP-a; N88: odrzucenia i limity; N89: inne formaty; N90: wybór arkusza;
// - N91: koniec linii w komórce i znaki zabronione; N92: ukryta kolumna, scalenia, formuły;
// - N93: raport z eLicznika jako arkusz; N94: metadane nie wychodzą z czytnika;
// - N109: szerokość tabeli (pusta ostatnia komórka, komórka za tabelą).
// Ciągi 12 i więcej cyfr nie stoją w tym pliku: są budowane w kodzie z krótszych części.

import { test } from "node:test";
import assert from "node:assert/strict";

import { czytajArkusz, czyArkusz, LIMITY } from "../app/lib/arkusz.js";
import { LIMIT_BAJTOW } from "../app/lib/dekodowanie.js";
import { KAWALEK_WEJSCIA } from "../app/lib/odczyt-zip.js";
import { BladXml, czytajXml } from "../app/lib/xml.js";
import {
  generujElicznikJakoArkusz,
  generujEneaPortal,
  PPE_FIKCYJNE,
  ukladEneaPortal,
  zapiszXlsx,
} from "../narzedzia/generator.mjs";
import { czesciZip, zbudujZip } from "./pomoc/zip-warianty.mjs";
import { bezDekompresji, zLicznikiem } from "./pomoc/dekompresja.mjs";

const utf8 = (tekst) => new TextEncoder().encode(tekst);
const dekoduj = (bajty) => new TextDecoder("utf-8", { fatal: true }).decode(bajty);
const MIB = 1024 * 1024;

// --- Dane i narzędzia ----------------------------------------------------------------------------

const SZUM = await generujEneaPortal({});
const MALY_OPCJE = { od: "2026-10-01", do: "2026-10-02" };
const MALY_UKLAD = ukladEneaPortal(MALY_OPCJE);
const MALY = await zapiszXlsx(MALY_UKLAD.skoroszyt);

// Wartość z CSV generatora po regule z arkusza: bez zer na końcu części ułamkowej.
const bezZerNaKoncu = (pole) => (/^\d+,\d+$/.test(pole) ? pole.replace(/0+$/, "").replace(/,$/, "") : pole);

// Tabela, jakiej czytnik ma dać z układu enea-portal: wiersze CSV generatora bez pustych wierszy,
// dopełnione do szerokości 3. Liczby w CSV mają trzy miejsca po przecinku, a arkusz ma je
// z szumem, który reguła zapisu usuwa.
function oczekiwanaTabela(uklad) {
  return uklad.csv.filter((w) => w.length > 0).map((w) => [...w.map(bezZerNaKoncu), ...Array(3 - w.length).fill("")]);
}

const ok = async (bajty, opcje) => {
  const w = await czytajArkusz(bajty, opcje);
  assert.equal(w.ok, true, `odrzucone: ${w.kod}`);
  return w;
};
const blad = async (bajty, kod, opcje) => {
  const w = await czytajArkusz(bajty, opcje);
  assert.equal(w.ok, false, "plik powinien być odrzucony");
  assert.equal(w.kod, kod);
  assert.deepEqual(Object.keys(w), ["ok", "kod"], "odrzucenie niesie tylko kod, bez żadnej treści z pliku");
  return w;
};

// Skoroszyt z jednym arkuszem i tabelą: nagłówek i wiersze danych (komórki w opisie wiersza).
const tabelaProsta = (wiersze, opcje = {}) => ({
  arkusze: [{ nazwa: "Dane", wiersze: wiersze.map((komorki) => ({ komorki })), ...opcje }],
});
const t = (tekst, kolumna) => ({ tekst, ...(kolumna ? { kolumna } : {}) });
const n = (liczba, kolumna, styl) => ({ liczba, ...(kolumna ? { kolumna } : {}), ...(styl ? { styl } : {}) });

// Zmiana jednej części skoroszytu (tekst XML) i złożenie ZIP-a od nowa.
const zmien = (czesci, nazwa, fn) =>
  czesci.map((c) => (c.nazwa === nazwa ? { ...c, bajty: typeof fn === "function" ? utf8(fn(dekoduj(c.bajty))) : fn } : c));
const tekstCzesci = (czesci, nazwa) => dekoduj(czesci.find((c) => c.nazwa === nazwa).bajty);

const MALE_CZESCI = czesciZip(MALY);

test("stałe limitów: wartości z opisu czytnika", () => {
  assert.equal(LIMITY.wpisy, 1000);
  assert.equal(LIMITY.czesc, 33_554_432);
  assert.equal(LIMITY.razem, 67_108_864);
  assert.equal(LIMITY.plik, 10 * MIB);
  assert.equal(LIMITY.plik, LIMIT_BAJTOW);
  assert.equal(LIMITY.wiersze, 300_000);
  assert.equal(LIMITY.kolumny, 64);
  assert.equal(LIMITY.arkusze, 10);
  assert.equal(LIMITY.scalenia, 10_000);
  assert.equal(KAWALEK_WEJSCIA, 32 * 1024);
});

test("rozpoznanie po pierwszych bajtach: czyArkusz i pliki, które nie są arkuszem", async () => {
  assert.equal(czyArkusz(SZUM.xlsx), true, "ZIP (PK 03 04)");
  assert.equal(czyArkusz(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0])), true, "XLS");
  assert.equal(czyArkusz(SZUM.csv), false);
  assert.equal(czyArkusz(utf8("%PDF-1.7")), false);
  assert.equal(czyArkusz(new Uint8Array(0)), false);
  // Plik, który nie jest arkuszem, dostaje „nie odczytano jak dotąd”, nie błąd arkusza.
  for (const bajty of [utf8("%PDF-1.7\n"), new Uint8Array([1, 0, 2, 3]), new Uint8Array(0), SZUM.csv]) await blad(bajty, "OGOLNY_NIE_ODCZYTANO");
  // Inny ZIP (bez _rels/.rels): też „nie odczytano”, nie błąd arkusza.
  await blad(zbudujZip([{ nazwa: "pomiary_1.csv", bajty: SZUM.csv }]), "OGOLNY_NIE_ODCZYTANO");
  // Plik większy niż 10 MB: za duży, bez otwierania.
  await blad(new Uint8Array(LIMIT_BAJTOW + 1).fill(0x50), "OGOLNY_ZA_DUZY");
});

// --- N82 ---------------------------------------------------------------------------------------

test("N82: arkusz enea-portal w postaci próbki daje tabelę z 749 wierszy, liczby z przecinkiem bez szumu", async () => {
  const w = await ok(SZUM.xlsx);
  const oczekiwana = oczekiwanaTabela(ukladEneaPortal());
  assert.equal(oczekiwana.length, 1 + 1 + 1 + 745 + 1, "tytuł, opis, nagłówek, 745 godzin, „Suma”");
  assert.equal(w.tabela.length, oczekiwana.length);
  assert.deepEqual(w.tabela, oczekiwana);
  assert.deepEqual(w.arkusz, { liczba: 1, numer: 1, datyZLiczb: false, pominieteKomorki: 0 });

  // Tytuł w scalonych komórkach A1:E1 ma wartość tylko w pierwszej komórce; wiersze 2 i 3 (pusty
  // tekst, scalenie) znikają jak puste linie, a wiersze 4 i 5 w pliku nie istnieją.
  assert.deepEqual(w.tabela[0].slice(1), ["", ""]);
  assert.ok(w.tabela[0][0].length > 0);
  // Wiersz 6: opis w kolumnie B i fikcyjny numer PPE w C, kolumna A pusta.
  assert.deepEqual([w.tabela[1][0], w.tabela[1][2]], ["", PPE_FIKCYJNE[0]]);
  assert.ok(w.tabela[1][1].length > 0);
  assert.deepEqual(w.tabela[2], ["Dzień", "Energia czynna pobrana (1.8.0) po bilansowaniu", "Energia czynna oddana (2.8.0) po bilansowaniu"]);
  assert.equal(w.tabela[3][0], "2026-10-01 01:00:00");
  assert.equal(w.tabela.at(-2)[0], "2026-11-01 00:00:00");
  assert.equal(w.tabela.filter((r) => r[0] === "2026-10-25 03:00:00").length, 1);
  assert.equal(w.tabela.filter((r) => r[0] === "2026-10-25 03:00:00 czasu zimowego").length, 1);
  assert.deepEqual([w.tabela.at(-1)[0], w.tabela.at(-1)[2]], ["Suma", ""], "„Suma” z jedną liczbą, trzecia komórka pusta");
  // Żadna komórka danych nie ma szumu zapisu (ciągu 12 i więcej cyfr) poza numerem PPE z opisu.
  const dlugie = w.tabela.flat().filter((p) => /\d{12,}/.test(p));
  assert.deepEqual(dlugie, [PPE_FIKCYJNE[0]]);
  for (const wiersz of w.tabela.slice(3, -1)) assert.match(wiersz[1], /^\d+(?:,\d{1,3})?$/);
  assert.ok(w.tabela.every((r) => r.length === 3 && r.every((p) => typeof p === "string")));
});

test("N82: nazwa arkusza jest tylko do podglądu i nie wchodzi do niczego, co trafia do zgłoszenia", async () => {
  const nazwa = "Dane";
  const w = await ok(SZUM.xlsx);
  assert.equal(w.nazwaDoPodgladu, nazwa);
  assert.ok(!JSON.stringify(w.arkusz).includes(nazwa), "zapis arkusza bez nazwy");
  assert.deepEqual(Object.keys(w.arkusz).sort(), ["datyZLiczb", "liczba", "numer", "pominieteKomorki"]);
  // Nazwa arkusza z numerem PPE albo nazwiskiem: też tylko w polu do podglądu.
  for (const inna of [PPE_FIKCYJNE[1], "Jan Kowalski"]) {
    const x = await zapiszXlsx({ ...MALY_UKLAD.skoroszyt, arkusze: [{ ...MALY_UKLAD.skoroszyt.arkusze[0], nazwa: inna }] });
    const wynik = await ok(x);
    assert.equal(wynik.nazwaDoPodgladu, inna);
    assert.ok(!JSON.stringify({ arkusz: wynik.arkusz, tabela: wynik.tabela }).includes(inna), "poza polem do podglądu nazwy nie ma");
  }
});

// --- N84 ---------------------------------------------------------------------------------------

// Skoroszyt układu enea-portal z tekstami rozbitymi na fragmenty formatowania i z zapisem
// fonetycznym (każda komórka tekstowa o co najmniej dwóch znakach).
function zFragmentami(skoroszyt) {
  const arkusze = skoroszyt.arkusze.map((a) => ({
    ...a,
    wiersze: a.wiersze.map((w) => ({
      ...w,
      komorki: w.komorki.map((k) => (typeof k.tekst === "string" && k.tekst.length >= 2 ? { ...k, tekst: [k.tekst.slice(0, 1), k.tekst.slice(1)], fonetyka: "ph" } : k)),
    })),
  }));
  return { ...skoroszyt, arkusze };
}

test("N84: każdy wariant zapisu daje tę samą tabelę co N82", async () => {
  const oczekiwana = oczekiwanaTabela(MALY_UKLAD);
  const warianty = {
    "teksty wspólne": {},
    "teksty w komórce (inlineStr)": { teksty: "inline" },
    "teksty jako t=\"str\"": { teksty: "str" },
    "komórki i wiersze bez adresu": { adresy: false },
    "przedrostek przestrzeni nazw": { przedrostek: "x" },
    "przedrostek i teksty w komórce": { przedrostek: "ns", teksty: "inline" },
    "bez tekstów wspólnych i bez stylów": { teksty: "inline", bezStylow: true },
    "bez stylów, teksty wspólne": { bezStylow: true },
    "XML z BOM": { bom: true },
    "XML z CRLF": { crlf: true },
    "atrybuty w apostrofach": { apostrofy: true },
    "tekst w CDATA": { cdata: true },
    "komentarz XML": { komentarz: true },
    "wszystko naraz": { teksty: "inline", adresy: false, przedrostek: "x", bezStylow: true, bom: true, crlf: true, apostrofy: true, cdata: true, komentarz: true },
    "wszystko naraz, teksty wspólne": { adresy: false, przedrostek: "x", bom: true, crlf: true, apostrofy: true, cdata: true, komentarz: true },
  };
  for (const [opis, zapis] of Object.entries(warianty)) {
    const w = await czytajArkusz(await zapiszXlsx(MALY_UKLAD.skoroszyt, zapis));
    assert.equal(w.ok, true, `${opis}: ${w.kod}`);
    assert.deepEqual(w.tabela, oczekiwana, opis);
    assert.deepEqual(w.arkusz, { liczba: 1, numer: 1, datyZLiczb: false, pominieteKomorki: 0 }, opis);
  }
  // Tekst z kilku fragmentów i z zapisem fonetycznym, w trzech sposobach zapisu tekstu.
  for (const teksty of ["wspolne", "inline", "str"]) {
    const w = await czytajArkusz(await zapiszXlsx(zFragmentami(MALY_UKLAD.skoroszyt), { teksty }));
    assert.equal(w.ok, true, `fragmenty, ${teksty}: ${w.kod}`);
    assert.deepEqual(w.tabela, oczekiwana, `fragmenty, ${teksty}`);
  }
});

test("N84: XML: instrukcje przetwarzania, komentarz po elemencie głównym, elementy spoza opisu, ukryte wiersze", async () => {
  const oczekiwana = oczekiwanaTabela(MALY_UKLAD);
  const arkusz = "xl/worksheets/sheet1.xml";
  // Instrukcja przetwarzania, komentarz po elemencie głównym i odstęp w znaczniku.
  let czesci = zmien(MALE_CZESCI, arkusz, (x) => x.replace("?>", '?><?xml-stylesheet type="x"?>').replace("<sheetData>", "<sheetData >") + "\n<!-- po -->\n");
  assert.deepEqual((await ok(zbudujZip(czesci))).tabela, oczekiwana);
  // Element rozszerzenia programu i atrybut ze ścieżką pliku: niczego nie zmieniają, a <c> w rozszerzeniu to nie komórka.
  czesci = zmien(MALE_CZESCI, arkusz, (x) =>
    x.replace("<sheetData>", '<extLst><ext><x15ac:absPath xmlns:x15ac="y" url="/dane/ukryte"/><c r="A1"><v>1</v></c></ext></extLst><sheetData>'));
  assert.deepEqual((await ok(zbudujZip(czesci))).tabela, oczekiwana);
  // Ukryte wiersze są czytane jak widoczne.
  assert.ok(tekstCzesci(MALE_CZESCI, arkusz).includes('<row r="8">'));
  czesci = zmien(MALE_CZESCI, arkusz, (x) => x.replace('<row r="8">', '<row r="8" hidden="1">'));
  assert.deepEqual((await ok(zbudujZip(czesci))).tabela, oczekiwana, "ukryty wiersz");
});

test("N84: encje i znaki w tekście komórek: liczbowe, nazwane, CDATA", async () => {
  const x = await zapiszXlsx(tabelaProsta([[t("ZAMIANA"), t("c")], [t("kod"), t("x")], [t("CRLF"), t("y")]]), { teksty: "inline" });
  const czesci = zmien(czesciZip(x), "xl/worksheets/sheet1.xml", (xml) =>
    xml
      .replace("<t>ZAMIANA</t>", "<t>a&amp;b &lt;&gt; &quot;&apos; &#x2019; &#10;&#13;x<![CDATA[ <y> ]]>z</t>")
      .replace("<t>CRLF</t>", "<t>p&#13;&#10;q</t>"));
  const w = await ok(zbudujZip(czesci));
  // Koniec linii z encji zamienia się na jeden odstęp (N91): LF i CR osobno to dwa odstępy, CRLF jeden.
  assert.equal(w.tabela[0][0], `a&b <> "' \u2019   x <y> z`);
  assert.equal(w.tabela[2][0], "p q");
});

// --- N85 ---------------------------------------------------------------------------------------

// Wartość 45931 z ułamkiem 1/24 zapisanym z szumem, ciąg 12 cyfr po kropce budowany z krótkich części.
const Z_UŁAMKIEM = ["45931.", "0416", "6666", "6664"].join("");
const SAM_UŁAMEK = ["0.", "0416", "6666", "6664"].join("");
const PRZED_PÓŁNOCĄ = ["45931.", "9999", "9999", "999"].join("");

async function komorkaZeStylem(wartosc, styl, { system1904 = false } = {}) {
  const x = await zapiszXlsx({
    system1904,
    style: [{ numFmtId: 14 }, { numFmtId: 22 }, { numFmtId: 164, kod: "yyyy\\-mm\\-dd\\ hh:mm" }, { numFmtId: 20 }, { numFmtId: 165, kod: "0.000" }, { numFmtId: 166, kod: "0.00_d" }],
    arkusze: [{ nazwa: "A", wiersze: [{ komorki: [t("n"), t("d")] }, { komorki: [t("x"), n(wartosc, 2, styl)] }] }],
  });
  const w = await ok(x);
  assert.equal(w.tabela.length, 2);
  return { komorka: w.tabela[1][1], daty: w.arkusz.datyZLiczb };
}

test("N85: daty z liczb według formatu komórki (a)–(j)", async () => {
  const przypadki = [
    ["(a) format 14", Z_UŁAMKIEM, 1, {}, "2025-10-01 01:00:00", true],
    ["(b) format 22", Z_UŁAMKIEM, 2, {}, "2025-10-01 01:00:00", true],
    ["(c) format własny yyyy-mm-dd hh:mm", Z_UŁAMKIEM, 3, {}, "2025-10-01 01:00:00", true],
    ["(d) format 22 w systemie 1904", Z_UŁAMKIEM, 2, { system1904: true }, "2029-10-02 01:00:00", true],
    ["(e) format 0.000", Z_UŁAMKIEM, 5, {}, "45931,041667", false],
    ["(f) bez formatu", Z_UŁAMKIEM, undefined, {}, "45931,041667", false],
    ["(g) format 20 i sam ułamek", SAM_UŁAMEK, 4, {}, "01:00:00", true],
    ["(h) format 22 i ułamek tuż przed północą", PRZED_PÓŁNOCĄ, 2, {}, "2025-10-02 00:00:00", true],
    ["(i) format własny 0.00_d", Z_UŁAMKIEM, 6, {}, "45931,041667", false],
    ["(j) format 14 i wartość 59", "59", 1, {}, "59", false],
  ];
  for (const [opis, wartosc, styl, zapis, oczekiwane, daty] of przypadki) {
    assert.deepEqual(await komorkaZeStylem(wartosc, styl, zapis), { komorka: oczekiwane, daty }, opis);
  }
});

test("N85: granice przeliczenia: czas poniżej doby, początek systemu 1900, koniec zakresu, sama data, ujemne", async () => {
  const wynik = async (wartosc, styl, zapis) => (await komorkaZeStylem(wartosc, styl, zapis)).komorka;
  // Mniej niż 1 i nieujemna: sama godzina, bez względu na format (także sam format daty).
  assert.equal(await wynik("0", 1), "00:00:00");
  assert.equal(await wynik("0.5", 1), "12:00:00");
  assert.equal(await wynik("0.5", 3), "12:00:00");
  // Dni 1–60 w systemie 1900 zostają liczbą (nieistniejący 29.02.1900), od 61 jest data.
  assert.equal(await wynik("1", 1), "1");
  assert.equal(await wynik("60", 1), "60");
  assert.equal(await wynik("61", 1), "1900-03-01");
  assert.equal(await wynik("61", 2), "1900-03-01 00:00:00", "format z godziną pokazuje godzinę także przy zerze");
  // System 1904: od dnia 1.
  assert.equal(await wynik("1", 1, { system1904: true }), "1904-01-02");
  // Koniec zakresu: 2 958 465 to 31.12.9999 w systemie 1900.
  assert.equal(await wynik("2958465", 1), "9999-12-31");
  assert.equal(await wynik("2958466", 1), "2958466");
  // System 1904: ten sam numer dnia daje datę o 1462 dni późniejszą; data z rokiem większym niż
  // 9999 zostaje liczbą (ostatni dobry numer to 2 957 003).
  assert.equal(await wynik("2957003", 1, { system1904: true }), "9999-12-31");
  assert.equal(await wynik("2957004", 1, { system1904: true }), "2957004");
  assert.equal(await wynik("2958465", 1, { system1904: true }), "2958465");
  // Sama data (format bez godziny, zerowe sekundy) i data z godziną przy niezerowych sekundach.
  assert.equal(await wynik("45931", 1), "2025-10-01");
  assert.equal(await wynik("45931.5", 1), "2025-10-01 12:00:00");
  // Ujemna zostaje liczbą według reguły liczb.
  assert.equal(await wynik("-1.5", 1), "-1,5");
  // Zaokrąglenie do pełnej sekundy: 5,5 s w górę, 5,4999… s w dół.
  assert.equal(await wynik(["45931.", "0000", "6365", "7407", "5"].join(""), 2), "2025-10-01 00:00:06");
  assert.equal(await wynik(["45931.", "0000", "6365", "7407", "3"].join(""), 2), "2025-10-01 00:00:05");
  // Wartość w zapisie wykładniczym też jest datą.
  assert.equal(await wynik("4.5931E+4", 1), "2025-10-01");
  // Tekst, który nie ma postaci liczby, nie jest datą nawet z formatem daty.
  assert.equal(await wynik("abc", 1), "abc");
});

test("N85: format własny: które litery oznaczają datę i godzinę", async () => {
  const kody = [
    ["yyyy-mm-dd", "2025-10-01"],
    ["dd.mm.yyyy", "2025-10-01"],
    ["mmmm", "2025-10-01"],
    ["m/d/yy h:mm", "2025-10-01 00:00:00"],
    ["hh:mm:ss", "2025-10-01 00:00:00"],
    ["[h]:mm", "2025-10-01"],
    ["[$-409]d-mmm", "2025-10-01"],
    ['0.00" dni"', "45931"],
    ["0.000", "45931"],
    ["General", "45931"],
    ["@", "45931"],
    ["0.00_d", "45931"],
    ["0.00\\d", "45931"],
    ["0.00*d", "45931"],
    ["0.00[Red]", "45931"],
    ["\\y0", "45931"],
    ["YYYY-MM-DD", "2025-10-01"],
  ];
  for (const [kod, oczekiwane] of kody) {
    const x = await zapiszXlsx({
      style: [{ numFmtId: 170, kod }],
      arkusze: [{ nazwa: "A", wiersze: [{ komorki: [t("n"), t("d")] }, { komorki: [t("x"), n("45931", 2, 1)] }] }],
    });
    assert.equal((await ok(x)).tabela[1][1], oczekiwane, `kod: ${kod}`);
  }
  // Formaty wbudowane: daty 14–17, godziny 18–21 i 45–47, data z godziną 22; inne numery nie.
  for (const [id, oczekiwane] of [[14, "2025-10-01"], [15, "2025-10-01"], [16, "2025-10-01"], [17, "2025-10-01"], [18, "2025-10-01 00:00:00"], [21, "2025-10-01 00:00:00"],
    [22, "2025-10-01 00:00:00"], [45, "2025-10-01 00:00:00"], [47, "2025-10-01 00:00:00"], [0, "45931"], [1, "45931"], [9, "45931"], [13, "45931"], [27, "45931"], [36, "45931"], [50, "45931"], [58, "45931"], [49, "45931"]]) {
    const x = await zapiszXlsx({ style: [{ numFmtId: id }], arkusze: [{ nazwa: "A", wiersze: [{ komorki: [t("n"), t("d")] }, { komorki: [t("x"), n("45931", 2, 1)] }] }] });
    assert.equal((await ok(x)).tabela[1][1], oczekiwane, `format wbudowany ${id}`);
  }
});

test("N85: format własny o numerze wbudowanym ma pierwszeństwo, a styl poza listą stylów to styl domyślny", async () => {
  const wiersze = [{ komorki: [t("n"), t("d")] }, { komorki: [t("x"), n("45931", 2, 1)] }];
  // Skoroszyt nadpisuje format 14 własnym kodem bez liter daty: liczba zostaje liczbą.
  const nadpisany = await zapiszXlsx({ style: [{ numFmtId: 14, kod: "0.00" }], arkusze: [{ nazwa: "A", wiersze }] });
  assert.equal((await ok(nadpisany)).tabela[1][1], "45931");
  // Numer stylu (atrybut s) większy niż liczba stylów w skoroszycie: styl domyślny, bez błędu.
  const x = await zapiszXlsx({ style: [{ numFmtId: 14 }], arkusze: [{ nazwa: "A", wiersze }] });
  const poza = zmien(czesciZip(x), "xl/worksheets/sheet1.xml", (xml) => xml.replace('<c r="B2" s="1">', '<c r="B2" s="99">'));
  assert.equal((await ok(zbudujZip(poza))).tabela[1][1], "45931");
  // Ten sam skoroszyt bez zmiany daje datę.
  assert.equal((await ok(x)).tabela[1][1], "2025-10-01");
});

// --- N86 ---------------------------------------------------------------------------------------

// Liczby z N86 budowane w kodzie, żeby w pliku testu nie było ciągów, które łapie reguła cyfr.
const SZUM_003 = ["3.", "0000", "0000", "0000", "0001", "E-3"].join("");
const SZUM_319 = ["0.", "3190", "0000", "0000", "0001"].join("");
const SZUM_03 = ["0.", "3000", "0000", "0000", "0004"].join("");
const SZUM_319B = ["0.", "3190", "0000", "9536", "7431", "6"].join("");

const z = (...czesci) => czesci.join("");

const liczbyN86 = [
  [SZUM_003, "0,003"], ["1E-3", "0,001"], [SZUM_319, "0,319"], [SZUM_03, "0,3"], [SZUM_319B, "0,319"], ["0.1234565", "0,123457"],
  ["128.595", "128,595"], ["-0", "0"], ["12", "12"], ["1E-7", "0"],
];

async function tabelaLiczb(wartosci) {
  const x = await zapiszXlsx(tabelaProsta([[t("n"), t("x")], ...wartosci.map((w) => [t("w", 1), n(w, 2)])]));
  return (await ok(x)).tabela.slice(1).map((r) => r[1]);
}

test("N86: zapis liczb z arkusza według reguły tekstowej (15 cyfr znaczących, 6 miejsc po przecinku)", async () => {
  assert.deepEqual(await tabelaLiczb(liczbyN86.map(([v]) => v)), liczbyN86.map(([, oczekiwane]) => oczekiwane));
});

test("N86: wykładnik poza zakresem i tekst bez postaci liczby zostają bez zmian", async () => {
  const tak = ["1E+40", "1E+31", "1E-31", "abc", ".5", "5.", "+5", "1,5", "", "1e", "E5", "1E+"].filter((v) => v !== "");
  assert.deepEqual(await tabelaLiczb(tak), tak);
  // Kolumna z „1E+40” obok kolumny z liczbą: tekst trafia do tabeli bez zmian.
  const x = await zapiszXlsx(tabelaProsta([[t("a"), t("b")], [n("12", 1), n("1E+40", 2)], [n("0.5", 1), n("1E+40", 2)]]));
  assert.deepEqual((await ok(x)).tabela, [["a", "b"], ["12", "1E+40"], ["0,5", "1E+40"]]);
});

test("N86: zaokrąglanie: połówka w górę co do wartości bezwzględnej, przeniesienie, wykładniki, długie liczby całkowite", async () => {
  const dlugie = ["1234", "5678", "9012", "3456", "78"].join("");
  const zaokraglony = `${["1234", "5678", "9012", "346"].join("")}000`; // 15 cyfr znaczących, szósta cyfra 6 zaokrągla w górę
  const przypadki = [
    ["0.0000005", "0,000001"], ["-0.0000005", "-0,000001"], ["0.0000004", "0"], ["-0.0000004", "0"], ["-0.0000001", "0"],
    [z("9.", "9999", "9999", "9999", "9999"), "10"], ["999999.9999995", "1000000"], ["0.9999995", "1"], ["-0.9999995", "-1"],
    ["1E+30", `1${"0".repeat(30)}`], ["1E-30", "0"], ["1e5", "100000"], ["2.5E+1", "25"], ["-1.5E-3", "-0,0015"], ["1.5e+2", "150"],
    ["1E5", "100000"], ["0.10", "0,1"], ["1.0", "1"], ["100", "100"], ["0", "0"], ["0.0", "0"], ["007", "7"],
    [dlugie, zaokraglony],
    [`${dlugie}.5`, zaokraglony],
    [z("0.", "1234", "5678", "9012", "3456", "78"), "0,123457"],
    ["123456.1234565", "123456,123457"],
    [SZUM_03, "0,3"],
    ["4.35", "4,35"], ["2.675", "2,675"],
  ];
  assert.deepEqual(await tabelaLiczb(przypadki.map(([v]) => v)), przypadki.map(([, oczekiwane]) => oczekiwane));
});

test("N86: numer PPE zapisany jako liczba z wykładnikiem 17 daje 18 cyfr, trzy ostatnie to zera", async () => {
  const ppe = PPE_FIKCYJNE[0];
  const zapis = `${ppe[0]}.${ppe.slice(1, 17)}E+17`;
  assert.equal(zapis.length, 2 + 16 + 4);
  const x = await zapiszXlsx(tabelaProsta([[t("a"), t("b")], [t("x", 1), n(zapis, 2)], [t("y", 1), n(zapis, 2)]]));
  const komorka = (await ok(x)).tabela[1][1];
  assert.match(komorka, /^\d{18}$/);
  assert.equal(komorka, `${ppe.slice(0, 15)}000`);
  assert.ok(komorka.endsWith("000"));
  // Te same cyfry zapisane bez wykładnika (17 cyfr): reguła obcina do 15 cyfr znaczących i dopisuje dwa zera.
  const bez = await zapiszXlsx(tabelaProsta([[t("a"), t("b")], [t("x", 1), n(ppe.slice(0, 17), 2)], [t("y", 1), n(ppe.slice(0, 17), 2)]]));
  assert.equal((await ok(bez)).tabela[1][1], `${ppe.slice(0, 15)}00`);
});

// --- N87 ---------------------------------------------------------------------------------------

test("N87: warianty ZIP-a arkusza: metoda 0 i 8, deskryptor, pola dodatkowe, ZIP64 przy zwykłych rozmiarach, kolejność, komentarz", async () => {
  const oczekiwana = oczekiwanaTabela(MALY_UKLAD);
  const zip64Zwykly = new Uint8Array(20); // pole ZIP64 (0x0001) z 16 bajtami wartości, rozmiary w nagłówku zwykłe
  new DataView(zip64Zwykly.buffer).setUint16(0, 1, true);
  new DataView(zip64Zwykly.buffer).setUint16(2, 16, true);
  const warianty = {
    "metoda 8": (c) => c,
    "metoda 0": (c) => ({ ...c, metoda: 0 }),
    "deskryptor danych": (c) => ({ ...c, deskryptor: true }),
    "deskryptor danych, metoda 0": (c) => ({ ...c, deskryptor: true, metoda: 0 }),
    "pole dodatkowe (znacznik czasu)": (c) => ({ ...c, dodatkowe: new Uint8Array([0x55, 0x54, 0x05, 0x00, 0x01, 0, 0, 0, 0]) }),
    "pole dodatkowe tylko w katalogu": (c) => ({ ...c, dodatkowe: new Uint8Array(0), dodatkoweCentralne: new Uint8Array([0xca, 0xfe, 0x02, 0x00, 1, 2]) }),
    "pole ZIP64 przy zwykłych rozmiarach": (c) => ({ ...c, dodatkowe: zip64Zwykly }),
    "komentarz wpisu": (c) => ({ ...c, komentarz: "komentarz" }),
  };
  for (const [opis, przeksztalc] of Object.entries(warianty)) {
    const w = await czytajArkusz(zbudujZip(MALE_CZESCI.map(przeksztalc)));
    assert.equal(w.ok, true, `${opis}: ${w.kod}`);
    assert.deepEqual(w.tabela, oczekiwana, opis);
  }
  assert.deepEqual((await ok(zbudujZip(MALE_CZESCI, { odwroc: true }))).tabela, oczekiwana, "odwrócona kolejność wpisów");
  assert.deepEqual((await ok(zbudujZip(MALE_CZESCI, { komentarzZip: "komentarz ZIP-a" }))).tabela, oczekiwana, "komentarz ZIP-a");
  // Wszystko naraz.
  const naraz = zbudujZip(MALE_CZESCI.map((c, i) => ({ ...c, metoda: i % 2 ? 0 : 8, deskryptor: true, dodatkowe: zip64Zwykly, komentarz: "k" })), { odwroc: true, komentarzZip: "komentarz ZIP-a" });
  assert.deepEqual((await ok(naraz)).tabela, oczekiwana, "wszystko naraz");
  // Rekord końca szukany od końca: komentarz ZIP-a zawierający podobny rekord o złej długości komentarza.
  const falszywy = new Uint8Array(25);
  new DataView(falszywy.buffer).setUint32(0, 0x06054b50, true);
  new DataView(falszywy.buffer).setUint16(20, 7, true);
  assert.deepEqual((await ok(zbudujZip(MALE_CZESCI, { komentarzZip: falszywy }))).tabela, oczekiwana, "podobny rekord w komentarzu");
});

test("N87: cele relacji bezwzględne i z „..”, typy relacji w wariancie Strict, nazwy części innej wielkości liter", async () => {
  const oczekiwana = oczekiwanaTabela(MALY_UKLAD);
  for (const [opis, zapis] of Object.entries({
    "cele bezwzględne": { relacje: "bezwzgledne" },
    "cele z kropkami": { relacje: "z-kropkami" },
    "typy Strict": { strict: true },
    "nazwy części wielkimi literami": { nazwyCzesci: "wielkie" },
    "Strict, cele bezwzględne, wielkie litery": { strict: true, relacje: "bezwzgledne", nazwyCzesci: "wielkie" },
    "Strict, cele z kropkami, przedrostek": { strict: true, relacje: "z-kropkami", przedrostek: "x" },
  })) {
    const w = await czytajArkusz(await zapiszXlsx(MALY_UKLAD.skoroszyt, zapis));
    assert.equal(w.ok, true, `${opis}: ${w.kod}`);
    assert.deepEqual(w.tabela, oczekiwana, opis);
  }
  // Cel wychodzący ponad katalog główny i relacja zewnętrzna są pomijane: arkusz nie ma się czego trzymać.
  const wRelacjach = tekstCzesci(MALE_CZESCI, "xl/_rels/workbook.xml.rels");
  const wychodzacy = zmien(MALE_CZESCI, "xl/_rels/workbook.xml.rels", () => wRelacjach.replace('Target="worksheets/sheet1.xml"', 'Target="../../worksheets/sheet1.xml"'));
  await blad(zbudujZip(wychodzacy), "ARKUSZ_CZESC");
  const zewnetrzny = zmien(MALE_CZESCI, "xl/_rels/workbook.xml.rels", () => wRelacjach.replace('Target="worksheets/sheet1.xml"', 'Target="worksheets/sheet1.xml" TargetMode="External"'));
  await blad(zbudujZip(zewnetrzny), "ARKUSZ_CZESC");
  // Cel z „.” w środku ścieżki.
  const zKropka = zmien(MALE_CZESCI, "xl/_rels/workbook.xml.rels", () => wRelacjach.replace('Target="worksheets/sheet1.xml"', 'Target="./worksheets/./sheet1.xml"'));
  assert.deepEqual((await ok(zbudujZip(zKropka))).tabela, oczekiwana);
});

test("N87: nazwy części z ukośnikami odwrotnymi i cele relacji z ukośnikami odwrotnymi", async () => {
  const oczekiwana = oczekiwanaTabela(MALY_UKLAD);
  const odwrotne = (czesci) => czesci.map((c) => ({ ...c, nazwa: c.nazwa.replaceAll("/", "\\") }));
  assert.deepEqual((await ok(zbudujZip(odwrotne(MALE_CZESCI)))).tabela, oczekiwana, "nazwy części");
  const cele = zmien(MALE_CZESCI, "xl/_rels/workbook.xml.rels", (x) => x.replaceAll("Target=\"worksheets/", "Target=\"worksheets\\"));
  assert.deepEqual((await ok(zbudujZip(odwrotne(cele)))).tabela, oczekiwana, "nazwy części i cele");
});

// --- N88 ---------------------------------------------------------------------------------------

test("N88: DOCTYPE w dowolnej części, encja spoza listy, XML w innym kodowaniu i błąd składni to ARKUSZ_XML", async () => {
  const czesciXml = ["_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/worksheets/sheet1.xml", "xl/sharedStrings.xml", "xl/styles.xml"];
  for (const nazwa of czesciXml) {
    const czesci = zmien(MALE_CZESCI, nazwa, (x) => x.replace("?>", "?><!DOCTYPE x [<!ENTITY e \"x\">]>"));
    await blad(zbudujZip(czesci), "ARKUSZ_XML");
    await blad(zbudujZip(zmien(MALE_CZESCI, nazwa, (x) => x.replace("?>", "?><!doctype x>"))), "ARKUSZ_XML");
  }
  // Encja spoza listy (także nazwana HTML-em), zła encja liczbowa, encja bez średnika.
  for (const encja of ["&nbsp;", "&eacute;", "&#0;", "&#xD800;", "&#x110000;", "&#;", "&#x;", "&amp", "&e;", "&#12ab;"]) {
    const czesci = zmien(MALE_CZESCI, "xl/sharedStrings.xml", (x) => x.replace("<t>", `<t>${encja}`));
    await blad(zbudujZip(czesci), "ARKUSZ_XML");
  }
  // UTF-16 (z BOM, obie kolejności bajtów), deklaracja innego kodowania, bajty nie do odczytu jako UTF-8.
  const arkusz = tekstCzesci(MALE_CZESCI, "xl/worksheets/sheet1.xml");
  const utf16le = new Uint8Array([0xff, 0xfe, ...Buffer.from(arkusz, "utf16le")]);
  const utf16be = Buffer.from(arkusz, "utf16le").swap16();
  await blad(zbudujZip(zmien(MALE_CZESCI, "xl/worksheets/sheet1.xml", utf16le)), "ARKUSZ_XML");
  await blad(zbudujZip(zmien(MALE_CZESCI, "xl/worksheets/sheet1.xml", new Uint8Array([0xfe, 0xff, ...utf16be]))), "ARKUSZ_XML");
  await blad(zbudujZip(zmien(MALE_CZESCI, "xl/worksheets/sheet1.xml", new Uint8Array(Buffer.from(arkusz, "utf16le")))), "ARKUSZ_XML");
  await blad(zbudujZip(zmien(MALE_CZESCI, "xl/worksheets/sheet1.xml", (x) => x.replace('encoding="UTF-8"', 'encoding="windows-1250"'))), "ARKUSZ_XML");
  await blad(zbudujZip(zmien(MALE_CZESCI, "xl/worksheets/sheet1.xml", (x) => x.replace('encoding="UTF-8"', "encoding='UTF-16'"))), "ARKUSZ_XML");
  await blad(zbudujZip(zmien(MALE_CZESCI, "xl/worksheets/sheet1.xml", new Uint8Array([...utf8("<?xml version=\"1.0\"?><worksheet>"), 0xff, 0xff, ...utf8("</worksheet>")]))), "ARKUSZ_XML");
  // Deklaracja UTF-8 w różnych zapisach i bez deklaracji jest dobra.
  for (const deklaracja of ['<?xml version="1.0" encoding="utf-8"?>', "<?xml version='1.0' encoding='UTF-8'?>", '<?xml version="1.0"?>', ""]) {
    const czesci = zmien(MALE_CZESCI, "xl/worksheets/sheet1.xml", (x) => x.replace(/^<\?xml[^>]*\?>/, deklaracja));
    assert.deepEqual((await ok(zbudujZip(czesci))).tabela, oczekiwanaTabela(MALY_UKLAD), deklaracja);
  }
});

test("N88: błąd składni XML: niezamknięty element, zła nazwa, zły atrybut, drugi element główny, tekst poza elementem", async () => {
  const zepsucia = {
    "niezamknięty element": (x) => x.replace("</worksheet>", ""),
    "zły element zamykający": (x) => x.replace("</sheetData>", "</sheetdata>"),
    "zły znak w nazwie": (x) => x.replace("<dimension", "<dim@nsion"),
    "nazwa zaczynająca się od cyfry": (x) => x.replace("<dimension", "<1dimension"),
    "atrybut bez wartości": (x) => x.replace('<dimension ref="', "<dimension ref ").replace('"/>', "/>"),
    "atrybut bez cudzysłowu": (x) => x.replace('<dimension ref="', "<dimension ref=").replace('"/>', "/>"),
    "niezamknięty cudzysłów": (x) => x.replace('<sheetFormatPr defaultRowHeight="15"', '<sheetFormatPr defaultRowHeight="15'),
    "znak < w wartości atrybutu": (x) => x.replace('<dimension ref="', '<dimension ref="<'),
    "brak odstępu między atrybutami": (x) => x.replace("<sheetFormatPr defaultRowHeight=\"15\"", '<sheetFormatPr a="1"b="2" defaultRowHeight="15"'),
    "drugi element główny": (x) => `${x}<worksheet/>`,
    "tekst poza elementem głównym": (x) => `${x}tekst`,
    "tekst przed elementem głównym": (x) => x.replace("<worksheet", "tekst<worksheet"),
    "niezamknięty komentarz": (x) => x.replace("<worksheet", "<!-- <worksheet"),
    "niezamknięty CDATA": (x) => x.replace("<sheetData>", "<![CDATA[<sheetData>"),
    "niezamknięta instrukcja": (x) => x.replace("<worksheet", "<?pi <worksheet"),
    "pusty plik": () => "",
    "sam tekst": () => "tekst",
    "nieznana deklaracja <!": (x) => x.replace("<worksheet", "<!ELEMENT x ANY><worksheet"),
    "pusty znacznik": (x) => x.replace("<sheetData>", "<>"),
  };
  for (const [opis, zepsuj] of Object.entries(zepsucia)) {
    const w = await czytajArkusz(zbudujZip(zmien(MALE_CZESCI, "xl/worksheets/sheet1.xml", zepsuj)));
    assert.equal(w.ok, false, opis);
    assert.equal(w.kod, "ARKUSZ_XML", opis);
    }
});

test("N88: odrzucenia ZIP-a: wpis zaszyfrowany, ZIP64 w rekordzie końca i w potrzebnej części, metoda 9, ucięty plik, zła suma CRC", async () => {
  const wpisy = (przeksztalc, opcje) => zbudujZip(MALE_CZESCI.map((c) => (c.nazwa === "xl/worksheets/sheet1.xml" ? przeksztalc(c) : c)), opcje);
  await blad(wpisy((c) => ({ ...c, flagi: 1 })), "ARKUSZ_ZIP");
  await blad(wpisy((c) => c, { zip64Koniec: true }), "ARKUSZ_ZIP");
  await blad(wpisy((c) => ({ ...c, zip64Wpis: true })), "ARKUSZ_ZIP");
  await blad(wpisy((c) => ({ ...c, metoda: 9, spakowane: c.bajty })), "ARKUSZ_ZIP");
  await blad(wpisy((c) => ({ ...c, metoda: 1, spakowane: c.bajty })), "ARKUSZ_ZIP");
  await blad(wpisy((c) => c, { obetnij: 10 }), "ARKUSZ_ZIP");
  await blad(wpisy((c) => c, { obetnij: MALY.length - 60 }), "ARKUSZ_ZIP");
  await blad(wpisy((c) => ({ ...c, crc: 1 })), "ARKUSZ_ZIP");
  await blad(wpisy((c) => c, { wielodyskowy: true }), "ARKUSZ_ZIP");
  await blad(wpisy((c) => ({ ...c, dysk: 1 })), "ARKUSZ_ZIP");
  // Rozmiar w katalogu inny niż prawdziwy (bez przekroczenia limitu) i uszkodzony strumień deflate.
  await blad(wpisy((c) => ({ ...c, rozmiar: 100 })), "ARKUSZ_ZIP");
  await blad(wpisy((c) => ({ ...c, rozmiar: c.bajty.length + 1 })), "ARKUSZ_ZIP");
  await blad(wpisy((c) => ({ ...c, spakowane: new Uint8Array([0xff, 0xff, 0xff, 0xff, 0xff, 0xff]), skompresowany: 6 })), "ARKUSZ_ZIP");
  const pelny = wpisy((c) => c);
  assert.equal((await czytajArkusz(pelny)).ok, true, "ten sam ZIP bez uszkodzenia jest dobry");
  // Metoda 0 z różnymi rozmiarami; nagłówek lokalny bez podpisu; dane wychodzące poza plik.
  await blad(wpisy((c) => ({ ...c, metoda: 0, spakowane: c.bajty, skompresowany: c.bajty.length - 1 })), "ARKUSZ_ZIP");
  await blad(wpisy((c) => ({ ...c, skompresowany: 1_000_000 })), "ARKUSZ_ZIP");
  const bezPodpisu = new Uint8Array(pelny);
  const pozycja = Buffer.from(pelny).indexOf("xl/worksheets/sheet1.xml") - 30;
  assert.deepEqual([...bezPodpisu.slice(pozycja, pozycja + 4)], [0x50, 0x4b, 3, 4]);
  bezPodpisu[pozycja] = 0;
  await blad(bezPodpisu, "ARKUSZ_ZIP");
  // Zły rekord końca: przesunięcie katalogu poza plik.
  const zlyKatalog = new Uint8Array(pelny);
  new DataView(zlyKatalog.buffer).setUint32(zlyKatalog.length - 22 + 16, zlyKatalog.length, true);
  await blad(zlyKatalog, "ARKUSZ_ZIP");
  // Wpisy tylko w jednej z części, których czytnik nie otwiera, nie przeszkadzają (N94 sprawdza to dokładniej).
  const zDodatkowym = zbudujZip([...MALE_CZESCI, { nazwa: "docProps/core.xml", bajty: "x", crc: 1, zip64Wpis: true, flagi: 1, metoda: 9 }]);
  assert.deepEqual((await ok(zDodatkowym)).tabela, oczekiwanaTabela(MALY_UKLAD));
});

test("N88: więcej niż 1000 wpisów i dwa wpisy o tej samej nazwie to ARKUSZ_ZIP", async () => {
  const wypelnienie = (ile) => Array.from({ length: ile }, (_, i) => ({ nazwa: `docProps/w${i}.xml`, bajty: "<x/>", metoda: 0 }));
  assert.equal(MALE_CZESCI.length, 7);
  assert.equal((await czytajArkusz(zbudujZip([...MALE_CZESCI, ...wypelnienie(993)]))).ok, true, "dokładnie 1000 wpisów");
  await blad(zbudujZip([...MALE_CZESCI, ...wypelnienie(994)]), "ARKUSZ_ZIP");
  // Dwa wpisy o tej samej nazwie: potrzebnej części, nieużywanej części, z inną wielkością liter.
  await blad(zbudujZip([...MALE_CZESCI, { nazwa: "xl/worksheets/sheet1.xml", bajty: "<x/>" }]), "ARKUSZ_ZIP");
  await blad(zbudujZip([...MALE_CZESCI, { nazwa: "docProps/a.xml", bajty: "<x/>" }, { nazwa: "docProps/a.xml", bajty: "<y/>" }]), "ARKUSZ_ZIP");
  await blad(zbudujZip([...MALE_CZESCI, { nazwa: "XL/Worksheets/Sheet1.xml", bajty: "<x/>" }]), "ARKUSZ_ZIP");
});

test("N88: brak skoroszytu, arkusza albo części oraz numer tekstu wspólnego spoza listy to ARKUSZ_CZESC", async () => {
  const rels = tekstCzesci(MALE_CZESCI, "_rels/.rels");
  const relsSkoroszytu = tekstCzesci(MALE_CZESCI, "xl/_rels/workbook.xml.rels");
  const bez = (nazwa) => MALE_CZESCI.filter((c) => c.nazwa !== nazwa);
  // Brak skoroszytu: relacja bez celu w ZIP-ie, plik bez relacji do skoroszytu.
  await blad(zbudujZip(bez("xl/workbook.xml")), "ARKUSZ_CZESC");
  await blad(zbudujZip(zmien(MALE_CZESCI, "_rels/.rels", () => rels.replace(/Type="[^"]*"/, 'Type="http://x/inny"'))), "ARKUSZ_CZESC");
  // Skoroszyt bez arkuszy, bez relacji arkuszy i z arkuszem, którego części nie ma w ZIP-ie.
  await blad(zbudujZip(zmien(MALE_CZESCI, "xl/workbook.xml", (x) => x.replace(/<sheet [^>]*\/>/, ""))), "ARKUSZ_CZESC");
  await blad(zbudujZip(zmien(MALE_CZESCI, "xl/_rels/workbook.xml.rels", () => relsSkoroszytu.replace(/<Relationship [^>]*worksheet[^>]*\/>/, ""))), "ARKUSZ_CZESC");
  await blad(zbudujZip(bez("xl/worksheets/sheet1.xml")), "ARKUSZ_CZESC");
  await blad(zbudujZip(bez("xl/_rels/workbook.xml.rels")), "ARKUSZ_CZESC");
  // Numer tekstu wspólnego spoza listy (także gdy tekstów wspólnych nie ma wcale albo numer to nie cyfry).
  for (const numer of ["9999", "9".repeat(11)]) {
    await blad(zbudujZip(zmien(MALE_CZESCI, "xl/worksheets/sheet1.xml", (x) => x.replace('t="s"><v>0</v>', `t="s"><v>${numer}</v>`))), "ARKUSZ_CZESC");
  }
  await blad(zbudujZip(zmien(MALE_CZESCI, "xl/worksheets/sheet1.xml", (x) => x.replace('t="s"><v>0</v>', 't="s"><v>x</v>'))), "ARKUSZ_CZESC");
  await blad(zbudujZip(zmien(MALE_CZESCI, "xl/worksheets/sheet1.xml", (x) => x.replace('t="s"><v>0</v>', 't="s"><v>-1</v>'))), "ARKUSZ_CZESC");
  const bezTekstow = await zapiszXlsx(MALY_UKLAD.skoroszyt, { teksty: "inline" });
  const zIndeksem = zmien(czesciZip(bezTekstow), "xl/worksheets/sheet1.xml", (x) => x.replace('t="inlineStr"><is><t>', 't="s"><v>0</v><is><t>'));
  await blad(zbudujZip(zIndeksem), "ARKUSZ_CZESC");
  // Skoroszyt z samymi arkuszami wykresu albo ukrytymi: jest arkusz, ale nie ma tabeli.
  const sameUkryte = await zapiszXlsx({ arkusze: [{ nazwa: "A", ukryty: true, wiersze: [{ komorki: [t("a"), t("b")] }, { komorki: [t("c"), t("d")] }] }] });
  await blad(sameUkryte, "OGOLNY_NIE_ODCZYTANO");
});

test("N88: środowisko bez DecompressionStream albo bez formatu deflate-raw to ARKUSZ_PRZEGLADARKA", async () => {
  assert.ok(czesciZip(MALY).length > 0);
  await bezDekompresji(async () => {
    assert.equal(typeof globalThis.DecompressionStream, "undefined");
    await blad(MALY, "ARKUSZ_PRZEGLADARKA");
  });
  await bezDekompresji(async () => {
    await blad(MALY, "ARKUSZ_PRZEGLADARKA");
  }, "bez-deflate-raw");
  assert.equal(typeof globalThis.DecompressionStream, "function", "strumień przywrócony");
  // Skoroszyt zapisany bez kompresji (metoda 0) nie potrzebuje strumienia.
  const bezKompresji = zbudujZip(MALE_CZESCI.map((c) => ({ ...c, metoda: 0 })));
  await bezDekompresji(async () => {
    assert.deepEqual((await ok(bezKompresji)).tabela, oczekiwanaTabela(MALY_UKLAD));
  });
});

// Arkusz z komentarzem XML o zadanym rozmiarze przed elementem głównym: po rozpakowaniu duży,
// po spakowaniu mały, a tabela ta sama.
function zWypelnieniem(czesci, nazwa, bajtow) {
  return zmien(czesci, nazwa, (x) => x.replace("?>", `?><!--${"a".repeat(bajtow)}-->`));
}

test("N88: część 40 MiB po rozpakowaniu przy małym rozmiarze w nagłówku: OGOLNY_ZA_DUZY i przerwanie rozpakowywania", async () => {
  const duzy = zWypelnieniem(MALE_CZESCI, "xl/worksheets/sheet1.xml", 40 * MIB);
  const zip = zbudujZip(duzy.map((c) => (c.nazwa === "xl/worksheets/sheet1.xml" ? { ...c, rozmiar: 100 } : c)));
  assert.ok(zip.length < 200_000, `ZIP po spakowaniu ma ${zip.length} bajtów`);
  const { wynik, odebrano } = await zLicznikiem(() => czytajArkusz(zip));
  assert.equal(wynik.ok, false);
  assert.equal(wynik.kod, "OGOLNY_ZA_DUZY");
  assert.ok(odebrano >= LIMITY.czesc && odebrano < LIMITY.czesc + 2 * MIB, `odebrano ${odebrano} bajtów: rozpakowywanie przerwane przy limicie, nie dokończone`);
  // Rozmiar w nagłówku większy niż limit: odrzucenie od razu, bez rozpakowywania tej części.
  const deklarowany = zbudujZip(MALE_CZESCI.map((c) => (c.nazwa === "xl/worksheets/sheet1.xml" ? { ...c, rozmiar: LIMITY.czesc + 1 } : c)));
  const bezStrumienia = await zLicznikiem(() => czytajArkusz(deklarowany));
  assert.equal(bezStrumienia.wynik.kod, "OGOLNY_ZA_DUZY");
  assert.ok(bezStrumienia.odebrano < MIB);
  // Dokładnie 32 MiB po rozpakowaniu jeszcze przechodzi (prawdziwy rozmiar w nagłówku), o bajt więcej już nie.
  const dlugoscArkusza = MALE_CZESCI.find((c) => c.nazwa === "xl/worksheets/sheet1.xml").bajty.length;
  const doLimitu = LIMITY.czesc - dlugoscArkusza - "<!---->".length;
  const granica = zWypelnieniem(MALE_CZESCI, "xl/worksheets/sheet1.xml", doLimitu);
  assert.equal(granica.find((c) => c.nazwa === "xl/worksheets/sheet1.xml").bajty.length, LIMITY.czesc);
  assert.deepEqual((await ok(zbudujZip(granica))).tabela, oczekiwanaTabela(MALY_UKLAD));
  const ponad = zWypelnieniem(MALE_CZESCI, "xl/worksheets/sheet1.xml", doLimitu + 1);
  assert.equal(ponad.find((c) => c.nazwa === "xl/worksheets/sheet1.xml").bajty.length, LIMITY.czesc + 1);
  await blad(zbudujZip(ponad), "OGOLNY_ZA_DUZY");
});

test("N88: trzy arkusze po 30 MiB: razem ponad 64 MiB, OGOLNY_ZA_DUZY i przerwanie rozpakowywania", async () => {
  const wiersze = [{ komorki: [t("a"), t("b")] }, { komorki: [t("c"), t("d")] }];
  const trzy = await zapiszXlsx({ arkusze: ["Jeden", "Dwa", "Trzy"].map((nazwa) => ({ nazwa, wiersze })) });
  let czesci = czesciZip(trzy);
  for (const nazwa of ["xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml", "xl/worksheets/sheet3.xml"]) czesci = zWypelnieniem(czesci, nazwa, 30 * MIB);
  const zip = zbudujZip(czesci);
  assert.ok(zip.length < 300_000, `ZIP po spakowaniu ma ${zip.length} bajtów`);
  const { wynik, odebrano } = await zLicznikiem(() => czytajArkusz(zip));
  assert.equal(wynik.ok, false);
  assert.equal(wynik.kod, "OGOLNY_ZA_DUZY");
  assert.ok(odebrano >= LIMITY.razem && odebrano < LIMITY.razem + 2 * MIB, `odebrano ${odebrano} bajtów: przerwane przy limicie 64 MiB, a trzeci arkusz miał 30 MiB`);
  // Dwa takie arkusze mieszczą się w limicie, a tabela jest ta sama.
  const dwa = zbudujZip(zWypelnieniem(zWypelnieniem(czesciZip(await zapiszXlsx({ arkusze: ["Jeden", "Dwa"].map((nazwa) => ({ nazwa, wiersze })) })), "xl/worksheets/sheet1.xml", 30 * MIB), "xl/worksheets/sheet2.xml", 30 * MIB));
  const w = await ok(dwa);
  assert.deepEqual(w.tabela, [["a", "b"], ["c", "d"]]);
  assert.equal(w.arkusz.liczba, 2);
});

test("N88: limit wierszy i kolumn (wartości domyślne z opisu, zmniejszone w opcji tylko do prób granicy)", async () => {
  const wiersz = (i) => [t(`w${i}`), n(String(i))];
  const x = await zapiszXlsx(tabelaProsta([[t("a"), t("b")], ...Array.from({ length: 6 }, (_, i) => wiersz(i))]));
  assert.equal((await ok(x, { limity: { wiersze: 7 } })).tabela.length, 7, "dokładnie na limicie");
  await blad(x, "OGOLNY_ZA_DUZY", { limity: { wiersze: 6 } });
  // Szerokość 64 przechodzi, 65 nie.
  const szeroki = (k) => zapiszXlsx(tabelaProsta([Array.from({ length: k }, (_, i) => t(`k${i}`)), Array.from({ length: k }, (_, i) => t(`d${i}`))]));
  assert.equal((await ok(await szeroki(64))).tabela[0].length, 64);
  await blad(await szeroki(65), "OGOLNY_ZA_DUZY");
});

// --- N89 ---------------------------------------------------------------------------------------

test("N89: XLS, XLSB, ODS i XLSX z hasłem to ARKUSZ_INNY_FORMAT", async () => {
  // XLS i XLSX z hasłem (kontener OLE) rozpoznane po początku pliku.
  const ole = new Uint8Array(2048);
  ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  await blad(ole, "ARKUSZ_INNY_FORMAT");
  await blad(ole.slice(0, 8), "ARKUSZ_INNY_FORMAT");
  // XLSB: ZIP, w którym skoroszyt ma nazwę kończącą się na .bin.
  const korzen = (cel) => `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="${cel}"/></Relationships>`;
  const xlsb = zbudujZip([{ nazwa: "_rels/.rels", bajty: korzen("xl/workbook.bin") }, { nazwa: "xl/workbook.bin", bajty: new Uint8Array([1, 2, 3]) }]);
  await blad(xlsb, "ARKUSZ_INNY_FORMAT");
  await blad(zbudujZip([{ nazwa: "_rels/.rels", bajty: korzen("/xl/Workbook.BIN") }]), "ARKUSZ_INNY_FORMAT");
  // ODS: ZIP z wpisem mimetype albo content.xml.
  const ods = zbudujZip([{ nazwa: "mimetype", bajty: "application/vnd.oasis.opendocument.spreadsheet", metoda: 0 }, { nazwa: "content.xml", bajty: "<x/>" }]);
  await blad(ods, "ARKUSZ_INNY_FORMAT");
  await blad(zbudujZip([{ nazwa: "content.xml", bajty: "<x/>" }]), "ARKUSZ_INNY_FORMAT");
  await blad(zbudujZip([{ nazwa: "mimetype", bajty: "x", metoda: 0 }]), "ARKUSZ_INNY_FORMAT");
  // Zwykły XLSX nie jest żadnym z nich.
  assert.equal((await czytajArkusz(MALY)).ok, true);
});

// --- N90 ---------------------------------------------------------------------------------------

const arkuszDanych = (nazwa, liczbaWierszy, opcje = {}) => ({
  nazwa,
  ...opcje,
  wiersze: [{ komorki: [t("Dzień"), t("Wartość")] }, ...Array.from({ length: liczbaWierszy - 1 }, (_, i) => ({ komorki: [t(`${nazwa}-${i}`), n(String(i))] }))],
});

test("N90: wybór arkusza z najdłuższą tabelą: Dane (1095 wierszy) i ZestawienieZbiorcze (36 wierszy)", async () => {
  const w = await ok(await zapiszXlsx({ arkusze: [arkuszDanych("Dane", 1095), arkuszDanych("ZestawienieZbiorcze", 36)] }));
  assert.equal(w.nazwaDoPodgladu, "Dane");
  assert.equal(w.tabela.length, 1095);
  assert.deepEqual(w.arkusz, { liczba: 2, numer: 1, datyZLiczb: false, pominieteKomorki: 0 });
  // Odwrotna kolejność: numer wskazuje miejsce wybranego arkusza.
  const odwrotnie = await ok(await zapiszXlsx({ arkusze: [arkuszDanych("ZestawienieZbiorcze", 36), arkuszDanych("Dane", 1095)] }));
  assert.equal(odwrotnie.nazwaDoPodgladu, "Dane");
  assert.deepEqual(odwrotnie.arkusz, { liczba: 2, numer: 2, datyZLiczb: false, pominieteKomorki: 0 });
  // Remis: pierwszy.
  const remis = await ok(await zapiszXlsx({ arkusze: [arkuszDanych("Pierwszy", 20), arkuszDanych("Drugi", 20)] }));
  assert.equal(remis.nazwaDoPodgladu, "Pierwszy");
  assert.equal(remis.arkusz.numer, 1);
  // Jeden arkusz z tabelą, drugi bez (pojedyncza kolumna): liczba i numer liczą tylko arkusze z tabelą.
  const jedna = await ok(await zapiszXlsx({ arkusze: [{ nazwa: "Uwagi", wiersze: [{ komorki: [t("a")] }, { komorki: [t("b")] }] }, arkuszDanych("Dane", 10)] }));
  assert.deepEqual(jedna.arkusz, { liczba: 1, numer: 1, datyZLiczb: false, pominieteKomorki: 0 });
  assert.equal(jedna.nazwaDoPodgladu, "Dane");
  // Żaden arkusz nie ma tabeli.
  await blad(await zapiszXlsx({ arkusze: [{ nazwa: "A", wiersze: [{ komorki: [t("a")] }] }, { nazwa: "B", wiersze: [] }] }), "OGOLNY_NIE_ODCZYTANO");
  await blad(await zapiszXlsx({ arkusze: [{ nazwa: "A", wiersze: [{ komorki: [t("a"), t("b")] }] }] }), "OGOLNY_NIE_ODCZYTANO");
});

test("N90: arkusz ukryty (hidden, veryHidden) z dłuższą tabelą i arkusz wykresu są pominięte", async () => {
  const x = await zapiszXlsx({
    arkusze: [
      arkuszDanych("Ukryty", 500, { ukryty: true }),
      { nazwa: "Wykres", wykres: true },
      arkuszDanych("BardzoUkryty", 400, { ukryty: "bardzo" }),
      arkuszDanych("Dane", 30),
    ],
  });
  const w = await ok(x);
  assert.equal(w.nazwaDoPodgladu, "Dane");
  assert.deepEqual(w.arkusz, { liczba: 1, numer: 1, datyZLiczb: false, pominieteKomorki: 0 });
  assert.equal(w.tabela.length, 30);
});

test("N90: dwanaście arkuszy, najdłuższa tabela w jedenastym: czytanych jest dziesięć, jedenasty nieotwarty", async () => {
  const arkusze = Array.from({ length: 12 }, (_, i) => arkuszDanych(`A${i + 1}`, i === 10 ? 200 : 5 + i));
  const x = await zapiszXlsx({ arkusze });
  const w = await ok(x);
  assert.equal(w.arkusz.liczba, 10);
  assert.equal(w.nazwaDoPodgladu, "A10", "najdłuższy z pierwszych dziesięciu");
  assert.equal(w.arkusz.numer, 10);
  assert.equal(w.tabela.length, 5 + 9);
  // Jedenastego arkusza czytnik nie rozpakowuje: uszkodzony wpis (zła suma CRC) nie przeszkadza.
  const uszkodzony = zbudujZip(czesciZip(x).map((c) => (c.nazwa === "xl/worksheets/sheet11.xml" ? { ...c, crc: 1 } : c)));
  assert.equal((await czytajArkusz(uszkodzony)).arkusz.liczba, 10);
  const { utworzono } = await zLicznikiem(() => czytajArkusz(x));
  assert.equal(utworzono, 5 + 10, "kolejne części: relacje pakietu, skoroszyt, relacje skoroszytu, style, teksty wspólne i dziesięć arkuszy");
  // Ukryte i wykresy nie liczą się do dziesięciu.
  const zUkrytymi = await zapiszXlsx({
    arkusze: [arkuszDanych("U1", 50, { ukryty: true }), { nazwa: "W", wykres: true }, arkuszDanych("U2", 50, { ukryty: "bardzo" }),
      ...Array.from({ length: 11 }, (_, i) => arkuszDanych(`V${i + 1}`, 5 + i))],
  });
  const wynik = await ok(zUkrytymi);
  assert.equal(wynik.arkusz.liczba, 10);
  assert.equal(wynik.nazwaDoPodgladu, "V10");
});

// --- N91 ---------------------------------------------------------------------------------------

test("N91: koniec linii, tabulator i _x000D_ w komórce to jeden odstęp; _x005F_ to podkreślenie", async () => {
  const x = await zapiszXlsx(tabelaProsta([
    [t("Data\ngodzina"), t("Pobór_x000D_\u00a0[kWh]"), t("A_x000D__x000A_B"), t("C\r\nD\rE\tF")],
    [t("x"), t("_x005F_x000D_"), t("_x0041_BC"), t("a_xZZZZ_b _x00_ _x000D")],
  ]));
  const w = await ok(x);
  assert.deepEqual(w.tabela[0], ["Data godzina", "Pobór \u00a0[kWh]", "A B", "C D E F"]);
  assert.deepEqual(w.tabela[1], ["x", "_x000D_", "ABC", "a_xZZZZ_b _x00_ _x000D"]);
  // Te same znaki w tekście komórki zapisanym jako inlineStr, str i CDATA.
  for (const zapis of [{ teksty: "inline" }, { teksty: "str" }, { cdata: true }]) {
    const wynik = await ok(await zapiszXlsx(tabelaProsta([[t("Data\ngodzina"), t("b")], [t("x"), t("y")]]), zapis));
    assert.equal(wynik.tabela[0][0], "Data godzina", JSON.stringify(zapis));
  }
  // Zapis _xHHHH_ małymi literami i para zastępcza.
  const para = await ok(await zapiszXlsx(tabelaProsta([[t("_x00e9_"), t("_xD83D__xDE00_")], [t("x"), t("y")]])));
  assert.deepEqual(para.tabela[0], ["é", "\u{1F600}"]);
});

test("N91: znaki sterujące i formatujące w komórce (U+202E i inne) odrzucają plik: OGOLNY_ZNAKI", async () => {
  const rtl = "\u202e";
  const x = await zapiszXlsx(tabelaProsta([[t("a"), t("b")], [t(`1${rtl}2`), t("3")]]));
  await blad(x, "OGOLNY_ZNAKI");
  // Cc, Cf, Zl i Zp: znak zapisany bezpośrednio i jako _xHHHH_.
  for (const znak of ["\u0007", "\u200b", "\u2028", "\u2029", "\ufeff", "\u00ad", "\u0085", "\u202a"]) {
    await blad(await zapiszXlsx(tabelaProsta([[t("a"), t("b")], [t(`x${znak}y`), t("3")]])), "OGOLNY_ZNAKI");
  }
  for (const kod of ["0007", "200B", "2028", "202E", "0000", "007F"]) {
    await blad(await zapiszXlsx(tabelaProsta([[t("a"), t("b")], [t(`_x${kod}_`), t("3")]])), "OGOLNY_ZNAKI");
  }
  // Znak w nagłówku, w tytule nad tabelą i w komórce typu str.
  await blad(await zapiszXlsx(tabelaProsta([[t(`a${rtl}`), t("b")], [t("1"), t("3")]])), "OGOLNY_ZNAKI");
  await blad(await zapiszXlsx(tabelaProsta([[t(`a${rtl}`), t("b")], [t("1"), t("3")]]), { teksty: "str" }), "OGOLNY_ZNAKI");
  // Dozwolone: twarda spacja, wąska twarda spacja, polskie litery, emoji, myślnik.
  const dobre = await ok(await zapiszXlsx(tabelaProsta([[t("a\u00a0b\u202fc"), t("żółć–\u{1F600}")], [t("1"), t("3")]])));
  assert.deepEqual(dobre.tabela[0], ["a\u00a0b\u202fc", "żółć–\u{1F600}"]);
  // Znak tylko w kolumnie dalszej niż szerokość tabeli albo w innym (nieczytanym) arkuszu nie odrzuca pliku.
  const poza = await ok(await zapiszXlsx(tabelaProsta([[t("a"), t("b")], [t("1"), t("2"), t(`x${rtl}`, 9)], [t("3"), t("4")]])));
  assert.equal(poza.arkusz.pominieteKomorki, 1);
  const wUkrytym = await ok(await zapiszXlsx({ arkusze: [arkuszDanych("Dane", 5), { nazwa: "U", ukryty: true, wiersze: [{ komorki: [t(`a${rtl}`), t("b")] }, { komorki: [t("c"), t("d")] }] }] }));
  assert.equal(wUkrytym.tabela.length, 5);
});

// --- N92 ---------------------------------------------------------------------------------------

test("N92: ukryta kolumna z numerem punktu poboru, komórki scalone i formuła z zapamiętanym wynikiem", async () => {
  const ppe = PPE_FIKCYJNE[0];
  const x = await zapiszXlsx(
    {
      arkusze: [{
        nazwa: "Dane",
        ukryteKolumny: [3],
        scalenia: ["A1:D1", "A5:A6", "B7:C7"],
        wiersze: [
          { numer: 1, komorki: [t("Tytuł scalony", 1), t("ukryta wartość", 2), t("druga", 3)] },
          { numer: 2, komorki: [t("Dzień", 1), t("Pobór", 2), t("Nr", 3), t("Razem", 4)] },
          { numer: 3, komorki: [t("2026-10-01 01:00:00", 1), n("1", 2), t(ppe, 3), { liczba: "3", formula: "A3+B3", kolumna: 4 }] },
          { numer: 4, komorki: [t("2026-10-01 02:00:00", 1), n("2", 2), t(ppe, 3), { tekst: "ok", formula: 'IF(1,"ok")', kolumna: 4 }] },
          { numer: 5, komorki: [t("scalony pionowo", 1), n("4", 2), t(ppe, 3), n("5", 4)] },
          { numer: 6, komorki: [t("cień", 1), n("6", 2), t(ppe, 3), n("7", 4)] },
          { numer: 7, komorki: [t("2026-10-01 05:00:00", 1), t("lewa", 2), t("prawa", 3), n("8", 4)] },
        ],
      }],
    },
  );
  const wynik = await ok(x);
  const ppeTekst = ppe;
  assert.deepEqual(wynik.tabela, [
    ["Tytuł scalony", "", "", ""],
    ["Dzień", "Pobór", "Nr", "Razem"],
    ["2026-10-01 01:00:00", "1", ppeTekst, "3"],
    ["2026-10-01 02:00:00", "2", ppeTekst, "ok"],
    ["scalony pionowo", "4", ppeTekst, "5"],
    ["", "6", ppeTekst, "7"],
    ["2026-10-01 05:00:00", "lewa", "", "8"],
  ]);
  // Ukryta kolumna jest czytana jak widoczna: numer z kolumny C jest w tabeli (usunie go dopiero wzorzec numeru).
  assert.equal(wynik.tabela.filter((r) => r[2] === ppeTekst).length, 4);
  // Formuła bez zapamiętanego wyniku to komórka pusta, formuła nie jest czytana jako wartość.
  const czesci = zmien(czesciZip(x), "xl/worksheets/sheet1.xml", (xml) => xml.replace('<c r="D3"><f>A3+B3</f><v>3</v></c>', '<c r="D3"><f>SUM(A1:A2)</f></c>'));
  assert.equal((await ok(zbudujZip(czesci))).tabela[2][3], "");
});

test("typy komórek: logiczna, błąd, data ISO, wynik formuły tekstowej, liczba w komórce tekstowej", async () => {
  const x = await zapiszXlsx(tabelaProsta([
    [t("typ"), t("wartość")],
    [t("b1"), n("1", 2)], [t("b0"), n("0", 2)], [t("e"), n("#N/A", 2)], [t("d"), n("2026-10-01T01:00:00", 2)], [t("s"), n("12.50", 2)],
  ]));
  let czesci = czesciZip(x);
  for (const [adres, typ] of [["B2", "b"], ["B3", "b"], ["B4", "e"], ["B5", "d"], ["B6", "str"]]) {
    czesci = zmien(czesci, "xl/worksheets/sheet1.xml", (xml) => xml.replace(`<c r="${adres}">`, `<c r="${adres}" t="${typ}">`));
  }
  const w = await ok(zbudujZip(czesci));
  assert.deepEqual(w.tabela.map((r) => r[1]), ["wartość", "1", "0", "#N/A", "2026-10-01T01:00:00", "12.50"]);
  // Nieznany typ komórki: tekst z <v> bez zmian.
  const nieznany = zmien(czesciZip(x), "xl/worksheets/sheet1.xml", (xml) => xml.replace('<c r="B2">', '<c r="B2" t="zzz">'));
  assert.equal((await ok(zbudujZip(nieznany))).tabela[1][1], "1");
});

test("komórki bez adresu i wiersze bez numeru: pozycja z poprzedniej komórki i wiersza, adres ma pierwszeństwo", async () => {
  // Scalenia wskazują komórki po adresach, więc zapis bez adresów musi dać te same numery.
  const opis = tabelaProsta([
    [{ ...t("a"), kolumna: 1 }, t("b", 2), t("c", 3)],
    [t("d", 1), t("e", 3)],
    [t("f", 1), t("g", 2), t("h", 3)],
  ], { scalenia: ["A1:B1", "B3:C3"] });
  opis.arkusze[0].wiersze[1].numer = 3;
  opis.arkusze[0].wiersze[2].numer = 4;
  const oczekiwana = [["a", "", "c"], ["d", "", ""], ["f", "g", "h"]];
  for (const adresy of [true, false]) {
    const w = await ok(await zapiszXlsx(opis, { adresy }));
    assert.deepEqual(w.tabela, oczekiwana, `adresy: ${adresy}`);
  }
  // Scalenie „B3:C3” dotyczy wiersza, który ma numer 3 także bez adresów: odcina e (kolumna C).
  // Adres komórki ma pierwszeństwo przed pozycją po poprzedniej komórce.
  const x = await zapiszXlsx(tabelaProsta([[t("a"), t("b")], [t("c"), t("d")], [t("e"), t("f")]]));
  const przesuniety = zmien(czesciZip(x), "xl/worksheets/sheet1.xml", (xml) => xml.replace('<c r="B2"', '<c r="C2"').replace('<c r="A2"', '<c r="B2"'));
  const w = await ok(zbudujZip(przesuniety));
  assert.deepEqual(w.tabela, [["a", "b"], ["", "c"], ["e", "f"]]);
  assert.equal(w.arkusz.pominieteKomorki, 1, "komórka d w kolumnie C jest za tabelą");
});

// --- Odporność na dane celowo złośliwe: czas, pamięć, kawałki wejścia ------------------------------

const nic = { poczatek() {}, koniec() {}, tekst() {} };
const MILION = 1 << 20;

// Czas wykonania w ms.
async function czas(fn) {
  const t0 = performance.now();
  const wynik = await fn();
  return { wynik, ms: performance.now() - t0 };
}

test("XML: znacznik z milionem odstępów (zamykający, otwierający, w tekście) jest czytany w czasie liniowym", async () => {
  const odstepy = " ".repeat(MILION);
  const przypadki = {
    "zamykający: odstępy po nazwie": `<x></x${odstepy}>`,
    "zamykający: odstępy przed nazwą (błąd)": `<x></${odstepy}x>`,
    "otwierający: odstępy przed atrybutem": `<x${odstepy}a="1"/>`,
    "otwierający: odstępy wokół =": `<x a${odstepy}=${odstepy}"1"/>`,
    "tekst z samych odstępów": `<x>${odstepy}</x>`,
    "komentarz": `<x><!--${odstepy}--></x>`,
    "deklaracja": `<?xml version="1.0"${odstepy}?><x/>`,
    "kilkaset tysięcy encji": `<x>${"&amp;".repeat(200_000)}</x>`,
    "kilkaset tysięcy elementów": `<x>${"<y/>".repeat(200_000)}</x>`,
  };
  for (const [opis, xml] of Object.entries(przypadki)) {
    const { ms } = await czas(() => {
      try {
        czytajXml(xml, nic);
      } catch (blad) {
        assert.ok(blad instanceof BladXml, `${opis}: ${blad.message}`);
      }
    });
    assert.ok(ms < 2000, `${opis}: ${Math.round(ms)} ms`);
  }
  // Poprawne i błędne znaczniki zamykające dają właściwy wynik.
  assert.doesNotThrow(() => czytajXml(`<x></x${odstepy}>`, nic));
  assert.throws(() => czytajXml(`<x></${odstepy}x>`, nic), BladXml);
  assert.doesNotThrow(() => czytajXml("<x></x \r\n\t>", nic));
  assert.throws(() => czytajXml("<x></y>", nic), BladXml);
  // To samo w części arkusza: ARKUSZ_XML, w krótkim czasie.
  const zlyArkusz = zmien(MALE_CZESCI, "xl/worksheets/sheet1.xml", (x) => x.replace("</worksheet>", `</${odstepy}worksheet>`));
  const { wynik, ms } = await czas(() => czytajArkusz(zbudujZip(zlyArkusz)));
  assert.deepEqual(wynik, { ok: false, kod: "ARKUSZ_XML" });
  assert.ok(ms < 2000, `część z milionem odstępów: ${Math.round(ms)} ms`);
});

function litery(numer) {
  let l = "";
  for (let k = numer; k > 0; k = Math.floor((k - 1) / 26)) l = String.fromCharCode(65 + ((k - 1) % 26)) + l;
  return l;
}

test("scalenia: 8000 wierszy i 8000 scaleń aktywnych jednocześnie liczy się w czasie bliskim liniowemu", async () => {
  const wierszy = 8000;
  const wiersze = Array.from({ length: wierszy }, (_, i) => ({ komorki: [t(`a${i}`), n(String(i))] }));
  // Scalenia pionowe w kolumnach od C: każde obejmuje wszystkie wiersze.
  const scalenia = Array.from({ length: 8000 }, (_, i) => `${litery(i + 3)}1:${litery(i + 3)}${wierszy}`);
  const x = await zapiszXlsx({ arkusze: [{ nazwa: "Dane", wiersze, scalenia }] });
  const { wynik, ms } = await czas(() => czytajArkusz(x));
  assert.equal(wynik.ok, true);
  assert.equal(wynik.tabela.length, wierszy);
  assert.ok(ms < 2000, `${Math.round(ms)} ms`);
});

test("scalenia: limit liczby elementów mergeCell (10 000) i zgodność z prostym liczeniem na losowych zakresach", async () => {
  const wiersze = [{ komorki: [t("a"), t("b")] }, { komorki: [t("c"), t("d")] }];
  const zScaleniami = (ile) => zapiszXlsx({ arkusze: [{ nazwa: "A", wiersze, scalenia: Array.from({ length: ile }, (_, i) => `${litery(i + 3)}1:${litery(i + 3)}2`) }] });
  assert.equal((await czytajArkusz(await zScaleniami(10_000))).ok, true, "dokładnie 10 000");
  assert.deepEqual(await czytajArkusz(await zScaleniami(10_001)), { ok: false, kod: "OGOLNY_ZA_DUZY" });
  assert.deepEqual(await czytajArkusz(await zScaleniami(4), { limity: { scalenia: 3 } }), { ok: false, kod: "OGOLNY_ZA_DUZY" });
  assert.equal((await czytajArkusz(await zScaleniami(3), { limity: { scalenia: 3 } })).ok, true);

  // Siatka 60 × 6 z pełnymi komórkami i rozłącznymi scaleniami w kolumnach 2–5 (kolumny 1 i 6
  // bez scaleń, więc każdy wiersz ma szerokość 6). Oczekiwany wynik liczony wprost.
  let ziarno = 12345;
  const los = (granica) => {
    ziarno = (Math.imul(ziarno, 0x41c64e6d) + 12345) >>> 0;
    return (ziarno >>> 8) % granica;
  };
  const w = 60;
  const zajete = new Set();
  const zakresy = [];
  for (let proba = 0; proba < 3000; proba++) {
    const [r1, k1] = [1 + los(w), 2 + los(4)];
    const [r2, k2] = [Math.min(w, r1 + los(6)), Math.min(5, k1 + los(3))];
    const komorki = [];
    for (let r = r1; r <= r2; r++) for (let k = k1; k <= k2; k++) komorki.push(`${r},${k}`);
    if (komorki.some((c) => zajete.has(c))) continue;
    komorki.forEach((c) => zajete.add(c));
    zakresy.push([r1, k1, r2, k2]);
  }
  assert.ok(zakresy.length > 20);
  const oczekiwana = Array.from({ length: w }, (_, i) => Array.from({ length: 6 }, (_, j) => `${i + 1},${j + 1}`));
  for (const [r1, k1, r2, k2] of zakresy) {
    for (let r = r1; r <= r2; r++) for (let k = k1; k <= k2; k++) if (r !== r1 || k !== k1) oczekiwana[r - 1][k - 1] = "";
  }
  const siatka = await zapiszXlsx({
    arkusze: [{
      nazwa: "A",
      scalenia: zakresy.map(([r1, k1, r2, k2]) => `${litery(k1)}${r1}:${litery(k2)}${r2}`).sort(() => los(3) - 1),
      wiersze: oczekiwana.map((wiersz, i) => ({ numer: i + 1, komorki: wiersz.map((_, j) => t(`${i + 1},${j + 1}`, j + 1)) })),
    }],
  });
  const wynik = await czytajArkusz(siatka);
  assert.equal(wynik.ok, true);
  assert.deepEqual(wynik.tabela, oczekiwana);
});

test("scalenia nakładające się (A1:C3 i B2:B3): dokumentacja obecnego zachowania, bez wycieku poza wartości komórek", async () => {
  // Nakładające się scalenia są błędem pliku (programy ich nie zapisują). Czytnik nie wykrywa
  // nakładania: dla komórki bierze ostatni aktywny zakres zaczynający się w jej kolumnie albo
  // przed nią, więc część komórek, które zewnętrzne scalenie powinno opróżnić, zostaje. Zostają
  // wyłącznie wartości komórek z pliku, a koszt się nie zmienia.
  const komorki = (r) => [t(`${r}A`, 1), t(`${r}B`, 2), t(`${r}C`, 3)];
  const x = await zapiszXlsx(tabelaProsta([komorki(1), komorki(2), komorki(3)], { scalenia: ["A1:C3", "B2:B3"] }));
  const w = await ok(x);
  assert.deepEqual(w.tabela, [
    ["1A", "", ""],
    ["", "2B", "2C"],
    ["", "", "3C"],
  ]);
  const wartosciPliku = new Set(["1A", "1B", "1C", "2A", "2B", "2C", "3A", "3B", "3C", ""]);
  assert.ok(w.tabela.flat().every((v) => wartosciPliku.has(v)));
  // Zewnętrzne scalenie bez nakładania opróżnia wszystko poza pierwszą komórką (wiersze 2 i 3 znikają).
  const bez = await ok(await zapiszXlsx(tabelaProsta([komorki(1), komorki(2), komorki(3), komorki(4), komorki(5)], { scalenia: ["A1:C3"] })));
  assert.deepEqual(bez.tabela, [["1A", "", ""], ["4A", "4B", "4C"], ["5A", "5B", "5C"]]);
});

test("kolejność wierszy: tabela jest według numerów wierszy z pliku, z scaleniami i bez", async () => {
  const wiersze = [[t("a", 1), t("b", 2)], [t("c", 1), t("d", 2)], [t("e", 1), t("f", 2)], [t("g", 1), t("h", 2)]];
  for (const scalenia of [undefined, ["A2:B2"]]) {
    const x = await zapiszXlsx(tabelaProsta(wiersze, scalenia ? { scalenia } : {}));
    const odwrocone = zmien(czesciZip(x), "xl/worksheets/sheet1.xml", (xml) => {
      const poczatek = xml.indexOf("<row ");
      const koniec = xml.lastIndexOf("</row>") + "</row>".length;
      return xml.slice(0, poczatek) + xml.slice(poczatek, koniec).split("</row>").filter(Boolean).reverse().map((r) => `${r}</row>`).join("") + xml.slice(koniec);
    });
    const oczekiwana = [["a", "b"], scalenia ? ["c", ""] : ["c", "d"], ["e", "f"], ["g", "h"]];
    assert.deepEqual((await ok(x)).tabela, oczekiwana, `w kolejności, scalenia: ${scalenia}`);
    assert.deepEqual((await ok(zbudujZip(odwrocone))).tabela, oczekiwana, `odwrócone, scalenia: ${scalenia}`);
  }
});

test("rozpakowanie: wejście idzie kawałkami, a po przekroczeniu limitu kolejne kawałki nie są zapisywane", async () => {
  // 40 MiB tego samego znaku (kilkadziesiąt KB po spakowaniu) i 2 MiB prawie nieściśliwego tekstu:
  // limit 32 MiB pada na początku wejścia, a ZIP ma ponad 40 kawałków.
  let ziarno = 7;
  const alfabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const losowe = Array.from({ length: 2 * MILION }, () => {
    ziarno = (Math.imul(ziarno, 1664525) + 0x3c6ef35f) >>> 0;
    return alfabet[(ziarno >>> 16) % alfabet.length];
  }).join("");
  const czesci = zmien(MALE_CZESCI, "xl/worksheets/sheet1.xml", (x) => x.replace("?>", `?><!--${"a".repeat(40 * MIB)}${losowe}-->`));
  // Rozmiar w nagłówku zaniżony, żeby czytnik nie odrzucił części z góry, tylko rozpakowywał.
  const zip = zbudujZip(czesci.map((c) => (c.nazwa === "xl/worksheets/sheet1.xml" ? { ...c, rozmiar: 100 } : c)));
  assert.ok(zip.length > 40 * KAWALEK_WEJSCIA, `ZIP ma ${zip.length} bajtów`);
  const { wynik, odebrano, zapisano, zapisow } = await zLicznikiem(() => czytajArkusz(zip));
  assert.deepEqual(wynik, { ok: false, kod: "OGOLNY_ZA_DUZY" });
  assert.ok(odebrano >= LIMITY.czesc && odebrano < LIMITY.czesc + 2 * MIB, `odebrano ${odebrano}`);
  // Do strumienia trafiły tylko części małe (kilka kawałków) i początek arkusza, nie cały arkusz.
  assert.ok(zapisano < zip.length / 4, `zapisano ${zapisano} z ${zip.length} bajtów ZIP-a`);
  assert.ok(zapisow >= 7 && zapisow < 20, `zapisów: ${zapisow}`);
});

test("rozpakowanie: część większa niż jeden kawałek wejścia jest rozpakowana w całości z kilku zapisów", async () => {
  const wiersze = Array.from({ length: 6000 }, (_, i) => [t(`2026-10-${String(1 + (i % 28)).padStart(2, "0")} ${i}:00`), n(`${i}.${(i * 7919) % 1000}`)]);
  const x = await zapiszXlsx(tabelaProsta([[t("a"), t("b")], ...wiersze]));
  const arkusz = czesciZip(x).find((c) => c.nazwa === "xl/worksheets/sheet1.xml");
  assert.ok(arkusz.bajty.length > 10 * KAWALEK_WEJSCIA);
  const { wynik, zapisow, zapisano } = await zLicznikiem(() => czytajArkusz(x));
  assert.equal(wynik.ok, true);
  assert.equal(wynik.tabela.length, 6001);
  assert.ok(zapisano <= x.length && zapisow > 6, `zapisów: ${zapisow}`);
});

// --- Pamięć i wybór najlepszego arkusza ------------------------------------------------------------

test("komórki za 64. kolumną: liczone, nie trzymane; szerokość i pominięte komórki zgadzają się z liczeniem", async () => {
  const wiersze = Array.from({ length: 40 }, (_, i) => [t(`a${i}`, 1), t(`b${i}`, 2), ...(i === 5 ? [t("x", 100), t("y", 200), t("   ", 300)] : [])]);
  const w = await ok(await zapiszXlsx(tabelaProsta(wiersze)));
  assert.equal(w.tabela[0].length, 2);
  assert.equal(w.arkusz.pominieteKomorki, 2, "dwie niepuste komórki za tabelą, odstępy się nie liczą");
  // Wiersz z samymi komórkami za 64. kolumną nie jest wierszem pustym i ma szerokość tej kolumny.
  const dalekie = await ok(await zapiszXlsx(tabelaProsta([[t("a", 1), t("b", 2)], [t("x", 70)], [t("c", 1), t("d", 2)]])));
  assert.deepEqual(dalekie.tabela, [["a", "b"], ["", ""], ["c", "d"]]);
  assert.equal(dalekie.arkusz.pominieteKomorki, 1);
  // Komórka dokładnie w 64. kolumnie jest trzymana i należy do tabeli, gdy dwa wiersze ją mają.
  const w64 = await ok(await zapiszXlsx(tabelaProsta([[t("a", 1), t("b", 64)], [t("c", 1), t("d", 64)]])));
  assert.equal(w64.tabela[0].length, 64);
  assert.equal(w64.tabela[1][63], "d");
});

test("wybór arkusza: najdłuższa tabela wygrywa także wtedy, gdy czytany jest po niej krótszy arkusz; zbyt szeroki najdłuższy odrzuca plik", async () => {
  const waski = (nazwa, n2) => arkuszDanych(nazwa, n2);
  const szeroki = (nazwa, n2) => ({
    nazwa,
    wiersze: Array.from({ length: n2 }, (_, i) => ({ komorki: [t(`k${i}`, 1), t("x", 70)] })),
  });
  const wygrywaDlugi = await ok(await zapiszXlsx({ arkusze: [waski("Krotki", 5), waski("Dlugi", 30), waski("Sredni", 10)] }));
  assert.equal(wygrywaDlugi.nazwaDoPodgladu, "Dlugi");
  assert.equal(wygrywaDlugi.arkusz.numer, 2);
  // Szeroki arkusz o mniejszej liczbie wierszy nie przeszkadza.
  assert.equal((await ok(await zapiszXlsx({ arkusze: [szeroki("Szeroki", 5), waski("Waski", 30)] }))).nazwaDoPodgladu, "Waski");
  // Szeroki arkusz o największej liczbie wierszy: plik jest za duży (kolumny).
  await blad(await zapiszXlsx({ arkusze: [waski("Waski", 5), szeroki("Szeroki", 30)] }), "OGOLNY_ZA_DUZY");
});

test("wybór arkusza liczy niepuste wiersze tabeli razem z wierszami tytułu, opisu i sumy", async () => {
  // Arkusz A: 3 wiersze tytułu i opisu + nagłówek + 5 wierszy danych = 9 wierszy; arkusz B: nagłówek
  // i 7 wierszy danych = 8 wierszy (B ma więcej wierszy danych, A więcej wierszy w ogóle).
  const a = {
    nazwa: "A",
    wiersze: [
      { komorki: [t("tytuł", 1), t("x", 2)] }, { komorki: [t("opis", 1), t("y", 2)] }, { komorki: [t("opis 2", 1), t("z", 2)] },
      { komorki: [t("Dzień", 1), t("Wartość", 2)] },
      ...Array.from({ length: 5 }, (_, i) => ({ komorki: [t(`d${i}`, 1), n("1", 2)] })),
    ],
  };
  const w = await ok(await zapiszXlsx({ arkusze: [arkuszDanych("B", 8), a] }));
  assert.equal(w.nazwaDoPodgladu, "A");
  assert.deepEqual(w.arkusz, { liczba: 2, numer: 2, datyZLiczb: false, pominieteKomorki: 0 });
});

// --- Pliki pakietu Office, które nie są arkuszem ---------------------------------------------------

test("DOCX i PPTX (relacja officeDocument wskazuje część, której element główny nie jest skoroszytem) to OGOLNY_NIE_ODCZYTANO", async () => {
  const korzen = (cel) => `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="${cel}"/></Relationships>`;
  const docx = zbudujZip([
    { nazwa: "_rels/.rels", bajty: korzen("word/document.xml") },
    { nazwa: "word/document.xml", bajty: '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>' },
  ]);
  await blad(docx, "OGOLNY_NIE_ODCZYTANO");
  const pptx = zbudujZip([
    { nazwa: "_rels/.rels", bajty: korzen("ppt/presentation.xml") },
    { nazwa: "ppt/presentation.xml", bajty: '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>' },
  ]);
  await blad(pptx, "OGOLNY_NIE_ODCZYTANO");
  // Skoroszyt z przedrostkiem w elemencie głównym nadal jest skoroszytem; brak części to nadal ARKUSZ_CZESC.
  assert.equal((await czytajArkusz(await zapiszXlsx(MALY_UKLAD.skoroszyt, { przedrostek: "x" }))).ok, true);
  await blad(zbudujZip([{ nazwa: "_rels/.rels", bajty: korzen("word/document.xml") }]), "ARKUSZ_CZESC");
});

// --- Adresy komórek i wierszy ----------------------------------------------------------------------

test("adres komórki albo numer wiersza o złej postaci to ARKUSZ_XML, a brak atrybutu r to komórka po poprzedniej", async () => {
  const x = await zapiszXlsx(tabelaProsta([[t("a"), t("b")], [t("c"), t("d")], [t("e"), t("f")]]));
  const zAdresem = (stary, nowy) => zbudujZip(zmien(czesciZip(x), "xl/worksheets/sheet1.xml", (xml) => xml.replace(stary, nowy)));
  for (const zly of ["AAAA1", "XFE1", "1A", "A", "A1B", "", "$A$1", "A-1"]) {
    assert.deepEqual(await czytajArkusz(zAdresem('<c r="B2"', `<c r="${zly}"`)), { ok: false, kod: "ARKUSZ_XML" }, `adres „${zly}”`);
  }
  for (const zly of ["x", "0", "1048577", "-1", "", "1.5"]) {
    assert.deepEqual(await czytajArkusz(zAdresem('<row r="2"', `<row r="${zly}"`)), { ok: false, kod: "ARKUSZ_XML" }, `numer wiersza „${zly}”`);
  }
  // Największa kolumna (XFD) i największy wiersz są dobre: komórka w XFD leży za tabelą.
  const granica = await czytajArkusz(zAdresem('<c r="B2"', '<c r="XFD2"'));
  assert.equal(granica.ok, true);
  assert.equal(granica.arkusz.pominieteKomorki, 1);
  assert.equal((await czytajArkusz(zAdresem('<row r="3"', '<row r="1048576"'))).ok, true);
  // Brak atrybutu r: pozycja po poprzedniej komórce (to samo przy adresach małymi literami).
  assert.equal((await czytajArkusz(zAdresem('<c r="B2"', '<c r="b2"'))).ok, true);
});

// --- N93 ---------------------------------------------------------------------------------------

test("N93: raport godzinowy z eLicznika zapisany jako XLSX to ARKUSZ_ELICZNIK", async () => {
  const opcje = { od: "2026-10-01", do: "2026-10-02", ziarno: 1 };
  for (const wariant of ["surowy", "bez_numerow"]) {
    for (const zapis of [{}, { teksty: "inline" }, { adresy: false }]) {
      const w = await blad(await generujElicznikJakoArkusz(opcje, { wariant, zapis }), "ARKUSZ_ELICZNIK");
      assert.ok(!JSON.stringify(w).includes(PPE_FIKCYJNE[0]), "kod odrzucenia nie niesie danych z pliku");
    }
  }
  // Nagłówek z odstępami na brzegach komórek to ten sam nagłówek.
  const x = await zapiszXlsx({ arkusze: [{ nazwa: "R", wiersze: [{ komorki: ["Rodzaj energii", " Data i godzina", "Strefa ", "Wartosc[kWh/kvar]", "Kompletnosc[%]"].map((s, i) => t(s, i + 1)) }, { komorki: [t("x", 1), t("y", 2), t("z", 3), t("u", 4), t("w", 5)] }, { komorki: [t("x", 1), t("y", 2), t("z", 3), t("u", 4), t("w", 5)] }] }] });
  await blad(x, "ARKUSZ_ELICZNIK");
  // Inny arkusz o podobnych nazwach kolumn nie jest raportem z eLicznika.
  const inny = await zapiszXlsx(tabelaProsta([[t("Rodzaj energii"), t("Data i godzina"), t("Wartość")], [t("x"), t("y"), t("z")]]));
  assert.equal((await czytajArkusz(inny)).ok, true);
});

// --- N94 ---------------------------------------------------------------------------------------

test("N94: autor, ścieżka dysku i komentarz do komórki nie wychodzą z czytnika, a części z metadanymi nie są rozpakowywane", async () => {
  const autor = "Jan Probny";
  const sciezka = ["", "Users", "probny", "Dokumenty", "zestawienie.xlsx"].join("/");
  const komentarz = "uwaga do komórki o punkcie poboru";
  const skoroszyt = {
    ...MALY_UKLAD.skoroszyt,
    metadane: { autor, ostatniModyfikowal: autor, firma: "Firma Probna" },
    sciezkaDysku: sciezka,
    arkusze: [{ ...MALY_UKLAD.skoroszyt.arkusze[0], komentarze: [{ adres: "A1", autor, tekst: komentarz }] }],
  };
  const x = await zapiszXlsx(skoroszyt);
  const czesci = czesciZip(x);
  for (const nazwa of ["docProps/core.xml", "docProps/app.xml", "xl/comments1.xml"]) assert.ok(czesci.some((c) => c.nazwa === nazwa), nazwa);
  const { wynik, utworzono } = await zLicznikiem(() => czytajArkusz(x));
  assert.equal(wynik.ok, true);
  assert.deepEqual(wynik.tabela, oczekiwanaTabela(MALY_UKLAD), "ta sama tabela co bez metadanych");
  const zapis = JSON.stringify(wynik);
  for (const wartosc of [autor, sciezka, komentarz, "Firma Probna", "Users", "absPath", "docProps"]) assert.ok(!zapis.includes(wartosc), `w wyniku czytnika nie ma: ${wartosc}`);
  assert.equal(utworzono, 6, "rozpakowane tylko: relacje pakietu, skoroszyt, relacje skoroszytu, style, teksty wspólne, arkusz");
  assert.equal((await zLicznikiem(() => czytajArkusz(MALY))).utworzono, 6, "tyle samo co plik bez metadanych");
  // Części z metadanymi, komentarze, relacje arkusza i motyw mogą być uszkodzone: czytnik ich nie otwiera.
  const uszkodzone = czesci.map((c) => (/^(docProps\/|xl\/comments|xl\/worksheets\/_rels\/)/.test(c.nazwa) ? { ...c, crc: 1, bajty: utf8("<<nie xml>>") } : c));
  const dodatkowe = [{ nazwa: "xl/theme/theme1.xml", bajty: "<<nie xml>>", crc: 1 }, { nazwa: "xl/drawings/drawing1.xml", bajty: "<", flagi: 1 }, { nazwa: "xl/externalLinks/externalLink1.xml", bajty: "x", metoda: 9, spakowane: utf8("x") }];
  const w = await ok(zbudujZip([...uszkodzone, ...dodatkowe]));
  assert.deepEqual(w.tabela, oczekiwanaTabela(MALY_UKLAD));
  // Ścieżka dysku w skoroszycie (rozszerzenie programu) to element, którego czytnik nie interpretuje.
  assert.match(tekstCzesci(czesci, "xl/workbook.xml"), /absPath/);
});

// --- N109 --------------------------------------------------------------------------------------

test("N109 (a): wiersze z pustą ostatnią komórką (godziny bez oddania) należą do tabeli, komórki puste", async () => {
  const x = await zapiszXlsx(tabelaProsta([
    [t("Dzień", 1), t("Pobór", 2), t("Oddanie", 3)],
    [t("g1", 1), n("1", 2), n("2", 3)],
    [t("g2", 1), n("3", 2), { pusty: true, kolumna: 3 }],
    [t("g3", 1), n("4", 2)],
    [t("g4", 1), n("5", 2), n("6", 3)],
    [t("g5", 1), n("7", 2), t("   ", 3)],
  ]));
  const w = await ok(x);
  assert.deepEqual(w.tabela, [
    ["Dzień", "Pobór", "Oddanie"], ["g1", "1", "2"], ["g2", "3", ""], ["g3", "4", ""], ["g4", "5", "6"], ["g5", "7", "   "],
  ]);
  assert.equal(w.arkusz.pominieteKomorki, 0);
});

test("N109 (b): arkusz Enei z 10 wierszami danych i opisem z numerem, który nie pasuje do wzorca: opis jest w tabeli czytnika", async () => {
  const liczba = "X" + "1".repeat(9); // litery i 9 cyfr: nie pasuje do żadnego wzorca numeru
  const uklad = ukladEneaPortal({ ...MALY_OPCJE, ppe: liczba });
  const arkusz = uklad.skoroszyt.arkusze[0];
  const dziesiec = { ...uklad.skoroszyt, arkusze: [{ ...arkusz, wiersze: arkusz.wiersze.filter((w) => w.numer <= 17) }] };
  const w = await ok(await zapiszXlsx(dziesiec));
  assert.equal(w.tabela.length, 1 + 1 + 1 + 10);
  assert.deepEqual(w.tabela[1].slice(1), [uklad.csv[3][1], liczba]);
  assert.deepEqual(w.tabela[2][0], "Dzień");
  assert.equal(w.tabela.at(-1)[0], uklad.dane[9].znacznik);
});

test("N109 (c) i (d): jedna komórka tekstu w kolumnie 70 jest pomijana i policzona, dwie takie komórki to OGOLNY_ZA_DUZY", async () => {
  const wiersze = (dalekie) => [
    [t("a", 1), t("b", 2), t("c", 3)],
    [t("1", 1), t("2", 2), t("3", 3), ...(dalekie.includes(1) ? [t("daleka", 70)] : [])],
    [t("4", 1), t("5", 2), t("6", 3)],
    [t("7", 1), t("8", 2), t("9", 3), ...(dalekie.includes(2) ? [t("druga", 70)] : [])],
    [t("x", 1), t("y", 2), t("z", 3)],
  ];
  const c = await ok(await zapiszXlsx(tabelaProsta(wiersze([1]))));
  assert.deepEqual(c.tabela, [["a", "b", "c"], ["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["x", "y", "z"]]);
  assert.equal(c.arkusz.pominieteKomorki, 1);
  await blad(await zapiszXlsx(tabelaProsta(wiersze([1, 2]))), "OGOLNY_ZA_DUZY");
  // Obie komórki w jednym wierszu: wiersz o szerokości 70 jest jeden, więc tabela zostaje wąska.
  const wJednym = tabelaProsta([[t("a", 1), t("b", 2)], [t("1", 1), t("2", 2), t("x", 70), t("y", 71)], [t("3", 1), t("4", 2)]]);
  const poza = await ok(await zapiszXlsx(wJednym));
  assert.equal(poza.arkusz.pominieteKomorki, 2);
  assert.equal(poza.tabela[0].length, 2);
  // Pominięte są tylko niepuste komórki; komórki z samym odstępem w dalekiej kolumnie się nie liczą.
  const odstep = await ok(await zapiszXlsx(tabelaProsta([[t("a", 1), t("b", 2)], [t("1", 1), t("2", 2), t("  ", 70)], [t("3", 1), t("4", 2)]])));
  assert.equal(odstep.arkusz.pominieteKomorki, 0);
});

test("szerokość tabeli to największa szerokość, którą mają co najmniej dwa wiersze; krótsze wiersze są dopełniane", async () => {
  const x = await zapiszXlsx(tabelaProsta([
    [t("tytuł", 1)],
    [t("a", 1), t("b", 2), t("c", 3), t("d", 4)],
    [t("1", 1), t("2", 2), t("3", 3), t("4", 4)],
    [t("5", 1)],
    [t("6", 1), t("7", 2), t("8", 3), t("9", 4), t("notatka z boku", 8)],
    [],
  ]));
  const w = await ok(x);
  assert.deepEqual(w.tabela, [["tytuł", "", "", ""], ["a", "b", "c", "d"], ["1", "2", "3", "4"], ["5", "", "", ""], ["6", "7", "8", "9"]]);
  assert.equal(w.arkusz.pominieteKomorki, 1);
  // Wiersze bez niepustej komórki (także z samym odstępem) są pomijane.
  const puste = await ok(await zapiszXlsx(tabelaProsta([[t("a", 1), t("b", 2)], [t("  ", 1)], [], [t("1", 1), t("2", 2)]])));
  assert.deepEqual(puste.tabela, [["a", "b"], ["1", "2"]]);
});

test("czytnik nie zmienia przekazanych bajtów i daje ten sam wynik przy ponownym odczycie", async () => {
  const kopia = new Uint8Array(MALY);
  const pierwszy = await czytajArkusz(MALY);
  const drugi = await czytajArkusz(MALY);
  assert.deepEqual(MALY, kopia);
  assert.deepEqual(pierwszy, drugi);
  // Bufor z Node (Buffer) jest przyjmowany tak samo jak Uint8Array.
  assert.deepEqual((await czytajArkusz(Buffer.from(MALY))).tabela, pierwszy.tabela);
});
