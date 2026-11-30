// Testy zapisu arkusza XLSX w generatorze (narzedzia/generator.mjs): układ `enea-portal`
// w postaci próbki (liczby z szumem zapisu zmiennoprzecinkowego), plik źródłowy z wartościami
// dokładnymi w zapisie dwójkowym (wielokrotności 1/8 kWh) oraz warianty zapisu skoroszytu.
// Czytnika XLSX jeszcze nie ma, więc skoroszyt jest rozbierany tu prostymi wyrażeniami
// regularnymi, osobno od kodu generatora, na wariancie podstawowym, który generator pisze
// w stałej postaci. Ciągi 12 i więcej cyfr nie stoją w tym pliku: powstają w czasie działania
// generatora albo są budowane z krótszych części.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  generuj,
  generujElicznikJakoArkusz,
  generujEneaPortal,
  NAGLOWEK_BEZ_NUMEROW,
  NAGLOWEK_SUROWY,
  ukladEneaPortal,
  zapiszXlsx,
  PPE_FIKCYJNE,
  SERIA_ODDANIE,
  SERIA_POBOR,
} from "../narzedzia/generator.mjs";
import { czytajZip } from "./pomoc/czytnik-zip.mjs";

const KORZEN = fileURLToPath(new URL("..", import.meta.url));
const dekoduj = (bajty) => new TextDecoder("utf-8", { fatal: true }).decode(bajty);

// Liczba z szumem zapisu (jak w teście dat): ciąg 12 cyfr po kropce budowany z krótkich części.
const DATA_Z_SZUMEM = ["45931.", "0416", "6666", "6664"].join("");

const SZUM = await generujEneaPortal({});
const OSMINY = await generujEneaPortal({ wartosci: "osminy" });

const CZESCI_PODSTAWOWE = [
  "[Content_Types].xml",
  "_rels/.rels",
  "xl/workbook.xml",
  "xl/_rels/workbook.xml.rels",
  "xl/worksheets/sheet1.xml",
  "xl/sharedStrings.xml",
  "xl/styles.xml",
];

function czesci(xlsx) {
  return new Map(czytajZip(xlsx).map((p) => [p.nazwa, p.bajty]));
}

const tekstCzesci = (xlsx, nazwa) => dekoduj(czesci(xlsx).get(nazwa));

// Dobrze sformowany XML: po usunięciu deklaracji, komentarzy i CDATA tagi się domykają,
// a poza tagami nie ma znaku „<”.
function xmlPoprawny(tekst) {
  if (!tekst.replace(/^\uFEFF/, "").startsWith('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')) return "deklaracja";
  const goly = tekst
    .replace(/^\uFEFF/, "")
    .replace(/<\?[\s\S]*?\?>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "");
  const stos = [];
  const reszta = goly.replace(/<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g, (_, zamyka, nazwa, _atr, samo) => {
    if (samo) return "";
    if (zamyka) {
      if (stos.pop() !== nazwa) stos.push("błąd");
    } else {
      stos.push(nazwa);
    }
    return "";
  });
  if (stos.length) return `niedomknięte: ${stos.join(",")}`;
  if (reszta.includes("<")) return "znak < poza tagiem";
  return null;
}

const odkodujXml = (t) => t.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&amp;", "&");

// Rozbicie arkusza w wariancie podstawowym: numer wiersza -> mapa kolumna -> {typ, wartosc}.
function arkuszProsty(xlsx) {
  const wspolne = [...tekstCzesci(xlsx, "xl/sharedStrings.xml").matchAll(/<si><t(?: [^>]*)?>([^<]*)<\/t><\/si>/g)].map((m) => odkodujXml(m[1]));
  const xml = tekstCzesci(xlsx, "xl/worksheets/sheet1.xml");
  const wiersze = new Map();
  for (const w of xml.matchAll(/<row r="(\d+)"\s*(?:\/>|>(.*?)<\/row>)/gs)) {
    const komorki = new Map();
    for (const c of (w[2] ?? "").matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
      assert.equal(c[2], w[1], "adres komórki zgadza się z numerem wiersza");
      const typ = /t="([^"]+)"/.exec(c[3])?.[1] ?? "n";
      const v = /<v>(.*?)<\/v>/s.exec(c[4] ?? "")?.[1];
      komorki.set(c[1], { typ, wartosc: typ === "s" ? wspolne[+v] : v === undefined ? undefined : odkodujXml(v) });
    }
    wiersze.set(+w[1], komorki);
  }
  const scalenia = [...xml.matchAll(/<mergeCell ref="([^"]+)"\/>/g)].map((m) => m[1]);
  return { wiersze, scalenia, xml };
}

const NAGLOWEK_POBOR = "Energia czynna pobrana (1.8.0) po bilansowaniu";
const NAGLOWEK_ODDANIE = "Energia czynna oddana (2.8.0) po bilansowaniu";

test("enea-portal: skoroszyt składa się z wymaganych części, bez metadanych dokumentu", () => {
  assert.deepEqual(czytajZip(SZUM.xlsx).map((p) => p.nazwa), CZESCI_PODSTAWOWE);
  const c = czesci(SZUM.xlsx);
  for (const nazwa of CZESCI_PODSTAWOWE) assert.equal(xmlPoprawny(dekoduj(c.get(nazwa))), null, nazwa);
  assert.ok(![...c.keys()].some((n) => n.startsWith("docProps")), "bez docProps (autor, ścieżki)");
  // Zapis zwarty: nowa linia tylko po deklaracji XML, nie między wierszami.
  assert.equal(tekstCzesci(SZUM.xlsx, "xl/worksheets/sheet1.xml").split("\n").length, 2);

  const rels = tekstCzesci(SZUM.xlsx, "_rels/.rels");
  assert.match(rels, /Type="http:\/\/schemas\.openxmlformats\.org\/officeDocument\/2006\/relationships\/officeDocument" Target="xl\/workbook\.xml"/);
  const relsSkoroszytu = tekstCzesci(SZUM.xlsx, "xl/_rels/workbook.xml.rels");
  for (const [rodzaj, cel] of [["worksheet", "worksheets/sheet1.xml"], ["sharedStrings", "sharedStrings.xml"], ["styles", "styles.xml"]]) {
    assert.match(relsSkoroszytu, new RegExp(`relationships/${rodzaj}" Target="${cel.replace(".", "\\.")}"`), rodzaj);
  }
  const skoroszyt = tekstCzesci(SZUM.xlsx, "xl/workbook.xml");
  assert.match(skoroszyt, /<sheet name="Dane" sheetId="1" r:id="rId1"\/>/);
  const typy = tekstCzesci(SZUM.xlsx, "[Content_Types].xml");
  for (const czesc of ["/xl/workbook.xml", "/xl/worksheets/sheet1.xml", "/xl/sharedStrings.xml", "/xl/styles.xml"]) {
    assert.ok(typy.includes(`PartName="${czesc}"`), czesc);
  }
});

test("enea-portal: układ próbki, tytuł w A1:E1, wiersze 2 i 3 puste ze scaleniem, brak wierszy 4 i 5", () => {
  const { wiersze, scalenia } = arkuszProsty(SZUM.xlsx);
  const numery = [...wiersze.keys()];
  assert.deepEqual(numery.slice(0, 5), [1, 2, 3, 6, 7]);
  assert.ok(!wiersze.has(4) && !wiersze.has(5));
  assert.deepEqual(numery, [...numery].sort((a, b) => a - b));
  assert.deepEqual(scalenia, ["A1:E1", "A2:E2", "A3:E3"]);

  assert.equal(wiersze.get(1).get("A").typ, "s");
  assert.ok(wiersze.get(1).get("A").wartosc.length > 0, "tytuł");
  for (const n of [2, 3]) {
    assert.deepEqual([...wiersze.get(n).keys()], ["A"]);
    assert.equal(wiersze.get(n).get("A").wartosc, "", `wiersz ${n}: pusty tekst`);
  }

  // Wiersz 6: opis w B i fikcyjny numer PPE w C, pusta A (komórki A w ogóle nie ma).
  const opis = wiersze.get(6);
  assert.deepEqual([...opis.keys()], ["B", "C"]);
  assert.ok(opis.get("B").wartosc.length > 0);
  assert.equal(opis.get("C").wartosc, PPE_FIKCYJNE[0]);
  assert.equal(opis.get("C").typ, "s", "numer jako tekst");

  // Nagłówek w wierszu 7, dosłownie.
  const naglowek = [...wiersze.get(7).entries()].map(([k, v]) => [k, v.wartosc]);
  assert.deepEqual(naglowek, [["A", "Dzień"], ["B", NAGLOWEK_POBOR], ["C", NAGLOWEK_ODDANIE]]);
});

test("enea-portal: X 2026 z dobą 25-godzinną, 745 wierszy danych liczonych kalendarzem generatora eLicznika", () => {
  const { wiersze } = arkuszProsty(SZUM.xlsx);
  // Ta sama liczba godzin co w pliku z eLicznika za ten miesiąc: 31 × 24 + 1 (zmiana czasu 25.10.2026).
  const elicznik = dekoduj(generuj({ od: "2026-10-01", do: "2026-10-31", ziarno: 1 }).bezNumerow).split("\n").slice(1, -1).map((l) => l.split(";"));
  const pobor = elicznik.filter((p) => p[0] === SERIA_POBOR);
  const oddanie = elicznik.filter((p) => p[0] === SERIA_ODDANIE);
  assert.equal(pobor.length, 745);
  assert.equal(SZUM.dane.length, 745);

  const dane = [...wiersze.entries()].filter(([n]) => n >= 8 && n <= 752);
  assert.equal(dane.length, 745, "wiersze 8–752");
  assert.deepEqual(dane.map(([n]) => n), Array.from({ length: 745 }, (_, i) => 8 + i), "kolejne numery");
  assert.equal(dane[0][1].get("A").wartosc, "2026-10-01 01:00:00");
  assert.equal(dane.at(-1)[1].get("A").wartosc, "2026-11-01 00:00:00");

  // Dwie godziny 03:00:00 w dobie 25.10; druga z dopiskiem. Pierwsza jest zwykła.
  const trzecie = dane.map(([, k]) => k.get("A").wartosc).filter((t) => t.startsWith("2026-10-25 03:00:00"));
  assert.deepEqual(trzecie, ["2026-10-25 03:00:00", "2026-10-25 03:00:00 czasu zimowego"]);
  assert.equal(dane.filter(([, k]) => /czasu/.test(k.get("A").wartosc)).length, 1);

  // Znaczniki i wartości zgadzają się z plikiem z eLicznika z tego samego ziarna.
  dane.forEach(([, k], i) => {
    assert.equal(k.get("A").wartosc.replace(" czasu zimowego", ""), `${pobor[i][1]}:00`, `znacznik ${i}`);
    assert.equal(k.get("A").typ, "s", "data tekstem");
    assert.equal(Number(k.get("B").wartosc).toFixed(3).replace(".", ","), pobor[i][3], `pobór ${i}`);
    assert.equal(Number(k.get("C").wartosc).toFixed(3).replace(".", ","), oddanie[i][3], `oddanie ${i}`);
    assert.equal(k.get("B").typ, "n");
  });
});

test("enea-portal: wiersz „Suma” z jedną liczbą, bez wiersza 4 i 5, nic po nim", () => {
  const { wiersze } = arkuszProsty(SZUM.xlsx);
  assert.equal(Math.max(...wiersze.keys()), 753);
  const suma = wiersze.get(753);
  assert.equal(suma.get("A").wartosc, "Suma");
  assert.deepEqual([...suma.keys()], ["A", "B"], "jedna liczba");
  assert.equal(suma.get("B").typ, "n");
  const razem = SZUM.dane.reduce((s, d) => s + d.pobor_wh, 0);
  assert.ok(Math.abs(Number(suma.get("B").wartosc) - razem / 1000) < 1e-9);
});

test("enea-portal: liczby z szumem zapisu zmiennoprzecinkowego (17 cyfr znaczących), cyfry budowane w czasie działania", () => {
  const { wiersze } = arkuszProsty(SZUM.xlsx);
  const liczby = [...wiersze.entries()].filter(([n]) => n >= 8 && n <= 752).flatMap(([, k]) => [k.get("B").wartosc, k.get("C").wartosc]);
  const zSzumem = liczby.filter((v) => /\d{12,}/.test(v));
  assert.ok(zSzumem.length > 100, `liczb z szumem: ${zSzumem.length}`);
  assert.ok(zSzumem.every((v) => /^\d\.\d+$/.test(v)));
  // Szum nie zmienia wartości: do 6 miejsc po przecinku wychodzi liczba z tysięcznych.
  for (const v of zSzumem) assert.ok(Math.abs(Number(v) * 1000 - Math.round(Number(v) * 1000)) < 1e-9, v);
});

test("plik źródłowy do N83: wartości tylko wielokrotności 1/8, bez szumu, daty tekstem, ten sam układ", () => {
  const { wiersze } = arkuszProsty(OSMINY.xlsx);
  const dane = [...wiersze.entries()].filter(([n]) => n >= 8 && n <= 752);
  assert.equal(dane.length, 745);
  const wartosci = [];
  for (const [, k] of dane) {
    assert.equal(k.get("A").typ, "s", "data tekstem");
    wartosci.push(k.get("B").wartosc, k.get("C").wartosc);
  }
  wartosci.push(wiersze.get(753).get("B").wartosc);
  for (const v of wartosci) {
    assert.match(v, /^\d+(?:\.\d{1,3})?$/, v);
    assert.ok(Number.isInteger(Number(v) * 8), `wielokrotność 1/8: ${v}`);
  }
  const ulamkowe = new Set(wartosci.filter((v) => v.includes(".")).map((v) => v.split(".")[1]));
  assert.ok(ulamkowe.has("125") && ulamkowe.has("375") && ulamkowe.has("5"), `ułamki: ${[...ulamkowe]}`);
  // Daty, tytuł, opis i nagłówek jak w wariancie z szumem.
  const a = arkuszProsty(SZUM.xlsx).wiersze;
  for (const n of [1, 2, 3, 6, 7]) assert.deepEqual([...wiersze.get(n)], [...a.get(n)], `wiersz ${n}`);
  dane.forEach(([n, k]) => assert.equal(k.get("A").wartosc, a.get(n).get("A").wartosc));
  const razem = OSMINY.dane.reduce((s, d) => s + d.pobor_osmin, 0);
  assert.equal(Number(wiersze.get(753).get("B").wartosc), razem / 8);
});

test("plik źródłowy do N83: w żadnej części po rozpakowaniu nie ma ciągu 12 i więcej cyfr poza fikcyjnym PPE ani ułamka z więcej niż 3 cyframi", () => {
  const c = czesci(OSMINY.xlsx);
  assert.deepEqual([...c.keys()], CZESCI_PODSTAWOWE);
  let trafionoPpe = 0;
  for (const [nazwa, bajty] of c) {
    const tekst = dekoduj(bajty);
    for (const ciag of tekst.matchAll(/\d{12,}/g)) {
      assert.ok(PPE_FIKCYJNE.includes(ciag[0]), `${nazwa}: ciąg ${ciag[0].length} cyfr`);
      trafionoPpe++;
    }
    assert.doesNotMatch(tekst, /\.\d{4,}/, `${nazwa}: kropka i więcej niż 3 cyfry`);
    assert.doesNotMatch(tekst, /\d[eE][+-]?\d/, `${nazwa}: zapis wykładniczy`);
    assert.doesNotMatch(tekst, /@/, `${nazwa}: adres e-mail`);
  }
  assert.equal(trafionoPpe, 1, "numer PPE tylko w opisie, jeden raz (teksty wspólne)");
  // Bez metadanych: nie ma docProps, a skoroszyt nie ma ścieżki ani autora.
  assert.doesNotMatch(tekstCzesci(OSMINY.xlsx, "xl/workbook.xml"), /absPath|creator|lastModifiedBy|[A-Za-z]:\\|\/Users\//);
});

test("enea-portal: opcje układu (kolumny, opis, suma, nagłówek przed bilansowaniem, inny numer, zakres)", async () => {
  const sam = await generujEneaPortal({ kolumny: ["pobor"], od: "2026-10-24", do: "2026-10-26", ppe: PPE_FIKCYJNE[1], przedBilansowaniem: true });
  const { wiersze } = arkuszProsty(sam.xlsx);
  assert.deepEqual([...wiersze.get(7)].map(([k, v]) => [k, v.wartosc]), [["A", "Dzień"], ["B", "Energia czynna pobrana (1.8.0) przed bilansowaniem"]]);
  assert.equal(wiersze.get(6).get("C").wartosc, PPE_FIKCYJNE[1]);
  assert.equal(sam.dane.length, 24 + 25 + 24);
  assert.ok(![...wiersze.get(8)].some(([k]) => k === "C"), "jedna kolumna wartości");
  const bez = await generujEneaPortal({ opis: false, suma: false, od: "2026-10-01", do: "2026-10-01" });
  const w = arkuszProsty(bez.xlsx).wiersze;
  assert.ok(!w.has(6), "bez wiersza opisu");
  assert.equal(Math.max(...w.keys()), 7 + 24, "bez wiersza Suma");
  assert.throws(() => ukladEneaPortal({ kolumny: [] }), /kolumny/);
  assert.throws(() => ukladEneaPortal({ kolumny: ["pobor", "pobor"] }), /kolumny/);
  assert.throws(() => ukladEneaPortal({ wartosci: "inne" }), /wartosci/);
});

test("enea-portal jako CSV: te same wiersze, średnik, przecinek dziesiętny, bez wierszy 4 i 5", () => {
  const linie = dekoduj(SZUM.csv).split("\n");
  assert.equal(linie.pop(), "", "koniec linii po ostatnim wierszu");
  assert.equal(linie.length, 1 + 2 + 1 + 1 + 745 + 1, "tytuł, dwa puste, opis, nagłówek, dane, suma");
  assert.equal(linie[1], "");
  assert.equal(linie[2], "");
  assert.match(linie[3], new RegExp(`^;[^;]+;${PPE_FIKCYJNE[0]}$`));
  assert.equal(linie[4], `Dzień;${NAGLOWEK_POBOR};${NAGLOWEK_ODDANIE}`);
  assert.match(linie[5], /^2026-10-01 01:00:00;\d+,\d{3};\d+,\d{3}$/);
  assert.match(linie.at(-2), /^2026-11-01 00:00:00;/);
  assert.match(linie.at(-1), /^Suma;\d+,\d{3}$/);
  assert.equal(linie.filter((l) => l.startsWith("2026-10-25 03:00:00")).length, 2);
  // Wartości z arkusza i z CSV są te same (CSV pokazuje zaokrąglenie do tysięcznych).
  const { wiersze } = arkuszProsty(SZUM.xlsx);
  linie.slice(5, 5 + 745).forEach((l, i) => {
    const k = wiersze.get(8 + i);
    assert.equal(l, `${k.get("A").wartosc};${Number(k.get("B").wartosc).toFixed(3).replace(".", ",")};${Number(k.get("C").wartosc).toFixed(3).replace(".", ",")}`);
  });
  assert.ok(!/\d{12,}/.test(dekoduj(SZUM.csv).replace(PPE_FIKCYJNE[0], "")), "w CSV nie ma ciągów 12 cyfr poza PPE");
});

test("CSV enea-portal z wartościami dokładnymi i w UTF-8 z BOM, CRLF", async () => {
  const w = await generujEneaPortal({ wartosci: "osminy", od: "2026-10-01", do: "2026-10-01", kodowanie: "utf-8-bom", koniecLinii: "\r\n" });
  assert.deepEqual([...w.csv.slice(0, 3)], [0xef, 0xbb, 0xbf]);
  const tekst = dekoduj(w.csv.slice(3));
  assert.ok(tekst.includes("\r\n") && !/[^\r]\n/.test(tekst));
  assert.match(tekst, /2026-10-01 01:00:00;\d+(?:,\d{1,3})?;\d+(?:,\d{1,3})?\r\n/);
});

// --- Warianty zapisu skoroszytu (API dla testów czytnika) --------------------------------------

const MALY = {
  arkusze: [
    {
      nazwa: "Dane",
      wiersze: [
        { numer: 1, komorki: [{ kolumna: 1, tekst: "Dzień" }, { kolumna: 3, liczba: "0.5" }] },
        { numer: 3, komorki: [{ kolumna: 2, tekst: "a&b <c>" }, { kolumna: 3, tekst: " z odstępem " }] },
      ],
      scalenia: ["A1:C1"],
    },
  ],
};

const arkusz1 = (xlsx) => tekstCzesci(xlsx, "xl/worksheets/sheet1.xml");

test("wariant: teksty wspólne (domyślnie), z ucieczką znaków i zachowaniem odstępów", async () => {
  const x = await zapiszXlsx(MALY);
  assert.deepEqual([...czesci(x).keys()], CZESCI_PODSTAWOWE);
  const wspolne = tekstCzesci(x, "xl/sharedStrings.xml");
  assert.ok(wspolne.includes("<t>a&amp;b &lt;c&gt;</t>"));
  assert.ok(wspolne.includes('<t xml:space="preserve"> z odstępem </t>'));
  assert.match(wspolne, /count="3" uniqueCount="3"/);
  const s = arkusz1(x);
  assert.ok(s.includes('<c r="A1" t="s"><v>0</v></c>') && s.includes('<c r="C1"><v>0.5</v></c>'));
  assert.ok(s.includes('<mergeCell ref="A1:C1"/>') && s.includes('<mergeCells count="1">'));
  assert.ok(s.includes('<dimension ref="A1:C3"/>'));
});

test("wariant: teksty w komórce (inlineStr) bez tekstów wspólnych", async () => {
  const x = await zapiszXlsx(MALY, { teksty: "inline" });
  assert.deepEqual([...czesci(x).keys()], CZESCI_PODSTAWOWE.filter((n) => n !== "xl/sharedStrings.xml"));
  assert.ok(arkusz1(x).includes('<c r="A1" t="inlineStr"><is><t>Dzień</t></is></c>'));
  assert.ok(!tekstCzesci(x, "[Content_Types].xml").includes("sharedStrings"));
  assert.ok(!tekstCzesci(x, "xl/_rels/workbook.xml.rels").includes("sharedStrings"));
});

test("wariant: tekst jako wynik formuły (t=\"str\") i formuła z zapamiętanym wynikiem", async () => {
  const x = await zapiszXlsx(
    { arkusze: [{ nazwa: "A", wiersze: [{ komorki: [{ kolumna: 1, tekst: "wynik" }, { kolumna: 2, liczba: "3", formula: "1+2" }] }] }] },
    { teksty: "str" },
  );
  const s = arkusz1(x);
  assert.ok(s.includes('<c r="A1" t="str"><v>wynik</v></c>'));
  assert.ok(s.includes('<c r="B1"><f>1+2</f><v>3</v></c>'));
  assert.ok(!czesci(x).has("xl/sharedStrings.xml"));
});

test("wariant: tekst z kilku fragmentów i z zapisem fonetycznym", async () => {
  const opis = { arkusze: [{ nazwa: "A", wiersze: [{ komorki: [{ kolumna: 1, tekst: ["Ene", "a"], fonetyka: "ea" }] }] }] };
  const wspolne = tekstCzesci(await zapiszXlsx(opis), "xl/sharedStrings.xml");
  assert.ok(wspolne.includes('<si><r><t>Ene</t></r><r><t>a</t></r><rPh sb="0" eb="1"><t>ea</t></rPh></si>'));
  const wKomorce = arkusz1(await zapiszXlsx(opis, { teksty: "inline" }));
  assert.ok(wKomorce.includes('<is><r><t>Ene</t></r><r><t>a</t></r><rPh sb="0" eb="1"><t>ea</t></rPh></is>'));
  const jakoStr = arkusz1(await zapiszXlsx(opis, { teksty: "str" }));
  assert.ok(jakoStr.includes('<c r="A1" t="str"><v>Enea</v></c>'), "wynik formuły: złączony tekst");
});

test("wariant: komórki i wiersze bez adresu (luki wypełnione pustymi elementami)", async () => {
  const x = await zapiszXlsx(MALY, { adresy: false });
  const s = arkusz1(x);
  assert.ok(!/<row [^>]*r=/.test(s) && !/<c [^>]*r=/.test(s), "bez atrybutów r");
  assert.equal([...s.matchAll(/<row[ >/]/g)].length, 3, "wiersz 2 jako pusty element");
  assert.ok(s.includes("<row/>"));
  assert.ok(s.includes('<row><c t="s"><v>0</v></c><c/><c><v>0.5</v></c></row>'), "pusta komórka B zastępuje lukę");
  assert.equal(xmlPoprawny(s), null);
});

test("wariant: elementy z przedrostkiem przestrzeni nazw", async () => {
  const x = await zapiszXlsx(MALY, { przedrostek: "x" });
  const s = arkusz1(x);
  assert.ok(s.includes('<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'));
  assert.ok(s.includes('<x:c r="A1" t="s"><x:v>0</x:v></x:c>'));
  assert.doesNotMatch(s, /<(?:c|v|row|worksheet|sheetData)[ >/]/, "żaden element bez przedrostka");
  assert.ok(tekstCzesci(x, "xl/sharedStrings.xml").includes("<x:si><x:t>Dzień</x:t></x:si>"));
  assert.match(tekstCzesci(x, "xl/workbook.xml"), /<x:sheet name="Dane" sheetId="1" r:id="rId1"\/>/);
  assert.match(tekstCzesci(x, "xl/styles.xml"), /^<\?xml[^>]*\?>\n<x:styleSheet/);
  for (const nazwa of CZESCI_PODSTAWOWE) assert.equal(xmlPoprawny(tekstCzesci(x, nazwa)), null, nazwa);
});

test("wariant: skoroszyt bez stylów", async () => {
  const x = await zapiszXlsx(MALY, { bezStylow: true });
  assert.ok(!czesci(x).has("xl/styles.xml"));
  assert.ok(!tekstCzesci(x, "xl/_rels/workbook.xml.rels").includes("styles"));
  assert.ok(!tekstCzesci(x, "[Content_Types].xml").includes("styles"));
  assert.doesNotMatch(arkusz1(x), / s="/);
  await assert.rejects(() => zapiszXlsx({ arkusze: [{ nazwa: "A", wiersze: [{ komorki: [{ kolumna: 1, liczba: "1", styl: 1 }] }] }], style: [{ numFmtId: 14 }] }, { bezStylow: true }), /styl/);
});

test("wariant: XML z BOM, z CRLF, z apostrofami, z CDATA i z komentarzem", async () => {
  const bom = await zapiszXlsx(MALY, { bom: true });
  for (const nazwa of CZESCI_PODSTAWOWE) assert.deepEqual([...czesci(bom).get(nazwa).slice(0, 3)], [0xef, 0xbb, 0xbf], nazwa);
  assert.equal(xmlPoprawny(dekoduj(czesci(bom).get("xl/worksheets/sheet1.xml"))), null);

  const crlf = arkusz1(await zapiszXlsx(MALY, { crlf: true }));
  assert.ok(crlf.includes("?>\r\n<worksheet") && crlf.includes("</row>\r\n<row"));
  assert.ok(!/[^\r]\n/.test(crlf), "same CRLF");

  const apostrofy = await zapiszXlsx(MALY, { apostrofy: true });
  const s = arkusz1(apostrofy);
  assert.ok(s.includes("<c r='A1' t='s'>") && !s.includes('<c r="'));
  assert.ok(s.includes("<mergeCell ref='A1:C1'/>"));
  assert.equal(xmlPoprawny(s), null);

  const cdata = await zapiszXlsx(MALY, { cdata: true });
  assert.ok(tekstCzesci(cdata, "xl/sharedStrings.xml").includes("<t><![CDATA[a&b <c>]]></t>"));
  assert.equal(xmlPoprawny(tekstCzesci(cdata, "xl/sharedStrings.xml")), null);

  const komentarz = await zapiszXlsx(MALY, { komentarz: true });
  assert.ok(arkusz1(komentarz).includes("<!--"));
  for (const nazwa of CZESCI_PODSTAWOWE) assert.equal(xmlPoprawny(tekstCzesci(komentarz, nazwa)), null, nazwa);
});

test("wariant: style liczb, własny format, system 1904, arkusz ukryty i kilka arkuszy", async () => {
  const opis = {
    system1904: true,
    style: [{ numFmtId: 14 }, { numFmtId: 164, kod: "yyyy\\-mm\\-dd\\ hh:mm" }],
    arkusze: [
      { nazwa: "Dane", wiersze: [{ komorki: [{ kolumna: 1, liczba: DATA_Z_SZUMEM, styl: 1 }, { kolumna: 2, liczba: DATA_Z_SZUMEM, styl: 2 }] }] },
      { nazwa: "Ukryty", ukryty: true, wiersze: [] },
    ],
  };
  const x = await zapiszXlsx(opis);
  assert.match(tekstCzesci(x, "xl/workbook.xml"), /<workbookPr date1904="1"\/>/);
  assert.match(tekstCzesci(x, "xl/workbook.xml"), /<sheet name="Ukryty" sheetId="2" state="hidden" r:id="rId2"\/>/);
  const style = tekstCzesci(x, "xl/styles.xml");
  assert.ok(style.includes('<numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd\\ hh:mm"/></numFmts>'));
  assert.match(style, /<cellXfs count="3">/);
  assert.ok(arkusz1(x).includes(`<c r="A1" s="1"><v>${DATA_Z_SZUMEM}</v></c>`));
  assert.ok(arkusz1(x).includes('<c r="B1" s="2">'));
  assert.deepEqual([...czesci(x).keys()].filter((n) => n.includes("sheet")), ["xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]);
  assert.match(tekstCzesci(x, "xl/_rels/workbook.xml.rels"), /Id="rId3"[^>]*sharedStrings/);
  assert.match(tekstCzesci(x, "xl/_rels/workbook.xml.rels"), /Id="rId4"[^>]*styles/);
});

test("zapis arkusza odrzuca złe opisy", async () => {
  const arkusz = (wiersze) => ({ arkusze: [{ nazwa: "A", wiersze }] });
  await assert.rejects(() => zapiszXlsx(arkusz([{ numer: 2, komorki: [] }, { numer: 2, komorki: [] }])), /numer wiersza/);
  await assert.rejects(() => zapiszXlsx(arkusz([{ komorki: [{ kolumna: 2, tekst: "a" }, { kolumna: 1, tekst: "b" }] }])), /kolumn/);
  await assert.rejects(() => zapiszXlsx(arkusz([{ komorki: [{ kolumna: 1 }] }])), /komórk/);
  await assert.rejects(() => zapiszXlsx(arkusz([]), { teksty: "inne" }), /teksty/);
  await assert.rejects(() => zapiszXlsx(arkusz([]), { przedrostek: "x y" }), /przedrostek/);
  await assert.rejects(() => zapiszXlsx({ arkusze: [{ nazwa: "A".repeat(32), wiersze: [] }] }), /nazwa arkusza/);
  await assert.rejects(() => zapiszXlsx({ arkusze: [] }), /arkusz/);
  await assert.rejects(() => zapiszXlsx(arkusz([{ komorki: [{ kolumna: 1, liczba: "1", styl: 5 }] }])), /styl/);
});

// --- Dalsze warianty zapisu: arkusze wykresu i ukryte, ukryte kolumny, cele relacji, metadane ---

const DWA_ARKUSZE = {
  arkusze: [
    { nazwa: "Dane", wiersze: [{ komorki: [{ kolumna: 1, tekst: "a" }, { kolumna: 2, tekst: "b" }] }] },
    { nazwa: "Wykres", wykres: true },
    { nazwa: "Schowany", ukryty: "bardzo", wiersze: [{ komorki: [{ kolumna: 1, tekst: "x" }] }] },
    { nazwa: "Ukryty", ukryty: true, wiersze: [] },
  ],
};

test("wariant: arkusz wykresu (chartsheet) i arkusz bardzo ukryty (veryHidden)", async () => {
  const x = await zapiszXlsx(DWA_ARKUSZE);
  const nazwy = [...czesci(x).keys()];
  assert.ok(nazwy.includes("xl/chartsheets/sheet2.xml"), "część arkusza wykresu");
  assert.ok(nazwy.includes("xl/worksheets/sheet1.xml") && nazwy.includes("xl/worksheets/sheet3.xml") && nazwy.includes("xl/worksheets/sheet4.xml"));
  assert.ok(!nazwy.includes("xl/worksheets/sheet2.xml"), "wykres nie jest arkuszem z danymi");
  assert.match(tekstCzesci(x, "xl/chartsheets/sheet2.xml"), /<chartsheet [^>]*xmlns="http:\/\/schemas\.openxmlformats\.org\/spreadsheetml\/2006\/main"/);
  const rels = tekstCzesci(x, "xl/_rels/workbook.xml.rels");
  assert.match(rels, /Id="rId2" Type="[^"]*\/relationships\/chartsheet" Target="chartsheets\/sheet2\.xml"/);
  assert.match(rels, /Id="rId1" Type="[^"]*\/relationships\/worksheet" Target="worksheets\/sheet1\.xml"/);
  const skoroszyt = tekstCzesci(x, "xl/workbook.xml");
  assert.match(skoroszyt, /<sheet name="Wykres" sheetId="2" r:id="rId2"\/>/);
  assert.match(skoroszyt, /<sheet name="Schowany" sheetId="3" state="veryHidden" r:id="rId3"\/>/);
  assert.match(skoroszyt, /<sheet name="Ukryty" sheetId="4" state="hidden" r:id="rId4"\/>/);
  const typy = tekstCzesci(x, "[Content_Types].xml");
  assert.match(typy, /PartName="\/xl\/chartsheets\/sheet2\.xml" ContentType="[^"]*chartsheet\+xml"/);
  for (const nazwa of nazwy.filter((n) => n.endsWith(".xml") || n.endsWith(".rels"))) assert.equal(xmlPoprawny(tekstCzesci(x, nazwa)), null, nazwa);
  await assert.rejects(() => zapiszXlsx({ arkusze: [{ nazwa: "A", wykres: true, wiersze: [{ komorki: [{ kolumna: 1, tekst: "a" }] }] }] }), /wykres/);
});

test("wariant: ukryte kolumny (<cols> przed danymi, atrybut hidden)", async () => {
  const x = await zapiszXlsx({ arkusze: [{ nazwa: "A", ukryteKolumny: [4, 2], wiersze: [{ komorki: [{ kolumna: 1, tekst: "a" }, { kolumna: 4, tekst: "d" }] }] }] });
  const s = arkusz1(x);
  assert.ok(s.includes('<cols><col min="2" max="2" width="9" customWidth="1" hidden="1"/><col min="4" max="4" width="9" customWidth="1" hidden="1"/></cols>'), "kolumny posortowane");
  assert.ok(s.indexOf("<cols>") < s.indexOf("<sheetData>"), "cols stoi przed sheetData");
  assert.equal(xmlPoprawny(s), null);
  assert.ok(!arkusz1(await zapiszXlsx(MALY)).includes("<cols>"), "bez ukrytych kolumn nie ma <cols>");
});

test("wariant: cele relacji bezwzględne i z „..”, typy relacji w wariancie Strict, nazwy części innej wielkości liter", async () => {
  const bez = await zapiszXlsx(MALY, { relacje: "bezwzgledne" });
  assert.match(tekstCzesci(bez, "_rels/.rels"), /Target="\/xl\/workbook\.xml"/);
  const relsBez = tekstCzesci(bez, "xl/_rels/workbook.xml.rels");
  for (const cel of ["/xl/worksheets/sheet1.xml", "/xl/sharedStrings.xml", "/xl/styles.xml"]) assert.ok(relsBez.includes(`Target="${cel}"`), cel);

  const kropki = await zapiszXlsx(MALY, { relacje: "z-kropkami" });
  assert.match(tekstCzesci(kropki, "_rels/.rels"), /Target="xl\/\.\.\/xl\/workbook\.xml"/);
  const relsKropki = tekstCzesci(kropki, "xl/_rels/workbook.xml.rels");
  for (const cel of ["../xl/worksheets/sheet1.xml", "../xl/sharedStrings.xml", "../xl/styles.xml"]) assert.ok(relsKropki.includes(`Target="${cel}"`), cel);
  assert.deepEqual([...czesci(kropki).keys()], CZESCI_PODSTAWOWE, "te same części, tylko inne cele");

  const strict = await zapiszXlsx(MALY, { strict: true });
  const relsStrict = tekstCzesci(strict, "xl/_rels/workbook.xml.rels") + tekstCzesci(strict, "_rels/.rels");
  assert.ok(!relsStrict.includes("schemas.openxmlformats.org/officeDocument"), "żaden typ ze zwykłym początkiem adresu");
  assert.match(relsStrict, /Type="http:\/\/purl\.oclc\.org\/ooxml\/officeDocument\/relationships\/officeDocument"/);
  for (const rodzaj of ["worksheet", "sharedStrings", "styles"]) assert.match(relsStrict, new RegExp(`Type="http://purl\\.oclc\\.org/ooxml/officeDocument/relationships/${rodzaj}"`), rodzaj);
  assert.match(arkusz1(strict), /xmlns="http:\/\/purl\.oclc\.org\/ooxml\/spreadsheetml\/main"/);
  assert.match(tekstCzesci(strict, "xl/workbook.xml"), /xmlns:r="http:\/\/purl\.oclc\.org\/ooxml\/officeDocument\/relationships"/);

  const duze = await zapiszXlsx(MALY, { nazwyCzesci: "wielkie" });
  assert.deepEqual([...czesci(duze).keys()], CZESCI_PODSTAWOWE.map((n) => n.toUpperCase()));
  assert.match(tekstCzesci(duze, "_RELS/.RELS"), /Target="xl\/workbook\.xml"/, "cele relacji bez zmian, nazwy w ZIP-ie inne");
  await assert.rejects(() => zapiszXlsx(MALY, { relacje: "inne" }), /relacje/);
  await assert.rejects(() => zapiszXlsx(MALY, { nazwyCzesci: "inne" }), /nazwyCzesci/);
});

const AUTOR = "Jan Probny";
const SCIEZKA = "/Users/probny/Dokumenty/zestawienie.xlsx";
const KOMENTARZ = "uwaga do komórki";

test("wariant: autor w docProps/core.xml, ścieżka dysku w skoroszycie i komentarz do komórki (N94)", async () => {
  const x = await zapiszXlsx({
    metadane: { autor: AUTOR, ostatniModyfikowal: AUTOR, firma: "Firma Probna" },
    sciezkaDysku: SCIEZKA,
    arkusze: [{ nazwa: "Dane", komentarze: [{ adres: "A1", autor: AUTOR, tekst: KOMENTARZ }], wiersze: [{ komorki: [{ kolumna: 1, tekst: "a" }, { kolumna: 2, tekst: "b" }] }] }],
  });
  const c = czesci(x);
  for (const nazwa of ["docProps/core.xml", "docProps/app.xml", "xl/comments1.xml", "xl/worksheets/_rels/sheet1.xml.rels"]) assert.ok(c.has(nazwa), nazwa);
  const core = tekstCzesci(x, "docProps/core.xml");
  assert.match(core, new RegExp(`<dc:creator>${AUTOR}</dc:creator>`));
  assert.match(core, new RegExp(`<cp:lastModifiedBy>${AUTOR}</cp:lastModifiedBy>`));
  assert.match(tekstCzesci(x, "docProps/app.xml"), /<Company>Firma Probna<\/Company>/);
  assert.match(tekstCzesci(x, "xl/workbook.xml"), new RegExp(`<x15ac:absPath [^>]*url="${SCIEZKA.replaceAll(".", "\\.")}"`));
  const komentarze = tekstCzesci(x, "xl/comments1.xml");
  assert.ok(komentarze.includes(KOMENTARZ) && komentarze.includes(`<author>${AUTOR}</author>`) && komentarze.includes('ref="A1"'));
  assert.match(tekstCzesci(x, "xl/worksheets/_rels/sheet1.xml.rels"), /Type="[^"]*\/relationships\/comments" Target="\.\.\/comments1\.xml"/);
  const korzen = tekstCzesci(x, "_rels/.rels");
  assert.match(korzen, /Target="docProps\/core\.xml"/);
  assert.match(korzen, /Target="docProps\/app\.xml"/);
  assert.match(korzen, /Target="xl\/workbook\.xml"/);
  const typy = tekstCzesci(x, "[Content_Types].xml");
  for (const czesc of ["/docProps/core.xml", "/docProps/app.xml", "/xl/comments1.xml"]) assert.ok(typy.includes(`PartName="${czesc}"`), czesc);
  for (const nazwa of c.keys()) if (/\.(xml|rels)$/.test(nazwa)) assert.equal(xmlPoprawny(tekstCzesci(x, nazwa)), null, nazwa);
  // Bez opcji metadanych skoroszyt zostaje czysty (jak plik źródłowy do N83).
  assert.ok(![...czesci(await zapiszXlsx(MALY)).keys()].some((n) => /docProps|comments/.test(n)));
});

test("N93: raport godzinowy z eLicznika zapisany jako arkusz (nagłówek w pierwszym wierszu, komórki jako tekst)", async () => {
  const surowy = await generujElicznikJakoArkusz({ od: "2026-10-01", do: "2026-10-01", ziarno: 1 });
  const { wiersze } = arkuszProsty(surowy);
  assert.deepEqual([...wiersze.get(1)].map(([k, v]) => v.wartosc), NAGLOWEK_SUROWY.split(";"));
  assert.equal(wiersze.size, 1 + 24 * 2, "nagłówek i dwie serie po 24 godziny");
  assert.ok([...wiersze.get(2)].every(([, v]) => v.typ === "s"), "wszystko tekstem");
  assert.match(wiersze.get(2).get("B").wartosc, /^PPE:\d{18}$/);
  const bez = await generujElicznikJakoArkusz({ od: "2026-10-01", do: "2026-10-01" }, { wariant: "bez_numerow" });
  assert.deepEqual([...arkuszProsty(bez).wiersze.get(1)].map(([, v]) => v.wartosc), NAGLOWEK_BEZ_NUMEROW.split(";"));
  await assert.rejects(() => generujElicznikJakoArkusz({ od: "2026-10-01", do: "2026-10-01" }, { wariant: "inny" }), /wariant/);
});

// --- Wiersz poleceń ---------------------------------------------------------------------------

test("wiersz poleceń: --uklad enea-portal zapisuje plik źródłowy do N83 i ten sam układ jako CSV", () => {
  const katalog = mkdtempSync(join(tmpdir(), "generator-"));
  try {
    const plik = join(katalog, "zrodlo.xlsx");
    const wyjscie = execFileSync(process.execPath, [
      join(KORZEN, "narzedzia", "generator.mjs"), "--uklad", "enea-portal", "--wartosci", "osminy", "--wyjscie", plik,
    ], { encoding: "utf8" });
    assert.equal(wyjscie, "");
    const zapisany = czytajZip(new Uint8Array(readFileSync(plik)));
    assert.deepEqual(zapisany.map((p) => p.nazwa), CZESCI_PODSTAWOWE);
    const wzorzec = czytajZip(OSMINY.xlsx);
    zapisany.forEach((p, i) => assert.deepEqual(p.bajty, wzorzec[i].bajty, p.nazwa));

    const csv = join(katalog, "enea.csv");
    execFileSync(process.execPath, [
      join(KORZEN, "narzedzia", "generator.mjs"), "--uklad", "enea-portal", "--format", "csv", "--od", "2026-10-01", "--do", "2026-10-31", "--wyjscie", csv,
    ]);
    assert.deepEqual(new Uint8Array(readFileSync(csv)), SZUM.csv);

    const pomoc = execFileSync(process.execPath, [join(KORZEN, "narzedzia", "generator.mjs"), "--help"], { encoding: "utf8" });
    assert.match(pomoc, /--uklad/);
    assert.match(pomoc, /--wartosci/);
    assert.throws(() => execFileSync(process.execPath, [join(KORZEN, "narzedzia", "generator.mjs"), "--uklad", "inny"], { stdio: "pipe" }), /status 2|Command failed/);
  } finally {
    rmSync(katalog, { recursive: true, force: true });
  }
});
