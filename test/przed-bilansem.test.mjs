// Raport godzinowy z eLicznika tylko z seriami „energia czynna pobrana” i „energia czynna oddana”, czyli
// przed zbilansowaniem (przypadki B1–B17). Do zgłoszenia trafiają wiersze bez zmiany wartości, a zakres,
// porównanie plików i sumy miesięczne liczą się z różnicy obu serii w każdej godzinie.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { dekoduj } from "../app/lib/dekodowanie.js";
import { czytajTauron, NAGLOWEK_BEZ_NUMEROW } from "../app/lib/tauron.js";
import { odczytajPlik } from "../app/lib/ogolny.js";
import { odciskPliku } from "../app/lib/odcisk.js";
import { przygotujPliki, zlozZgloszenie } from "../app/lib/zgloszenie.js";
import { generuj, PPE_FIKCYJNE, SERIE_BIERNE, SERIE_DODATKOWE, SERIA_ODDANA, SERIA_POBRANA, SERIA_ODDANIE, SERIA_POBOR } from "../narzedzia/generator.mjs";

const NUMER = "K7M3-Q9TX";
const DZIEN_ZGLOSZENIA = "2026-11-19";
const STYCZEN = { od: "2025-01-01", do: "2025-01-31", ziarno: 4 };
const PRZED = { dodatkowe: [SERIA_ODDANA, SERIA_POBRANA], bezNetto: true };
const Z = "2025-01-15 05:00";

const utf8 = (t) => new TextEncoder().encode(t);
const tekst = (bajty) => {
  const d = dekoduj(bajty);
  assert.equal(d.ok, true);
  return d.tekst;
};
const czytaj = (bajty) => czytajTauron(tekst(bajty));
// Plik bez numerów jako lista linii (UTF-8, LF) i z powrotem.
const linie = (opcje) => tekst(generuj(opcje).bezNumerow).split("\n").slice(0, -1);
const zLinii = (l) => utf8(`${l.join("\n")}\n`);
const wiersz = (seria, znacznik, wartosc, strefa = "Reszta dnia") => [seria, znacznik, strefa, wartosc, "100,00"].join(";");
const plikZWierszy = (...w) => zLinii([NAGLOWEK_BEZ_NUMEROW, ...w]);
const indeks = (l, seria, znacznik) => {
  const i = l.findIndex((x) => x.startsWith(`${seria};${znacznik};`));
  assert.ok(i > 0, `${seria} ${znacznik}`);
  return i;
};
// Zmiana jednego pola (2 strefa, 3 wartość, 4 kompletność) wiersza o podanym indeksie.
const zmienWiersz = (l, i, pole, nowe) => l.map((x, j) => (j === i ? x.split(";").map((p, k) => (k === pole ? nowe : p)).join(";") : x));
const zmienPole = (l, seria, znacznik, pole, nowe) => zmienWiersz(l, indeks(l, seria, znacznik), pole, nowe);
const wartosci = (w, seria, znacznik) => w.wiersze.filter((x) => x.seria === seria && (!znacznik || x.znacznik === znacznik)).map((x) => x.wh);
const zloz = (...pliki) => zlozZgloszenie({ przygotowane: przygotujPliki(pliki), formularz: {}, numer: NUMER, utworzono: DZIEN_ZGLOSZENIA });
const zawartosc = (w, nazwa) => Buffer.from(w.zawartosc.find((p) => p.nazwa === nazwa).bajty);
const zgloszenieJson = (w) => JSON.parse(zawartosc(w, "zgloszenie.json").toString("utf8"));
const bezLinii = (wiersze) => wiersze.map(({ linia, ...reszta }) => reszta);

test("B1: sama energia pobrana i oddana przed zbilansowaniem: przyjęty, wiersze bez zmian, zakres i sumy jak dla pliku netto", () => {
  const przed = generuj({ ...STYCZEN, ...PRZED });
  const plikNetto = generuj(STYCZEN).surowy;
  const netto = zloz(plikNetto);
  for (const [wariant, bajty] of [["surowy", przed.surowy], ["bez_numerow", przed.bezNumerow]]) {
    const o = czytaj(bajty);
    assert.equal(o.ok, true, JSON.stringify(o).slice(0, 200));
    assert.equal(o.wariant, wariant);
    assert.equal(o.przedBilansem, true);
    assert.deepEqual(Buffer.from(o.wynik), Buffer.from(przed.bezNumerow), "te same wiersze bez numerów, bajt w bajt");
    assert.deepEqual(bezLinii(o.wiersze), bezLinii(czytaj(plikNetto).wiersze), "wiersze do zakresu jak z serii netto");
    assert.equal(o.wierszeDanych, 2 * 744);
    assert.deepEqual([o.pierwszyZnacznik, o.ostatniZnacznik], ["2025-01-01 01:00", "2025-02-01 00:00"]);
    assert.deepEqual(o.usunieteSerie, []);
    const w = zloz(bajty);
    assert.equal(w.pliki[0].stan, "przyjety", "informacja, nie uwaga");
    assert.equal(w.pliki[0].przedBilansem, true);
    assert.deepEqual(w.zakres, netto.zakres);
    assert.equal(w.zakres.pelne_miesiace, 1);
    assert.deepEqual(w.miesiace, netto.miesiace);
    assert.deepEqual(w.pliki[0].pierwszeWiersze, tekst(przed.bezNumerow).split("\n").slice(1, 6), "podgląd pokazuje wiersze pliku");
    assert.deepEqual(zawartosc(w, "pomiary_1.csv"), Buffer.from(przed.bezNumerow));
  }
  assert.equal(netto.pliki[0].przedBilansem, false);
});

test("B2: bilans w Wh: różnica w każdej godzinie, nigdy ujemna, równe wartości dają zero w obu seriach", () => {
  const godziny = [["2025-02-03 01:00", "1,498", "0,326"], ["2025-02-03 02:00", "0,100", "0,250"], ["2025-02-03 03:00", "0,200", "0,200"]];
  const bajty = plikZWierszy(...godziny.map(([z, , o]) => wiersz(SERIA_ODDANA, z, o)), ...godziny.map(([z, p]) => wiersz(SERIA_POBRANA, z, p)));
  const w = czytaj(bajty);
  assert.equal(w.ok, true, JSON.stringify(w));
  assert.deepEqual(wartosci(w, "pobor"), [1172, 0, 0]);
  assert.deepEqual(wartosci(w, "oddanie"), [0, 150, 0]);
  assert.deepEqual(Buffer.from(w.wynik), Buffer.from(bajty), "w pliku wyjściowym wartości bez zmian");
});

test("B2: kolejność wierszy i bloków w pliku nie zmienia bilansu, a plik wyjściowy zachowuje kolejność z pliku", () => {
  const l = linie({ ...STYCZEN, ...PRZED });
  const odwrocone = zLinii([l[0], ...l.slice(1).reverse()]);
  const w = zloz(odwrocone);
  assert.deepEqual(zawartosc(w, "pomiary_1.csv"), Buffer.from(odwrocone));
  assert.deepEqual(w.miesiace, zloz(zLinii(l)).miesiace);
});

test("B3: energia bierna obok serii przed zbilansowaniem: usunięta, na liście tylko nazwy bierne", () => {
  const baza = czytaj(generuj({ ...STYCZEN, ...PRZED }).surowy);
  for (const bierne of [[SERIE_BIERNE[0]], [SERIE_BIERNE[1]], SERIE_BIERNE]) {
    const bajty = generuj({ ...STYCZEN, dodatkowe: [...bierne, SERIA_ODDANA, SERIA_POBRANA], bezNetto: true }).surowy;
    const o = czytaj(bajty);
    assert.equal(o.ok, true, JSON.stringify(o).slice(0, 200));
    assert.equal(o.wynik, baza.wynik);
    assert.equal(o.przedBilansem, true);
    assert.deepEqual(o.usunieteSerie, bierne);
    const w = zloz(bajty);
    assert.equal(w.pliki[0].stan, "uwaga");
    assert.deepEqual(zgloszenieJson(w).pliki[0].usuniete_serie, bierne);
    assert.deepEqual(zgloszenieJson(w).uwagi[0], { kod: "SERIE_USUNIETE", gdzie: "pliki[0]" });
  }
});

test("B4: ten sam miesiąc netto i przed zbilansowaniem: oba przyjęte, bez sprzeczności, energia policzona raz", () => {
  const netto = generuj(STYCZEN).surowy;
  const przed = generuj({ ...STYCZEN, ...PRZED }).surowy;
  const sam = zloz(netto);
  for (const pliki of [[netto, przed], [przed, netto]]) {
    const w = zloz(...pliki);
    assert.deepEqual(w.pliki.map((p) => p.stan), ["przyjety", "przyjety"]);
    assert.deepEqual(w.blokady, []);
    assert.deepEqual(w.miesiace, sam.miesiace);
    assert.deepEqual(w.zakres, sam.zakres);
  }
});

test("B5: różnica 1 Wh między plikiem netto a bilansem drugiego pliku: blad_sprzeczne z tą godziną", () => {
  // Wartości tej godziny wpisane wprost: pobór 0,300 kWh w pliku netto, 0,400 − 0,100 kWh w drugim pliku.
  const netto = zLinii(zmienPole(zmienPole(linie(STYCZEN), SERIA_POBOR, Z, 3, "0,300"), SERIA_ODDANIE, Z, 3, "0,000"));
  const przed = (pobrana) => zLinii(zmienPole(zmienPole(linie({ ...STYCZEN, ...PRZED }), SERIA_POBRANA, Z, 3, pobrana), SERIA_ODDANA, Z, 3, "0,100"));
  assert.deepEqual(zloz(netto, przed("0,400")).blokady, []);
  for (const pliki of [[netto, przed("0,401")], [przed("0,401"), netto]]) {
    assert.deepEqual(zloz(...pliki).blokady, [{ kod: "blad_sprzeczne", znacznik: Z }]);
  }
});

test("B6: dwa wiersze 03:00 doby zmiany czasu na zimowy: pierwszy z pierwszym, drugi z drugim", () => {
  const doba = { od: "2025-10-26", do: "2025-10-26", ziarno: 3 };
  const Z3 = "2025-10-26 03:00";
  const para = (l, seria, [a, b]) => {
    const i = indeks(l, seria, Z3);
    assert.ok(l[i + 1].startsWith(`${seria};${Z3};`));
    return zmienWiersz(zmienWiersz(l, i, 3, a), i + 1, 3, b);
  };
  const przed = zLinii(para(para(linie({ ...doba, ...PRZED }), SERIA_POBRANA, ["0,500", "0,000"]), SERIA_ODDANA, ["0,300", "0,000"]));
  const w = czytaj(przed);
  assert.equal(w.ok, true, JSON.stringify(w));
  assert.deepEqual(wartosci(w, "pobor", Z3), [200, 0]);
  assert.deepEqual(wartosci(w, "oddanie", Z3), [0, 0]);
  assert.deepEqual(w.wiersze.filter((x) => x.seria === "pobor" && x.znacznik === Z3).map((x) => x.wystapienie), [1, 2]);
  const netto = zLinii(para(para(linie(doba), SERIA_POBOR, ["0,200", "0,000"]), SERIA_ODDANIE, ["0,000", "0,000"]));
  assert.deepEqual(zloz(przed, netto).blokady, []);
});

const zSerii = (serie) => {
  const l = linie({ ...STYCZEN, do: "2025-01-02", dodatkowe: SERIE_DODATKOWE });
  return zLinii([l[0], ...l.slice(1).filter((x) => serie.includes(x.split(";")[0]))]);
};

test("B7a: tylko energia pobrana albo tylko oddana: blad_brak_serii bez numeru wiersza", () => {
  const zestawy = [[SERIA_POBRANA], [SERIA_ODDANA], [SERIA_POBOR], [SERIA_ODDANIE], [SERIA_POBOR, SERIA_POBRANA], [SERIA_ODDANIE, SERIA_ODDANA], []];
  for (const serie of zestawy) {
    for (const z of [serie, [...serie, ...SERIE_BIERNE]]) assert.deepEqual(czytaj(zSerii(z)), { ok: false, kod: "blad_brak_serii" }, z.join(", "));
  }
});

test("B7b: jedna energia po zbilansowaniu, druga tylko przed: blad_serie_mieszane bez numeru wiersza", async () => {
  const zestawy = [[SERIA_POBOR, SERIA_ODDANA, SERIA_POBRANA], [SERIA_ODDANIE, SERIA_ODDANA, SERIA_POBRANA], [SERIA_POBOR, SERIA_ODDANA], [SERIA_ODDANIE, SERIA_POBRANA]];
  for (const serie of zestawy) {
    for (const z of [serie, [...serie, ...SERIE_BIERNE]]) assert.deepEqual(czytaj(zSerii(z)), { ok: false, kod: "blad_serie_mieszane" }, z.join(", "));
  }
  const o = await odczytajPlik(zSerii(zestawy[0]));
  assert.deepEqual([o.ok, o.tryb, o.kod, o.klucz], [false, "tauron", "blad_serie_mieszane", "blad_serie_mieszane"]);
});

test("B8: komplet serii netto: serie przed zbilansowaniem usunięte jak dotąd, plik nie jest „przed zbilansowaniem”", () => {
  const baza = czytaj(generuj(STYCZEN).surowy);
  for (const dodatkowe of [PRZED.dodatkowe, SERIE_DODATKOWE]) {
    const w = czytaj(generuj({ ...STYCZEN, dodatkowe }).surowy);
    assert.equal(w.wynik, baza.wynik);
    assert.equal(w.przedBilansem, false);
    assert.deepEqual(w.usunieteSerie, dodatkowe);
    assert.deepEqual(bezLinii(w.wiersze), bezLinii(baza.wiersze));
  }
  // O wyborze serii decyduje cały plik: po jednym wierszu netto na samym końcu wystarczy.
  const w = czytaj(zLinii([...linie({ ...STYCZEN, ...PRZED }), wiersz(SERIA_ODDANIE, Z, "0,000"), wiersz(SERIA_POBOR, Z, "0,100")]));
  assert.equal(w.przedBilansem, false);
  assert.equal(w.wierszeDanych, 2);
  assert.deepEqual(w.usunieteSerie, PRZED.dodatkowe);
});

test("B9: kompletność poniżej 100 tylko w jednej serii: jedna godzina niepełna, miesiąc pełny", () => {
  const bajty = zLinii(zmienPole(linie({ ...STYCZEN, ...PRZED }), SERIA_ODDANA, Z, 4, "75,00"));
  const o = czytaj(bajty);
  assert.deepEqual(o.uwagi, [{ kod: "UWAGA_KOMPLETNOSC", n: 1 }]);
  assert.deepEqual(o.wiersze.filter((x) => x.kompletnosc !== "100,00").map((x) => [x.seria, x.znacznik, x.kompletnosc]), [["oddanie", Z, "75,00"], ["pobor", Z, "75,00"]]);
  assert.deepEqual(Buffer.from(o.wynik), Buffer.from(bajty), "plik wyjściowy bez zmian");
  const w = zloz(bajty);
  assert.equal(w.zakres.pelne_miesiace, 1);
  assert.equal(w.pliki[0].stan, "uwaga");
});

test("B9: po bilansie obie serie mają niższą z dwóch kompletności, porównaną jako liczba, w zapisie z pliku", () => {
  const para = (oddana, pobrana) => {
    const l = zmienPole(zmienPole(linie({ ...STYCZEN, ...PRZED }), SERIA_ODDANA, Z, 4, oddana), SERIA_POBRANA, Z, 4, pobrana);
    return czytaj(zLinii(l)).wiersze.filter((x) => x.znacznik === Z).map((x) => x.kompletnosc);
  };
  assert.deepEqual(para("75,00", "9,5"), ["9,5", "9,5"]);
  assert.deepEqual(para("9,05", "9,5"), ["9,05", "9,05"]);
  assert.deepEqual(para("100,00", "0"), ["0", "0"]);
});

test("B9: 75,00 w obu seriach netto i 75,00 tylko w oddanej przed zbilansowaniem: bez NAKLADANIE_KOMPLETNOSC", () => {
  const netto = generuj({ ...STYCZEN, niepelne: [{ znacznik: Z, kompletnosc: "75,00" }] }).surowy;
  const przed = zLinii(zmienPole(linie({ ...STYCZEN, ...PRZED }), SERIA_ODDANA, Z, 4, "75,00"));
  const uwaga = (w) => w.uwagi.some((u) => u.kod === "NAKLADANIE_KOMPLETNOSC");
  for (const pliki of [[netto, przed], [przed, netto]]) {
    const w = zloz(...pliki);
    assert.deepEqual(w.blokady, []);
    assert.equal(uwaga(w), false);
  }
  // Pełna kompletność w drugim pliku dalej daje tę uwagę.
  assert.equal(uwaga(zloz(generuj(STYCZEN).surowy, przed)), true);
});

test("B10: godzina tylko w jednej serii: poza zakresem, porównaniem i sumami, ale jej wiersz zostaje w pliku", () => {
  const l = linie({ ...STYCZEN, ...PRZED });
  l.splice(indeks(l, SERIA_ODDANA, Z), 1);
  const przed = zLinii(l);
  const o = czytaj(przed);
  assert.equal(o.ok, true, JSON.stringify(o));
  assert.equal(o.wierszeDanych, 2 * 744 - 1);
  assert.deepEqual(Buffer.from(o.wynik), Buffer.from(przed));
  assert.equal(o.wiersze.some((x) => x.znacznik === Z), false);
  const w = zloz(przed);
  assert.equal(w.zakres.pelne_miesiace, 0);
  const netto = generuj(STYCZEN).surowy;
  const pelne = zloz(netto);
  const godzina = czytaj(netto);
  assert.equal(w.miesiace[0].poborWh, pelne.miesiace[0].poborWh - wartosci(godzina, "pobor", Z)[0]);
  assert.equal(w.miesiace[0].oddanieWh, pelne.miesiace[0].oddanieWh - wartosci(godzina, "oddanie", Z)[0]);
  const oba = zloz(przed, netto);
  assert.deepEqual(oba.blokady, []);
  assert.equal(oba.zakres.pelne_miesiace, 1);
  assert.deepEqual(oba.miesiace, pelne.miesiace);
});

test("B10: godzina tylko w jednej serii na brzegu pliku: pierwsza i ostatnia godzina opisują plik wyjściowy", () => {
  const l = linie({ ...STYCZEN, ...PRZED });
  l.splice(indeks(l, SERIA_ODDANA, "2025-01-01 01:00"), 1);
  l.splice(indeks(l, SERIA_POBRANA, "2025-02-01 00:00"), 1);
  const o = czytaj(zLinii(l));
  assert.deepEqual([o.pierwszyZnacznik, o.ostatniZnacznik, o.wierszeDanych], ["2025-01-01 01:00", "2025-02-01 00:00", 2 * 744 - 2]);
});

test("B10: serie bez ani jednej wspólnej godziny: plik przyjęty, bez pełnego miesiąca i bez sum", () => {
  const w = zloz(plikZWierszy(wiersz(SERIA_ODDANA, "2025-02-03 01:00", "0,100"), wiersz(SERIA_POBRANA, "2025-02-03 02:00", "0,200")));
  assert.equal(w.pliki[0].stan, "przyjety");
  assert.deepEqual(w.miesiace, []);
  assert.equal(w.zakres.pelne_miesiace, 0);
});

test("B11: rok netto, miesiąc przed zbilansowaniem i miesiąc netto: 14 miesięcy z rzędu", () => {
  const w = zloz(
    generuj({ od: "2025-01-01", do: "2025-12-31", ziarno: 4 }).surowy,
    generuj({ od: "2026-01-01", do: "2026-01-31", ziarno: 4, ...PRZED }).surowy,
    generuj({ od: "2026-02-01", do: "2026-02-28", ziarno: 4 }).surowy,
  );
  assert.deepEqual(w.zakres, { pelne_miesiace: 14, ciag_od: "2025-01", ciag_do: "2026-02", ciag_miesiace: 14, klasyfikacja: "raport" });
  assert.deepEqual(w.pliki.map((p) => p.przedBilansem), [false, true, false]);
});

test("B12: zgloszenie.json taki sam jak dla pliku netto z tego samego ziarna", () => {
  const a = zloz(generuj({ ...STYCZEN, ...PRZED }).surowy);
  const b = zloz(generuj(STYCZEN).surowy);
  assert.deepEqual(zawartosc(a, "zgloszenie.json"), zawartosc(b, "zgloszenie.json"));
});

test("B13: bezpiecznik i reguły etykiet stref działają na wierszach przed zbilansowaniem tak jak na wierszach netto", () => {
  const zle = [
    [PPE_FIKCYJNE[0], "blad_bezpiecznik"], ["jan@example.invalid", "blad_bezpiecznik"], ["PPE punkt", "blad_bezpiecznik"],
    [`Numer punktu to ${PPE_FIKCYJNE[0]}`, "blad_bezpiecznik"], ["Napisz na jan@example.invalid", "blad_bezpiecznik"],
    ["Strefa 123", "blad_strefa"], ["=SUMA", "blad_strefa"], ["a".repeat(41), "blad_strefa"],
  ];
  for (const [etykieta, kod] of zle) {
    for (const [przed, netto] of [[SERIA_POBRANA, SERIA_POBOR], [SERIA_ODDANA, SERIA_ODDANIE]]) {
      const l = zmienPole(linie({ ...STYCZEN, ...PRZED }), przed, Z, 2, etykieta);
      const w = czytaj(zLinii(l));
      assert.equal(w.kod, kod, `${przed}: ${etykieta}`);
      assert.equal(w.wiersz, indeks(l, przed, Z) + 1);
      assert.deepEqual(w, czytaj(zLinii(zmienPole(linie(STYCZEN), netto, Z, 2, etykieta))), "ten sam kod i wiersz co przy pliku netto");
    }
  }
});

test("B13: wiersz godziny, która jest tylko w jednej serii, też przechodzi przez bezpiecznik i reguły etykiet", () => {
  for (const [etykieta, kod] of [[PPE_FIKCYJNE[0], "blad_bezpiecznik"], ["Strefa 123", "blad_strefa"]]) {
    const l = zmienPole(linie({ ...STYCZEN, ...PRZED }), SERIA_POBRANA, Z, 2, etykieta);
    l.splice(indeks(l, SERIA_ODDANA, Z), 1);
    assert.equal(czytaj(zLinii(l)).kod, kod);
  }
});

test("B13: numer w kolumnie strefy pliku surowego i drugi punkt poboru blokują, a etykieta usuniętej energii biernej nie", () => {
  const opcje = { ...STYCZEN, dodatkowe: SERIE_DODATKOWE, bezNetto: true };
  const wStrefie = czytaj(generuj({ ...opcje, ppeWStrefie: { znacznik: Z, seria: "oddana_brutto" } }).surowy);
  assert.deepEqual([wStrefie.kod, wStrefie.blokada], ["blad_bezpiecznik", true]);
  assert.deepEqual(czytaj(generuj({ ...opcje, drugiPpe: true }).surowy), { ok: false, kod: "blad_wiele_ppe", blokada: true });
  const wBiernej = czytaj(generuj({ ...opcje, ppeWStrefie: { znacznik: Z, seria: "bierna_indukcyjna" } }).surowy);
  assert.equal(wBiernej.ok, true);
  assert.equal(wBiernej.wynik.includes(PPE_FIKCYJNE[0]), false);
});

test("B13: dziewiąta różna etykieta strefy w pliku przed zbilansowaniem: blad_strefa w jej wierszu", () => {
  const godziny = Array.from({ length: 9 }, (_, i) => `2025-02-03 0${i + 1}:00`);
  const bajty = plikZWierszy(
    ...godziny.map((z, i) => wiersz(SERIA_ODDANA, z, "0,100", `Strefa ${"abcdefghi"[i]}`)),
    wiersz(SERIA_POBRANA, godziny[0], "0,100", "Strefa a"),
  );
  assert.deepEqual(czytaj(bajty), { ok: false, kod: "blad_strefa", wiersz: 10 });
});

// Godzina Z z podanymi wartościami obu serii: pierwsza zastępuje wartość z pliku, każda następna to nowy wiersz.
const zGodzina = (pobrane, oddane) => {
  let l = linie({ ...STYCZEN, ...PRZED });
  for (const [seria, lista] of [[SERIA_POBRANA, pobrane], [SERIA_ODDANA, oddane]]) {
    l = zmienPole(l, seria, Z, 3, lista[0]);
    const i = indeks(l, seria, Z);
    l.splice(i + 1, 0, ...lista.slice(1).map((x) => l[i].split(";").map((p, k) => (k === 3 ? x : p)).join(";")));
  }
  return zLinii(l);
};

test("B14: godzina dwa razy w jednej serii i raz w drugiej: inna wartość to blad_sprzeczne, także gdy różni się tylko oddanie", () => {
  const sprzeczne = [
    [["0,500", "0,400"], ["0,100"]], [["0,500"], ["0,100", "0,200"]],
    // Po bilansie pobór jest zerem w każdej parze i różni się samo oddanie; niżej to samo dla poboru.
    [["0,100", "0,200"], ["0,900"]], [["0,900"], ["0,100", "0,200"]],
    // Trzy wiersze: sprzeczny dopiero ostatni.
    [["0,500", "0,500", "0,400"], ["0,100"]],
  ];
  for (const [pobrane, oddane] of sprzeczne) {
    const bajty = zGodzina(pobrane, oddane);
    const w = zloz(bajty);
    assert.deepEqual(w.blokady, [{ kod: "blad_sprzeczne", znacznik: Z }], JSON.stringify([pobrane, oddane]));
    assert.equal(w.pliki[0].wierszeDanych, 2 * 744 + pobrane.length + oddane.length - 2);
    assert.deepEqual(zawartosc(w, "pomiary_1.csv"), Buffer.from(bajty), "plik wyjściowy bez zmian");
  }
  const raz = zloz(zGodzina(["0,500"], ["0,100"]));
  for (const [pobrane, oddane] of [[["0,500", "0,500"], ["0,100"]], [["0,500"], ["0,100", "0,100"]]]) {
    const w = zloz(zGodzina(pobrane, oddane));
    assert.deepEqual(w.blokady, []);
    assert.equal(w.pliki[0].stan, "przyjety");
    assert.deepEqual(w.miesiace, raz.miesiace, "godzina policzona raz");
  }
});

test("B15: godzina powtórzona w obu seriach: pierwszy wiersz z pierwszym, drugi z drugim", () => {
  const rowne = zGodzina(["0,500", "0,400"], ["0,300", "0,200"]);
  assert.deepEqual(wartosci(czytaj(rowne), "pobor", Z), [200, 200]);
  assert.deepEqual(zloz(rowne).blokady, []);
  const rozne = zGodzina(["0,500", "0,400"], ["0,200", "0,300"]);
  assert.deepEqual(wartosci(czytaj(rozne), "pobor", Z), [300, 100]);
  assert.deepEqual(zloz(rozne).blokady, [{ kod: "blad_sprzeczne", znacznik: Z }]);
  // Trzeci wiersz jednej serii tworzy parę z ostatnim, drugim wierszem drugiej.
  const nadmiar = zGodzina(["0,500", "0,400", "0,400"], ["0,300", "0,200"]);
  assert.deepEqual(wartosci(czytaj(nadmiar), "pobor", Z), [200, 200, 200]);
  assert.deepEqual(zloz(nadmiar).blokady, []);
});

test("B16: 03:00 w dobie zmiany czasu na zimowy: dwie osobne godziny, jeden wiersz na brzegu pliku i para tylko w jednej serii", () => {
  const Z3 = "2025-10-26 03:00";
  const doba = { od: "2025-10-26", do: "2025-10-26", ziarno: 3, ...PRZED };
  const l = linie(doba);
  const iP = indeks(l, SERIA_POBRANA, Z3);
  const iO = indeks(l, SERIA_ODDANA, Z3);
  const pelna = [[iP, "0,500"], [iP + 1, "0,000"], [iO, "0,000"], [iO + 1, "0,300"]].reduce((a, [i, x]) => zmienWiersz(a, i, 3, x), l);
  const w = czytaj(zLinii(pelna));
  assert.deepEqual(wartosci(w, "pobor", Z3), [500, 0]);
  assert.deepEqual(wartosci(w, "oddanie", Z3), [0, 300]);

  // Plik kończy się na pierwszym albo zaczyna od drugiego wiersza 03:00: jedna para.
  for (const [obciecie, wystapienie] of [[{ obetnijKoniec: 22 }, 1], [{ obetnijPoczatek: 3 }, 2]]) {
    const brzeg = czytaj(generuj({ ...doba, ...obciecie }).surowy);
    assert.deepEqual(brzeg.wiersze.filter((x) => x.znacznik === Z3).map((x) => [x.seria, x.wystapienie]), [["oddanie", wystapienie], ["pobor", wystapienie]]);
  }

  // Para w jednej serii i jeden wiersz w drugiej: druga godzina bez bilansu i poza sumami.
  const [cala] = zloz(zLinii(pelna)).miesiace;
  for (const usuniety of [iO + 1, iP + 1]) {
    const bajty = zLinii(pelna.filter((_, i) => i !== usuniety));
    const o = czytaj(bajty);
    assert.deepEqual([wartosci(o, "pobor", Z3), wartosci(o, "oddanie", Z3)], [[500], [0]]);
    const z = zloz(bajty);
    assert.deepEqual(z.blokady, []);
    assert.deepEqual([z.miesiace[0].poborWh, z.miesiace[0].oddanieWh], [cala.poborWh, cala.oddanieWh - 300]);
  }
});

test("B17: nieistniejąca godzina 03:00 doby zmiany czasu na letni w obu seriach: przyjęty, poza zakresem i sumami", () => {
  const marzec = { od: "2026-03-01", do: "2026-03-31", ziarno: 4 };
  const dodaj = (l, seria, wartosc) => l.toSpliced(indeks(l, seria, "2026-03-29 02:00") + 1, 0, wiersz(seria, "2026-03-29 03:00", wartosc));
  const przed = zloz(zLinii(dodaj(dodaj(linie({ ...marzec, ...PRZED }), SERIA_POBRANA, "0,500"), SERIA_ODDANA, "0,100")));
  const netto = zloz(zLinii(dodaj(dodaj(linie(marzec), SERIA_POBOR, "0,400"), SERIA_ODDANIE, "0,000")));
  assert.equal(przed.pliki[0].stan, "przyjety");
  assert.deepEqual(przed.blokady, []);
  assert.equal(przed.pliki[0].wierszeDanych, 2 * 743 + 2);
  assert.equal(przed.zakres.pelne_miesiace, 1);
  assert.deepEqual([przed.zakres, przed.miesiace], [netto.zakres, netto.miesiace]);
  assert.deepEqual(przed.miesiace, zloz(generuj(marzec).surowy).miesiace);
});

test("opis układu dla wiadomości bez pliku: plik przed zbilansowaniem jest przyjęty, z liczbą wierszy pliku", async () => {
  const o = await odciskPliku(generuj({ ...STYCZEN, ...PRZED }).surowy);
  assert.deepEqual([o.wynik, o.wiersze_danych], ["PRZYJETY", 2 * 744]);
});

test("ta sama godzina wiele razy w obu seriach przed zbilansowaniem: odczyt w limicie czasu", () => {
  const w = (seria) => `${wiersz(seria, "2025-10-26 03:00", "0,100")}\n`;
  const t0 = performance.now();
  const o = czytajTauron(`${NAGLOWEK_BEZ_NUMEROW}\n${w(SERIA_ODDANA).repeat(25000)}${w(SERIA_POBRANA).repeat(25000)}`);
  assert.ok(performance.now() - t0 < 5000);
  assert.equal(o.ok, true, JSON.stringify(o).slice(0, 200));
  assert.equal(o.wiersze.length, 50000);
});

// Postać tych zapisów ma zostać.
test("zapis zbiorów serii w kodzie: SERIE, CZYNNE i CZYNNE_PRZED_BILANSEM", () => {
  const kod = readFileSync(fileURLToPath(new URL("../app/lib/tauron.js", import.meta.url)), "utf8");
  const mapa = /const SERIE = new Map\(\[\n([\s\S]*?)\n\]\);/.exec(kod);
  assert.equal(mapa[1].split("\n").length, 6);
  assert.ok(kod.includes('const CZYNNE = new Set(["oddanie", "pobor"]);'));
  assert.ok(kod.includes('const CZYNNE_PRZED_BILANSEM = new Set(["oddana_bez_bilansu", "pobrana_bez_bilansu"]);'));
});
