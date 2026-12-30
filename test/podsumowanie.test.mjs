// Podsumowanie zgłoszenia w kroku 5 („Twoje odpowiedzi”). Dane to pliki JSON takie, jakie trafiają do ZIP-a:
// czytajFormularz i plikiFormularza, zapis doJson i odczyt z bajtów. Wszystkie wartości są zmyślone.

import { test } from "node:test";
import assert from "node:assert/strict";

import { TEKSTY } from "../app/teksty.js";
import { czytajFormularz } from "../app/lib/formularz.js";
import { plikiFormularza } from "../app/lib/zgloszenie.js";
import { doJson } from "../app/lib/json.js";
import { podsumowanie, kluczWstepu } from "../app/lib/podsumowanie.js";

const BRAK = "brak odpowiedzi";
const zPliku = (obiekt) => (obiekt === null ? null : JSON.parse(new TextDecoder().decode(new TextEncoder().encode(doJson(obiekt)))));

function pliki({ faktura = {}, instalacja = {}, operator = "tauron_dystrybucja" } = {}) {
  const form = czytajFormularz({ faktura, instalacja }, { operator, dzisiaj: "2026-12-10" });
  assert.deepEqual(form.bledy, [], "dane testu są poprawne");
  const p = plikiFormularza(form);
  return { faktury: zPliku(p.faktury), instalacja: zPliku(p.instalacja) };
}

const ZGLOSZENIE = { tryb: "tauron", zakres: { ciag_od: "2025-10", ciag_do: "2026-09" } };

const zloz = (dane = {}, { zgloszenie = ZGLOSZENIE, bezRaportu = false } = {}) =>
  podsumowanie(TEKSTY, { zgloszenie, ...pliki(dane), bezRaportu });
const czesc = (wynik, krok) => wynik.find((c) => c.krok === krok);
const pary = (wynik, krok) => (czesc(wynik, krok)?.wiersze ?? []).map((w) => [w.etykieta, w.wartosc]);
const wartosci = (wynik, etykieta) => wynik.flatMap((c) => c.wiersze).filter((w) => w.etykieta === etykieta).map((w) => w.wartosc);
const braki = (wynik, krok) => czesc(wynik, krok).wiersze.filter((w) => w.brak).map((w) => w.etykieta);

const FAKTURA = {
  system_rozliczenia: "net_billing_rcem", sprzedawca: "tauron_sprzedaz", okres_miesiac: "2026-08", rodzaj_ceny: "stala",
  rodzaj_umowy: "oferta", taryfa: "g13", cena_energii_netto_zl_kwh: ["0,61", "1,0500", "0,455"],
  oplaty_stale_inne: [{ nazwa: "Opłata handlowa", kwota_zl_mies: "7,3" }], oplata_mocowa_zl_mies: "9,99",
};

test("teksty podsumowania co do znaku", () => {
  assert.equal(TEKSTY.podsumowanie_tytul, "Twoje odpowiedzi");
  assert.equal(TEKSTY.podsumowanie_wstep, "Sprawdź swoje odpowiedzi, a ceny i opłaty porównaj z fakturą. Jeśli coś się nie zgadza, wybierz „Popraw” przy tej części.");
  assert.equal(TEKSTY.podsumowanie_popraw, "Popraw");
  assert.equal(TEKSTY.podsumowanie_popraw_opis, "Popraw część „{czesc}”");
  assert.equal(TEKSTY.podsumowanie_brak, "brak odpowiedzi");
  assert.deepEqual(Object.values(TEKSTY.podsumowanie_pola), [
    "Operator sieci", "Okres danych", "Sprzedawca energii", "Miesiąc faktury", "Okres faktury", "Rodzaj faktury",
    "Rozliczenie energii oddanej", "Rodzaj ceny", "Cena z taryfy sprzedawcy", "Grupa taryfowa", "Cena netto",
    "Cena netto, {strefa}", "Średnia cena netto", "Opłata handlowa i inne opłaty sprzedawcy", "Opłata mocowa",
    "Opłata abonamentowa", "Stała przesyłowa", "Opłata przejściowa", "Moc instalacji", "Roczna produkcja",
    "Masz już magazyn energii", "Pojemność magazynu", "Magazyn działa od", "Oferta na magazyn", "Zmiany w okresie z plików",
  ]);
  assert.deepEqual(TEKSTY.podsumowanie_wartosci, {
    okres_faktury: "od {od} do {do}",
    okres_danych: "od {od} do {do} (pełne miesiące)",
    korekta: "faktura korygująca",
    cena: "{kwota} zł za 1 kWh",
    oplata: "{kwota} zł netto za miesiąc",
    oplata_nazwana: "{nazwa}: {kwota} zł netto za miesiąc",
    moc: "{moc} kWp",
    produkcja: "{produkcja} kWh, {okres}",
    pojemnosc: "{pojemnosc} kWh",
    oferta: "{pojemnosc} kWh za {cena} zł brutto",
    zmiana: "{zmiana}, {miesiac}",
    rozbudowa: "{zmiana}, {miesiac}, wcześniej {moc} kWp",
  });
});

test("cztery części z nazwami kroków; wiersze w kolejności, ceny stref z nazwami w kolejności z pliku", () => {
  const w = zloz({ faktura: FAKTURA, instalacja: { moc_pv_kwp: "6,5", magazyn: "nie", oferta_magazyn_pojemnosc_kwh: "10", oferta_magazyn_cena_brutto_zl: "24000" } });
  assert.deepEqual(w.map((c) => [c.krok, c.tytul]), [[1, "Plik z licznika"], [2, "Faktura"], [3, "Cena energii"], [4, "Dodatkowe dane"]]);
  assert.deepEqual(pary(w, 1), [["Operator sieci", "Tauron Dystrybucja"], ["Okres danych", "od października 2025 r. do września 2026 r. (pełne miesiące)"]]);
  assert.deepEqual(pary(w, 2), [["Sprzedawca energii", "Tauron Sprzedaż"], ["Miesiąc faktury", "sierpień 2026"], ["Rozliczenie energii oddanej", "net-billing, cena miesięczna (RCEm)"]]);
  assert.deepEqual(pary(w, 3), [
    ["Rodzaj ceny", "stała, ze stawką z cennika"],
    ["Cena z taryfy sprzedawcy", "nie, z oferty albo cennika sprzedawcy"],
    ["Grupa taryfowa", "G13"],
    ["Cena netto, szczyt przedpołudniowy", "0,61 zł za 1 kWh"],
    ["Cena netto, szczyt popołudniowy", "1,05 zł za 1 kWh"],
    ["Cena netto, pozostałe godziny doby", "0,455 zł za 1 kWh"],
    ["Opłata handlowa i inne opłaty sprzedawcy", "Opłata handlowa: 7,30 zł netto za miesiąc"],
    ["Opłata mocowa", "9,99 zł netto za miesiąc"],
  ]);
  assert.deepEqual(pary(w, 4), [["Moc instalacji", "6,5 kWp"], ["Masz już magazyn energii", "nie"], ["Oferta na magazyn", "10 kWh za 24\u00a0000 zł brutto"]]);
  assert.ok(w.every((c) => c.wiersze.every((r) => r.brak === false)));
});

test("wiersze stałe pokazują „brak odpowiedzi”, gdy klucza nie ma w pliku", () => {
  const w = podsumowanie(TEKSTY, { zgloszenie: { tryb: "ogolny" }, faktury: null, instalacja: null, bezRaportu: false });
  assert.deepEqual(braki(w, 1), ["Operator sieci"]);
  assert.deepEqual(pary(w, 1), [["Operator sieci", BRAK]], "bez zakresu nie ma wiersza okresu danych");
  assert.deepEqual(braki(w, 2), ["Sprzedawca energii", "Miesiąc faktury", "Rozliczenie energii oddanej"]);
  assert.deepEqual(braki(w, 3), ["Rodzaj ceny", "Grupa taryfowa", "Cena netto"]);
  assert.deepEqual(braki(w, 4), ["Moc instalacji", "Masz już magazyn energii", "Oferta na magazyn"]);
});

test("cena stała bez źródła: źródło i opłaty sprzedawcy to brak odpowiedzi; z taryfy opłat sprzedawcy nie ma", () => {
  const bez = zloz({ faktura: { ...FAKTURA, rodzaj_umowy: "", oplaty_stale_inne: [] } });
  assert.deepEqual(braki(bez, 3), ["Cena z taryfy sprzedawcy", "Opłata handlowa i inne opłaty sprzedawcy"]);
  const taryfa = zloz({ faktura: { ...FAKTURA, rodzaj_umowy: "taryfa_ure", oplaty_stale_inne: [] } });
  assert.deepEqual(wartosci(taryfa, "Cena z taryfy sprzedawcy"), ["tak, z taryfy"]);
  assert.deepEqual(wartosci(taryfa, "Opłata handlowa i inne opłaty sprzedawcy"), []);
  const taryfaZOplata = zloz({ faktura: { ...FAKTURA, rodzaj_umowy: "taryfa_ure" } });
  assert.equal(wartosci(taryfaZOplata, "Opłata handlowa i inne opłaty sprzedawcy").length, 1);
  const niewiem = zloz({ faktura: { ...FAKTURA, rodzaj_umowy: "nie_wiem", oplaty_stale_inne: [] } });
  assert.deepEqual(wartosci(niewiem, "Cena z taryfy sprzedawcy"), ["nie wiem"]);
});

test("Pstryk z ceną stałą: bez źródła ceny i bez stałego wiersza opłat sprzedawcy", () => {
  const w = zloz({ faktura: { system_rozliczenia: "net_billing_rce", sprzedawca: "pstryk", rodzaj_ceny: "stala", taryfa: "g11", cena_energii_netto_zl_kwh: "0,5" } });
  assert.deepEqual(wartosci(w, "Cena z taryfy sprzedawcy"), []);
  assert.deepEqual(wartosci(w, "Opłata handlowa i inne opłaty sprzedawcy"), []);
  assert.deepEqual(wartosci(w, "Cena netto"), ["0,50 zł za 1 kWh"]);
});

test("cena dynamiczna: „Średnia cena netto”, ujemna z minusem, bez źródła ceny", () => {
  const w = zloz({ faktura: { system_rozliczenia: "net_billing_rce", sprzedawca: "pstryk", rodzaj_ceny: "dynamiczna", taryfa: "g12", cena_energii_netto_zl_kwh: "-0,1234" } });
  assert.deepEqual(pary(w, 3), [["Rodzaj ceny", "dynamiczna, zmienia się co godzinę"], ["Grupa taryfowa", "G12"], ["Średnia cena netto", "-0,1234 zł za 1 kWh"]]);
});

test("okres faktury: pełny miesiąc słownie, inny okres datami; korekta; nazwy wpisane ręcznie", () => {
  const w = zloz({ faktura: { ...FAKTURA, okres_miesiac: "", okres_od: "2026-07-01", okres_do: "2026-08-31", rodzaj_faktury: "korekta", sprzedawca: "inny", sprzedawca_nazwa: "Firma Zmyślona", taryfa: "inna", taryfa_nazwa: "Grupa testowa", cena_energii_netto_zl_kwh: ["0,7", "0,6"] } });
  assert.deepEqual(wartosci(w, "Okres faktury"), ["od 1.07.2026 do 31.08.2026"]);
  assert.deepEqual(wartosci(w, "Miesiąc faktury"), []);
  assert.deepEqual(wartosci(w, "Rodzaj faktury"), ["faktura korygująca"]);
  assert.deepEqual(wartosci(w, "Sprzedawca energii"), ["Firma Zmyślona"]);
  assert.deepEqual(wartosci(w, "Grupa taryfowa"), ["Grupa testowa"]);
  assert.deepEqual(wartosci(w, "Cena netto, strefa 1"), ["0,70 zł za 1 kWh"]);
  assert.deepEqual(wartosci(w, "Cena netto, strefa 2"), ["0,60 zł za 1 kWh"]);
  const miesiac = zloz({ faktura: { ...FAKTURA, okres_miesiac: "", okres_od: "2024-02-01", okres_do: "2024-02-29" } });
  assert.deepEqual(wartosci(miesiac, "Miesiąc faktury"), ["luty 2024"]);
  const niepelny = zloz({ faktura: { ...FAKTURA, okres_miesiac: "", okres_od: "2026-02-01", okres_do: "2026-02-27" } });
  assert.deepEqual(wartosci(niepelny, "Okres faktury"), ["od 1.02.2026 do 27.02.2026"]);
});

test("nazwy stref zależą od operatora z pliku", () => {
  const w = zloz({ operator: "enea_operator", faktura: { ...FAKTURA, taryfa: "g12w", cena_energii_netto_zl_kwh: ["0,7", "0,6"] } });
  assert.deepEqual(wartosci(w, "Operator sieci"), ["Enea Operator"]);
  assert.deepEqual(wartosci(w, "Cena netto, strefa szczytowa"), ["0,70 zł za 1 kWh"]);
  assert.deepEqual(wartosci(w, "Cena netto, strefa pozaszczytowa"), ["0,60 zł za 1 kWh"]);
});

test("cztery pozostałe opłaty stałe tylko, gdy są w pliku; każda opłata sprzedawcy w osobnym wierszu", () => {
  const w = zloz({ faktura: { ...FAKTURA, oplata_mocowa_zl_mies: "", oplata_abonamentowa_zl_mies: "1,2", oplata_stala_sieciowa_zl_mies: "13", oplata_przejsciowa_zl_mies: "0,08", oplaty_stale_inne: [{ nazwa: "A", kwota_zl_mies: "1" }, { nazwa: "B", kwota_zl_mies: "2,5" }] } });
  assert.deepEqual(pary(w, 3).slice(6), [
    ["Opłata handlowa i inne opłaty sprzedawcy", "A: 1,00 zł netto za miesiąc"],
    ["Opłata handlowa i inne opłaty sprzedawcy", "B: 2,50 zł netto za miesiąc"],
    ["Opłata abonamentowa", "1,20 zł netto za miesiąc"],
    ["Stała przesyłowa", "13,00 zł netto za miesiąc"],
    ["Opłata przejściowa", "0,08 zł netto za miesiąc"],
  ]);
});

test("opusty: bez części „Cena energii”, w fakturze tylko sposób rozliczenia", () => {
  const w = zloz({ faktura: { system_rozliczenia: "opusty", sprzedawca: "enea", rodzaj_ceny: "stala" }, instalacja: { magazyn: "tak", magazyn_od: "2025-05", produkcja_roczna_kwh: "9 200", produkcja_okres: "2025", zmiany: [{ rodzaj: "pompa_ciepla", miesiac: "2026-03" }, { rodzaj: "rozbudowa_pv", miesiac: "2026-04", moc_przed_kwp: "3,25" }] } });
  assert.deepEqual(w.map((c) => c.krok), [1, 2, 4]);
  assert.deepEqual(pary(w, 2), [["Rozliczenie energii oddanej", "system opustów (net-metering)"]]);
  assert.deepEqual(pary(w, 4), [
    ["Moc instalacji", BRAK],
    ["Roczna produkcja", "9\u00a0200 kWh, rok 2025"],
    ["Masz już magazyn energii", "tak"],
    ["Pojemność magazynu", BRAK],
    ["Magazyn działa od", "maj 2025"],
    ["Zmiany w okresie z plików", "doszła pompa ciepła, marzec 2026"],
    ["Zmiany w okresie z plików", "rozbudowa instalacji fotowoltaicznej, kwiecień 2026, wcześniej 3,25 kWp"],
  ]);
});

test("magazyn „nie”, „nie wiem” i bez odpowiedzi to trzy różne wartości; magazyn „tak” z pojemnością", () => {
  const magazyn = (m) => wartosci(zloz({ faktura: FAKTURA, instalacja: { magazyn: m, moc_pv_kwp: "5" } }), "Masz już magazyn energii")[0];
  assert.deepEqual([magazyn("nie"), magazyn("nie_wiem"), magazyn("")], ["nie", "nie wiem", BRAK]);
  const tak = zloz({ instalacja: { magazyn: "tak", magazyn_pojemnosc_kwh: "7,5", produkcja_roczna_kwh: "100", produkcja_okres: "ostatnie_12_miesiecy" } });
  assert.deepEqual(wartosci(tak, "Pojemność magazynu"), ["7,5 kWh"]);
  assert.deepEqual(wartosci(tak, "Magazyn działa od"), [BRAK]);
  assert.deepEqual(wartosci(tak, "Oferta na magazyn"), []);
  assert.deepEqual(wartosci(tak, "Roczna produkcja"), ["100 kWh, ostatnie 12 miesięcy"]);
});

test("bez raportu: „Dodatkowe dane” mają tylko podane wartości, a bez nich części nie ma", () => {
  const w = zloz({ faktura: FAKTURA, instalacja: { moc_pv_kwp: "4" } }, { bezRaportu: true });
  assert.deepEqual(pary(w, 4), [["Moc instalacji", "4 kWp"]]);
  assert.deepEqual(zloz({ faktura: FAKTURA }, { bezRaportu: true }).map((c) => c.krok), [1, 2, 3]);
});

test("operator z opisu zgłoszenia, gdy nie ma faktury; „inny” w brzmieniu z kroku 1; bez zgłoszenia pusto", () => {
  const w = podsumowanie(TEKSTY, { zgloszenie: { tryb: "ogolny", operator: "inny" }, faktury: null, instalacja: null, bezRaportu: false });
  assert.deepEqual(wartosci(w, "Operator sieci"), ["inny albo nie wiem"]);
  assert.deepEqual(podsumowanie(TEKSTY, { zgloszenie: null, faktury: null, instalacja: null, bezRaportu: false }), []);
});

// Formularz nie przyjmuje w nazwach nawiasów ostrych, ale podsumowanie i tak niczego z tekstu nie usuwa ani nie
// zamienia: strona wstawia wartość tylko jako tekst.
test("nazwa opłaty ze znakami <b> zostaje w wartości bez zmian", () => {
  const faktury = { raport: { system_rozliczenia: "net_billing_rce", rodzaj_ceny: "stala", oplaty_stale_inne: [{ nazwa: "<b>x</b>", kwota_zl_mies: "1.00" }] } };
  const w = podsumowanie(TEKSTY, { zgloszenie: ZGLOSZENIE, faktury, instalacja: null, bezRaportu: false });
  assert.deepEqual(wartosci(w, "Opłata handlowa i inne opłaty sprzedawcy"), ["<b>x</b>: 1,00 zł netto za miesiąc"]);
});

test("Pstryk z ceną stałą: źródło ceny stoi tylko, gdy jest w pliku", () => {
  const faktura = { system_rozliczenia: "net_billing_rce", sprzedawca: "pstryk", rodzaj_ceny: "stala", rodzaj_umowy: "oferta", taryfa: "g11", cena_energii_netto_zl_kwh: "0,5" };
  assert.deepEqual(wartosci(zloz({ faktura }), "Cena z taryfy sprzedawcy"), [TEKSTY.opcje_rodzaj_umowy.oferta]);
  assert.deepEqual(wartosci(zloz({ faktura: { ...faktura, rodzaj_umowy: undefined } }), "Cena z taryfy sprzedawcy"), []);
});

test("roczna produkcja ma odstęp co trzy cyfry, jak cena oferty", () => {
  const w = zloz({ instalacja: { produkcja_roczna_kwh: "1234567", produkcja_okres: "2025" } });
  assert.deepEqual(wartosci(w, "Roczna produkcja"), ["1\u00a0234\u00a0567 kWh, rok 2025"]);
});

test("wstęp: przy opustach bez zdania o cenach i opłatach", () => {
  assert.equal(TEKSTY.podsumowanie_wstep_opusty, "Sprawdź swoje odpowiedzi. Jeśli coś się nie zgadza, wybierz „Popraw” przy tej części.");
  assert.equal(kluczWstepu(pliki({ faktura: { system_rozliczenia: "opusty" } }).faktury), "podsumowanie_wstep_opusty");
  assert.equal(kluczWstepu(pliki({ faktura: { system_rozliczenia: "net_billing_rce" } }).faktury), "podsumowanie_wstep");
  assert.equal(kluczWstepu(null), "podsumowanie_wstep");
});
