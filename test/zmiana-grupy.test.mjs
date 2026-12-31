// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Zapowiedź wyniku po zmianie grupy taryfowej. Dane wyłącznie z generatora.

import { test } from "node:test";
import assert from "node:assert/strict";

import { uwagaOkresuFaktury } from "../app/lib/formularz.js";
import { przygotujZestaw } from "../app/lib/ogolny-zestaw.js";
import { miesiaceFaktury } from "../app/lib/zakres.js";
import { zlozZgloszenieDoWyslania } from "../app/lib/zgloszenie-ogolny.js";
import { kluczPomocyMiesiecy, zapowiedzKroku1 } from "../app/lib/zmiana-grupy.js";
import { tekst } from "../app/lib/odmiana.js";
import { TEKSTY } from "../app/teksty.js";
import { generuj, generujElicznikDane, generujEneaPortal, generujPgeEbok, generujTabele, ukladNieznany } from "../narzedzia/generator.mjs";

const NUMER = "K7M3-Q9TX";
const DZIEN = "2026-11-19";
const ROK = { od: "2025-11-01", do: "2026-10-31" };

const godzinowy = (opcje) => generuj({ ...ROK, taryfa: "G11", ...opcje }).bezNumerow;
const dane = (opcje) => generujElicznikDane({ ...ROK, taryfa: "G11", oznaczenia: "T", ...opcje }).bajty;
const zmiana = (od, taryfa = "G13") => ({ zmianaTaryfy: { od, taryfa } });

const FAKTURA = { system_rozliczenia: "net_billing_rce", sprzedawca: "tauron_sprzedaz", rodzaj_ceny: "stala", okres_miesiac: "2026-10", cena_energii_netto_zl_kwh: "0,51234" };

async function zestawZ(...pliki) {
  return przygotujZestaw(pliki, {});
}

function zloz(zestaw, faktura = {}) {
  const dane_ = { ...FAKTURA, ...faktura };
  for (const [k, v] of Object.entries(dane_)) if (v === undefined) delete dane_[k];
  return zlozZgloszenieDoWyslania({ zestaw, formularz: { faktura: dane_ }, numer: NUMER, utworzono: DZIEN });
}

const analizaZ = (z) => (z.tryb === "tauron" ? z.tauron.wynik.analiza : z.analiza);
const json = (w) => JSON.parse(new TextDecoder().decode(w.zawartosc.find((p) => p.nazwa === "zgloszenie.json").bajty));
const kody = (w) => w.uwagi.filter((u) => u.gdzie === "zakres").map((u) => u.kod);
const zakres = (w) => [w.zakres.ciag_od, w.zakres.ciag_do, w.zakres.ciag_miesiace, w.zakres.klasyfikacja];
const lista = (z) => miesiaceFaktury(analizaZ(z)).map((m) => m.wartosc).reverse();
const zg = (w) => w.zmianaGrupy;

function uwagaOkresu(w) {
  const r = JSON.parse(new TextDecoder().decode(w.zawartosc.find((p) => p.nazwa === "faktury.json").bajty)).raport;
  return uwagaOkresuFaktury({ od: r.okres_od, doDnia: r.okres_do, zakres: w.zakres, bezRaportu: w.bezRaportu, listaWidoczna: true, zmianaGrupy: w.zmianaGrupy });
}

const g2 = () => zestawZ(godzinowy(zmiana("2026-07-01")));

test("G1: G13 od maja, grupa G13: zakres z miesiącami sprzed zmiany, raport", async () => {
  const z = await zestawZ(godzinowy(zmiana("2026-05-01")));
  assert.deepEqual(analizaZ(z).zakres, { pelne_miesiace: 12, ciag_od: "2026-05", ciag_do: "2026-10", ciag_miesiace: 6, klasyfikacja: "wynik_wstepny" });
  const w = zloz(z, { taryfa: "g13" });
  assert.equal(zg(w).miesiac, "2026-05");
  assert.equal(zg(w).stan, "z_miesiacami");
  assert.deepEqual(zakres(w), ["2025-11", "2026-10", 12, "raport"]);
  assert.equal(zg(w).klucz, "zmiana_grupy_raport");
  assert.deepEqual(zg(w).wstawki, { n: 12, zmiana: "2026-05", grupa: "g13" });
});

test("G2: przed podaniem grupy wynik nieustalony bez „bez raportu”, po podaniu G13 jak G1", async () => {
  const z = await g2();
  for (const faktura of [{}, { system_rozliczenia: undefined, taryfa: "g13" }]) {
    const w = zloz(z, faktura);
    assert.equal(zg(w).stan, "nieustalony");
    assert.equal(zg(w).klucz, null);
    assert.equal(w.bezRaportu, false);
    assert.deepEqual(zakres(w), ["2026-07", "2026-10", 4, "za_krotki"]);
  }
  const w = zloz(z, { taryfa: "g13" });
  assert.equal(w.bezRaportu, false);
  assert.deepEqual(zakres(w), ["2025-11", "2026-10", 12, "raport"]);
  assert.equal(zg(w).klucz, "zmiana_grupy_raport");
});

test("G3: grupa „inna” przy 4 miesiącach od zmiany: bez raportu", async () => {
  const w = zloz(await g2(), { taryfa: "inna" });
  assert.deepEqual(zakres(w), ["2026-07", "2026-10", 4, "za_krotki"]);
  assert.equal(w.bezRaportu, true);
  assert.equal(zg(w).stan, "od_zmiany");
  assert.equal(zg(w).klucz, "zmiana_grupy_inna_za_krotki");
  assert.equal(zg(w).wstawki.zmiana, "2026-07");
});

test("G4: grupa „inna” przy 6 miesiącach od zmiany: wynik wstępny", async () => {
  const w = zloz(await zestawZ(godzinowy(zmiana("2026-05-01"))), { taryfa: "inna" });
  assert.equal(w.zakres.klasyfikacja, "wynik_wstepny");
  assert.equal(w.bezRaportu, false);
  assert.equal(zg(w).klucz, "zmiana_grupy_inna_wstepny");
});

test("G5: faktura sprzed zmiany: tekst zależy od rodzaju ceny, zakres zawsze raport", async () => {
  const z = await g2();
  const przypadki = [
    [{ rodzaj_ceny: "stala" }, "zmiana_grupy_stara_cena", "faktura_r_przed_zmiana_grupy"],
    [{ rodzaj_ceny: "dynamiczna" }, "zmiana_grupy_raport", "faktura_r_przed_zmiana_grupy_bez_cen"],
    [{ rodzaj_ceny: undefined }, null, "faktura_r_przed_zmiana_grupy"],
    [{ sprzedawca: "pstryk", rodzaj_ceny: "stala" }, "zmiana_grupy_raport", "faktura_r_przed_zmiana_grupy_bez_cen"],
    [{ sprzedawca: "enea", rodzaj_ceny: undefined }, null, "faktura_r_przed_zmiana_grupy"],
  ];
  for (const [faktura, klucz, uwaga] of przypadki) {
    const w = zloz(z, { taryfa: "g13", okres_miesiac: "2026-03", ...faktura });
    assert.equal(zg(w).klucz, klucz, JSON.stringify(faktura));
    assert.equal(uwagaOkresu(w), uwaga, JSON.stringify(faktura));
    assert.equal(w.zakres.klasyfikacja, "raport");
  }
});

test("G6: faktura od 15.06 do 15.07 i za VI–VII zaczynają się przed zmianą", async () => {
  const z = await g2();
  for (const [okres_od, okres_do] of [["2026-06-15", "2026-07-15"], ["2026-06-01", "2026-07-31"]]) {
    const w = zloz(z, { taryfa: "g13", okres_miesiac: undefined, okres_od, okres_do });
    assert.equal(uwagaOkresu(w), "faktura_r_przed_zmiana_grupy");
    assert.equal(zg(w).klucz, "zmiana_grupy_stara_cena");
  }
  // Okres po zmianie ma zwykłe uwagi, liczone od miesiąca zmiany.
  const po = zloz(z, { taryfa: "g13", okres_miesiac: undefined, okres_od: "2026-07-15", okres_do: "2026-08-14" });
  assert.equal(uwagaOkresu(po), "faktura_okres_inny");
  assert.equal(uwagaOkresu(zloz(z, { taryfa: "g13", okres_miesiac: "2026-07" })), null);
});

test("G7: „Pobierz dane”, G12 od października: jeden miesiąc od zmiany, bez raportu", async () => {
  const z = await zestawZ(dane(zmiana("2026-10-01", "G12")));
  for (const taryfa of ["g12", "g12w"]) {
    const w = zloz(z, { taryfa });
    assert.equal(zg(w).klucz, "zmiana_grupy_jeden_miesiac", taryfa);
    assert.equal(zg(w).wstawki.grupa, taryfa);
    assert.equal(w.bezRaportu, true);
    assert.equal(w.zakres.ciag_miesiace, 1);
  }
});

test("G8: G12 od 10 października: mieszany miesiąc jest jedynym w ciągu", async () => {
  const z = await zestawZ(dane(zmiana("2026-10-10", "G12")));
  const w = zloz(z, { taryfa: "g12" });
  assert.equal(zg(w).miesiac, "2026-10");
  assert.equal(zg(w).klucz, "zmiana_grupy_jeden_miesiac");
  assert.equal(w.bezRaportu, true);
});

test("G9: raport godzinowy, jeden miesiąc od zmiany: G13 bez raportu, G11 z miesiącami sprzed zmiany", async () => {
  const na13 = zloz(await zestawZ(godzinowy(zmiana("2026-10-01"))), { taryfa: "g13" });
  assert.equal(zg(na13).klucz, "zmiana_grupy_jeden_miesiac");
  assert.equal(na13.bezRaportu, true);
  const na11 = zloz(await zestawZ(godzinowy({ taryfa: "G13", ...zmiana("2026-10-01", "G11") })), { taryfa: "g11" });
  assert.equal(zg(na11).klucz, "zmiana_grupy_raport");
  assert.equal(na11.zakres.ciag_miesiace, 12);
});

test("G10: G13 od 15 czerwca: miesiąc zmiany to lipiec, lista od lipca", async () => {
  const z = await zestawZ(godzinowy(zmiana("2026-06-15")));
  const w = zloz(z, { taryfa: "g13" });
  assert.equal(zg(w).miesiac, "2026-07");
  assert.equal(analizaZ(z).zakres.ciag_miesiace, 4);
  assert.equal(w.zakres.ciag_miesiace, 12);
  assert.deepEqual(lista(z), ["2026-07", "2026-08", "2026-09", "2026-10"]);
});

test("G11: „Pobierz dane”, G12 od 15 maja: miesiąc mieszany nie jest miesiącem zmiany", async () => {
  const z = await zestawZ(dane(zmiana("2026-05-15", "G12")));
  assert.deepEqual([analizaZ(z).zakres.ciag_od, analizaZ(z).zakres.ciag_miesiace], ["2026-05", 6]);
  const w = zloz(z, { taryfa: "g12", okres_miesiac: "2026-05" });
  assert.equal(zg(w).miesiac, "2026-06");
  assert.equal(zg(w).wstawki.zmiana, "2026-06");
  assert.deepEqual(lista(z), ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10"]);
  assert.equal(uwagaOkresu(w), "faktura_r_przed_zmiana_grupy");
  assert.equal(w.zakres.ciag_miesiace, 12);
});

test("G12: jak G11, grupa „inna”: zakres od maja i maj w tekście", async () => {
  const w = zloz(await zestawZ(dane(zmiana("2026-05-15", "G12"))), { taryfa: "inna" });
  assert.equal(w.zakres.ciag_od, "2026-05");
  assert.equal(zg(w).klucz, "zmiana_grupy_inna_wstepny");
  assert.equal(zg(w).wstawki.zmiana, "2026-05");
});

test("G13: „Pobierz dane”, G11 od 15 maja: maj ma inne etykiety niż czerwiec", async () => {
  const w = zloz(await zestawZ(dane({ taryfa: "G12", ...zmiana("2026-05-15", "G11") })), { taryfa: "g11" });
  assert.equal(zg(w).miesiac, "2026-06");
  assert.equal(analizaZ(await zestawZ(dane({ taryfa: "G12", ...zmiana("2026-05-15", "G11") }))).zakres.ciag_miesiace, 5);
  assert.equal(w.zakres.ciag_miesiace, 12);
});

test("G14: 24 miesiące: forma „pełne miesiące” w obu tekstach z liczbą", async () => {
  const z = await zestawZ(godzinowy({ od: "2024-11-01", ...zmiana("2026-07-01") }));
  const w = zloz(z, { taryfa: "g13" });
  assert.equal(w.zakres.ciag_miesiace, 24);
  assert.equal(zg(w).klucz, "zmiana_grupy_raport");
  const krok1 = zapowiedzKroku1(analizaZ(z));
  assert.deepEqual(krok1, { klucz: "zakres_zmiana_grupy", wstawki: { n: 24, od: "2024-11", do: "2026-10", zmiana: "2026-07" } });
  assert.ok(tekst(TEKSTY, krok1.klucz, krok1.wstawki).startsWith("Dane obejmują 24 pełne miesiące z rzędu, "));
  assert.ok(tekst(TEKSTY, zg(w).klucz, zg(w).wstawki).includes("Dane obejmują 24 pełne miesiące z rzędu, a do pełnego raportu potrzeba 12"));
});

test("G15: 12 i 13 miesięcy od zmiany: bez nowego zachowania", async () => {
  for (const od of ["2025-11-01", "2025-10-01"]) {
    const z = await zestawZ(godzinowy({ od: "2024-11-01", ...zmiana(od) }));
    assert.equal(analizaZ(z).zmianaGrupy, undefined, od);
    assert.equal(zapowiedzKroku1(analizaZ(z)), null);
    const w = zloz(z, { taryfa: "g13" });
    assert.equal(w.zmianaGrupy, null);
    assert.equal(w.zakres.klasyfikacja, "raport");
    assert.deepEqual(kody(w), ["ZAKRES_TARYFA"]);
  }
});

test("G16: 5 miesięcy danych: bez nowego zachowania", async () => {
  const z = await zestawZ(godzinowy({ od: "2026-06-01", ...zmiana("2026-09-01") }));
  assert.equal(analizaZ(z).zmianaGrupy, undefined);
  const w = zloz(z, { taryfa: "g13" });
  assert.equal(w.bezRaportu, true);
  assert.equal(w.zakres.ciag_miesiace, 2);
});

test("G17: 8 miesięcy: zapowiedź wstępna i wynik wstępny", async () => {
  const z = await zestawZ(godzinowy({ od: "2026-03-01", ...zmiana("2026-08-01") }));
  assert.equal(zapowiedzKroku1(analizaZ(z)).klucz, "zakres_zmiana_grupy_wstepny");
  const w = zloz(z, { taryfa: "g13" });
  assert.equal(zg(w).klucz, "zmiana_grupy_wstepny");
  assert.equal(w.zakres.klasyfikacja, "wynik_wstepny");
  assert.equal(zg(w).wstawki.n, 8);
});

test("G18: luka w styczniu kończy ciąg wydłużony: uwaga o luce obok zmiany taryfy", async () => {
  const z = await zestawZ(godzinowy({ ...zmiana("2026-07-01"), luka: { znacznik: "2026-01-01 00:00", godzin: 744 } }));
  for (const faktura of [{}, { taryfa: "g13" }, { taryfa: "inna" }]) assert.deepEqual(kody(zloz(z, faktura)), ["ZAKRES_TARYFA", "ZAKRES_LUKA"]);
  const w = zloz(z, { taryfa: "g13" });
  assert.deepEqual(zakres(w), ["2026-02", "2026-10", 9, "wynik_wstepny"]);
});

test("G19: opusty: liczą się tylko miesiące od zmiany", async () => {
  const opusty = { system_rozliczenia: "opusty" };
  const w6 = zloz(await zestawZ(godzinowy(zmiana("2026-05-01"))), opusty);
  assert.equal(zg(w6).klucz, "faktura_opusty_zmiana_grupy");
  assert.equal(w6.zakres.klasyfikacja, "wynik_wstepny");
  assert.equal(w6.opustyZaKrotko, false);
  const w4 = zloz(await g2(), opusty);
  assert.equal(zg(w4).klucz, "faktura_opusty_za_krotko_zmiana_grupy");
  assert.equal(zg(w4).wstawki.zmiana, "2026-07");
  assert.equal(w4.opustyZaKrotko, true);
  assert.equal(w4.powod, "opusty_za_krotko");
});

test("G20: dwie zmiany, liczy się ostatnia", async () => {
  const z = await zestawZ(
    godzinowy({ do: "2026-01-31", taryfa: "G13" }),
    godzinowy({ od: "2026-02-01", ...zmiana("2026-06-01") }),
  );
  const w = zloz(z, { taryfa: "g13" });
  assert.equal(zg(w).miesiac, "2026-06");
  assert.deepEqual(zakres(w), ["2025-11", "2026-10", 12, "raport"]);
});

test("G21: przed styczniem 2022 i po grudniu 2027 stref nie znamy: bez nowego zachowania", async () => {
  for (const opcje of [
    { od: "2021-10-01", do: "2022-05-31", ...zmiana("2022-03-01") },
    { od: "2027-02-01", do: "2028-01-31", ...zmiana("2027-08-01") },
  ]) {
    const z = await zestawZ(godzinowy(opcje));
    assert.equal(analizaZ(z).zmianaGrupy, undefined, opcje.od);
  }
  // Ostatni miesiąc w grudniu 2027 jeszcze się liczy.
  const z = await zestawZ(godzinowy({ od: "2027-01-01", do: "2027-12-31", ...zmiana("2027-08-01") }));
  assert.equal(analizaZ(z).zmianaGrupy.miesiac, "2027-08");
});

test("G22: PGE, Enea, plik nieznany i Tauron bez zmiany stref: bez nowego pola", async () => {
  const enea = await generujEneaPortal(ROK);
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-31" });
  const pliki = [generujPgeEbok(ROK).bajty, enea.xlsx, generujTabele({ naglowki: mala.naglowki, wiersze: mala.wiersze }), godzinowy({}), dane({})];
  for (const [i, plik] of pliki.entries()) {
    const z = await zestawZ(plik);
    assert.notEqual(z.tryb, null, `plik ${i} przyjęty`);
    assert.equal(analizaZ(z)?.zmianaGrupy, undefined);
    assert.equal(zloz(z, { taryfa: "g11" }).zmianaGrupy, null);
  }
});

test("G23: raport godzinowy i „Pobierz dane” w jednym zgłoszeniu: drugi plik odrzucony", async () => {
  const z = await zestawZ(godzinowy({}), dane({}));
  assert.equal(z.pliki[1].kod, "tryb_mieszany");
});

test("G24: zmiana odpowiedzi przelicza klucze tekstów i zakres w obie strony", async () => {
  const z = await g2();
  const kroki = [
    [{ taryfa: "inna" }, "zmiana_grupy_inna_za_krotki", 4],
    [{ taryfa: "g13" }, "zmiana_grupy_raport", 12],
    [{ taryfa: "inna" }, "zmiana_grupy_inna_za_krotki", 4],
    [{ system_rozliczenia: "opusty" }, "faktura_opusty_za_krotko_zmiana_grupy", 4],
    [{ taryfa: "g13" }, "zmiana_grupy_raport", 12],
  ];
  for (const [faktura, klucz, n] of kroki) {
    const w = zloz(z, faktura);
    assert.equal(zg(w).klucz, klucz);
    assert.equal(w.zakres.ciag_miesiace, n);
  }
});

test("grupa niezgodna ze strefami: bez tekstu o wyniku, błąd pola jak dotąd", async () => {
  const w = zloz(await g2(), { taryfa: "g11" });
  assert.equal(zg(w).klucz, null);
  assert.equal(zg(w).stan, "nieustalony");
  assert.ok(w.bledyPol.some((b) => b.kod === "faktura_taryfa_niezgodna"));
});

test("teksty bez cen: Pstryk albo cena dynamiczna; inny sprzedawca bez odpowiedzi ma zdanie o cenach", async () => {
  const z = await g2();
  assert.equal(zg(zloz(z, { sprzedawca: "pstryk", rodzaj_ceny: undefined })).bezCen, true);
  assert.equal(zg(zloz(z, { rodzaj_ceny: "dynamiczna" })).bezCen, true);
  assert.equal(zg(zloz(z, { sprzedawca: "enea", rodzaj_ceny: undefined })).bezCen, false);
});

test("G25: od stycznia 2022 wychodzi mniej miesięcy niż od zmiany stref: bez nowego zachowania", async () => {
  const z = await zestawZ(godzinowy({ od: "2021-10-01", do: "2022-07-31", ...zmiana("2021-11-01") }));
  assert.equal(analizaZ(z).zakres.ciag_miesiace, 9);
  assert.equal(analizaZ(z).zmianaGrupy, undefined);
  const w = zloz(z, { taryfa: "g13", okres_miesiac: "2022-07" });
  assert.equal(w.zmianaGrupy, null);
  assert.deepEqual(zakres(w), ["2021-11", "2022-07", 9, "wynik_wstepny"]);
  assert.deepEqual(kody(w), ["ZAKRES_TARYFA"]);
});

test("pomoc pod listą miesięcy: bez zdań o cenach przy „bez raportu”, przy „nie wiem, która cena” bez zmian", async () => {
  const pelna = "faktura_miesiac_pomoc_zmiana_grupy";
  const bez = `${pelna}_bez_cen`;
  const klucz = (w) => kluczPomocyMiesiecy(w.zmianaGrupy, w.bezRaportu);
  const g3 = zloz(await g2(), { taryfa: "inna" });
  const g7 = zloz(await zestawZ(dane(zmiana("2026-10-01", "G12"))), { taryfa: "g12" });
  for (const w of [g3, g7]) {
    assert.equal(w.bezRaportu, true);
    assert.equal(klucz(w), bez);
  }
  const z = await g2();
  assert.equal(klucz(zloz(z, {})), pelna);
  assert.equal(klucz(zloz(z, { taryfa: "g13" })), pelna);
  assert.equal(klucz(zloz(z, { taryfa: "g13", system_rozliczenia: "nie_wiem" })), pelna);
  assert.equal(klucz(zloz(z, { taryfa: "g13", rodzaj_ceny: "dynamiczna" })), bez);
});

test("G26: faktura sprzed danych z pliku ma zwykłą uwagę o okresie spoza danych, a tekst o cenach zostaje", async () => {
  const z = await g2();
  const w = zloz(z, { taryfa: "g13", okres_miesiac: "2025-03" });
  assert.equal(uwagaOkresu(w), "faktura_r_poza_zakresem");
  assert.equal(zg(w).klucz, "zmiana_grupy_stara_cena");
  const bezListy = JSON.parse(new TextDecoder().decode(w.zawartosc.find((p) => p.nazwa === "faktury.json").bajty)).raport;
  assert.equal(uwagaOkresuFaktury({ od: bezListy.okres_od, doDnia: bezListy.okres_do, zakres: w.zakres, bezRaportu: w.bezRaportu, listaWidoczna: false, zmianaGrupy: w.zmianaGrupy }), "faktura_r_poza_zakresem_bez_listy");
  // Faktura, która sięga pierwszego miesiąca z danymi, obejmuje już czas, o którym plik mówi.
  const na_styku = zloz(z, { taryfa: "g13", okres_miesiac: undefined, okres_od: "2025-10-15", okres_do: "2025-11-14" });
  assert.equal(uwagaOkresu(na_styku), "faktura_r_przed_zmiana_grupy");
  assert.equal(uwagaOkresu(zloz(z, { taryfa: "g13", okres_miesiac: "2025-11" })), "faktura_r_przed_zmiana_grupy");
});

const granica = async (od, miesiacZmiany, opcje = {}) => zestawZ(godzinowy({ od, ...zmiana(miesiacZmiany), ...opcje }));
const kluczeWyniku = (z, faktura = {}) => [zapowiedzKroku1(analizaZ(z))?.klucz, zg(zloz(z, { taryfa: "g13", ...faktura }))?.klucz];

test("G27: 11 miesięcy od zmiany przy 12 z rzędu to jeszcze zmiana grupy", async () => {
  const z = await granica("2025-11-01", "2025-12-01");
  assert.equal(analizaZ(z).zakres.ciag_miesiace, 11);
  assert.deepEqual(kluczeWyniku(z), ["zakres_zmiana_grupy", "zmiana_grupy_raport"]);
});

test("G27: 6 i 11 miesięcy z rzędu dają zapowiedź i wynik wstępny, 12 raport", async () => {
  const wstepne = ["zakres_zmiana_grupy_wstepny", "zmiana_grupy_wstepny"];
  assert.deepEqual(kluczeWyniku(await granica("2026-05-01", "2026-08-01")), wstepne, "r = 6");
  assert.deepEqual(kluczeWyniku(await granica("2025-12-01", "2026-07-01")), wstepne, "r = 11");
  assert.deepEqual(kluczeWyniku(await granica("2025-11-01", "2026-07-01")), ["zakres_zmiana_grupy", "zmiana_grupy_raport"], "r = 12");
});

test("G28: ciąg kończy granica stref w styczniu 2022, nie luka: bez uwagi o luce", async () => {
  const z = await zestawZ(godzinowy({ od: "2021-10-01", do: "2022-08-31", ...zmiana("2022-05-01"), luka: { znacznik: "2021-12-01 00:00", godzin: 744 } }));
  assert.equal(analizaZ(z).zmianaGrupy.zakres.ciag_od, "2022-01");
  assert.deepEqual(kody(zloz(z, { taryfa: "g13", okres_miesiac: "2022-08" })), ["ZAKRES_TARYFA"]);
});

test("G29: cena sprzed zmiany przy wyniku wstępnym ma własny tekst z liczbą miesięcy, przy 12 dzisiejszy", async () => {
  for (const [od, miesiacZmiany, okres, r, klucz] of [
    ["2026-03-01", "2026-07-01", "2026-05", 8, "zmiana_grupy_stara_cena_wstepny"],
    ["2025-12-01", "2026-07-01", "2026-05", 11, "zmiana_grupy_stara_cena_wstepny"],
    ["2025-11-01", "2026-07-01", "2026-05", 12, "zmiana_grupy_stara_cena"],
  ]) {
    const w = zloz(await granica(od, miesiacZmiany), { taryfa: "g13", okres_miesiac: okres });
    assert.equal(zg(w).klucz, klucz, `r = ${r}`);
    assert.equal(zg(w).wstawki.n, r);
    assert.equal(w.zakres.ciag_miesiace, r);
    if (r === 8) assert.ok(tekst(TEKSTY, klucz, { ...zg(w).wstawki, zmiana: "lipca 2026 r.", grupa: "G13" }).includes("Dane obejmują 8 pełnych miesięcy z rzędu"));
  }
});

test("zapisany zgloszenie.json nie ma nowych kluczy ani kodów, a zakres ma zwykłe klucze", async () => {
  for (const z of [await g2(), await zestawZ(dane(zmiana("2026-05-15", "G12")))]) {
    const w = zloz(z, { taryfa: z.tryb === "tauron" ? "g13" : "g12" });
    const j = json(w);
    assert.equal(j.zmianaGrupy, undefined);
    assert.equal(JSON.stringify(j).includes("zmianaGrupy"), false);
    assert.deepEqual(Object.keys(j.zakres).filter((k) => k !== "podstawa"), ["pelne_miesiace", "ciag_od", "ciag_do", "ciag_miesiace", "klasyfikacja"]);
    assert.equal(j.zakres.ciag_miesiace, 12);
  }
});

test("brzmienia zapowiedzi po zmianie grupy słowo w słowo", () => {
  const poczatek = "Dane obejmują {n} pełnych miesięcy z rzędu, od {od} do {do}. Dane sprzed {zmiana} mają inne strefy niż późniejsze, co zwykle oznacza zmianę grupy taryfowej. Od Twojej obecnej grupy zależy, czy policzymy też miesiące sprzed tej zmiany. Czy i jaki raport przygotujemy, zobaczysz po odpowiedziach na pytania o fakturę.";
  const raport = "W okresie, który policzymy, będą też miesiące sprzed {zmiana}. Policzymy je według Twojej obecnej grupy {grupa}. Dane obejmują {n} pełnych miesięcy z rzędu, a do pełnego raportu potrzeba 12, więc okres jest wystarczająco długi.";
  const formy = (t) => ({ jeden: t.replace("{n} pełnych miesięcy", "{n} pełny miesiąc"), kilka: t.replace("{n} pełnych miesięcy", "{n} pełne miesiące"), wiele: t });
  const oczekiwane = {
    zakres_zmiana_grupy: formy(poczatek),
    zmiana_grupy_raport: formy(raport),
    zakres_zmiana_grupy_wstepny: `${poczatek} Do pełnego raportu potrzeba 12 pełnych miesięcy z rzędu. Jeśli masz dane za brakujące miesiące, dodaj kolejny plik.`,
    faktura_miesiac_pomoc_zmiana_grupy: "Na liście są pełne miesiące od {zmiana}, bo wcześniej w Twoim pliku były inne strefy. Najlepiej przepisz fakturę za jeden z nich. Na starszej mogą być ceny dla poprzedniej grupy taryfowej, a do raportu potrzebujemy cen dla obecnej.",
    faktura_miesiac_pomoc_zmiana_grupy_bez_cen: "Na liście są pełne miesiące od {zmiana}, bo wcześniej w Twoim pliku były inne strefy. Najlepiej przepisz fakturę za jeden z nich.",
    faktura_r_przed_zmiana_grupy: "Od {zmiana} w Twoim pliku są inne strefy niż wcześniej. Ta faktura obejmuje czas sprzed tej zmiany, więc raport nie pokaże, co powinno być na fakturze. Mogą też być na niej ceny dla poprzedniej grupy taryfowej, a do raportu potrzebujemy cen dla obecnej. Jeśli masz fakturę za pełny miesiąc po tej zmianie, przepisz ją zamiast tej.",
    faktura_r_przed_zmiana_grupy_bez_cen: "Od {zmiana} w Twoim pliku są inne strefy niż wcześniej. Ta faktura obejmuje czas sprzed tej zmiany, więc raport nie pokaże, co powinno być na fakturze. Jeśli masz fakturę za pełny miesiąc po tej zmianie, przepisz ją zamiast tej.",
    faktura_opusty_zmiana_grupy: "W systemie opustów policzymy tylko miesiące od {zmiana}, bo wcześniej w Twoim pliku były inne strefy. Przygotujemy z nich raport z wynikiem wstępnym. Raport pokaże bilans energii w kWh, bez kwot w złotych i bez oceny magazynu. Dlatego pozostałych danych z faktury nie wpisuj. W kroku „Dodatkowe dane” podaj moc instalacji, bo od niej zależy, ile energii możesz odebrać z sieci.",
    faktura_opusty_za_krotko_zmiana_grupy: "W systemie opustów policzymy tylko miesiące od {zmiana}, bo wcześniej w Twoim pliku były inne strefy. To za krótki okres, więc nie przygotujemy raportu ani nie sprawdzimy obliczeń. Przygotuj zgłoszenie jeszcze raz, gdy dane obejmą co najmniej 6 pełnych miesięcy od tej zmiany.",
    zmiana_grupy_wstepny: "W okresie, który policzymy, będą też miesiące sprzed {zmiana}. Policzymy je według Twojej obecnej grupy {grupa}. Dane obejmują {n} pełnych miesięcy z rzędu, a do pełnego raportu potrzeba 12. Przygotujemy z nich raport z wynikiem wstępnym, bez oceny magazynu i zmian w umowie.",
    zmiana_grupy_stara_cena: "Do raportu potrzebujemy cen dla Twojej obecnej grupy {grupa}. Twoja faktura obejmuje czas sprzed {zmiana}, więc mogą na niej być ceny dla poprzedniej grupy. Jeśli masz nowszą fakturę, wróć do kroku „Faktura” i przepisz ją zamiast tej. Jeśli jej nie masz, możesz wysłać zgłoszenie i tak. Sprawdzimy ceny. Jeśli będą to ceny poprzedniej grupy, napiszemy do Ciebie z prośbą o ceny dla obecnej, a raport przygotujemy po Twojej odpowiedzi.",
    zmiana_grupy_stara_cena_wstepny: "Do raportu potrzebujemy cen dla Twojej obecnej grupy {grupa}. Twoja faktura obejmuje czas sprzed {zmiana}, więc mogą na niej być ceny dla poprzedniej grupy. Jeśli masz nowszą fakturę, wróć do kroku „Faktura” i przepisz ją zamiast tej. Jeśli jej nie masz, możesz wysłać zgłoszenie i tak. Sprawdzimy ceny. Jeśli będą to ceny poprzedniej grupy, napiszemy do Ciebie z prośbą o ceny dla obecnej, a raport przygotujemy po Twojej odpowiedzi. Dane obejmują {n} pełnych miesięcy z rzędu, a do pełnego raportu potrzeba 12, dlatego będzie to raport z wynikiem wstępnym, bez oceny magazynu i zmian w umowie.",
    zmiana_grupy_inna_wstepny: "Policzymy tylko miesiące od {zmiana}, bo nie znamy stref Twojej grupy taryfowej. Przygotujemy z nich raport z wynikiem wstępnym, bez oceny magazynu i zmian w umowie.",
    zmiana_grupy_inna_za_krotki: "Policzymy tylko miesiące od {zmiana}, bo nie znamy stref Twojej grupy taryfowej. Z tak krótkiego okresu nie przygotujemy raportu ani wyniku wstępnego. Te dane możesz wysłać i tak. Sprawdzimy na nich odczyt pliku i obliczenia.",
    zmiana_grupy_jeden_miesiac: "Od zmiany stref dane obejmują tylko jeden pełny miesiąc. To za mało, żeby sprawdzić, czy strefy w pliku pasują do Twojej obecnej grupy {grupa}, dlatego nie przygotujemy z nich raportu. Gdy minie następny pełny miesiąc, pobierz nowy plik i przygotuj zgłoszenie jeszcze raz. Te dane możesz wysłać i tak. Sprawdzimy na nich odczyt pliku i obliczenia.",
    sprawdzenie_bez_raportu_zmiana_grupy: "Z tego zgłoszenia nie przygotujemy raportu, bo od zmiany stref w pliku jest za mało pełnych miesięcy. Sprawdzimy na nich odczyt pliku i obliczenia.",
  };
  for (const [klucz, brzmienie] of Object.entries(oczekiwane)) assert.deepEqual(TEKSTY[klucz], brzmienie, klucz);
});
