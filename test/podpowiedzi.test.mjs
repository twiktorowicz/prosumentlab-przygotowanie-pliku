// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Podpowiedzi, które nie obiecują więcej, niż będzie w raporcie. Funkcje z main.js, które wybierają te teksty,
// działają tu na atrapie elementów z index.html, a stan liczy prawdziwe składanie zgłoszenia. Dane wyłącznie
// z generatora.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { uwagaOkresuFaktury } from "../app/lib/formularz.js";
import { liczbaZCyfr } from "../app/lib/kwoty.js";
import { miesiacZRokiem, tekst } from "../app/lib/odmiana.js";
import { przygotujZestaw, zestawNieznanegoUkladu } from "../app/lib/ogolny-zestaw.js";
import { zlozZgloszenieDoWyslania } from "../app/lib/zgloszenie-ogolny.js";
import { kluczPomocyMiesiecy } from "../app/lib/zmiana-grupy.js";
import { TEKSTY } from "../app/teksty.js";
import { generuj, generujTabele, ukladNieznany } from "../narzedzia/generator.mjs";

const HTML = readFileSync(new URL("../app/index.html", import.meta.url), "utf8");
const MAIN = readFileSync(new URL("../app/main.js", import.meta.url), "utf8");

const t = (klucz, wstawki) => tekst(TEKSTY, klucz, wstawki);
const camel = (s) => s.replace(/-([a-z])/g, (_, l) => l.toUpperCase());

function miedzy(poczatek) {
  const od = MAIN.indexOf(poczatek);
  assert.ok(od >= 0, poczatek);
  const koniec = MAIN.indexOf("\n}", od);
  return MAIN.slice(od, koniec + 2) + (poczatek.startsWith("const") ? ";" : "");
}

function element(znacznik) {
  const atrybuty = Object.fromEntries([...znacznik.matchAll(/([a-z-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const dataset = Object.fromEntries(Object.entries(atrybuty).filter(([n]) => n.startsWith("data-")).map(([n, w]) => [camel(n.slice(5)), w]));
  return {
    dataset,
    textContent: dataset.tekst ? TEKSTY[dataset.tekst] : "",
    widoczny: !/\shidden[\s>]/.test(znacznik),
    atrybuty,
    setAttribute(n, w) { atrybuty[n] = w; },
    getAttribute(n) { return atrybuty[n] ?? null; },
    removeAttribute(n) { delete atrybuty[n]; },
  };
}

// Strona na czas jednego testu: elementy zachowują stan między przeliczeniami, jak w przeglądarce.
function strona() {
  const elementy = [...HTML.matchAll(/<[a-z0-9]+\s[^>]*>/g)].map((m) => element(m[0]));
  const $ = (wybor) => {
    const id = wybor.match(/^#([\w-]+)$/);
    const klucz = wybor.match(/^\[data-tekst="(\w+)"\]$/);
    const e = elementy.find((x) => (id ? x.atrybuty.id === id[1] : klucz && x.dataset.tekst === klucz[1]));
    assert.ok(e, wybor);
    return e;
  };
  const $$ = (wybor) => (wybor === "[data-z-raportem]" ? [] : elementy.filter((e) => e.dataset.tekstBezRaportu || e.dataset.tekstNieznany));
  const kod = [miedzy("const miesiacTekst = "), miedzy("function wstawkiZmianyGrupy("), miedzy("function ustawTekstyBezRaportu("), miedzy("function ustawTekstyZmianyGrupy(")].join("\n");
  const zbuduj = new Function("wynik", "zestaw", "wybrane", "$", "$$", "t", "TEKSTY", "pokaz", "liczbaZCyfr", "miesiacZRokiem", "kluczPomocyMiesiecy", "zestawNieznanegoUkladu", `${kod}\nustawTekstyBezRaportu();`);
  return {
    $,
    przelicz({ wynik, zestaw }, system) {
      zbuduj(wynik, zestaw, (nazwa) => (nazwa === "system_rozliczenia" ? system : undefined), $, $$, t, TEKSTY, (e, widac) => { e.widoczny = widac; }, liczbaZCyfr, miesiacZRokiem, kluczPomocyMiesiecy, zestawNieznanegoUkladu);
    },
    opusty: () => $('[data-tekst="faktura_opusty"]').textContent,
    pod: (id) => $(`#${id}`),
    opis: (pole) => $(`#${pole}`).getAttribute("aria-describedby"),
  };
}

const okres = (miesiace) => ({ od: "2026-01-01", do: new Date(Date.UTC(2026, miesiace, 0)).toISOString().slice(0, 10), ziarno: 5 });
const tauron = (miesiace) => generuj({ ...okres(miesiace), taryfa: "G11" }).bezNumerow;
const nieznany = (miesiace) => {
  const m = ukladNieznany(okres(miesiace));
  return generujTabele({ naglowki: m.naglowki, wiersze: m.wiersze });
};

async function stan(plik, system, faktura = {}) {
  const zestaw = await przygotujZestaw([plik].flat(), { operator: "inny" });
  const formularz = { faktura: { ...(system && { system_rozliczenia: system }), ...faktura } };
  return { zestaw, wynik: zlozZgloszenieDoWyslania({ zestaw, formularz, numer: "K7M3-Q9TX", utworzono: "2026-11-19" }) };
}

const NB = "net_billing_rce";

// Trzy podpowiedzi kroku 4 wraz z powiązaniem dla czytnika ekranu.
function krok4(s, { moc, produkcja, cena }, opis) {
  assert.equal(s.pod("produkcja-pomoc").textContent, TEKSTY[produkcja], `${opis}: produkcja`);
  assert.equal(s.opis("p-produkcja_roczna_kwh"), "produkcja-pomoc produkcja-podpowiedz", `${opis}: opis produkcji`);
  assert.equal(s.pod("moc-pomoc").widoczny, moc !== null, `${opis}: moc widoczna`);
  assert.equal(s.opis("p-moc_pv_kwp"), moc === null ? null : "moc-pomoc", `${opis}: opis mocy`);
  if (moc !== null) assert.equal(s.pod("moc-pomoc").textContent, TEKSTY[moc], `${opis}: tekst mocy`);
  assert.equal(s.pod("oferta-cena-pomoc").widoczny, cena, `${opis}: cena widoczna`);
  assert.equal(s.opis("p-oferta_magazyn_cena_brutto_zl"), cena ? "oferta-cena-pomoc" : null, `${opis}: opis ceny`);
}

const ZWYKLE = { produkcja: "instalacja_produkcja_pomoc", moc: "instalacja_moc_pomoc", cena: true };
const KROTKIE = { produkcja: "instalacja_produkcja_pomoc_niepotrzebna", moc: null, cena: false };
const WSTEPNE_OPUSTY = { ...KROTKIE, moc: "instalacja_moc_pomoc_opusty" };

test("brzmienia nowych i zmienionych podpowiedzi słowo w słowo", () => {
  const poczatek = "Od {zmiana} w Twoim pliku są inne strefy niż wcześniej. Ta faktura obejmuje czas sprzed tej zmiany, więc raport nie pokaże, co powinno być na fakturze.";
  const koniec = "Jeśli masz fakturę za pełny miesiąc po tej zmianie, przepisz ją zamiast tej.";
  const oczekiwane = {
    faktura_wstep_opusty: "W systemie opustów odpowiadasz w tym kroku tylko na pytanie, jak sprzedawca rozlicza energię oddaną do sieci.",
    faktura_opusty_nieznany: "W systemie opustów raport pokazuje bilans energii w kWh, bez kwot w złotych. Dlatego pozostałych danych z faktury nie wpisuj. W kroku „Dodatkowe dane” podaj moc instalacji, bo od niej zależy, ile energii możesz odebrać z sieci.",
    faktura_r_przed_zmiana_grupy: `${poczatek} Mogą też być na niej ceny dla poprzedniej grupy taryfowej, a do raportu potrzebujemy cen dla obecnej. ${koniec}`,
    faktura_r_przed_zmiana_grupy_bez_cen: `${poczatek} ${koniec}`,
    instalacja_produkcja_pomoc_niepotrzebna: "Rocznej produkcji używamy tylko wtedy, gdy raport liczymy z 12 pełnych miesięcy. Możesz zostawić to pole puste.",
    instalacja_produkcja_pomoc_krotko: "Znajdziesz ją w aplikacji falownika. Wpisz, jeśli ją znasz.",
    instalacja_moc_pomoc_opusty: "W systemie opustów od mocy instalacji zależy, ile energii oddanej do sieci możesz odebrać.",
  };
  for (const [klucz, brzmienie] of Object.entries(oczekiwane)) assert.equal(TEKSTY[klucz], brzmienie, klucz);
  assert.match(HTML, /data-tekst="faktura_opusty" data-tekst-bez-raportu="faktura_opusty_za_krotko" data-tekst-nieznany="faktura_opusty_nieznany"/);
});

test("J1: Tauron w opustach, 3, 8 i 12 miesięcy: ten sam wstęp, „Dalej” zatrzymuje tylko przy 3", async () => {
  assert.match(HTML, /data-tekst-opusty="faktura_wstep_opusty"/);
  for (const [miesiace, zatrzymane] of [[3, true], [8, false], [12, false]]) {
    assert.equal((await stan(tauron(miesiace), "opusty")).wynik.opustyZaKrotko, zatrzymane, `${miesiace}`);
  }
});

test("J2: plik nieznany w opustach, potem podmieniony na Taurona: tekst pod pytaniem o rozliczenie", async () => {
  const s = strona();
  for (const [plik, klucz] of [
    [nieznany(8), "faktura_opusty_nieznany"],
    [nieznany(12), "faktura_opusty_nieznany"],
    [tauron(12), "faktura_opusty"],
    [nieznany(8), "faktura_opusty_nieznany"],
    [tauron(8), "faktura_opusty_wstepny"],
    [tauron(3), "faktura_opusty_za_krotko"],
    [nieznany(12), "faktura_opusty_nieznany"],
  ]) {
    s.przelicz(await stan(plik, "opusty"), "opusty");
    assert.equal(s.opusty(), TEKSTY[klucz], klucz);
  }
});

test("J3: faktura sprzed zmiany grupy, także z czasu bez danych: miesiąc zmiany w dopełniaczu, przy cenie dynamicznej bez zdania o cenach", async () => {
  const plik = generuj({ od: "2025-11-15", do: "2026-10-31", ziarno: 5, taryfa: "G11", zmianaTaryfy: { od: "2026-07-01", taryfa: "G13" } }).bezNumerow;
  for (const [rodzaj_ceny, klucz] of [["stala", "faktura_r_przed_zmiana_grupy"], ["dynamiczna", "faktura_r_przed_zmiana_grupy_bez_cen"]]) {
    // Drugi okres to dni pierwszego miesiąca, których w pliku nie ma.
    for (const [od, doDnia] of [["2026-03-01", "2026-03-31"], ["2025-11-01", "2025-11-14"]]) {
      const { wynik } = await stan(plik, NB, { taryfa: "g13", rodzaj_ceny });
      const uwaga = uwagaOkresuFaktury({ od, doDnia, zakres: wynik.zakres, bezRaportu: wynik.bezRaportu, listaWidoczna: true, zmianaGrupy: wynik.zmianaGrupy });
      assert.equal(uwaga, klucz, `${rodzaj_ceny} ${od}`);
      const napis = t(uwaga, { zmiana: miesiacZRokiem(2026, 7, TEKSTY.miesiace_dopelniacz) });
      assert.ok(napis.startsWith("Od lipca 2026 r. w Twoim pliku są inne strefy niż wcześniej."), napis);
      assert.equal(napis.includes("Mogą też być na niej ceny"), rodzaj_ceny === "stala");
    }
  }
});

test("J4: net-billing, 3, 8 i 12 miesięcy: podpowiedzi kroku 4", async () => {
  const s = strona();
  for (const [miesiace, oczekiwane] of [[3, KROTKIE], [8, KROTKIE], [12, ZWYKLE], [8, KROTKIE]]) {
    s.przelicz(await stan(tauron(miesiace), NB), NB);
    krok4(s, oczekiwane, `${miesiace}`);
  }
});

test("J5: plik nieznany w net-billingu: produkcja bez obietnicy szacunku, moc i cena z oferty widoczne", async () => {
  const s = strona();
  for (const miesiace of [3, 8, 12]) {
    for (const system of [NB, undefined]) {
      s.przelicz(await stan(nieznany(miesiace), system), system);
      krok4(s, { ...ZWYKLE, produkcja: "instalacja_produkcja_pomoc_krotko" }, `${miesiace} ${system}`);
    }
  }
});

test("J6: opusty: nowe zdanie pod mocą, cena z oferty schowana, po powrocie do net-billingu dzisiejsze teksty", async () => {
  const opusty = { moc: "instalacja_moc_pomoc_opusty", cena: false };
  for (const [plik, produkcja] of [[tauron(12), "instalacja_produkcja_pomoc"], [nieznany(8), "instalacja_produkcja_pomoc_krotko"], [nieznany(12), "instalacja_produkcja_pomoc_krotko"]]) {
    const s = strona();
    for (const system of [undefined, "opusty", NB, "opusty", undefined]) {
      s.przelicz(await stan(plik, system), system);
      krok4(s, system === "opusty" ? { ...opusty, produkcja } : { ...ZWYKLE, produkcja }, `${produkcja} ${system}`);
    }
  }
  const s = strona();
  s.przelicz(await stan(tauron(3), "opusty"), "opusty");
  krok4(s, KROTKIE, "opusty 3");
  // Raport z wynikiem wstępnym liczy bilans z tym samym współczynnikiem, więc zdanie o mocy zostaje; w net-billingu znika.
  for (const system of ["opusty", NB, "opusty", undefined]) {
    s.przelicz(await stan(tauron(8), system), system);
    krok4(s, system === "opusty" ? WSTEPNE_OPUSTY : KROTKIE, `8 miesięcy ${system}`);
  }
});

// Plik o dwudziestu pełnych miesiącach, w którym strefy zmieniły się osiem miesięcy przed końcem.
const poZmianie = () => generuj({ od: "2025-03-01", do: "2026-10-31", ziarno: 5, taryfa: "G11", zmianaTaryfy: { od: "2026-03-01", taryfa: "G13" } }).bezNumerow;

test("opusty po zmianie grupy: tekst o zmianie pod pytaniem o rozliczenie i podpowiedzi kroku 4 jak przy wyniku wstępnym", async () => {
  const stanPo = await stan(poZmianie(), "opusty");
  assert.equal(stanPo.wynik.zakres.ciag_miesiace, 8);
  const s = strona();
  s.przelicz(stanPo, "opusty");
  assert.equal(s.opusty(), t("faktura_opusty_zmiana_grupy", { zmiana: "marca 2026 r." }));
  assert.notEqual(s.opusty(), TEKSTY.faktura_opusty);
  krok4(s, WSTEPNE_OPUSTY, "po zmianie grupy");
});

test("ponad 12 pełnych miesięcy w plikach, a liczonych mniej: pod produkcją tekst o raporcie z 12 miesięcy", async () => {
  const zLuka = [
    generuj({ od: "2024-10-01", do: "2025-09-30", ziarno: 5, taryfa: "G11" }).bezNumerow,
    generuj({ od: "2025-11-01", do: "2026-06-30", ziarno: 5, taryfa: "G11" }).bezNumerow,
  ];
  for (const [opis, plik, system, oczekiwane] of [["luka", zLuka, NB, KROTKIE], ["luka, opusty", zLuka, "opusty", WSTEPNE_OPUSTY], ["zmiana stref, opusty", poZmianie(), "opusty", WSTEPNE_OPUSTY]]) {
    const st = await stan(plik, system);
    assert.equal(st.wynik.zakres.ciag_miesiace, 8, opis);
    const s = strona();
    s.przelicz(st, system);
    krok4(s, oczekiwane, opis);
  }
});
