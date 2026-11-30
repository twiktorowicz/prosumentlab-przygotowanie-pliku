// N66: lista grup taryfowych w formularzu i nazwy stref zależą od operatora sieci. Tabela poniżej
// to oczekiwanie zapisane osobno od kodu: grupy na liście, w których parach nazw stoją strefy
// i które grupy mają kilka stref.

import { test } from "node:test";
import assert from "node:assert/strict";

import { GRUPY_OPERATORA, grupyOperatora, kluczNazwStref, polaCen } from "../app/lib/taryfy.js";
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
