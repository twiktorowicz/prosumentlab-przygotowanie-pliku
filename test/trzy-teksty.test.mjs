// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Opusty z wynikiem wstępnym, brakujące pola bez raportu i wstęp kroku 2 przy opustach. Dane wyłącznie z generatora.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { kluczBrakow, kluczBrzmienia } from "../app/lib/formularz.js";
import { przygotujZestaw } from "../app/lib/ogolny-zestaw.js";
import { zlozZgloszenieDoWyslania } from "../app/lib/zgloszenie-ogolny.js";
import { TEKSTY } from "../app/teksty.js";
import { generuj, generujEneaPortal, generujPgeEbok, generujTabele, ukladNieznany } from "../narzedzia/generator.mjs";

const HTML = readFileSync(new URL("../app/index.html", import.meta.url), "utf8");
const KOD = readFileSync(new URL("../app/main.js", import.meta.url), "utf8");

// Pełne miesiące od początku 2026 r.
const okres = (miesiace) => ({ od: "2026-01-01", do: new Date(Date.UTC(2026, miesiace, 0)).toISOString().slice(0, 10), ziarno: 5 });
const tauron = (miesiace) => generuj({ ...okres(miesiace), taryfa: "G11" }).bezNumerow;
const poZmianie = (od) => generuj({ od: "2025-11-01", do: "2026-10-31", ziarno: 5, taryfa: "G11", zmianaTaryfy: { od, taryfa: "G13" } }).bezNumerow;
const nieznany = (miesiace) => {
  const m = ukladNieznany(okres(miesiace));
  return generujTabele({ naglowki: m.naglowki, wiersze: m.wiersze });
};

async function zloz(plik, faktura = {}) {
  const zestaw = await przygotujZestaw([plik], { operator: "inny" });
  return zlozZgloszenieDoWyslania({ zestaw, formularz: { faktura }, numer: "K7M3-Q9TX", utworzono: "2026-11-19" });
}
const opusty = { system_rozliczenia: "opusty" };

test("opusty z wynikiem wstępnym: 6 i 11 miesięcy tak, 5 i 12 nie", async () => {
  for (const [miesiace, oczekiwane] of [[5, false], [6, true], [11, true], [12, false]]) {
    const plik = generuj({ od: "2025-01-01", do: new Date(Date.UTC(2025, miesiace, 0)).toISOString().slice(0, 10), ziarno: 5 }).bezNumerow;
    assert.equal((await zloz(plik, opusty)).opustyWstepny, oczekiwane, `${miesiace}`);
  }
  assert.equal((await zloz(tauron(8), { system_rozliczenia: "net_billing_rce" })).opustyWstepny, false);
  assert.equal((await zloz(tauron(8))).opustyWstepny, false);
});

test("opusty z wynikiem wstępnym: PGE i Enea tak, plik nieznany z 8 miesiącami nie", async () => {
  const enea = (await generujEneaPortal(okres(8))).xlsx;
  for (const plik of [generujPgeEbok(okres(8)).bajty, enea]) {
    const w = await zloz(plik, opusty);
    assert.equal(w.zakres.klasyfikacja, "wynik_wstepny");
    assert.equal(w.opustyWstepny, true);
  }
  const w = await zloz(nieznany(8), opusty);
  assert.equal(w.zakres.klasyfikacja, "wynik_wstepny", "plik nieznany ma zakres z dni");
  assert.equal(w.opustyWstepny, false);
});

test("opusty po zmianie grupy mają teksty o zmianie, nie zwykły wynik wstępny", async () => {
  const w = await zloz(poZmianie("2026-05-01"), opusty);
  assert.equal(w.zakres.klasyfikacja, "wynik_wstepny");
  assert.equal(w.zmianaGrupy.klucz, "faktura_opusty_zmiana_grupy");
  assert.equal(w.opustyWstepny, false);
});

test("brakujące pola: tekst bez raportu tylko w stanie „bez raportu”", async () => {
  const klucz = async (plik, faktura) => {
    const w = await zloz(plik, faktura);
    assert.ok(w.brakujace.length > 0);
    return kluczBrakow(w.bezRaportu);
  };
  const netBilling = { system_rozliczenia: "net_billing_rce" };
  assert.equal(await klucz(tauron(3)), "faktura_brak_obowiazkowych_bez_raportu");
  assert.equal(await klucz(tauron(8)), "faktura_brak_obowiazkowych");
  assert.equal(await klucz(poZmianie("2026-07-01"), netBilling), "faktura_brak_obowiazkowych");
  assert.equal(await klucz(poZmianie("2026-07-01"), { ...netBilling, taryfa: "inna" }), "faktura_brak_obowiazkowych_bez_raportu");
});

test("brakujące pola: klucz wybiera się w jednym miejscu strony", () => {
  assert.equal(KOD.split("kluczBrakow(").length - 1, 1);
  assert.doesNotMatch(KOD, /t\("faktura_brak_obowiazkowych/);
  assert.equal(KOD.split("tekstBrakow(").length - 1, 4, "definicja i trzy miejsca");
});

test("wstęp kroku 2 przy opustach ma pierwszeństwo przed Pstrykiem, trybem ogólnym i brakiem rysunku", () => {
  const dataset = { tekst: "faktura_wstep", tekstOgolny: "faktura_wstep_ogolny", tekstBezRysunku: "faktura_wstep_ogolny", tekstPstryk: "faktura_wstep_pstryk", tekstOpusty: "faktura_wstep_opusty" };
  for (const ogolny of [false, true]) {
    for (const pstryk of [false, true]) {
      assert.equal(kluczBrzmienia(dataset, { ogolny, bezRysunku: ogolny || pstryk, pstryk, opusty: true }), "faktura_wstep_opusty");
    }
  }
  // Po powrocie do net-billingu wraca wstęp jak dotąd.
  assert.equal(kluczBrzmienia(dataset, { ogolny: false, bezRysunku: true, pstryk: true, opusty: false }), "faktura_wstep_pstryk");
  assert.equal(kluczBrzmienia(dataset, { ogolny: true, bezRysunku: true, pstryk: false, opusty: false }), "faktura_wstep_ogolny");
  assert.equal(kluczBrzmienia(dataset, { ogolny: false, bezRysunku: false, pstryk: false, opusty: false }), "faktura_wstep");
  assert.match(HTML, /<p data-tekst="faktura_wstep"[^>]*data-tekst-opusty="faktura_wstep_opusty"/);
});

test("trzy brzmienia słowo w słowo", () => {
  assert.equal(TEKSTY.faktura_opusty_wstepny, "W systemie opustów przygotujemy z tych danych raport z wynikiem wstępnym. Raport pokaże bilans energii w kWh, bez kwot w złotych i bez oceny magazynu. Dlatego pozostałych danych z faktury nie wpisuj. W kroku „Dodatkowe dane” podaj moc instalacji, bo od niej zależy, ile energii możesz odebrać z sieci.");
  assert.equal(TEKSTY.faktura_brak_obowiazkowych_bez_raportu, "Bez tych danych nie sprawdzimy obliczeń: {pola}. Uzupełnij je, żeby przejść dalej.");
  assert.equal(TEKSTY.faktura_wstep_opusty, "W systemie opustów odpowiadasz w tym kroku tylko na pytanie, jak sprzedawca rozlicza energię oddaną do sieci.");
});

test("krok 4: wynik wstępny przy 6 i 11 miesiącach, bez względu na system rozliczenia; 5 i 12 nie", async () => {
  for (const [miesiace, oczekiwane] of [[5, false], [6, true], [11, true], [12, false]]) {
    const plik = generuj({ od: "2025-01-01", do: new Date(Date.UTC(2025, miesiace, 0)).toISOString().slice(0, 10), ziarno: 5 }).bezNumerow;
    for (const faktura of [opusty, { system_rozliczenia: "net_billing_rce" }, {}]) assert.equal((await zloz(plik, faktura)).wynikWstepny, oczekiwane, `${miesiace} ${faktura.system_rozliczenia}`);
  }
  assert.equal((await zloz(nieznany(8))).wynikWstepny, false);
});

test("krok 4: po zmianie grupy wynik wstępny wynika z zakresu w zgłoszeniu", async () => {
  const netBilling = { system_rozliczenia: "net_billing_rce" };
  const osiem = generuj({ od: "2026-03-01", do: "2026-10-31", ziarno: 5, taryfa: "G11", zmianaTaryfy: { od: "2026-07-01", taryfa: "G13" } }).bezNumerow;
  assert.equal((await zloz(poZmianie("2026-07-01"), { ...netBilling, taryfa: "g13" })).wynikWstepny, false, "G13, 12 miesięcy razem");
  assert.equal((await zloz(osiem, { ...netBilling, taryfa: "g13" })).wynikWstepny, true, "G13, 8 miesięcy razem");
  const inna = await zloz(poZmianie("2026-05-01"), { ...netBilling, taryfa: "inna" });
  assert.equal(inna.zakres.ciag_miesiace, 6);
  assert.equal(inna.wynikWstepny, true);
});

test("krok 4: cena z oferty znika przy wyniku wstępnym, bez raportu i w opustach, moc przy wyniku wstępnym tylko w net-billingu, produkcja ma tekst o 12 miesiącach", () => {
  assert.equal(TEKSTY.instalacja_produkcja_pomoc_krotko, "Znajdziesz ją w aplikacji falownika. Wpisz, jeśli ją znasz.");
  assert.match(KOD, /const krotko = bezRaportu \|\| Boolean\(wynik\?\.wynikWstepny\);/);
  assert.match(KOD, /\[\["#p-moc_pv_kwp", "moc-pomoc", bezRaportu \|\| \(krotko && !opusty\)\], \["#p-oferta_magazyn_cena_brutto_zl", "oferta-cena-pomoc", krotko \|\| opusty\]\]/);
  assert.match(KOD, /\$\("#produkcja-pomoc"\)\.textContent = t\(krotko \? "instalacja_produkcja_pomoc_niepotrzebna" : nieznany \? "instalacja_produkcja_pomoc_krotko" : "instalacja_produkcja_pomoc"\);/);
});
