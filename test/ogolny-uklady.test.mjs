// Układy rozpoznane trybu ogólnego (pge_ebok, elicznik_dane, enea_portal), zestaw plików jednego
// zgłoszenia (tryb, układ, punkt poboru, sprzeczne wartości, zakres) i plik wyjściowy
// (app/lib/ogolny.js, app/lib/ogolny-zestaw.js, app/lib/ogolny-uklady.js). Dane tylko z generatora.
// Ciągi 8 i więcej cyfr budujemy w kodzie z krótszych części albo bierzemy z generatora (fikcyjne
// numery PPE).
//
// Testy: N39–N47 (PGE i eLicznik „Pobierz dane”), N57 (limit 4 MiB), N58 (stosunek kompresji),
// N82 (arkusz enea-portal), N95–N98 (Enea i PGE: jeden kierunek, 12 plików, sprzeczności, dni),
// N102 (role układów rozpoznanych), N106 (suma w arkuszu), N109 (puste ostatnie komórki w arkuszu).

import { test } from "node:test";
import assert from "node:assert/strict";

import { odczytajPlik, opisPliku, plikWyjsciowy, widok, zmienKolumny, zmienRole } from "../app/lib/ogolny.js";
import { odczytajPliki, przygotujZestaw, wstawkiZakresu, zlozZestawPlikow } from "../app/lib/ogolny-zestaw.js";
import { zawartoscZip } from "../app/lib/zgloszenie.js";
import { miesiacZRokiem, tekst } from "../app/lib/odmiana.js";
import { TEKSTY } from "../app/teksty.js";
import { przygotujPliki } from "../app/lib/zgloszenie.js";
import { utworzZip } from "../app/lib/zip.js";
import { LIMIT_WIERSZY } from "../app/lib/tauron.js";
import {
  generuj,
  generujElicznikDane,
  generujEneaPortal,
  generujPgeEbok,
  generujTabele,
  nazwaPlikuPge,
  PPE_FIKCYJNE,
  ukladEneaPortal,
  ukladNieznany,
  zapiszXlsx,
} from "../narzedzia/generator.mjs";
import { czytajZip } from "./pomoc/czytnik-zip.mjs";

// Dzień w zapisie RRRRMMDD, budowany z postaci RRRR-MM-DD (ciągi 8 cyfr nie stoją w źródle).
const zwarta = (dzien) => dzien.replaceAll("-", "");
const dekoduj = (bajty) => new TextDecoder("utf-8", { fatal: true }).decode(bajty);
const BAJTY_PGE_MIESIAC = (opcje = {}) => generujPgeEbok({ od: "2026-10-01", do: "2026-10-31", ...opcje });
const ROK = { od: "2025-12-01", do: "2026-11-30" };

// Pierwszy plik zestawu i jego stan.
const pierwszy = (z) => z.pliki[0];
const wyjscie = (z, i = 0) => z.przyjete[i].wyjscie;

// Wyjście oczekiwane dla pliku PGE: bez pierwszej kolumny, bez końcowego średnika, LF.
const bezKodu = (tekst, koncowy = false) =>
  tekst.split("\r\n").slice(0, -1).map((l) => `${l.slice(l.indexOf(";") + 1).replace(koncowy ? /;$/ : /$^/, "")}\n`).join("");

test("N39: pge-ebok z generatora, 12 miesięcy, trzy kierunki, średnik na końcu: układ, KodPP usunięta, wyjście równe wejściu bez kodu, zakres z dni", async () => {
  const pge = generujPgeEbok({ ...ROK, srednikNaKoncu: true });
  const z = await przygotujZestaw([pge.bajty]);
  assert.equal(z.tryb, "ogolny");
  assert.equal(z.uklad, "pge_ebok");
  assert.equal(z.operator, "pge_dystrybucja");
  assert.equal(pierwszy(z).stan, "przyjety");
  const w = widok(z.przyjete[0].stanPliku);
  assert.deepEqual([w.kolumny[0].zostaje, w.kolumny[0].powod, w.kolumny[0].mozeWrocic], [false, "punkt_poboru", false]);
  assert.equal(w.kolumny.length, 27, "kolumna techniczna nie jest na liście");
  assert.equal(w.kolumny.slice(1).every((k) => k.zostaje), true);
  assert.equal(wyjscie(z).tekst, bezKodu(pge.tekst, true));
  assert.deepEqual(z.analiza.zakres, {
    podstawa: "dni", pelne_miesiace: 12, ciag_od: "2025-12", ciag_do: "2026-11", ciag_miesiace: 12, klasyfikacja: "raport",
  });
  assert.equal(z.zakresKlucz, "zakres_raport", "plik z eBOK PGE ma w kroku 1 tekst zakresu jak w trybie Taurona");
  assert.ok(w.komunikaty.some((k) => k.klucz === "ogolny_uklad_pge"));
  assert.equal(z.ppePorownane, true);
});

test("N40: pge-ebok z dwoma kodami punktu: plik odrzucony, ogolny_wiele_punktow", async () => {
  const z = await przygotujZestaw([generujPgeEbok({ ...ROK, kody: PPE_FIKCYJNE }).bajty]);
  assert.equal(z.przyjete.length, 0);
  assert.deepEqual([pierwszy(z).stan, pierwszy(z).kod, pierwszy(z).klucz], ["blokada", "ogolny_wiele_punktow", "ogolny_wiele_punktow"]);
  assert.ok(z.blokady.some((b) => b.kod === "ogolny_wiele_punktow" && b.plik === 0));
});

test("N41: dwa pliki pge-ebok z różnymi kodami to blad_rozne_ppe; z tym samym przyjęte, ppe_porownane true", async () => {
  const plik = (od, doDnia, kod) => generujPgeEbok({ od, do: doDnia, kody: [kod] }).bajty;
  const rozne = await przygotujZestaw([plik("2026-10-01", "2026-10-31", PPE_FIKCYJNE[0]), plik("2026-11-01", "2026-11-30", PPE_FIKCYJNE[1])]);
  assert.ok(rozne.blokady.some((b) => b.kod === "blad_rozne_ppe"));
  const te_same = await przygotujZestaw([plik("2026-10-01", "2026-10-31", PPE_FIKCYJNE[0]), plik("2026-11-01", "2026-11-30", PPE_FIKCYJNE[0])]);
  assert.deepEqual(te_same.blokady, []);
  assert.equal(te_same.przyjete.length, 2);
  assert.equal(te_same.ppePorownane, true);
  assert.equal(te_same.analiza.zakres.pelne_miesiace, 2);
});

test("N42: pge-ebok z kodem w zapisie wykładniczym i w starej postaci PL…: kolumna usunięta, w wyjściu brak trafień", async () => {
  for (const kodZapis of ["wykladniczy", "stary"]) {
    const pge = generujPgeEbok({ od: "2026-10-01", do: "2026-10-05", kodZapis });
    const z = await przygotujZestaw([pge.bajty]);
    assert.equal(pierwszy(z).stan, "przyjety", kodZapis);
    const k = widok(z.przyjete[0].stanPliku).kolumny[0];
    assert.deepEqual([k.zostaje, k.mozeWrocic], [false, false], kodZapis);
    assert.equal(wyjscie(z).tekst, bezKodu(pge.tekst), kodZapis);
    assert.ok(!/PL[A-Z]|E\+17/.test(wyjscie(z).tekst), kodZapis);
  }
});

test("N43: pge-ebok z kolumną H25 albo z nieznanym kierunkiem to układ nieznany, plik przyjęty według propozycji zwykłej", async () => {
  for (const opcje of [{ dodatkowaKolumna: "H25" }, { kierunekNieznany: true }]) {
    const z = await przygotujZestaw([generujPgeEbok({ od: "2026-10-01", do: "2026-10-05", ...opcje }).bajty]);
    assert.equal(z.uklad, "nieznany", JSON.stringify(opcje));
    assert.equal(pierwszy(z).stan, "przyjety");
    // Plik nieznany z datą, kierunkiem i godzinami doby ma zakres z dni, którego nie ma plik układu rozpoznanego
    // tylko dlatego, że narzędzie go nie rozpoznało.
    assert.equal(z.analiza.zakres?.podstawa ?? "brak", "dni", JSON.stringify(opcje));
    assert.ok(["ogolny_zakres_brak", "ogolny_zakres_miesiace"].includes(z.zakresKlucz), JSON.stringify(opcje));
    const k = widok(z.przyjete[0].stanPliku).kolumny[0];
    assert.deepEqual([k.zostaje, k.mozeWrocic, k.powod], [false, false, "punkt_poboru"]);
    assert.ok(z.zatrzymania.includes("ogolny_operator_brak"), "plik nieznany wymaga wyboru operatora");
  }
  const z = await przygotujZestaw([generujPgeEbok({ od: "2026-10-01", do: "2026-10-05", kierunekNieznany: true }).bajty], { operator: "inny" });
  assert.equal(z.operator, "inny");
  assert.ok(!z.zatrzymania.includes("ogolny_operator_brak"));
});

test("N44: elicznik-dane za X 2026 z dobą 25-godzinną: układ, wyjście równe wejściu bez kolumny technicznej, 745 godzin na serię, miesiąc pełny", async () => {
  const e = generujElicznikDane({});
  const z = await przygotujZestaw([e.bajty]);
  assert.equal(z.uklad, "elicznik_dane");
  assert.equal(z.operator, "tauron_dystrybucja");
  const bezTechnicznej = e.tekst.split("\n").slice(0, -1).map((l) => `${l.replace(/;$/, "")}\n`).join("");
  assert.equal(wyjscie(z).tekst, bezTechnicznej);
  assert.ok(!wyjscie(z).tekst.includes("\r"));
  const wiersze = wyjscie(z).tekst.split("\n").slice(1, -1).map((l) => l.split(";"));
  assert.equal(wiersze.filter((w) => w[3].startsWith("pobrana")).length, 745);
  assert.equal(wiersze.filter((w) => w[3].startsWith("oddana")).length, 745);
  assert.deepEqual(z.analiza.zakres, { podstawa: "godziny", pelne_miesiace: 1, ciag_od: "2026-10", ciag_do: "2026-10", ciag_miesiace: 1, klasyfikacja: "za_krotki" });
  assert.equal(z.ppePorownane, false, "w pliku nie ma numeru punktu poboru");
  const w = widok(z.przyjete[0].stanPliku);
  assert.ok(w.kolumny.every((k) => k.zostaje), "wszystkie pięć kolumn zostaje");
  assert.ok(w.komunikaty.some((k) => k.klucz === "ogolny_uklad_elicznik_dane"));
  assert.ok(!w.komunikaty.some((k) => k.klucz === "ogolny_elicznik_raport"), "podpowiedź o zakładce Raporty nie istnieje");
});

test("N44: elicznik-dane w G11 i z godzinami GG:MM: stałe kolumny Strefa i Status zostają; doba 23-godzinna bez 3:00 też daje pełny miesiąc", async () => {
  const e = generujElicznikDane({ od: "2026-03-01", do: "2026-03-31", taryfa: "G11", godzinaDwie: true, kolejnosc: "czas" });
  const z = await przygotujZestaw([e.bajty]);
  assert.equal(z.uklad, "elicznik_dane");
  const w = widok(z.przyjete[0].stanPliku);
  assert.ok(w.kolumny.every((k) => k.zostaje));
  assert.equal(w.kolumny[1].rodzaj, "stala");
  assert.equal(z.analiza.zakres.pelne_miesiace, 1);
});

test("N45: dwanaście plików elicznik-dane po miesiącu: zakres 12 miesięcy, klasyfikacja raport", async () => {
  const miesiace = [["2025-12-01", "2025-12-31"], ["2026-01-01", "2026-01-31"], ["2026-02-01", "2026-02-28"], ["2026-03-01", "2026-03-31"], ["2026-04-01", "2026-04-30"], ["2026-05-01", "2026-05-31"],
    ["2026-06-01", "2026-06-30"], ["2026-07-01", "2026-07-31"], ["2026-08-01", "2026-08-31"], ["2026-09-01", "2026-09-30"], ["2026-10-01", "2026-10-31"], ["2026-11-01", "2026-11-30"]];
  const bajty = miesiace.map(([od, doDnia]) => generujElicznikDane({ od, do: doDnia }).bajty);
  const z = await przygotujZestaw(bajty);
  assert.equal(z.przyjete.length, 12, "do zgłoszenia trafia najwyżej 12 plików: wszystkie dwanaście");
  assert.equal(z.analiza.zakres.pelne_miesiace, 12);
  assert.equal(z.analiza.zakres.klasyfikacja, "raport");
  assert.equal(z.analiza.zakres.ciag_od, "2025-12");
  assert.equal(z.analiza.zakres.ciag_do, "2026-11");
  assert.equal(z.zakresKlucz, "zakres_raport", "plik „Pobierz dane” ma teksty zakresu jak tryb Taurona");
  // Trzynasty plik jest odrzucony i nie jest czytany; opcji maksPlikow nie ma.
  const trzynasty = await przygotujZestaw([...bajty, generujElicznikDane({ od: "2026-12-01", do: "2026-12-31" }).bajty]);
  assert.equal(trzynasty.przyjete.length, 12);
  assert.deepEqual([trzynasty.pliki[12].stan, trzynasty.pliki[12].kod, trzynasty.pliki[12].klucz], ["odrzucony", "blad_za_duzo_plikow", "blad_za_duzo_plikow"]);
  assert.equal(trzynasty.analiza.zakres.pelne_miesiace, 12, "trzynasty plik nie wchodzi do zakresu");
  const ignorowana = await przygotujZestaw([...bajty, bajty[0]], { maksPlikow: 3 });
  assert.equal(ignorowana.przyjete.length, 12, "opcja maksPlikow już nie istnieje");
});

// Plik o nieznanym układzie: jedyny, który zostaje przy tekstach zakresu trybu ogólnego.
test("ogolny_zakres_miesiace w trzech formach: 1, 3 i 12 miesięcy, bez zdania o raporcie (plik o nieznanym układzie)", async () => {
  const OPIS = { 1: ["2026-10-01", "2026-10-31"], 3: ["2026-08-01", "2026-10-31"], 12: ["2025-11-01", "2026-10-31"] };
  const oczekiwane = {
    1: "Pliki obejmują 1 pełny miesiąc z rzędu, od października 2026 r. do października 2026 r.",
    3: "Pliki obejmują 3 pełne miesiące z rzędu, od sierpnia 2026 r. do października 2026 r.",
    12: "Pliki obejmują 12 pełnych miesięcy z rzędu, od listopada 2025 r. do października 2026 r.",
  };
  for (const [n, [od, doDnia]] of Object.entries(OPIS)) {
    const k = ukladNieznany({ od, do: doDnia });
    const z = await przygotujZestaw([generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze })], { operator: "inny" });
    assert.equal(z.uklad, "nieznany");
    assert.equal(z.zakresKlucz, "ogolny_zakres_miesiace", `${n} miesięcy`);
    assert.equal(z.zakres.pelne_miesiace, Number(n));
    const [rokOd, miesOd] = z.zakres.ciag_od.split("-").map(Number);
    const [rokDo, miesDo] = z.zakres.ciag_do.split("-").map(Number);
    const wstawki = {
      n: z.zakres.pelne_miesiace,
      od: miesiacZRokiem(rokOd, miesOd, TEKSTY.miesiace_dopelniacz),
      do: miesiacZRokiem(rokDo, miesDo, TEKSTY.miesiace_dopelniacz),
    };
    const tresc = tekst(TEKSTY, "ogolny_zakres_miesiace", wstawki);
    assert.equal(tresc, oczekiwane[n]);
    assert.doesNotMatch(tresc, /raport|wystarczy/i);
  }
  assert.deepEqual(Object.keys(TEKSTY.ogolny_zakres_miesiace), ["jeden", "kilka", "wiele"]);
});

test("N46: dwa pliki elicznik-dane z tą samą godziną i różną wartością to blad_sprzeczne", async () => {
  const a = generujElicznikDane({ od: "2026-10-01", do: "2026-10-31", ziarno: 1 }).bajty;
  const b = generujElicznikDane({ od: "2026-10-31", do: "2026-11-30", ziarno: 2 }).bajty;
  const z = await przygotujZestaw([a, b]);
  const blokada = z.blokady.find((x) => x.kod === "blad_sprzeczne");
  assert.ok(blokada);
  assert.match(blokada.znacznik, /^2026-10-31 \d{2}:00$|^2026-11-01 00:00$/);
});

test("N47: raport godzinowy i plik elicznik-dane w jednym zgłoszeniu; pge-ebok i plik nieznany: drugi plik dostaje tryb_mieszany", async () => {
  const raport = generuj({ od: "2026-10-01", do: "2026-10-31", kodowanie: "utf-8" }).surowy;
  const dane = generujElicznikDane({ od: "2026-10-01", do: "2026-10-31" }).bajty;
  const nieznany = (() => { const k = ukladNieznany(); return generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze }); })();
  const pge = BAJTY_PGE_MIESIAC().bajty;

  const a = await przygotujZestaw([raport, dane]);
  assert.equal(a.tryb, "tauron");
  assert.deepEqual([a.pliki[0].stan, a.pliki[1].stan, a.pliki[1].kod, a.pliki[1].klucz], ["przyjety", "odrzucony", "tryb_mieszany", "tryb_mieszany"]);
  const b = await przygotujZestaw([dane, raport]);
  assert.equal(b.tryb, "ogolny");
  assert.deepEqual([b.pliki[1].stan, b.pliki[1].kod], ["odrzucony", "tryb_mieszany"]);
  const c = await przygotujZestaw([pge, nieznany]);
  assert.equal(c.uklad, "pge_ebok");
  assert.deepEqual([c.pliki[0].stan, c.pliki[1].stan, c.pliki[1].kod], ["przyjety", "odrzucony", "tryb_mieszany"]);
  const d = await przygotujZestaw([nieznany, pge]);
  assert.equal(d.uklad, "nieznany");
  assert.deepEqual([d.pliki[1].stan, d.pliki[1].kod], ["odrzucony", "tryb_mieszany"]);
  const e = await przygotujZestaw([pge, dane]);
  assert.deepEqual([e.pliki[1].stan, e.pliki[1].kod], ["odrzucony", "tryb_mieszany"], "inny układ rozpoznany");
  // Plik odrzucony z innego powodu nie ustala trybu zgłoszenia.
  const f = await przygotujZestaw([new Uint8Array(0), dane]);
  assert.deepEqual([f.pliki[0].stan, f.pliki[1].stan], ["odrzucony", "przyjety"]);
  assert.equal(f.tryb, "ogolny");
  // Raport z eLicznika bez wariantu z numerami, z innym nagłówkiem: dalej blad_naglowek.
  const inny = new TextEncoder().encode("Rodzaj energii;Data;Wartosc[kWh/kvar]\nx;y;z\n");
  const g = await przygotujZestaw([inny]);
  assert.deepEqual([g.pliki[0].kod, g.pliki[0].klucz], ["blad_naglowek", "blad_naglowek"]);
});

test("N47: plik Taurona z błędem nie ustala trybu, plik Taurona w zgłoszeniu ogólnym dostaje tryb_mieszany niezależnie od poprawności", async () => {
  const dane = generujElicznikDane({ od: "2026-10-01", do: "2026-10-31" }).bajty;
  const raport = generuj({ od: "2026-10-01", do: "2026-10-31", kodowanie: "utf-8" }).surowy;
  const popsuty = new TextEncoder().encode(dekoduj(raport).replace("2026-10-01 01:00", "2026-13-01 01:00"));
  const z = await przygotujZestaw([popsuty, dane]);
  assert.equal(z.pliki[0].stan, "odrzucony");
  assert.equal(z.pliki[0].kod, "blad_data");
  assert.equal(z.tryb, "ogolny");
});

test("N82: arkusz enea-portal w postaci próbki: układ, operator, wyjście 745 wierszy w 3 kolumnach, liczby z przecinkiem, bez numeru, zakres z godzin", async () => {
  const e = await generujEneaPortal({});
  const z = await przygotujZestaw([e.xlsx]);
  assert.equal(z.uklad, "enea_portal");
  assert.equal(z.operator, "enea_operator");
  const s = z.przyjete[0].stanPliku;
  const w = widok(s);
  assert.deepEqual([w.odrzuconePrzed, w.odrzuconePo, w.wierszeDanych], [2, 1, 745]);
  const linie = wyjscie(z).tekst.split("\n");
  assert.equal(linie.length, 1 + 745 + 1);
  assert.equal(linie[0], "Dzień;Energia czynna pobrana (1.8.0) po bilansowaniu;Energia czynna oddana (2.8.0) po bilansowaniu");
  assert.ok(linie.slice(1, -1).every((l) => l.split(";").length === 3 && /^\d{4}-\d{2}-\d{2} \d{2}:00:00(?: czasu zimowego)?;\d+(?:,\d{1,6})?;\d+(?:,\d{1,6})?$/.test(l)));
  assert.ok(!wyjscie(z).tekst.includes(PPE_FIKCYJNE[0]));
  assert.ok(!JSON.stringify(opisPliku(s)).includes(PPE_FIKCYJNE[0]));
  assert.deepEqual(z.analiza.zakres, { podstawa: "godziny", pelne_miesiace: 1, ciag_od: "2026-10", ciag_do: "2026-10", ciag_miesiace: 1, klasyfikacja: "za_krotki" });
  assert.equal(z.ppePorownane, true, "numer w wierszu opisu jest porównywany w pamięci");
  assert.ok(w.komunikaty.some((k) => k.klucz === "ogolny_uklad_enea"));
  // Zapis pliku z arkusza: klucz arkusz, bez kodowania i separatora.
  const opis = opisPliku(s);
  assert.deepEqual(opis.arkusz, { liczba: 1, numer: 1, daty_z_liczb: false, pominiete_komorki: 0 });
  assert.equal("kodowanie_wejscia" in opis, false);
  assert.equal("separator" in opis, false);
  assert.equal(opis.uklad, "enea_portal");
  assert.deepEqual([opis.odrzucone_wiersze_przed_naglowkiem, opis.odrzucone_wiersze_po_tabeli, opis.wiersze_danych], [2, 1, 745]);
});

test("N95: enea-portal z jedną kolumną; pobór i oddanie w osobnych plikach; dane co 15 minut; „przed bilansowaniem”; układ z N82 jako CSV", async () => {
  const sam = await przygotujZestaw([(await generujEneaPortal({ kolumny: ["pobor"] })).csv]);
  assert.equal(sam.uklad, "enea_portal");
  assert.equal(sam.analiza.zakres, null);
  assert.deepEqual(sam.uwagi.map((u) => [u.kod, u.gdzie]), [["ZAKRES_BRAK_KIERUNKU", "zakres"]]);
  assert.equal(sam.zakresKlucz, "ogolny_zakres_kierunek");

  const dwa = await przygotujZestaw([(await generujEneaPortal({ kolumny: ["pobor"] })).csv, (await generujEneaPortal({ kolumny: ["oddanie"] })).csv]);
  assert.equal(dwa.uklad, "enea_portal");
  assert.equal(dwa.analiza.zakres.pelne_miesiace, 1);
  assert.equal(dwa.zakresKlucz, "zakres_za_krotki", "jeden pełny miesiąc w pliku Enei: tekst zakresu jak w trybie Taurona");
  assert.deepEqual(dwa.uwagi, []);

  for (const opcje of [{ krokMinut: 15 }, { przedBilansowaniem: true }]) {
    const z = await przygotujZestaw([(await generujEneaPortal({ od: "2026-10-01", do: "2026-10-03", ...opcje })).xlsx]);
    assert.equal(z.uklad, "nieznany", JSON.stringify(opcje));
    const w = widok(z.przyjete[0].stanPliku);
    assert.deepEqual(w.kolumny.map((k) => k.rola), ["data_godzina", "pobor", "oddanie"], JSON.stringify(opcje));
  }
  const csv = await przygotujZestaw([(await generujEneaPortal({})).csv]);
  assert.equal(csv.uklad, "enea_portal");
  assert.equal(csv.analiza.zakres.pelne_miesiace, 1);
  assert.equal(opisPliku(csv.przyjete[0].stanPliku).separator, "srednik");
});

test("N96: enea-portal: dwanaście plików, sprzeczne wartości, różne numery, dwa numery w pliku, doba 23-godzinna", async () => {
  const miesiace = [["2025-12-01", "2025-12-31"], ["2026-01-01", "2026-01-31"], ["2026-02-01", "2026-02-28"], ["2026-03-01", "2026-03-31"], ["2026-04-01", "2026-04-30"], ["2026-05-01", "2026-05-31"],
    ["2026-06-01", "2026-06-30"], ["2026-07-01", "2026-07-31"], ["2026-08-01", "2026-08-31"], ["2026-09-01", "2026-09-30"], ["2026-10-01", "2026-10-31"], ["2026-11-01", "2026-11-30"]];
  const pliki = await Promise.all(miesiace.map(async ([od, doDnia]) => (await generujEneaPortal({ od, do: doDnia })).csv));
  const rok = await przygotujZestaw(pliki);
  assert.deepEqual(rok.analiza.zakres, { podstawa: "godziny", pelne_miesiace: 12, ciag_od: "2025-12", ciag_do: "2026-11", ciag_miesiace: 12, klasyfikacja: "raport" });
  assert.equal(rok.ppePorownane, true);

  const a = (await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31", ziarno: 1 })).csv;
  const b = (await generujEneaPortal({ od: "2026-10-31", do: "2026-11-30", ziarno: 2 })).csv;
  const sprzeczne = await przygotujZestaw([a, b]);
  assert.ok(sprzeczne.blokady.some((x) => x.kod === "blad_sprzeczne"));

  const inny = (await generujEneaPortal({ od: "2026-11-01", do: "2026-11-30", ppe: PPE_FIKCYJNE[1] })).csv;
  const rozne = await przygotujZestaw([a, inny]);
  assert.ok(rozne.blokady.some((x) => x.kod === "blad_rozne_ppe"));

  const dwaNumery = await przygotujZestaw([(await generujEneaPortal({ ppe2: PPE_FIKCYJNE[1] })).csv]);
  assert.deepEqual([dwaNumery.pliki[0].stan, dwaNumery.pliki[0].kod], ["blokada", "ogolny_wiele_punktow"]);

  const marzec = await przygotujZestaw([(await generujEneaPortal({ od: "2026-03-01", do: "2026-03-31" })).csv]);
  assert.equal(marzec.analiza.zakres.pelne_miesiace, 1, "miesiąc z dobą 23-godzinną bez 03:00:00 jest pełny");
});

test("N97: pge-ebok w postaci próbki: układ, zakres 1 miesiąc z dni, wyjście bez KodPP, numeru z nazwy pliku nie ma w ZIP-ie", async () => {
  const pge = BAJTY_PGE_MIESIAC();
  assert.ok(pge.tekst.includes("\r\n") && !pge.tekst.includes(";\r\n"));
  const z = await przygotujZestaw([pge.bajty]);
  assert.equal(z.uklad, "pge_ebok");
  assert.deepEqual(z.analiza.zakres, { podstawa: "dni", pelne_miesiace: 1, ciag_od: "2026-10", ciag_do: "2026-10", ciag_miesiace: 1, klasyfikacja: "za_krotki" });
  assert.equal(wyjscie(z).tekst, bezKodu(pge.tekst));
  // Doba zmiany czasu ma 24 kolumny i zostaje bez zmian.
  const doba = wyjscie(z).tekst.split("\n").filter((l) => l.startsWith(`${zwarta("2026-10-25")};`));
  assert.equal(doba.length, 3);
  assert.ok(doba.every((l) => l.split(";").length === 26));
  // ZIP z wyjściem i opisem pliku: ani numeru punktu poboru, ani nazwy pliku.
  const zip = await utworzZip(zawartoscZip({
    zgloszenie: { tryb: "ogolny", pliki: [{ nazwa: "pomiary_1.csv", ...opisPliku(z.przyjete[0].stanPliku) }] },
    pomiary: [{ bajty: wyjscie(z).bajty, crc: wyjscie(z).crc }],
  }));
  for (const p of czytajZip(zip)) {
    assert.ok(!dekoduj(p.bajty).includes(PPE_FIKCYJNE[0]), p.nazwa);
    assert.ok(!dekoduj(p.bajty).includes(nazwaPlikuPge()), p.nazwa);
  }
});

test("N98: pge-ebok: dzień bez wiersza oddana, plik z samą serią zbilansowaną, plik bez serii zbilansowanej", async () => {
  const bez = await przygotujZestaw([BAJTY_PGE_MIESIAC({ bezWierszy: [{ dzien: "2026-10-05", kierunek: "oddana" }] }).bajty]);
  assert.equal(bez.analiza.zakres.pelne_miesiace, 0, "miesiąc niepełny");
  assert.ok(bez.uwagi.some((u) => u.kod === "ZAKRES_NIEPELNY"));
  assert.ok(!bez.uwagi.some((u) => u.kod === "ZAKRES_BRAK_KIERUNKU"));

  const zbil = await przygotujZestaw([BAJTY_PGE_MIESIAC({ kierunki: ["zbilansowana"] }).bajty]);
  assert.equal(zbil.analiza.zakres, null);
  assert.deepEqual(zbil.uwagi.map((u) => [u.kod, u.gdzie]), [["ZAKRES_BRAK_KIERUNKU", "zakres"]]);
  assert.equal(zbil.zakresKlucz, "ogolny_zakres_kierunek");

  const bezZbil = await przygotujZestaw([BAJTY_PGE_MIESIAC({ kierunki: ["pobrana", "oddana"] }).bajty]);
  assert.deepEqual(bezZbil.analiza.zakres, { podstawa: "dni", pelne_miesiace: 1, ciag_od: "2026-10", ciag_do: "2026-10", ciag_miesiace: 1, klasyfikacja: "za_krotki" });
});

test("N98: ten sam dzień i kierunek powtórzony: zgodny po sprowadzeniu do liczby, inaczej blad_sprzeczne z datą", async () => {
  const baza = BAJTY_PGE_MIESIAC();
  const wiersz = baza.tekst.split("\r\n").find((l) => l.includes(`;${zwarta("2026-10-01")};En. czynna pobrana;`));
  const h5 = wiersz.split(";")[3 + 4];
  assert.match(h5, /^,\d{3}$/, "w nocy pobór jest poniżej 1 kWh, zapis bez zera wiodącego");
  const zgodny = await przygotujZestaw([BAJTY_PGE_MIESIAC({ powtorz: [{ dzien: "2026-10-01", kierunek: "pobrana", podmien: { H05: `0${h5}` } }] }).bajty]);
  assert.deepEqual(zgodny.blokady, []);
  assert.equal(zgodny.analiza.zakres.pelne_miesiace, 1);
  const sprzeczny = await przygotujZestaw([BAJTY_PGE_MIESIAC({ powtorz: [{ dzien: "2026-10-01", kierunek: "pobrana", podmien: { H05: "9,5" } }] }).bajty]);
  assert.deepEqual(sprzeczny.blokady, [{ kod: "blad_sprzeczne", znacznik: "2026-10-01" }]);
  // Dwa pliki z tym samym dniem (15.10) i różnymi wartościami; wspólny dzień z równymi wartościami jest zgodny.
  const a = generujPgeEbok({ od: "2026-10-01", do: "2026-10-15" });
  const zgodnyDzien = generujPgeEbok({ od: "2026-10-15", do: "2026-10-31" });
  const dwa = await przygotujZestaw([a.bajty, zgodnyDzien.bajty]);
  assert.deepEqual(dwa.blokady, []);
  assert.equal(dwa.analiza.zakres.pelne_miesiace, 1);
  const rozny = generujPgeEbok({ od: "2026-10-15", do: "2026-10-31", wartosci: "zera" });
  const trzy = await przygotujZestaw([a.bajty, rozny.bajty]);
  assert.deepEqual(trzy.blokady, [{ kod: "blad_sprzeczne", znacznik: "2026-10-15" }]);
});

test("N102: trzy układy rozpoznane mają role, postać i jednostkę stałe ze źródłem uklad, bez zmiany przez klienta", async () => {
  const sprawdz = async (bajty, role, postac) => {
    const z = await przygotujZestaw([bajty]);
    const s = z.przyjete[0].stanPliku;
    const w = widok(s);
    assert.deepEqual(w.kolumny.map((k) => k.rola), role);
    assert.ok(w.kolumny.filter((k) => k.rola).every((k) => k.rolaZrodlo === "uklad"));
    assert.equal(w.postac, postac);
    assert.deepEqual(w.jednostka, { wartosc: "kWh", zrodlo: "uklad" });
    assert.equal(w.listyWyboru, false, "strona nie pokazuje list wyboru roli i jednostki");
    const proba = widok(zmienRole(s, [1], "inna"));
    assert.deepEqual(proba.kolumny.map((k) => k.rola), role, "klient nie zmienia ról układu rozpoznanego");
  };
  await sprawdz(BAJTY_PGE_MIESIAC().bajty, [null, "data", "kierunek", ...Array(24).fill("godziny_doby")], "doba_w_wierszu");
  await sprawdz(generujElicznikDane({ od: "2026-10-01", do: "2026-10-02" }).bajty, ["data_godzina", "strefa", "wartosc", "kierunek", "inna"], "dlugi");
  await sprawdz((await generujEneaPortal({ od: "2026-10-01", do: "2026-10-02" })).csv, ["data_godzina", "pobor", "oddanie"], "kolumnowy");
});

test("N106: wiersz z sumą o pełnej szerokości pod tabelą w arkuszu jest odcięty", async () => {
  // Cały miesiąc: w krótkim arkuszu kolumna czasu nie ma jeszcze rodzaju wzorcowego i wiersz „Suma”
  // z liczbami zostaje wierszem danych.
  const u = ukladEneaPortal({});
  const wiersze = u.skoroszyt.arkusze[0].wiersze.map((r) => ({ ...r, komorki: r.komorki.map((k) => ({ ...k })) }));
  const suma = wiersze.at(-1);
  assert.equal(suma.komorki[0].tekst, "Suma");
  suma.komorki.push({ kolumna: 3, liczba: "12.5" });
  const z = await przygotujZestaw([await zapiszXlsx({ arkusze: [{ nazwa: "Dane", wiersze }] })]);
  const w = widok(z.przyjete[0].stanPliku);
  assert.deepEqual([w.odrzuconePo, w.wierszeDanych], [1, 745]);
});

test("N109 (a) i (b): arkusz z godzinami bez oddania to jedna tabela z pustymi komórkami w wyjściu; arkusz z 10 wierszami i dziwnym numerem w opisie", async () => {
  const a = await generujEneaPortal({ bezOddania: (i) => i % 3 === 0 });
  const za = await przygotujZestaw([a.xlsx]);
  assert.equal(za.uklad, "enea_portal");
  const linie = wyjscie(za).tekst.split("\n").slice(1, -1);
  assert.equal(linie.length, 745);
  assert.ok(linie[0].endsWith(";"), "pusta wartość oddania");
  assert.equal(za.przyjete[0].stanPliku.tabela.dane.length, 745);
  assert.deepEqual(za.przyjete[0].stanPliku.tabela.dane[0].slice(2), [""]);

  const dziwny = ["AB", "123", "456", "789"].join("");
  // Bez wiersza „Suma”: w tak krótkim arkuszu wiersz z jedną liczbą zostałby wierszem danych.
  const b = await generujEneaPortal({ od: "2026-10-01", do: "2026-10-01", godzin: 10, ppe: dziwny, suma: false });
  const zb = await przygotujZestaw([b.xlsx]);
  const wb = widok(zb.przyjete[0].stanPliku);
  assert.equal(wb.kolumny.length, 3);
  assert.equal(wb.wierszeDanych, 10);
  assert.equal(zb.uklad, "enea_portal");
  assert.ok(!wyjscie(zb).tekst.includes(dziwny));
  assert.ok(!JSON.stringify(opisPliku(zb.przyjete[0].stanPliku)).includes(dziwny));
});

test("N57: plik wyjściowy 4 194 304 bajty jest przyjęty, o bajt większy to plik_za_duzy (tryb ogólny)", async () => {
  const CEL = 4 * 1024 * 1024;
  const wiersze = (n, doklej = "") => {
    const w = Array.from({ length: n }, (_, i) => [String(100_000_000 + (i % 997)), String(200_000_000 + (i % 991)), String(300_000_000 + (i % 983))]);
    w[0][2] += doklej;
    return w;
  };
  const bajty = (n, doklej = "") => generujTabele({ naglowki: ["A", "B", "C"], wiersze: wiersze(n, doklej) });
  const n = 139_000;
  const probny = await przygotujZestaw([bajty(n)], { operator: "inny" });
  const rozmiar = probny.przyjete[0].wyjscie.bajty.length;
  assert.ok(rozmiar < CEL, `rozmiar próbny ${rozmiar}`);
  const dokladnie = await przygotujZestaw([bajty(n, " ".repeat(CEL - rozmiar))], { operator: "inny" });
  assert.ok(["przyjety", "uwaga"].includes(dokladnie.pliki[0].stan), dokladnie.pliki[0].stan);
  assert.equal(dokladnie.przyjete[0].wyjscie.bajty.length, CEL);
  const za = await przygotujZestaw([bajty(n, " ".repeat(CEL - rozmiar + 1))], { operator: "inny" });
  assert.deepEqual([za.pliki[0].stan, za.pliki[0].kod, za.pliki[0].klucz], ["odrzucony", "plik_za_duzy", "plik_za_duzy"]);
  assert.equal(za.przyjete.length, 0);
});

test("N57: plik wyjściowy trybu Taurona 4 194 304 bajty jest przyjęty, o bajt większy to plik_za_duzy", async () => {
  const CEL = 4 * 1024 * 1024;
  const dlugaEtykieta = (e) => e.padEnd(40, "x");
  // Plik z dwiema seriami „netto” (serie dodatkowe narzędzie usuwa, więc nie zwiększają pliku
  // wyjściowego) i najdłuższymi etykietami stref; liczba godzin dobrana tak, żeby plik wyjściowy
  // był nie mniejszy niż cel, a potem skracany o pojedyncze bajty.
  const zbuduj = (godzin) => {
    const dni = Math.ceil(godzin / 24);
    const f = generuj({ od: "2025-01-01", do: new Date(Date.UTC(2025, 0, dni)).toISOString().slice(0, 10), kodowanie: "utf-8", koniecLinii: "\n" });
    const linie = dekoduj(f.bezNumerow).split("\n").slice(0, -1);
    return linie.map((l, i) => (i === 0 ? l : l.split(";").map((p, j) => (j === 2 ? dlugaEtykieta(p) : p)).join(";")));
  };
  let linie = zbuduj(10_000);
  const bajtow = (l) => new TextEncoder().encode(l.map((x) => `${x}\n`).join("")).length;
  while (bajtow(linie) < CEL) linie = zbuduj((linie.length / 2) * 1.02);
  assert.ok(linie.length - 1 <= LIMIT_WIERSZY, "limit wierszy pliku Taurona");
  const skroc = (l, ile) => {
    let zostalo = ile;
    return l.map((x, i) => {
      if (i === 0 || zostalo <= 0) return x;
      const p = x.split(";");
      if (zostalo >= 3) {
        p[4] = "100";
        zostalo -= 3;
      } else {
        p[4] = "100,0";
        zostalo -= 1;
      }
      return p.join(";");
    });
  };
  const doCelu = (dodatkowe) => new TextEncoder().encode(skroc(linie, bajtow(linie) - CEL - dodatkowe).map((x) => `${x}\n`).join(""));
  const ok = await przygotujPliki([doCelu(0)]);
  assert.equal(ok.pliki[0].stan === "przyjety" || ok.pliki[0].stan === "uwaga", true, `${ok.pliki[0].stan} ${ok.pliki[0].kod}`);
  assert.equal(ok.pliki[0].csv.bajty.length, CEL);
  const za = await przygotujPliki([doCelu(1)]);
  assert.deepEqual([za.pliki[0].stan, za.pliki[0].kod], ["odrzucony", "plik_za_duzy"]);
});

test("N58: pge-ebok z samymi zerami za 12 miesięcy: ZIP ma stosunek najwyżej 40 albo metodę 0, spełnia stosunek 50 ze skryptu", async () => {
  const pge = generujPgeEbok({ ...ROK, wartosci: "zera" });
  const z = await przygotujZestaw([pge.bajty]);
  const w = wyjscie(z);
  const zip = await utworzZip(zawartoscZip({
    zgloszenie: { tryb: "ogolny", pliki: [{ nazwa: "pomiary_1.csv", ...opisPliku(z.przyjete[0].stanPliku) }] },
    pomiary: [{ bajty: w.bajty, crc: w.crc }],
  }));
  const wpisy = czytajZip(zip);
  const razem = wpisy.reduce((s, p) => s + p.bajty.length, 0);
  const spakowane = wpisy.reduce((s, p) => s + p.spakowane.length, 0);
  const stosunek = razem / spakowane;
  assert.ok(stosunek <= 40 || wpisy.every((p) => p.metoda === 0), `stosunek ${stosunek}`);
  assert.ok(stosunek <= 50, "stosunek ze skryptu przyjmującego");
  assert.equal(wpisy.find((p) => p.nazwa === "pomiary_1.csv").bajty.length, w.bajty.length);
});

test("zestaw: plik odrzucony przy odczycie nie zatrzymuje pozostałych i nie ma stanu pliku", async () => {
  const z = await przygotujZestaw([new Uint8Array([0, 1, 2]), BAJTY_PGE_MIESIAC().bajty]);
  assert.equal(z.pliki[0].stan, "odrzucony");
  assert.equal(z.pliki[0].klucz, "ogolny_nie_odczytano");
  assert.equal(z.pliki[1].stan, "przyjety");
  const odczyt = await odczytajPlik(BAJTY_PGE_MIESIAC().bajty);
  assert.equal(odczyt.ok, true);
  assert.equal(widok(zmienKolumny(odczyt.stan, [1], { zostaje: false })).kolumny[1].zostaje, true, "kolumny układu rozpoznanego są stałe");
  assert.equal(plikWyjsciowy(odczyt.stan).ok, true);
});

test("zestaw: pliki w kolejności po pierwszej godzinie, identyczny plik to blad_duplikat, plik nieznany bez zakresu zostaje w kolejności wyboru", async () => {
  const plik = (od, doDnia) => generujPgeEbok({ od, do: doDnia }).bajty;
  const z = await przygotujZestaw([plik("2026-11-01", "2026-11-30"), plik("2026-10-01", "2026-10-31")]);
  assert.deepEqual(z.przyjete.map((p) => [p.indeks, p.nazwa]), [[1, "pomiary_1.csv"], [0, "pomiary_2.csv"]]);
  assert.equal(z.analiza.zakres.pelne_miesiace, 2);

  const dubel = await przygotujZestaw([plik("2026-10-01", "2026-10-31"), plik("2026-10-01", "2026-10-31")]);
  assert.deepEqual([dubel.pliki[1].stan, dubel.pliki[1].kod], ["odrzucony", "blad_duplikat"]);
  assert.equal(dubel.przyjete.length, 1);

  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  const a = generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze });
  const b = generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze.slice(0, 30) });
  const nieznane = await przygotujZestaw([a, b], { operator: "enea_operator" });
  assert.deepEqual(nieznane.przyjete.map((p) => p.indeks), [0, 1]);
  assert.equal(nieznane.operator, "enea_operator");
  assert.deepEqual(nieznane.zatrzymania, []);
  assert.equal(nieznane.ppePorownane, false, "plik bez kolumny punktu poboru nie bierze udziału w porównaniu");
  const zlyOperator = await przygotujZestaw([a], { operator: "nieznany_operator" });
  assert.equal(zlyOperator.operator, null);
  assert.deepEqual(zlyOperator.zatrzymania, ["ogolny_operator_brak"]);
});

test("zestaw: plik nieznany z kolumną punktu poboru bierze udział w porównaniu punktów; różne wartości to blad_rozne_ppe", async () => {
  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  const zPunktem = (kod) => generujTabele({ naglowki: [...k.naglowki, "Kod"], wiersze: k.wiersze.map((w) => [...w, kod]) });
  const te_same = await przygotujZestaw([zPunktem(PPE_FIKCYJNE[0]), zPunktem(PPE_FIKCYJNE[0])], { operator: "inny" });
  assert.equal(te_same.ppePorownane, true);
  assert.equal(te_same.pliki[1].kod, "blad_duplikat", "ten sam plik z tym samym numerem to duplikat");
  const rozne = await przygotujZestaw([zPunktem(PPE_FIKCYJNE[0]), zPunktem(PPE_FIKCYJNE[1])], { operator: "inny" });
  assert.ok(rozne.blokady.some((b) => b.kod === "blad_rozne_ppe"));
});

test("zakres bez żadnego pełnego miesiąca: układy z importem w silniku (PGE, Enea, „Pobierz dane”) mają zakres_brak jak tryb Taurona, plik o nieznanym układzie ogolny_zakres_brak", async () => {
  for (const [nazwa, bajty, klucz] of [
    ["pge_ebok", generujPgeEbok({ od: "2026-10-01", do: "2026-10-10" }).bajty, "zakres_brak"],
    ["enea_portal", (await generujEneaPortal({ od: "2026-10-01", do: "2026-10-10" })).xlsx, "zakres_brak"],
    ["elicznik_dane", generujElicznikDane({ od: "2026-10-01", do: "2026-10-03" }).bajty, "zakres_brak"],
  ]) {
    const z = await przygotujZestaw([bajty]);
    assert.equal(z.uklad, nazwa);
    assert.equal(z.zakres.pelne_miesiace, 0, nazwa);
    assert.equal(z.zakresKlucz, klucz, nazwa);
  }
  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-03" });
  const nieznany = await przygotujZestaw([generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze })], { operator: "inny" });
  assert.equal(nieznany.uklad, "nieznany");
  assert.equal(nieznany.zakres.pelne_miesiace, 0);
  assert.equal(nieznany.zakresKlucz, "ogolny_zakres_brak");
  assert.ok("ogolny_zakres_brak" in TEKSTY);
});

test("odczyt osobno od składania: zlozZestawPlikow z odczytanych plików daje to samo co przygotujZestaw, także po zmianie decyzji klienta w odczytanym pliku", async () => {
  const bajty = [generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" }).bajty, generuj({ od: "2026-10-01", do: "2026-10-03" }).surowy];
  const razem = await przygotujZestaw(bajty);
  const odczytane = await odczytajPliki(bajty);
  const osobno = zlozZestawPlikow(odczytane, bajty);
  assert.deepEqual(osobno.pliki, razem.pliki);
  assert.deepEqual(osobno.pliki.map((p) => p.kod), [undefined, "tryb_mieszany"]);
  assert.equal(osobno.analiza.zakres.pelne_miesiace, razem.analiza.zakres.pelne_miesiace);
  // Kolumny układu rozpoznanego są stałe: decyzja klienta w odczytanym pliku nie zmienia pliku wyjściowego.
  const k = widok(odczytane[0].stan).kolumny.find((c) => c.nazwa === "H01");
  const zmienione = [{ ...odczytane[0], stan: zmienKolumny(odczytane[0].stan, [k.indeks], { zostaje: false }) }, odczytane[1]];
  const po = zlozZestawPlikow(zmienione, bajty);
  assert.equal(po.przyjete[0].wyjscie.tekst, razem.przyjete[0].wyjscie.tekst);
  assert.equal(po.przyjete[0].wyjscie.tekst.split("\n")[0].includes("H01"), true);
  // W pliku nieznanym ta sama decyzja zmienia plik wyjściowy bez ponownego czytania.
  const nieznany = (() => { const u = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" }); return generujTabele({ naglowki: u.naglowki, wiersze: u.wiersze }); })();
  const odczytanyNieznany = await odczytajPliki([nieznany]);
  const przed = zlozZestawPlikow(odczytanyNieznany, [nieznany], { operator: "inny" });
  const bezOddania = [{ ...odczytanyNieznany[0], stan: zmienKolumny(odczytanyNieznany[0].stan, [2], { zostaje: false }) }];
  const poNieznanym = zlozZestawPlikow(bezOddania, [nieznany], { operator: "inny" });
  assert.equal(poNieznanym.przyjete[0].wyjscie.tekst.split("\n")[0].includes("Oddanie"), false);
  assert.equal(przed.przyjete[0].wyjscie.tekst.split("\n")[0].includes("Oddanie"), true);
  // Tryb Taurona: wynik przygotujPliki dla przyjętych plików.
  const tauron = zlozZestawPlikow(await odczytajPliki([bajty[1]]), [bajty[1]]);
  assert.equal(tauron.tryb, "tauron");
  assert.equal(tauron.tauron.wynik.przyjete.length, 1);
});

test("tryb Taurona: raport odczytany raz (odczytajPliki) nie jest czytany ponownie przy składaniu zestawu, a wynik jest ten sam", async () => {
  const a = generuj({ od: "2026-01-01", do: "2026-01-31", ziarno: 5 }).surowy;
  const b = generuj({ od: "2026-02-01", do: "2026-02-28", ziarno: 5 }).surowy;
  const kopia = generuj({ od: "2026-01-01", do: "2026-01-31", ziarno: 5 }).surowy;
  const bajty = [a, b, kopia];
  const odczytane = await odczytajPliki(bajty);
  const zOdczytem = przygotujPliki(bajty, odczytane);
  const bez = przygotujPliki(bajty);
  assert.deepEqual(zOdczytem.pliki.map(({ odczyt, csv, ...p }) => p), bez.pliki.map(({ odczyt, csv, ...p }) => p));
  assert.deepEqual(zOdczytem.pliki.map((p) => p.stan), ["przyjety", "przyjety", "odrzucony"], "duplikat nadal wykrywany");
  assert.deepEqual(zOdczytem.pliki[0].csv, bez.pliki[0].csv);
  assert.deepEqual(zOdczytem.analiza.zakres, bez.analiza.zakres);
  // Odczyt z listy jest użyty (ten sam obiekt), a nie czytany od nowa.
  assert.equal(zOdczytem.pliki[0].odczyt, odczytane[0].odczyt);
  assert.notEqual(bez.pliki[0].odczyt, odczytane[0].odczyt);
  // Zestaw Taurona składa się z tego samego odczytu.
  const zestaw = zlozZestawPlikow(odczytane, bajty);
  assert.equal(zestaw.tauron.wynik.pliki[0].odczyt, odczytane[0].odczyt);
});

test("wstawki tekstu zakresu: bez pełnego miesiąca (zakres za_krotki bez ciag_od i ciag_do) tekst zakresu składa się bez wyjątku", async () => {
  const zbior = [
    ["pge_ebok", generujPgeEbok({ od: "2026-10-01", do: "2026-10-10" }).bajty, "zakres_brak", {}],
    ["elicznik_dane", generujElicznikDane({ od: "2026-10-01", do: "2026-10-03" }).bajty, "zakres_brak", {}],
    ["pge_ebok", generujPgeEbok({ od: "2025-12-01", do: "2026-11-30" }).bajty, "zakres_raport", { n: 12, od: "grudnia 2025 r.", do: "listopada 2026 r." }],
    ["elicznik_dane", generujElicznikDane({ od: "2026-10-01", do: "2026-10-31" }).bajty, "zakres_za_krotki", { n: 1, od: "października 2026 r.", do: "października 2026 r." }],
  ];
  for (const [uklad, bajty, klucz, wstawki] of zbior) {
    const z = await przygotujZestaw([bajty]);
    assert.equal(z.uklad, uklad);
    assert.equal(z.zakresKlucz, klucz, uklad);
    const dane = wstawkiZakresu(z.zakres, TEKSTY.miesiace_dopelniacz);
    assert.deepEqual(dane, wstawki, uklad);
    assert.doesNotThrow(() => tekst(TEKSTY, z.zakresKlucz, dane), uklad);
  }
  // Zakres, którego narzędzie nie liczy (plik nieznany, jeden kierunek): bez wstawek.
  assert.deepEqual(wstawkiZakresu(null, TEKSTY.miesiace_dopelniacz), {});
});
