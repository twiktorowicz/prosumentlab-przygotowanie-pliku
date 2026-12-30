// Stan ceny: przejścia między sprzedawcami, rodzajami ceny i polami (app/lib/stan-ceny.js). Kwoty są zmyślone.
//
// Atrapa strony powtarza kolejność z main.js: najpierw zmienia się odpowiedź (pole wyboru już ma nową wartość),
// potem przejście w module, a na końcu pola ceny są rysowane od nowa.
import { test } from "node:test";
import assert from "node:assert/strict";
import { nowyStanCeny, przejscie, zapiszPola, narysujPole } from "../app/lib/stan-ceny.js";
import { polaCen } from "../app/lib/taryfy.js";
import { czytajFormularz } from "../app/lib/formularz.js";

function strona() {
  const stan = nowyStanCeny();
  const radia = { sprzedawca: "", rodzaj_ceny: "", rodzaj_umowy: "", taryfa: "" };
  let jedna = null;
  let strefy = [];
  let ostatnioPokazane = 0;
  const rysuj = () => {
    zapiszPola(stan, { jedna, strefy });
    const wpisanychDo = stan.strefy.reduce((o, c, i) => (c.trim() !== "" ? i + 1 : o), 0);
    const { liczba } = polaCen({
      sprzedawca: radia.sprzedawca, rodzajCeny: radia.rodzaj_ceny, taryfa: radia.taryfa, wyborInnej: "jedna", wpisanychDo, ostatnioPokazane, strefInnej: 1,
    });
    if (liczba > 0) {
      ostatnioPokazane = liczba;
      jedna = null;
      strefy = Array.from({ length: liczba }, (_, i) => stan.strefy[i] ?? "");
    } else {
      jedna = narysujPole(stan);
      strefy = [];
    }
  };
  const odpowiedz = (pole, wartosc) => {
    if (pole === "rodzaj_umowy") assert.equal(radia.rodzaj_ceny, "stala", "rodzaj umowy można wybrać tylko, gdy pytanie jest widoczne");
    radia[pole] = wartosc;
    if (pole === "sprzedawca" || pole === "rodzaj_ceny") {
      const nowe = przejscie(stan, { sprzedawca: radia.sprzedawca, rodzajCeny: radia.rodzaj_ceny, rodzajUmowy: radia.rodzaj_umowy });
      radia.rodzaj_ceny = nowe.rodzajCeny;
      radia.rodzaj_umowy = nowe.rodzajUmowy;
    }
    if (["taryfa", "rodzaj_ceny", "sprzedawca"].includes(pole)) rysuj();
  };
  rysuj();
  return {
    sprzedawca: (w) => odpowiedz("sprzedawca", w),
    rodzaj: (w) => odpowiedz("rodzaj_ceny", w),
    umowa: (w) => odpowiedz("rodzaj_umowy", w),
    taryfa: (w) => odpowiedz("taryfa", w),
    wpisz(w) {
      assert.notEqual(jedna, null, "na stronie stoi pole pojedyncze");
      jedna = w;
    },
    wpiszStrefy(...ceny) {
      assert.equal(strefy.length, ceny.length, "liczba pól stref");
      strefy = ceny;
    },
    get pole() {
      return jedna;
    },
    get strefy() {
      return strefy;
    },
    get rodzajCeny() {
      return radia.rodzaj_ceny;
    },
    get rodzajUmowy() {
      return radia.rodzaj_umowy;
    },
    // Dane, które strona oddaje do formularza: tylko widoczne pola.
    dane() {
      return czytajFormularz(
        { faktura: { sprzedawca: radia.sprzedawca, taryfa: radia.taryfa, rodzaj_ceny: radia.rodzaj_ceny, rodzaj_umowy: radia.rodzaj_umowy, cena_energii_netto_zl_kwh: strefy.length > 0 ? strefy : (jedna ?? "") } },
        { operator: "tauron_dystrybucja", dzisiaj: "2026-12-30" },
      ).raport;
    },
  };
}

const TAURON = "tauron_sprzedaz";
const PGE = "pge_obrot";
const G13 = ["0,71", "0,93", "0,42"];

// Tauron, cena stała, grupa G11 z ceną 0,61.
function tauronG11() {
  const s = strona();
  s.sprzedawca(TAURON);
  s.rodzaj("stala");
  s.taryfa("g11");
  s.wpisz("0,61");
  return s;
}

test("P1: cena G11, stawki G13, Pstryk i powrót: każda kwota w swoim polu", () => {
  const s = tauronG11();
  s.taryfa("g13");
  s.wpiszStrefy(...G13);
  s.sprzedawca("pstryk");
  assert.equal(s.pole, "", "u Pstryka pole puste");
  s.sprzedawca(TAURON);
  assert.equal(s.rodzajCeny, "stala");
  assert.deepEqual(s.strefy, G13);
  s.taryfa("g11");
  assert.equal(s.pole, "0,61");
  s.rodzaj("dynamiczna");
  assert.equal(s.pole, "", "średniej dynamicznej nikt nie podał");
});

test("P2: stawki G13 bez pola pojedynczego, potem Pstryk: pole puste", () => {
  const s = strona();
  s.sprzedawca(TAURON);
  s.rodzaj("stala");
  s.taryfa("g13");
  s.wpiszStrefy(...G13);
  s.sprzedawca("pstryk");
  assert.equal(s.pole, "");
});

test("P3: cena stała i średnia dynamiczna Taurona nie mieszają się", () => {
  const s = tauronG11();
  s.rodzaj("dynamiczna");
  assert.equal(s.pole, "");
  s.wpisz("-0,12");
  s.rodzaj("stala");
  assert.equal(s.pole, "0,61", "ujemna nie wchodzi do ceny stałej");
  s.rodzaj("dynamiczna");
  assert.equal(s.pole, "-0,12");
});

test("P4: średnia dynamiczna osobna dla każdego sprzedawcy i wraca po powrocie", () => {
  const s = strona();
  s.sprzedawca(TAURON);
  s.rodzaj("dynamiczna");
  s.wpisz("0,37");
  s.sprzedawca(PGE);
  assert.equal(s.pole, "");
  s.wpisz("0,48");
  s.sprzedawca(TAURON);
  assert.equal(s.pole, "0,37");
  s.sprzedawca(PGE);
  assert.equal(s.pole, "0,48");
});

test("P5: bez rodzaju ceny, Pstryk i powrót: u Pstryka dynamiczna, potem znów brak wyboru", () => {
  const s = strona();
  s.sprzedawca(TAURON);
  s.sprzedawca("pstryk");
  assert.equal(s.rodzajCeny, "dynamiczna");
  s.sprzedawca(TAURON);
  assert.equal(s.rodzajCeny, "");
  assert.equal(Object.hasOwn(s.dane(), "rodzaj_ceny"), false);
});

test("P6: ręczna cena stała u Pstryka wraca razem z Pstrykiem i nie miesza się z ceną innych", () => {
  const s = tauronG11();
  s.sprzedawca("pstryk");
  assert.equal(s.pole, "");
  s.rodzaj("stala");
  assert.equal(s.pole, "", "po ręcznym wyborze ceny stałej u Pstryka pole puste");
  s.wpisz("0,55");
  s.sprzedawca(TAURON);
  assert.equal(s.rodzajCeny, "stala");
  assert.equal(s.pole, "0,61");
  s.sprzedawca("pstryk");
  assert.equal(s.rodzajCeny, "stala");
  assert.equal(s.pole, "0,55");
});

test("P7: średnia dynamiczna Taurona i Pstryka, każda u swojego sprzedawcy", () => {
  const s = strona();
  s.sprzedawca(TAURON);
  s.rodzaj("dynamiczna");
  s.wpisz("0,37");
  s.sprzedawca("pstryk");
  assert.equal(s.pole, "");
  s.wpisz("0,29");
  s.sprzedawca(TAURON);
  assert.equal(s.pole, "0,37");
  s.sprzedawca("pstryk");
  assert.equal(s.pole, "0,29");
});

test("P8: zmiana między innymi sprzedawcami zostawia cenę stałą i stawki stref", () => {
  const s = strona();
  s.sprzedawca(TAURON);
  s.rodzaj("stala");
  s.taryfa("g13");
  s.wpiszStrefy(...G13);
  s.sprzedawca(PGE);
  assert.equal(s.rodzajCeny, "stala");
  assert.deepEqual(s.strefy, G13);
});

// Tauron, cena stała z odpowiedzią „oferta” o źródle ceny.
function tauronOferta() {
  const s = strona();
  s.sprzedawca(TAURON);
  s.rodzaj("stala");
  s.umowa("oferta");
  return s;
}

test("P9: źródło ceny stałej po zmianie rodzaju ceny i sprzedawcy", () => {
  const drogi = {
    "dynamiczna, stała": [(s) => { s.rodzaj("dynamiczna"); s.rodzaj("stala"); }, "oferta"],
    "Pstryk, Tauron": [(s) => { s.sprzedawca("pstryk"); s.sprzedawca(TAURON); }, "oferta"],
    "Pstryk, PGE": [(s) => { s.sprzedawca("pstryk"); s.sprzedawca(PGE); s.rodzaj("stala"); }, ""],
    "dynamiczna, PGE, stała": [(s) => { s.rodzaj("dynamiczna"); s.sprzedawca(PGE); s.rodzaj("stala"); }, ""],
    "dynamiczna, PGE, Tauron, PGE, stała": [(s) => { s.rodzaj("dynamiczna"); s.sprzedawca(PGE); s.sprzedawca(TAURON); s.sprzedawca(PGE); s.rodzaj("stala"); }, ""],
    "PGE przy widocznym polu": [(s) => s.sprzedawca(PGE), "oferta"],
  };
  for (const [nazwa, [droga, wynik]] of Object.entries(drogi)) {
    const s = tauronOferta();
    droga(s);
    assert.equal(s.rodzajCeny, "stala", nazwa);
    assert.equal(s.rodzajUmowy, wynik, nazwa);
  }
});

test("P10: Pstryk i Tauron mają osobne odpowiedzi o źródle ceny", () => {
  const s = tauronOferta();
  s.sprzedawca("pstryk");
  s.rodzaj("stala");
  assert.equal(s.rodzajUmowy, "", "u Pstryka najpierw brak");
  s.umowa("taryfa_ure");
  s.sprzedawca(TAURON);
  assert.equal(s.rodzajUmowy, "oferta");
  s.sprzedawca("pstryk");
  assert.equal(s.rodzajUmowy, "taryfa_ure");
});

test("P11: poprawiona odpowiedź o źródle ceny wraca, a u PGE nie pojawia się cudza", () => {
  const s = tauronOferta();
  s.rodzaj("dynamiczna");
  s.rodzaj("stala");
  s.umowa("taryfa_ure");
  s.sprzedawca(PGE);
  s.sprzedawca("pstryk");
  s.sprzedawca(TAURON);
  assert.equal(s.rodzajUmowy, "taryfa_ure");

  const d = tauronOferta();
  d.sprzedawca("pstryk");
  d.sprzedawca(PGE);
  assert.equal(d.rodzajUmowy, "", "u PGE brak");
  d.sprzedawca(TAURON);
  assert.equal(d.rodzajUmowy, "oferta");
});

test("odpowiedź wybrana u jednego z innych sprzedawców zostaje przy zmianie na drugiego", () => {
  const s = tauronOferta();
  s.sprzedawca(PGE);
  s.umowa("nie_wiem");
  s.sprzedawca(TAURON);
  assert.equal(s.rodzajUmowy, "nie_wiem", "widoczna odpowiedź zostaje");
});
