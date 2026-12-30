#!/usr/bin/env node
// Generator danych syntetycznych w formacie pliku godzinowego z eLicznika Taurona.
//
// To jedyne źródło danych testowych w tym repozytorium. Dane nigdy nie powstają z prawdziwych
// plików. Kalendarz jest tu zaimplementowany osobno i prościej niż w app/lib, żeby testy
// narzędzia nie porównywały kodu z nim samym.
//
// Format pliku surowego, jak z eLicznika. Generator odtwarza nasze wyobrażenie o pliku, więc
// przy każdej cesze zaznaczamy, skąd ją znamy.
//
// Potwierdzone na prawdziwych plikach z eLicznika:
// - nagłówek z siedmioma kolumnami (NAGLOWEK_SUROWY), separator średnik, bez cudzysłowów;
//   numer płatnika: 8 cyfr; numer punktu poboru: „PPE:” i 18 cyfr, bez spacji;
// - sześć nazw serii, dokładnie w tym brzmieniu: „energia czynna pobrana netto”, „energia czynna
//   oddana netto”, „energia czynna pobrana”, „energia czynna oddana”, „energia bierna indukcyjna
//   pobrana” i „energia bierna pojemnościowa pobrana”, czyli z końcówką „pobrana” w obu seriach
//   energii biernej. Generator tworzy obie serie „netto” i na życzenie dowolne z czterech serii
//   dodatkowych (opcja dodatkowe, skrót bierna dla obu serii energii biernej);
// - w każdej godzinie „pobrana netto” = max(0, pobrana − oddana), a „oddana netto” = max(0,
//   oddana − pobrana) (sprawdzone liczbowo na raporcie za jeden dzień z zaznaczonymi wszystkimi polami);
// - serie stoją blokami w kolejności alfabetycznej nazw, wiersze serii rosnąco według czasu;
// - znacznik „RRRR-MM-DD GG:MM” oznacza koniec godziny w czasie lokalnym, północ to „00:00”
//   następnego dnia;
// - wartość z trzema miejscami po przecinku („2,141”, zero to „0,000”), kompletność „100,00”;
// - etykiety stref G13 i ich rozkład; w dni ustawowo wolne (Wigilia od 2025 r.) cała doba to
//   „Reszta dnia”;
// - etykieta strefy G11: „Cała doba” we wszystkich godzinach (jeden plik G11 za cały rok);
// - kodowanie ISO-8859-2 dla liter „ł” (bajt B3) i „ś” (bajt B6); koniec linii CRLF, także po
//   ostatnim wierszu;
// - doba zmiany czasu na zimowy: dwa wiersze „03:00” w każdej serii, jeden po drugim, między
//   „02:00” a „04:00” (widziane w latach 2023, 2024 i 2025); doba zmiany czasu na letni: jest
//   „02:00”, nie ma „03:00”.
//
// Założenia, niesprawdzone na prawdziwym pliku:
// - bajty pozostałych polskich liter: według normy ISO-8859-2;
// - etykiety stref G12 i G12w (generator ich nie zna i nie tworzy takich plików);
// - postać kompletności poniżej 100 (np. „87,50”);
// - która z dwóch godzin „03:00” jest pierwsza: przyjmujemy, że pierwszy wiersz w pliku to
//   godzina jeszcze w czasie letnim, a drugi już w zimowym;
// - profil wartości, także energii biernej: zmyślony, tylko format jest z eLicznika.
//
// Wyjście: ISO-8859-2 i CRLF, jak w eLiczniku (do testów także UTF-8, UTF-8 z BOM i LF).
//
// Profil jest prosty: w dzień oddanie, w nocy pobór, w każdej godzinie tylko jedno z nich
// niezerowe (bilans godzinowy). Wartość godziny zależy tylko od ziarna i od samej godziny,
// więc dwa pliki o zachodzących zakresach mają w części wspólnej te same wartości.
//
// Drugi rodzaj danych to arkusz XLSX (zapiszXlsx) i układ `enea-portal` (ukladEneaPortal,
// generujEneaPortal): zestawienie godzinowe z portalu operatora, jedna kolumna czasu i kolumny
// poboru i oddania po bilansowaniu. Układ znamy z jednego pliku za jeden miesiąc, zapisanego
// przez Excela, więc to też założenie: tytuł w scalonych komórkach A1:E1, dwa puste wiersze
// ze scaleniem, opis z numerem punktu poboru (numer w osobnej komórce, kolumna A pusta),
// nagłówek w wierszu 7, potem godziny jako tekst „RRRR-MM-DD GG:MM:SS” (znacznik to koniec
// godziny, północ to 00:00:00 następnego dnia, druga godzina 03:00:00 doby zmiany na czas
// zimowy z dopiskiem „ czasu zimowego”) i wiersz „Suma” z jedną liczbą. Wiersze 4 i 5 w arkuszu
// nie istnieją. Wartości są te same co w pliku z eLicznika z tego samego ziarna (kWh = Wh / 1000).
// Liczby w arkuszu mają postać, jaką zapisuje program: 17 cyfr znaczących bez zer na końcu, więc
// część z nich ma szum ostatnich cyfr (0,319 zapisane jako liczba z 17 cyframi znaczącymi).
// Takie ciągi powstają tylko w czasie działania, nie stoją w kodzie. Wartości „osminy” to
// wielokrotności 1/8 kWh, dokładne w zapisie dwójkowym, bez szumu: plik z nimi nie ma ciągów
// 12 i więcej cyfr (poza fikcyjnym PPE), więc może być źródłem do zapisania w innych programach.
// Warianty zapisu skoroszytu do testów czytnika (opcje zapiszXlsx): teksty wspólne, w komórce
// i jako wynik formuły, komórki bez adresu, przedrostek przestrzeni nazw, części bez stylów,
// BOM, CRLF, apostrofy, CDATA, komentarz XML, cele relacji bezwzględne i z „..”, typy relacji
// „Strict”, nazwy części wielkimi literami; w opisie skoroszytu: arkusz wykresu, arkusz ukryty
// i bardzo ukryty, ukryte kolumny, scalenia, formuły, style dat, system 1904 oraz metadane
// (autor, firma, ścieżka dysku, komentarz do komórki), które służą tylko do sprawdzenia, że
// nie wychodzą ze skoroszytu. Raport z eLicznika jako arkusz: generujElicznikJakoArkusz.
// Warianty samego ZIP-a (metoda 0, deskryptor danych, pola dodatkowe, ZIP64, kolejność wpisów,
// szyfrowanie, ucięty plik) składa test/pomoc/zip-warianty.mjs z części, które zapisał generator.

import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";

import { utworzZip } from "../app/lib/zip.js";

// Fikcyjne numery PPE z celowo błędną cyfrą kontrolną GS1 (poprawne byłyby 3 i 0), więc nie
// mogą należeć do żadnego punktu poboru. Fikcyjni płatnicy mają 8 cyfr jak w eLiczniku.
export const PPE_FIKCYJNE = ["590000000000000010", "590000000000000021"];
export const PLATNICY_FIKCYJNI = ["10000001", "10000002"];

export const NAGLOWEK_SUROWY =
  "Nr platnika;Nr punktu poboru energii;Rodzaj energii;Data i godzina;Strefa;Wartosc[kWh/kvar];Kompletnosc[%]";
export const NAGLOWEK_BEZ_NUMEROW = "Rodzaj energii;Data i godzina;Strefa;Wartosc[kWh/kvar];Kompletnosc[%]";

export const SERIA_ODDANIE = "energia czynna oddana netto";
export const SERIA_POBOR = "energia czynna pobrana netto";
// Serie energii biernej pod nazwami z pliku eLicznika (w formularzu raportu pola „Energia bierna
// indukcyjna” i „Energia bierna pojemnościowa”). W pliku serie stoją blokami w kolejności
// alfabetycznej nazw.
export const SERIE_BIERNE = ["energia bierna indukcyjna pobrana", "energia bierna pojemnościowa pobrana"];
// Serie energii czynnej bez zbilansowania (pola „Energia pobrana” i „Energia oddana”).
export const SERIA_POBRANA = "energia czynna pobrana";
export const SERIA_ODDANA = "energia czynna oddana";
// Cztery serie dodatkowe, w kolejności alfabetycznej nazw, jak stoją w pliku.
export const SERIE_DODATKOWE = [...SERIE_BIERNE, SERIA_ODDANA, SERIA_POBRANA];

const STREFA_PRZED = "Szczyt przedpołudniowy";
const STREFA_POPO = "Szczyt popołudniowy";
const STREFA_RESZTA = "Reszta dnia";
const STREFA_CALA_DOBA = "Cała doba"; // jedyna etykieta w pliku G11
const TARYFY = new Set(["G11", "G13"]);
// Oznaczenia stref w pliku z eLicznika (T1–T3) dla stref grup G11 i G13 z generatora.
const OZNACZENIA_T = { [STREFA_CALA_DOBA]: "T1", [STREFA_PRZED]: "T1", [STREFA_POPO]: "T2", [STREFA_RESZTA]: "T3" };

// --- Kalendarz -------------------------------------------------------------------------------

const przestepny = (rok) => (rok % 4 === 0 && rok % 100 !== 0) || rok % 400 === 0;

function dniMiesiaca(rok, miesiac) {
  if (miesiac === 2) return przestepny(rok) ? 29 : 28;
  return [4, 6, 9, 11].includes(miesiac) ? 30 : 31;
}

// Dzień tygodnia metodą Sakamoto: 0 = niedziela, 6 = sobota.
function dzienTygodnia(rok, miesiac, dzien) {
  const t = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
  const r = miesiac < 3 ? rok - 1 : rok;
  return (r + Math.floor(r / 4) - Math.floor(r / 100) + Math.floor(r / 400) + t[miesiac - 1] + dzien) % 7;
}

function ostatniaNiedziela(rok, miesiac) {
  const ostatni = dniMiesiaca(rok, miesiac);
  return ostatni - dzienTygodnia(rok, miesiac, ostatni);
}

function nastepnyDzien({ rok, miesiac, dzien }) {
  if (dzien < dniMiesiaca(rok, miesiac)) return { rok, miesiac, dzien: dzien + 1 };
  if (miesiac < 12) return { rok, miesiac: miesiac + 1, dzien: 1 };
  return { rok: rok + 1, miesiac: 1, dzien: 1 };
}

// Wielkanoc w kalendarzu gregoriańskim (algorytm Meeusa, Jonesa i Butchera).
function wielkanoc(rok) {
  const a = rok % 19;
  const b = Math.floor(rok / 100);
  const c = rok % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const miesiac = Math.floor((h + l - 7 * m + 114) / 31);
  const dzien = ((h + l - 7 * m + 114) % 31) + 1;
  return { rok, miesiac, dzien };
}

function przesun(data, dni) {
  let d = data;
  for (let i = 0; i < dni; i++) d = nastepnyDzien(d);
  return d;
}

const mmdd = ({ miesiac, dzien }) => `${String(miesiac).padStart(2, "0")}-${String(dzien).padStart(2, "0")}`;

// Dni ustawowo wolne od pracy. Wigilia jest dniem wolnym od 2025 r.
function swieta(rok) {
  const stale = ["01-01", "01-06", "05-01", "05-03", "08-15", "11-01", "11-11", "12-25", "12-26"];
  if (rok >= 2025) stale.push("12-24");
  const wn = wielkanoc(rok);
  const ruchome = [wn, przesun(wn, 1), przesun(wn, 49), przesun(wn, 60)].map(mmdd);
  return new Set([...stale, ...ruchome]);
}

// Godziny doby jako pary (godzina początku, wystąpienie). Zmiana czasu według reguły UE:
// ostatnia niedziela marca bez godziny 2:00–3:00, ostatnia niedziela października z dwiema.
function godzinyDoby(rok, miesiac, dzien) {
  const wynik = [];
  for (let start = 0; start < 24; start++) {
    if (miesiac === 3 && dzien === ostatniaNiedziela(rok, 3) && start === 2) continue;
    wynik.push({ start, wystapienie: 1 });
    if (miesiac === 10 && dzien === ostatniaNiedziela(rok, 10) && start === 2) {
      wynik.push({ start, wystapienie: 2 });
    }
  }
  return wynik;
}

const dwie = (n) => String(n).padStart(2, "0");

function znacznik(data, start) {
  const koniec = start + 1;
  const d = koniec === 24 ? nastepnyDzien(data) : data;
  return `${d.rok}-${dwie(d.miesiac)}-${dwie(d.dzien)} ${dwie(koniec % 24)}:00`;
}

function strefa(taryfa, data, start, wolne) {
  if (taryfa === "G11") return STREFA_CALA_DOBA;
  const dt = dzienTygodnia(data.rok, data.miesiac, data.dzien);
  if (dt === 0 || dt === 6 || wolne.has(mmdd(data))) return STREFA_RESZTA;
  if (start >= 7 && start < 13) return STREFA_PRZED;
  const lato = data.miesiac >= 4 && data.miesiac <= 9;
  const [od, doGodziny] = lato ? [19, 22] : [16, 21];
  if (start >= od && start < doGodziny) return STREFA_POPO;
  return STREFA_RESZTA;
}

function czytajDate(tekst, nazwa) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tekst ?? "");
  if (!m) throw new Error(`${nazwa}: oczekiwana data RRRR-MM-DD`);
  const data = { rok: +m[1], miesiac: +m[2], dzien: +m[3] };
  if (data.miesiac < 1 || data.miesiac > 12 || data.dzien < 1 || data.dzien > dniMiesiaca(data.rok, data.miesiac)) {
    throw new Error(`${nazwa}: nie ma takiego dnia`);
  }
  return data;
}

const porownajDaty = (a, b) => (a.rok - b.rok) * 10000 + (a.miesiac - b.miesiac) * 100 + (a.dzien - b.dzien);

// --- Wartości --------------------------------------------------------------------------------

// Skrót 32-bitowy z liczb całkowitych (mieszanie jak w murmur3), podstawa losowania.
function skrot(...liczby) {
  let h = 0x9e3779b9;
  for (const n of liczby) {
    let k = Math.imul(n | 0, 0xcc9e2d51);
    k = (k << 15) | (k >>> 17);
    h ^= Math.imul(k, 0x1b873593);
    h = (h << 13) | (h >>> 19);
    h = (Math.imul(h, 5) + 0xe6546b64) | 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

// Godziny początku dnia słonecznego i szczyt oddania w Wh, według miesiąca.
const SLONCE = [
  [8, 15, 900], [7, 16, 1500], [6, 17, 2600], [6, 19, 3400], [5, 20, 4000], [5, 20, 4300],
  [5, 20, 4200], [6, 19, 3800], [6, 18, 3000], [7, 16, 2000], [7, 15, 1100], [8, 15, 700],
];

function wartosciGodziny(ziarno, data, start, wystapienie) {
  const r1 = skrot(ziarno, data.rok, data.miesiac, data.dzien, start, wystapienie, 1);
  const r2 = skrot(ziarno, data.rok, data.miesiac, data.dzien, start, wystapienie, 2);
  const [wschod, zachod, szczyt] = SLONCE[data.miesiac - 1];
  const dzien = start >= wschod && start < zachod;
  if (dzien && r1 % 100 < 85) return { oddanie: 50 + (r2 % szczyt), pobor: 0 };
  if (dzien) return { oddanie: 0, pobor: 100 + (r2 % 1400) };
  return { oddanie: 0, pobor: 80 + (r2 % 900) };
}

// Wh jako tekst kWh z trzema miejscami po przecinku: 2141 -> "2,141".
const kwh = (wh) => `${Math.floor(wh / 1000)},${String(wh % 1000).padStart(3, "0")}`;

// --- Kodowanie -------------------------------------------------------------------------------

// Polskie litery (i twarda spacja) w ISO-8859-2; pozostałe znaki w plikach eLicznika są ASCII.
// Na prawdziwym pliku widzieliśmy tylko „ł” (B3) i „ś” (B6); reszta według normy.
const ISO_8859_2 = new Map(
  Object.entries({
    ą: 0xb1, ć: 0xe6, ę: 0xea, ł: 0xb3, ń: 0xf1, ó: 0xf3, ś: 0xb6, ź: 0xbc, ż: 0xbf,
    Ą: 0xa1, Ć: 0xc6, Ę: 0xca, Ł: 0xa3, Ń: 0xd1, Ó: 0xd3, Ś: 0xa6, Ź: 0xac, Ż: 0xaf,
    "\u00a0": 0xa0, // twarda spacja, do testów psucia pól
  }),
);

// Polskie litery w Windows-1250 (tu „ś” to bajt 9C, „ź” 9F, „Ś” 8C, „Ź” 8F; w ISO-8859-2 leżą gdzie
// indziej). Do testów rozpoznania kodowania plików jednobajtowych.
const WINDOWS_1250 = new Map(
  Object.entries({
    ą: 0xb9, ć: 0xe6, ę: 0xea, ł: 0xb3, ń: 0xf1, ó: 0xf3, ś: 0x9c, ź: 0x9f, ż: 0xbf,
    Ą: 0xa5, Ć: 0xc6, Ę: 0xca, Ł: 0xa3, Ń: 0xd1, Ó: 0xd3, Ś: 0x8c, Ź: 0x8f, Ż: 0xaf,
    "\u00a0": 0xa0,
  }),
);

function kodujJednobajtowo(tekst, mapa) {
  const wynik = new Uint8Array(tekst.length);
  for (let i = 0; i < tekst.length; i++) {
    const kod = tekst.charCodeAt(i);
    if (kod < 0x80) wynik[i] = kod;
    else if (mapa.has(tekst[i])) wynik[i] = mapa.get(tekst[i]);
    else throw new Error(`znak spoza obsługiwanej części kodowania: U+${kod.toString(16)}`);
  }
  return wynik;
}

function koduj(tekst, kodowanie) {
  if (kodowanie === "iso-8859-2") return kodujJednobajtowo(tekst, ISO_8859_2);
  if (kodowanie === "windows-1250") return kodujJednobajtowo(tekst, WINDOWS_1250);
  if (kodowanie === "utf-16") {
    // UTF-16 z BOM (mały koniec): plik, który narzędzie ma odrzucić.
    const wynik = new Uint8Array(2 + tekst.length * 2);
    wynik.set([0xff, 0xfe]);
    for (let i = 0; i < tekst.length; i++) {
      const kod = tekst.charCodeAt(i);
      wynik[2 + i * 2] = kod & 0xff;
      wynik[3 + i * 2] = kod >> 8;
    }
    return wynik;
  }
  const utf8 = new TextEncoder().encode(tekst);
  if (kodowanie === "utf-8") return utf8;
  if (kodowanie === "utf-8-bom") {
    const wynik = new Uint8Array(utf8.length + 3);
    wynik.set([0xef, 0xbb, 0xbf]);
    wynik.set(utf8, 3);
    return wynik;
  }
  throw new Error(`nieznane kodowanie: ${kodowanie}`);
}

// Tekst w wybranym kodowaniu: iso-8859-2, windows-1250, utf-8, utf-8-bom albo utf-16 (z BOM).
export const kodujTekst = koduj;

// --- Generowanie -----------------------------------------------------------------------------

const KOLUMNA = { seria: 2, znacznik: 3, strefa: 4, wartosc: 5, kompletnosc: 6 };
// Nazwy serii bloków (klucze obiektu `serie` w generuj).
const NAZWY_BLOKOW = {
  oddanie: SERIA_ODDANIE,
  pobor: SERIA_POBOR,
  oddana_brutto: SERIA_ODDANA,
  pobrana_brutto: SERIA_POBRANA,
  bierna_indukcyjna: SERIE_BIERNE[0],
  bierna_pojemnosciowa: SERIE_BIERNE[1],
};

/**
 * Tworzy plik godzinowy. Zwraca:
 * - surowy: bajty pliku w wariancie surowym (7 kolumn), kodowanie i koniec linii z opcji;
 * - bezNumerow: bajty wariantu bez dwóch pierwszych kolumn, UTF-8, LF, LF na końcu
 *   (postać, jaką ma dać narzędzie).
 *
 * Opcje: od, do (RRRR-MM-DD, włącznie), taryfa ("G11" | "G13"), ziarno, ppe (18 cyfr; pusty tekst
 * daje pustą kolumnę), platnik (pusty tekst daje pustą kolumnę),
 * kodowanie, koniecLinii, zmianaTaryfy {od, taryfa}, obetnijPoczatek, obetnijKoniec (liczba
 * godzin), dodatkowe (lista nazw spośród SERIE_DODATKOWE), bierna (skrót: dwie serie energii biernej).
 * bezNetto (true): plik bez obu bloków „netto”, tylko z seriami dodatkowymi; wymaga obu serii bez
 * zbilansowania w `dodatkowe`. W psuciu nie ma wtedy serii `oddanie` i `pobor`, więc serię trzeba podać.
 * Bloki serii stoją w pliku w kolejności alfabetycznej nazw.
 * Psucie: niepelne [{znacznik, kompletnosc}], luka {znacznik, godzin}, powtorz {znacznik,
 * seria, wartoscWh}, odwrocPare (true), drugiPpe (true albo numer), ppeWStrefie {znacznik,
 * seria}, podmien [{znacznik, seria, pole, tekst}].
 * Znacznik w opcjach wskazuje pierwszy wiersz o tym znaczniku w danej serii.
 */
export function generuj(opcje = {}) {
  const {
    taryfa = "G13",
    ziarno = 1,
    ppe = PPE_FIKCYJNE[0],
    platnik = PLATNICY_FIKCYJNI[0],
    kodowanie = "iso-8859-2",
    koniecLinii = "\r\n",
    obetnijPoczatek = 0,
    obetnijKoniec = 0,
  } = opcje;
  const od = czytajDate(opcje.od, "od");
  const doDnia = czytajDate(opcje.do, "do");
  if (porownajDaty(od, doDnia) > 0) throw new Error("od jest późniejsze niż do");
  // Kolumna PPE w eLiczniku ma postać "PPE:" i 18 cyfr; opcja `ppe` podaje same cyfry, a pusty
  // tekst daje pustą kolumnę (plik, w którym klient sam wyczyścił numer).
  const kolumnaPpe = ppe === "" ? "" : `PPE:${ppe}`;
  const dodatkowe = new Set([...(opcje.bierna ? SERIE_BIERNE : []), ...(opcje.dodatkowe ?? [])]);
  for (const nazwa of dodatkowe) {
    if (!SERIE_DODATKOWE.includes(nazwa)) throw new Error(`nieznana seria dodatkowa: ${nazwa}`);
  }
  const bezNetto = opcje.bezNetto === true;
  if (bezNetto && !(dodatkowe.has(SERIA_ODDANA) && dodatkowe.has(SERIA_POBRANA))) {
    throw new Error(`bezNetto wymaga obu serii dodatkowych: ${SERIA_ODDANA}, ${SERIA_POBRANA}`);
  }
  const zmiana = opcje.zmianaTaryfy ? { ...opcje.zmianaTaryfy, od: czytajDate(opcje.zmianaTaryfy.od, "zmianaTaryfy.od") } : null;
  for (const t of [taryfa, zmiana?.taryfa].filter(Boolean)) {
    if (!TARYFY.has(t)) throw new Error(`nieznana taryfa: ${t} (generator zna G11 i G13)`);
  }

  // Lista godzin z wartościami.
  let godziny = [];
  const wolneWRoku = new Map();
  for (let data = od; porownajDaty(data, doDnia) <= 0; data = nastepnyDzien(data)) {
    if (!wolneWRoku.has(data.rok)) wolneWRoku.set(data.rok, swieta(data.rok));
    const taryfaDnia = zmiana && porownajDaty(data, zmiana.od) >= 0 ? zmiana.taryfa : taryfa;
    for (const { start, wystapienie } of godzinyDoby(data.rok, data.miesiac, data.dzien)) {
      godziny.push({
        znacznik: znacznik(data, start),
        strefa: strefa(taryfaDnia, data, start, wolneWRoku.get(data.rok)),
        ...wartosciGodziny(ziarno, data, start, wystapienie),
        bierna: skrot(ziarno, data.rok, data.miesiac, data.dzien, start, wystapienie, 3) % 400,
        // Ilość, o którą serie bez zbilansowania są większe od serii „netto” w obu kierunkach naraz.
        wspolna: skrot(ziarno, data.rok, data.miesiac, data.dzien, start, wystapienie, 4) % 300,
        kompletnosc: "100,00",
      });
    }
  }
  // Obcięcie większe niż liczba godzin daje pustą listę (ujemny koniec liczyłby się od końca).
  godziny = godziny.slice(obetnijPoczatek, Math.max(0, godziny.length - obetnijKoniec));

  if (opcje.luka) {
    const i = godziny.findIndex((g) => g.znacznik === opcje.luka.znacznik);
    if (i < 0) throw new Error(`luka: brak znacznika ${opcje.luka.znacznik}`);
    godziny.splice(i, opcje.luka.godzin);
  }
  for (const { znacznik: z, kompletnosc = "75,00" } of opcje.niepelne ?? []) {
    const g = godziny.find((x) => x.znacznik === z);
    if (!g) throw new Error(`niepelne: brak znacznika ${z}`);
    g.kompletnosc = kompletnosc;
  }

  // Wiersze w serii: [płatnik, PPE, seria, znacznik, strefa, wartość, kompletność].
  const serie = {
    oddanie: godziny.map((g) => [platnik, kolumnaPpe, SERIA_ODDANIE, g.znacznik, g.strefa, kwh(g.oddanie), g.kompletnosc]),
    pobor: godziny.map((g) => [platnik, kolumnaPpe, SERIA_POBOR, g.znacznik, g.strefa, kwh(g.pobor), g.kompletnosc]),
  };
  // Serie dodatkowe: energia bierna ma własny zmyślony profil; „pobrana” i „oddana” bez zbilansowania
  // to serie „netto” powiększone o wspólną ilość, więc po zbilansowaniu wychodzą serie „netto”.
  SERIE_BIERNE.forEach((nazwa, i) => {
    if (dodatkowe.has(nazwa)) {
      serie[i === 0 ? "bierna_indukcyjna" : "bierna_pojemnosciowa"] =
        godziny.map((g) => [platnik, kolumnaPpe, nazwa, g.znacznik, g.strefa, kwh((g.bierna * (i + 1)) % 500), g.kompletnosc]);
    }
  });
  if (dodatkowe.has(SERIA_ODDANA)) {
    serie.oddana_brutto = godziny.map((g) => [platnik, kolumnaPpe, SERIA_ODDANA, g.znacznik, g.strefa, kwh(g.oddanie + g.wspolna), g.kompletnosc]);
  }
  if (dodatkowe.has(SERIA_POBRANA)) {
    serie.pobrana_brutto = godziny.map((g) => [platnik, kolumnaPpe, SERIA_POBRANA, g.znacznik, g.strefa, kwh(g.pobor + g.wspolna), g.kompletnosc]);
  }

  if (bezNetto) {
    delete serie.oddanie;
    delete serie.pobor;
  }

  const znajdz = (nazwaSerii, z) => {
    if (!Object.hasOwn(serie, nazwaSerii)) throw new Error(`nieznana seria: ${nazwaSerii}`);
    const s = serie[nazwaSerii];
    const i = s.findIndex((w) => w[KOLUMNA.znacznik] === z);
    if (i < 0) throw new Error(`brak znacznika ${z} w serii ${nazwaSerii}`);
    return { s, i };
  };

  if (opcje.odwrocPare) {
    for (const s of bezNetto ? [serie.oddana_brutto, serie.pobrana_brutto] : [serie.oddanie, serie.pobor]) {
      for (let i = 0; i + 1 < s.length; i++) {
        if (s[i][KOLUMNA.znacznik] === s[i + 1][KOLUMNA.znacznik]) {
          [s[i], s[i + 1]] = [s[i + 1], s[i]];
          i++;
        }
      }
    }
  }
  if (opcje.powtorz) {
    const { znacznik: z, seria = "pobor", wartoscWh } = opcje.powtorz;
    const { s, i } = znajdz(seria, z);
    const kopia = [...s[i]];
    if (wartoscWh !== undefined) kopia[KOLUMNA.wartosc] = kwh(wartoscWh);
    s.splice(i + 1, 0, kopia);
  }
  if (opcje.ppeWStrefie) {
    const { s, i } = znajdz(opcje.ppeWStrefie.seria ?? "pobor", opcje.ppeWStrefie.znacznik);
    s[i][KOLUMNA.strefa] = kolumnaPpe;
  }
  for (const { znacznik: z, seria = "pobor", pole, tekst } of opcje.podmien ?? []) {
    if (!Object.hasOwn(KOLUMNA, pole)) throw new Error(`podmien: nieznane pole ${pole}`);
    const { s, i } = znajdz(seria, z);
    s[i][KOLUMNA[pole]] = tekst;
  }

  // Bloki serii w kolejności alfabetycznej oryginalnych nazw (nazwa w wierszu może być podmieniona
  // przez psucie, a blok zostaje na swoim miejscu).
  const wiersze = Object.entries(serie)
    .sort(([a], [b]) => (NAZWY_BLOKOW[a] < NAZWY_BLOKOW[b] ? -1 : NAZWY_BLOKOW[a] > NAZWY_BLOKOW[b] ? 1 : 0))
    .flatMap(([, blok]) => blok);
  if (opcje.drugiPpe) {
    const drugi = opcje.drugiPpe === true ? PPE_FIKCYJNE[1] : opcje.drugiPpe;
    for (let i = Math.floor(wiersze.length / 2); i < wiersze.length; i++) wiersze[i][1] = `PPE:${drugi}`;
  }

  const surowyTekst = [NAGLOWEK_SUROWY, ...wiersze.map((w) => w.join(";"))].join(koniecLinii) + koniecLinii;
  const tekstBezNumerow = [NAGLOWEK_BEZ_NUMEROW, ...wiersze.map((w) => w.slice(2).join(";"))].join("\n") + "\n";
  return {
    surowy: koduj(surowyTekst, kodowanie),
    bezNumerow: new TextEncoder().encode(tekstBezNumerow),
  };
}

// --- Arkusz XLSX -----------------------------------------------------------------------------

const NS_ARKUSZ = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_RELACJE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
// Wariant „Strict” formatu: te same elementy pod innymi adresami przestrzeni nazw i typów relacji.
const NS_ARKUSZ_STRICT = "http://purl.oclc.org/ooxml/spreadsheetml/main";
const NS_RELACJE_STRICT = "http://purl.oclc.org/ooxml/officeDocument/relationships";
const TYP_WLASCIWOSCI = "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties";
const NS_WLASCIWOSCI = "http://schemas.openxmlformats.org/package/2006/metadata/core-properties";
const NS_WLASCIWOSCI_ROZSZERZONE = "http://schemas.openxmlformats.org/officeDocument/2006/extended-properties";
const NS_RELACJE_PAKIETU = "http://schemas.openxmlformats.org/package/2006/relationships";
const NS_TYPY = "http://schemas.openxmlformats.org/package/2006/content-types";
const DEKLARACJA_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const TYPY_TRESCI = {
  skoroszyt: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml",
  arkusz: "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml",
  teksty: "application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml",
  style: "application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml",
  wykres: "application/vnd.openxmlformats-officedocument.spreadsheetml.chartsheet+xml",
  komentarze: "application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml",
  wlasciwosci: "application/vnd.openxmlformats-package.core-properties+xml",
  wlasciwosciRozszerzone: "application/vnd.openxmlformats-officedocument.extended-properties+xml",
};

const ucieknijTekst = (t) => t.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

// Litery kolumny arkusza: 1 -> A, 26 -> Z, 27 -> AA.
function literyKolumny(numer) {
  let litery = "";
  for (let n = numer; n > 0; n = Math.floor((n - 1) / 26)) litery = String.fromCharCode(65 + ((n - 1) % 26)) + litery;
  return litery;
}

// Składanie elementów XML z opcjami zapisu: przedrostek przestrzeni nazw, atrybuty w apostrofach,
// tekst w sekcjach CDATA, koniec linii CRLF.
function skladXml({ przedrostek, apostrofy, cdata, crlf, nsArkusz = NS_ARKUSZ }) {
  const pre = przedrostek ? `${przedrostek}:` : "";
  const atr = (pary) =>
    pary
      .filter(([, wartosc]) => wartosc !== undefined)
      .map(([nazwa, wartosc]) => {
        const tekst = ucieknijTekst(String(wartosc));
        return apostrofy ? ` ${nazwa}='${tekst.replaceAll("'", "&apos;")}'` : ` ${nazwa}="${tekst.replaceAll('"', "&quot;")}"`;
      })
      .join("");
  // Element bez dzieci (dzieci === undefined) jest zapisany jako pusty znacznik samodomykający.
  const el = (nazwa, atrybuty = [], dzieci) =>
    dzieci === undefined ? `<${pre}${nazwa}${atr(atrybuty)}/>` : `<${pre}${nazwa}${atr(atrybuty)}>${dzieci}</${pre}${nazwa}>`;
  const tekst = (t) => (cdata && t !== "" && !t.includes("]]>") ? `<![CDATA[${t}]]>` : ucieknijTekst(t));
  const korzen = (nazwa, atrybuty, dzieci) =>
    el(nazwa, [[przedrostek ? `xmlns:${przedrostek}` : "xmlns", nsArkusz], ...atrybuty], dzieci);
  // nl: po deklaracji XML; sep: między elementami (tylko w wariancie CRLF, poza nim zapis zwarty).
  return { el, tekst, korzen, nl: crlf ? "\r\n" : "\n", sep: crlf ? "\r\n" : "" };
}

// Zawartość <si> albo <is>: tekst, albo tekst z kilku fragmentów formatowania (<r>), a po nim
// zapis fonetyczny (<rPh>).
function trescTekstu(f, { tekst, fonetyka }) {
  const t = (txt) => f.el("t", /^\s|\s$|\n/.test(txt) ? [["xml:space", "preserve"]] : [], f.tekst(txt));
  const glowna = Array.isArray(tekst) ? tekst.map((x) => f.el("r", [], t(x))).join("") : t(tekst);
  return glowna + (fonetyka === undefined ? "" : f.el("rPh", [["sb", 0], ["eb", 1]], t(fonetyka)));
}

const tekstJakoCiag = (tekst) => (Array.isArray(tekst) ? tekst.join("") : tekst);

function wierszeArkusza(f, arkusz, o, liczbaStyli, teksty) {
  const elementy = [];
  let poprzedni = 0;
  let maxKolumna = 1;
  let maxWiersz = 1;
  for (const w of arkusz.wiersze) {
    const numer = w.numer ?? poprzedni + 1;
    if (!Number.isInteger(numer) || numer <= poprzedni) throw new Error(`numer wiersza ${numer} nie rośnie`);
    // Bez adresów wiersz jest następnym po poprzednim, więc luki trzeba zapisać pustymi wierszami.
    if (!o.adresy) for (let n = poprzedni + 1; n < numer; n++) elementy.push(f.el("row"));
    poprzedni = numer;
    const komorki = [];
    let kolumna = 0;
    for (const k of w.komorki) {
      const numerKolumny = k.kolumna ?? kolumna + 1;
      if (!Number.isInteger(numerKolumny) || numerKolumny <= kolumna) throw new Error(`wiersz ${numer}: kolumny muszą rosnąć`);
      if (!o.adresy) for (let n = kolumna + 1; n < numerKolumny; n++) komorki.push(f.el("c"));
      kolumna = numerKolumny;
      maxKolumna = Math.max(maxKolumna, numerKolumny);
      maxWiersz = Math.max(maxWiersz, numer);
      if (k.styl !== undefined && (o.bezStylow || !Number.isInteger(k.styl) || k.styl < 0 || k.styl > liczbaStyli)) {
        throw new Error(`styl ${k.styl} poza listą stylów skoroszytu`);
      }
      const adres = o.adresy ? [["r", `${literyKolumny(numerKolumny)}${numer}`]] : [];
      const styl = k.styl === undefined ? [] : [["s", k.styl]];
      const formula = k.formula === undefined ? "" : f.el("f", [], f.tekst(k.formula));
      if (k.tekst !== undefined) {
        if (o.teksty === "wspolne" && k.formula === undefined) {
          komorki.push(f.el("c", [...adres, ...styl, ["t", "s"]], f.el("v", [], teksty.numer(k))));
        } else if (o.teksty === "inline" && k.formula === undefined) {
          komorki.push(f.el("c", [...adres, ...styl, ["t", "inlineStr"]], f.el("is", [], trescTekstu(f, k))));
        } else {
          komorki.push(f.el("c", [...adres, ...styl, ["t", "str"]], formula + f.el("v", [], f.tekst(tekstJakoCiag(k.tekst)))));
        }
      } else if (k.liczba !== undefined) {
        komorki.push(f.el("c", [...adres, ...styl], formula + f.el("v", [], f.tekst(String(k.liczba)))));
      } else if (k.pusty === true) {
        komorki.push(f.el("c", [...adres, ...styl]));
      } else {
        throw new Error(`wiersz ${numer}: komórka bez wartości (tekst, liczba albo pusty)`);
      }
    }
    elementy.push(f.el("row", o.adresy ? [["r", numer]] : [], komorki.join("")));
  }
  return { tekst: elementy.join(f.sep), maxKolumna, maxWiersz };
}

/**
 * Zapisuje skoroszyt XLSX (ZIP z częściami XML, własnym zip.js) jako bajty.
 *
 * Opis skoroszytu:
 *   { arkusze: [{ nazwa, ukryty?: true | "bardzo", wykres?: true, scalenia?: ["A1:E1"],
 *       ukryteKolumny?: [4], komentarze?: [{ adres, autor, tekst }],
 *       wiersze: [{ numer?, komorki: [...] }] }],
 *     style?: [{ numFmtId, kod? }], system1904?: true,
 *     metadane?: { autor?, ostatniModyfikowal?, firma? }, sciezkaDysku?: "..." }
 * Komórka: { kolumna?, tekst | liczba | pusty: true, styl?, formula?, fonetyka? }. Tekst to ciąg
 * albo tablica fragmentów formatowania; liczba to tekst zapisany w <v> dokładnie tak, jak
 * podano (także z szumem, np. wynik toPrecision(17)). Styl to numer od 1 z listy `style`
 * (0 to styl domyślny). Numer wiersza i kolumny bez podania jest następnym po poprzednim.
 * Arkusz z `wykres: true` to arkusz wykresu (chartsheet): nie ma wierszy. `ukryty: true` daje
 * stan hidden, `"bardzo"` stan veryHidden. `metadane` dodaje docProps/core.xml i docProps/app.xml
 * (autor, ostatni zmieniający, firma), `sciezkaDysku` rozszerzenie programu ze ścieżką pliku
 * w skoroszycie, `komentarze` część z komentarzami do komórek. Bez tych trzech opcji skoroszyt nie
 * ma żadnych metadanych.
 *
 * Opcje zapisu (warianty, jakie zapisują różne programy):
 *   teksty: "wspolne" (domyślnie, części sharedStrings) | "inline" (inlineStr, bez tekstów
 *     wspólnych) | "str" (t="str", jak wynik formuły);
 *   adresy: false pomija atrybut r w wierszach i komórkach (luki wypełnia pustymi elementami);
 *   przedrostek: np. "x" daje elementy x:worksheet, x:c itd. w częściach arkusza, skoroszytu,
 *     tekstów wspólnych i stylów;
 *   bezStylow: bez części xl/styles.xml; bom: UTF-8 z BOM we wszystkich częściach XML;
 *   crlf: koniec linii CRLF po deklaracji i między wierszami; apostrofy: atrybuty w apostrofach;
 *   cdata: tekst w sekcjach CDATA; komentarz: komentarz XML przed elementem głównym;
 *   relacje: "wzgledne" (domyślnie) | "bezwzgledne" („/xl/worksheets/sheet1.xml”) | "z-kropkami"
 *     (cele z dwiema kropkami, np. „../xl/worksheets/sheet1.xml”);
 *   strict: true zapisuje typy relacji i przestrzenie nazw jak w wariancie „Strict”;
 *   nazwyCzesci: "wielkie" zapisuje nazwy części w ZIP-ie wielkimi literami (cele relacji bez
 *     zmian).
 * Warianty samego ZIP-a (metoda 0, deskryptor danych, pola dodatkowe, kolejność wpisów,
 * komentarz) nie są tu zapisywane.
 */
export async function zapiszXlsx(skoroszyt, opcje = {}) {
  const o = {
    teksty: "wspolne", adresy: true, przedrostek: "", bezStylow: false, bom: false, crlf: false, apostrofy: false, cdata: false,
    komentarz: false, relacje: "wzgledne", strict: false, nazwyCzesci: "zwykle", ...opcje,
  };
  if (!["wspolne", "inline", "str"].includes(o.teksty)) throw new Error(`opcja teksty: ${o.teksty}`);
  if (!["wzgledne", "bezwzgledne", "z-kropkami"].includes(o.relacje)) throw new Error(`opcja relacje: ${o.relacje}`);
  if (!["zwykle", "wielkie"].includes(o.nazwyCzesci)) throw new Error(`opcja nazwyCzesci: ${o.nazwyCzesci}`);
  if (o.przedrostek !== "" && !/^[A-Za-z_][\w-]*$/.test(o.przedrostek)) throw new Error("opcja przedrostek: nazwa przestrzeni nazw");
  const { arkusze } = skoroszyt;
  if (!Array.isArray(arkusze) || arkusze.length === 0) throw new Error("skoroszyt bez arkuszy");
  for (const a of arkusze) {
    if (typeof a.nazwa !== "string" || a.nazwa === "" || a.nazwa.length > 31 || /[[\]:*?/\\]/.test(a.nazwa)) {
      throw new Error("nazwa arkusza: od 1 do 31 znaków, bez []:*?/\\");
    }
    if (a.wykres === true && (a.wiersze?.length || a.scalenia?.length || a.ukryteKolumny?.length || a.komentarze?.length)) {
      throw new Error("wykres: arkusz wykresu nie ma wierszy, scaleń, ukrytych kolumn ani komentarzy");
    }
    for (const k of a.ukryteKolumny ?? []) if (!Number.isInteger(k) || k < 1) throw new Error("ukryteKolumny: numery kolumn od 1");
  }
  const style = o.bezStylow ? [] : (skoroszyt.style ?? []);
  const nsArkusz = o.strict ? NS_ARKUSZ_STRICT : NS_ARKUSZ;
  const nsRelacje = o.strict ? NS_RELACJE_STRICT : NS_RELACJE;
  const f = skladXml({ ...o, nsArkusz });
  const plaski = skladXml({ ...o, przedrostek: "", nsArkusz });
  const nl = f.nl;
  const naglowek = (opisKomentarza) => DEKLARACJA_XML + nl + (o.komentarz ? `<!-- ${opisKomentarza} -->${nl}` : "");

  // Cel relacji: ścieżka części (od korzenia pakietu) zapisana tak, jak chce opcja `relacje`,
  // z punktu widzenia katalogu części, której relacje opisujemy ("" to korzeń pakietu).
  const cel = (sciezka, katalogZrodla) => {
    if (o.relacje === "bezwzgledne") return `/${sciezka}`;
    const katalog = katalogZrodla === "" ? [] : katalogZrodla.replace(/\/$/, "").split("/");
    if (o.relacje === "z-kropkami") return katalog.length === 0 ? `xl/../${sciezka}` : `${"../".repeat(katalog.length)}${sciezka}`;
    const czlony = sciezka.split("/");
    let wspolne = 0;
    while (wspolne < katalog.length && wspolne < czlony.length - 1 && katalog[wspolne] === czlony[wspolne]) wspolne++;
    return `${"../".repeat(katalog.length - wspolne)}${czlony.slice(wspolne).join("/")}`;
  };

  // Teksty wspólne: każdy różny tekst raz, w kolejności pierwszego użycia.
  const wspolne = new Map();
  let uzycia = 0;
  const teksty = {
    numer(komorka) {
      const klucz = JSON.stringify([komorka.tekst, komorka.fonetyka ?? null]);
      if (!wspolne.has(klucz)) wspolne.set(klucz, { indeks: wspolne.size, komorka });
      uzycia++;
      return String(wspolne.get(klucz).indeks);
    },
  };

  const sciezkaArkusza = (a, i) => (a.wykres === true ? `xl/chartsheets/sheet${i + 1}.xml` : `xl/worksheets/sheet${i + 1}.xml`);
  let liczbaKomentarzy = 0;
  const czesciArkuszy = arkusze.map((a, i) => {
    if (a.wykres === true) {
      return { sciezka: sciezkaArkusza(a, i), xml: naglowek("wykres") + f.korzen("chartsheet", [], f.el("sheetViews", [], f.el("sheetView", [["workbookViewId", 0]]))) };
    }
    const { tekst: wiersze, maxKolumna, maxWiersz } = wierszeArkusza(f, a, o, style.length, teksty);
    const scalenia = a.scalenia ?? [];
    const ukryte = [...new Set(a.ukryteKolumny ?? [])].sort((x, y) => x - y);
    const dzieci = [
      f.el("dimension", [["ref", `A1:${literyKolumny(maxKolumna)}${maxWiersz}`]]),
      f.el("sheetFormatPr", [["defaultRowHeight", 15]]),
      ...(ukryte.length
        ? [f.el("cols", [], ukryte.map((k) => f.el("col", [["min", k], ["max", k], ["width", 9], ["customWidth", 1], ["hidden", 1]])).join(""))]
        : []),
      f.el("sheetData", [], f.sep + wiersze + (wiersze ? f.sep : "")),
      ...(scalenia.length ? [f.el("mergeCells", [["count", scalenia.length]], scalenia.map((r) => f.el("mergeCell", [["ref", r]])).join(""))] : []),
    ];
    const komentarze = a.komentarze ?? [];
    const numerKomentarzy = komentarze.length ? ++liczbaKomentarzy : 0;
    return { sciezka: sciezkaArkusza(a, i), xml: naglowek("arkusz") + f.korzen("worksheet", [], dzieci.join(f.sep)), komentarze, numerKomentarzy };
  });

  const maTeksty = o.teksty === "wspolne";
  const maStyle = !o.bezStylow;
  const relacje = arkusze.map((a, i) => ({ typ: a.wykres === true ? "chartsheet" : "worksheet", sciezka: sciezkaArkusza(a, i) }));
  if (maTeksty) relacje.push({ typ: "sharedStrings", sciezka: "xl/sharedStrings.xml" });
  if (maStyle) relacje.push({ typ: "styles", sciezka: "xl/styles.xml" });

  const stanArkusza = (a) => (a.ukryty === "bardzo" ? "veryHidden" : a.ukryty ? "hidden" : undefined);
  // Ścieżka pliku na dysku autora: tak zapisuje ją Excel w rozszerzeniu skoroszytu.
  const sciezkaDysku = skoroszyt.sciezkaDysku === undefined
    ? ""
    : '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="x15">' +
      `<x15ac:absPath xmlns:x15ac="http://schemas.microsoft.com/office/spreadsheetml/2010/11/ac" url="${ucieknijTekst(skoroszyt.sciezkaDysku).replaceAll('"', "&quot;")}"/>` +
      "</mc:Choice></mc:AlternateContent>";
  const xmlSkoroszytu =
    naglowek("skoroszyt") +
    f.korzen(
      "workbook",
      [["xmlns:r", nsRelacje]],
      (skoroszyt.system1904 ? f.el("workbookPr", [["date1904", 1]]) : "") +
        sciezkaDysku +
        f.el(
          "sheets",
          [],
          arkusze.map((a, i) => f.el("sheet", [["name", a.nazwa], ["sheetId", i + 1], ["state", stanArkusza(a)], ["r:id", `rId${i + 1}`]])).join(""),
        ),
    );

  const xmlRelacji = (lista, katalogZrodla) =>
    DEKLARACJA_XML + nl +
    plaski.el(
      "Relationships",
      [["xmlns", NS_RELACJE_PAKIETU]],
      lista.map((r, i) => plaski.el("Relationship", [["Id", `rId${i + 1}`], ["Type", r.typPelny ?? `${nsRelacje}/${r.typ}`], ["Target", cel(r.sciezka, katalogZrodla)]])).join(""),
    );
  const xmlRelacjiSkoroszytu = xmlRelacji(relacje, "xl/");

  const metadane = skoroszyt.metadane;
  const relacjePakietu = [{ typ: "officeDocument", sciezka: "xl/workbook.xml" }];
  if (metadane) {
    relacjePakietu.push({ typPelny: TYP_WLASCIWOSCI, sciezka: "docProps/core.xml" });
    relacjePakietu.push({ typ: "extended-properties", sciezka: "docProps/app.xml" });
  }
  const xmlRelacjiPakietu = xmlRelacji(relacjePakietu, "");

  const nadpisania = [
    ["/xl/workbook.xml", TYPY_TRESCI.skoroszyt],
    ...arkusze.map((a, i) => [`/${sciezkaArkusza(a, i)}`, a.wykres === true ? TYPY_TRESCI.wykres : TYPY_TRESCI.arkusz]),
    ...(maTeksty ? [["/xl/sharedStrings.xml", TYPY_TRESCI.teksty]] : []),
    ...(maStyle ? [["/xl/styles.xml", TYPY_TRESCI.style]] : []),
    ...(metadane ? [["/docProps/core.xml", TYPY_TRESCI.wlasciwosci], ["/docProps/app.xml", TYPY_TRESCI.wlasciwosciRozszerzone]] : []),
    ...czesciArkuszy.filter((c) => c.numerKomentarzy).map((c) => [`/xl/comments${c.numerKomentarzy}.xml`, TYPY_TRESCI.komentarze]),
  ];
  const xmlTypow =
    DEKLARACJA_XML + nl +
    plaski.el(
      "Types",
      [["xmlns", NS_TYPY]],
      plaski.el("Default", [["Extension", "rels"], ["ContentType", "application/vnd.openxmlformats-package.relationships+xml"]]) +
        plaski.el("Default", [["Extension", "xml"], ["ContentType", "application/xml"]]) +
        nadpisania.map(([czesc, typ]) => plaski.el("Override", [["PartName", czesc], ["ContentType", typ]])).join(""),
    );

  const xmlTekstow = () =>
    naglowek("teksty wspólne") +
    f.korzen(
      "sst",
      [["count", uzycia], ["uniqueCount", wspolne.size]],
      [...wspolne.values()].map(({ komorka }) => f.el("si", [], trescTekstu(f, komorka))).join(""),
    );

  const xmlStylow = () => {
    const wlasne = style.filter((s) => s.kod !== undefined);
    const formaty = wlasne.length ? f.el("numFmts", [["count", wlasne.length]], wlasne.map((s) => f.el("numFmt", [["numFmtId", s.numFmtId], ["formatCode", s.kod]])).join("")) : "";
    const xf = (s) => f.el("xf", [["numFmtId", s?.numFmtId ?? 0], ["fontId", 0], ["fillId", 0], ["borderId", 0], ["xfId", 0], ...(s ? [["applyNumberFormat", 1]] : [])]);
    return (
      naglowek("style") +
      f.korzen(
        "styleSheet",
        [],
        formaty +
          f.el("fonts", [["count", 1]], f.el("font", [], f.el("sz", [["val", 11]]) + f.el("name", [["val", "Calibri"]]))) +
          f.el("fills", [["count", 2]], f.el("fill", [], f.el("patternFill", [["patternType", "none"]])) + f.el("fill", [], f.el("patternFill", [["patternType", "gray125"]]))) +
          f.el("borders", [["count", 1]], f.el("border", [], f.el("left") + f.el("right") + f.el("top") + f.el("bottom") + f.el("diagonal"))) +
          f.el("cellStyleXfs", [["count", 1]], f.el("xf", [["numFmtId", 0], ["fontId", 0], ["fillId", 0], ["borderId", 0]])) +
          f.el("cellXfs", [["count", style.length + 1]], [undefined, ...style].map(xf).join("")) +
          f.el("cellStyles", [["count", 1]], f.el("cellStyle", [["name", "Normal"], ["xfId", 0], ["builtinId", 0]])),
      )
    );
  };

  // Metadane dokumentu (docProps): autor, ostatni zmieniający i firma, jak zapisują je programy.
  const wlasc = (nazwa, tekst) => (tekst === undefined ? "" : `<${nazwa}>${ucieknijTekst(tekst)}</${nazwa}>`);
  const xmlWlasciwosci = () =>
    DEKLARACJA_XML + nl +
    `<cp:coreProperties xmlns:cp="${NS_WLASCIWOSCI}" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ` +
    'xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    wlasc("dc:creator", metadane.autor) + wlasc("cp:lastModifiedBy", metadane.ostatniModyfikowal) +
    '<dcterms:created xsi:type="dcterms:W3CDTF">2026-11-27T10:00:00Z</dcterms:created></cp:coreProperties>';
  const xmlWlasciwosciRozszerzonych = () =>
    DEKLARACJA_XML + nl + `<Properties xmlns="${NS_WLASCIWOSCI_ROZSZERZONE}"><Application>Generator</Application>${wlasc("Company", metadane.firma)}</Properties>`;

  const xmlKomentarzy = (komentarze) => {
    const autorzy = [...new Set(komentarze.map((k) => k.autor))];
    return (
      naglowek("komentarze") +
      f.korzen(
        "comments",
        [],
        f.el("authors", [], autorzy.map((x) => f.el("author", [], f.tekst(x))).join("")) +
          f.el(
            "commentList",
            [],
            komentarze
              .map((k) => f.el("comment", [["ref", k.adres], ["authorId", autorzy.indexOf(k.autor)]], f.el("text", [], f.el("r", [], f.el("t", [], f.tekst(k.tekst))))))
              .join(""),
          ),
      )
    );
  };

  const czesci = [
    ["[Content_Types].xml", xmlTypow],
    ["_rels/.rels", xmlRelacjiPakietu],
    ["xl/workbook.xml", xmlSkoroszytu],
    ["xl/_rels/workbook.xml.rels", xmlRelacjiSkoroszytu],
    ...czesciArkuszy.map((c) => [c.sciezka, c.xml]),
    ...(maTeksty ? [["xl/sharedStrings.xml", xmlTekstow()]] : []),
    ...(maStyle ? [["xl/styles.xml", xmlStylow()]] : []),
    ...(metadane ? [["docProps/core.xml", xmlWlasciwosci()], ["docProps/app.xml", xmlWlasciwosciRozszerzonych()]] : []),
    ...czesciArkuszy.filter((c) => c.numerKomentarzy).flatMap((c) => [
      [`xl/comments${c.numerKomentarzy}.xml`, xmlKomentarzy(c.komentarze)],
      [
        c.sciezka.replace(/^xl\/worksheets\/(.*)$/, "xl/worksheets/_rels/$1.rels"),
        xmlRelacji([{ typ: "comments", sciezka: `xl/comments${c.numerKomentarzy}.xml` }], "xl/worksheets/"),
      ],
    ]),
  ];
  const kodujCzesc = (xml) => {
    const bajty = new TextEncoder().encode(xml);
    if (!o.bom) return bajty;
    const zBom = new Uint8Array(bajty.length + 3);
    zBom.set([0xef, 0xbb, 0xbf]);
    zBom.set(bajty, 3);
    return zBom;
  };
  const nazwaCzesci = (nazwa) => (o.nazwyCzesci === "wielkie" ? nazwa.toUpperCase() : nazwa);
  return utworzZip(czesci.map(([nazwa, xml]) => ({ nazwa: nazwaCzesci(nazwa), bajty: kodujCzesc(xml) })), { zKatalogami: true });
}

/**
 * Raport godzinowy z eLicznika zapisany jako arkusz: nagłówek w pierwszym wierszu, każda komórka
 * tekstem (tak, jak plik CSV otwarty w programie z kolumnami tekstowymi). Opcje pliku jak
 * w `generuj`, `wariant`: "surowy" (7 kolumn) albo "bez_numerow" (5 kolumn), `zapis`: opcje
 * zapisu skoroszytu.
 */
export async function generujElicznikJakoArkusz(opcje = {}, { wariant = "surowy", zapis = {} } = {}) {
  if (!["surowy", "bez_numerow"].includes(wariant)) throw new Error("wariant: surowy albo bez_numerow");
  const plik = generuj({ ...opcje, kodowanie: "utf-8", koniecLinii: "\n" });
  const tekst = new TextDecoder().decode(wariant === "surowy" ? plik.surowy : plik.bezNumerow);
  const wiersze = tekst.split("\n").slice(0, -1).map((linia) => ({ komorki: linia.split(";").map((t, i) => ({ kolumna: i + 1, tekst: t })) }));
  return zapiszXlsx({ arkusze: [{ nazwa: "Raport", wiersze }] }, zapis);
}

// --- Układ enea-portal -----------------------------------------------------------------------

const NAGLOWKI_ENEA = {
  pobor: (bilansowanie) => `Energia czynna pobrana (1.8.0) ${bilansowanie}`,
  oddanie: (bilansowanie) => `Energia czynna oddana (2.8.0) ${bilansowanie}`,
};

// Liczba zapisana tak, jak zapisuje ją arkusz: 17 cyfr znaczących, bez zer na końcu, poniżej 0,01
// z wykładnikiem. Wartość jest ta sama, ale część liczb dostaje szum ostatnich cyfr.
function liczbaZSzumem(x) {
  if (x === 0) return "0";
  const bezZer = (t) => t.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  if (x < 0.01) {
    const [mantysa, wykladnik] = x.toExponential(16).split("e");
    return `${bezZer(mantysa)}E${wykladnik}`;
  }
  return bezZer(x.toPrecision(17));
}

/**
 * Opis arkusza w układzie `enea-portal` i dane, z których powstał.
 * Opcje: od, do (domyślnie cały X 2026), ziarno, ppe (fikcyjny numer w opisie), kolumny
 * (["pobor", "oddanie"], także jedna z nich), wartosci ("szum": liczby z szumem zapisu; "osminy":
 * wielokrotności 1/8 kWh, bez szumu), opis (false pomija wiersz 6), suma (false pomija wiersz
 * „Suma”), przedBilansowaniem (nagłówki „przed bilansowaniem”), tytul, opisTekst, nazwaArkusza,
 * ppe2 (drugi numer w dodatkowym wierszu opisu 5, nad wierszem 6), krokMinut (60 albo 15: dane co
 * 15 minut mają znaczniki co kwadrans), godzin (tylko pierwsze n godzin), bezOddania (funkcja
 * indeksu wiersza: true usuwa wartość oddania z tego wiersza, w arkuszu komórka nie istnieje).
 * Zwraca: skoroszyt (opis dla zapiszXlsx), csv (wiersze jako tablice pól, przecinek dziesiętny,
 * bez wierszy 4 i 5), dane (godziny z wartościami w Wh i w ósemkach kWh).
 */
export function ukladEneaPortal(opcje = {}) {
  const {
    od: odTekst = "2026-10-01", do: doTekst = "2026-10-31", ziarno = 1, ppe = PPE_FIKCYJNE[0],
    kolumny = ["pobor", "oddanie"], wartosci = "szum", opis = true, suma = true, przedBilansowaniem = false,
    tytul = "Dane godzinowe energii elektrycznej", opisTekst = "Numer punktu poboru (PPE):", nazwaArkusza = "Dane",
    ppe2 = null, krokMinut = 60, godzin = null, bezOddania = null,
  } = opcje;
  if (![15, 60].includes(krokMinut)) throw new Error("krokMinut: 15 albo 60");
  if (!Array.isArray(kolumny) || kolumny.length < 1 || kolumny.length > 2 || new Set(kolumny).size !== kolumny.length || !kolumny.every((k) => Object.hasOwn(NAGLOWKI_ENEA, k))) {
    throw new Error("kolumny: jedna albo dwie różne spośród pobor i oddanie");
  }
  if (!["szum", "osminy"].includes(wartosci)) throw new Error(`wartosci: szum albo osminy, podano ${wartosci}`);
  const od = czytajDate(odTekst, "od");
  const doDnia = czytajDate(doTekst, "do");
  if (porownajDaty(od, doDnia) > 0) throw new Error("od jest późniejsze niż do");

  let godziny = [];
  for (let dzien = od; porownajDaty(dzien, doDnia) <= 0; dzien = nastepnyDzien(dzien)) {
    for (const { start, wystapienie } of godzinyDoby(dzien.rok, dzien.miesiac, dzien.dzien)) {
      const w = wartosciGodziny(ziarno, dzien, start, wystapienie);
      const dopisek = wystapienie === 2 ? " czasu zimowego" : "";
      const baza = {
        pobor_wh: w.pobor, oddanie_wh: w.oddanie,
        pobor_osmin: Math.round(w.pobor / 125), oddanie_osmin: Math.round(w.oddanie / 125),
      };
      if (krokMinut === 60) {
        godziny.push({ znacznik: `${znacznik(dzien, start)}:00${dopisek}`, ...baza });
      } else {
        // Dane co kwadrans: znacznik to koniec kwadransa, wartość godziny dzieli się na cztery.
        for (let q = 1; q <= 4; q++) {
          const koniec = q * 15;
          const tekst = koniec === 60
            ? `${znacznik(dzien, start)}:00`
            : `${dzien.rok}-${dwie(dzien.miesiac)}-${dwie(dzien.dzien)} ${dwie(start)}:${dwie(koniec)}:00`;
          godziny.push({
            znacznik: tekst + dopisek,
            pobor_wh: Math.round(baza.pobor_wh / 4), oddanie_wh: Math.round(baza.oddanie_wh / 4),
            pobor_osmin: Math.round(baza.pobor_osmin / 4), oddanie_osmin: Math.round(baza.oddanie_osmin / 4),
          });
        }
      }
    }
  }
  if (godzin !== null) godziny = godziny.slice(0, godzin);

  const bilansowanie = przedBilansowaniem ? "przed bilansowaniem" : "po bilansowaniu";
  const naglowki = ["Dzień", ...kolumny.map((k) => NAGLOWKI_ENEA[k](bilansowanie))];
  const osminy = wartosci === "osminy";
  const wartoscArkusza = (g, k) => (osminy ? String(g[`${k}_osmin`] / 8) : liczbaZSzumem(g[`${k}_wh`] / 1000));
  const wartoscCsv = (g, k) => (osminy ? String(g[`${k}_osmin`] / 8).replace(".", ",") : kwh(g[`${k}_wh`]));
  const razem = godziny.reduce((s, g) => s + g[`${kolumny[0]}_${osminy ? "osmin" : "wh"}`], 0);
  const sumaArkusza = osminy ? String(razem / 8) : liczbaZSzumem(razem / 1000);
  const sumaCsv = osminy ? sumaArkusza.replace(".", ",") : kwh(razem);

  // Numery wierszy jak w próbce: 1 tytuł, 2 i 3 puste ze scaleniem, 6 opis, 7 nagłówek, dane od 8.
  // Dodatkowy opis z drugim numerem stoi w wierszu 5 (w próbce wiersze 4 i 5 nie istnieją).
  const brakWartosci = (i, k) => k === "oddanie" && bezOddania !== null && bezOddania(i);
  const wiersze = [
    { numer: 1, komorki: [{ kolumna: 1, tekst: tytul }] },
    { numer: 2, komorki: [{ kolumna: 1, tekst: "" }] },
    { numer: 3, komorki: [{ kolumna: 1, tekst: "" }] },
    ...(opis && ppe2 !== null ? [{ numer: 5, komorki: [{ kolumna: 2, tekst: opisTekst }, { kolumna: 3, tekst: ppe2 }] }] : []),
    ...(opis ? [{ numer: 6, komorki: [{ kolumna: 2, tekst: opisTekst }, { kolumna: 3, tekst: ppe }] }] : []),
    { numer: 7, komorki: naglowki.map((tekst, i) => ({ kolumna: i + 1, tekst })) },
    ...godziny.map((g, i) => ({
      numer: 8 + i,
      komorki: [
        { kolumna: 1, tekst: g.znacznik },
        ...kolumny.flatMap((k, j) => (brakWartosci(i, k) ? [] : [{ kolumna: 2 + j, liczba: wartoscArkusza(g, k) }])),
      ],
    })),
    ...(suma ? [{ numer: 8 + godziny.length, komorki: [{ kolumna: 1, tekst: "Suma" }, { kolumna: 2, liczba: sumaArkusza }] }] : []),
  ];
  const csv = [
    [tytul], [], [],
    ...(opis && ppe2 !== null ? [["", opisTekst, ppe2]] : []),
    ...(opis ? [["", opisTekst, ppe]] : []),
    naglowki,
    ...godziny.map((g, i) => [g.znacznik, ...kolumny.map((k) => (brakWartosci(i, k) ? "" : wartoscCsv(g, k)))]),
    ...(suma ? [["Suma", sumaCsv]] : []),
  ];
  return {
    skoroszyt: { arkusze: [{ nazwa: nazwaArkusza, wiersze, scalenia: ["A1:E1", "A2:E2", "A3:E3"] }] },
    csv,
    dane: godziny,
  };
}

const poleCsv = (t) => (/[;"\r\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t);

/**
 * Układ `enea-portal` jako gotowe bajty: xlsx (skoroszyt), csv (te same wiersze, średnik,
 * UTF-8 i LF, jeśli nie podano `kodowanie` i `koniecLinii`) i dane. Opcje układu jak w
 * ukladEneaPortal, opcje zapisu skoroszytu w `zapis` (jak w zapiszXlsx).
 */
export async function generujEneaPortal(opcje = {}) {
  const { kodowanie = "utf-8", koniecLinii = "\n", zapis = {} } = opcje;
  const uklad = ukladEneaPortal(opcje);
  const tekstCsv = uklad.csv.map((pola) => pola.map(poleCsv).join(";") + koniecLinii).join("");
  return {
    xlsx: await zapiszXlsx(uklad.skoroszyt, zapis),
    csv: koduj(tekstCsv, kodowanie),
    dane: uklad.dane,
  };
}

// --- Wspólne: lista godzin z wartościami ------------------------------------------------------

// Godziny od `od` do `do` (włącznie) z wartościami w Wh: znacznik końca godziny w postaci z
// pliku Taurona, strefa G13 i para (pobór, oddanie). Służy plikom układów rozpoznanych.
function listaGodzin({ od, do: doTekst, ziarno = 1, taryfa = "G13" }) {
  const dzien0 = czytajDate(od, "od");
  const dzien1 = czytajDate(doTekst, "do");
  if (porownajDaty(dzien0, dzien1) > 0) throw new Error("od jest późniejsze niż do");
  const godziny = [];
  const wolne = new Map();
  for (let dzien = dzien0; porownajDaty(dzien, dzien1) <= 0; dzien = nastepnyDzien(dzien)) {
    if (!wolne.has(dzien.rok)) wolne.set(dzien.rok, swieta(dzien.rok));
    for (const { start, wystapienie } of godzinyDoby(dzien.rok, dzien.miesiac, dzien.dzien)) {
      godziny.push({
        dzien, start, wystapienie,
        znacznik: znacznik(dzien, start),
        strefa: strefa(taryfa, dzien, start, wolne.get(dzien.rok)),
        ...wartosciGodziny(ziarno, dzien, start, wystapienie),
      });
    }
  }
  return godziny;
}

const dzienTekst = ({ rok, miesiac, dzien }) => `${rok}-${dwie(miesiac)}-${dwie(dzien)}`;

// --- Plik z eBOK PGE (układ pge-ebok) ----------------------------------------------------------

// Układ znamy z jednego pliku za jeden miesiąc (X 2026), z doby 25-godzinnej: nagłówek
// „KodPP;DataOdczytu;Kierunek;H01…H24” bez średnika po H24, kod punktu poboru o 18 znakach, data
// jako RRRRMMDD, trzy kierunki na dobę (pobrana, oddana, zbilansowana), wartości bez zera
// wiodącego, CRLF, same znaki ASCII, zawsze 24 kolumny godzin, także w dobie 25-godzinnej. Pobór
// i oddanie są przed bilansowaniem godzinowym, więc w jednej godzinie mogą być oba niezerowe;
// seria zbilansowana ma same zera. Dokładny zapis nazw kierunków („En. czynna pobrana”) jest
// założeniem: narzędzie porównuje je po usunięciu odstępów i kropek.
export const KIERUNKI_PGE = {
  pobrana: "En. czynna pobrana",
  oddana: "En. czynna oddana",
  zbilansowana: "En. czynna zbilansowana",
};

// Wh jako kWh z trzema miejscami po przecinku i bez zera wiodącego: 177 -> ",177", 2141 -> "2,141",
// zero to „0”.
function kwhPge(wh) {
  if (wh === 0) return "0";
  const tekst = kwh(wh);
  return tekst.startsWith("0,") ? tekst.slice(1) : tekst;
}

// Kod punktu w trzech zapisach: zwykły (18 cyfr z numeru), wykładniczy (tak pokazuje numer
// 18-cyfrowy arkusz po otwarciu pliku) i stara postać „PL…” (nie pasuje do GS1).
function kodPunktu(ppe, zapis, numer) {
  if (zapis === "zwykly") return ppe;
  if (zapis === "wykladniczy") return `${ppe[0]},${ppe[1]}E+${ppe.length - 1}`;
  if (zapis === "stary") return `PLTESTOWY${String(numer + 1).padStart(3, "0")}`;
  throw new Error(`kodZapis: zwykly, wykladniczy albo stary, podano ${zapis}`);
}

/**
 * Plik z eBOK PGE. Opcje: od, do (domyślnie cały X 2026), ziarno, kody (lista numerów punktu
 * poboru; przy kilku kolejne części okresu mają kolejne kody), kodZapis ("zwykly", "wykladniczy"
 * albo "stary"), kierunki (domyślnie wszystkie trzy, w kolejności pobrana, oddana, zbilansowana),
 * wartosci ("zera": wszystkie wartości to „0”), srednikNaKoncu (średnik po ostatniej kolumnie
 * każdego wiersza, także nagłówka), dodatkowaKolumna (nazwa kolumny za H24, np. "H25"),
 * kierunekNieznany (jeden wiersz z kierunkiem „En. bierna”), kodowanie i koniecLinii (domyślnie
 * utf-8 i CRLF). Psucie: bezWierszy [{dzien, kierunek}], powtorz [{dzien, kierunek, podmien:
 * {H05: tekst}}] (kopia wiersza tuż pod oryginałem; podmien zmienia pola kopii).
 * Zwraca bajty, tekst, nagłówek i dane (dzień RRRR-MM-DD, kierunek, wartości jako tekst z pliku).
 */
export function generujPgeEbok(opcje = {}) {
  const {
    od = "2026-10-01", do: doTekst = "2026-10-31", ziarno = 1, kody = [PPE_FIKCYJNE[0]], kodZapis = "zwykly",
    kierunki = ["pobrana", "oddana", "zbilansowana"], wartosci = "profil", srednikNaKoncu = false,
    dodatkowaKolumna = null, kierunekNieznany = false, kodowanie = "utf-8", koniecLinii = "\r\n",
    bezWierszy = [], powtorz = [],
  } = opcje;
  if (!Array.isArray(kody) || kody.length < 1) throw new Error("kody: co najmniej jeden numer");
  if (!["profil", "zera"].includes(wartosci)) throw new Error("wartosci: profil albo zera");
  for (const k of kierunki) if (!Object.hasOwn(KIERUNKI_PGE, k)) throw new Error(`nieznany kierunek: ${k}`);
  const godziny = listaGodzin({ od, do: doTekst, ziarno });
  const dni = [];
  for (const g of godziny) {
    const klucz = dzienTekst(g.dzien);
    if (!dni.length || dni.at(-1).klucz !== klucz) dni.push({ klucz, dzien: g.dzien, godziny: [] });
    dni.at(-1).godziny.push(g);
  }
  const kolumny = Array.from({ length: 24 }, (_, i) => `H${dwie(i + 1)}`);
  const koniec = srednikNaKoncu ? ";" : "";
  const naglowek = ["KodPP", "DataOdczytu", "Kierunek", ...kolumny, ...(dodatkowaKolumna ? [dodatkowaKolumna] : [])];
  const wiersze = [];
  const dane = [];
  dni.forEach((d, nr) => {
    const numerKodu = Math.floor((nr * kody.length) / dni.length);
    const kod = kodPunktu(kody[numerKodu], kodZapis, numerKodu);
    // 24 miejsca: w dobie 25-godzinnej pierwsze 24 godziny, w dobie 23-godzinnej ostatnie puste.
    const wartosciKierunku = (kierunek) =>
      Array.from({ length: 24 }, (_, i) => {
        const g = d.godziny[i];
        if (!g) return "";
        if (wartosci === "zera" || kierunek === "zbilansowana") return "0";
        return kwhPge(kierunek === "pobrana" ? g.pobor : g.oddanie);
      });
    const dzienZwarty = d.klucz.replaceAll("-", "");
    const dodatkowa = dodatkowaKolumna ? [""] : [];
    for (const kierunek of kierunki) {
      if (bezWierszy.some((b) => b.dzien === d.klucz && b.kierunek === kierunek)) continue;
      const pola = [kod, dzienZwarty, KIERUNKI_PGE[kierunek], ...wartosciKierunku(kierunek), ...dodatkowa];
      wiersze.push(pola);
      dane.push({ dzien: d.klucz, kierunek, wartosci: pola.slice(3, 27) });
      for (const p of powtorz.filter((x) => x.dzien === d.klucz && x.kierunek === kierunek)) {
        const kopia = [...pola];
        for (const [kol, tekst] of Object.entries(p.podmien ?? {})) {
          const i = naglowek.indexOf(kol);
          if (i < 0) throw new Error(`powtorz: brak kolumny ${kol}`);
          kopia[i] = tekst;
        }
        wiersze.push(kopia);
      }
    }
    if (kierunekNieznany && nr === 0) wiersze.push([kod, dzienZwarty, "En. bierna", ...wartosciKierunku("oddana"), ...dodatkowa]);
  });
  const tekst = [naglowek, ...wiersze].map((w) => w.join(";") + koniec + koniecLinii).join("");
  return { bajty: koduj(tekst, kodowanie), tekst, naglowek, dane };
}

/** Nazwa pliku, jaką nadaje eBOK: zawiera numer punktu poboru (do testów, że nazwy nie ma w zgłoszeniu). */
export const nazwaPlikuPge = (ppe = PPE_FIKCYJNE[0]) => `${ppe}_raport.csv`;

// --- Plik z przycisku „Pobierz dane” w eLiczniku (układ elicznik-dane) ----------------------------

const RODZAJE_ELICZNIK_DANE = { pobrana: "pobrana po zbilansowaniu [kWh]", oddana: "oddana po zbilansowaniu [kWh]" };

/**
 * Plik z przycisku „Pobierz dane” w eLiczniku: nagłówek „Data;Strefa;Wartość;Rodzaj;Status”,
 * jeden wiersz na godzinę i rodzaj energii. Znacznik to koniec godziny: godzina 1–24, `24:00`
 * kończy ostatnią godzinę tej samej doby, doba 25-godzinna ma `3:00` dwa razy. W pliku nie ma
 * numeru punktu poboru ani płatnika. Domyślnie (postać „uproszczona”) wiersz kończy się samym
 * średnikiem (pusta kolumna techniczna). Postać „surowa” odtwarza prawdziwy plik z eLicznika:
 * nagłówek `Data; Strefa; Wartość ;Rodzaj;Status;`, status ` licznik`, wiersz kończy się średnikiem
 * i spacją, końce linii LF, bez BOM, a ostatnia linia pliku to sama spacja (bez końca linii).
 * Strefa i wartości są zmyślone.
 * Opcje: od, do (domyślnie X 2026), ziarno, taryfa ("G13" albo "G11": strefa „Cała doba”),
 * oznaczenia ("nazwy", domyślnie: strefa to nazwa jak w raporcie godzinowym; "T": strefa to
 * T1, T2, T3, jak w pliku z eLicznika: G11 daje samo T1, G13 trzy oznaczenia w kolejności
 * szczytu przedpołudniowego, popołudniowego i reszty dnia, a taryfa "G12" dwa, T1 w godzinach
 * 6–12 i 15–21 oraz T2 w pozostałych; "G12" tylko z oznaczeniami "T"),
 * godzinaDwie (godzina GG zamiast G), kolejnosc ("bloki": najpierw cała seria pobrana, potem
 * oddana; "czas": obie obok siebie w każdej godzinie), srednikNaKoncu (domyślnie true; w postaci
 * surowej zawsze jest średnik i spacja), postac ("uproszczona" domyślnie albo "surowa"), zmianaTaryfy
 * ({ od: "RRRR-MM-DD", taryfa }: od tej doby strefy są z innej grupy),
 * kodowanie i koniecLinii (domyślnie utf-8 i LF).
 */
export function generujElicznikDane(opcje = {}) {
  const {
    od = "2026-10-01", do: doTekst = "2026-10-31", ziarno = 1, taryfa = "G13", godzinaDwie = false,
    kolejnosc = "bloki", srednikNaKoncu = true, kodowanie = "utf-8", koniecLinii = "\n", oznaczenia = "nazwy", postac = "uproszczona",
  } = opcje;
  if (!["uproszczona", "surowa"].includes(postac)) throw new Error("postac: uproszczona albo surowa");
  const surowa = postac === "surowa";
  if (!["bloki", "czas"].includes(kolejnosc)) throw new Error("kolejnosc: bloki albo czas");
  if (!["nazwy", "T"].includes(oznaczenia)) throw new Error("oznaczenia: nazwy albo T");
  if (taryfa === "G12" && oznaczenia !== "T") throw new Error("taryfa G12 tylko z oznaczeniami T");
  if (!TARYFY.has(taryfa) && taryfa !== "G12") throw new Error(`nieznana taryfa: ${taryfa} (generator zna G11, G12 i G13)`);
  // Zmiana grupy w trakcie danych: od doby `zmiana.od` strefy są z grupy `zmiana.taryfa`.
  const zmiana = opcje.zmianaTaryfy ?? null;
  if (zmiana && zmiana.taryfa === "G12" && oznaczenia !== "T") throw new Error("taryfa G12 tylko z oznaczeniami T");
  const lista = listaGodzin({ od, do: doTekst, ziarno, taryfa: "G13" });
  // Strefa godziny według grupy z jej doby; oznaczenia T1–T3 z pliku eLicznika zamiast nazw stref. Wartości i godziny bez zmian.
  const godziny = lista.map((g) => {
    const grupa = zmiana && dzienTekst(g.dzien) >= zmiana.od ? zmiana.taryfa : taryfa;
    if (grupa === "G12") return { ...g, strefa: (g.start >= 6 && g.start < 13) || (g.start >= 15 && g.start < 22) ? "T1" : "T2" };
    const nazwa = grupa === "G11" ? STREFA_CALA_DOBA : g.strefa;
    return { ...g, strefa: oznaczenia === "T" ? OZNACZENIA_T[nazwa] : nazwa };
  });
  const koniec = srednikNaKoncu || surowa ? ";" : "";
  const koniecWiersza = surowa ? "; " : koniec;
  const dataGodzina = (g) => {
    const h = g.start + 1;
    return `${dzienTekst(g.dzien)} ${godzinaDwie ? dwie(h) : String(h)}:00`;
  };
  const wiersz = (g, rodzaj) => [dataGodzina(g), g.strefa, kwh(rodzaj === "pobrana" ? g.pobor : g.oddanie), RODZAJE_ELICZNIK_DANE[rodzaj], surowa ? " licznik" : "Poprawny"];
  const wiersze =
    kolejnosc === "bloki"
      ? [...godziny.map((g) => wiersz(g, "pobrana")), ...godziny.map((g) => wiersz(g, "oddana"))]
      : godziny.flatMap((g) => [wiersz(g, "pobrana"), wiersz(g, "oddana")]);
  const naglowek = surowa ? ["Data", " Strefa", " Wartość ", "Rodzaj", "Status"] : ["Data", "Strefa", "Wartość", "Rodzaj", "Status"];
  const tekst = [naglowek, ...wiersze].map((w, i) => w.join(";") + (i === 0 ? koniec : koniecWiersza) + koniecLinii).join("") + (surowa ? " " : "");
  return { bajty: koduj(tekst, kodowanie), tekst, naglowek, dane: godziny };
}

// --- Tabela tekstowa (CSV) --------------------------------------------------------------------

const poleTabeli = (tekst, separator, zawsze) =>
  zawsze || tekst.includes(separator) || /["\r\n]/.test(tekst) ? `"${tekst.replaceAll('"', '""')}"` : tekst;

/**
 * Tekst pliku z tabelą: wiersze opisu nad tabelą, nagłówek, wiersze danych, wiersz z sumą pod
 * tabelą. Opcje: opis (wiersze jako tablice pól), naglowki (null: tabela bez nagłówka), wiersze,
 * suma (tablica pól albo null), separator (";" domyślnie, "," albo tabulator), koncowySeparator
 * (false, "wszystkie": separator na końcu nagłówka i wierszy danych, albo "dane": tylko
 * w wierszach danych), cudzyslow ("wg_potrzeby" albo "zawsze"), koniecLinii ("\n" domyślnie;
 * koniec linii jest też po ostatnim wierszu). Pole ma cudzysłowy, gdy zawiera separator,
 * cudzysłów albo koniec linii.
 */
export function tekstTabeli(opcje = {}) {
  const {
    opis = [], naglowki = null, wiersze = [], suma = null, separator = ";",
    koncowySeparator = false, cudzyslow = "wg_potrzeby", koniecLinii = "\n",
  } = opcje;
  const zawsze = cudzyslow === "zawsze";
  const linia = (pola, koniec) => pola.map((p) => poleTabeli(p, separator, zawsze)).join(separator) + (koniec ? separator : "") + koniecLinii;
  const wszystkie = koncowySeparator === "wszystkie";
  const wDanych = koncowySeparator === "wszystkie" || koncowySeparator === "dane";
  return [
    ...opis.map((w) => linia(w, false)),
    ...(naglowki ? [linia(naglowki, wszystkie)] : []),
    ...wiersze.map((w) => linia(w, wDanych)),
    ...(suma ? [linia(suma, false)] : []),
  ].join("");
}

/** Bajty pliku z tabelą: opcje jak w tekstTabeli oraz `kodowanie` (jak w kodujTekst, domyślnie utf-8). */
export function generujTabele(opcje = {}) {
  return koduj(tekstTabeli(opcje), opcje.kodowanie ?? "utf-8");
}

/**
 * Układ pliku od nieznanego operatora: tabela z datą i godziną, poborem i oddaniem w kWh.
 * Opcje: od, do (domyślnie dwie doby października 2026), ziarno, postac ("kolumnowy": pobór
 * i oddanie w osobnych kolumnach; "dlugi": kolumna rodzaju energii i jedna kolumna wartości;
 * "doba": jedna doba w wierszu, 24 kolumny godzin z sumą poboru i oddania), osobnaGodzina (data i godzina w dwóch
 * kolumnach), strefa (dodatkowa kolumna ze strefą), jednostka ("kWh" albo "Wh": zapis liczb
 * i nawias w nagłówku), naglowki (nadpisanie nazw: czas, data, godzina, pobor, oddanie, rodzaj,
 * wartosc, strefa), dodatkowe ([{nazwa, wartosc: (godzina) => tekst}]). Zwraca naglowki,
 * wiersze (tablice pól) i dane (godziny z wartościami w Wh). Wiersze opisu i sumy dokłada
 * wywołujący w tekstTabeli.
 */
export function ukladNieznany(opcje = {}) {
  const {
    od = "2026-10-01", do: doTekst = "2026-10-02", ziarno = 1, postac = "kolumnowy", osobnaGodzina = false,
    strefa: zeStrefa = false, jednostka = "kWh", naglowki: nadpisane = {}, dodatkowe = [],
  } = opcje;
  if (!["kolumnowy", "dlugi", "doba"].includes(postac)) throw new Error("postac: kolumnowy, dlugi albo doba");
  if (!["kWh", "Wh"].includes(jednostka)) throw new Error("jednostka: kWh albo Wh");
  const godziny = listaGodzin({ od, do: doTekst, ziarno });
  const liczba = (wh) => (jednostka === "kWh" ? kwh(wh) : String(wh));
  const n = {
    czas: "Data i godzina", data: "Data", godzina: "Godzina", pobor: `Pobór [${jednostka}]`, oddanie: `Oddanie [${jednostka}]`,
    rodzaj: "Rodzaj energii", wartosc: `Wartość [${jednostka}]`, strefa: "Strefa", ...nadpisane,
  };
  const czas = (g) => (osobnaGodzina ? [dzienTekst(g.dzien), g.znacznik.slice(11)] : [g.znacznik]);
  const czasNaglowki = osobnaGodzina ? [n.data, n.godzina] : [n.czas];

  if (postac === "doba") {
    const dni = [];
    for (const g of godziny) {
      const klucz = dzienTekst(g.dzien);
      if (!dni.length || dni.at(-1).klucz !== klucz) dni.push({ klucz, godziny: [] });
      dni.at(-1).godziny.push(g);
    }
    const kolumny = Array.from({ length: 24 }, (_, i) => `H${dwie(i + 1)}`);
    return {
      naglowki: [n.data, ...kolumny],
      wiersze: dni.map((d) => [d.klucz, ...Array.from({ length: 24 }, (_, i) => (d.godziny[i] ? liczba(d.godziny[i].pobor + d.godziny[i].oddanie) : ""))]),
      dane: godziny,
    };
  }
  const dod = (g) => dodatkowe.map((d) => d.wartosc(g));
  const dodNaglowki = dodatkowe.map((d) => d.nazwa);
  const strefaNaglowek = zeStrefa ? [n.strefa] : [];
  const strefaWartosc = (g) => (zeStrefa ? [g.strefa] : []);
  if (postac === "dlugi") {
    // Dwa wiersze na godzinę, pobór i oddanie jeden pod drugim.
    const wiersze = godziny.flatMap((g) => [
      [...czas(g), "Energia pobrana", liczba(g.pobor), ...strefaWartosc(g), ...dod(g)],
      [...czas(g), "Energia oddana", liczba(g.oddanie), ...strefaWartosc(g), ...dod(g)],
    ]);
    return { naglowki: [...czasNaglowki, n.rodzaj, n.wartosc, ...strefaNaglowek, ...dodNaglowki], wiersze, dane: godziny };
  }
  return {
    naglowki: [...czasNaglowki, n.pobor, n.oddanie, ...strefaNaglowek, ...dodNaglowki],
    wiersze: godziny.map((g) => [...czas(g), liczba(g.pobor), liczba(g.oddanie), ...strefaWartosc(g), ...dod(g)]),
    dane: godziny,
  };
}

// Przykłady komórek w każdej postaci daty, godziny i liczby, które rozpoznaje tryb ogólny:
// do testów rodzajów kolumn. Każda lista to wartości jednej postaci.
export const PRZYKLADY_CZASU = {
  data_iso: ["2026-10-01", "2026-10-02"],
  data_kropki: ["01.10.2026", "02.10.2026"],
  data_zwarta: ["2026-10-01", "2026-10-02"].map((d) => d.replaceAll("-", "")),
  data_myslniki: ["01-10-2026", "02-10-2026"],
  data_ukosniki: ["01/10/2026", "02/10/2026"],
  data_ukosniki_rok: ["2026/10/01", "2026/10/02"],
  data_godzina: ["2026-10-01 01:00", "2026-10-01 02:00"],
  data_godzina_sekundy: ["2026-10-01 01:00:00", "2026-10-01 02:00:00"],
  data_godzina_t: ["2026-10-01T01:00", "2026-10-01T02:00:00Z"],
  data_godzina_przesuniecie: ["2026-10-01 01:00:00+02:00", "2026-10-01 02:00:00+02:00"],
  data_godzina_bez_zera: ["2026-10-01 1:00", "2026-10-01 24:00"],
  data_godzina_dopisek: ["2026-10-25 03:00:00", "2026-10-25 03:00:00 czasu zimowego"],
  godzina: ["01:00", "02:00", "23:00"],
  godzina_sekundy: ["01:00:00", "02:00:00"],
  godzina_bez_zera: ["1:00", "24:00"],
  przedzial: ["00:00-01:00", "01:00-02:00"],
};
export const PRZYKLADY_LICZB = {
  przecinek: ["0,319", "12,5", "1234,567"],
  kropka: ["0.319", "12.5", "1234.567"],
  calkowite: ["0", "12", "123456789"],
  bez_zera: [",177", "-,848", ",5"],
  ujemne: ["-1,5", "-12", "-0,001"],
};

// --- Wiersz poleceń--------------------------------------------------------------------------

const POMOC = `Generator danych syntetycznych: plik z eLicznika Taurona, arkusz w układzie enea-portal
i pliki układów trybu ogólnego (pge-ebok, elicznik-dane, nieznany).

Użycie:
  node narzedzia/generator.mjs --od RRRR-MM-DD --do RRRR-MM-DD [opcje] [--wyjscie plik.csv]
  node narzedzia/generator.mjs --uklad enea-portal [opcje] --wyjscie plik.xlsx
  node narzedzia/generator.mjs --uklad pge-ebok|elicznik-dane|nieznany [opcje] [--wyjscie plik.csv]

Opcje:
  --uklad            tauron (domyślnie), enea-portal (arkusz XLSX albo CSV, X 2026), pge-ebok
                     (plik z eBOK PGE, X 2026), elicznik-dane (plik z przycisku „Pobierz dane”,
                     X 2026) albo nieznany (tabela nieznanego operatora, dwie doby października)
  --kody             tylko pge-ebok: 1 (domyślnie) albo 2 fikcyjne kody punktu poboru
  --postac           tylko nieznany: kolumnowy (domyślnie), dlugi albo doba
  --wartosci         enea-portal: szum (domyślnie, liczby z szumem zapisu) albo osminy
                     (wielokrotności 1/8 kWh, bez szumu: plik źródłowy do zapisu w innych programach);
                     pge-ebok: profil (domyślnie) albo zera
  --format           tylko enea-portal: xlsx (domyślnie) albo csv
  --od, --do         zakres dni, włącznie (tauron: wymagane; pozostałe układy: domyślnie
                     2026-10-01 do 2026-10-31, nieznany do 2026-10-02)
  --taryfa           G13 (domyślnie) albo G11
  --ziarno           liczba całkowita, domyślnie 1
  --wariant          surowy (domyślnie) albo bez_numerow
  --kodowanie        iso-8859-2 (domyślnie, jak eLicznik), utf-8, utf-8-bom, windows-1250, utf-16
                     (tylko wariant surowy i układy trybu ogólnego; dla CSV enea-portal, pge-ebok,
                     elicznik-dane i nieznany domyślnie utf-8)
  --lf               koniec linii LF zamiast CRLF (tylko wariant surowy)
  --drugi-ppe        drugi fikcyjny PPE od połowy pliku
  --bierna           dodaje dwie serie energii biernej
  --dodatkowe        dodaje serie dodatkowe z listy rozdzielonej przecinkami: pobrana, oddana,
                     bierna-indukcyjna, bierna-pojemnosciowa albo wszystkie
  --bez-netto        plik bez serii „netto”, tylko z seriami z --dodatkowe (muszą w nich być
                     pobrana i oddana)
  --wyjscie          plik wynikowy; bez tej opcji wynik idzie na standardowe wyjście
  --help             ta pomoc

Dane są syntetyczne. Numery PPE i płatnika są fikcyjne.
`;

// Układy trybu ogólnego z wiersza poleceń: pge-ebok, elicznik-dane i nieznany (tabela CSV).
function ukladOgolny(values) {
  const wspolne = { ziarno: +values.ziarno };
  if (values.od !== undefined) wspolne.od = values.od;
  if (values.do !== undefined) wspolne.do = values.do;
  const koniecLinii = values.lf ? "\n" : undefined;
  let bajty;
  if (values.uklad === "pge-ebok") {
    if (!["1", "2"].includes(values.kody)) throw new Error("--kody: 1 albo 2");
    bajty = generujPgeEbok({
      ...wspolne,
      kody: values.kody === "2" ? PPE_FIKCYJNE : [PPE_FIKCYJNE[0]],
      wartosci: values.wartosci ?? "profil",
      ...(values.kodowanie && { kodowanie: values.kodowanie }),
      ...(koniecLinii && { koniecLinii }),
    }).bajty;
  } else if (values.uklad === "elicznik-dane") {
    bajty = generujElicznikDane({
      ...wspolne,
      taryfa: values.taryfa,
      ...(values.kodowanie && { kodowanie: values.kodowanie }),
      ...(koniecLinii && { koniecLinii }),
    }).bajty;
  } else {
    const k = ukladNieznany({ ...wspolne, postac: values.postac });
    bajty = generujTabele({
      naglowki: k.naglowki,
      wiersze: k.wiersze,
      ...(values.kodowanie && { kodowanie: values.kodowanie }),
      ...(koniecLinii && { koniecLinii }),
    });
  }
  if (values.wyjscie) writeFileSync(values.wyjscie, bajty);
  else process.stdout.write(bajty);
  return 0;
}

// Skróty serii dodatkowych w wierszu poleceń.
const SKROTY_SERII = {
  pobrana: SERIA_POBRANA,
  oddana: SERIA_ODDANA,
  "bierna-indukcyjna": SERIE_BIERNE[0],
  "bierna-pojemnosciowa": SERIE_BIERNE[1],
};

function serieZWiersza(tekst) {
  if (tekst === undefined) return [];
  if (tekst === "wszystkie") return [...SERIE_DODATKOWE];
  return tekst.split(",").map((skrot) => {
    if (!Object.hasOwn(SKROTY_SERII, skrot)) throw new Error(`--dodatkowe: ${Object.keys(SKROTY_SERII).join(", ")} albo wszystkie`);
    return SKROTY_SERII[skrot];
  });
}

async function wierszPolecen(argumenty) {
  const { values } = parseArgs({
    args: argumenty,
    options: {
      od: { type: "string" },
      do: { type: "string" },
      taryfa: { type: "string", default: "G13" },
      ziarno: { type: "string", default: "1" },
      wariant: { type: "string", default: "surowy" },
      kodowanie: { type: "string" },
      uklad: { type: "string", default: "tauron" },
      kody: { type: "string", default: "1" },
      postac: { type: "string", default: "kolumnowy" },
      wartosci: { type: "string" },
      format: { type: "string" },
      lf: { type: "boolean", default: false },
      "drugi-ppe": { type: "boolean", default: false },
      bierna: { type: "boolean", default: false },
      dodatkowe: { type: "string" },
      "bez-netto": { type: "boolean", default: false },
      wyjscie: { type: "string" },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) {
    process.stdout.write(POMOC);
    return 0;
  }
  if (!/^-?\d+$/.test(values.ziarno)) throw new Error("--ziarno: oczekiwana liczba całkowita");
  if (!["surowy", "bez_numerow"].includes(values.wariant)) throw new Error("--wariant: surowy albo bez_numerow");
  if (!["tauron", "enea-portal", "pge-ebok", "elicznik-dane", "nieznany"].includes(values.uklad)) {
    throw new Error("--uklad: tauron, enea-portal, pge-ebok, elicznik-dane albo nieznany");
  }
  if (["pge-ebok", "elicznik-dane", "nieznany"].includes(values.uklad)) return ukladOgolny(values);
  if (values.uklad === "enea-portal") {
    const format = values.format ?? "xlsx";
    if (!["xlsx", "csv"].includes(format)) throw new Error("--format: xlsx albo csv");
    if (!values.wyjscie && format === "xlsx") throw new Error("--format xlsx wymaga --wyjscie (arkusz jest plikiem binarnym)");
    const enea = await generujEneaPortal({
      od: values.od,
      do: values.do,
      ziarno: +values.ziarno,
      wartosci: values.wartosci ?? "szum",
      kodowanie: values.kodowanie ?? "utf-8",
    });
    const bajty = format === "xlsx" ? enea.xlsx : enea.csv;
    if (values.wyjscie) writeFileSync(values.wyjscie, bajty);
    else process.stdout.write(bajty);
    return 0;
  }
  if (values.wartosci !== undefined || values.format !== undefined) throw new Error("--wartosci i --format dotyczą tylko układu enea-portal");
  const wynik = generuj({
    od: values.od,
    do: values.do,
    taryfa: values.taryfa,
    ziarno: +values.ziarno,
    kodowanie: values.kodowanie ?? "iso-8859-2",
    koniecLinii: values.lf ? "\n" : "\r\n",
    drugiPpe: values["drugi-ppe"],
    bierna: values.bierna,
    dodatkowe: serieZWiersza(values.dodatkowe),
    bezNetto: values["bez-netto"],
  });
  const bajty = values.wariant === "surowy" ? wynik.surowy : wynik.bezNumerow;
  if (values.wyjscie) writeFileSync(values.wyjscie, bajty);
  else process.stdout.write(bajty);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    process.exitCode = await wierszPolecen(process.argv.slice(2));
  } catch (blad) {
    process.stderr.write(`generator: ${blad.message}\n`);
    process.exitCode = 2;
  }
}
