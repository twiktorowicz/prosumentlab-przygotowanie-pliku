// Zgłoszenia, z których nie sprawdzimy obliczeń: braki pól obowiązkowych z faktury, brak pełnego miesiąca
// i stan „bez raportu” (1–5 pełnych miesięcy). Obliczenia sprawdzamy, porównując wynik z fakturą za miesiąc
// z pliku, więc zgłoszenie bez danych z faktury albo bez pełnego miesiąca nic nie daje. Dane tylko z generatora.

import { test } from "node:test";
import assert from "node:assert/strict";

import { brakiKroku, POLA_KROKU_2, OBOWIAZKOWE_R } from "../app/lib/formularz.js";
import { bezPelnegoMiesiaca, bezRaportu, jedenKierunekEnergii, przygotujZestaw, stanZakresu, wstawkiZakresu, zlozZestawPlikow, odczytajPliki } from "../app/lib/ogolny-zestaw.js";
import { zlozZgloszenieDoWyslania } from "../app/lib/zgloszenie-ogolny.js";
import { tekst } from "../app/lib/odmiana.js";
import { TEKSTY } from "../app/teksty.js";
import { generuj, generujElicznikDane, generujEneaPortal, generujPgeEbok, ukladNieznany, generujTabele } from "../narzedzia/generator.mjs";

const NUMER = "K7M3-Q9TX";
const DATA = "2026-12-01";

// Komplet pól obowiązkowych (net-billing, cena stała w trzech strefach: tyle etykiet stref ma plik z generatora).
const FAKTURA = {
  system_rozliczenia: "net_billing_rce", sprzedawca: "tauron_sprzedaz", okres_od: "2026-10-01", okres_do: "2026-10-31",
  rodzaj_ceny: "stala", taryfa: "g13", cena_energii_netto_zl_kwh: ["0,51234", "0,61234", "0,41234"],
};
const KOMPLET = { faktura: FAKTURA };

const rok = (od, doDnia) => generuj({ od, do: doDnia, ziarno: 3 }).surowy;
const skladaj = async (pliki, formularz = KOMPLET, opcje = {}) => {
  const zestaw = await przygotujZestaw(pliki, opcje);
  return { zestaw, w: zlozZgloszenieDoWyslania({ zestaw, formularz, numer: NUMER, utworzono: DATA, potwierdzenie: true }) };
};

// --- Punkt 1: braki pól kroku ----------------------------------------------------------------------------------

test("brakiKroku: krok 2 dostaje pola kroku 2, krok 3 pola spoza kroku 2, pozostałe kroki nic, w kolejności listy", () => {
  const brakujace = ["system_rozliczenia", "sprzedawca", "sprzedawca_nazwa", "okres_od", "okres_do", "rodzaj_ceny", "taryfa", "taryfa_nazwa", "cena_energii_netto_zl_kwh"];
  assert.deepEqual(brakiKroku(brakujace, 2), ["system_rozliczenia", "sprzedawca", "sprzedawca_nazwa", "okres_od", "okres_do"]);
  assert.deepEqual(brakiKroku(brakujace, 3), ["rodzaj_ceny", "taryfa", "taryfa_nazwa", "cena_energii_netto_zl_kwh"]);
  for (const krok of [1, 4, 5, 6]) assert.deepEqual(brakiKroku(brakujace, krok), [], `krok ${krok}`);
  assert.deepEqual(brakiKroku([], 2), []);
  // Podział obejmuje wszystkie pola obowiązkowe: każde jest w kroku 2 albo w kroku 3.
  assert.deepEqual([...brakiKroku(OBOWIAZKOWE_R, 2), ...brakiKroku(OBOWIAZKOWE_R, 3)].sort(), [...OBOWIAZKOWE_R].sort());
  assert.ok(POLA_KROKU_2.includes("system_rozliczenia"));
});

test("zlozZgloszenieDoWyslania: braki pól z faktury wstrzymują zapis i wysyłkę w każdym trybie, powód brak_danych", async () => {
  const zbior = [
    ["tauron", [rok("2026-10-01", "2026-10-31")], {}],
    ["pge_ebok", [generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" }).bajty], {}],
    ["elicznik_dane", [generujElicznikDane({ od: "2026-10-01", do: "2026-10-31" }).bajty], {}],
    ["nieznany", (() => { const u = ukladNieznany({ od: "2026-10-01", do: "2026-10-05" }); return [generujTabele({ naglowki: u.naglowki, wiersze: u.wiersze })]; })(), { operator: "inny" }],
  ];
  for (const [nazwa, pliki, opcje] of zbior) {
    const { w: pusty } = await skladaj(pliki, {}, opcje);
    assert.equal(pusty.moznaZapisac, false, nazwa);
    assert.equal(pusty.powod, "brak_danych", nazwa);
    assert.deepEqual(pusty.brakujace, [...OBOWIAZKOWE_R], nazwa);
    // Jedno brakujące pole z kroku 3 też wstrzymuje.
    const bezCeny = { faktura: { ...FAKTURA, cena_energii_netto_zl_kwh: undefined } };
    const { w: jednoPole } = await skladaj(pliki, bezCeny, opcje);
    assert.equal(jednoPole.moznaZapisac, false, nazwa);
    assert.deepEqual(jednoPole.brakujace, ["cena_energii_netto_zl_kwh"], nazwa);
    const { w: komplet } = await skladaj(pliki, KOMPLET, opcje);
    assert.equal(komplet.brakujace.length, 0, nazwa);
    assert.equal(komplet.powod === "brak_danych", false, nazwa);
  }
});

test("zlozZgloszenieDoWyslania: komplet z fakturą przepuszcza (Taurona, PGE, Enea), a system opustów wymaga tylko systemu rozliczenia", async () => {
  const e = await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31" });
  for (const pliki of [[rok("2026-10-01", "2026-10-31")], [generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" }).bajty], [e.xlsx]]) {
    const { w } = await skladaj(pliki);
    assert.equal(w.moznaZapisac, true, w.powod);
  }
  // Opusty przy 6 i więcej pełnych miesiącach (krótsze dane: osobna blokada, niżej).
  const opusty = { faktura: { system_rozliczenia: "opusty" } };
  const { w } = await skladaj([rok("2025-11-01", "2026-10-31")], opusty);
  assert.equal(w.moznaZapisac, true, w.powod);
  assert.deepEqual(w.brakujace, []);
});

test("zlozZgloszenieDoWyslania: istniejący powód ma pierwszeństwo przed brakami (błąd pola zostaje bledy_pol)", async () => {
  const { w } = await skladaj([rok("2026-10-01", "2026-10-31")], { faktura: { ...FAKTURA, taryfa: undefined, cena_energii_netto_zl_kwh: "abc" } });
  assert.equal(w.powod, "bledy_pol");
});

// --- Punkt 3: żaden pełny miesiąc --------------------------------------------------------------------------------

test("stanZakresu: brak pełnego miesiąca, bez raportu (1–5 miesięcy), raport lub wynik wstępny, a bez liczonego zakresu null", async () => {
  const e = await generujEneaPortal({ od: "2026-10-01", do: "2026-10-10" });
  const brak = [
    ["tauron", rok("2026-10-01", "2026-10-10")],
    ["pge_ebok", generujPgeEbok({ od: "2026-10-01", do: "2026-10-10" }).bajty],
    ["enea_portal", e.xlsx],
  ];
  for (const [nazwa, bajty] of brak) {
    const zestaw = await przygotujZestaw([bajty]);
    const zakres = nazwa === "tauron" ? zestaw.tauron.wynik.analiza.zakres : zestaw.zakres;
    assert.equal(zakres.pelne_miesiace, 0, nazwa);
    assert.equal(stanZakresu(zestaw, zakres), "brak", nazwa);
    assert.equal(bezPelnegoMiesiaca(zestaw, zakres), true, nazwa);
    assert.equal(bezRaportu(zestaw, zakres), false, nazwa);
  }
  for (const [od, doDnia, stan] of [["2026-10-01", "2026-10-31", "bez_raportu"], ["2026-06-01", "2026-10-31", "bez_raportu"], ["2026-05-01", "2026-10-31", "raport_wstepny"], ["2025-12-01", "2026-11-30", "raport_wstepny"]]) {
    for (const [nazwa, bajty] of [["tauron", rok(od, doDnia)], ["pge_ebok", generujPgeEbok({ od, do: doDnia }).bajty]]) {
      const zestaw = await przygotujZestaw([bajty]);
      const zakres = nazwa === "tauron" ? zestaw.tauron.wynik.analiza.zakres : zestaw.zakres;
      const oczekiwany = stan === "bez_raportu" ? "bez_raportu" : "raport";
      assert.equal(stanZakresu(zestaw, zakres), oczekiwany, `${nazwa} ${od}`);
      assert.equal(bezPelnegoMiesiaca(zestaw, zakres), false, `${nazwa} ${od}`);
      assert.equal(bezRaportu(zestaw, zakres), oczekiwany === "bez_raportu", `${nazwa} ${od}`);
    }
  }
});

test("stanZakresu: plik „Pobierz dane” bez pełnego miesiąca to brak, układ nieznany, brak plików i brak zakresu bez zmian (null, bez blokady)", async () => {
  const eliczn = await przygotujZestaw([generujElicznikDane({ od: "2026-10-01", do: "2026-10-03" }).bajty]);
  assert.equal(eliczn.uklad, "elicznik_dane");
  assert.equal(eliczn.zakres.pelne_miesiace, 0);
  assert.equal(stanZakresu(eliczn, eliczn.zakres), "brak");
  assert.equal(bezPelnegoMiesiaca(eliczn, eliczn.zakres), true);
  assert.equal(bezRaportu(eliczn, eliczn.zakres), false);
  const u = ukladNieznany({ od: "2026-10-01", do: "2026-10-03" });
  const nieznany = await przygotujZestaw([generujTabele({ naglowki: u.naglowki, wiersze: u.wiersze })], { operator: "inny" });
  assert.equal(nieznany.uklad, "nieznany");
  assert.equal(stanZakresu(nieznany, nieznany.zakres), null);
  const pusty = await przygotujZestaw([]);
  assert.equal(stanZakresu(pusty, { pelne_miesiace: 0, ciag_miesiace: 0, klasyfikacja: "za_krotki" }), null);
  assert.equal(stanZakresu(null, null), null);
  // Zakres, którego narzędzie nie liczy (jeden kierunek energii w układzie z importem): stanZakresu zwraca null, a „bez raportu”
  // nie dotyczy tego pliku. Zapis takiego pliku blokuje osobna funkcja jedenKierunekEnergii.
  const pge = await przygotujZestaw([generujPgeEbok({ od: "2026-10-01", do: "2026-10-31", kierunki: ["pobrana"] }).bajty]);
  assert.equal(pge.zakres, null);
  assert.equal(stanZakresu(pge, pge.zakres), null);
  assert.equal(bezRaportu(pge, pge.zakres), false);
});

test("zlozZgloszenieDoWyslania: żaden pełny miesiąc w trybie Taurona i w układach z importem (PGE, Enea, „Pobierz dane”) wstrzymuje zapis, powód brak_zakresu", async () => {
  const e = await generujEneaPortal({ od: "2026-10-01", do: "2026-10-10" });
  for (const [nazwa, pliki] of [
    ["tauron", [rok("2026-10-01", "2026-10-10")]],
    ["pge_ebok", [generujPgeEbok({ od: "2026-10-01", do: "2026-10-10" }).bajty]],
    ["enea_portal", [e.xlsx]],
    ["elicznik_dane", [generujElicznikDane({ od: "2026-10-01", do: "2026-10-03" }).bajty]],
  ]) {
    const { w } = await skladaj(pliki);
    assert.equal(w.moznaZapisac, false, nazwa);
    assert.equal(w.powod, "brak_zakresu", nazwa);
    assert.equal(w.bezRaportu, false, nazwa);
  }
  // Plik o nieznanym układzie bez pełnego miesiąca: bez zmian, zapis możliwy (jego zakres ocenia ktoś po wysłaniu).
  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-03" });
  const { w } = await skladaj([generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze })], KOMPLET, { operator: "inny" });
  assert.equal(w.moznaZapisac, true, w.powod);
});

test("plik z pełnym miesiącem zamiast pliku krótszego niż miesiąc znosi blokadę: nowe zgłoszenie nie niesie powodu brak_zakresu", async () => {
  const krotki = rok("2026-10-01", "2026-10-10");
  const pelny = rok("2026-10-01", "2026-10-31");
  const a = await skladaj([krotki]);
  assert.equal(a.w.powod, "brak_zakresu");
  const b = await skladaj([pelny]);
  assert.equal(b.w.moznaZapisac, true, b.w.powod);
  assert.equal(b.w.powod, null);
  assert.equal(b.w.bezRaportu, true);
});

// --- Punkt 6: stan „bez raportu” ---------------------------------------------------------------------------------

test("bezRaportu w wyniku zgłoszenia: 1–5 pełnych miesięcy tak, 6 i więcej oraz brak miesiąca nie, w trybie Taurona i przy PGE oraz Enei", async () => {
  const e = await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31" });
  const e6 = await generujEneaPortal({ od: "2026-05-01", do: "2026-10-31" });
  const przypadki = [
    ["tauron 1", [rok("2026-10-01", "2026-10-31")], true],
    ["tauron 5", [rok("2026-06-01", "2026-10-31")], true],
    ["tauron 6", [rok("2026-05-01", "2026-10-31")], false],
    ["tauron 12", [rok("2025-11-01", "2026-10-31")], false],
    ["pge 1", [generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" }).bajty], true],
    ["pge 6", [generujPgeEbok({ od: "2026-05-01", do: "2026-10-31" }).bajty], false],
    ["enea 1", [e.xlsx], true],
    ["enea 6", [e6.xlsx], false],
  ];
  for (const [nazwa, pliki, oczekiwany] of przypadki) {
    const { w } = await skladaj(pliki);
    assert.equal(w.bezRaportu, oczekiwany, nazwa);
    assert.equal(w.moznaZapisac, true, `${nazwa}: ${w.powod}`);
  }
  // Teksty idą za zmianą plików w obie strony: dodanie pliku, który daje 6 miesięcy, zdejmuje stan.
  const dwa = await skladaj([rok("2026-06-01", "2026-09-30"), rok("2026-10-01", "2026-10-31")]);
  assert.equal(dwa.w.bezRaportu, true, "5 miesięcy z dwóch plików");
  const trzy = await skladaj([rok("2026-05-01", "2026-09-30"), rok("2026-10-01", "2026-10-31")]);
  assert.equal(trzy.w.bezRaportu, false, "6 miesięcy z dwóch plików");
});

test("bezRaportu: pliki odczytane raz i złożone od nowa po zmianie listy dają stan zgodny z zakresem", async () => {
  const bajty = [rok("2026-10-01", "2026-10-31"), rok("2026-05-01", "2026-09-30")];
  const odczytane = await odczytajPliki(bajty);
  const jeden = zlozZestawPlikow([odczytane[0]], [bajty[0]]);
  const oba = zlozZestawPlikow(odczytane, bajty);
  assert.equal(bezRaportu(jeden, jeden.tauron.wynik.analiza.zakres), true);
  assert.equal(bezRaportu(oba, oba.tauron.wynik.analiza.zakres), false);
});

// --- Punkt 4: tekst zakresu w kroku 1 ---------------------------------------------------------------------------

test("zakresKlucz przy pge_ebok, enea_portal i elicznik_dane: teksty jak w trybie Taurona złożone przez tekst(), z formami liczby i wstawkami; nieznany bez zmian", async () => {
  const e = (od, doDnia) => generujEneaPortal({ od, do: doDnia }).then((x) => x.xlsx);
  const pge = (od, doDnia) => generujPgeEbok({ od, do: doDnia }).bajty;
  // Początek tekstu po złożeniu: forma liczby (pełny miesiąc, pełne miesiące, pełnych miesięcy) i wstawki {n}, {od}, {do}.
  const BRAK = TEKSTY.zakres_brak;
  const KROTKI_1 = "Dane obejmują tylko 1 pełny miesiąc. Z tak krótkiego okresu nie przygotujemy raportu";
  const KROTKI_3 = "Dane obejmują tylko 3 pełne miesiące z rzędu. Z tak krótkiego okresu nie przygotujemy raportu";
  const WSTEPNY_6 = "Dane obejmują 6 pełnych miesięcy z rzędu, od maja 2026 r. do października 2026 r. Do pełnego raportu potrzeba 12.";
  const RAPORT_12 = "Dane obejmują 12 pełnych miesięcy z rzędu, od listopada 2025 r. do października 2026 r. Do pełnego raportu potrzeba 12, więc okres jest wystarczająco długi.";
  const zakresy = [
    ["2026-10-01", "2026-10-10", "zakres_brak", BRAK],
    ["2026-10-01", "2026-10-31", "zakres_za_krotki", KROTKI_1],
    ["2026-08-01", "2026-10-31", "zakres_za_krotki", KROTKI_3],
    ["2026-05-01", "2026-10-31", "zakres_wstepny", WSTEPNY_6],
    ["2025-11-01", "2026-10-31", "zakres_raport", RAPORT_12],
  ];
  const elicznik = (od, doDnia) => generujElicznikDane({ od, do: doDnia }).bajty;
  for (const [uklad, generuj] of [["pge_ebok", async (od, doDnia) => pge(od, doDnia)], ["enea_portal", e], ["elicznik_dane", async (od, doDnia) => elicznik(od, doDnia)]]) {
    for (const [od, doDnia, klucz, oczekiwany] of zakresy) {
      const z = await przygotujZestaw([await generuj(od, doDnia)]);
      const nazwa = `${uklad} ${od}..${doDnia}`;
      assert.equal(z.uklad, uklad, nazwa);
      assert.equal(z.zakresKlucz, klucz, nazwa);
      const wstawki = wstawkiZakresu(z.zakres, TEKSTY.miesiace_dopelniacz);
      const tresc = tekst(TEKSTY, z.zakresKlucz, wstawki);
      assert.ok(tresc.startsWith(oczekiwany), `${nazwa}: ${tresc}`);
      assert.equal(tresc.includes("{"), false, nazwa);
      // Bez pełnego miesiąca wstawek nie ma, a tekst jest zwykłym zdaniem.
      if (klucz === "zakres_brak") assert.deepEqual(wstawki, {}, nazwa);
      else assert.ok(wstawki.n >= 1, nazwa);
    }
  }
  const nieznanyPlik = (od, doDnia) => { const u = ukladNieznany({ od, do: doDnia }); return generujTabele({ naglowki: u.naglowki, wiersze: u.wiersze }); };
  const brak = await przygotujZestaw([nieznanyPlik("2026-10-01", "2026-10-03")], { operator: "inny" });
  assert.equal(brak.zakresKlucz, "ogolny_zakres_brak");
  const miesiac = await przygotujZestaw([nieznanyPlik("2026-10-01", "2026-10-31")], { operator: "inny" });
  assert.equal(miesiac.zakresKlucz, "ogolny_zakres_miesiace");
  assert.equal(tekst(TEKSTY, miesiac.zakresKlucz, wstawkiZakresu(miesiac.zakres, TEKSTY.miesiace_dopelniacz)).includes("{"), false);
});

// --- Opusty przy krótkich danych (od 1 do 5 pełnych miesięcy) ---------------------------------------------------

const OPUSTY = { faktura: { system_rozliczenia: "opusty" } };

test("zlozZgloszenieDoWyslania: system opustów przy 1–5 pełnych miesiącach wstrzymuje zapis i wysyłkę (Taurona, PGE, Enea), powód opusty_za_krotko", async () => {
  const e = await generujEneaPortal({ od: "2026-06-01", do: "2026-10-31" });
  const przypadki = [
    ["tauron 1", [rok("2026-10-01", "2026-10-31")]],
    ["tauron 5", [rok("2026-06-01", "2026-10-31")]],
    ["pge 1", [generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" }).bajty]],
    ["enea 5", [e.xlsx]],
    // Kilka plików, które razem dają 5 miesięcy z rzędu.
    ["tauron 5 z dwóch plików", [rok("2026-06-01", "2026-09-30"), rok("2026-10-01", "2026-10-31")]],
  ];
  for (const [nazwa, pliki] of przypadki) {
    const { w } = await skladaj(pliki, OPUSTY);
    assert.equal(w.moznaZapisac, false, nazwa);
    assert.equal(w.powod, "opusty_za_krotko", nazwa);
    assert.equal(w.opustyZaKrotko, true, nazwa);
    assert.equal(w.bezRaportu, true, nazwa);
  }
});

test("zlozZgloszenieDoWyslania: opusty przy 6 i więcej miesiącach, net-billing przy krótkich danych i krótkie dane układów bez importu działają jak dotąd", async () => {
  const e6 = await generujEneaPortal({ od: "2026-05-01", do: "2026-10-31" });
  for (const [nazwa, pliki] of [
    ["tauron 6", [rok("2026-05-01", "2026-10-31")]],
    ["tauron 12", [rok("2025-11-01", "2026-10-31")]],
    ["pge 6", [generujPgeEbok({ od: "2026-05-01", do: "2026-10-31" }).bajty]],
    ["enea 6", [e6.xlsx]],
    ["elicznik 6", [generujElicznikDane({ od: "2026-05-01", do: "2026-10-31" }).bajty]],
    ["tauron 6 z dwóch plików", [rok("2026-05-01", "2026-09-30"), rok("2026-10-01", "2026-10-31")]],
  ]) {
    const { w } = await skladaj(pliki, OPUSTY);
    assert.equal(w.moznaZapisac, true, `${nazwa}: ${w.powod}`);
    assert.equal(w.opustyZaKrotko, false, nazwa);
  }
  // Net-billing, krótkie dane: jak dotąd („bez raportu”), zapis możliwy.
  for (const system of ["net_billing_rce", "net_billing_rcem", "nie_wiem"]) {
    const { w } = await skladaj([rok("2026-10-01", "2026-10-31")], { faktura: { ...FAKTURA, system_rozliczenia: system } });
    assert.equal(w.moznaZapisac, true, `${system}: ${w.powod}`);
    assert.equal(w.bezRaportu, true, system);
    assert.equal(w.opustyZaKrotko, false, system);
  }
  // Plik o nieznanym układzie: zakresu nie liczy silnik, opusty bez zmian.
  const u = ukladNieznany({ od: "2026-10-01", do: "2026-10-31" });
  const { w: nieznany } = await skladaj([generujTabele({ naglowki: u.naglowki, wiersze: u.wiersze })], OPUSTY, { operator: "inny" });
  assert.equal(nieznany.moznaZapisac, true, nieznany.powod);
  assert.equal(nieznany.opustyZaKrotko, false);
  // Opusty bez pełnego miesiąca: ta sama blokada co przy net-billingu (brak_zakresu), nie opusty_za_krotko.
  const { w: brak } = await skladaj([rok("2026-10-01", "2026-10-10")], OPUSTY);
  assert.equal(brak.powod, "brak_zakresu");
  assert.equal(brak.opustyZaKrotko, false);
});

// --- Jeden kierunek energii w układach z importem ---------------------------------------------------------------

test("jedenKierunekEnergii: plik pge_ebok i enea_portal z jednym kierunkiem wstrzymuje zapis (powód brak_kierunku), drugi kierunek w drugim pliku go zdejmuje", async () => {
  const pobrana = generujPgeEbok({ od: "2026-10-01", do: "2026-10-31", kierunki: ["pobrana"] }).bajty;
  const oddana = generujPgeEbok({ od: "2026-10-01", do: "2026-10-31", kierunki: ["oddana"] }).bajty;
  const dwa = generujPgeEbok({ od: "2026-10-01", do: "2026-10-31", kierunki: ["pobrana", "oddana"] }).bajty;
  const epobor = (await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31", kolumny: ["pobor"] })).xlsx;
  const eoddanie = (await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31", kolumny: ["oddanie"] })).xlsx;
  for (const [nazwa, pliki] of [["pge pobrana", [pobrana]], ["pge oddana", [oddana]], ["enea pobór", [epobor]], ["enea oddanie", [eoddanie]]]) {
    const zestaw = await przygotujZestaw(pliki);
    assert.equal(zestaw.zakresKlucz, "ogolny_zakres_kierunek", nazwa);
    assert.equal(jedenKierunekEnergii(zestaw), true, nazwa);
    const { w } = await skladaj(pliki);
    assert.equal(w.moznaZapisac, false, nazwa);
    assert.equal(w.powod, "brak_kierunku", nazwa);
  }
  // Drugi kierunek w tym samym pliku albo w drugim pliku (te same doby): zestaw przechodzi.
  for (const [nazwa, pliki] of [["pge w jednym pliku", [dwa]], ["pge w dwóch plikach", [pobrana, oddana]]]) {
    const zestaw = await przygotujZestaw(pliki);
    assert.equal(jedenKierunekEnergii(zestaw), false, nazwa);
    const { w } = await skladaj(pliki);
    assert.equal(w.moznaZapisac, true, `${nazwa}: ${w.powod}`);
  }
});

test("jedenKierunekEnergii: plik nieznany z jednym kierunkiem, układ eLicznik, tryb Taurona i brak plików bez zmian (bez blokady)", async () => {
  // Plik nieznanego operatora bez kolumny Oddanie: zestaw ma uwagę ZAKRES_BRAK_KIERUNKU, ale układ nie ma importu w silniku.
  const u = ukladNieznany({ od: "2026-10-01", do: "2026-10-05" });
  const kolOddanie = u.naglowki.findIndex((n) => n.startsWith("Oddanie"));
  const bezOddania = (t) => t.filter((_, i) => i !== kolOddanie);
  const nieznany = await przygotujZestaw([generujTabele({ naglowki: bezOddania(u.naglowki), wiersze: u.wiersze.map(bezOddania) })], { operator: "inny" });
  assert.equal(nieznany.uklad, "nieznany");
  assert.equal(nieznany.uwagi.some((x) => x.kod === "ZAKRES_BRAK_KIERUNKU"), true);
  assert.equal(nieznany.zakres, null);
  assert.equal(jedenKierunekEnergii(nieznany), false);
  const elicznik = await przygotujZestaw([generujElicznikDane({ od: "2026-10-01", do: "2026-10-31" }).bajty]);
  assert.equal(jedenKierunekEnergii(elicznik), false);
  const tauron = await przygotujZestaw([rok("2026-10-01", "2026-10-31")]);
  assert.equal(jedenKierunekEnergii(tauron), false);
  assert.equal(jedenKierunekEnergii(await przygotujZestaw([])), false);
  assert.equal(jedenKierunekEnergii(null), false);
  const { w } = await skladaj([generujElicznikDane({ od: "2026-10-01", do: "2026-10-31" }).bajty]);
  assert.equal(w.moznaZapisac, true, w.powod);
});

test("zlozZgloszenieDoWyslania: klasyfikacja null przy pge_ebok i enea_portal ma tylko jedną przyczynę poza brakiem plików (jeden kierunek); bez plików powód to brak_plików", async () => {
  // Zakres null przy tych układach: (1) jeden kierunek energii (uwaga ZAKRES_BRAK_KIERUNKU), (2) żaden plik nie jest
  // przyjęty (wtedy nie ma też uwag). Inna przyczyna przy pliku, który jest przyjęty, nie istnieje: układ rozpoznany ma
  // dane do zakresu zawsze. Plik pge_ebok z kierunkami w rozłącznych dobach też daje (1).
  const pobrana = generujPgeEbok({ od: "2026-10-01", do: "2026-10-10", kierunki: ["pobrana"] }).bajty;
  const oddanaPozniej = generujPgeEbok({ od: "2026-10-20", do: "2026-10-31", kierunki: ["oddana"] }).bajty;
  const rozlaczne = await przygotujZestaw([pobrana, oddanaPozniej]);
  assert.equal(rozlaczne.zakres, null);
  assert.equal(rozlaczne.uwagi.some((u) => u.kod === "ZAKRES_BRAK_KIERUNKU"), true);
  assert.equal(jedenKierunekEnergii(rozlaczne), true);
  const { w: bezPlikow } = await skladaj([], KOMPLET);
  assert.equal(bezPlikow.moznaZapisac, false);
  assert.equal(bezPlikow.powod, "brak_plikow");
  // Plik odrzucony (nie jest plikiem układu): zestaw bez przyjętego pliku nie jest zestawem z importem.
  const pusty = await przygotujZestaw([new Uint8Array([1, 2, 3])]);
  assert.equal(pusty.przyjete.length, 0);
  assert.equal(jedenKierunekEnergii(pusty), false);
});
