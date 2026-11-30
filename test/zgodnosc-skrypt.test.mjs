// Zgodność ZIP-a z narzędzia z warunkami skryptu, który przyjmuje zgłoszenia na stronie. Skrypt
// czyta ZIP własnym, krótkim parserem i odrzuca każdy, który nie spełnia pięciu warunków:
// 1. rekord końca katalogu centralnego na końcu pliku, bez komentarza, jeden dysk, od 2 do 16
//    wpisów (trzy pliki JSON, dwanaście plików pomiarów i komentarz);
// 2. wpisy katalogu i nagłówki lokalne zgodne (nazwa, metoda, CRC, rozmiary), pliki kolejno, bez
//    przerw i nakładania, bez szyfrowania, ZIP64 i deskryptora danych; wpisy bez pól dodatkowych
//    i komentarzy, z zerowymi atrybutami pliku i systemem 0 w polu „wersja tworzenia”;
// 3. nazwy tylko z listy: zgloszenie.json (pierwszy, obowiązkowy), faktury.json, instalacja.json,
//    pomiary_1.csv … pomiary_12.csv (numeracja bez luk) i komentarz.txt (nieobowiązkowy, ostatni),
//    każda najwyżej raz;
// 4. metoda 0 albo 8; po rozpakowaniu JSON najwyżej 64 KiB, CSV najwyżej 4 MiB, komentarz
//    najwyżej 4096 bajtów, razem najwyżej 51 380 224 bajty (49 MiB); stosunek sumy rozmiarów po
//    rozpakowaniu do sumy rozmiarów spakowanych najwyżej 50, liczony z nagłówków dla całego ZIP-a;
// 5. zgloszenie.json (rozpakowany, strumień kończy się bez bajtów po końcu): poprawny obiekt JSON
//    z polami format, wersja_formatu = 1, numer równy numerowi zgłoszenia, narzedzie w postaci x.y.z,
//    zgoda_przypadek_testowy typu logicznego i tryb jedna z wartości tauron, ogolny, komentarz.
//    Tryby tauron i ogolny wymagają co najmniej jednego pliku pomiarów; tryb komentarz dokładnie
//    dwóch wpisów (zgloszenie.json i komentarz.txt). komentarz.txt: CRC zgodne, poprawny UTF-8
//    bez BOM, bez znaków sterujących poza LF i bez znaków formatujących, niepusty.
// Sprawdzenie niżej jest napisane od nowa według tych warunków, bez czytnika z test/pomoc.
// Wysyłka przez stronę przyjmuje ZIP najwyżej 5 MiB; test podaje zmierzony rozmiar. ZIP bez
// kompresji (metoda 0: przeglądarka bez CompressionStream("deflate-raw") albo nieudana kompresja)
// przechodzi te same warunki.

import { test } from "node:test";
import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { przygotujZgloszenie, MAKS_PLIKOW, LIMIT_PLIKU_POMIAROW, LIMIT_PLIKU_JSON } from "../app/lib/zgloszenie.js";
import { LIMIT_PLIKU_KOMENTARZA } from "../app/lib/komentarz.js";
import { odciskPliku } from "../app/lib/odcisk.js";
import { przygotujZgloszenieZestawu, zlozZgloszenieKomentarz } from "../app/lib/zgloszenie-ogolny.js";
import { utworzZipZgloszenia } from "../app/lib/zgloszenie.js";
import { generuj, SERIE_DODATKOWE, generujElicznikDane, generujEneaPortal, generujPgeEbok, generujTabele, ukladNieznany } from "../narzedzia/generator.mjs";
import { bezKompresji } from "./pomoc/bez-kompresji.mjs";

const KIB = 1024;
const MIB = 1024 * KIB;
const LIMIT_WYSYLKI = 5 * MIB;

// Limity listy wpisów i sumy rozmiarów: trzy pliki JSON, dwanaście plików pomiarów i komentarz;
// 12 × 4 MiB plus pliki JSON i komentarz.
const MAKS_WPISOW = 16;
const MAKS_SUMA = 51_380_224;
const MAKS_KOMENTARZA = 4096;
const WZORZEC_NUMERU = /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;
// Najstarsza wersja narzędzia, którą skrypt przyjmuje (pierwsza z wysyłką przez stronę). Porównanie
// x.y.z liczba po liczbie, z cyfr.
const MIN_WERSJA = "0.2.0";
const liczbyWersji = (w) => w.split(".").map((c) => [...c].reduce((n, z) => n * 10 + (z.charCodeAt(0) - 48), 0));
function nieStarsza(wersja, min) {
  const [a, b] = [liczbyWersji(wersja), liczbyWersji(min)];
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
}

// Zwraca listę naruszeń warunków 1–5 i sumy rozmiarów z nagłówków. `numer`: numer z nagłówka żądania
// (X-Numer); skrypt wymaga, żeby równał się numerowi w zgloszenie.json.
function sprawdzJakSkrypt(zip, numer = NUMER) {
  const bledy = [];
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const u16 = (o) => dv.getUint16(o, true);
  const u32 = (o) => dv.getUint32(o, true);

  // 1.
  const eocd = zip.length - 22;
  if (eocd < 0 || u32(eocd) !== 0x06054b50) return { bledy: ["1: brak rekordu końca na końcu pliku"] };
  if (u16(eocd + 20) !== 0) bledy.push("1: komentarz w rekordzie końca");
  if (u16(eocd + 4) !== 0 || u16(eocd + 6) !== 0) bledy.push("1: więcej niż jeden dysk");
  const liczba = u16(eocd + 10);
  if (u16(eocd + 8) !== liczba) bledy.push("1: różna liczba wpisów na dysku i razem");
  if (liczba < 2 || liczba > MAKS_WPISOW) bledy.push(`1: liczba wpisów ${liczba}`);
  const rozmiarKatalogu = u32(eocd + 12);
  const poczatekKatalogu = u32(eocd + 16);
  if (poczatekKatalogu + rozmiarKatalogu !== eocd) bledy.push("2: bajty między katalogiem a rekordem końca");

  // 2.
  const wpisy = [];
  let o = poczatekKatalogu;
  let koniecPoprzedniego = 0;
  for (let i = 0; i < liczba; i++) {
    if (u32(o) !== 0x02014b50) {
      bledy.push(`2: zły podpis wpisu ${i}`);
      break;
    }
    const w = {
      wersjaTworzenia: u16(o + 4), wersjaPotrzebna: u16(o + 6), flagi: u16(o + 8), metoda: u16(o + 10),
      crc: u32(o + 16), spakowany: u32(o + 20), rozmiar: u32(o + 24), dlugoscNazwy: u16(o + 28),
      dodatkowe: u16(o + 30), komentarz: u16(o + 32), dysk: u16(o + 34), wewnetrzne: u16(o + 36),
      zewnetrzne: u32(o + 38), lokalny: u32(o + 42),
    };
    w.nazwa = new TextDecoder("latin1").decode(zip.subarray(o + 46, o + 46 + w.dlugoscNazwy));
    if (w.flagi & 0x0001) bledy.push(`2: ${w.nazwa}: szyfrowanie`);
    if (w.flagi & 0x0008) bledy.push(`2: ${w.nazwa}: deskryptor danych`);
    if (w.spakowany === 0xffffffff || w.rozmiar === 0xffffffff || w.lokalny === 0xffffffff) bledy.push(`2: ${w.nazwa}: ZIP64`);
    if (w.dodatkowe !== 0) bledy.push(`2: ${w.nazwa}: pola dodatkowe we wpisie`);
    if (w.komentarz !== 0) bledy.push(`2: ${w.nazwa}: komentarz wpisu`);
    if (w.dysk !== 0) bledy.push(`2: ${w.nazwa}: numer dysku`);
    if (w.wewnetrzne !== 0 || w.zewnetrzne !== 0) bledy.push(`2: ${w.nazwa}: atrybuty pliku`);
    if (w.wersjaTworzenia >> 8 !== 0) bledy.push(`2: ${w.nazwa}: system ${w.wersjaTworzenia >> 8}`);

    const l = w.lokalny;
    if (l !== koniecPoprzedniego) bledy.push(`2: ${w.nazwa}: przerwa albo nakładanie przed plikiem`);
    if (u32(l) !== 0x04034b50) bledy.push(`2: ${w.nazwa}: zły podpis nagłówka lokalnego`);
    const nazwaLokalna = new TextDecoder("latin1").decode(zip.subarray(l + 30, l + 30 + u16(l + 26)));
    if (u16(l + 4) !== w.wersjaPotrzebna || u16(l + 6) !== w.flagi || u16(l + 8) !== w.metoda || u32(l + 14) !== w.crc ||
      u32(l + 18) !== w.spakowany || u32(l + 22) !== w.rozmiar || nazwaLokalna !== w.nazwa) {
      bledy.push(`2: ${w.nazwa}: nagłówek lokalny różny od wpisu`);
    }
    if (u16(l + 28) !== 0) bledy.push(`2: ${w.nazwa}: pola dodatkowe w nagłówku lokalnym`);
    koniecPoprzedniego = l + 30 + u16(l + 26) + u16(l + 28) + w.spakowany;
    wpisy.push(w);
    o += 46 + w.dlugoscNazwy + w.dodatkowe + w.komentarz;
  }
  if (koniecPoprzedniego !== poczatekKatalogu) bledy.push("2: przerwa między ostatnim plikiem a katalogiem");

  // 3.
  const nazwy = wpisy.map((w) => w.nazwa);
  if (nazwy[0] !== "zgloszenie.json") bledy.push("3: zgloszenie.json nie jest pierwszy");
  if (new Set(nazwy).size !== nazwy.length) bledy.push("3: powtórzona nazwa");
  const pomiary = [];
  for (const n of nazwy) {
    const m = /^pomiary_([1-9]|1[0-2])\.csv$/.exec(n);
    if (m) pomiary.push(Number(m[1]));
    else if (!["zgloszenie.json", "faktury.json", "instalacja.json", "komentarz.txt"].includes(n)) bledy.push(`3: nazwa spoza listy: ${n}`);
  }
  if (nazwy.includes("komentarz.txt") && nazwy.at(-1) !== "komentarz.txt") bledy.push("3: komentarz.txt nie jest ostatni");
  const posortowane = [...pomiary].sort((a, b) => a - b);
  if (!posortowane.every((n, i) => n === i + 1)) bledy.push("3: luka w numeracji pomiarów");

  // 4.
  let razem = 0;
  let spakowane = 0;
  for (const w of wpisy) {
    if (w.metoda !== 0 && w.metoda !== 8) bledy.push(`4: ${w.nazwa}: metoda ${w.metoda}`);
    if (w.nazwa.endsWith(".json") && w.rozmiar > 64 * KIB) bledy.push(`4: ${w.nazwa}: JSON ponad 64 KiB`);
    if (w.nazwa.endsWith(".csv") && w.rozmiar > 4 * MIB) bledy.push(`4: ${w.nazwa}: CSV ponad 4 MiB`);
    if (w.nazwa === "komentarz.txt" && w.rozmiar > MAKS_KOMENTARZA) bledy.push("4: komentarz ponad 4096 bajtów");
    razem += w.rozmiar;
    spakowane += w.spakowany;
  }
  if (razem > MAKS_SUMA) bledy.push("4: razem ponad 49 MiB");
  const stosunek = razem / spakowane;
  if (!(stosunek <= 50)) bledy.push(`4: stosunek ${stosunek}`);

  // 5. Zawartość zgloszenie.json i komentarz.txt (rozpakowanie jak w skrypcie: strumień deflate kończy się
  // bez bajtów po końcu; zlib z Node odrzuca strumień ucięty, a nadmiar bajtów sprawdzamy osobno).
  const bajtyWpisu = (w) => {
    const surowe = zip.subarray(w.lokalny + 30 + u16(w.lokalny + 26) + u16(w.lokalny + 28), w.lokalny + 30 + u16(w.lokalny + 26) + u16(w.lokalny + 28) + w.spakowany);
    return w.metoda === 8 ? new Uint8Array(inflateRawSync(surowe)) : surowe;
  };
  let tryb = null;
  try {
    const z = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bajtyWpisu(wpisy[0])));
    if (z === null || typeof z !== "object" || Array.isArray(z)) bledy.push("5: zgloszenie.json nie jest obiektem");
    else {
      if (z.format !== "prosumentlab/zgloszenie") bledy.push("5: format");
      if (z.wersja_formatu !== 1) bledy.push("5: wersja_formatu");
      if (z.numer !== numer || !WZORZEC_NUMERU.test(numer)) bledy.push("5: numer różny od X-Numer");
      if (typeof z.narzedzie !== "string" || !/^\d+\.\d+\.\d+$/.test(z.narzedzie)) bledy.push("5: narzedzie");
      else if (!nieStarsza(z.narzedzie, MIN_WERSJA)) bledy.push(`5: narzedzie ${z.narzedzie} starsze niż ${MIN_WERSJA}`);
      if (typeof z.zgoda_przypadek_testowy !== "boolean") bledy.push("5: zgoda_przypadek_testowy");
      if (!["tauron", "ogolny", "komentarz"].includes(z.tryb)) bledy.push("5: tryb");
      tryb = z.tryb;
    }
  } catch {
    bledy.push("5: zgloszenie.json uszkodzony");
  }
  if (tryb === "tauron" || tryb === "ogolny") {
    if (pomiary.length === 0) bledy.push("5: brak pomiarów");
  } else if (tryb === "komentarz") {
    if (liczba !== 2 || nazwy[0] !== "zgloszenie.json" || nazwy[1] !== "komentarz.txt") bledy.push("5: tryb komentarz wymaga dokładnie zgloszenie.json i komentarz.txt");
  }
  const komentarz = wpisy.find((w) => w.nazwa === "komentarz.txt");
  if (komentarz) {
    if (komentarz.rozmiar === 0) bledy.push("5: pusty komentarz");
    else {
      const k = bajtyWpisu(komentarz);
      if (k.length >= 3 && k[0] === 0xef && k[1] === 0xbb && k[2] === 0xbf) bledy.push("5: komentarz z BOM");
      try {
        const t = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(k);
        if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(t.replace(/\n/g, ""))) bledy.push("5: komentarz ze znakiem sterującym albo formatującym");
      } catch {
        bledy.push("5: komentarz nie jest UTF-8");
      }
    }
  } else if (tryb === "komentarz") bledy.push("5: brak komentarz.txt");
  return { bledy, wpisy, razem, spakowane, stosunek, tryb };
}

const NUMER = "K7M3-Q9TX";
const DATA = "2026-11-19";
const FORMULARZ = {
  faktura: {
    sprzedawca: "tauron_sprzedaz", taryfa: "g13", okres_miesiac: "2025-11", rodzaj_faktury: "rozliczeniowa",
    system_rozliczenia: "net_billing_rce", rodzaj_ceny: "stala", cena_energii_netto_zl_kwh: ["0,60000", "0,70000", "0,40000"],
    oplata_mocowa_zl_mies: "12,34",
  },
  instalacja: { moc_pv_kwp: "7,2", magazyn: "nie", zmiany: [{ rodzaj: "rozbudowa_pv", miesiac: "2025-05", moc_przed_kwp: "3,1" }] },
  zgoda: true,
};

const opisz = (s, zip) =>
  `ZIP ${zip.length} B (${(zip.length / MIB).toFixed(2)} MiB), po rozpakowaniu ${s.razem} B, stosunek ${s.stosunek.toFixed(2)}`;

test("ZIP z generatora za 12 miesięcy spełnia warunki 1–4 skryptu, metoda 8, stosunek poniżej 30", async (t) => {
  const w = await przygotujZgloszenie({
    pliki: [generuj({ od: "2025-01-01", do: "2025-12-31", ziarno: 13 }).surowy],
    formularz: FORMULARZ, numer: NUMER, utworzono: DATA,
  });
  assert.equal(w.moznaZapisac, true, w.powod);
  const s = sprawdzJakSkrypt(w.zip);
  assert.deepEqual(s.bledy, []);
  assert.deepEqual(s.wpisy.map((x) => x.nazwa), ["zgloszenie.json", "faktury.json", "instalacja.json", "pomiary_1.csv"]);
  assert.ok(s.wpisy.every((x) => x.metoda === 8));
  // Zapas wobec granicy 50: typowe zgłoszenie ma być od niej daleko.
  assert.ok(s.stosunek < 30, opisz(s, w.zip));
  assert.ok(w.zip.length <= LIMIT_WYSYLKI);
  t.diagnostic(`12 miesięcy: ${opisz(s, w.zip)}`);
});

test("największe zgłoszenie (12 plików po 12 miesięcy, wszystkie pliki JSON i komentarz) spełnia warunki 1–5: 16 wpisów, mieści się w 5 MiB", async (t) => {
  const pliki = Array.from({ length: 12 }, (_, i) => generuj({ od: `${2014 + i}-01-01`, do: `${2014 + i}-12-31`, ziarno: 20 + i }).surowy);
  const w = await przygotujZgloszenie({ pliki, formularz: FORMULARZ, numer: NUMER, utworzono: DATA, komentarz: "Uwagi do zgłoszenia" });
  assert.equal(w.moznaZapisac, true, w.powod);
  const s = sprawdzJakSkrypt(w.zip);
  assert.deepEqual(s.bledy, []);
  assert.equal(s.wpisy.length, 16, "trzy pliki JSON, dwanaście plików pomiarów i komentarz");
  assert.equal(s.wpisy.at(-2).nazwa, "pomiary_12.csv");
  assert.equal(s.wpisy.at(-1).nazwa, "komentarz.txt");
  assert.ok(w.zip.length <= LIMIT_WYSYLKI, opisz(s, w.zip));
  assert.ok(s.razem < MAKS_SUMA);
  t.diagnostic(`12 × 12 miesięcy: ${opisz(s, w.zip)}`);
});

test("rok z wszystkimi sześcioma seriami z eLicznika: ZIP spełnia warunki 1–5, bez serii usuniętych, wersja nie starsza niż przyjmowana przez skrypt", async (t) => {
  const baza = await przygotujZgloszenie({ pliki: [generuj({ od: "2024-01-01", do: "2024-12-31", ziarno: 13 }).surowy], formularz: FORMULARZ, numer: NUMER, utworzono: DATA });
  const w = await przygotujZgloszenie({
    pliki: [generuj({ od: "2024-01-01", do: "2024-12-31", ziarno: 13, dodatkowe: SERIE_DODATKOWE }).surowy],
    formularz: FORMULARZ, numer: NUMER, utworzono: DATA,
  });
  assert.equal(w.moznaZapisac, true, w.powod);
  const s = sprawdzJakSkrypt(w.zip);
  assert.deepEqual(s.bledy, []);
  assert.equal(s.tryb, "tauron");
  assert.ok(nieStarsza("0.3.0", MIN_WERSJA) && !nieStarsza("0.1.5", MIN_WERSJA), "porównanie wersji");
  // Nowy klucz usuniete_serie leży poza polami, które sprawdza skrypt; pomiary jak bez serii dodatkowych.
  const sb = sprawdzJakSkrypt(baza.zip);
  assert.deepEqual(s.wpisy.map((x) => [x.nazwa, x.rozmiar]).filter(([n]) => n === "pomiary_1.csv"), sb.wpisy.map((x) => [x.nazwa, x.rozmiar]).filter(([n]) => n === "pomiary_1.csv"));
  assert.ok(w.zip.length <= LIMIT_WYSYLKI);
  t.diagnostic(`rok z sześcioma seriami: ${opisz(s, w.zip)}`);
});

test("limity narzędzia razem nie przekraczają limitów skryptu: największe możliwe zgłoszenie mieści się w sumie rozmiarów i w liczbie wpisów", () => {
  // Skrypt przyjmuje plik pomiarów do 4 MiB, plik JSON do 64 KiB, komentarz do 4096 bajtów, 12 plików pomiarów
  // i razem 49 MiB; narzędzie odrzuca plik pomiarów większy niż 4 MiB (plik_za_duzy), więc plik wejściowy do
  // 10 MiB nie może wytworzyć zgłoszenia, które skrypt odrzuci z powodu rozmiaru.
  assert.equal(LIMIT_PLIKU_POMIAROW, 4 * MIB);
  assert.equal(LIMIT_PLIKU_JSON, 64 * KIB);
  assert.equal(LIMIT_PLIKU_KOMENTARZA, MAKS_KOMENTARZA);
  assert.equal(MAKS_PLIKOW, 12);
  const najwieksze = MAKS_PLIKOW * LIMIT_PLIKU_POMIAROW + 3 * LIMIT_PLIKU_JSON + LIMIT_PLIKU_KOMENTARZA;
  assert.ok(najwieksze <= MAKS_SUMA, `${najwieksze} bajtów w największym zgłoszeniu, limit sumy ${MAKS_SUMA}`);
  assert.ok(MAKS_PLIKOW + 4 <= MAKS_WPISOW, "dwanaście plików pomiarów, trzy pliki JSON i komentarz mieszczą się w liczbie wpisów");
});

test("zgłoszenia z 10 plikami i z samymi dawnymi plikami (v0.2.0) przechodzą jak dotąd", async () => {
  const pliki = Array.from({ length: 10 }, (_, i) => generuj({ od: `${2016 + i}-01-01`, do: `${2016 + i}-12-31`, ziarno: 20 + i }).surowy);
  const w = await przygotujZgloszenie({ pliki, formularz: FORMULARZ, numer: NUMER, utworzono: DATA });
  const s = sprawdzJakSkrypt(w.zip);
  assert.deepEqual(s.bledy, []);
  assert.equal(s.wpisy.length, 13);
});

test("tryb ogólny (arkusz Enei, plik PGE 12 miesięcy, dwanaście plików) z komentarzem spełnia warunki 1–5; tryb w zgloszenie.json to ogolny", async (t) => {
  const e = await generujEneaPortal({});
  const zEnei = await przygotujZgloszenieZestawu([e.xlsx], { formularz: FORMULARZ, numer: NUMER, utworzono: DATA, potwierdzenie: true, komentarz: "Uwagi" });
  assert.equal(zEnei.moznaZapisac, true, zEnei.powod);
  const s1 = sprawdzJakSkrypt(zEnei.zip);
  assert.deepEqual(s1.bledy, []);
  assert.equal(s1.tryb, "ogolny");
  assert.deepEqual(s1.wpisy.map((x) => x.nazwa), ["zgloszenie.json", "faktury.json", "instalacja.json", "pomiary_1.csv", "komentarz.txt"]);

  const pge = await przygotujZgloszenieZestawu([generujPgeEbok({ od: "2025-12-01", do: "2026-11-30" }).bajty], { formularz: {}, numer: NUMER, utworzono: DATA, potwierdzenie: true });
  const s2 = sprawdzJakSkrypt(pge.zip);
  assert.deepEqual(s2.bledy, []);
  assert.ok(s2.stosunek < 40, opisz(s2, pge.zip));

  const miesiace = [["2025-12-01", "2025-12-31"], ["2026-01-01", "2026-01-31"], ["2026-02-01", "2026-02-28"], ["2026-03-01", "2026-03-31"], ["2026-04-01", "2026-04-30"], ["2026-05-01", "2026-05-31"],
    ["2026-06-01", "2026-06-30"], ["2026-07-01", "2026-07-31"], ["2026-08-01", "2026-08-31"], ["2026-09-01", "2026-09-30"], ["2026-10-01", "2026-10-31"], ["2026-11-01", "2026-11-30"]];
  const rok = await przygotujZgloszenieZestawu(miesiace.map(([od, doDnia]) => generujElicznikDane({ od, do: doDnia }).bajty), { formularz: FORMULARZ, numer: NUMER, utworzono: DATA, potwierdzenie: true, komentarz: "Uwagi" });
  assert.equal(rok.moznaZapisac, true, rok.powod);
  const s3 = sprawdzJakSkrypt(rok.zip);
  assert.deepEqual(s3.bledy, []);
  assert.equal(s3.wpisy.length, 16);
  assert.ok(rok.zip.length <= LIMIT_WYSYLKI, opisz(s3, rok.zip));
  t.diagnostic(`12 plików elicznik-dane po miesiącu, tryb ogólny: ${opisz(s3, rok.zip)}`);
});

test("zgłoszenie z samym komentarzem (z opisem układu i bez) spełnia warunki 1–5: dokładnie dwa wpisy, tryb komentarz", async () => {
  const mala = ukladNieznany({ od: "2026-10-01", do: "2026-10-01" });
  const odcisk = [await odciskPliku(generujTabele({ naglowki: mala.naglowki, wiersze: mala.wiersze }))];
  for (const wariant of [{}, { odcisk, operator: "inny" }]) {
    const w = zlozZgloszenieKomentarz({ komentarz: "Mój plik nie został przyjęty.", numer: NUMER, utworzono: DATA, ...wariant });
    const s = sprawdzJakSkrypt(await utworzZipZgloszenia(w));
    assert.deepEqual(s.bledy, [], JSON.stringify(Object.keys(wariant)));
    assert.equal(s.tryb, "komentarz");
    assert.deepEqual(s.wpisy.map((x) => x.nazwa), ["zgloszenie.json", "komentarz.txt"]);
  }
});

test("sprawdzenie jak w skrypcie odrzuca: tryb spoza listy, komentarz w złej postaci, tryb komentarz z plikiem pomiarów, 17 wpisów", async () => {
  const w = zlozZgloszenieKomentarz({ komentarz: "Uwagi", numer: NUMER, utworzono: DATA });
  assert.deepEqual(sprawdzJakSkrypt(await bezKompresji(() => utworzZipZgloszenia(w))).bledy, []);
  const zZawartosci = async (zmien) => sprawdzJakSkrypt(await bezKompresji(() => utworzZipZgloszenia({ ...w, zawartosc: zmien(w.zawartosc) }))).bledy.join("; ");
  const json = (p, obj) => ({ ...p, bajty: new TextEncoder().encode(JSON.stringify(obj)) });
  const z0 = JSON.parse(new TextDecoder().decode(w.zawartosc[0].bajty));
  assert.match(await zZawartosci((c) => [json(c[0], { ...z0, tryb: "inny" }), c[1]]), /5: tryb/);
  assert.match(await zZawartosci((c) => [json(c[0], { ...z0, tryb: undefined }), c[1]]), /5: tryb/);
  assert.match(await zZawartosci((c) => [json(c[0], { ...z0, numer: "AAAA-AAAA" }), c[1]]), /5: numer/);
  assert.match(await zZawartosci((c) => [c[0], { ...c[1], bajty: new Uint8Array([0xef, 0xbb, 0xbf, 0x41, 0x0a]) }]), /5: komentarz z BOM/);
  assert.match(await zZawartosci((c) => [c[0], { ...c[1], bajty: new TextEncoder().encode("a\r\nb\n") }]), /znakiem sterującym/);
  assert.match(await zZawartosci((c) => [c[0], { ...c[1], bajty: new TextEncoder().encode(`a${String.fromCharCode(0x200b)}b\n`) }]), /znakiem sterującym albo formatującym/);
  assert.match(await zZawartosci((c) => [c[0], { ...c[1], bajty: new Uint8Array([0xff, 0xfe, 0x0a]) }]), /nie jest UTF-8/);
  assert.match(await zZawartosci((c) => [c[0], { ...c[1], bajty: new TextEncoder().encode("a".repeat(4097)) }]), /komentarz ponad 4096/);
  assert.match(await zZawartosci((c) => [c[0], c[1], { nazwa: "pomiary_1.csv", bajty: new TextEncoder().encode("a;b\n") }]), /3: komentarz\.txt nie jest ostatni|5: tryb komentarz/);
  assert.match(await zZawartosci((c) => [c[0], { nazwa: "pomiary_1.csv", bajty: new TextEncoder().encode("a;b\n") }, c[1]]), /5: tryb komentarz wymaga/);
  assert.match(await zZawartosci((c) => [c[0], ...Array.from({ length: 15 }, (_, i) => ({ nazwa: `pomiary_${i + 1}.csv`, bajty: new TextEncoder().encode("a;b\n") })), c[1]]), /liczba wpisów 17|nazwa spoza listy/);
});

test("ZIP bez kompresji (metoda 0) za 12 miesięcy spełnia te same warunki 1–4 skryptu, stosunek 1", async (t) => {
  const w = await bezKompresji(() => przygotujZgloszenie({
    pliki: [generuj({ od: "2025-01-01", do: "2025-12-31", ziarno: 13 }).surowy],
    formularz: FORMULARZ, numer: NUMER, utworzono: DATA,
  }));
  assert.equal(w.moznaZapisac, true, w.powod);
  const s = sprawdzJakSkrypt(w.zip);
  assert.deepEqual(s.bledy, []);
  assert.deepEqual(s.wpisy.map((x) => x.nazwa), ["zgloszenie.json", "faktury.json", "instalacja.json", "pomiary_1.csv"]);
  assert.ok(s.wpisy.every((x) => x.metoda === 0 && x.spakowany === x.rozmiar));
  assert.equal(s.stosunek, 1);
  assert.ok(w.zip.length <= LIMIT_WYSYLKI, opisz(s, w.zip));
  t.diagnostic(`12 miesięcy bez kompresji: ${opisz(s, w.zip)}`);
});

test("największe zgłoszenie (12 plików) bez kompresji (metoda 0) spełnia warunki 1–5, ale ma ponad 5 MiB", async (t) => {
  const pliki = Array.from({ length: 12 }, (_, i) => generuj({ od: `${2014 + i}-01-01`, do: `${2014 + i}-12-31`, ziarno: 20 + i }).surowy);
  const w = await bezKompresji(() => przygotujZgloszenie({ pliki, formularz: FORMULARZ, numer: NUMER, utworzono: DATA }));
  assert.equal(w.moznaZapisac, true, w.powod);
  const s = sprawdzJakSkrypt(w.zip);
  assert.deepEqual(s.bledy, []);
  assert.equal(s.wpisy.length, 15);
  assert.ok(s.wpisy.every((x) => x.metoda === 0));
  // Takiego ZIP-a narzędzie nie wysyła przez stronę (limit wysyłki, wysylka_za_duzy).
  assert.ok(w.zip.length > LIMIT_WYSYLKI, opisz(s, w.zip));
  t.diagnostic(`12 × 12 miesięcy bez kompresji: ${opisz(s, w.zip)}`);
});

test("sprawdzenie jak w skrypcie odrzuca ZIP z naruszeniem warunku", async () => {
  const w = await przygotujZgloszenie({
    pliki: [generuj({ od: "2025-06-01", do: "2025-06-03", ziarno: 2 }).surowy], formularz: {}, numer: NUMER, utworzono: DATA,
  });
  assert.deepEqual(sprawdzJakSkrypt(w.zip).bledy, []);
  const katalog = new DataView(w.zip.buffer, w.zip.byteOffset).getUint32(w.zip.length - 22 + 16, true);
  const zepsuj = (o, zapis) => {
    const kopia = w.zip.slice();
    zapis(new DataView(kopia.buffer), o);
    return sprawdzJakSkrypt(kopia).bledy;
  };
  assert.match(zepsuj(katalog + 10, (d, o) => d.setUint16(o, 12, true)).join(), /metoda 12/);
  assert.match(zepsuj(katalog + 8, (d, o) => d.setUint16(o, 8, true)).join(), /deskryptor/);
  assert.match(zepsuj(katalog + 5, (d, o) => d.setUint8(o, 3)).join(), /system 3/);
  assert.match(zepsuj(katalog + 24, (d, o) => d.setUint32(o, 1 << 30, true)).join(), /nagłówek lokalny różny|stosunek|64 KiB/);
  assert.match(zepsuj(w.zip.length - 22 + 10, (d, o) => d.setUint16(o, 1, true)).join(), /liczba wpisów 1|różna liczba/);
});
