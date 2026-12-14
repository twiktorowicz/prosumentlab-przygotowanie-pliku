// Podpowiedź okresu rocznej produkcji w kroku 4: z ciągu pełnych miesięcy z zakresu zgłoszenia i dzisiejszej daty
// funkcja wskazuje wartość z listy okresów (rok albo ostatnie 12 miesięcy) i granice okna, albo nic. Okno to ostatnie
// 12 miesięcy ciągu, to samo, z którego raport liczy produkcję. Dane tylko z generatora.

import { test } from "node:test";
import assert from "node:assert/strict";

import { okresyProdukcji, podpowiedzOkresuProdukcji } from "../app/lib/formularz.js";
import { podpowiedzOkresuZestawu, przygotujZestaw } from "../app/lib/ogolny-zestaw.js";
import { wypelnij } from "../app/lib/odmiana.js";
import { TEKSTY } from "../app/teksty.js";
import { generuj, generujElicznikDane, generujEneaPortal, generujPgeEbok, generujTabele, ukladNieznany } from "../narzedzia/generator.mjs";

const DZIS = "2026-12-14";

// Zakres z ciągiem od miesiąca `od` do miesiąca `doM` (RRRR-MM) o podanej z góry liczbie miesięcy: liczby wpisane ręcznie
// w tabeli, żeby test nie liczył miesięcy tym samym kodem, który sprawdza.
const zakres = (od, doM, n) => ({ pelne_miesiace: n, ciag_od: od, ciag_do: doM, ciag_miesiace: n, klasyfikacja: n >= 12 ? "raport" : n >= 6 ? "wynik_wstepny" : "za_krotki" });

test("podpowiedź okresu: tabela z ciągiem i dzisiejszą datą, wiersz po wierszu", () => {
  const tabela = [
    // [ciąg od, ciąg do, miesięcy, dziś, oczekiwany wynik]
    ["2025-01", "2025-12", 12, "2026-12-14", { okres: "2025", od: "2025-01", do: "2025-12" }],
    ["2024-01", "2025-12", 24, "2026-12-14", { okres: "2025", od: "2025-01", do: "2025-12" }],
    ["2025-12", "2026-11", 12, "2026-12-14", { okres: "ostatnie_12_miesiecy", od: "2025-12", do: "2026-11" }],
    ["2024-06", "2026-11", 30, "2026-12-14", { okres: "ostatnie_12_miesiecy", od: "2025-12", do: "2026-11" }],
    ["2025-11", "2026-10", 12, "2026-12-14", null],
    ["2026-01", "2026-11", 11, "2026-12-14", null],
    ["2022-01", "2022-12", 12, "2026-12-14", null],
    ["2026-01", "2026-12", 12, "2027-01-10", { okres: "2026", od: "2026-01", do: "2026-12" }],
    ["2026-02", "2027-01", 12, "2027-02-10", { okres: "ostatnie_12_miesiecy", od: "2026-02", do: "2027-01" }],
  ];
  for (const [od, doM, n, dzis, oczekiwany] of tabela) {
    assert.deepEqual(podpowiedzOkresuProdukcji(zakres(od, doM, n), dzis), oczekiwany, `${od} – ${doM}, dziś ${dzis}`);
  }
});

test("podpowiedź okresu: gdy pasują rok i ostatnie 12 miesięcy, jest rok; rok spoza listy nie jest podpowiedzią", () => {
  // Styczeń–grudzień 2026 przy dacie ze stycznia 2027: okno kończy się w miesiącu tuż przed dzisiejszym i jest rokiem z listy.
  assert.equal(podpowiedzOkresuProdukcji(zakres("2026-01", "2026-12", 12), "2027-01-31").okres, "2026");
  // Rok 2026 nie jest jeszcze na liście w grudniu 2026 (lista kończy się na roku 2025), a okno nie kończy się w listopadzie.
  assert.equal(podpowiedzOkresuProdukcji(zakres("2026-01", "2026-12", 12), DZIS), null);
  // Najstarszy rok z listy (trzy lata wstecz) jeszcze jest podpowiedzią, rok czwarty już nie.
  assert.equal(podpowiedzOkresuProdukcji(zakres("2023-01", "2023-12", 12), DZIS).okres, "2023");
});

test("podpowiedź okresu: bez daty, bez zakresu, bez ciągu i z ciągiem krótszym niż 12 miesięcy nie ma podpowiedzi", () => {
  const rok2025 = zakres("2025-01", "2025-12", 12);
  assert.equal(podpowiedzOkresuProdukcji(rok2025, undefined), null);
  assert.equal(podpowiedzOkresuProdukcji(rok2025, null), null);
  assert.equal(podpowiedzOkresuProdukcji(rok2025, ""), null);
  assert.equal(podpowiedzOkresuProdukcji(rok2025, "wczoraj"), null);
  assert.equal(podpowiedzOkresuProdukcji(null, DZIS), null);
  assert.equal(podpowiedzOkresuProdukcji(undefined, DZIS), null);
  assert.equal(podpowiedzOkresuProdukcji({ pelne_miesiace: 0, ciag_miesiace: 0, klasyfikacja: "za_krotki" }, DZIS), null, "bez pełnego miesiąca");
  // Ciąg krótszy niż 12 miesięcy: raport nie liczy wtedy produkcji, nawet gdy ciąg kończy się w miesiącu przed dzisiejszym.
  assert.equal(podpowiedzOkresuProdukcji(zakres("2026-06", "2026-11", 6), DZIS), null);
});

test("podpowiedź okresu: każda podpowiedź jest na liście okresów z tej samej daty", () => {
  const ciagi = [["2025-01", "2025-12", 12], ["2024-01", "2025-12", 24], ["2025-12", "2026-11", 12], ["2023-01", "2023-12", 12], ["2026-01", "2026-12", 12], ["2026-02", "2027-01", 12]];
  let podpowiedzi = 0;
  for (const dzis of ["2026-12-14", "2027-01-10", "2027-02-10", "2026-01-05", "2028-03-01"]) {
    const lista = okresyProdukcji(dzis);
    for (const [od, doM, n] of ciagi) {
      const p = podpowiedzOkresuProdukcji(zakres(od, doM, n), dzis);
      if (p === null) continue;
      podpowiedzi++;
      assert.ok(lista.includes(p.okres), `${od} – ${doM}, dziś ${dzis}: ${p.okres}`);
    }
  }
  assert.ok(podpowiedzi >= 5, "tabela ma też podpowiedzi, nie same braki");
});

// --- Układ plików: podpowiedź tylko wtedy, gdy zakres liczy silnik -------------------------------------------

test("podpowiedź okresu według układu: Taurona, pge_ebok, elicznik_dane i enea_portal z podpowiedzią, nieznany bez niej", async () => {
  const eNea = await generujEneaPortal({ od: "2025-01-01", do: "2025-12-31" });
  const przypadki = [
    ["tauron", generuj({ od: "2025-01-01", do: "2025-12-31", ziarno: 3 }).surowy],
    ["pge_ebok", generujPgeEbok({ od: "2025-01-01", do: "2025-12-31" }).bajty],
    ["elicznik_dane", generujElicznikDane({ od: "2025-01-01", do: "2025-12-31" }).bajty],
    ["enea_portal", eNea.xlsx],
  ];
  for (const [nazwa, bajty] of przypadki) {
    const zestaw = await przygotujZestaw([bajty]);
    const z = nazwa === "tauron" ? zestaw.tauron.wynik.analiza.zakres : zestaw.zakres;
    assert.equal(z.ciag_miesiace, 12, nazwa);
    assert.deepEqual(podpowiedzOkresuZestawu(zestaw, z, DZIS), { okres: "2025", od: "2025-01", do: "2025-12" }, nazwa);
    // Ta sama funkcja z dzisiejszą datą, przy której rok nie pasuje: brak podpowiedzi.
    assert.equal(podpowiedzOkresuZestawu(zestaw, z, "2029-06-01"), null, `${nazwa}, rok poza listą`);
    assert.equal(podpowiedzOkresuZestawu(zestaw, z, undefined), null, `${nazwa}, bez daty`);
  }
  // Ostatnie 12 miesięcy w układzie z importem w silniku.
  const pge = await przygotujZestaw([generujPgeEbok({ od: "2025-12-01", do: "2026-11-30" }).bajty]);
  assert.deepEqual(podpowiedzOkresuZestawu(pge, pge.zakres, DZIS), { okres: "ostatnie_12_miesiecy", od: "2025-12", do: "2026-11" });
  // Układ nieznany ma zakres z dni, ale go nie liczy silnik: bez podpowiedzi, choć ciąg ma 12 miesięcy.
  const u = ukladNieznany({ od: "2025-01-01", do: "2025-12-31" });
  const nieznany = await przygotujZestaw([generujTabele({ naglowki: u.naglowki, wiersze: u.wiersze })], { operator: "inny" });
  assert.equal(nieznany.uklad, "nieznany");
  assert.equal(nieznany.zakres?.ciag_miesiace, 12, "zakres z dni jest, więc test sprawdza warunek układu");
  assert.equal(podpowiedzOkresuZestawu(nieznany, nieznany.zakres, DZIS), null);
  // Brak plików i brak zestawu.
  const pusty = await przygotujZestaw([]);
  assert.equal(podpowiedzOkresuZestawu(pusty, zakres("2025-01", "2025-12", 12), DZIS), null);
  assert.equal(podpowiedzOkresuZestawu(null, null, DZIS), null);
});

// --- Teksty ---------------------------------------------------------------------------------------------------

test("teksty podpowiedzi okresu produkcji słowo w słowo, ze wstawkami {rok}, {od} i {do}", () => {
  assert.equal(TEKSTY.instalacja_produkcja_podpowiedz_rok, "Raport policzymy z danych za rok {rok}, więc najlepiej wpisz produkcję za ten sam rok.");
  assert.equal(TEKSTY.instalacja_produkcja_podpowiedz_12, "Raport policzymy z danych za ostatnie 12 miesięcy, od {od} do {do}, więc najlepiej wpisz produkcję za ten sam okres.");
  assert.equal(wypelnij(TEKSTY.instalacja_produkcja_podpowiedz_rok, { rok: "2025" }), "Raport policzymy z danych za rok 2025, więc najlepiej wpisz produkcję za ten sam rok.");
  assert.equal(
    wypelnij(TEKSTY.instalacja_produkcja_podpowiedz_12, { od: "grudnia 2025 r.", do: "listopada 2026 r." }),
    "Raport policzymy z danych za ostatnie 12 miesięcy, od grudnia 2025 r. do listopada 2026 r., więc najlepiej wpisz produkcję za ten sam okres.",
  );
});
