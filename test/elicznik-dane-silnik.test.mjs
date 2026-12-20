// Plik z przycisku „Pobierz dane” w eLiczniku (układ `elicznik_dane`) ma import w silniku raportu, więc zgłoszenie
// z nim dostaje te same teksty zakresu, blokady i kontrolę grupy taryfowej co zgłoszenie z raportem godzinowym.
// W pliku strefy to oznaczenia T1, T2, T3; do zakresu i do kontroli grupy narzędzie zamienia je na nazwy z raportu
// godzinowego, a sam plik w zgłoszeniu zostaje bez zmian. Dane tylko z generatora.

import { test } from "node:test";
import assert from "node:assert/strict";

import { zamienEtykietyStref } from "../app/lib/etykiety-stref.js";
import { jedenKierunekEnergii, przygotujZestaw, stanZakresu, wstawkiZakresu, zestawNieznanegoUkladu, zestawZImportemWSilniku } from "../app/lib/ogolny-zestaw.js";
import { zlozZgloszenieDoWyslania, zlozZgloszenieZestawu } from "../app/lib/zgloszenie-ogolny.js";
import { tekst } from "../app/lib/odmiana.js";
import { TEKSTY } from "../app/teksty.js";
import { generujElicznikDane, generujEneaPortal, generujPgeEbok, generujTabele, ukladNieznany, zapiszXlsx } from "../narzedzia/generator.mjs";

const NUMER = "K7M3-Q9TX";
const DATA = "2026-12-01";
const OPCJE = { numer: NUMER, utworzono: DATA, potwierdzenie: true };

const G13 = ["Reszta dnia", "Szczyt popołudniowy", "Szczyt przedpołudniowy"];
// Plik z oznaczeniami T1–T3 jak w pliku z eLicznika.
const plik = (od, doDnia, taryfa = "G13") => generujElicznikDane({ od, do: doDnia, taryfa, oznaczenia: "T" });
const bajty = (od, doDnia, taryfa) => plik(od, doDnia, taryfa).bajty;
const jsonPliku = (w, nazwa) => JSON.parse(new TextDecoder().decode(w.zawartosc.find((p) => p.nazwa === nazwa).bajty));

const wiersz = (rok, miesiac, dzien, strefa) => ({ doba: { rok, miesiac, dzien }, strefa });

// --- Zamiana etykiet: czysta funkcja ------------------------------------------------------------------------------

test("zamienEtykietyStref: doba z T3 dostaje nazwy G13, miesiąc z samym T1 „Cała doba”, reszta bez zmian", () => {
  // Doba z T3 (T1, T2 i T3 albo sama T3 w weekend).
  assert.deepEqual(
    zamienEtykietyStref([wiersz(2026, 11, 1, "T1"), wiersz(2026, 11, 1, "T2"), wiersz(2026, 11, 1, "T3"), wiersz(2026, 11, 7, "T3")]),
    ["Szczyt przedpołudniowy", "Szczyt popołudniowy", "Reszta dnia", "Reszta dnia"],
  );
  // Miesiąc z samym T1.
  assert.deepEqual(zamienEtykietyStref([wiersz(2026, 11, 1, "T1"), wiersz(2026, 11, 2, "T1")]), ["Cała doba", "Cała doba"]);
  // Miesiąc z T1 i T2 (grupa dwustrefowa): bez zmian.
  assert.deepEqual(zamienEtykietyStref([wiersz(2026, 11, 1, "T1"), wiersz(2026, 11, 1, "T2")]), ["T1", "T2"]);
  // Doba z samym T1 w miesiącu, w którym inna doba ma T3: T1 zostaje (miesiąc nie jest „samym T1”).
  assert.deepEqual(
    zamienEtykietyStref([wiersz(2026, 11, 1, "T1"), wiersz(2026, 11, 2, "T1"), wiersz(2026, 11, 2, "T3")]),
    ["T1", "Szczyt przedpołudniowy", "Reszta dnia"],
  );
  // Każdy miesiąc osobno: jeden z samym T1, drugi z T1 i T2.
  assert.deepEqual(
    zamienEtykietyStref([wiersz(2026, 10, 5, "T1"), wiersz(2026, 11, 5, "T1"), wiersz(2026, 11, 5, "T2")]),
    ["Cała doba", "T1", "T2"],
  );
  // Inne etykiety (nazwy jak w raporcie godzinowym) bez zmian, także w dobie z T3.
  assert.deepEqual(
    zamienEtykietyStref([wiersz(2026, 11, 1, "Cała doba"), wiersz(2026, 11, 2, "Reszta dnia"), wiersz(2026, 11, 2, "T3")]),
    ["Cała doba", "Reszta dnia", "Reszta dnia"],
  );
  assert.deepEqual(zamienEtykietyStref([]), []);
  // Wejście zostaje nietknięte.
  const we = [wiersz(2026, 11, 1, "T1")];
  zamienEtykietyStref(we);
  assert.equal(we[0].strefa, "T1");
});

// --- Układ z importem w silniku ------------------------------------------------------------------------------------

test("zestawZImportemWSilniku: elicznik_dane tak, nieznany nie", async () => {
  const elicznik = await przygotujZestaw([bajty("2026-11-01", "2026-11-30")]);
  assert.equal(elicznik.uklad, "elicznik_dane");
  assert.equal(zestawZImportemWSilniku(elicznik), true);
  const mala = ukladNieznany({ od: "2026-11-01", do: "2026-11-30" });
  const nieznany = await przygotujZestaw([generujTabele({ naglowki: mala.naglowki, wiersze: mala.wiersze })], { operator: "inny" });
  assert.equal(nieznany.uklad, "nieznany");
  assert.equal(zestawZImportemWSilniku(nieznany), false);
});

// Jeden warunek dla wszystkich tekstów, które przy pliku w nieznanym układzie nie obiecują raportu (krok 5 i 6, ekran po wysłaniu).
test("zestawNieznanegoUkladu: prawda tylko w trybie ogólnym przy układzie bez importu w silniku", async () => {
  const elicznik = await przygotujZestaw([bajty("2026-11-01", "2026-11-30")]);
  const mala = ukladNieznany({ od: "2026-11-01", do: "2026-11-30" });
  const nieznany = await przygotujZestaw([generujTabele({ naglowki: mala.naglowki, wiersze: mala.wiersze })], { operator: "inny" });
  assert.equal(zestawNieznanegoUkladu(nieznany), true);
  assert.equal(zestawNieznanegoUkladu(elicznik), false, "elicznik_dane");
  assert.equal(zestawNieznanegoUkladu({ tryb: "ogolny", uklad: "pge_ebok" }), false, "pge_ebok");
  assert.equal(zestawNieznanegoUkladu({ tryb: "ogolny", uklad: "enea_portal" }), false, "enea_portal");
  assert.equal(zestawNieznanegoUkladu({ tryb: "ogolny", uklad: "nieznany" }), true);
  assert.equal(zestawNieznanegoUkladu({ tryb: "tauron", uklad: null }), false, "tryb Taurona");
  assert.equal(zestawNieznanegoUkladu(await przygotujZestaw([])), false, "pusty zestaw");
  assert.equal(zestawNieznanegoUkladu(null), false, "brak zestawu");
  assert.equal(zestawNieznanegoUkladu(undefined), false, "brak zestawu");
  // Układ nieznany nie ma stanu zakresu, więc „bez raportu” i nieznany układ nigdy nie są prawdziwe naraz.
  assert.equal(stanZakresu(nieznany, nieznany.zakres), null);
});

test("zakres 12, 8, 3 i 0 pełnych miesięcy z pliku „Pobierz dane”: zakres_raport, zakres_wstepny, zakres_za_krotki i zakres_brak", async () => {
  const przypadki = [
    ["2025-11-01", "2026-10-31", "zakres_raport", "Dane obejmują 12 pełnych miesięcy z rzędu, od listopada 2025 r. do października 2026 r."],
    ["2026-03-01", "2026-10-31", "zakres_wstepny", "Dane obejmują 8 pełnych miesięcy z rzędu"],
    ["2026-08-01", "2026-10-31", "zakres_za_krotki", "Dane obejmują tylko 3 pełne miesiące z rzędu"],
    ["2026-10-01", "2026-10-10", "zakres_brak", TEKSTY.zakres_brak],
  ];
  for (const [od, doDnia, klucz, poczatek] of przypadki) {
    const zestaw = await przygotujZestaw([bajty(od, doDnia, "G11")]);
    assert.equal(zestaw.uklad, "elicznik_dane", od);
    assert.equal(zestaw.zakresKlucz, klucz, od);
    const tresc = tekst(TEKSTY, zestaw.zakresKlucz, wstawkiZakresu(zestaw.zakres, TEKSTY.miesiace_dopelniacz));
    assert.ok(tresc.startsWith(poczatek), `${od}: ${tresc}`);
    assert.equal(tresc.includes("{"), false, od);
    assert.equal(stanZakresu(zestaw, zestaw.zakres), { zakres_raport: "raport", zakres_wstepny: "raport", zakres_za_krotki: "bez_raportu", zakres_brak: "brak" }[klucz], od);
  }
});

// Plik „Pobierz dane” po odfiltrowaniu wierszy: zostają nagłówek i wiersze, dla których `zostaw(linia)` jest prawdą.
const filtruj = (e, zostaw) => {
  const linie = e.tekst.split("\n");
  return new TextEncoder().encode(`${[linie[0], ...linie.slice(1).filter((l) => l !== "" && zostaw(l))].join("\n")}\n`);
};
const samaPobrana = (e) => filtruj(e, (l) => l.includes("pobrana po"));
const samaOddana = (e) => filtruj(e, (l) => l.includes("oddana po"));
const KLUCZ_BRAK_SERII = "blad_brak_serii_dane";

test("plik „Pobierz dane” z jedną serią (sam pobór, samo oddanie) jest odrzucony z blad_brak_serii_dane i nie ustala trybu ani układu", async () => {
  const e = plik("2026-11-01", "2026-11-30");
  for (const [nazwa, bajtyPliku] of [["sam pobór", samaPobrana(e)], ["samo oddanie", samaOddana(e)]]) {
    const zestaw = await przygotujZestaw([bajtyPliku]);
    assert.deepEqual([zestaw.pliki[0].stan, zestaw.pliki[0].kod, zestaw.pliki[0].klucz], ["odrzucony", KLUCZ_BRAK_SERII, KLUCZ_BRAK_SERII], nazwa);
    assert.equal(zestaw.tryb, null, nazwa);
    assert.equal(zestaw.uklad, null, nazwa);
    assert.equal(zestawZImportemWSilniku(zestaw), false, nazwa);
    const w = zlozZgloszenieDoWyslania({ zestaw, formularz: {}, ...OPCJE });
    assert.equal(w.moznaZapisac, false, nazwa);
  }
});

// Ten sam układ zapisany jako arkusz XLSX (każda komórka tekstem): linie pliku bez końcowego średnika, pola w kolumnach.
const jakoArkusz = (bajtyCsv) => {
  const linie = new TextDecoder().decode(bajtyCsv).split("\n").filter((l) => l !== "");
  const wiersze = linie.map((l) => ({ komorki: l.replace(/;$/, "").split(";").map((t, i) => ({ kolumna: i + 1, tekst: t })) }));
  return zapiszXlsx({ arkusze: [{ nazwa: "Dane", wiersze }] });
};

test("arkusz XLSX w układzie „Pobierz dane” z jedną serią (sam pobór, samo oddanie) jest odrzucony z blad_brak_serii_dane, a z obiema seriami przyjęty", async () => {
  const e = plik("2026-11-01", "2026-11-30");
  for (const [nazwa, csv] of [["sam pobór", samaPobrana(e)], ["samo oddanie", samaOddana(e)]]) {
    const zestaw = await przygotujZestaw([await jakoArkusz(csv)]);
    assert.deepEqual([zestaw.pliki[0].stan, zestaw.pliki[0].kod, zestaw.pliki[0].klucz], ["odrzucony", KLUCZ_BRAK_SERII, KLUCZ_BRAK_SERII], nazwa);
    assert.equal(zestaw.tryb, null, nazwa);
    assert.equal(zestaw.uklad, null, nazwa);
  }
  const zestaw = await przygotujZestaw([await jakoArkusz(e.bajty)]);
  assert.equal(zestaw.pliki[0].stan, "przyjety");
  assert.equal(zestaw.tryb, "ogolny");
  assert.equal(zestaw.uklad, "elicznik_dane");
});

test("dwa pliki „Pobierz dane”, jeden z samym poborem, drugi z samym oddaniem: oba odrzucone, zapisu nie ma (nie ma zakresu 12 miesięcy z obietnicą raportu)", async () => {
  const e = plik("2025-11-01", "2026-10-31", "G11");
  const zestaw = await przygotujZestaw([samaPobrana(e), samaOddana(e)]);
  assert.deepEqual(zestaw.pliki.map((p) => [p.stan, p.kod]), [["odrzucony", KLUCZ_BRAK_SERII], ["odrzucony", KLUCZ_BRAK_SERII]]);
  assert.equal(zestaw.przyjete.length, 0);
  assert.equal(zestaw.zakres, null);
  assert.equal(zestaw.zakresKlucz, null);
  const w = zlozZgloszenieDoWyslania({ zestaw, formularz: { faktura: { taryfa: "g11" } }, ...OPCJE });
  assert.equal(w.moznaZapisac, false);
});

test("plik z jedną serią obok dobrego pliku: odrzucony, a dobry zostaje i ustala tryb i układ, także gdy odrzucony stoi pierwszy", async () => {
  const dobry = plik("2026-11-01", "2026-11-30");
  const zly = samaPobrana(plik("2026-10-01", "2026-10-31"));
  for (const pliki of [[zly, dobry.bajty], [dobry.bajty, zly]]) {
    const zestaw = await przygotujZestaw(pliki);
    const stany = zestaw.pliki.map((p) => [p.stan, p.kod]);
    assert.deepEqual(stany.map(([stan]) => stan).sort(), ["odrzucony", "przyjety"]);
    assert.deepEqual(stany.filter(([stan]) => stan === "odrzucony"), [["odrzucony", KLUCZ_BRAK_SERII]]);
    assert.equal(zestaw.tryb, "ogolny");
    assert.equal(zestaw.uklad, "elicznik_dane");
    assert.equal(zestaw.przyjete.length, 1);
    assert.equal(zestaw.zakres.pelne_miesiace, 1, "zakres tylko z dobrego pliku");
  }
});

test("jeden kierunek energii w pliku „Pobierz dane” nadal blokuje, gdy obie serie są w rozłącznych dobach: jedenKierunekEnergii, powód brak_kierunku", async () => {
  const e = plik("2026-11-01", "2026-11-30");
  // Pobór tylko w dobach od 1 do 15 listopada, oddanie tylko od 16: obie serie są w pliku, ale żadna doba nie ma obu.
  const wDniu = (l) => Number(l.slice(8, 10));
  const rozlaczne = filtruj(e, (l) => (l.includes("pobrana po") ? wDniu(l) <= 15 : wDniu(l) >= 16));
  const zestaw = await przygotujZestaw([rozlaczne]);
  assert.equal(zestaw.pliki[0].stan, "przyjety");
  assert.equal(zestaw.uklad, "elicznik_dane");
  assert.equal(zestaw.zakres, null);
  assert.equal(zestaw.zakresKlucz, "ogolny_zakres_kierunek");
  assert.equal(jedenKierunekEnergii(zestaw), true);
  const w = zlozZgloszenieDoWyslania({ zestaw, formularz: {}, ...OPCJE });
  assert.equal(w.moznaZapisac, false);
  assert.equal(w.powod, "brak_kierunku");
  assert.equal(jedenKierunekEnergii(await przygotujZestaw([e.bajty])), false);
  const pge = await przygotujZestaw([generujPgeEbok({ od: "2026-11-01", do: "2026-11-30", kierunki: ["pobrana"] }).bajty]);
  assert.equal(jedenKierunekEnergii(pge), true);
});

test("system opustów przy 1–5 pełnych miesiącach z pliku „Pobierz dane”: blokada opusty_za_krotko i stan bez raportu", async () => {
  const zestaw = await przygotujZestaw([bajty("2026-10-01", "2026-10-31")]);
  const opusty = zlozZgloszenieDoWyslania({ zestaw, formularz: { faktura: { system_rozliczenia: "opusty" } }, ...OPCJE });
  assert.equal(opusty.bezRaportu, true);
  assert.equal(opusty.moznaZapisac, false);
  assert.equal(opusty.powod, "opusty_za_krotko");
  const brak = zlozZgloszenieDoWyslania({ zestaw: await przygotujZestaw([bajty("2026-10-01", "2026-10-10")]), formularz: {}, ...OPCJE });
  assert.equal(brak.powod, "brak_zakresu");
});

// --- Etykiety stref po zamianie T1–T3 -----------------------------------------------------------------------------

test("zakres z plików z T1–T3: etykiety ostatniego miesiąca ciągu to nazwy z raportu godzinowego, a plik w ZIP-ie zostaje z T1–T3", async () => {
  const g13 = plik("2026-11-01", "2026-11-30");
  const zestaw = await przygotujZestaw([g13.bajty]);
  assert.deepEqual(zestaw.analiza.etykietyCiagu, G13);
  // Plik wyjściowy to plik wejściowy bez kolumny technicznej (średnik na końcu), z oznaczeniami T1–T3.
  const oczekiwany = g13.tekst.split("\n").slice(0, -1).map((l) => `${l.replace(/;$/, "")}\n`).join("");
  assert.equal(zestaw.przyjete[0].wyjscie.tekst, oczekiwany);
  assert.ok(oczekiwany.includes(";T3;") && oczekiwany.includes(";T1;") && !oczekiwany.includes("Reszta dnia"));
  const w = zlozZgloszenieZestawu({ zestaw, formularz: {}, ...OPCJE });
  const wZip = w.zawartosc.find((p) => p.nazwa === "pomiary_1.csv").bajty;
  assert.deepEqual(wZip, new TextEncoder().encode(oczekiwany));
  assert.deepEqual(Object.keys(jsonPliku(w, "zgloszenie.json")).includes("etykiety"), false);
  // Ten sam plik z nazwami stref zamiast T1–T3 daje te same etykiety.
  const nazwy = await przygotujZestaw([generujElicznikDane({ od: "2026-11-01", do: "2026-11-30", taryfa: "G13" }).bajty]);
  assert.deepEqual(nazwy.analiza.etykietyCiagu, G13);
  // G11 (samo T1): „Cała doba”; G12 (T1 i T2): bez zmian.
  assert.deepEqual((await przygotujZestaw([bajty("2026-11-01", "2026-11-30", "G11")])).analiza.etykietyCiagu, ["Cała doba"]);
  assert.deepEqual((await przygotujZestaw([bajty("2026-11-01", "2026-11-30", "G12")])).analiza.etykietyCiagu, ["T1", "T2"]);
});

test("ciąg miesięcy z plików z T1–T3: zmiana z G11 na G13 w środku miesiąca przerywa ciąg, ciąg zaczyna się od następnego miesiąca", async () => {
  // Październik ma samo T1 (po zamianie „Cała doba”), listopad G11 do 15. i G13 od 16., grudzień G13. Bez zamiany etykiet
  // listopad i grudzień miałyby ten sam zbiór T1, T2, T3, więc ciąg liczyłby dwa miesiące. Po zamianie doby G13 mają nazwy,
  // a doby G11 z listopada zostają T1 (miesiąc nie jest samym T1): listopad ma T1 i trzy nazwy G13, grudzień same trzy nazwy,
  // więc ciąg zaczyna się od grudnia.
  const pliki = [
    bajty("2026-10-01", "2026-10-31", "G11"),
    bajty("2026-11-01", "2026-11-15", "G11"),
    bajty("2026-11-16", "2026-11-30", "G13"),
    bajty("2026-12-01", "2026-12-31", "G13"),
  ];
  const zestaw = await przygotujZestaw(pliki);
  assert.equal(zestaw.zakres.pelne_miesiace, 3);
  assert.deepEqual([zestaw.zakres.ciag_od, zestaw.zakres.ciag_do, zestaw.zakres.ciag_miesiace], ["2026-12", "2026-12", 1]);
  assert.ok(zestaw.uwagi.some((u) => u.kod === "ZAKRES_TARYFA"));
  assert.deepEqual(zestaw.analiza.etykietyCiagu, G13);
  // To samo w jednym pliku: dwie części jednego pliku (G11 do 15. listopada, G13 od 16.) sklejone pod jednym nagłówkiem.
  const czesc1 = generujElicznikDane({ od: "2026-10-01", do: "2026-11-15", taryfa: "G11", oznaczenia: "T" }).tekst;
  const czesc2 = generujElicznikDane({ od: "2026-11-16", do: "2026-12-31", taryfa: "G13", oznaczenia: "T" }).tekst;
  const jeden = await przygotujZestaw([new TextEncoder().encode(czesc1 + czesc2.split("\n").slice(1).join("\n"))]);
  assert.equal(jeden.przyjete.length, 1);
  assert.equal(jeden.zakres.pelne_miesiace, 3);
  assert.deepEqual([jeden.zakres.ciag_od, jeden.zakres.ciag_do, jeden.zakres.ciag_miesiace], ["2026-12", "2026-12", 1]);
  assert.ok(jeden.uwagi.some((u) => u.kod === "ZAKRES_TARYFA"));
});

test("ciąg miesięcy z plików z T1–T3: miesiące z samym T1 tworzą jeden ciąg, miesiąc G13 po nich go przerywa", async () => {
  const g11 = await przygotujZestaw([bajty("2026-09-01", "2026-10-31", "G11")]);
  assert.deepEqual([g11.zakres.ciag_od, g11.zakres.ciag_miesiace], ["2026-09", 2]);
  const zmiana = await przygotujZestaw([bajty("2026-09-01", "2026-10-31", "G11"), bajty("2026-11-01", "2026-11-30", "G13")]);
  assert.deepEqual([zmiana.zakres.ciag_od, zmiana.zakres.ciag_miesiace], ["2026-11", 1]);
  // Miesiące z T1 i T2 (G12) tworzą jeden ciąg.
  const g12 = await przygotujZestaw([bajty("2026-09-01", "2026-11-30", "G12")]);
  assert.deepEqual([g12.zakres.ciag_od, g12.zakres.ciag_miesiace], ["2026-09", 3]);
});

// --- Grupa taryfowa a strefy w pliku ------------------------------------------------------------------------------

const bledyTaryfy = (zestaw, taryfa) => zlozZgloszenieZestawu({ zestaw, formularz: { faktura: { taryfa } }, ...OPCJE }).bledyPol.filter((b) => b.pole === "taryfa");
const NIEZGODNA = [{ pole: "taryfa", kod: "faktura_taryfa_niezgodna" }];

test("grupa taryfowa a plik „Pobierz dane”: G13 z g13 bez błędu, z g11, g12 i g12w błąd", async () => {
  const zestaw = await przygotujZestaw([bajty("2026-11-01", "2026-11-30", "G13")]);
  assert.deepEqual(bledyTaryfy(zestaw, "g13"), []);
  for (const grupa of ["g11", "g12", "g12w"]) assert.deepEqual(bledyTaryfy(zestaw, grupa), NIEZGODNA, grupa);
});

test("grupa taryfowa a plik „Pobierz dane”: samo T1 z g11 bez błędu, z g13 i g12 błąd", async () => {
  const zestaw = await przygotujZestaw([bajty("2026-11-01", "2026-11-30", "G11")]);
  assert.deepEqual(bledyTaryfy(zestaw, "g11"), []);
  for (const grupa of ["g13", "g12"]) assert.deepEqual(bledyTaryfy(zestaw, grupa), NIEZGODNA, grupa);
});

test("grupa taryfowa a plik „Pobierz dane”: T1 i T2 z g12 bez błędu, z g11 i g13 błąd; grupy bez kontroli bez błędu", async () => {
  const zestaw = await przygotujZestaw([bajty("2026-11-01", "2026-11-30", "G12")]);
  assert.deepEqual(bledyTaryfy(zestaw, "g12"), []);
  assert.deepEqual(bledyTaryfy(zestaw, "g12w"), []);
  for (const grupa of ["g11", "g13"]) assert.deepEqual(bledyTaryfy(zestaw, grupa), NIEZGODNA, grupa);
  for (const grupa of ["inna", "g12n", "g12r", "g12as", ""]) assert.deepEqual(bledyTaryfy(zestaw, grupa), [], grupa);
});

test("grupa taryfowa a plik „Pobierz dane”: niezgodność wstrzymuje zapis, a bez pełnego miesiąca błędu nie ma", async () => {
  const zestaw = await przygotujZestaw([bajty("2026-11-01", "2026-11-30", "G13")]);
  const w = zlozZgloszenieDoWyslania({ zestaw, formularz: { faktura: { taryfa: "g11" } }, ...OPCJE });
  assert.equal(w.moznaZapisac, false);
  assert.equal(w.powod, "bledy_pol");
  const krotki = await przygotujZestaw([bajty("2026-11-01", "2026-11-10", "G13")]);
  assert.equal(krotki.analiza.etykietyCiagu, null);
  assert.deepEqual(bledyTaryfy(krotki, "g11"), []);
});

test("grupa taryfowa a pliki bez etykiet stref: PGE i plik z nieznanym układem bez kontroli", async () => {
  const pge = await przygotujZestaw([generujPgeEbok({ od: "2026-11-01", do: "2026-11-30" }).bajty]);
  assert.equal(pge.uklad, "pge_ebok");
  for (const grupa of ["g11", "g12", "g13"]) assert.deepEqual(bledyTaryfy(pge, grupa), [], grupa);
  const mala = ukladNieznany({ od: "2026-11-01", do: "2026-11-30" });
  const nieznany = await przygotujZestaw([generujTabele({ naglowki: mala.naglowki, wiersze: mala.wiersze })], { operator: "tauron_dystrybucja" });
  assert.equal(nieznany.uklad, "nieznany");
  assert.equal(nieznany.zakres.pelne_miesiace, 1);
  for (const grupa of ["g11", "g12", "g12w", "g13"]) assert.deepEqual(bledyTaryfy(nieznany, grupa), [], `nieznany ${grupa}`);
});

test("analiza zestawu: etykietyCiagu to null dla układów bez etykiet stref (PGE, Enea, nieznany, brak ciągu), a dla „Pobierz dane” zbiór nazw", async () => {
  const mala = ukladNieznany({ od: "2026-11-01", do: "2026-11-30" });
  const nieznany = await przygotujZestaw([generujTabele({ naglowki: mala.naglowki, wiersze: mala.wiersze })], { operator: "inny" });
  const enea = await przygotujZestaw([(await generujEneaPortal({ od: "2026-11-01", do: "2026-11-30" })).xlsx]);
  const pge = await przygotujZestaw([generujPgeEbok({ od: "2026-11-01", do: "2026-11-30" }).bajty]);
  for (const [uklad, zestaw] of [["nieznany", nieznany], ["enea_portal", enea], ["pge_ebok", pge]]) {
    assert.equal(zestaw.uklad, uklad);
    assert.equal(zestaw.zakres.pelne_miesiace, 1, `${uklad}: jest pełny miesiąc, a etykiet nie ma`);
    assert.equal(zestaw.analiza.etykietyCiagu, null, uklad);
  }
  const bezCiagu = await przygotujZestaw([bajty("2026-11-01", "2026-11-10")]);
  assert.equal(bezCiagu.analiza.etykietyCiagu, null);
  assert.deepEqual((await przygotujZestaw([bajty("2026-11-01", "2026-11-30")])).analiza.etykietyCiagu, G13);
});

test("plik „Pobierz dane” w postaci surowej: w ZIP-ie nagłówek i każdy wiersz co do znaku bez końcowego „; ”, bez ostatniej linii ze spacją", async () => {
  const e = generujElicznikDane({ od: "2025-12-01", do: "2025-12-31", taryfa: "G13", oznaczenia: "T", postac: "surowa" });
  const zestaw = await przygotujZestaw([e.bajty]);
  assert.equal(zestaw.uklad, "elicznik_dane");
  assert.equal(zestaw.zakres.pelne_miesiace, 1);
  const w = zlozZgloszenieZestawu({ zestaw, formularz: {}, ...OPCJE });
  const csv = new TextDecoder().decode(w.zawartosc.find((p) => p.nazwa === "pomiary_1.csv").bajty);
  const wZip = csv.split("\n");
  const wejscie = e.tekst.split("\n");
  assert.equal(wejscie.pop(), " ", "ostatnia linia wejścia to sama spacja");
  assert.equal(wZip.pop(), "", "plik w ZIP-ie kończy się końcem linii, bez linii ze spacją");
  assert.equal(wZip[0], "Data; Strefa; Wartość ;Rodzaj;Status");
  assert.equal(wZip.length, wejscie.length);
  wejscie.forEach((linia, i) => {
    if (i === 0) return;
    assert.ok(linia.endsWith("; "), `wejście, wiersz ${i}`);
    assert.equal(wZip[i], linia.slice(0, -2), `ZIP, wiersz ${i}`);
  });
  assert.match(wZip[1], /^2025-12-01 1:00;T3;\d,\d{3};pobrana po zbilansowaniu \[kWh\]; licznik$/);
});
