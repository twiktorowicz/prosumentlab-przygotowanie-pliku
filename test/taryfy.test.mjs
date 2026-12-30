// N66: lista grup taryfowych w formularzu i nazwy stref zależą od operatora sieci. Tabela poniżej
// to oczekiwanie zapisane osobno od kodu: grupy na liście, w których parach nazw stoją strefy
// i które grupy mają kilka stref.

import { test } from "node:test";
import assert from "node:assert/strict";

import { GRUPY_OPERATORA, grupyOperatora, kluczNazwStref, polaCen, ETYKIETY_STREF, taryfaNiezgodnaZEtykietami, kluczWskazowkiStref } from "../app/lib/taryfy.js";
import { STREFY } from "../app/lib/formularz.js";
import { OPERATORZY } from "../app/lib/ogolny.js";
import { TEKSTY } from "../app/teksty.js";

// operator -> { grupy na liście, klucz nazw stref dla każdej grupy z kilkoma strefami }
const OCZEKIWANE = {
  tauron_dystrybucja: { grupy: ["g11", "g12", "g12w", "g13", "inna"], nazwy: { g12: "strefy_g12", g12w: "strefy_g12w", g13: "strefy_g13" } },
  pge_dystrybucja: { grupy: ["g11", "g12", "g12w", "g12n", "inna"], nazwy: { g12: "strefy_g12", g12w: "strefy_g12", g12n: "strefy_g12" } },
  enea_operator: { grupy: ["g11", "g12", "g12w", "inna"], nazwy: { g12: "strefy_g12", g12w: "strefy_g12w" } },
  energa_operator: { grupy: ["g11", "g12", "g12w", "g12r", "inna"], nazwy: { g12: "strefy_g12", g12w: "strefy_g12", g12r: "strefy_g12w" } },
  stoen_operator: { grupy: ["g11", "g12", "g12w", "g12as", "inna"], nazwy: { g12: "strefy_g12", g12w: "strefy_g12", g12as: "strefy_g12" } },
  inny: { grupy: ["g11", "g12", "g12w", "inna"], nazwy: { g12: "strefy_ogolne_2", g12w: "strefy_ogolne_2" } },
};

test("N66: każdy operator ma listę grup i nazwy stref zgodne z tabelą", () => {
  assert.deepEqual(Object.keys(GRUPY_OPERATORA).sort(), [...OPERATORZY].sort(), "wszyscy operatorzy z listy wyboru, i tylko oni");
  for (const [operator, { grupy, nazwy }] of Object.entries(OCZEKIWANE)) {
    assert.deepEqual(grupyOperatora(operator), grupy, `${operator}: grupy na liście`);
    for (const grupa of grupy) {
      const klucz = nazwy[grupa] ?? null;
      assert.equal(kluczNazwStref(operator, grupa), klucz, `${operator} ${grupa}: nazwy stref`);
    }
  }
});

test("N66: operator nieznany albo pusty dostaje listę operatora „inny”, grupy poza listą nie mają nazw stref", () => {
  for (const operator of ["", null, undefined, "nieznany"]) {
    assert.deepEqual(grupyOperatora(operator), OCZEKIWANE.inny.grupy, String(operator));
    assert.equal(kluczNazwStref(operator, "g12"), "strefy_ogolne_2", String(operator));
  }
  // G13 ma tylko Tauron: u pozostałych operatorów grupa spoza listy nie ma nazw.
  assert.equal(kluczNazwStref("pge_dystrybucja", "g13"), null);
  assert.equal(kluczNazwStref("tauron_dystrybucja", "g12n"), null);
  assert.equal(kluczNazwStref("tauron_dystrybucja", "inna"), null);
  assert.equal(kluczNazwStref("tauron_dystrybucja", "g11"), null);
  assert.equal(kluczNazwStref("tauron_dystrybucja", ""), null);
});

test("N66: każda grupa na liście ma opcję z tekstem, grupa z kilkoma strefami ma nazwy w liczbie stref, a „inna” jest ostatnia", () => {
  for (const operator of OPERATORZY) {
    const grupy = grupyOperatora(operator);
    assert.equal(grupy.at(-1), "inna", `${operator}: „inna” na końcu listy`);
    assert.equal(new Set(grupy).size, grupy.length, `${operator}: bez powtórzeń`);
    for (const grupa of grupy) {
      assert.equal(typeof TEKSTY.opcje_taryfa[grupa], "string", `${operator}: opcja ${grupa}`);
      if ((STREFY[grupa] ?? 0) > 1) {
        const klucz = kluczNazwStref(operator, grupa);
        assert.ok(klucz in TEKSTY, `${operator} ${grupa}: klucz ${klucz}`);
        assert.equal(TEKSTY[klucz].length, STREFY[grupa], `${operator} ${grupa}: liczba nazw`);
      }
    }
  }
});

test("N66: dwie ceny w nowych grupach dwustrefowych, G13 trzy", () => {
  for (const grupa of ["g12", "g12w", "g12n", "g12r", "g12as"]) assert.equal(STREFY[grupa], 2, grupa);
  assert.equal(STREFY.g13, 3);
  assert.equal(STREFY.g11, 1);
});

// Układ pól ceny: jedno pole czy pola stref i ile ich jest. Wejście: sprzedawca, rodzaj ceny, grupa, wybór klienta przy
// grupie „inna”, liczba pól stref z wpisaną ceną (do ostatniej wpisanej), liczba pól stref pokazanych ostatnio
// i liczba stref grupy „inna”.
const BAZA = { sprzedawca: "tauron_sprzedaz", rodzajCeny: "stala", taryfa: "g12", wyborInnej: "jedna", wpisanychDo: 0, ostatnioPokazane: 0, strefInnej: 1 };
const liczba = (zmiany) => polaCen({ ...BAZA, ...zmiany }).liczba;

test("N67: Pstryk z ceną stałą ma jedno pole ceny bez względu na grupę, inny sprzedawca pola stref", () => {
  for (const taryfa of ["g11", "g12", "g12w", "g13", "g12n", "g12r", "g12as", "inna", ""]) {
    assert.equal(liczba({ sprzedawca: "pstryk", taryfa, wyborInnej: "strefy", wpisanychDo: 3, ostatnioPokazane: 3 }), 0, `pstryk, ${taryfa || "bez grupy"}`);
  }
  assert.deepEqual([liczba({ taryfa: "g12" }), liczba({ taryfa: "g12w" }), liczba({ taryfa: "g13" }), liczba({ taryfa: "g12as" })], [2, 2, 3, 2]);
  assert.equal(liczba({ taryfa: "g11" }), 0);
  for (const sprzedawca of ["tauron_sprzedaz", "pge_obrot", "eon", "inny", ""]) assert.equal(liczba({ sprzedawca, taryfa: "g12" }), 2, sprzedawca || "bez sprzedawcy");
});

test("pola ceny: cena dynamiczna ma jedno pole, brak rodzaju ceny jak cena stała", () => {
  assert.equal(liczba({ rodzajCeny: "dynamiczna", taryfa: "g13", wpisanychDo: 3 }), 0);
  assert.equal(liczba({ rodzajCeny: "", taryfa: "g13" }), 3);
});

test("pola ceny: grupa „inna” ma wybór jednej ceny albo cen w strefach", () => {
  assert.deepEqual([polaCen({ ...BAZA, taryfa: "inna" }).wyborTrybu, liczba({ taryfa: "inna" })], [true, 0]);
  assert.equal(liczba({ taryfa: "inna", wyborInnej: "strefy", strefInnej: 3 }), 3);
});

test("N68: grupa z mniejszą liczbą stref zostawia pola z wpisanymi cenami (G13 zmienione na G12)", () => {
  assert.equal(liczba({ taryfa: "g12", wpisanychDo: 3 }), 3, "trzecia cena wpisana: trzy pola");
  assert.equal(liczba({ taryfa: "g12", wpisanychDo: 1 }), 2);
  assert.equal(liczba({ taryfa: "g13", wpisanychDo: 2 }), 3);
  assert.equal(polaCen({ ...BAZA, taryfa: "g12", wpisanychDo: 3 }).znane, true);
});

test("N68: bez grupy pola stref zostają tylko przy wpisanych cenach, w liczbie ostatnio pokazanych", () => {
  const sierota = polaCen({ ...BAZA, taryfa: "", wpisanychDo: 2, ostatnioPokazane: 2 });
  assert.deepEqual([sierota.osierocone, sierota.liczba, sierota.znane], [true, 2, false]);
  assert.equal(liczba({ taryfa: "", wpisanychDo: 3, ostatnioPokazane: 2 }), 3);
  assert.equal(liczba({ taryfa: "", wpisanychDo: 0, ostatnioPokazane: 2 }), 0, "ceny wyczyszczone: jedno pole");
  assert.equal(liczba({ taryfa: "", wpisanychDo: 2, ostatnioPokazane: 0 }), 0, "pola stref jeszcze nie były pokazane");
  assert.equal(polaCen({ ...BAZA, taryfa: "g12", wpisanychDo: 2, ostatnioPokazane: 2 }).osierocone, false);
});

// --- Grupa z formularza a etykiety stref w pliku Taurona -------------------------------------------
// Oczekiwane etykiety zapisane osobno od kodu. Niezgodność (prawda): w G11 i G13 etykieta spoza etykiet
// grupy; w G12 i G12w (etykiet nie znamy) wszystkie etykiety zbioru z G11 albo wszystkie z G13, także
// zbiór częściowy; pozostałe grupy i brak wyboru bez sprawdzenia.

const G13 = ["Szczyt przedpołudniowy", "Szczyt popołudniowy", "Reszta dnia"];

test("znane etykiety G11 i G13 (stała) i tylko one", () => {
  assert.deepEqual(Object.keys(ETYKIETY_STREF).sort(), ["g11", "g13"]);
  assert.deepEqual([...ETYKIETY_STREF.g11], ["Cała doba"]);
  assert.deepEqual([...ETYKIETY_STREF.g13], G13);
  assert.equal(Object.isFrozen(ETYKIETY_STREF), true);
});

const PRZYPADKI_NIEZGODNOSCI = [
  ["g13", G13, false],
  ["g13", ["Reszta dnia"], false],
  ["g13", ["Cała doba"], true],
  ["g13", ["Reszta dnia", "X"], true],
  ["g11", ["Cała doba"], false],
  ["g11", G13, true],
  ["g12", G13, true],
  ["g12", ["Reszta dnia", "Szczyt popołudniowy"], true],
  ["g12", ["Cała doba"], true],
  ["g12", ["Strefa dzienna", "Strefa nocna"], false],
  ["g12", ["Cała doba", "Reszta dnia"], false],
  ["g12w", ["Strefa dzienna", "Strefa nocna"], false],
  ["g12w", G13, true],
  ["g12w", ["Cała doba"], true],
  ["inna", G13, false],
  ["g12n", G13, false],
  ["g12r", G13, false],
  ["g12as", G13, false],
  ["g12r", ["Cała doba"], false],
  ["", G13, false],
  [undefined, G13, false],
  ["g11", [], false],
  ["g13", [], false],
  ["g12", [], false],
];

test("reguła niezgodności grupy z etykietami: tabela przypadków (tablica i Set)", () => {
  for (const [grupa, etykiety, oczekiwane] of PRZYPADKI_NIEZGODNOSCI) {
    const opis = `${JSON.stringify(grupa)} + ${JSON.stringify(etykiety)}`;
    assert.equal(taryfaNiezgodnaZEtykietami(grupa, etykiety), oczekiwane, opis);
    assert.equal(taryfaNiezgodnaZEtykietami(grupa, new Set(etykiety)), oczekiwane, `${opis} (Set)`);
  }
});

test("reguła niezgodności: bez ciągu (null) nie ma błędu, a wielkość liter i spacje w etykiecie mają znaczenie", () => {
  for (const g of ["g11", "g12", "g12w", "g13"]) assert.equal(taryfaNiezgodnaZEtykietami(g, null), false, g);
  assert.equal(taryfaNiezgodnaZEtykietami("g13", ["reszta dnia"]), true);
  assert.equal(taryfaNiezgodnaZEtykietami("g11", ["Cała doba "]), true);
});

test("wskazówka pod polami stref: G13 Taurona przy trzech polach, dwie nazwane strefy przy dwóch, inaczej żadna", () => {
  const wskazowka = (operator, taryfa, liczba) => kluczWskazowkiStref(kluczNazwStref(operator, taryfa), liczba);
  assert.equal(wskazowka("tauron_dystrybucja", "g13", 3), "strefy_nazwy_pomoc_3");
  assert.equal(wskazowka("tauron_dystrybucja", "g12", 2), "strefy_nazwy_pomoc");
  assert.equal(wskazowka("tauron_dystrybucja", "g12w", 2), "strefy_nazwy_pomoc");
  assert.equal(wskazowka("enea_operator", "g12w", 2), "strefy_nazwy_pomoc");
  // Więcej pól niż nazw w grupie: ceny z G13 po zmianie na G12 i cztery ceny z grupy „inna” po zmianie na G13.
  assert.equal(wskazowka("tauron_dystrybucja", "g12", 3), null);
  assert.equal(wskazowka("tauron_dystrybucja", "g13", 4), null);
  assert.equal(wskazowka("tauron_dystrybucja", "g13", 0), null, "cena dynamiczna: pól stref nie ma");
  assert.equal(wskazowka("inny", "g12", 2), null, "ogólne nazwy stref nie pochodzą z taryfy");
  assert.equal(wskazowka("tauron_dystrybucja", "inna", 2), null);
  assert.equal(wskazowka("tauron_dystrybucja", "", 3), null);
});
