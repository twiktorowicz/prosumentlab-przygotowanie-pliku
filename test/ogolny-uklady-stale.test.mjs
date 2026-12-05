// Układy rozpoznane działają jak tryb Taurona (app/lib/ogolny.js, ogolny-uklady.js, ogolny-zestaw.js,
// zgloszenie-ogolny.js, ogolny-opis.js): kolumny stałe bez decyzji klienta, krok 5 bez potwierdzenia
// (i bez klucza `sprawdzone_przez_uzytkownika` w zgloszenie.json), ostrzejsze warunki rozpoznania
// (komórki kolumn z ilościami i etykiet), a w pliku `nieznany` blokada „Dalej”, gdy klient usunął
// wszystkie kolumny z datą albo z liczbami, które narzędzie zostawiało. Karta pliku bez listy kolumn
// jest na stronie, więc ją sprawdza próba w przeglądarce. Dane tylko z generatora.
//
// Testy: N110 (kolumny stałe), N111 (krok 5 bez potwierdzenia i bez klucza), N112 (ostrzejsze
// warunki), N113 (blokada po usunięciu wszystkich kolumn z datą albo z liczbami).

import { test } from "node:test";
import assert from "node:assert/strict";

import { odczytajPlik, opisPliku, plikWyjsciowy, widok, zmienJednostke, zmienKolumny, zmienRole } from "../app/lib/ogolny.js";
import { przygotujZestaw, zlozZestaw } from "../app/lib/ogolny-zestaw.js";
import { przygotujZgloszenieZestawu, zlozZgloszenieZestawu } from "../app/lib/zgloszenie-ogolny.js";
import { TEKSTY } from "../app/teksty.js";
import {
  generujElicznikDane, generujEneaPortal, generujPgeEbok, generujTabele, ukladEneaPortal, ukladNieznany,
} from "../narzedzia/generator.mjs";

const NUMER = "K7M3-Q9TX";
const DATA = "2026-12-01";
const utf8 = (t) => new TextEncoder().encode(t);
const tekstPliku = (bajty) => new TextDecoder("utf-8", { fatal: true }).decode(bajty);
const jsonPliku = (w, nazwa) => JSON.parse(tekstPliku(w.zawartosc.find((p) => p.nazwa === nazwa).bajty));
const stanZ = async (bajty) => {
  const w = await odczytajPlik(bajty);
  assert.equal(w.ok, true, w.kod);
  return w.stan;
};

// Trzy układy rozpoznane z generatora: bajty, układ i oczekiwane role kolumn (tabela układów).
const PGE = () => generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" });
const ELICZNIK = () => generujElicznikDane({ od: "2026-10-01", do: "2026-10-31" });
const ENEA = async () => (await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31" })).xlsx;
const UKLADY = [
  ["pge_ebok", async () => PGE().bajty, ["punkt", "data", "kierunek", ...Array(24).fill("godziny_doby")]],
  ["elicznik_dane", async () => ELICZNIK().bajty, ["data_godzina", "strefa", "wartosc", "kierunek", "inna"]],
  ["enea_portal", ENEA, ["data_godzina", "pobor", "oddanie"]],
];

// --- N110: kolumny układów rozpoznanych są stałe ------------------------------------------------------

test("N110: kolumny układów rozpoznanych są stałe: role, postać i jednostka z układu, a decyzja klienta niczego nie zmienia", async () => {
  for (const [uklad, bajty, role] of UKLADY) {
    const stan = await stanZ(await bajty());
    assert.equal(stan.uklad, uklad);
    const w = widok(stan);
    assert.equal(w.listyWyboru, false, uklad);
    assert.deepEqual(w.zatrzymania, [], uklad);
    // Źródło ról to układ; kolumna kodu punktu poboru w pliku PGE jest usunięta i nie ma roli.
    assert.deepEqual(w.kolumny.map((k) => (k.zostaje ? k.rola : "punkt")), role, uklad);
    assert.ok(w.kolumny.filter((k) => k.zostaje).every((k) => k.rolaZrodlo === "uklad"), uklad);
    assert.deepEqual(w.jednostka, { wartosc: "kWh", zrodlo: "uklad" }, uklad);
    // Żadna kolumna nie jest do przywrócenia ani do usunięcia: decyzji klienta nie ma.
    assert.ok(w.kolumny.every((k) => k.mozeWrocic === false), uklad);
    const kodPunktu = w.kolumny.filter((k) => !k.zostaje);
    assert.deepEqual(kodPunktu.map((k) => [k.nazwa, k.powod]), uklad === "pge_ebok" ? [["KodPP", "punkt_poboru"]] : [], uklad);

    // Każda próba zmiany (usunięcie, przywrócenie, każda kolumna osobno i wszystkie naraz) daje ten sam widok,
    // ten sam plik wyjściowy i ten sam opis do zgłoszenia.
    const wszystkie = w.kolumny.map((k) => k.indeks);
    const proby = [
      ...w.kolumny.flatMap((k) => [[[k.indeks], false], [[k.indeks], true]]),
      [wszystkie, false],
      [wszystkie, true],
    ];
    for (const [indeksy, zostaje] of proby) {
      const po = zmienKolumny(stan, indeksy, { zostaje });
      assert.deepEqual(widok(po), w, `${uklad}: ${indeksy.length} kolumn, zostaje ${zostaje}`);
      assert.equal(plikWyjsciowy(po).tekst, plikWyjsciowy(stan).tekst, uklad);
      assert.deepEqual(opisPliku(po), opisPliku(stan), uklad);
    }
    // Rola i jednostka też są stałe.
    assert.equal(zmienRole(stan, [1], "inna"), stan, uklad);
    assert.equal(zmienJednostke(stan, "Wh"), stan, uklad);
  }
});

test("N110: plik wyjściowy układów rozpoznanych jak dotąd: PGE bez kodu punktu poboru, Enea i „Pobierz dane” bez zmian, bez kolumny technicznej", async () => {
  const pge = PGE();
  const bezKodu = pge.tekst.split("\r\n").slice(0, -1).map((l) => `${l.slice(l.indexOf(";") + 1)}\n`).join("");
  assert.equal(plikWyjsciowy(await stanZ(pge.bajty)).tekst, bezKodu);
  const e = ELICZNIK();
  const bezTechnicznej = e.tekst.split("\n").slice(0, -1).map((l) => `${l.replace(/;$/, "")}\n`).join("");
  assert.equal(plikWyjsciowy(await stanZ(e.bajty)).tekst, bezTechnicznej);
  const linie = plikWyjsciowy(await stanZ(await ENEA())).tekst.split("\n");
  assert.equal(linie.length, 1 + 745 + 1);
  assert.equal(linie[0], "Dzień;Energia czynna pobrana (1.8.0) po bilansowaniu;Energia czynna oddana (2.8.0) po bilansowaniu");
});

test("N110: zakres układu rozpoznanego nie zależy od decyzji klienta: usunięcie kolumn jest bez skutku, zakres jest policzony", async () => {
  const w = await odczytajPlik(PGE().bajty);
  const bez = zlozZestaw([{ ...w, stan: zmienKolumny(w.stan, [1, 2], { zostaje: false }) }]);
  assert.equal(bez.uklad, "pge_ebok");
  assert.equal(bez.zakres.pelne_miesiace, 1);
  assert.equal(bez.zakresKlucz, "zakres_za_krotki", "jeden pełny miesiąc: tekst zakresu jak w trybie Taurona");
  assert.deepEqual(bez.zatrzymania, []);
});

// --- N111: krok 5 bez potwierdzenia, zgloszenie.json bez klucza ---------------------------------------

const NAGLOWKI_JSON = ["format", "wersja_formatu", "narzedzie", "numer", "utworzono", "zgoda_przypadek_testowy", "tryb", "operator", "ppe_porownane", "pliki", "zakres", "uwagi"];

test("N111: zgłoszenie z samymi plikami układów rozpoznanych: bez potwierdzenia „Dalej” przechodzi, w zgloszenie.json nie ma klucza sprawdzone_przez_uzytkownika", async () => {
  for (const [uklad, bajty] of UKLADY) {
    const pliki = [await bajty()];
    for (const potwierdzenie of [undefined, false, true]) {
      const zestaw = await przygotujZestaw(pliki);
      const w = zlozZgloszenieZestawu({ zestaw, formularz: {}, numer: NUMER, utworzono: DATA, potwierdzenie });
      assert.equal(w.moznaZapisac, true, `${uklad}: ${w.powod}`);
      assert.equal(w.powod, null, uklad);
      assert.equal(w.wymagaPotwierdzenia, false, uklad);
      assert.ok(!w.zatrzymania.includes("ogolny_potwierdzenie_brak"), uklad);
      const z = jsonPliku(w, "zgloszenie.json");
      assert.equal("sprawdzone_przez_uzytkownika" in z, false, uklad);
      assert.deepEqual(Object.keys(z), NAGLOWKI_JSON, uklad);
      // Opis kolumn jak dotąd: kolumna z listy, rola i źródło `uklad`.
      assert.equal(z.pliki[0].uklad, uklad);
      assert.ok(z.pliki[0].kolumny.filter((k) => k.zostaje).every((k) => k.rola_zrodlo === "uklad"), uklad);
    }
    const zip = await przygotujZgloszenieZestawu(pliki, { formularz: {}, numer: NUMER, utworzono: DATA });
    assert.equal(zip.moznaZapisac, true, uklad);
    assert.ok(zip.zip instanceof Uint8Array, uklad);
  }
});

test("N111: plik nieznany: potwierdzenie obowiązkowe, a klucz sprawdzone_przez_uzytkownika jest true", async () => {
  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  const pliki = [generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze })];
  const zestaw = await przygotujZestaw(pliki, { operator: "inny" });
  const bez = zlozZgloszenieZestawu({ zestaw, formularz: {}, numer: NUMER, utworzono: DATA });
  assert.deepEqual([bez.moznaZapisac, bez.powod, bez.wymagaPotwierdzenia], [false, "brak_potwierdzenia", true]);
  assert.deepEqual(bez.zatrzymania, ["ogolny_potwierdzenie_brak"]);
  const z = await przygotujZgloszenieZestawu(pliki, { operator: "inny", formularz: {}, numer: NUMER, utworzono: DATA, potwierdzenie: true });
  assert.equal(z.moznaZapisac, true);
  assert.equal(z.wymagaPotwierdzenia, true);
  assert.equal(jsonPliku(z, "zgloszenie.json").sprawdzone_przez_uzytkownika, true);
  assert.deepEqual(Object.keys(jsonPliku(z, "zgloszenie.json")).slice(8, 11), ["ppe_porownane", "sprawdzone_przez_uzytkownika", "pliki"]);
});

// --- N112: ostrzejsze warunki układów ------------------------------------------------------------------

// Zamienia komórkę `kolumna` (od 0) w `wiersz`-tym wierszu danych (od 0) tekstu z generatora.
function zmienKomorke(tekst, koniecLinii, wiersz, kolumna, nowa) {
  const linie = tekst.split(koniecLinii);
  const pola = linie[1 + wiersz].split(";");
  pola[kolumna] = nowa;
  linie[1 + wiersz] = pola.join(";");
  return linie.join(koniecLinii);
}
const role = (w) => w.kolumny.map((k) => k.rola);

test("N112: plik PGE z tekstem w jednej komórce H05 jest plikiem nieznany: lista kolumn, role jak dla zwykłego pliku, wybór operatora", async () => {
  const pge = generujPgeEbok({ od: "2026-10-01", do: "2026-10-05" });
  const z = await przygotujZestaw([utf8(zmienKomorke(pge.tekst, "\r\n", 3, 3 + 4, "brak"))]);
  assert.equal(z.uklad, "nieznany");
  const w = widok(z.przyjete[0].stanPliku);
  assert.equal(w.listyWyboru, true);
  assert.deepEqual([w.kolumny[1].rola, w.kolumny[2].rola], ["data", "kierunek"]);
  // Komórka tekstu w jednym z 15 wierszy nie zmienia roli kolumny (rola z 90% komórek), ale lista kolumn jest.
  assert.deepEqual([w.kolumny[7].nazwa, w.kolumny[7].rodzaj], ["H05", "etykieta"]);
  assert.equal(w.kolumny.filter((k) => k.rola === "godziny_doby").length, 24, "wszystkie godziny");
  assert.equal(w.postac, "doba_w_wierszu");
  assert.ok(z.zatrzymania.includes("ogolny_operator_brak"));
  // Data, kierunek i godziny doby wystarczają do zakresu z dni, który plik nieznany liczy jak plik PGE.
  assert.equal(z.zakres.podstawa, "dni");
  // Ta sama tabela bez tekstu jest układem pge_ebok.
  assert.equal((await przygotujZestaw([pge.bajty])).uklad, "pge_ebok");
});

// Warunek rodzaju `etykieta` dla `Strefa` i `Status` w pliku eLicznika to sam warunek komórek z tabeli
// rodzajów (niepuste komórki: mało różnych wartości, dozwolone znaki), a nie wynik klasyfikacji kolumny:
// kolumna pusta (rodzaj `pusta`) i strefy „1”, „2”, „3” (rodzaj `liczba`) go spełniają, więc plik
// zostaje układem `elicznik_dane`.
test("N112: elicznik_dane z pustą kolumną Strefa albo Status i ze strefami „1”, „2”, „3” zostaje układem rozpoznanym", async () => {
  const el = generujElicznikDane({ od: "2026-10-01", do: "2026-10-05" });
  // Zamienia komórkę kolumny `kolumna` (od 0) w każdym wierszu danych wynikiem `nowa(numer wiersza od 0)`.
  const wKazdym = (kolumna, nowa) => el.tekst.split("\n").map((linia, i) => {
    if (i === 0 || linia === "") return linia;
    const pola = linia.split(";");
    pola[kolumna] = nowa(i - 1);
    return pola.join(";");
  }).join("\n");
  const przypadki = [
    ["Strefa pusta", wKazdym(1, () => ""), "pusta"],
    ["Status pusty", wKazdym(4, () => ""), "pusta"],
    ["strefy 1, 2, 3", wKazdym(1, (i) => String((i % 3) + 1)), "liczba"],
    ["Status 1, 2, 3", wKazdym(4, (i) => String((i % 3) + 1)), "liczba"],
  ];
  for (const [nazwa, tekst, rodzaj] of przypadki) {
    const z = await przygotujZestaw([utf8(tekst)]);
    assert.equal(z.uklad, "elicznik_dane", nazwa);
    const w = widok(z.przyjete[0].stanPliku);
    assert.equal(w.listyWyboru, false, nazwa);
    assert.ok(w.kolumny.every((k) => k.rolaZrodlo === "uklad"), nazwa);
    const kolumna = nazwa.startsWith("Status") ? 4 : 1;
    assert.equal(z.przyjete[0].stanPliku.kolumny[kolumna].rodzaj, rodzaj, `${nazwa}: rodzaj kolumny z klasyfikacji nie jest warunkiem układu`);
    assert.ok(z.zakres, nazwa);
  }
  // Ta sama kolumna z 13 różnymi wartościami warunku nie spełnia: plik nieznany.
  const trzynascie = await przygotujZestaw([utf8(wKazdym(1, (i) => `Strefa ${(i % 13) + 1}`))]);
  assert.equal(trzynascie.uklad, "nieznany");
});

test("N112: arkusz Enei z tekstem w kolumnie poboru jest plikiem nieznany", async () => {
  const uklad = ukladEneaPortal({ od: "2026-10-01", do: "2026-10-05" });
  const csv = uklad.csv.map((w) => [...w]);
  const naglowek = csv.findIndex((w) => w[0] === "Dzień");
  csv[naglowek + 3][1] = "brak";
  const z = await przygotujZestaw([utf8(csv.map((w) => `${w.join(";")}\n`).join(""))]);
  assert.equal(z.uklad, "nieznany");
  const w = widok(z.przyjete[0].stanPliku);
  assert.deepEqual(role(w), ["data_godzina", null, "oddanie"], "kolumna poboru z tekstem jest proponowana do usunięcia");
  assert.equal(w.kolumny[1].powod, "tekst");
  assert.equal(w.listyWyboru, true);
  // Bez tekstu ten sam układ jest rozpoznany.
  const czysty = uklad.csv.map((r) => `${r.join(";")}\n`).join("");
  assert.equal((await przygotujZestaw([utf8(czysty)])).uklad, "enea_portal");
});

test("N112: plik „Pobierz dane” z tekstem w kolumnie Wartość albo ze Statusem o 13 różnych wartościach jest plikiem nieznany", async () => {
  const e = generujElicznikDane({ od: "2026-10-01", do: "2026-10-05" });
  const zTekstem = await przygotujZestaw([utf8(zmienKomorke(e.tekst, "\n", 4, 2, "brak"))]);
  assert.equal(zTekstem.uklad, "nieznany");
  const w1 = widok(zTekstem.przyjete[0].stanPliku);
  assert.deepEqual([role(w1)[0], role(w1)[1], role(w1)[2], role(w1)[3]], ["data_godzina", "strefa", null, "kierunek"]);
  assert.equal(w1.kolumny[2].powod, "tekst");

  // Status: trzynaście różnych wartości z samych liter (dwanaście to jeszcze etykieta).
  const wartosciStatusu = (ile) => (i) => `Poprawny ${String.fromCharCode(65 + (i % ile))}`;
  const zeStatusem = (ile) => {
    const linie = e.tekst.split("\n");
    for (let i = 1; i < linie.length - 1; i++) {
      const pola = linie[i].split(";");
      pola[4] = wartosciStatusu(ile)(i);
      linie[i] = pola.join(";");
    }
    return utf8(linie.join("\n"));
  };
  const trzynascie = await przygotujZestaw([zeStatusem(13)]);
  assert.equal(trzynascie.uklad, "nieznany");
  const w2 = widok(trzynascie.przyjete[0].stanPliku);
  assert.deepEqual([w2.kolumny[4].nazwa, w2.kolumny[4].rodzaj, w2.kolumny[4].zostaje, w2.kolumny[4].powod], ["Status", "tekst", false, "tekst"]);
  assert.deepEqual(role(w2).slice(0, 4), ["data_godzina", "strefa", "wartosc", "kierunek"]);
  assert.equal((await przygotujZestaw([zeStatusem(12)])).uklad, "elicznik_dane", "dwanaście wartości spełnia warunek etykiety");
});

test("N112: kolumna Strefa z wartościami spoza warunku etykiety (za długa wartość) daje plik nieznany; stała Strefa „Cała doba” zostaje układem", async () => {
  const g11 = generujElicznikDane({ od: "2026-03-01", do: "2026-03-05", taryfa: "G11" });
  assert.equal((await przygotujZestaw([g11.bajty])).uklad, "elicznik_dane");
  const dluga = utf8(zmienKomorke(g11.tekst, "\n", 2, 1, "x".repeat(41)));
  assert.equal((await przygotujZestaw([dluga])).uklad, "nieznany");
  const zCyframi = utf8(zmienKomorke(g11.tekst, "\n", 2, 1, "Strefa 12345"));
  assert.equal((await przygotujZestaw([zCyframi])).uklad, "nieznany", "więcej niż 4 cyfry");
});

test("N112: puste komórki kolumn z ilościami nie psują rozpoznania (godzina bez oddania w pliku Enei, dzień z krótszą dobą w PGE)", async () => {
  const uklad = ukladEneaPortal({ od: "2026-10-01", do: "2026-10-05", bezOddania: (i) => i % 5 === 0 });
  const csv = uklad.csv.map((r) => `${r.join(";")}\n`).join("");
  assert.equal((await przygotujZestaw([utf8(csv)])).uklad, "enea_portal");
  const wiosna = generujPgeEbok({ od: "2026-03-28", do: "2026-03-30" });
  assert.equal((await przygotujZestaw([wiosna.bajty])).uklad, "pge_ebok", "doba 23-godzinna ma pustą ostatnią godzinę");
});

// --- N113: blokada po usunięciu wszystkich kolumn z datą albo z liczbami ----------------------------------

const KLUCZ = "ogolny_brak_danych_usuniete";
const nieznanyKolumnowy = () => {
  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  return generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze });
};

test("N113: plik nieznany „Data; Pobór; Oddanie”: usunięcie Daty albo obu kolumn z liczbami zatrzymuje „Dalej”, przywrócenie puszcza", async () => {
  const stan = await stanZ(nieznanyKolumnowy());
  assert.deepEqual(widok(stan).zatrzymania, []);
  for (const [nazwa, indeksy, uwaga] of [["Data", [0], "OGOLNY_BRAK_CZASU"], ["Pobór i Oddanie", [1, 2], "OGOLNY_BRAK_LICZB"]]) {
    const bez = zmienKolumny(stan, indeksy, { zostaje: false });
    const w = widok(bez);
    assert.ok(w.zatrzymania.includes(KLUCZ), nazwa);
    assert.deepEqual(w.uwagi, [{ kod: uwaga }], `${nazwa}: uwaga jak dotąd`);
    assert.ok(w.komunikaty.some((m) => m.klucz === KLUCZ), nazwa);
    assert.ok(!w.komunikaty.some((m) => m.klucz === "ogolny_brak_danych"), `${nazwa}: jeden tekst, nie dwa`);

    // Zestaw: „Dalej” zatrzymane (przy wybranym operatorze), zgłoszenie nie powstaje.
    const zestaw = zlozZestaw([{ ok: true, tryb: "ogolny", stan: bez }], { operator: "inny" });
    assert.ok(zestaw.zatrzymania.includes(KLUCZ), nazwa);
    const zg = zlozZgloszenieZestawu({ zestaw, formularz: {}, numer: NUMER, utworzono: DATA, potwierdzenie: true });
    assert.deepEqual([zg.moznaZapisac, zg.powod], [false, "zatrzymanie"], nazwa);
    assert.ok(zg.zatrzymania.includes(KLUCZ), nazwa);

    // Po przywróceniu usuniętych kolumn „Dalej” przechodzi. Samo przywrócenie Poboru po usunięciu obu kolumn
    // z energią zostawia zatrzymanie `ogolny_kierunek_usuniety` (oddania nie ma w żadnym pliku).
    const wraca = zmienKolumny(bez, indeksy, { zostaje: true });
    assert.deepEqual(widok(wraca).zatrzymania, [], `${nazwa}: po przywróceniu`);
    assert.deepEqual(widok(wraca).uwagi, [], nazwa);
    const dalej = zlozZestaw([{ ok: true, tryb: "ogolny", stan: wraca }], { operator: "inny" });
    assert.deepEqual(dalej.zatrzymania, [], nazwa);
  }
  // Samo przywrócenie Poboru po usunięciu obu kolumn z energią zostawia zatrzymanie `ogolny_kierunek_usuniety`.
  const bezObu = zmienKolumny(stan, [1, 2], { zostaje: false });
  assert.deepEqual(zlozZestaw([{ ok: true, tryb: "ogolny", stan: zmienKolumny(bezObu, [1], { zostaje: true }) }], { operator: "inny" }).zatrzymania, ["ogolny_kierunek_usuniety"]);
  // Sama pierwsza kolumna usunięta: zostają dwie kolumny, więc jedyne zatrzymanie widoku pliku to brak danych.
  assert.deepEqual(widok(zmienKolumny(stan, [0], { zostaje: false })).zatrzymania, [KLUCZ]);
  // Widok pliku nie zna blokady `ogolny_kierunek_usuniety` (zależy od całego zgłoszenia, ustala ją zestaw): usunięcie
  // tylko jednej z dwóch kolumn z liczbami nie zatrzymuje widoku, a zestaw zatrzymuje dopiero wtedy, gdy w żadnym
  // pliku nie zostaje kolumna z tą rolą.
  for (const indeksy of [[1], [2]]) assert.deepEqual(widok(zmienKolumny(stan, indeksy, { zostaje: false })).zatrzymania, []);
});

test("N113: grupa godzin doby usunięta w całości liczy się jak kolumny z liczbami; usunięcie samej daty też zatrzymuje", async () => {
  const doba = ukladNieznany({ od: "2026-10-01", do: "2026-10-12", postac: "doba" });
  const stan = await stanZ(generujTabele({ naglowki: doba.naglowki, wiersze: doba.wiersze }));
  const w = widok(stan);
  assert.equal(w.grupy.length, 1);
  assert.deepEqual(w.zatrzymania, []);
  const bezGodzin = widok(zmienKolumny(stan, w.grupy[0].indeksy, { zostaje: false }));
  assert.ok(bezGodzin.zatrzymania.includes(KLUCZ));
  assert.deepEqual(widok(zmienKolumny(stan, [0], { zostaje: false })).zatrzymania, [KLUCZ]);
  // Część godzin zostaje: bez blokady.
  assert.deepEqual(widok(zmienKolumny(stan, w.grupy[0].indeksy.slice(0, 20), { zostaje: false })).zatrzymania, []);
});

// Kolumny grupy godzin doby mogą mieć „ścisły” rodzaj inny niż `liczba`: rola powstaje z rodzaju liczonego
// z progiem 90% liczb (jedna komórka z tekstem w dwunastu nie przeszkadza), a rodzaj kolumny z samych
// pasujących komórek wychodzi wtedy `etykieta` (mało różnych wartości) i propozycja ją zostawia. Taka grupa
// usunięta w całości też zatrzymuje „Dalej”: o tym decyduje rola `godziny_doby` w warunku „liczby”.
test("N113: grupa godzin doby o rodzaju etykieta (jedna komórka z tekstem w każdej kolumnie) usunięta w całości zatrzymuje „Dalej” dzięki roli godziny_doby", async () => {
  const dni = Array.from({ length: 12 }, (_, i) => `2026-10-${String(i + 1).padStart(2, "0")}`);
  const naglowki = ["Data", ...Array.from({ length: 24 }, (_, j) => `Godz ${String(j + 1).padStart(2, "0")}`)];
  // Wartości z pięciu różnych liczb; w kolumnie j jeden wiersz (j modulo 12) ma tekst „brak”.
  const wiersze = dni.map((d, i) => [d, ...Array.from({ length: 24 }, (_, j) => (j % 12 === i ? "brak" : `${(i + j) % 5},5`))]);
  const stan = await stanZ(generujTabele({ naglowki, wiersze }));
  const godziny = stan.kolumny.slice(1);
  assert.ok(godziny.every((k) => k.rodzaj === "etykieta" && k.rola === "godziny_doby" && k.zostaje), "kolumny godzin: ścisły rodzaj etykieta, rola godziny_doby, propozycja je zostawia");
  assert.equal(stan.kolumny[0].rodzaj, "czas");
  const w = widok(stan);
  assert.equal(w.grupy.length, 1);
  assert.deepEqual(w.zatrzymania, []);
  const bezGodzin = widok(zmienKolumny(stan, w.grupy[0].indeksy, { zostaje: false }));
  assert.ok(bezGodzin.zatrzymania.includes(KLUCZ), "godziny usunięte w całości");
  assert.ok(bezGodzin.komunikaty.some((m) => m.klucz === KLUCZ));
  // Część godzin zostaje: bez blokady.
  assert.deepEqual(widok(zmienKolumny(stan, w.grupy[0].indeksy.slice(0, 20), { zostaje: false })).zatrzymania, []);
});

test("N113: plik bez kolumny z datą od początku: uwaga OGOLNY_BRAK_CZASU i tekst ogolny_brak_danych, „Dalej” przechodzi; tak samo bez liczb", async () => {
  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  const bezCzasu = await przygotujZestaw([generujTabele({ naglowki: k.naglowki.slice(1), wiersze: k.wiersze.map((w) => w.slice(1)) })], { operator: "inny" });
  assert.deepEqual(bezCzasu.zatrzymania, []);
  assert.deepEqual(bezCzasu.uwagi.length, 0);
  const w = widok(bezCzasu.przyjete[0].stanPliku);
  assert.deepEqual(w.uwagi, [{ kod: "OGOLNY_BRAK_CZASU" }]);
  assert.ok(w.komunikaty.some((m) => m.klucz === "ogolny_brak_danych"));
  assert.ok(!w.komunikaty.some((m) => m.klucz === KLUCZ));
  const zg = zlozZgloszenieZestawu({ zestaw: bezCzasu, formularz: {}, numer: NUMER, utworzono: DATA, potwierdzenie: true });
  assert.equal(zg.moznaZapisac, true, zg.powod);
  assert.ok(zg.uwagi.some((u) => u.kod === "OGOLNY_BRAK_CZASU" && u.gdzie === "pliki[0]"));

  // Data w jednej wartości (kolumna stała) jest w propozycji usunięta: nie było jej wśród zostających, więc bez blokady.
  const stala = await przygotujZestaw([generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze.map((r) => ["2026-10-01 01:00", r[1], r[2]]) })], { operator: "inny" });
  assert.deepEqual(stala.zatrzymania, []);
  assert.deepEqual(widok(stala.przyjete[0].stanPliku).uwagi, [{ kod: "OGOLNY_BRAK_CZASU" }]);

  // Bez liczb od początku: tak samo uwaga bez blokady.
  const bezLiczb = await przygotujZestaw([generujTabele({ naglowki: [k.naglowki[0], "Opis"], wiersze: k.wiersze.map((r, i) => [r[0], ["tak", "nie", "brak"][i % 3]]) })], { operator: "inny" });
  assert.deepEqual(bezLiczb.zatrzymania, []);
  assert.deepEqual(widok(bezLiczb.przyjete[0].stanPliku).uwagi, [{ kod: "OGOLNY_BRAK_LICZB" }]);
});

test("N113: tekst ogolny_brak_danych_usuniete jest w tekstach dla klienta, co do znaku", () => {
  assert.equal(TEKSTY[KLUCZ], "Usunięte są kolumny z datą albo z ilościami energii. Bez nich plik nam się nie przyda. Przywróć je, żeby przejść dalej.");
});
