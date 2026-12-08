// Zgłoszenie w trybie ogólnym (app/lib/zgloszenie-ogolny.js, ogolny-opis.js, ogolny-zestaw.js):
// zgloszenie.json (tryb, operator, opis plików z kolumnami, rolami i źródłem, zakres, uwagi),
// ZIP z komentarzem, potwierdzenie klienta i limity. Dane tylko z generatora; ciągi 8 i więcej
// cyfr budujemy w kodzie z krótszych części albo bierzemy z generatora (fikcyjne numery PPE).
//
// Testy: N28–N31 i N35 (kreator w zakresie logiki), N45, N59–N60 (komentarz w ZIP-ie), N77 (kolumny_jak
// i limit rozmiaru), N97 (nazwa pliku z numerem), N101 (zapis zmian klienta), N103 (nazwa arkusza i
// kolumny_jak), kształt zgloszenie.json trybu ogólnego (układ rozpoznany i nieznany).

import { test } from "node:test";
import assert from "node:assert/strict";

import { odczytajPlik, widok, zmienKolumny, zmienRole } from "../app/lib/ogolny.js";
import { przygotujZestaw, zestawZImportemWSilniku, zlozZestaw } from "../app/lib/ogolny-zestaw.js";
import { doJson } from "../app/lib/json.js";
import { utworzZipZgloszenia, WERSJA } from "../app/lib/zgloszenie.js";
import { przygotujZgloszenieZestawu, zlozZgloszenieKomentarz, zlozZgloszenieOgolne, zlozZgloszenieZestawu } from "../app/lib/zgloszenie-ogolny.js";
import {
  generuj, generujElicznikDane, generujEneaPortal, generujPgeEbok, generujTabele, nazwaPlikuPge, PPE_FIKCYJNE, PRZYKLADY_CZASU, ukladNieznany, zapiszXlsx,
} from "../narzedzia/generator.mjs";
import { bezKompresji } from "./pomoc/bez-kompresji.mjs";
import { czytajZip } from "./pomoc/czytnik-zip.mjs";

const NUMER = "K7M3-Q9TX";
const DATA = "2026-12-01";
const utf8 = (t) => new TextEncoder().encode(t);
const tekstPliku = (bajty) => new TextDecoder("utf-8", { fatal: true }).decode(bajty);
const jsonPliku = (w, nazwa) => JSON.parse(tekstPliku(w.zawartosc.find((p) => p.nazwa === nazwa).bajty));
const nazwy = (w) => w.zawartosc.map((p) => p.nazwa);
const ZESTAW_OPCJE = { numer: NUMER, utworzono: DATA, potwierdzenie: true };
const skladaj = async (pliki, opcje = {}) => {
  const { operator, ...reszta } = opcje;
  const zestaw = await przygotujZestaw(pliki, { operator });
  return { zestaw, w: zlozZgloszenieZestawu({ zestaw, formularz: {}, ...ZESTAW_OPCJE, ...reszta }) };
};

// Skoroszyt z jednym arkuszem z tabeli tekstów: komórki wyglądające na liczbę z przecinkiem są
// zapisane jako liczby.
const skoroszyt = (nazwa, naglowki, wiersze) => ({
  arkusze: [{
    nazwa,
    wiersze: [naglowki, ...wiersze].map((w, i) => ({
      numer: i + 1,
      komorki: w.map((tekst, j) => (/^-?\d+,\d+$/.test(tekst) ? { kolumna: j + 1, liczba: tekst.replace(",", ".") } : { kolumna: j + 1, tekst })),
    })),
  }],
});

// --- Kształt zgloszenie.json trybu ogólnego --------------------------------------------------------------

test("zgloszenie.json trybu ogólnego dla arkusza enea_portal: klucze w kolejności, operator, arkusz bez nazwy, opis układu, role ze źródłem", async () => {
  const e = await generujEneaPortal({ nazwaArkusza: "Dane", od: "2026-10-01", do: "2026-10-31" });
  const { w } = await skladaj([e.xlsx]);
  assert.equal(w.moznaZapisac, true, w.powod);
  assert.deepEqual(nazwy(w), ["zgloszenie.json", "pomiary_1.csv"]);
  const z = jsonPliku(w, "zgloszenie.json");
  // Układ rozpoznany: bez potwierdzenia klienta, więc bez klucza sprawdzone_przez_uzytkownika.
  assert.deepEqual(Object.keys(z), [
    "format", "wersja_formatu", "narzedzie", "numer", "utworzono", "zgoda_przypadek_testowy", "tryb", "operator", "ppe_porownane",
    "pliki", "zakres", "uwagi",
  ]);
  assert.deepEqual([z.format, z.wersja_formatu, z.narzedzie, z.numer, z.utworzono, z.zgoda_przypadek_testowy, z.tryb, z.operator, z.ppe_porownane],
    ["prosumentlab/zgloszenie", 1, WERSJA, NUMER, DATA, false, "ogolny", "enea_operator", true]);
  assert.deepEqual(z.pliki, [{
    nazwa: "pomiary_1.csv",
    wariant_wejscia: "ogolny",
    uklad: "enea_portal",
    arkusz: { liczba: 1, numer: 1, daty_z_liczb: false, pominiete_komorki: 0 },
    odrzucone_wiersze_przed_naglowkiem: 2,
    odrzucone_wiersze_po_tabeli: 1,
    wiersze_danych: 745,
    opis_ukladu: { postac: "kolumnowy", jednostka: "kWh", jednostka_zrodlo: "uklad" },
    kolumny: [
      { nazwa: "Dzień", rodzaj: "czas", zostaje: true, rola: "data_godzina", rola_zrodlo: "uklad" },
      { nazwa: "Energia czynna pobrana (1.8.0) po bilansowaniu", rodzaj: "liczba", zostaje: true, rola: "pobor", rola_zrodlo: "uklad" },
      { nazwa: "Energia czynna oddana (2.8.0) po bilansowaniu", rodzaj: "liczba", zostaje: true, rola: "oddanie", rola_zrodlo: "uklad" },
    ],
  }]);
  assert.deepEqual(Object.keys(z.pliki[0]), ["nazwa", "wariant_wejscia", "uklad", "arkusz", "odrzucone_wiersze_przed_naglowkiem", "odrzucone_wiersze_po_tabeli", "wiersze_danych", "opis_ukladu", "kolumny"]);
  assert.deepEqual(z.zakres, { podstawa: "godziny", pelne_miesiace: 1, ciag_od: "2026-10", ciag_do: "2026-10", ciag_miesiace: 1, klasyfikacja: "za_krotki" });
  // Pusty formularz: jedyna uwaga to brak pól obowiązkowych z faktury. Lista uwag jest w zapisie zawsze.
  assert.deepEqual(z.uwagi, [{ kod: "FAKTURA_BRAK_OBOWIAZKOWYCH", gdzie: "raport" }]);
  // Plik wyjściowy: nagłówek i 745 wierszy, tak jak w zestawie.
  assert.equal(tekstPliku(w.zawartosc[1].bajty).split("\n").length, 745 + 2);
});

test("zgloszenie.json trybu ogólnego dla pliku PGE: kolumna kodu usunięta z powodem punkt_poboru, zakres z dni, układ pge_ebok", async () => {
  const pge = generujPgeEbok({ od: "2025-12-01", do: "2026-11-30", srednikNaKoncu: true });
  const { w } = await skladaj([pge.bajty]);
  assert.equal(w.moznaZapisac, true, w.powod);
  const z = jsonPliku(w, "zgloszenie.json");
  assert.equal(z.operator, "pge_dystrybucja");
  assert.equal(z.pliki[0].uklad, "pge_ebok");
  assert.deepEqual([z.pliki[0].kodowanie_wejscia, z.pliki[0].separator], ["utf-8", "srednik"]);
  assert.deepEqual(z.pliki[0].kolumny[0], { nazwa: "KodPP", rodzaj: "stala", zostaje: false, powod: "punkt_poboru" });
  assert.equal(z.pliki[0].kolumny.length, 27);
  assert.deepEqual(z.pliki[0].opis_ukladu, { postac: "doba_w_wierszu", jednostka: "kWh", jednostka_zrodlo: "uklad" });
  assert.deepEqual(z.zakres, { podstawa: "dni", pelne_miesiace: 12, ciag_od: "2025-12", ciag_do: "2026-11", ciag_miesiace: 12, klasyfikacja: "raport" });
  // W ZIP-ie nie ma kodu punktu poboru ani nazwy pliku z jego numerem.
  const cale = [w.zawartosc.map((p) => tekstPliku(p.bajty)).join("\n"), nazwaPlikuPge(PPE_FIKCYJNE[0]).toString()];
  assert.equal(cale[0].includes(PPE_FIKCYJNE[0]), false);
});

test("zgloszenie.json trybu ogólnego dla pliku nieznanego: zakres z dni, operator wybrany przez klienta, uwaga o braku roli nie istnieje", async () => {
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-03" });
  const bajty = generujTabele({ naglowki: mala.naglowki, wiersze: mala.wiersze });
  const bez_operatora = await skladaj([bajty]);
  assert.equal(bez_operatora.w.moznaZapisac, false);
  assert.equal(bez_operatora.w.powod, "zatrzymanie");
  assert.deepEqual(bez_operatora.w.zatrzymania, ["ogolny_operator_brak"]);
  assert.equal(jsonPliku(bez_operatora.w, "zgloszenie.json").operator, undefined, "bez wybranego operatora nie ma klucza (zapis zablokowany)");
  const { w, zestaw } = await skladaj([bajty], { operator: "energa_operator" });
  assert.equal(w.moznaZapisac, true, w.powod);
  const z = jsonPliku(w, "zgloszenie.json");
  assert.equal(z.operator, "energa_operator");
  assert.equal(z.uklad, undefined);
  assert.equal(z.pliki[0].uklad, "nieznany");
  // Plik z datą i energią ma zakres z dni (trzy doby: żaden pełny miesiąc); klucz jest tylko przy policzonym zakresie.
  assert.deepEqual(z.zakres, { podstawa: "dni", pelne_miesiace: 0, ciag_miesiace: 0, klasyfikacja: "za_krotki" });
  assert.equal(z.ppe_porownane, false);
  assert.equal(zestaw.tryb, "ogolny");
});

// --- N28–N31, N35: logika kreatora trybu ogólnego -------------------------------------------------------

const cztery = (...czesci) => czesci.join("");
// Tabela z kolumnami dodatkowymi obok czasu i energii.
function tabelaZDodatkami(dodatkowe, opcje = {}) {
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  return generujTabele({
    naglowki: [...mala.naglowki, ...dodatkowe.map((d) => d.naglowek)],
    wiersze: mala.wiersze.map((w, i) => [...w, ...dodatkowe.map((d) => d.wartosc(i))]),
    ...opcje,
  });
}

test("N28: sześć wierszy metadanych z adresem przed tabelą, kolumna stała z numerem, separator przecinek, pola w cudzysłowach", async () => {
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  const opis = [
    ["Raport", "Zestawienie godzinowe"], ["Odbiorca", "Anna Wiśniewska"], ["Adres", "ul. Przykładowa 7, 00-001 Miasto"],
    ["Okres", "październik 2026"], ["Operator", "Przykładowy Operator"], ["Wygenerowano", "2026-11-01"],
  ];
  const bajty = generujTabele({
    opis, separator: ",", cudzyslow: "zawsze",
    naglowki: [...mala.naglowki, "Odbiorca energii"], wiersze: mala.wiersze.map((w) => [...w, "10000001"]),
  });
  const { w } = await skladaj([bajty], { operator: "inny" });
  assert.equal(w.moznaZapisac, true, w.powod);
  const z = jsonPliku(w, "zgloszenie.json");
  assert.equal(z.pliki[0].odrzucone_wiersze_przed_naglowkiem, 6);
  assert.equal(z.pliki[0].separator, "przecinek");
  const stala = z.pliki[0].kolumny.find((k) => k.nazwa === "Odbiorca energii");
  assert.deepEqual(stala, { nazwa: "Odbiorca energii", rodzaj: "stala", zostaje: false, powod: "stala" }, "nazwa nagłówka zapisana, kolumna usunięta");
  // Treści metadanych i wartości kolumny stałej w ZIP-ie nie ma.
  const cale = w.zawartosc.map((p) => tekstPliku(p.bajty)).join("\n");
  for (const slowo of ["Wiśniewska", "Przykładowa", "Przykładowy Operator", "Zestawienie", "10000001"]) assert.equal(cale.includes(slowo), false, slowo);
});

test("N29: kolumna z NIP-em i kolumna z kodem PL… są usunięte bez możliwości przywrócenia, „Dalej” dostępne, ZIP bez nich", async () => {
  const bajty = tabelaZDodatkami([
    { naglowek: "Kod punktu", wartosc: () => cztery("PL", "ZEW", "000", "10", "ABC") },
    { naglowek: "Identyfikator podatkowy", wartosc: (i) => String(10 ** 9 + 7 * i) },
  ]);
  const { zestaw, w } = await skladaj([bajty], { operator: "inny" });
  const kolumny = widok(zestaw.przyjete[0].stanPliku).kolumny;
  for (const [nazwa, powod] of [["Kod punktu", "punkt_poboru"], ["Identyfikator podatkowy", "wzorzec"]]) {
    const k = kolumny.find((x) => x.nazwa === nazwa);
    assert.deepEqual([k.zostaje, k.mozeWrocic, k.powod], [false, false, powod], nazwa);
  }
  assert.deepEqual(zestaw.zatrzymania, [], "Dalej dostępne");
  assert.equal(w.moznaZapisac, true, w.powod);
  const cale = w.zawartosc.map((p) => tekstPliku(p.bajty)).join("\n");
  assert.equal(/PLZEW/.test(cale), false);
  assert.equal(new RegExp(`\\b1${"0".repeat(8)}\\d\\b`).test(cale), false, "w ZIP-ie nie ma żadnego NIP-u");
  // Klient nie może ich przywrócić.
  const stan = zmienKolumny(zestaw.przyjete[0].stanPliku, [3, 4], { zostaje: true });
  assert.deepEqual(widok(stan).kolumny.slice(3).map((k) => k.zostaje), [false, false]);
});

test("N29 (kod PL… zmienny w kolumnie): to kilka punktów poboru, plik odrzucony z ogolny_wiele_punktow, zapis zablokowany", async () => {
  // Kolumna ze zmiennym kodem punktu poboru (także w starej postaci PL…) nie jest kolumną do usunięcia, tylko
  // dowodem, że plik zawiera dane więcej niż jednego punktu.
  const bajty = tabelaZDodatkami([{ naglowek: "Kod punktu", wartosc: (i) => cztery("PL", "ZEW", "000", String(10 + i), "ABC") }]);
  const { zestaw, w } = await skladaj([bajty], { operator: "inny" });
  assert.deepEqual([zestaw.pliki[0].stan, zestaw.pliki[0].kod, zestaw.pliki[0].klucz], ["blokada", "ogolny_wiele_punktow", "ogolny_wiele_punktow"]);
  assert.equal(w.moznaZapisac, false);
});

test("N30: kolumna zwartych znaczników czasu GGGGMMDDGGMM nie ma trafienia wzorca: bez powodu wzorzec, po przywróceniu zostaje w pliku i ZIP powstaje", async () => {
  const znaczniki = (i) => cztery("2026", "10", "01", String(1 + i).padStart(2, "0"), "00");
  assert.equal(znaczniki(0).length, 12);
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-01" });
  const bajty = generujTabele({ naglowki: ["Data i godzina", "Znacznik", "Pobór [kWh]"], wiersze: mala.wiersze.map((w, i) => [w[0], znaczniki(i % 20), w[1]]) });
  const { zestaw, w } = await skladaj([bajty], { operator: "inny" });
  const stan = zestaw.przyjete[0].stanPliku;
  const k = widok(stan).kolumny[1];
  assert.notEqual(k.powod, "wzorzec", "wyjątek daty: zwarty znacznik nie jest długim numerem");
  assert.equal(k.mozeWrocic, true, "kolumnę można zostawić");
  assert.equal(w.moznaZapisac, true, w.powod);
  const z_kolumna = zlozZestaw([{ ok: true, tryb: "ogolny", stan: zmienKolumny(stan, [1], { zostaje: true }) }], { operator: "inny" });
  assert.deepEqual(z_kolumna.blokady, [], "bezpiecznik nie widzi w znaczniku długiego numeru");
  const wyjscie = zlozZgloszenieZestawu({ zestaw: z_kolumna, formularz: {}, ...ZESTAW_OPCJE });
  assert.equal(wyjscie.moznaZapisac, true, wyjscie.powod);
  assert.ok(tekstPliku(wyjscie.zawartosc[1].bajty).includes(znaczniki(0)), "znacznik jest w pliku wyjściowym bez zmian");
  assert.equal(PRZYKLADY_CZASU.data_zwarta.length, 2);
});

test("N31: tryb ogólny bez zaznaczenia potwierdzenia: zapis niemożliwy, tekst ogolny_potwierdzenie_brak", async () => {
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  const bajty = generujTabele({ naglowki: mala.naglowki, wiersze: mala.wiersze });
  for (const potwierdzenie of [undefined, false, "tak"]) {
    const { w } = await skladaj([bajty], { operator: "inny", potwierdzenie });
    assert.equal(w.moznaZapisac, false, String(potwierdzenie));
    assert.equal(w.powod, "brak_potwierdzenia");
    assert.deepEqual(w.zatrzymania, ["ogolny_potwierdzenie_brak"]);
    await assert.rejects(utworzZipZgloszenia(w));
  }
  const ok = await przygotujZgloszenieZestawu([bajty], { operator: "inny", formularz: {}, numer: NUMER, utworzono: DATA, potwierdzenie: true });
  assert.equal(ok.moznaZapisac, true);
  assert.ok(ok.zip instanceof Uint8Array);
  assert.equal(jsonPliku(ok, "zgloszenie.json").sprawdzone_przez_uzytkownika, true);
});

test("N35: kolumna z kodem pocztowym w części wierszy jest proponowana do usunięcia, po przywróceniu ma tekst ogolny_kod_pocztowy, ZIP można zapisać", async () => {
  const bajty = tabelaZDodatkami([{ naglowek: "Okolica", wartosc: (i) => (i % 3 === 0 ? "31-123" : i % 3 === 1 ? "00-950" : "brak") }]);
  const { zestaw, w } = await skladaj([bajty], { operator: "inny" });
  const stan = zestaw.przyjete[0].stanPliku;
  const v = widok(stan);
  const k = v.kolumny.find((x) => x.nazwa === "Okolica");
  assert.deepEqual([k.zostaje, k.mozeWrocic, k.kodPocztowy], [false, true, true], "kolumna wyróżniona i usunięta z możliwością przywrócenia");
  assert.equal(v.komunikaty.some((m) => m.klucz === "ogolny_kod_pocztowy"), false, "usunięta kolumna: bez podpowiedzi o usunięciu");
  assert.equal(w.moznaZapisac, true, w.powod);
  const przywrocony = widok(zmienKolumny(stan, [k.indeks], { zostaje: true }));
  assert.deepEqual(przywrocony.komunikaty.filter((m) => m.klucz === "ogolny_kod_pocztowy"), [{ klucz: "ogolny_kod_pocztowy", wstawki: { kolumna: "Okolica" } }]);
  const odczytane = [{ ok: true, tryb: "ogolny", stan: zmienKolumny(stan, [k.indeks], { zostaje: true }) }];
  const z = zlozZgloszenieZestawu({ zestaw: zlozZestaw(odczytane, { operator: "inny" }), formularz: {}, ...ZESTAW_OPCJE });
  assert.equal(z.moznaZapisac, true, "kod pocztowy nie blokuje zapisu");
  // Kolumna bez kodów pocztowych nie ma wyróżnienia.
  assert.equal(v.kolumny.filter((x) => x.kodPocztowy).length, 1);
});

// --- Komentarz w trybie ogólnym (N60), limit plików (N45), rozmiar opisu (N77) -------------------------

test("N60 (ogólny): komentarz.txt ostatni w ZIP-ie, widoczny w zawartości, reszta ZIP-a bajt w bajt jak bez komentarza", async () => {
  const e = await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31" });
  const bez = await przygotujZgloszenieZestawu([e.xlsx], { formularz: {}, numer: NUMER, utworzono: DATA, potwierdzenie: true });
  const z = await przygotujZgloszenieZestawu([e.xlsx], { formularz: {}, numer: NUMER, utworzono: DATA, potwierdzenie: true, komentarz: "  Pierwsza\r\n\r\n\r\n\r\nDruga\tlinia  " });
  assert.deepEqual(nazwy(z), ["zgloszenie.json", "pomiary_1.csv", "komentarz.txt"]);
  const pliki = czytajZip(z.zip);
  const pliki_bez = czytajZip(bez.zip);
  assert.equal(tekstPliku(pliki.at(-1).bajty), "Pierwsza\n\nDruga linia\n");
  pliki_bez.forEach((p, i) => {
    assert.equal(pliki[i].nazwa, p.nazwa);
    assert.deepEqual(pliki[i].bajty, p.bajty);
    assert.deepEqual(pliki[i].spakowane, p.spakowane, `${p.nazwa}: bajty w archiwum`);
  });
  const [a, b] = await bezKompresji(async () => [
    await przygotujZgloszenieZestawu([e.xlsx], { formularz: {}, numer: NUMER, utworzono: DATA, potwierdzenie: true }),
    await przygotujZgloszenieZestawu([e.xlsx], { formularz: {}, numer: NUMER, utworzono: DATA, potwierdzenie: true, komentarz: "x" }),
  ]);
  assert.deepEqual(czytajZip(b.zip).slice(0, -1).map((p) => p.spakowane), czytajZip(a.zip).map((p) => p.spakowane));
  // Za długi komentarz blokuje zapis błędem pola.
  const za_dlugi = await przygotujZgloszenieZestawu([e.xlsx], { formularz: {}, numer: NUMER, utworzono: DATA, potwierdzenie: true, komentarz: "a".repeat(1001) });
  assert.deepEqual([za_dlugi.moznaZapisac, za_dlugi.powod, za_dlugi.bledyPol], [false, "bledy_pol", [{ pole: "komentarz", kod: "komentarz_za_dlugi" }]]);
});

test("N45: dwanaście plików elicznik-dane po miesiącu: ZIP z dwunastoma plikami pomiarów i zakresem 12 miesięcy w zgloszenie.json", async () => {
  const miesiace = [["2025-12-01", "2025-12-31"], ["2026-01-01", "2026-01-31"], ["2026-02-01", "2026-02-28"], ["2026-03-01", "2026-03-31"], ["2026-04-01", "2026-04-30"], ["2026-05-01", "2026-05-31"],
    ["2026-06-01", "2026-06-30"], ["2026-07-01", "2026-07-31"], ["2026-08-01", "2026-08-31"], ["2026-09-01", "2026-09-30"], ["2026-10-01", "2026-10-31"], ["2026-11-01", "2026-11-30"]];
  const pliki = miesiace.map(([od, doDnia]) => generujElicznikDane({ od, do: doDnia }).bajty);
  const w = await przygotujZgloszenieZestawu(pliki, { formularz: {}, numer: NUMER, utworzono: DATA, potwierdzenie: true, komentarz: "uwagi" });
  assert.equal(w.moznaZapisac, true, w.powod);
  assert.deepEqual(nazwy(w), ["zgloszenie.json", ...Array.from({ length: 12 }, (_, i) => `pomiary_${i + 1}.csv`), "komentarz.txt"]);
  const z = jsonPliku(w, "zgloszenie.json");
  assert.equal(z.pliki.length, 12);
  assert.deepEqual(z.zakres, { podstawa: "godziny", pelne_miesiace: 12, ciag_od: "2025-12", ciag_do: "2026-11", ciag_miesiace: 12, klasyfikacja: "raport" });
  // Drugi i kolejne pliki mają te same kolumny co pierwszy, więc odsyłają do niego.
  assert.equal(z.pliki[0].kolumny.length, 5);
  assert.deepEqual(z.pliki.slice(1).map((p) => p.kolumny_jak), Array(11).fill("pomiary_1.csv"));
  assert.ok(z.pliki.slice(1).every((p) => !("kolumny" in p)));
  assert.equal(czytajZip(w.zip).length, 14);
});

const szerokaTabela = (nazwaKolumny, przesuniecie) =>
  generujTabele({
    naglowki: ["Data i godzina", ...Array.from({ length: 63 }, (_, j) => nazwaKolumny(j))],
    wiersze: Array.from({ length: 6 }, (_, i) => [`2026-10-${String(przesuniecie + 1).padStart(2, "0")} ${String(i + 1).padStart(2, "0")}:00`, ...Array.from({ length: 63 }, (_, j) => `${i + j + 1},5`)]),
  });

test("N77: dwanaście plików po 64 kolumny o tych samych nazwach mieści się w limicie (kolumny_jak), o różnych nazwach zatrzymuje w kroku 1", async () => {
  const tak_samo = Array.from({ length: 12 }, (_, f) => szerokaTabela((j) => `Wskazanie ${String.fromCharCode(65 + (j % 26))}${Math.floor(j / 26)}`, f));
  const { zestaw, w } = await skladaj(tak_samo, { operator: "inny" });
  assert.equal(zestaw.przyjete.length, 12);
  assert.deepEqual(zestaw.zatrzymania, []);
  assert.equal(w.moznaZapisac, true, w.powod);
  const json = w.zawartosc[0].bajty;
  assert.ok(json.length < 65_536, `zgloszenie.json ${json.length} B`);
  const z = JSON.parse(tekstPliku(json));
  assert.equal(z.pliki[0].kolumny.length, 64);
  assert.ok(z.pliki.slice(1).every((p) => p.kolumny_jak === "pomiary_1.csv"));

  const rozne = Array.from({ length: 12 }, (_, f) => szerokaTabela((j) => `Wskazanie ${String.fromCharCode(65 + (j % 26))}${Math.floor(j / 26)} w pliku ${f} ${"x".repeat(30)}`, f));
  const inne = await skladaj(rozne, { operator: "inny" });
  assert.equal(inne.zestaw.przyjete.length, 12);
  assert.ok(inne.zestaw.zatrzymania.includes("zgloszenie_za_duzy_opis"), "zatrzymanie już w kroku z plikami");
  assert.equal(inne.w.moznaZapisac, false);
  assert.equal(inne.w.powod, "zatrzymanie");
  assert.ok(inne.w.zawartosc[0].bajty.length > 65_536);
});

// --- N97, N101, N103 ------------------------------------------------------------------------------------

test("N97: nazwa pliku z numerem 18 cyfr nigdy nie trafia do zgłoszenia: moduły nie dostają nazw, ZIP nie ma numeru", async () => {
  const pge = generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" });
  const nazwa = nazwaPlikuPge(PPE_FIKCYJNE[0]);
  assert.ok(String(nazwa).includes(PPE_FIKCYJNE[0]), "nazwa pliku z generatora ma numer punktu");
  const w = await przygotujZgloszenieZestawu([pge.bajty], { formularz: {}, numer: NUMER, utworzono: DATA, potwierdzenie: true, komentarz: "Plik pobrany z portalu" });
  assert.equal(w.moznaZapisac, true, w.powod);
  const teksty = [w.zip, ...czytajZip(w.zip).map((p) => p.bajty)].map((b) => new TextDecoder("latin1").decode(b));
  for (const t of teksty) {
    assert.equal(t.includes(PPE_FIKCYJNE[0]), false);
    assert.equal(t.includes(String(nazwa)), false);
  }
  assert.deepEqual(czytajZip(w.zip).map((p) => p.nazwa), ["zgloszenie.json", "pomiary_1.csv", "komentarz.txt"], "nazwy tylko z listy");
});

test("N101 (zapis): zmiany klienta w zgloszenie.json: rola i jednostka ze źródłem klient, usunięta kolumna bez kluczy roli, postać policzona od nowa", async () => {
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  const odczyt = await odczytajPlik(generujTabele({ naglowki: mala.naglowki, wiersze: mala.wiersze }));
  // Oddanie dostaje rolę inna i jest usuwane: ta usunięta kolumna nie zatrzymuje „Dalej”.
  const zmieniony = zmienKolumny(zmienRole(zmienRole(odczyt.stan, [1], "inna"), [2], "inna"), [2], { zostaje: false });
  const zestaw = zlozZestaw([{ ...odczyt, stan: zmieniony }], { operator: "inny" });
  const w = zlozZgloszenieZestawu({ zestaw, formularz: {}, ...ZESTAW_OPCJE });
  assert.equal(w.moznaZapisac, true, w.powod);
  const p = jsonPliku(w, "zgloszenie.json").pliki[0];
  assert.deepEqual(p.kolumny[1], { nazwa: "Pobór [kWh]", rodzaj: "liczba", zostaje: true, rola: "inna", rola_zrodlo: "klient" });
  assert.deepEqual(p.kolumny[2], { nazwa: "Oddanie [kWh]", rodzaj: "liczba", zostaje: false, powod: "klient" });
  // Bez kolumn z rolą pobor i oddanie jednostka z nagłówków nie ma z czego wynikać: nie_wiem, bez źródła.
  assert.deepEqual(p.opis_ukladu, { postac: "nieustalona", jednostka: "nie_wiem" });
  // Plik wyjściowy ma tylko pozostawione kolumny.
  assert.equal(tekstPliku(w.zawartosc[1].bajty).split("\n")[0], "Data i godzina;Pobór [kWh]");
});

test("N103: nazwa arkusza z fikcyjnym numerem PPE i z „Jan Kowalski” nie trafia do zgłoszenia ani do opisu układu", async () => {
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-01" });
  const nazwaZNumerem = PPE_FIKCYJNE[0].slice(0, 12); // arkusz może mieć nazwę najwyżej 31 znaków
  const arkusze = [];
  for (const nazwa of [nazwaZNumerem, "Jan Kowalski"]) arkusze.push(await zapiszXlsx(skoroszyt(nazwa, mala.naglowki, mala.wiersze)));
  for (const xlsx of arkusze) {
    const w = (await skladaj([xlsx], { operator: "inny" })).w;
    assert.equal(w.moznaZapisac, true, w.powod);
    const cale = w.zawartosc.map((p) => tekstPliku(p.bajty)).join("\n");
    assert.equal(cale.includes("Kowalski"), false);
    assert.equal(cale.includes(nazwaZNumerem), false);
    assert.deepEqual(Object.keys(jsonPliku(w, "zgloszenie.json").pliki[0].arkusz), ["liczba", "numer", "daty_z_liczb", "pominiete_komorki"]);
  }
});

test("N103: kolumny_jak przy tych samych kolumnach; przy innej roli listy różne i kolumny zapisane dwa razy", async () => {
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-01" });
  const druga = ukladNieznany({ od: "2026-10-02", do: "2026-10-02" });
  const a = await odczytajPlik(generujTabele({ naglowki: mala.naglowki, wiersze: mala.wiersze }));
  const b = await odczytajPlik(generujTabele({ naglowki: druga.naglowki, wiersze: druga.wiersze }));
  const jak = zlozZgloszenieZestawu({ zestaw: zlozZestaw([a, b], { operator: "inny" }), formularz: {}, ...ZESTAW_OPCJE });
  const pliki = jsonPliku(jak, "zgloszenie.json").pliki;
  assert.equal(pliki.length, 2);
  assert.deepEqual([pliki[0].kolumny_jak, pliki[1].kolumny_jak], [undefined, "pomiary_1.csv"]);
  assert.equal("kolumny" in pliki[1], false);
  assert.equal(Object.keys(pliki[1]).at(-1), "kolumny_jak", "klucz stoi tam, gdzie stałaby lista kolumn");

  const inna_rola = { ...b, stan: zmienRole(b.stan, [1], "inna") };
  const rozne = zlozZgloszenieZestawu({ zestaw: zlozZestaw([a, inna_rola], { operator: "inny" }), formularz: {}, ...ZESTAW_OPCJE });
  const pliki_rozne = jsonPliku(rozne, "zgloszenie.json").pliki;
  assert.ok(pliki_rozne.every((p) => Array.isArray(p.kolumny) && !("kolumny_jak" in p)), "listy kolumn różne: zapisane dwa razy");
  assert.notDeepEqual(pliki_rozne[0].kolumny, pliki_rozne[1].kolumny);
});

// --- Formularz, bezpiecznik, wersje formatów ------------------------------------------------------------

test("tryb ogólny: faktury.json w wersji 2 z operatorem z zestawu, instalacja.json w wersji 3, błąd pola blokuje zapis", async () => {
  const e = await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31" });
  const formularz = {
    faktura: { sprzedawca: "enea", taryfa: "g11", okres_miesiac: "2026-10", system_rozliczenia: "net_billing_rce", rodzaj_ceny: "stala", rodzaj_umowy: "oferta", cena_energii_netto_zl_kwh: "0,51234" },
    instalacja: { moc_pv_kwp: "6,5", produkcja_roczna_kwh: "6 100", produkcja_okres: "2025" },
    zgoda: true,
  };
  const zestaw = await przygotujZestaw([e.xlsx]);
  const w = zlozZgloszenieZestawu({ zestaw, formularz, ...ZESTAW_OPCJE });
  assert.equal(w.moznaZapisac, true, w.powod);
  assert.deepEqual(nazwy(w), ["zgloszenie.json", "faktury.json", "instalacja.json", "pomiary_1.csv"]);
  const faktury = jsonPliku(w, "faktury.json");
  assert.equal(faktury.wersja_formatu, 2);
  assert.equal(faktury.raport.operator_dystrybucyjny, "enea_operator");
  assert.equal(faktury.raport.rodzaj_umowy, "oferta");
  assert.deepEqual(jsonPliku(w, "instalacja.json"), { format: "prosumentlab/instalacja", wersja_formatu: 3, moc_pv_kwp: "6.50", produkcja_roczna_kwh: 6100, produkcja_okres: "2025" });
  assert.equal(jsonPliku(w, "zgloszenie.json").zgoda_przypadek_testowy, true);
  const zly = zlozZgloszenieZestawu({ zestaw, formularz: { instalacja: { produkcja_roczna_kwh: "6100" } }, ...ZESTAW_OPCJE });
  assert.deepEqual([zly.moznaZapisac, zly.powod, zly.bledyPol], [false, "bledy_pol", [{ pole: "produkcja_okres", kod: "instalacja_produkcja_okres_brak" }]]);
});

test("tryb ogólny: słowo PPE w polu wpisanym ręcznie blokuje zapis, pole jest wskazane", async () => {
  const e = await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31" });
  const zestaw = await przygotujZestaw([e.xlsx]);
  const w = zlozZgloszenieZestawu({ zestaw, formularz: { faktura: { sprzedawca: "inny", sprzedawca_nazwa: "Spółka PPE" } }, ...ZESTAW_OPCJE });
  assert.equal(w.moznaZapisac, false);
  assert.deepEqual(w.blokady, [{ kod: "blad_bezpiecznik_formularz" }]);
  assert.deepEqual(w.polaBezpiecznika, ["sprzedawca_nazwa"]);
});

test("tryb ogólny: nagłówek „Nr PPE” w zgloszenie.json to (nazwa usunięta), bezpiecznik plików JSON nie blokuje (N69 w ZIP-ie)", async () => {
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  const bajty = generujTabele({ naglowki: [mala.naglowki[0], "Nr PPE", mala.naglowki[2]], wiersze: mala.wiersze });
  const { w } = await skladaj([bajty], { operator: "inny" });
  assert.equal(w.moznaZapisac, true, w.powod);
  const kolumny = jsonPliku(w, "zgloszenie.json").pliki[0].kolumny;
  assert.equal(kolumny[1].nazwa, "(nazwa usunięta)");
});

test("tryb Taurona w zestawie: zgłoszenie jak z przygotujZgloszenie, bez potwierdzenia; zestaw bez pliku: brak_plikow", async () => {
  const surowy = generuj({ od: "2025-06-06", do: "2025-06-07", taryfa: "G13", ziarno: 1 }).surowy;
  const t = await przygotujZgloszenieZestawu([surowy], { formularz: {}, numer: NUMER, utworzono: DATA, komentarz: "Uwaga" });
  assert.equal(t.moznaZapisac, true, t.powod);
  assert.equal(t.tryb, "tauron");
  assert.deepEqual(nazwy(t), ["zgloszenie.json", "pomiary_1.csv", "komentarz.txt"]);
  const nic = await przygotujZgloszenieZestawu([utf8("nic")], { formularz: {}, numer: NUMER, utworzono: DATA });
  assert.deepEqual([nic.moznaZapisac, nic.powod, nic.zip], [false, "brak_plikow", null]);
  assert.throws(() => zlozZgloszenieOgolne({ zestaw: { tryb: "tauron" }, formularz: {}, ...ZESTAW_OPCJE }));
});

// --- Faktura poza zakresem plików w trybie ogólnym -----------------------------------------------------

const uwagiRaportu = (w) => jsonPliku(w, "zgloszenie.json").uwagi.filter((u) => u.kod === "FAKTURA_R_POZA_ZAKRESEM");
const FAKTURA_MIESIAC = (okres_miesiac) => ({ faktura: { sprzedawca: "tauron_sprzedaz", taryfa: "g13", okres_miesiac, system_rozliczenia: "net_billing_rce", rodzaj_ceny: "stala", cena_energii_netto_zl_kwh: "0,51234" } });

test("FAKTURA_R_POZA_ZAKRESEM w trybie ogólnym: pge_ebok, enea_portal i elicznik_dane, miesiąc w pełnych dobach bez uwagi, poza nimi z uwagą", async () => {
  const ukladyPlikow = {
    pge_ebok: generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" }).bajty,
    enea_portal: (await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31" })).xlsx,
    elicznik_dane: generujElicznikDane({ od: "2026-10-01", do: "2026-10-31" }).bajty,
  };
  for (const [uklad, bajty] of Object.entries(ukladyPlikow)) {
    const zestaw = await przygotujZestaw([bajty]);
    assert.equal(zestaw.uklad, uklad);
    const w = (miesiac) => zlozZgloszenieZestawu({ zestaw, formularz: FAKTURA_MIESIAC(miesiac), ...ZESTAW_OPCJE, utworzono: "2026-12-15" });
    assert.deepEqual(uwagiRaportu(w("2026-10")), [], `${uklad}: miesiąc w pliku`);
    assert.deepEqual(uwagiRaportu(w("2026-09")), [{ kod: "FAKTURA_R_POZA_ZAKRESEM", gdzie: "raport" }], `${uklad}: miesiąc przed plikiem`);
    assert.equal(uwagiRaportu(w("2026-11")).length, 1, `${uklad}: miesiąc po pliku`);
    assert.equal(w("2026-09").moznaZapisac, true, "uwaga nie blokuje zapisu");
  }
});

test("FAKTURA_R_POZA_ZAKRESEM: miesiąc częściowo pokryty (plik od 5. dnia) dostaje uwagę; plik o nieznanym układzie ma ją tylko przy policzonym zakresie", async () => {
  const od5 = await przygotujZestaw([generujElicznikDane({ od: "2026-10-05", do: "2026-11-30" }).bajty]);
  const w = (zestaw, miesiac) => zlozZgloszenieZestawu({ zestaw, formularz: FAKTURA_MIESIAC(miesiac), ...ZESTAW_OPCJE, utworzono: "2026-12-15" });
  assert.equal(uwagiRaportu(w(od5, "2026-10")).length, 1, "październik niepełny");
  assert.equal(uwagiRaportu(w(od5, "2026-11")).length, 0, "listopad pełny");
  // PGE: doba bez wiersza „oddana” nie jest pełna (nie liczy się do zakresu).
  const pge = await przygotujZestaw([generujPgeEbok({ od: "2026-10-01", do: "2026-10-31", bezWierszy: [{ dzien: "2026-10-10", kierunek: "oddana" }] }).bajty]);
  assert.equal(uwagiRaportu(w(pge, "2026-10")).length, 1);
  // Nieznany układ z zakresem z dni (data i energia): uwaga jak przy układach rozpoznanych, dla miesiąca spoza pliku.
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-03" });
  const nieznany = await przygotujZestaw([generujTabele({ naglowki: mala.naglowki, wiersze: mala.wiersze })], { operator: "inny" });
  assert.equal(nieznany.uklad, "nieznany");
  assert.equal(uwagiRaportu(w(nieznany, "2020-01")).length, 1);
  // Nieznany układ bez kolumny z datą nie ma zakresu, więc i tej uwagi nie ma, także dla miesiąca spoza pliku.
  const bezDaty = await przygotujZestaw([generujTabele({ naglowki: mala.naglowki.slice(1), wiersze: mala.wiersze.map((x) => x.slice(1)) })], { operator: "inny" });
  assert.equal(bezDaty.zakres, null);
  assert.deepEqual(uwagiRaportu(w(bezDaty, "2020-01")), []);
  // Układ rozpoznany bez drugiego kierunku: zakresu nie ma, więc i tej uwagi nie ma.
  const jedenKierunek = await przygotujZestaw([(await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31", kolumny: ["pobor"] })).xlsx]);
  assert.deepEqual(uwagiRaportu(w(jedenKierunek, "2026-09")), []);
});

test("blokada z odczytu pliku (kilka punktów poboru w pliku Taurona) blokuje zgłoszenie także w trybie Taurona i bez przyjętego pliku", async () => {
  const dobry = generuj({ od: "2026-01-01", do: "2026-01-31", ziarno: 5 }).surowy;
  const dwaPpe = generuj({ od: "2026-02-01", do: "2026-02-28", ziarno: 5, drugiPpe: PPE_FIKCYJNE[1] }).surowy;
  // Dobry plik i plik z dwoma punktami: bez tej blokady zgłoszenie powstałoby bez drugiego pliku.
  const razem = await skladaj([dobry, dwaPpe]);
  assert.equal(razem.w.tryb, "tauron");
  assert.equal(razem.w.moznaZapisac, false);
  assert.equal(razem.w.powod, "blokada");
  assert.deepEqual(razem.w.blokady, [{ kod: "blad_wiele_ppe", plik: 1 }]);
  // Sam plik z dwoma punktami: tryb nieustalony, ale blokada widoczna dla strony.
  const sam = await skladaj([dwaPpe]);
  assert.equal(sam.w.moznaZapisac, false);
  assert.deepEqual(sam.w.blokady, [{ kod: "blad_wiele_ppe", plik: 0 }]);
  // Bez blokady nic się nie zmienia.
  const bez = await skladaj([dobry]);
  assert.deepEqual(bez.w.blokady, []);
  assert.equal(bez.w.moznaZapisac, true);
});

test("kolumna przywrócona przez klienta z cyframi rozdzielonymi literami: blokada blad_bezpiecznik zostaje przy pliku, a plik dalej ma stan do edycji kolumn", async () => {
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  let nr = 0;
  // Dwanaście cyfr w czterech grupach rozdzielonych literami: wzorce numerów ich nie widzą, reguła 12 cyfr po
  // usunięciu znaków niecyfrowych tak. Kolumna jest tekstem (powyżej 12 różnych wartości), więc klient może ją przywrócić.
  const kolumna = { nazwa: "Opis odczytu", wartosc: () => `odczyt ${String.fromCharCode(97 + (nr % 20))}${Math.floor(nr / 20)}${["1234", "5678", "9012"].join("x")}y${nr++}` };
  const bajty = generujTabele({ naglowki: [...mala.naglowki, kolumna.nazwa], wiersze: mala.wiersze.map((w) => [...w, kolumna.wartosc()]) });
  const stan = (await odczytajPlik(bajty)).stan;
  const k = widok(stan).kolumny.find((c) => c.nazwa === "Opis odczytu");
  assert.deepEqual([k.zostaje, k.mozeWrocic, k.powod], [false, true, "tekst"]);
  const po = zmienKolumny(stan, [k.indeks], { zostaje: true });
  const zestaw = zlozZestaw([{ ok: true, tryb: "ogolny", stan: po }], { operator: "inny" });
  assert.equal(zestaw.pliki[0].stan, "blokada");
  assert.equal(zestaw.pliki[0].kod, "blad_bezpiecznik");
  assert.deepEqual(zestaw.blokady, [{ kod: "blad_bezpiecznik", plik: 0, wiersz: zestaw.pliki[0].wiersz }]);
  // Stan pliku zostaje do dalszych zmian, a odznaczenie kolumny zdejmuje blokadę.
  assert.equal(widok(po).kolumny.find((c) => c.nazwa === "Opis odczytu").zostaje, true);
  const bez = zlozZestaw([{ ok: true, tryb: "ogolny", stan: zmienKolumny(po, [k.indeks], { zostaje: false }) }], { operator: "inny" });
  assert.equal(bez.pliki[0].stan, "przyjety");
});

// Rozmiar opisu liczony już w kroku 1 (limit zgloszenie.json) ma być równy rozmiarowi prawdziwego pliku,
// gdy formularz nie dodaje uwag: także przy pliku `nieznany`, który ma klucz sprawdzone_przez_uzytkownika.
test("oszacowanie rozmiaru zgloszenie.json równa się rozmiarowi prawdziwego pliku: plik nieznany (z kluczem potwierdzenia) i układ rozpoznany", async () => {
  // Okres faktury mieści się w dobach pliku (inaczej formularz dałby uwagę FAKTURA_R_POZA_ZAKRESEM, której
  // oszacowanie nie liczy).
  const formularz = (doDnia) => ({ faktura: {
    system_rozliczenia: "net_billing_rce", sprzedawca: "tauron_sprzedaz", taryfa: "g11", okres_od: "2026-10-01", okres_do: doDnia,
    rodzaj_ceny: "stala", cena_energii_netto_zl_kwh: "0,51234",
  } });
  const przypadki = [
    ["nieznany", generujTabele(ukladNieznany({ od: "2026-10-01", do: "2026-10-03" })), "inny", "2026-10-03"],
    ["nieznany", generujTabele(ukladNieznany({ od: "2026-10-01", do: "2026-10-31" })), "inny", "2026-10-31"],
    ["pge_ebok", generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" }).bajty, undefined, "2026-10-31"],
    ["enea_portal", (await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31" })).xlsx, undefined, "2026-10-31"],
  ];
  for (const [uklad, bajty, operator, doDnia] of przypadki) {
    const { zestaw, w } = await skladaj([bajty], { operator, formularz: formularz(doDnia) });
    assert.equal(zestaw.uklad, uklad);
    const json = w.zawartosc[0].bajty;
    const prawdziwy = JSON.parse(tekstPliku(json));
    assert.equal(w.uwagi.some((u) => u.gdzie === "raport"), false, `${uklad}: formularz bez uwag, więc rozmiar bez uwag formularza jest pełny`);
    assert.equal("sprawdzone_przez_uzytkownika" in prawdziwy, uklad === "nieznany");
    assert.equal(zestaw.rozmiarOpisu, json.length, `${uklad}: oszacowanie ${zestaw.rozmiarOpisu} B, plik ${json.length} B`);
    assert.equal(doJson(prawdziwy).length, tekstPliku(json).length);
  }
});

// W jednym zestawie wszystkie przyjęte pliki mają ten sam układ (inny układ dostaje tryb_mieszany), a plik
// układu rozpoznanego ma zawsze dane do zakresu. Dlatego warunek „każdy plik ma dane” w kolejności
// plików i w liczeniu zakresu zależy tylko od układu zestawu.
test("pliki układu rozpoznanego zawsze mają dane do zakresu, plik nieznany tylko z datą i energią; układy się nie mieszają", async () => {
  const pge = (od, doDnia) => generujPgeEbok({ od, do: doDnia }).bajty;
  const nieznany = generujTabele(ukladNieznany({ od: "2026-10-01", do: "2026-10-03" }));
  const enea = (await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31" })).xlsx;
  for (const [uklad, pliki] of [
    ["pge_ebok", [pge("2026-10-01", "2026-10-31"), pge("2026-09-01", "2026-09-30")]],
    ["enea_portal", [enea]],
    ["elicznik_dane", [generujElicznikDane({ od: "2026-10-01", do: "2026-10-31" }).bajty]],
  ]) {
    const zestaw = await przygotujZestaw(pliki, { operator: "inny" });
    assert.equal(zestaw.uklad, uklad);
    assert.equal(zestaw.przyjete.length, pliki.length);
    assert.ok(zestaw.przyjete.every((p) => p.dane !== null && p.stanPliku.uklad === uklad), `${uklad}: dane w każdym pliku`);
    assert.ok(zestaw.zakres, `${uklad}: zakres policzony`);
  }
  // Kolejność w ZIP-ie układu rozpoznanego: po pierwszej godzinie, niezależnie od kolejności wyboru.
  const dwa = await przygotujZestaw([pge("2026-10-01", "2026-10-31"), pge("2026-09-01", "2026-09-30")]);
  assert.deepEqual(dwa.przyjete.map((p) => p.indeks), [1, 0]);
  // Plik nieznany ma dane do zakresu z dni, gdy ma kolumnę z datą i energię; bez daty ich nie ma.
  const zn = await przygotujZestaw([nieznany], { operator: "inny" });
  assert.equal(zn.uklad, "nieznany");
  assert.ok(zn.przyjete.every((p) => p.dane.typ === "dni"));
  assert.equal(zn.zakres.podstawa, "dni");
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-03" });
  const bezDaty = await przygotujZestaw([generujTabele({ naglowki: mala.naglowki.slice(1), wiersze: mala.wiersze.map((w) => w.slice(1)) })], { operator: "inny" });
  assert.ok(bezDaty.przyjete.every((p) => p.dane === null));
  assert.equal(bezDaty.zakres, null);
  // Mieszanie układów: drugi plik odrzucony.
  const mieszany = await przygotujZestaw([pge("2026-10-01", "2026-10-31"), nieznany]);
  assert.deepEqual(mieszany.pliki.map((p) => p.stan), ["przyjety", "odrzucony"]);
  assert.equal(mieszany.pliki[1].kod, "tryb_mieszany");
  assert.ok(mieszany.przyjete.every((p) => p.dane !== null));
});

// Uwaga o cenie z oferty (10 kWh przy 1 zł) jest tylko na ekranie: wynik ma ostrzezeniaPol, a pliki zgłoszenia
// różnią się od zgłoszenia z typową ceną wyłącznie ceną w instalacja.json. Trzy ścieżki składania zgłoszenia
// zawsze zwracają listę ostrzeżeń.
test("N119: zlozZgloszenieOgolne i zlozZgloszenieZestawu: oferta 10 kWh za 1 zł i za 5000 zł, ostrzezeniaPol tylko przy 1 zł, zgloszenie.json taki sam", async () => {
  const e = await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31" });
  const zestaw = await przygotujZestaw([e.xlsx]);
  const formularz = (cena) => ({ instalacja: { oferta_magazyn_pojemnosc_kwh: "10", oferta_magazyn_cena_brutto_zl: cena } });
  for (const zloz of [zlozZgloszenieOgolne, zlozZgloszenieZestawu]) {
    const tania = zloz({ zestaw, formularz: formularz("1"), ...ZESTAW_OPCJE });
    const typowa = zloz({ zestaw, formularz: formularz("5000"), ...ZESTAW_OPCJE });
    assert.equal(tania.tryb, "ogolny");
    assert.ok(Array.isArray(tania.ostrzezeniaPol) && Array.isArray(typowa.ostrzezeniaPol));
    assert.deepEqual(tania.ostrzezeniaPol, [{ pole: "oferta_magazyn_cena_brutto_zl", kod: "instalacja_oferta_nietypowa" }]);
    assert.deepEqual(typowa.ostrzezeniaPol, []);
    assert.deepEqual([tania.moznaZapisac, tania.bledyPol, typowa.moznaZapisac, typowa.bledyPol], [true, [], true, []], "bez blokady");
    assert.deepEqual(jsonPliku(tania, "zgloszenie.json"), jsonPliku(typowa, "zgloszenie.json"), "zgloszenie.json bez nowej uwagi");
    assert.deepEqual(jsonPliku(tania, "instalacja.json"), { ...jsonPliku(typowa, "instalacja.json"), oferta_magazyn_cena_brutto_zl: 1 });
    assert.equal(jsonPliku(typowa, "instalacja.json").oferta_magazyn_cena_brutto_zl, 5000);
    assert.deepEqual(nazwy(tania), nazwy(typowa));
  }
});

test("ostrzezeniaPol: wiadomość bez pliku (zlozZgloszenieKomentarz) też zwraca listę, pustą", () => {
  const w = zlozZgloszenieKomentarz({ komentarz: "Mój plik nie został przyjęty.", numer: NUMER, utworzono: DATA });
  assert.ok(Array.isArray(w.ostrzezeniaPol));
  assert.deepEqual(w.ostrzezeniaPol, []);
});

// --- Grupa taryfowa a etykiety stref: tryb Taurona i plik „Pobierz dane” ---------------------------------

test("tryb ogólny: plik „Pobierz dane” z etykietami G13 i grupa G11 daje błąd niezgodności jak w trybie Taurona; PGE i Enea bez kontroli", async () => {
  const e = generujElicznikDane({ od: "2026-10-01", do: "2026-10-31", taryfa: "G13" });
  const zestaw = await przygotujZestaw([e.bajty]);
  const w = zlozZgloszenieZestawu({ zestaw, formularz: { faktura: { taryfa: "g11" } }, ...ZESTAW_OPCJE });
  assert.equal(zestaw.tryb, "ogolny");
  assert.deepEqual(w.bledyPol.filter((b) => b.pole === "taryfa"), [{ pole: "taryfa", kod: "faktura_taryfa_niezgodna" }]);
  // PGE i Enea nie mają etykiet stref: grupa bez kontroli.
  for (const bajty of [generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" }).bajty, (await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31" })).xlsx]) {
    const inny = await przygotujZestaw([bajty]);
    const wInny = zlozZgloszenieZestawu({ zestaw: inny, formularz: { faktura: { taryfa: "g11" } }, ...ZESTAW_OPCJE });
    assert.equal(wInny.bledyPol.some((b) => b.kod === "faktura_taryfa_niezgodna"), false, inny.uklad);
  }
});

// --- Zestaw z układem, którego import jest w silniku -----------------------------------------------------
// Układ pge_ebok, enea_portal i elicznik_dane ma importer i raport, więc zgłoszenie z takim plikiem dostaje teksty jak w
// trybie Taurona (bez zdania o przygotowywaniu obsługi). Pytanie zadaje jedna funkcja: zestawZImportemWSilniku.
// Układ nieznany importu nie ma, a zestaw w trybie Taurona nie ma układu trybu ogólnego.

test("zestawZImportemWSilniku: pge_ebok, enea_portal i elicznik_dane tak, nieznany, tryb Taurona i pusty zestaw nie", async () => {
  const pge = await przygotujZestaw([generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" }).bajty]);
  const enea = await przygotujZestaw([(await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31" })).xlsx]);
  const elicznik = await przygotujZestaw([generujElicznikDane({ od: "2026-10-01", do: "2026-10-31" }).bajty]);
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  const nieznanyPlik = generujTabele({ naglowki: mala.naglowki, wiersze: mala.wiersze });
  const nieznany = await przygotujZestaw([nieznanyPlik], { operator: "inny" });
  const tauron = await przygotujZestaw([generuj({ od: "2025-06-06", do: "2025-06-07", taryfa: "G13", ziarno: 1 }).surowy]);
  const pusty = await przygotujZestaw([]);
  assert.deepEqual([pge.uklad, enea.uklad, elicznik.uklad, nieznany.uklad, tauron.tryb, pusty.tryb], ["pge_ebok", "enea_portal", "elicznik_dane", "nieznany", "tauron", null]);
  assert.equal(zestawZImportemWSilniku(pge), true);
  assert.equal(zestawZImportemWSilniku(enea), true);
  assert.equal(zestawZImportemWSilniku(elicznik), true);
  assert.equal(zestawZImportemWSilniku(nieznany), false);
  assert.equal(zestawZImportemWSilniku(tauron), false);
  assert.equal(zestawZImportemWSilniku(pusty), false);
  for (const brak of [null, undefined, {}]) assert.equal(zestawZImportemWSilniku(brak), false);
});

test("zestawZImportemWSilniku: mieszanka układów nie zmienia odpowiedzi, bo plik innego układu jest odrzucony, a zestaw ma układ pierwszego", async () => {
  const pge = generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" }).bajty;
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  const nieznany = generujTabele({ naglowki: mala.naglowki, wiersze: mala.wiersze });
  const enea = (await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31" })).xlsx;
  const elicznik = generujElicznikDane({ od: "2026-10-01", do: "2026-10-31" }).bajty;
  const zPge = await przygotujZestaw([pge, nieznany], { operator: "inny" });
  assert.equal(zPge.pliki.filter((p) => p.stan === "odrzucony").length, 1);
  assert.equal(zestawZImportemWSilniku(zPge), true, "układ zestawu to układ pierwszego pliku");
  const zNieznanego = await przygotujZestaw([nieznany, pge], { operator: "inny" });
  assert.equal(zNieznanego.pliki.filter((p) => p.stan === "odrzucony").length, 1);
  assert.equal(zestawZImportemWSilniku(zNieznanego), false);
  const zEliczni = await przygotujZestaw([elicznik, pge]);
  assert.equal(zEliczni.pliki.filter((p) => p.stan === "odrzucony").length, 1);
  assert.equal(zestawZImportemWSilniku(zEliczni), true, "układ zestawu to układ pierwszego pliku");
  const pgeIEnea = await przygotujZestaw([pge, enea]);
  assert.equal(pgeIEnea.pliki.filter((p) => p.stan === "odrzucony").length, 1, "dwa układy z importem też się nie mieszają");
  assert.equal(zestawZImportemWSilniku(pgeIEnea), true);
});

test("zestawZImportemWSilniku: dwa pliki pge_ebok i dwa enea_portal są jednym zestawem z importem", async () => {
  const dwaPge = await przygotujZestaw([generujPgeEbok({ od: "2026-09-01", do: "2026-09-30" }).bajty, generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" }).bajty]);
  assert.equal(dwaPge.przyjete.length, 2);
  assert.equal(zestawZImportemWSilniku(dwaPge), true);
  const dwaEnea = await przygotujZestaw([(await generujEneaPortal({ od: "2026-09-01", do: "2026-09-30" })).xlsx, (await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31" })).xlsx]);
  assert.equal(dwaEnea.przyjete.length, 2);
  assert.equal(zestawZImportemWSilniku(dwaEnea), true);
});

// Format zgloszenie.json nie zależy od tego, czy układ ma import w silniku: ten sam kształt co dotąd (klucze i ich kolejność,
// wersja formatu 1, tryb ogólny).
test("zgloszenie.json dla pge_ebok i enea_portal: format bez zmian (klucze, ich kolejność, wersja formatu, tryb ogólny)", async () => {
  const KLUCZE_GLOWNE = [
    "format", "wersja_formatu", "narzedzie", "numer", "utworzono", "zgoda_przypadek_testowy", "tryb", "operator", "ppe_porownane", "pliki", "zakres", "uwagi",
  ];
  for (const [uklad, bajty, kluczePliku] of [
    ["pge_ebok", generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" }).bajty,
      ["nazwa", "wariant_wejscia", "uklad", "kodowanie_wejscia", "separator", "odrzucone_wiersze_przed_naglowkiem", "odrzucone_wiersze_po_tabeli", "wiersze_danych", "opis_ukladu", "kolumny"]],
    ["enea_portal", (await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31" })).xlsx,
      ["nazwa", "wariant_wejscia", "uklad", "arkusz", "odrzucone_wiersze_przed_naglowkiem", "odrzucone_wiersze_po_tabeli", "wiersze_danych", "opis_ukladu", "kolumny"]],
  ]) {
    const { zestaw, w } = await skladaj([bajty]);
    assert.equal(zestawZImportemWSilniku(zestaw), true, uklad);
    const z = jsonPliku(w, "zgloszenie.json");
    assert.deepEqual(Object.keys(z), KLUCZE_GLOWNE, uklad);
    assert.deepEqual([z.format, z.wersja_formatu, z.narzedzie, z.tryb, z.pliki[0].uklad, z.pliki[0].wariant_wejscia], ["prosumentlab/zgloszenie", 1, WERSJA, "ogolny", uklad, "ogolny"], uklad);
    assert.deepEqual(Object.keys(z.pliki[0]), kluczePliku, uklad);
    assert.deepEqual(nazwy(w), ["zgloszenie.json", "pomiary_1.csv"], uklad);
  }
});
