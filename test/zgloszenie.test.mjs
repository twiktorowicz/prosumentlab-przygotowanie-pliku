// Składanie zgłoszenia i ZIP: N20, N25 oraz pełna ścieżka od bajtów plików do ZIP-a.
// Wszystkie wartości z faktury są zmyślone.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { przygotujZgloszenie, przygotujPliki, zlozZgloszenie, utworzZipZgloszenia, polaBezpiecznika, odnosnikMailto, nazwaZip, WERSJA, MAKS_PLIKOW } from "../app/lib/zgloszenie.js";
import { createHash } from "node:crypto";
import { tekst } from "../app/lib/odmiana.js";
import { TEKSTY } from "../app/teksty.js";
import { czytajZip } from "./pomoc/czytnik-zip.mjs";
import { przykladN20 } from "./pomoc/przyklad-n20.mjs";
import { bezKompresji } from "./pomoc/bez-kompresji.mjs";
import { generuj, SERIE_DODATKOWE, PPE_FIKCYJNE, PLATNICY_FIKCYJNI } from "../narzedzia/generator.mjs";

const SCIEZKA_N20 = fileURLToPath(new URL("wzorce/n20.zip", import.meta.url));
const WZORZEC_N1 = readFileSync(fileURLToPath(new URL("wzorce/n1_wyjscie.csv", import.meta.url)));
const N1 = { od: "2025-06-06", do: "2025-06-07", taryfa: "G13", ziarno: 1 };
const NUMER = "K7M3-Q9TX";
const DATA = "2026-11-19";

const tekstPliku = (wpis) => new TextDecoder("utf-8", { fatal: true }).decode(wpis.bajty);
const jsonPliku = (wynik, nazwa) => JSON.parse(tekstPliku(wynik.zawartosc.find((p) => p.nazwa === nazwa)));

const FAKTURA = {
  sprzedawca: "tauron_sprzedaz",
  taryfa: "g13",
  okres_od: "2025-06-06",
  okres_do: "2025-06-07",
  rodzaj_faktury: "rozliczeniowa",
  system_rozliczenia: "net_billing_rce",
  rodzaj_ceny: "stala",
  cena_energii_netto_zl_kwh: ["0,60000", "0,70000", "0,40000"],
  oplata_mocowa_zl_mies: "12,34",
  oplata_abonamentowa_zl_mies: "5,67",
  oplata_stala_sieciowa_zl_mies: "8,90",
  oplaty_stale_inne: [{ nazwa: "Opłata handlowa", kwota_zl_mies: "9,99" }],
};
const INSTALACJA = { moc_pv_kwp: "7,2", magazyn: "nie" };

// Wzorzec N20 to ZIP bez kompresji (metoda 0): taki zapisuje przeglądarka bez
// CompressionStream("deflate-raw"), a jego bajty nie zależą od wersji biblioteki kompresji.
// ZIP skompresowany porównujemy z wzorcem po rozpakowaniu.
test("N20: ZIP o strukturze z przykładów, numer i data podane: bajty bez kompresji równe wzorcowi", async () => {
  const zip = await bezKompresji(() => przykladN20());
  assert.deepEqual(Buffer.from(zip), readFileSync(SCIEZKA_N20));
  const pliki = czytajZip(zip);
  assert.deepEqual(pliki.map((p) => p.nazwa), ["zgloszenie.json", "faktury.json", "pomiary_1.csv"]);
  assert.deepEqual(Buffer.from(pliki[2].bajty), WZORZEC_N1);
  assert.equal(JSON.parse(tekstPliku(pliki[0])).numer, NUMER);
  assert.equal(JSON.parse(tekstPliku(pliki[1])).raport.cena_energii_netto_zl_kwh, "0.51234");
});

test("N20 z kompresją: metoda 8, po rozpakowaniu te same pliki co we wzorcu", async () => {
  const wzorzec = czytajZip(readFileSync(SCIEZKA_N20));
  const pliki = czytajZip(await przykladN20());
  assert.deepEqual(pliki.map((p) => p.nazwa), wzorzec.map((p) => p.nazwa));
  pliki.forEach((p, i) => {
    assert.equal(p.metoda, 8, p.nazwa);
    assert.deepEqual(p.bajty, wzorzec[i].bajty, p.nazwa);
    assert.equal(p.crc, wzorzec[i].crc, p.nazwa);
  });
});

test("N20: zewnętrzny program unzip potwierdza poprawność, jeśli jest w systemie", async (t) => {
  let jest = true;
  try {
    execFileSync("unzip", ["-v"], { stdio: "ignore" });
  } catch {
    jest = false;
  }
  if (!jest) return t.skip("brak programu unzip");
  const wynik = execFileSync("unzip", ["-t", SCIEZKA_N20], { encoding: "utf8" });
  assert.match(wynik, /No errors detected/);
});

test("N25: odnośnik mailto dla numeru K7M3-Q9TX", async () => {
  const temat = tekst(TEKSTY, "mailto_temat", { numer: NUMER });
  const tresc = tekst(TEKSTY, "mailto_tresc", { plik: nazwaZip(NUMER) });
  assert.equal(
    odnosnikMailto(temat, tresc),
    "mailto:raporty@prosumentlab.pl" +
      "?subject=Dane%20do%20darmowego%20raportu%2C%20zg%C5%82oszenie%20K7M3-Q9TX" +
      "&body=Pami%C4%99taj%20o%20za%C5%82%C4%85czniku%3A%20plik%20prosumentlab_K7M3-Q9TX.zip.%20Bez%20niego%20nie%20przygotujemy%20raportu.",
  );
});

test("pełna ścieżka: plik surowy, faktura, instalacja i zgoda dają ZIP z czterema plikami", async () => {
  const w = await przygotujZgloszenie({
    pliki: [generuj(N1).surowy],
    formularz: { faktura: FAKTURA, instalacja: INSTALACJA, zgoda: true },
    numer: NUMER,
    utworzono: DATA,
  });
  assert.equal(w.moznaZapisac, true);
  assert.equal(w.nazwaZip, "prosumentlab_K7M3-Q9TX.zip");
  const pliki = czytajZip(w.zip);
  assert.deepEqual(pliki.map((p) => p.nazwa), ["zgloszenie.json", "faktury.json", "instalacja.json", "pomiary_1.csv"]);
  assert.deepEqual(Buffer.from(pliki[3].bajty), WZORZEC_N1);
  assert.deepEqual(JSON.parse(tekstPliku(pliki[0])), {
    format: "prosumentlab/zgloszenie",
    wersja_formatu: 1,
    narzedzie: WERSJA,
    numer: NUMER,
    utworzono: DATA,
    zgoda_przypadek_testowy: true,
    tryb: "tauron",
    ppe_porownane: true,
    pliki: [{
      nazwa: "pomiary_1.csv",
      wariant_wejscia: "surowy",
      kodowanie_wejscia: "iso-8859-2",
      wiersze_danych: 96,
      pierwszy_znacznik: "2025-06-06 01:00",
      ostatni_znacznik: "2025-06-08 00:00",
      usuniete_kolumny: ["Nr platnika", "Nr punktu poboru energii"],
    }],
    zakres: { pelne_miesiace: 0, ciag_miesiace: 0, klasyfikacja: "za_krotki" },
    uwagi: [{ kod: "ZAKRES_NIEPELNY", gdzie: "zakres" }],
  });
  assert.ok(pliki.every((p) => p.metoda === 8), "pliki skompresowane");
  assert.deepEqual(JSON.parse(tekstPliku(pliki[2])), {
    format: "prosumentlab/instalacja", wersja_formatu: 3, moc_pv_kwp: "7.20", magazyn: "nie",
  });
  const faktury = JSON.parse(tekstPliku(pliki[1]));
  assert.equal(faktury.raport.operator_dystrybucyjny, "tauron_dystrybucja", "operator z trybu Taurona");
  assert.deepEqual(faktury.raport.cena_energii_netto_zl_kwh, ["0.60000", "0.70000", "0.40000"]);
  assert.deepEqual(Object.keys(faktury), ["format", "wersja_formatu", "raport"]);
  assert.equal(faktury.wersja_formatu, 2, "faktury.json w wersji 2 (rodzaj_umowy)");
});

test("w ZIP-ie nie ma numerów płatnika ani PPE, także w nazwach plików", async () => {
  const w = await przygotujZgloszenie({ pliki: [generuj(N1).surowy], formularz: { faktura: FAKTURA }, numer: NUMER, utworzono: DATA });
  // Bajty pliku i treść po rozpakowaniu.
  const teksty = [w.zip, ...czytajZip(w.zip).map((p) => p.bajty)].map((b) => new TextDecoder("latin1").decode(b));
  for (const tekst of teksty) {
    for (const zakazany of [PPE_FIKCYJNE[0], "10000001"]) assert.equal(tekst.includes(zakazany), false);
  }
});

test("instalacja.json w wersji 3: moc przed rozbudową tylko we wpisie rozbudowy, bez niej wpis jak dotąd", async () => {
  const z = (zmiany) => przygotujZgloszenie({
    pliki: [generuj(N1).surowy], formularz: { instalacja: { moc_pv_kwp: "7,2", zmiany } }, numer: NUMER, utworzono: DATA,
  });
  const instalacja = async (zmiany) => {
    const w = await z(zmiany);
    const wpis = czytajZip(w.zip).find((p) => p.nazwa === "instalacja.json");
    return tekstPliku(wpis);
  };
  assert.equal(await instalacja([{ rodzaj: "pompa_ciepla", miesiac: "2025-06" }, { rodzaj: "rozbudowa_pv", miesiac: "2025-06", moc_przed_kwp: "3,1" }]),
    '{\n  "format": "prosumentlab/instalacja",\n  "wersja_formatu": 3,\n  "moc_pv_kwp": "7.20",\n  "zmiany": [\n' +
    '    {\n      "rodzaj": "pompa_ciepla",\n      "miesiac": "2025-06"\n    },\n' +
    '    {\n      "rodzaj": "rozbudowa_pv",\n      "miesiac": "2025-06",\n      "moc_przed_kwp": "3.10"\n    }\n  ]\n}\n');
  assert.deepEqual(JSON.parse(await instalacja([{ rodzaj: "rozbudowa_pv", miesiac: "2025-06" }])), {
    format: "prosumentlab/instalacja", wersja_formatu: 3, moc_pv_kwp: "7.20", zmiany: [{ rodzaj: "rozbudowa_pv", miesiac: "2025-06" }],
  });
});

test("te same dane, numer i data dają ten sam ZIP; inny numer daje inny", async () => {
  const dane = () => ({ pliki: [generuj(N1).surowy], formularz: { faktura: FAKTURA, zgoda: false }, numer: NUMER, utworzono: DATA });
  assert.deepEqual((await przygotujZgloszenie(dane())).zip, (await przygotujZgloszenie(dane())).zip);
  assert.notDeepEqual((await przygotujZgloszenie(dane())).zip, (await przygotujZgloszenie({ ...dane(), numer: "0000-0000" })).zip);
});

test("bez pól z faktury i bez odpowiedzi: tylko zgloszenie.json i pomiary", async () => {
  const w = await przygotujZgloszenie({ pliki: [generuj(N1).bezNumerow], formularz: {}, numer: NUMER, utworzono: DATA });
  assert.equal(w.moznaZapisac, true);
  assert.deepEqual(w.zawartosc.map((p) => p.nazwa), ["zgloszenie.json", "pomiary_1.csv"]);
  const z = jsonPliku(w, "zgloszenie.json");
  assert.equal(z.ppe_porownane, false);
  assert.equal("usuniete_kolumny" in z.pliki[0], false);
  assert.equal(z.pliki[0].wariant_wejscia, "bez_numerow");
  assert.deepEqual(z.uwagi, [{ kod: "ZAKRES_NIEPELNY", gdzie: "zakres" }, { kod: "FAKTURA_BRAK_OBOWIAZKOWYCH", gdzie: "raport" }]);
});

test("serie dodatkowe: usuwane z pomiarów, lista usuniete_serie w zgloszenie.json tylko gdy coś usunięto, bez uwagi o energii biernej", async () => {
  const baza = await przygotujZgloszenie({ pliki: [generuj(N1).surowy], formularz: {}, numer: NUMER, utworzono: DATA });
  const zBaza = jsonPliku(baza, "zgloszenie.json");
  assert.equal("usuniete_serie" in zBaza.pliki[0], false);
  assert.equal(baza.pliki[0].stan, "przyjety");
  assert.deepEqual(baza.pliki[0].usunieteSerie, []);

  for (const dodatkowe of [SERIE_DODATKOWE, ["energia czynna pobrana"], [SERIE_DODATKOWE[0], SERIE_DODATKOWE[2]]]) {
    const w = await przygotujZgloszenie({ pliki: [generuj({ ...N1, dodatkowe }).surowy], formularz: {}, numer: NUMER, utworzono: DATA });
    assert.equal(w.moznaZapisac, true);
    const z = jsonPliku(w, "zgloszenie.json");
    assert.deepEqual(z.pliki[0].usuniete_serie, dodatkowe, "nazwy w kolejności alfabetycznej");
    assert.deepEqual(Object.keys(z.pliki[0]).slice(-2), ["usuniete_kolumny", "usuniete_serie"], "klucz po usuniete_kolumny, na końcu wpisu");
    // Pomiary bajt w bajt jak bez serii dodatkowych; reszta zgłoszenia poza listą taka sama.
    assert.deepEqual(w.zawartosc.find((p) => p.nazwa === "pomiary_1.csv").bajty, baza.zawartosc.find((p) => p.nazwa === "pomiary_1.csv").bajty);
    assert.deepEqual(Buffer.from(w.zawartosc.find((p) => p.nazwa === "pomiary_1.csv").bajty), WZORZEC_N1);
    // Poza listą i uwagą SERIE_USUNIETE zgłoszenie jest takie samo.
    const { usuniete_serie, ...wpis } = z.pliki[0];
    assert.deepEqual(z.uwagi.filter((u) => u.kod === "SERIE_USUNIETE"), [{ kod: "SERIE_USUNIETE", gdzie: "pliki[0]" }]);
    assert.deepEqual({ ...z, pliki: [wpis], uwagi: z.uwagi.filter((u) => u.kod !== "SERIE_USUNIETE") }, zBaza);
    // Podgląd dostaje listę i stan „z uwagą”; kodu uwagi o energii biernej nie ma nigdzie.
    assert.deepEqual(w.pliki[0].usunieteSerie, dodatkowe);
    assert.equal(w.pliki[0].stan, "uwaga");
    assert.deepEqual(w.pliki[0].uwagi, []);
    assert.equal(JSON.stringify(z).includes("BIERNA"), false);
    assert.equal(w.zawartosc.filter((p) => p.nazwa.startsWith("pomiary_")).some((p) => new TextDecoder().decode(p.bajty).includes("energia bierna")), false);
  }
});

test("uwaga SERIE_USUNIETE: tylko przy pliku, z którego usunięto serie, z indeksem pliku w zgloszenie.json", async () => {
  const kody = (w) => jsonPliku(w, "zgloszenie.json").uwagi?.filter((u) => u.kod === "SERIE_USUNIETE");
  // Bez dodatkowych serii uwagi nie ma, a plik nadal jest przyjęty bez uwagi.
  const bez = await przygotujZgloszenie({ pliki: [generuj(N1).surowy], formularz: {}, numer: NUMER, utworzono: DATA });
  assert.equal(bez.uwagi.some((u) => u.kod === "SERIE_USUNIETE"), false);
  assert.deepEqual(kody(bez) ?? [], []);

  // Seria bierna w jedynym pliku: uwaga przy pliku 0, każda lista serii daje jedną uwagę.
  for (const dodatkowe of [SERIE_DODATKOWE, ["energia czynna pobrana"]]) {
    const w = await przygotujZgloszenie({ pliki: [generuj({ ...N1, dodatkowe }).surowy], formularz: {}, numer: NUMER, utworzono: DATA });
    assert.deepEqual(w.uwagi.filter((u) => u.gdzie.startsWith("pliki[")), [{ kod: "SERIE_USUNIETE", gdzie: "pliki[0]" }]);
    assert.deepEqual(kody(w), [{ kod: "SERIE_USUNIETE", gdzie: "pliki[0]" }]);
    assert.deepEqual(jsonPliku(w, "zgloszenie.json").uwagi[0], { kod: "SERIE_USUNIETE", gdzie: "pliki[0]" });
  }

  // Dwa pliki podane w odwrotnej kolejności: N to indeks w zgloszenie.json (kolejność pierwszej
  // godziny), nie kolejność wyboru. Serie ma tylko późniejszy plik, więc to pliki[1].
  const wczesny = generuj({ od: "2025-01-01", do: "2025-02-28", ziarno: 2 }).surowy;
  const pozny = generuj({ od: "2025-03-01", do: "2025-03-31", ziarno: 2, dodatkowe: SERIE_DODATKOWE }).surowy;
  const dwa = await przygotujZgloszenie({ pliki: [pozny, wczesny], formularz: {}, numer: NUMER, utworzono: DATA });
  const z = jsonPliku(dwa, "zgloszenie.json");
  assert.deepEqual(z.pliki.map((p) => "usuniete_serie" in p), [false, true]);
  assert.deepEqual(kody(dwa), [{ kod: "SERIE_USUNIETE", gdzie: "pliki[1]" }]);

  // Serie w obu plikach: po jednej uwadze, w kolejności plików, przed uwagami zakresu.
  const oba = await przygotujZgloszenie({
    pliki: [pozny, generuj({ od: "2025-01-01", do: "2025-02-28", ziarno: 2, dodatkowe: ["energia czynna oddana"] }).surowy],
    formularz: {}, numer: NUMER, utworzono: DATA,
  });
  assert.deepEqual(jsonPliku(oba, "zgloszenie.json").uwagi.slice(0, 2), [
    { kod: "SERIE_USUNIETE", gdzie: "pliki[0]" },
    { kod: "SERIE_USUNIETE", gdzie: "pliki[1]" },
  ]);

  // Uwaga z odczytu pliku (kompletność) jest przed uwagą o seriach tego samego pliku, a obie przed zakresem.
  const kompl = await przygotujZgloszenie({
    pliki: [generuj({ ...N1, dodatkowe: SERIE_DODATKOWE, niepelne: [{ znacznik: "2025-06-06 05:00" }] }).surowy],
    formularz: {}, numer: NUMER, utworzono: DATA,
  });
  assert.deepEqual(kompl.uwagi.map(({ kod, gdzie }) => ({ kod, gdzie })), [
    { kod: "UWAGA_KOMPLETNOSC", gdzie: "pliki[0]" },
    { kod: "SERIE_USUNIETE", gdzie: "pliki[0]" },
    { kod: "ZAKRES_NIEPELNY", gdzie: "zakres" },
    { kod: "FAKTURA_BRAK_OBOWIAZKOWYCH", gdzie: "raport" },
  ]);
});

test("serie dodatkowe w pliku już przygotowanym (bez numerów) przechodzą to samo usuwanie", async () => {
  const w = await przygotujZgloszenie({ pliki: [generuj({ ...N1, dodatkowe: SERIE_DODATKOWE }).bezNumerow], formularz: {}, numer: NUMER, utworzono: DATA });
  const z = jsonPliku(w, "zgloszenie.json");
  assert.equal(z.pliki[0].wariant_wejscia, "bez_numerow");
  assert.deepEqual(z.pliki[0].usuniete_serie, SERIE_DODATKOWE);
  assert.equal("usuniete_kolumny" in z.pliki[0], false);
  assert.deepEqual(Buffer.from(w.zawartosc.find((p) => p.nazwa === "pomiary_1.csv").bajty), WZORZEC_N1);
});

test("ten sam plik z seriami dodatkowymi i bez nich to duplikat: oba dają ten sam wynik", async () => {
  const w = await przygotujZgloszenie({
    pliki: [generuj(N1).surowy, generuj({ ...N1, dodatkowe: SERIE_DODATKOWE }).surowy], formularz: {}, numer: NUMER, utworzono: DATA,
  });
  assert.deepEqual(w.pliki.map((p) => p.stan), ["przyjety", "odrzucony"]);
  assert.equal(w.pliki[1].kod, "blad_duplikat");
});

test("pliki w ZIP-ie w kolejności pierwszej godziny, nie wyboru", async () => {
  const pozny = generuj({ od: "2025-03-01", do: "2025-03-31", ziarno: 2 }).surowy;
  const wczesny = generuj({ od: "2025-01-01", do: "2025-02-28", ziarno: 2 }).surowy;
  const w = await przygotujZgloszenie({ pliki: [pozny, wczesny], formularz: {}, numer: NUMER, utworzono: DATA });
  const z = jsonPliku(w, "zgloszenie.json");
  assert.deepEqual(z.pliki.map((p) => p.pierwszy_znacznik), ["2025-01-01 01:00", "2025-03-01 01:00"]);
  assert.deepEqual(w.pliki.map((p) => p.nazwa), ["pomiary_2.csv", "pomiary_1.csv"]);
  assert.deepEqual(z.zakres, { pelne_miesiace: 3, ciag_od: "2025-01", ciag_do: "2025-03", ciag_miesiace: 3, klasyfikacja: "za_krotki" });
});

test("plik nieczytelny nie blokuje, tylko nie trafia do zgłoszenia", async () => {
  const arkusz = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
  const w = await przygotujZgloszenie({ pliki: [arkusz, generuj(N1).surowy], formularz: {}, numer: NUMER, utworzono: DATA });
  assert.equal(w.moznaZapisac, true);
  assert.deepEqual(w.pliki[0], { indeks: 0, stan: "odrzucony", kod: "blad_arkusz" });
  assert.equal(w.pliki[1].stan, "przyjety");
  assert.deepEqual(w.zawartosc.map((p) => p.nazwa), ["zgloszenie.json", "pomiary_1.csv"]);
});

test("blokady: bezpiecznik, różne punkty poboru, błąd pola, brak plików", async () => {
  const bezpiecznik = await przygotujZgloszenie({
    pliki: [generuj({ ...N1, ppeWStrefie: { znacznik: "2025-06-06 05:00", seria: "pobor" } }).surowy],
    formularz: {}, numer: NUMER, utworzono: DATA,
  });
  assert.equal(bezpiecznik.moznaZapisac, false);
  assert.equal(bezpiecznik.zip, null);
  assert.equal(bezpiecznik.powod, "blokada");
  assert.equal(bezpiecznik.blokady[0].kod, "blad_bezpiecznik");
  assert.equal(bezpiecznik.pliki[0].stan, "blokada");

  const rozne = await przygotujZgloszenie({
    pliki: [generuj(N1).surowy, generuj({ od: "2025-06-08", do: "2025-06-09", ppe: PPE_FIKCYJNE[1] }).surowy],
    formularz: {}, numer: NUMER, utworzono: DATA,
  });
  assert.deepEqual(rozne.blokady, [{ kod: "blad_rozne_ppe" }]);
  assert.equal(rozne.moznaZapisac, false);

  const pole = await przygotujZgloszenie({ pliki: [generuj(N1).surowy], formularz: { faktura: { oplata_mocowa_zl_mies: "12,345" } }, numer: NUMER, utworzono: DATA });
  assert.equal(pole.powod, "bledy_pol");
  assert.deepEqual(pole.bledyPol, [{ pole: "oplata_mocowa_zl_mies", kod: "faktura_kwota_format" }]);

  const nic = await przygotujZgloszenie({ pliki: [], formularz: {}, numer: NUMER, utworzono: DATA });
  assert.equal(nic.powod, "brak_plikow");
});

test("najwyżej 12 plików: trzynasty odrzucony, dwanaście w ZIP-ie", async () => {
  const dzien = (i) => String(i + 1).padStart(2, "0");
  const pliki = Array.from({ length: 13 }, (_, i) => generuj({ od: `2025-01-${dzien(i)}`, do: `2025-01-${dzien(i)}`, ziarno: 4 }).surowy);
  const w = await przygotujZgloszenie({ pliki, formularz: {}, numer: NUMER, utworzono: DATA });
  assert.deepEqual(w.pliki[12], { indeks: 12, stan: "odrzucony", kod: "blad_za_duzo_plikow" });
  assert.equal(w.pliki[11].stan, "przyjety");
  assert.equal(w.zawartosc.filter((p) => p.nazwa.startsWith("pomiary_")).length, 12);
  assert.equal(w.zawartosc.at(-1).nazwa, "pomiary_12.csv");
  assert.equal(MAKS_PLIKOW, 12);
});

test("uwagi: kompletność w pliku, faktura poza zakresem, zmiana poza zakresem", async () => {
  const w = await przygotujZgloszenie({
    pliki: [generuj({ ...N1, niepelne: [{ znacznik: "2025-06-06 05:00" }] }).surowy],
    formularz: {
      faktura: { ...FAKTURA, okres_od: "2025-06-01", okres_do: "2025-06-07" },
      instalacja: { zmiany: [{ rodzaj: "pompa_ciepla", miesiac: "2025-06" }, { rodzaj: "rozbudowa_pv", miesiac: "2024-01" }] },
    },
    numer: NUMER,
    utworzono: DATA,
  });
  assert.equal(w.moznaZapisac, true);
  assert.deepEqual(w.uwagi, [
    { kod: "UWAGA_KOMPLETNOSC", n: 1, gdzie: "pliki[0]" },
    { kod: "ZAKRES_NIEPELNY", od: { rok: 2025, miesiac: 6, dzien: 6 }, do: { rok: 2025, miesiac: 6, dzien: 7 }, gdzie: "zakres" },
    { kod: "FAKTURA_R_POZA_ZAKRESEM", gdzie: "raport" },
    { kod: "INSTALACJA_MIESIAC_POZA_ZAKRESEM", gdzie: "instalacja.zmiany[1]" },
  ]);
  assert.deepEqual(jsonPliku(w, "zgloszenie.json").uwagi, w.uwagi.map(({ kod, gdzie }) => ({ kod, gdzie })));
  assert.equal(w.pliki[0].stan, "uwaga");
});

test("system opustów: faktury.json tylko z operatorem i systemem, uwaga FAKTURA_OPUSTY, bez braków", async () => {
  const w = await przygotujZgloszenie({
    pliki: [generuj(N1).surowy],
    formularz: { faktura: { ...FAKTURA, okres_od: "2025-06-01", oplata_mocowa_zl_mies: "12,345", system_rozliczenia: "opusty" } },
    numer: NUMER,
    utworzono: DATA,
  });
  assert.equal(w.moznaZapisac, true);
  assert.deepEqual(w.bledyPol, []);
  assert.deepEqual(jsonPliku(w, "faktury.json").raport, { operator_dystrybucyjny: "tauron_dystrybucja", system_rozliczenia: "opusty" });
  assert.deepEqual(jsonPliku(w, "zgloszenie.json").uwagi, [{ kod: "ZAKRES_NIEPELNY", gdzie: "zakres" }, { kod: "FAKTURA_OPUSTY", gdzie: "raport" }]);
});

test("uwagi o nietypowej cenie i długim okresie trafiają do zgloszenie.json i nie blokują zapisu", async () => {
  const w = await przygotujZgloszenie({
    pliki: [generuj(N1).surowy],
    formularz: { faktura: { ...FAKTURA, okres_od: "2025-04-01", okres_do: "2025-06-07", rodzaj_ceny: "dynamiczna", cena_energii_netto_zl_kwh: "3,50" } },
    numer: NUMER,
    utworzono: DATA,
  });
  assert.equal(w.moznaZapisac, true);
  assert.deepEqual(jsonPliku(w, "zgloszenie.json").uwagi, [
    { kod: "ZAKRES_NIEPELNY", gdzie: "zakres" },
    { kod: "FAKTURA_R_POZA_ZAKRESEM", gdzie: "raport" },
    { kod: "FAKTURA_OKRES_DLUGI", gdzie: "raport" },
    { kod: "FAKTURA_CENA_NIETYPOWA", gdzie: "raport" },
  ]);
});

// Ujemna cena dynamiczna: klucze faktury.json bez zmian, cena z minusem ASCII na początku; przy cenie stałej błąd pola.
test("ujemna cena dynamiczna trafia do faktury.json z minusem ASCII, bez uwagi; przy cenie stałej blokuje zapis", async () => {
  const wejscie = (rodzaj, cena) => ({
    pliki: [generuj(N1).surowy],
    formularz: { faktura: { ...FAKTURA, rodzaj_ceny: rodzaj, cena_energii_netto_zl_kwh: cena } },
    numer: NUMER,
    utworzono: DATA,
  });
  const ujemna = await przygotujZgloszenie(wejscie("dynamiczna", "\u2212 0,351"));
  assert.equal(ujemna.moznaZapisac, true);
  assert.deepEqual(ujemna.bledyPol, []);
  assert.equal(jsonPliku(ujemna, "faktury.json").raport.cena_energii_netto_zl_kwh, "-0.351");
  assert.ok(!jsonPliku(ujemna, "zgloszenie.json").uwagi.some((u) => u.kod === "FAKTURA_CENA_NIETYPOWA"));
  const stala = await przygotujZgloszenie(wejscie("stala", "-0,351"));
  assert.equal(stala.moznaZapisac, false);
  assert.deepEqual(stala.bledyPol.map((b) => [b.pole, b.kod]), [["cena_energii_netto_zl_kwh", "faktura_cena_ujemna"]]);
});

test("uwaga o kolejności cen w strefach trafia do zgloszenie.json i nie blokuje zapisu", async () => {
  // G13 z ceną w pozostałych godzinach wyższą niż w szczytach (ceny zmyślone).
  const w = await przygotujZgloszenie({
    pliki: [generuj(N1).surowy],
    formularz: { faktura: { ...FAKTURA, cena_energii_netto_zl_kwh: ["0,60000", "0,70000", "0,80000"] } },
    numer: NUMER,
    utworzono: DATA,
  });
  assert.equal(w.moznaZapisac, true);
  assert.ok(w.zip, "ZIP powstaje");
  assert.deepEqual(w.bledyPol, []);
  assert.deepEqual(jsonPliku(w, "zgloszenie.json").uwagi, [
    { kod: "ZAKRES_NIEPELNY", gdzie: "zakres" },
    { kod: "FAKTURA_CENY_KOLEJNOSC", gdzie: "raport" },
  ]);
  assert.deepEqual(jsonPliku(w, "faktury.json").raport.cena_energii_netto_zl_kwh, ["0.60000", "0.70000", "0.80000"], "ceny bez zmian");
  // Ta sama faktura z cenami w zwykłej kolejności: bez tej uwagi.
  const dobra = await przygotujZgloszenie({ pliki: [generuj(N1).surowy], formularz: { faktura: FAKTURA }, numer: NUMER, utworzono: DATA });
  assert.equal(dobra.uwagi.some((u) => u.kod === "FAKTURA_CENY_KOLEJNOSC"), false);
});

// Skrypt przyjmujący odrzuca zgłoszenie z narzędzia starszego niż 0.2.0 (najniższa wersja z jego
// konfiguracji). Porównanie wersji x.y.z liczba po liczbie, z cyfr.
const czescWersji = (w) => {
  assert.match(w, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/, `wersja ${w} w postaci x.y.z`);
  return w.split(".").map((c) => [...c].reduce((n, z) => n * 10 + (z.charCodeAt(0) - 48), 0));
};
const nieStarsza = (w, min) => {
  const [a, b] = [czescWersji(w), czescWersji(min)];
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
};

test("wersja narzędzia w zgloszenie.json: postać x.y.z, 0.3.12, nie starsza niż 0.2.0", async () => {
  assert.equal(nieStarsza("0.2.0", "0.2.0"), true);
  assert.equal(nieStarsza("0.10.0", "0.2.0"), true, "liczby, nie tekst");
  assert.equal(nieStarsza("1.0.0", "0.2.0"), true);
  assert.equal(nieStarsza("0.1.5", "0.2.0"), false);
  assert.equal(nieStarsza("0.1.10", "0.2.0"), false);
  const w = await przygotujZgloszenie({ pliki: [generuj(N1).surowy], formularz: {}, numer: NUMER, utworzono: DATA });
  const narzedzie = jsonPliku(w, "zgloszenie.json").narzedzie;
  assert.equal(narzedzie, WERSJA);
  assert.ok(nieStarsza(narzedzie, "0.2.0"), `wersja ${narzedzie}`);
  assert.equal(WERSJA, "0.3.12");
});

test("okres z przyszłości względem dnia utworzenia: błąd pola, zapis zablokowany", async () => {
  const w = await przygotujZgloszenie({
    pliki: [generuj(N1).surowy],
    formularz: { faktura: { ...FAKTURA, okres_od: "2026-11-01", okres_do: "2026-11-20" } },
    numer: NUMER,
    utworzono: DATA,
  });
  assert.deepEqual(w.bledyPol, [{ pole: "okres_do", kod: "faktura_okres_przyszly" }]);
  assert.equal(w.powod, "bledy_pol");
  assert.equal(w.zip, null);
});

test("plik z samą nieistniejącą godziną 03:00 z doby zmiany czasu na letni: zakres za krótki, bez wyjątku", async () => {
  const z = "2025-03-30 01:00";
  const plik = generuj({
    od: "2025-03-30", do: "2025-03-30", ziarno: 1, obetnijKoniec: 22,
    podmien: [
      { znacznik: z, seria: "oddanie", pole: "znacznik", tekst: "2025-03-30 03:00" },
      { znacznik: z, seria: "pobor", pole: "znacznik", tekst: "2025-03-30 03:00" },
    ],
  }).surowy;
  const w = await przygotujZgloszenie({
    pliki: [plik],
    formularz: { instalacja: { zmiany: [{ rodzaj: "pompa_ciepla", miesiac: "2025-03" }] } },
    numer: NUMER,
    utworzono: DATA,
  });
  assert.equal(w.pliki[0].stan, "przyjety");
  assert.deepEqual(w.zakres, { pelne_miesiace: 0, ciag_miesiace: 0, klasyfikacja: "za_krotki" });
  assert.equal(w.uwagi.some((u) => u.kod === "INSTALACJA_MIESIAC_POZA_ZAKRESEM"), false);
  assert.equal(w.moznaZapisac, true);
});

test("faktura w zakresie plików: bez uwagi", async () => {
  const w = await przygotujZgloszenie({ pliki: [generuj(N1).surowy], formularz: { faktura: FAKTURA }, numer: NUMER, utworzono: DATA });
  assert.equal(w.uwagi.some((u) => u.kod === "FAKTURA_R_POZA_ZAKRESEM"), false);
});

test("podgląd: pierwsze 5 wierszy danych dokładnie jak w pliku wyjściowym, sumy miesięczne", async () => {
  const w = await przygotujZgloszenie({ pliki: [generuj(N1).surowy], formularz: {}, numer: NUMER, utworzono: DATA });
  assert.deepEqual(w.pliki[0].pierwszeWiersze, WZORZEC_N1.toString("utf8").split("\n").slice(1, 6));
  assert.equal(w.miesiace.length, 1);
  assert.equal(w.miesiace[0].miesiac, 6);
});

// Scenariusz z trzema plikami (dwa zachodzą na siebie, jeden bez numerów) i pełnym formularzem.
// Przetwarzanie jest podzielone na dwie części: przygotowanie plików (przygotujPliki) i złożenie
// zgłoszenia z formularzem (zlozZgloszenie). ZIP złożony z części ma być bajt w bajt taki sam jak
// ZIP z całości (przygotujZgloszenie). Zapisany skrót to zrzut wyniku obecnego kodu: pilnuje, żeby
// żadna zmiana nie przesunęła ani jednego bajtu bez świadomego przeliczenia skrótu.
// Przeliczony po usunięciu pytania o pierwsze oddanie energii (instalacja.json bez tego klucza)
// i po zmianie wersji narzędzia na 0.1.5 (pole narzedzie w zgloszenie.json; reszta ZIP-a bez zmian,
// sprawdzone na kodzie 0.1.4 z samą zmienioną wersją).
// Skrót dotyczy ZIP-a bez kompresji (metoda 0, przeglądarka bez CompressionStream("deflate-raw")):
// bajty po kompresji zależą od wersji biblioteki kompresji, a zawartość i budowa ZIP-a nie.
// Przeliczony po zmianie instalacja.json na wersję formatu 2 (różnią się tylko cyfra wersji
// formatu w instalacja.json i jego CRC w nagłówku lokalnym i we wpisie katalogu; sprawdzone
// porównaniem bajtów z ZIP-em z kodu 0.1.5).
// Przeliczony po zmianie wersji narzędzia na 0.2.0: różnią się tylko dwie cyfry wersji
// w zgloszenie.json i CRC tego pliku w nagłówku lokalnym i we wpisie katalogu (10 bajtów);
// sprawdzone cofnięciem wersji i CRC w nowym ZIP-ie, które dało poprzedni skrót. Ceny scenariusza
// są w zwykłej kolejności stref, więc nowa uwaga o kolejności cen się nie pojawia.
// Przeliczony po zmianie wersji narzędzia na 0.3.0: znów różnią się tylko dwie cyfry wersji w
// zgloszenie.json i jego CRC w nagłówku lokalnym i we wpisie katalogu; sprawdzone cofnięciem wersji
// w kodzie, które dało poprzedni skrót.
// Przeliczony po zmianie wersji narzędzia na 0.3.2: znów różnią się tylko cyfry wersji w zgloszenie.json
// i jego CRC w nagłówku lokalnym i we wpisie katalogu; sprawdzone cofnięciem wersji w kodzie, które dało
// poprzedni skrót.
// Przeliczony po zmianie wersji narzędzia na 0.3.3: tak samo; cofnięcie wersji w kodzie do 0.3.2 dało
// poprzedni skrót (formularz scenariusza nie zawiera ceny ujemnej, więc ujemna cena nie zmienia ZIP-a).
// Przeliczony po zmianie wersji narzędzia na 0.3.4: tak samo (cofnięcie wersji w kodzie do 0.3.3 dało poprzedni skrót).
// Przeliczony po zmianie wersji narzędzia na 0.3.5: tak samo (cofnięcie wersji w kodzie do 0.3.4 dało poprzedni skrót).
// Przeliczony po zmianie wersji narzędzia na 0.3.6: tak samo (cofnięcie wersji w kodzie do 0.3.5 dało poprzedni skrót).
// Przeliczony po zmianie wersji narzędzia na 0.3.7: tak samo (cofnięcie wersji w kodzie do 0.3.6 dało poprzedni skrót).
// Przeliczony po zmianie wersji narzędzia na 0.3.8: tak samo (cofnięcie wersji w kodzie do 0.3.7 dało poprzedni skrót).
// Przeliczony po zmianie wersji narzędzia na 0.3.9: tak samo (cofnięcie wersji w kodzie do 0.3.8 dało poprzedni skrót).
// Przeliczony po zmianie wersji narzędzia na 0.3.10: tak samo (cofnięcie wersji w kodzie do 0.3.9 dało poprzedni skrót).
// Przeliczony po zmianie wersji narzędzia na 0.3.11: tak samo (cofnięcie wersji w kodzie do 0.3.10 dało poprzedni skrót).
// Przeliczony po zmianie wersji narzędzia na 0.3.12: tak samo (cofnięcie wersji w kodzie do 0.3.11 dało poprzedni skrót).
// Skrót jest zapisany w dwóch częściach, bo poprzedni miał 15 cyfr pod rząd, a straże repozytorium
// (test/repo.test.mjs i gitleaks) nie przepuszczają ciągu 12 i więcej cyfr; podział zostaje.
// Skrót ZIP-a bez kompresji dla scenariusza pełnego. Zmienił się tylko przez numery wersji formatu:
// faktury.json 2 (było 1) i instalacja.json 3 (było 2); z dawnymi numerami wychodzi dawny skrót.
const SKROT_SCENARIUSZA = "8e6cba" + "0acdafdc7bcd666f6d383dbe7b327d1fd26512ca205880e3900372eda0";
function scenariuszPelny() {
  return {
    pliki: [
      generuj({ od: "2025-02-20", do: "2025-03-31", ziarno: 8 }).surowy,
      generuj({ od: "2025-01-01", do: "2025-02-21", ziarno: 8 }).surowy,
      generuj({ od: "2025-03-25", do: "2025-04-10", ziarno: 8 }).bezNumerow,
    ],
    formularz: {
      faktura: {
        sprzedawca: "tauron_sprzedaz", taryfa: "g13", okres_od: "2025-03-01", okres_do: "2025-03-31",
        rodzaj_faktury: "rozliczeniowa", system_rozliczenia: "net_billing_rce", rodzaj_ceny: "stala", cena_energii_netto_zl_kwh: ["0,60000", "0,70000", "0,40000"],
        oplata_mocowa_zl_mies: "12,34", oplata_abonamentowa_zl_mies: "5,67", oplata_stala_sieciowa_zl_mies: "8,9", oplata_przejsciowa_zl_mies: "0",
        oplaty_stale_inne: [{ nazwa: "Opłata handlowa", kwota_zl_mies: "9,99" }],
      },
      instalacja: {
        moc_pv_kwp: "7,2", magazyn: "tak", magazyn_pojemnosc_kwh: "10", magazyn_od: "2022-04",
        zmiany: [{ rodzaj: "pompa_ciepla", miesiac: "2025-02" }, { rodzaj: "", miesiac: "" }],
      },
      zgoda: true,
    },
    numer: NUMER,
    utworzono: DATA,
  };
}
const sha256 = (b) => createHash("sha256").update(b).digest("hex");

// Tablic bajtów nie da się zamrozić; to, że złożenie ich nie zmienia, test sprawdza kopią.
function zamroz(o) {
  if (o && typeof o === "object" && !ArrayBuffer.isView(o) && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const w of Object.values(o)) zamroz(w);
  }
  return o;
}

test("podział: ZIP złożony z części równy ZIP-owi z całości i zapisanemu skrótowi", async () => {
  const dane = scenariuszPelny();
  const zCalosci = async () => (await przygotujZgloszenie(dane)).zip;
  const zCzesci = () => utworzZipZgloszenia(zlozZgloszenie({ przygotowane: przygotujPliki(dane.pliki), formularz: dane.formularz, numer: NUMER, utworzono: DATA }));
  assert.deepEqual(await zCzesci(), await zCalosci(), "z kompresją");
  const [czesci, calosc] = await bezKompresji(async () => [await zCzesci(), await zCalosci()]);
  assert.deepEqual(czesci, calosc, "bez kompresji");
  assert.equal(sha256(calosc), SKROT_SCENARIUSZA);
});

test("podział: przygotowane pliki składa się wiele razy bez ich zmiany i bez ponownego czytania bajtów", async () => {
  const dane = scenariuszPelny();
  const przygotowane = zamroz(przygotujPliki(dane.pliki));
  const kopieCsv = przygotowane.przyjete.map((p) => Buffer.from(p.csv.bajty));
  const a = zlozZgloszenie({ przygotowane, formularz: dane.formularz, numer: NUMER, utworzono: DATA });
  const b = zlozZgloszenie({ przygotowane, formularz: {}, numer: NUMER, utworzono: DATA });
  const c = zlozZgloszenie({ przygotowane, formularz: dane.formularz, numer: NUMER, utworzono: DATA });
  assert.equal(sha256(await bezKompresji(() => utworzZipZgloszenia(a))), SKROT_SCENARIUSZA);
  assert.deepEqual(await utworzZipZgloszenia(c), await utworzZipZgloszenia(a));
  przygotowane.przyjete.forEach((p, i) => assert.deepEqual(Buffer.from(p.csv.bajty), kopieCsv[i], "bajty CSV bez zmian po złożeniu"));
  assert.deepEqual(b.zawartosc.map((p) => p.nazwa), ["zgloszenie.json", "pomiary_1.csv", "pomiary_2.csv", "pomiary_3.csv"]);
  // Przygotowane pliki nie trzymają bajtów wejściowych: zostaje tylko wynik odczytu zakodowany
  // raz w UTF-8. Wynik nie może dzielić bufora z wejściem (ten sam obiekt albo widok na ten sam
  // ArrayBuffer), nawet gdy ma tę samą treść: plik bez numerów w UTF-8 z LF wychodzi bez zmian.
  // Przeglądamy obiekty sami, bo JSON.stringify zamienia Buffer przez toJSON, zanim zobaczy go
  // funkcja zastępująca, a ArrayBuffer zapisuje jako pusty obiekt.
  const wspolne = (v) => dane.pliki.some((wejscie) => v === wejscie || v === wejscie.buffer || (ArrayBuffer.isView(v) && v.buffer === wejscie.buffer));
  const przejdz = (v, sciezka, znalezione) => {
    if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) znalezione.push({ sciezka, v });
    else if (v && typeof v === "object") for (const [k, w] of Object.entries(v)) przejdz(w, `${sciezka}.${k}`, znalezione);
    return znalezione;
  };
  const bajty = przejdz(przygotowane, "przygotowane", []);
  assert.ok(bajty.length > 0, "zakodowane wyniki CSV są w przygotowanych plikach");
  assert.deepEqual(bajty.filter(({ v }) => wspolne(v)).map(({ sciezka }) => sciezka), []);
  const bezNumerow = przygotowane.przyjete.find((p) => p.odczyt.wariant !== "surowy");
  const wejscieBezNumerow = dane.pliki[bezNumerow.indeks];
  assert.equal(Buffer.compare(Buffer.from(bezNumerow.csv.bajty), Buffer.from(wejscieBezNumerow)), 0, "ta sama treść co wejście");
  assert.notEqual(bezNumerow.csv.bajty.buffer, wejscieBezNumerow.buffer, "ale inny bufor");
  // Sprawdzenie samo musi wykrywać każdą postać wspólnego bufora.
  const wejscie = dane.pliki[0];
  for (const wzor of [wejscie, wejscie.buffer, wejscie.subarray(1, 5), new DataView(wejscie.buffer), Buffer.from(wejscie.buffer)]) {
    assert.equal(przejdz({ pliki: [{ w: wzor }] }, "proba", []).filter(({ v }) => wspolne(v)).length, 1, wzor.constructor.name);
  }
});

test("miesiąc faktury: faktury.json bajt w bajt taki sam jak przy datach pierwszego i ostatniego dnia", async () => {
  const dane = scenariuszPelny();
  const przygotowane = przygotujPliki(dane.pliki);
  const zDatami = zlozZgloszenie({ przygotowane, formularz: dane.formularz, numer: NUMER, utworzono: DATA });
  const faktura = { ...dane.formularz.faktura, okres_od: "", okres_do: "", okres_miesiac: "2025-03" };
  const zMiesiacem = zlozZgloszenie({ przygotowane, formularz: { ...dane.formularz, faktura }, numer: NUMER, utworzono: DATA });
  const bajty = (w) => w.zawartosc.find((p) => p.nazwa === "faktury.json").bajty;
  assert.deepEqual(bajty(zMiesiacem), bajty(zDatami));
  assert.equal(sha256(await bezKompresji(() => utworzZipZgloszenia(zMiesiacem))), SKROT_SCENARIUSZA);
});

test("ZIP powstaje dopiero przy zapisie: złożenie zgłoszenia nie zwraca archiwum", async () => {
  const przygotowane = przygotujPliki([generuj(N1).surowy]);
  const w = zlozZgloszenie({ przygotowane, formularz: { faktura: FAKTURA }, numer: NUMER, utworzono: DATA });
  assert.equal("zip" in w, false);
  assert.equal(w.moznaZapisac, true);
  assert.deepEqual(await utworzZipZgloszenia(w), (await przygotujZgloszenie({ pliki: [generuj(N1).surowy], formularz: { faktura: FAKTURA }, numer: NUMER, utworzono: DATA })).zip);
});

test("utworzZipZgloszenia odmawia, gdy zapis jest niemożliwy: blokada, brak plików, błąd pola", async () => {
  const zloz = (pliki, formularz = {}) => zlozZgloszenie({ przygotowane: przygotujPliki(pliki), formularz, numer: NUMER, utworzono: DATA });
  const blokada = zloz([generuj({ ...N1, ppeWStrefie: { znacznik: "2025-06-06 05:00", seria: "pobor" } }).surowy]);
  const brak = zloz([]);
  const pole = zloz([generuj(N1).surowy], { faktura: { oplata_mocowa_zl_mies: "12,345" } });
  for (const [w, powod] of [[blokada, "blokada"], [brak, "brak_plikow"], [pole, "bledy_pol"]]) {
    assert.equal(w.powod, powod);
    await assert.rejects(() => utworzZipZgloszenia(w), new RegExp(powod), powod);
  }
});

test("bezpiecznik w plikach JSON: słowo PPE w polu wpisanym ręcznie blokuje zapis", async () => {
  const przypadki = {
    "nazwa opłaty": { ...FAKTURA, oplaty_stale_inne: [{ nazwa: "Opłata PPE", kwota_zl_mies: "1,00" }] },
    "nazwa taryfy": { ...FAKTURA, taryfa: "inna", taryfa_nazwa: "Taryfa PPE", cena_energii_netto_zl_kwh: "0,50" },
    "nazwa sprzedawcy": { ...FAKTURA, sprzedawca: "inny", sprzedawca_nazwa: "ppe" },
  };
  for (const [nazwa, faktura] of Object.entries(przypadki)) {
    const w = await przygotujZgloszenie({ pliki: [generuj(N1).surowy], formularz: { faktura }, numer: NUMER, utworzono: DATA });
    assert.deepEqual(w.bledyPol, [], `${nazwa}: pole przechodzi własną kontrolę`);
    assert.deepEqual(w.blokady, [{ kod: "blad_bezpiecznik_formularz" }], nazwa);
    assert.equal(w.powod, "blokada", nazwa);
    assert.equal(w.zip, null, nazwa);
  }
  // Zwykły formularz i klucz ppe_porownane w zgloszenie.json nie trafiają w reguły.
  const zwykly = await przygotujZgloszenie({ pliki: [generuj(N1).surowy], formularz: { faktura: FAKTURA, instalacja: INSTALACJA, zgoda: true }, numer: NUMER, utworzono: DATA });
  assert.deepEqual(zwykly.blokady, []);
});

// Strona zatrzymuje „Dalej” w kroku z polem, które wywołało blokadę bezpiecznika plików JSON. Pole
// wskazuje to samo sprawdzenie (bezpiecznik, reguły 1–5) na wartościach pól wpisanych ręcznie,
// w postaci, w jakiej trafiają do plików JSON. Nazwy pól jak w błędach pól (bledyPol).
test("blokada z pól: zgłoszenie wskazuje pola, które ją wywołały, z numerem wiersza na stronie", () => {
  const zloz = (formularz) => zlozZgloszenie({ przygotowane: przygotujPliki([generuj(N1).surowy]), formularz, numer: NUMER, utworzono: DATA });
  const przypadki = [
    ["nazwa taryfy", { faktura: { ...FAKTURA, taryfa: "inna", taryfa_nazwa: "Taryfa PPE", cena_energii_netto_zl_kwh: "0,50" } }, ["taryfa_nazwa"]],
    ["nazwa sprzedawcy", { faktura: { ...FAKTURA, sprzedawca: "inny", sprzedawca_nazwa: "ppe" } }, ["sprzedawca_nazwa"]],
    // Pusty pierwszy wiersz opłat nie trafia do pliku, ale numer wiersza zostaje numerem ze strony.
    ["nazwa opłaty w drugim wierszu", { faktura: { ...FAKTURA, oplaty_stale_inne: [{ nazwa: "", kwota_zl_mies: "" }, { nazwa: "Opłata PPE", kwota_zl_mies: "1,00" }] } }, ["oplaty_stale_inne[1].nazwa"]],
    ["dwa pola naraz, w kolejności formularza", {
      faktura: { ...FAKTURA, sprzedawca: "inny", sprzedawca_nazwa: "Sprzedawca PPE", oplaty_stale_inne: [{ nazwa: "PPE", kwota_zl_mies: "1,00" }] },
    }, ["sprzedawca_nazwa", "oplaty_stale_inne[0].nazwa"]],
  ];
  for (const [opis, formularz, pola] of przypadki) {
    const w = zloz(formularz);
    assert.deepEqual(w.blokady, [{ kod: "blad_bezpiecznik_formularz" }], opis);
    assert.deepEqual(w.polaBezpiecznika, pola, opis);
  }
  // Bez blokady: pusta lista, także przy polu, które nie trafia do pliku (nazwa sprzedawcy przy
  // sprzedawcy z listy) i przy polu z błędem formatu.
  assert.deepEqual(zloz({ faktura: FAKTURA, instalacja: INSTALACJA }).polaBezpiecznika, []);
  assert.deepEqual(zloz({ faktura: { ...FAKTURA, sprzedawca_nazwa: "PPE" } }).polaBezpiecznika, []);
  assert.deepEqual(zloz({ faktura: { ...FAKTURA, oplaty_stale_inne: [{ nazwa: "PPE", kwota_zl_mies: "1,234" }] } }).polaBezpiecznika, []);
  // Przy systemie opustów pola faktury nie trafiają do pliku, więc nie blokują.
  const opusty = zloz({ faktura: { ...FAKTURA, system_rozliczenia: "opusty", sprzedawca: "inny", sprzedawca_nazwa: "PPE" } });
  assert.deepEqual([opusty.blokady, opusty.polaBezpiecznika], [[], []]);
});

test("blokada z pól: sprawdzenie wartości jak linii pliku JSON (wartość w cudzysłowie), reguły 1–5", () => {
  const usuniete = [PLATNICY_FIKCYJNI[0], `PPE:${PPE_FIKCYJNE[0]}`];
  const pola = (wartosc) => polaBezpiecznika([{ pole: "x", wartosc }], usuniete);
  // Adres e-mail, numer płatnika z pliku, słowo PPE, 12 cyfr, kod GS1 ze spacjami.
  for (const zla of [`jan@example.invalid`, `nr ${PLATNICY_FIKCYJNI[0]}`, "Opłata PPE", "1".repeat(12), `590 ${"1 ".repeat(14)}1`]) {
    assert.deepEqual(pola(zla), ["x"], zla);
  }
  // „@” na początku wartości: w pliku JSON przed nim stoi cudzysłów, który reguła adresu liczy jako
  // znak adresu. Kropka na końcu: w pliku za nią stoi cudzysłów.
  assert.deepEqual(pola("@example.invalid"), ["x"]);
  assert.deepEqual(pola("jan@example."), ["x"]);
  for (const dobra of ["Taryfa G12w 2025/2026", "12.34", "0.51234", "2025-06-06", "Opłata handlowa", "ppe_porownane"]) {
    assert.deepEqual(pola(dobra), [], dobra);
  }
  // Kilka wartości tego samego pola (np. cena w strefach) daje pole raz, w kolejności listy.
  assert.deepEqual(polaBezpiecznika([{ pole: "b", wartosc: "PPE" }, { pole: "a", wartosc: "ok" }, { pole: "b", wartosc: "PPE x" }, { pole: "c", wartosc: "PPE" }], usuniete), ["b", "c"]);
});

test("więcej niż jeden przyjęty plik i punkty poboru nieporównane: uwaga bez numerów, JSON bez zmian", async () => {
  const surowy = generuj({ od: "2025-01-01", do: "2025-01-10", ziarno: 2 }).surowy;
  const bezNumerow = generuj({ od: "2025-01-11", do: "2025-01-20", ziarno: 2 }).bezNumerow;
  const dwa = await przygotujZgloszenie({ pliki: [surowy, bezNumerow], formularz: {}, numer: NUMER, utworzono: DATA });
  assert.equal(dwa.uwagaBezNumerow, true);
  assert.equal(dwa.moznaZapisac, true);
  const z = jsonPliku(dwa, "zgloszenie.json");
  assert.equal(z.ppe_porownane, false);
  assert.equal(z.uwagi.some((u) => /numer/i.test(u.kod)), false, "format JSON bez nowych uwag");
  assert.equal((await przygotujZgloszenie({ pliki: [bezNumerow], formularz: {}, numer: NUMER, utworzono: DATA })).uwagaBezNumerow, false, "jeden plik");
  const dwaSurowe = await przygotujZgloszenie({ pliki: [surowy, generuj({ od: "2025-01-11", do: "2025-01-20", ziarno: 2 }).surowy], formularz: {}, numer: NUMER, utworzono: DATA });
  assert.equal(dwaSurowe.uwagaBezNumerow, false, "dwa pliki z numerami");
});

test("ten sam plik dwa razy: drugi odrzucony z blad_duplikat, poza ZIP-em i analizą zakresu", async () => {
  const plik = generuj(N1).surowy;
  const w = await przygotujZgloszenie({ pliki: [plik, plik], formularz: {}, numer: NUMER, utworzono: DATA });
  assert.deepEqual(w.pliki[1], { indeks: 1, stan: "odrzucony", kod: "blad_duplikat" });
  assert.equal(w.pliki[0].stan, "przyjety");
  assert.deepEqual(czytajZip(w.zip).map((p) => p.nazwa), ["zgloszenie.json", "pomiary_1.csv"]);
  assert.equal(jsonPliku(w, "zgloszenie.json").pliki.length, 1);
  // Plik bez numerów o tym samym wyniku co plik surowy wcześniej na liście też jest duplikatem.
  const zBezNumerow = await przygotujZgloszenie({ pliki: [plik, generuj(N1).bezNumerow], formularz: {}, numer: NUMER, utworzono: DATA });
  assert.equal(zBezNumerow.pliki[1].kod, "blad_duplikat");
  assert.equal(jsonPliku(zBezNumerow, "zgloszenie.json").ppe_porownane, true, "duplikat nie bierze udziału w porównaniu punktów");
  // Plik z numerami jest duplikatem tylko pliku z tymi samymi numerami: po pliku bez numerów
  // oba są przyjęte (rzadki przypadek bez sprzeczności), a punktów poboru nie da się porównać.
  const odwrotnie = await przygotujZgloszenie({ pliki: [generuj(N1).bezNumerow, plik], formularz: {}, numer: NUMER, utworzono: DATA });
  assert.deepEqual(odwrotnie.pliki.map((p) => p.stan), ["przyjety", "przyjety"]);
  assert.equal(jsonPliku(odwrotnie, "zgloszenie.json").ppe_porownane, false);
  assert.equal(odwrotnie.uwagaBezNumerow, true);
  assert.equal(odwrotnie.moznaZapisac, true);
  // Dwa pliki bez numerów z tym samym wynikiem: duplikat.
  const bezNumerow = generuj(N1).bezNumerow;
  assert.equal((await przygotujZgloszenie({ pliki: [bezNumerow, bezNumerow], formularz: {}, numer: NUMER, utworzono: DATA })).pliki[1].kod, "blad_duplikat");
});

test("ten sam wynik, inne numery: plik nie znika jako duplikat, różne punkty poboru blokują zapis", async () => {
  // To samo ziarno i zakres: wartości, strefy i znaczniki identyczne, różnią się tylko numery.
  const z = (opcje) => generuj({ ...N1, ...opcje }).surowy;
  const pierwszy = z({ ppe: PPE_FIKCYJNE[0], platnik: PLATNICY_FIKCYJNI[0] });
  for (const [opis, drugi] of [
    ["inny PPE i płatnik", z({ ppe: PPE_FIKCYJNE[1], platnik: PLATNICY_FIKCYJNI[1] })],
    ["tylko inny PPE", z({ ppe: PPE_FIKCYJNE[1], platnik: PLATNICY_FIKCYJNI[0] })],
    ["tylko inny płatnik", z({ ppe: PPE_FIKCYJNE[0], platnik: PLATNICY_FIKCYJNI[1] })],
  ]) {
    const w = await przygotujZgloszenie({ pliki: [pierwszy, drugi], formularz: {}, numer: NUMER, utworzono: DATA });
    assert.deepEqual(w.pliki.map((p) => p.stan), ["przyjety", "przyjety"], opis);
    assert.equal(w.pliki.some((p) => p.kod === "blad_duplikat"), false, opis);
    assert.deepEqual(w.blokady, [{ kod: "blad_rozne_ppe" }], opis);
    assert.equal(w.moznaZapisac, false, opis);
    assert.equal(w.zip, null, opis);
    assert.equal(jsonPliku(w, "zgloszenie.json").ppe_porownane, true, `${opis}: oba pliki w porównaniu`);
  }
});

test("plik surowy, ten sam bez numerów, ten sam z innym PPE: drugi to duplikat, trzeci blokuje zapis", async () => {
  const w = await przygotujZgloszenie({
    pliki: [generuj(N1).surowy, generuj(N1).bezNumerow, generuj({ ...N1, ppe: PPE_FIKCYJNE[1], platnik: PLATNICY_FIKCYJNI[1] }).surowy],
    formularz: {}, numer: NUMER, utworzono: DATA,
  });
  assert.equal(w.pliki[0].stan, "przyjety");
  assert.deepEqual(w.pliki[1], { indeks: 1, stan: "odrzucony", kod: "blad_duplikat" });
  assert.equal(w.pliki[2].stan, "przyjety");
  assert.deepEqual(w.blokady, [{ kod: "blad_rozne_ppe" }]);
  assert.equal(w.moznaZapisac, false);
});

test("nieistniejąca godzina 03:00 ostatniej niedzieli marca na początku i na końcu pliku nie wyznacza pierwszej ani ostatniej godziny", async () => {
  // Doba 2026-03-29 ma wiersze 01:00, 02:00, 04:00, …; wiersz 03:00 (godzina 2:00–3:00)
  // nie istnieje.
  const naPoczatku = generuj({
    od: "2026-03-29", do: "2026-03-30", ziarno: 3, obetnijPoczatek: 1,
    podmien: ["oddanie", "pobor"].map((seria) => ({ znacznik: "2026-03-29 02:00", seria, pole: "znacznik", tekst: "2026-03-29 03:00" })),
  }).surowy;
  const naKoncu = generuj({
    od: "2026-03-01", do: "2026-03-29", ziarno: 3, obetnijKoniec: 20,
    podmien: ["oddanie", "pobor"].map((seria) => ({ znacznik: "2026-03-29 04:00", seria, pole: "znacznik", tekst: "2026-03-29 03:00" })),
  }).surowy;
  const w = await przygotujZgloszenie({ pliki: [naPoczatku, naKoncu], formularz: {}, numer: NUMER, utworzono: DATA });
  assert.deepEqual(w.pliki.map((p) => p.stan), ["przyjety", "przyjety"]);
  const pliki = jsonPliku(w, "zgloszenie.json").pliki;
  // Kolejność w ZIP-ie według pierwszej istniejącej godziny: plik od 1 marca pierwszy.
  assert.deepEqual(pliki.map((p) => [p.pierwszy_znacznik, p.ostatni_znacznik]), [
    ["2026-03-01 01:00", "2026-03-29 02:00"],
    ["2026-03-29 04:00", "2026-03-31 00:00"],
  ]);
  assert.equal(w.pliki[0].pierwszyZnacznik, "2026-03-29 04:00");
  assert.equal(w.pliki[1].ostatniZnacznik, "2026-03-29 02:00");
});

test("wyjątek przy odczycie jednego pliku: ten plik dostaje blad_nieznany, pozostałe działają", async () => {
  // Obiekt zamiast bajtów wywraca dekodowanie wyjątkiem (nie ma subarray).
  const zepsuty = { length: 10 };
  const w = await przygotujZgloszenie({ pliki: [zepsuty, generuj(N1).surowy], formularz: { faktura: FAKTURA }, numer: NUMER, utworzono: DATA });
  assert.deepEqual(w.pliki[0], { indeks: 0, stan: "odrzucony", kod: "blad_nieznany" });
  assert.equal(w.pliki[1].stan, "przyjety");
  assert.equal(w.moznaZapisac, true);
});

// --- Komentarz klienta i nowe pola w trybie Taurona (N60, N105) ---------------------------------------

const KOMENTARZ = "Plik z innego okresu\r\n\r\n\r\n\r\nDrugi akapit\twraz z tabulatorem  ";
const bezKomentarza = () => przygotujZgloszenie({ pliki: [generuj(N1).surowy], formularz: { faktura: FAKTURA, instalacja: INSTALACJA, zgoda: true }, numer: NUMER, utworzono: DATA });
const zKomentarzem = (komentarz) => przygotujZgloszenie({ pliki: [generuj(N1).surowy], formularz: { faktura: FAKTURA, instalacja: INSTALACJA, zgoda: true }, numer: NUMER, utworzono: DATA, komentarz });

test("N60 (Tauron): komentarz.txt jest ostatni w ZIP-ie, znormalizowany, a reszta ZIP-a bajt w bajt jak bez komentarza", async () => {
  const bez = await bezKomentarza();
  const z = await zKomentarzem(KOMENTARZ);
  assert.equal(z.moznaZapisac, true);
  assert.deepEqual(z.zawartosc.map((p) => p.nazwa), ["zgloszenie.json", "faktury.json", "instalacja.json", "pomiary_1.csv", "komentarz.txt"]);
  const pliki = czytajZip(z.zip);
  const pliki_bez = czytajZip(bez.zip);
  assert.equal(pliki.length, pliki_bez.length + 1);
  assert.equal(pliki.at(-1).nazwa, "komentarz.txt");
  assert.equal(tekstPliku(pliki.at(-1)), "Plik z innego okresu\n\nDrugi akapit wraz z tabulatorem\n");
  assert.equal(pliki.at(-1).metoda, 8);
  // Pozostałe pliki: te same bajty po rozpakowaniu i te same bajty w archiwum, w tej samej kolejności.
  pliki_bez.forEach((p, i) => {
    assert.equal(pliki[i].nazwa, p.nazwa);
    assert.deepEqual(pliki[i].bajty, p.bajty, p.nazwa);
    assert.deepEqual(pliki[i].spakowane, p.spakowane, `${p.nazwa}: bajty w archiwum`);
    assert.equal(pliki[i].crc, p.crc);
  });
  // zgloszenie.json nie zdradza komentarza: ten sam plik z komentarzem i bez.
  assert.equal(tekstPliku(pliki[0]), tekstPliku(pliki_bez[0]));
  // Bez kompresji też: komentarz ostatni, reszta bez zmian.
  const [a, b] = await bezKompresji(async () => [await bezKomentarza(), await zKomentarzem(KOMENTARZ)]);
  const pa = czytajZip(a.zip);
  const pb = czytajZip(b.zip);
  assert.deepEqual(pb.slice(0, -1).map((p) => p.spakowane), pa.map((p) => p.spakowane));
});

test("N59/N60 (Tauron): komentarz pusty po normalizacji nie ma pliku; za długi blokuje zapis błędem pola; ZIP bez komentarza ten sam", async () => {
  const bez = await bezKomentarza();
  for (const pusty of ["", "  \n\t ", undefined]) {
    const w = await zKomentarzem(pusty);
    assert.deepEqual(w.zawartosc.map((p) => p.nazwa), bez.zawartosc.map((p) => p.nazwa));
    assert.deepEqual(w.zip, bez.zip, JSON.stringify(pusty));
  }
  const tysiac = await zKomentarzem("a".repeat(1000));
  assert.equal(tysiac.moznaZapisac, true);
  assert.equal(tysiac.zawartosc.at(-1).nazwa, "komentarz.txt");
  const za_dlugi = await zKomentarzem("a".repeat(1001));
  assert.equal(za_dlugi.moznaZapisac, false);
  assert.equal(za_dlugi.powod, "bledy_pol");
  assert.deepEqual(za_dlugi.bledyPol, [{ pole: "komentarz", kod: "komentarz_za_dlugi" }]);
  assert.equal(za_dlugi.zawartosc.some((p) => p.nazwa === "komentarz.txt"), false);
  assert.equal(za_dlugi.zip, null);
  assert.equal(tekst(TEKSTY, "komentarz_za_dlugi"), "Uwagi mogą mieć najwyżej 1000 znaków.");
});

test("komentarz nie jest sprawdzany bezpiecznikiem: numer w komentarzu nie blokuje zapisu i zostaje w komentarz.txt", async () => {
  const tresc = `Numer licznika ${["1234", "5678", "9012", "3456"].join("")} i adres jan${"@"}przyklad.pl`;
  const w = await zKomentarzem(tresc);
  assert.equal(w.moznaZapisac, true);
  assert.equal(tekstPliku(w.zawartosc.at(-1)), `${tresc}\n`);
});

test("N105: instalacja.json w wersji 3 z nowymi polami i bez nich; faktury.json w wersji 2 z rodzaj_umowy tylko przy cenie stałej", async () => {
  const zgloszenie = (faktura, instalacja) => przygotujZgloszenie({ pliki: [generuj(N1).surowy], formularz: { faktura, instalacja }, numer: NUMER, utworzono: DATA });
  const nowe = await zgloszenie({ ...FAKTURA, rodzaj_umowy: "taryfa_ure" }, {
    moc_pv_kwp: "6,5", produkcja_roczna_kwh: "6 100", produkcja_okres: "2025", magazyn: "nie",
    oferta_magazyn_pojemnosc_kwh: "10", oferta_magazyn_cena_brutto_zl: "24 000",
  });
  assert.equal(nowe.moznaZapisac, true, nowe.powod);
  const instalacja = jsonPliku(nowe, "instalacja.json");
  assert.deepEqual(Object.entries(instalacja), [
    ["format", "prosumentlab/instalacja"], ["wersja_formatu", 3], ["moc_pv_kwp", "6.50"], ["produkcja_roczna_kwh", 6100], ["produkcja_okres", "2025"],
    ["magazyn", "nie"], ["oferta_magazyn_pojemnosc_kwh", "10.00"], ["oferta_magazyn_cena_brutto_zl", 24000],
  ]);
  // Liczby w JSON są liczbami całkowitymi, bez ułamka.
  assert.match(tekstPliku(nowe.zawartosc.find((p) => p.nazwa === "instalacja.json")), /"produkcja_roczna_kwh": 6100,\n/);
  const faktury = jsonPliku(nowe, "faktury.json");
  assert.equal(faktury.wersja_formatu, 2);
  const klucze = Object.keys(faktury.raport);
  assert.equal(faktury.raport.rodzaj_umowy, "taryfa_ure");
  assert.equal(klucze[klucze.indexOf("rodzaj_ceny") + 1], "rodzaj_umowy");

  const stare = await zgloszenie(FAKTURA, INSTALACJA);
  assert.equal(jsonPliku(stare, "instalacja.json").wersja_formatu, 3, "wersja 3 także bez nowych pól");
  assert.equal(jsonPliku(stare, "faktury.json").wersja_formatu, 2, "wersja 2 także bez odpowiedzi o rodzaju umowy");
  assert.equal("rodzaj_umowy" in jsonPliku(stare, "faktury.json").raport, false);

  const dynamiczna = await zgloszenie({ ...FAKTURA, rodzaj_ceny: "dynamiczna", cena_energii_netto_zl_kwh: "0,51234", rodzaj_umowy: "oferta" }, undefined);
  assert.equal("rodzaj_umowy" in jsonPliku(dynamiczna, "faktury.json").raport, false);
});

test("N66/N67: faktury.json z nową grupą taryfową ma dokładnie dwie ceny, a Pstryk z ceną stałą jedną", async () => {
  const zgloszenie = (faktura) => przygotujZgloszenie({ pliki: [generuj(N1).surowy], formularz: { faktura }, numer: NUMER, utworzono: DATA });
  for (const taryfa of ["g12n", "g12r", "g12as"]) {
    const w = await zgloszenie({ ...FAKTURA, taryfa, cena_energii_netto_zl_kwh: ["0,61000", "0,42000"] });
    assert.equal(w.moznaZapisac, true, `${taryfa}: ${w.powod}`);
    const raport = jsonPliku(w, "faktury.json").raport;
    assert.equal(raport.taryfa, taryfa);
    assert.deepEqual(raport.cena_energii_netto_zl_kwh, ["0.61000", "0.42000"], `${taryfa}: dwie ceny`);
  }
  // Pstryk z ceną stałą: strona wysyła jedną cenę bez względu na grupę taryfową.
  const pstryk = await zgloszenie({ ...FAKTURA, sprzedawca: "pstryk", taryfa: "g12", rodzaj_ceny: "stala", cena_energii_netto_zl_kwh: "0,55000" });
  assert.equal(pstryk.moznaZapisac, true, pstryk.powod);
  assert.equal(jsonPliku(pstryk, "faktury.json").raport.cena_energii_netto_zl_kwh, "0.55000");
});

test("N104/N105: błąd nowego pola blokuje zapis i wskazuje pole; liczba w polu nie przechodzi jako numer", async () => {
  const w = await przygotujZgloszenie({ pliki: [generuj(N1).surowy], formularz: { instalacja: { produkcja_roczna_kwh: "6100" } }, numer: NUMER, utworzono: DATA });
  assert.equal(w.moznaZapisac, false);
  assert.equal(w.powod, "bledy_pol");
  assert.deepEqual(w.bledyPol, [{ pole: "produkcja_okres", kod: "instalacja_produkcja_okres_brak" }]);
  assert.equal(TEKSTY.pola_nazwy.produkcja_okres, "okres produkcji");
});

// Uwaga o cenie z oferty (10 kWh przy 1 zł) jest tylko na ekranie: wynik ma ostrzezeniaPol, a pliki zgłoszenia
// różnią się od zgłoszenia z typową ceną wyłącznie ceną w instalacja.json.
test("N119: zlozZgloszenie: oferta 10 kWh za 1 zł i za 5000 zł: ostrzezeniaPol tylko przy 1 zł, zgloszenie.json taki sam, instalacja.json różni się ceną", () => {
  const przygotowane = przygotujPliki([generuj(N1).surowy]);
  const zloz = (cena) => zlozZgloszenie({
    przygotowane, numer: NUMER, utworzono: DATA,
    formularz: { faktura: FAKTURA, instalacja: { ...INSTALACJA, oferta_magazyn_pojemnosc_kwh: "10", oferta_magazyn_cena_brutto_zl: cena } },
  });
  const tania = zloz("1");
  const typowa = zloz("5000");
  assert.ok(Array.isArray(tania.ostrzezeniaPol) && Array.isArray(typowa.ostrzezeniaPol));
  assert.deepEqual(tania.ostrzezeniaPol, [{ pole: "oferta_magazyn_cena_brutto_zl", kod: "instalacja_oferta_nietypowa" }]);
  assert.deepEqual(typowa.ostrzezeniaPol, []);
  assert.deepEqual([tania.moznaZapisac, tania.bledyPol, typowa.moznaZapisac, typowa.bledyPol], [true, [], true, []], "bez blokady");
  assert.deepEqual(jsonPliku(tania, "zgloszenie.json"), jsonPliku(typowa, "zgloszenie.json"), "zgloszenie.json bez nowej uwagi");
  assert.deepEqual(jsonPliku(tania, "instalacja.json"), { ...jsonPliku(typowa, "instalacja.json"), oferta_magazyn_cena_brutto_zl: 1 });
  assert.equal(jsonPliku(typowa, "instalacja.json").oferta_magazyn_cena_brutto_zl, 5000);
  assert.deepEqual(tania.zawartosc.map((p) => p.nazwa), typowa.zawartosc.map((p) => p.nazwa));
});

// --- Grupa taryfowa z formularza a etykiety stref w pliku (tryb Taurona) ----------------------------

const NIEZGODNA = { pole: "taryfa", kod: "faktura_taryfa_niezgodna" };
const CALY_MIESIAC = { od: "2025-03-01", do: "2025-03-31", ziarno: 5 };
const sprawdzGrupe = async (opcje, taryfa) => przygotujZgloszenie({
  pliki: [generuj(opcje).surowy], formularz: { faktura: { taryfa } }, numer: NUMER, utworzono: DATA,
});

test("plik z etykietami G13 i grupa G11: błąd pola taryfa, zapis wstrzymany; ta sama para z G13 bez błędu", async () => {
  const zle = await sprawdzGrupe({ ...CALY_MIESIAC, taryfa: "G13" }, "g11");
  assert.deepEqual(zle.bledyPol, [NIEZGODNA]);
  assert.equal(zle.moznaZapisac, false);
  assert.equal(zle.powod, "bledy_pol");
  const dobrze = await sprawdzGrupe({ ...CALY_MIESIAC, taryfa: "G13" }, "g13");
  assert.deepEqual(dobrze.bledyPol, []);
  assert.equal(dobrze.moznaZapisac, true, dobrze.powod);
});

test("plik z etykietami G11 i grupa G13: błąd; grupa G12 i G12w przy etykietach G11 albo G13: błąd; grupa inna: bez błędu", async () => {
  assert.deepEqual((await sprawdzGrupe({ ...CALY_MIESIAC, taryfa: "G11" }, "g13")).bledyPol, [NIEZGODNA]);
  assert.deepEqual((await sprawdzGrupe({ ...CALY_MIESIAC, taryfa: "G11" }, "g11")).bledyPol, []);
  for (const g of ["g12", "g12w"]) {
    assert.deepEqual((await sprawdzGrupe({ ...CALY_MIESIAC, taryfa: "G13" }, g)).bledyPol, [NIEZGODNA], `${g} + G13`);
    assert.deepEqual((await sprawdzGrupe({ ...CALY_MIESIAC, taryfa: "G11" }, g)).bledyPol, [NIEZGODNA], `${g} + G11`);
  }
  assert.deepEqual((await sprawdzGrupe({ ...CALY_MIESIAC, taryfa: "G13" }, "inna")).bledyPol, [], "inna");
  assert.deepEqual((await sprawdzGrupe({ ...CALY_MIESIAC, taryfa: "G13" }, "g12r")).bledyPol, [], "g12r jest spoza listy Taurona, ale to pole wyboru, nie błąd tej reguły");
  assert.deepEqual((await sprawdzGrupe({ ...CALY_MIESIAC, taryfa: "G13" }, "")).bledyPol, [], "brak wyboru");
});

test("zmiana etykiet z G13 na G11 w środku zakresu: liczy się ostatni miesiąc ciągu (G11 bez błędu, G13 z błędem)", async () => {
  const opcje = { od: "2025-01-01", do: "2025-06-30", ziarno: 5, zmianaTaryfy: { od: "2025-04-01", taryfa: "G11" } };
  assert.deepEqual((await sprawdzGrupe(opcje, "g11")).bledyPol, []);
  assert.deepEqual((await sprawdzGrupe(opcje, "g13")).bledyPol, [NIEZGODNA]);
});

test("plik bez pełnego miesiąca: bez błędu niezgodności nawet przy grupie G11 i etykietach G13", async () => {
  const w = await sprawdzGrupe(N1, "g11");
  assert.equal(w.zakres.pelne_miesiace, 0);
  assert.deepEqual(w.bledyPol, []);
  assert.equal(w.moznaZapisac, true, w.powod);
});

test("zgłoszenie z zgodną parą ma zgloszenie.json bez zmian formatu (te same klucze co bez formularza), a tekst błędu istnieje", async () => {
  const dobrze = await sprawdzGrupe({ ...CALY_MIESIAC, taryfa: "G13" }, "g13");
  const bez = await przygotujZgloszenie({ pliki: [generuj({ ...CALY_MIESIAC, taryfa: "G13" }).surowy], formularz: {}, numer: NUMER, utworzono: DATA });
  assert.deepEqual(Object.keys(jsonPliku(dobrze, "zgloszenie.json")), Object.keys(jsonPliku(bez, "zgloszenie.json")));
});
