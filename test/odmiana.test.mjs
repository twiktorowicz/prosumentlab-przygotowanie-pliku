// Formy liczby, wstawki i polski zapis dat w tekstach dla klienta.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formaLiczby,
  wypelnij,
  tekst,
  dataPolska,
  znacznikPolski,
  miesiacZRokiem,
  kwhDoWyswietlenia,
} from "../app/lib/odmiana.js";

test("formy liczby: pełna reguła polska", () => {
  const oczekiwane = {
    1: "jeden", 2: "kilka", 3: "kilka", 4: "kilka", 5: "wiele", 11: "wiele", 12: "wiele", 13: "wiele",
    14: "wiele", 15: "wiele", 21: "wiele", 22: "kilka", 24: "kilka", 25: "wiele", 102: "kilka", 112: "wiele", 0: "wiele",
  };
  for (const [n, forma] of Object.entries(oczekiwane)) assert.equal(formaLiczby(+n), forma, n);
});

test("wstawki: wszystkie podane, nieznana albo brakująca to błąd", () => {
  assert.equal(wypelnij("Plik {plik}, zgłoszenie {numer}.", { plik: "a.zip", numer: "K7M3-Q9TX" }), "Plik a.zip, zgłoszenie K7M3-Q9TX.");
  assert.throws(() => wypelnij("Plik {plik}.", {}));
  assert.throws(() => wypelnij("Plik {nieznana}.", { nieznana: "x" }));
});

test("wstawka zakończona skrótem „r.” na końcu zdania: bez podwójnej kropki", () => {
  assert.equal(wypelnij("od {od} do {do}. To wystarczy.", { od: "stycznia 2025 r.", do: "stycznia 2026 r." }), "od stycznia 2025 r. do stycznia 2026 r. To wystarczy.");
  assert.equal(wypelnij("Dane od {od} do {do}.", { od: "1.07.2024 r.", do: "31.07.2024 r." }), "Dane od 1.07.2024 r. do 31.07.2024 r.");
  assert.equal(wypelnij("Plik {plik}.", { plik: "a.zip" }), "Plik a.zip.", "zwykła wstawka zachowuje kropkę");
  assert.equal(wypelnij("({data}).", { data: "25.10.2026 r., 03:00" }), "(25.10.2026 r., 03:00).");
});

test("tekst z formami liczby", () => {
  const TEKSTY = {
    zakres: { jeden: "{n} pełny miesiąc", kilka: "{n} pełne miesiące", wiele: "{n} pełnych miesięcy" },
    prosty: "Numer {numer}.",
  };
  assert.equal(tekst(TEKSTY, "zakres", { n: 1 }), "1 pełny miesiąc");
  assert.equal(tekst(TEKSTY, "zakres", { n: 22 }), "22 pełne miesiące");
  assert.equal(tekst(TEKSTY, "zakres", { n: 12 }), "12 pełnych miesięcy");
  assert.equal(tekst(TEKSTY, "prosty", { numer: "K7M3-Q9TX" }), "Numer K7M3-Q9TX.");
  assert.throws(() => tekst(TEKSTY, "brak"));
  assert.throws(() => tekst(TEKSTY, "zakres", {}), "forma liczby wymaga {n}");
});

test("daty: dzień bez zera wiodącego, miesiąc z dwoma cyframi, „r.”", () => {
  assert.equal(dataPolska({ rok: 2022, miesiac: 11, dzien: 19 }), "19.11.2022 r.");
  assert.equal(dataPolska({ rok: 2024, miesiac: 7, dzien: 1 }), "1.07.2024 r.");
  assert.equal(znacznikPolski("2026-10-25 03:00"), "25.10.2026 r., 03:00");
  assert.equal(znacznikPolski("2026-01-05 24:00"), "5.01.2026 r., 24:00");
  // Układ liczony z dni (eBOK PGE) podaje w blokadzie sprzeczności sam dzień.
  assert.equal(znacznikPolski("2026-10-25"), "25.10.2026 r.");
  assert.throws(() => znacznikPolski("2026-10-25 3:00"), /oczekiwany znacznik/);
});

test("miesiąc z rokiem w dopełniaczu", () => {
  const nazwy = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"];
  assert.equal(miesiacZRokiem(2025, 1, nazwy), "stycznia 2025 r.");
  assert.equal(miesiacZRokiem(2026, 10, nazwy), "października 2026 r.");
});

test("kWh do wyświetlenia: zaokrąglenie połówek w górę, odstęp tysięcy od pięciu cyfr", () => {
  assert.equal(kwhDoWyswietlenia(0), "0");
  assert.equal(kwhDoWyswietlenia(499), "0");
  assert.equal(kwhDoWyswietlenia(500), "1");
  assert.equal(kwhDoWyswietlenia(357049), "357");
  assert.equal(kwhDoWyswietlenia(4321400), "4321");
  assert.equal(kwhDoWyswietlenia(16_000_000), "16 000");
  assert.equal(kwhDoWyswietlenia(1_234_567_890), "1 234 568");
});
