// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Rozpoznawanie pojedynczych komórek tabeli w trybie ogólnym: data i godzina, liczba, wzorce
// numerów i adresów (tylko wykrywanie, komórki nigdy nie są zmieniane), zapis liczby do
// porównań i normalizacja nazw nagłówków. Wszystkie funkcje działają na tekście, bez liczb
// zmiennoprzecinkowych i bez obiektu Date.
//
// Komórka jest oceniana po przycięciu spacji. Pusta komórka nie jest ani datą, ani liczbą.

import { adresEmail, gs1 } from "./bezpiecznik.js";
import { poprawnaDoba } from "./kalendarz.js";
import { liczbaZCyfr } from "./kwoty.js";

// --- Data i godzina -------------------------------------------------------------------------------

// Data w jednej z sześciu postaci: RRRR-MM-DD, DD.MM.RRRR, RRRRMMDD, DD-MM-RRRR, DD/MM/RRRR,
// RRRR/MM/DD. Miesiąc 1–12 i dzień 1–31 sprawdzane osobno (dzień nie musi istnieć w miesiącu).
const DATA = /^(?:(\d{4})-(\d{2})-(\d{2})|(\d{2})\.(\d{2})\.(\d{4})|(\d{4})(\d{2})(\d{2})|(\d{2})-(\d{2})-(\d{4})|(\d{2})\/(\d{2})\/(\d{4})|(\d{4})\/(\d{2})\/(\d{2}))$/;
// Godzina: G:MM, GG:MM albo GG:MM:SS; po niej opcjonalnie Z albo przesunięcie, a potem odstęp
// i słowa „czasu zimowego” albo „czasu letniego” (tak oznacza drugą godzinę 3:00 w dobie
// 25-godzinnej jeden z portali operatorów).
const GODZINA = /^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:Z|[+-]\d{2}:\d{2})?(?: czasu (?:zimowego|letniego))?$/;
const PRZEDZIAL = /^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/;

function dataZGrup(m) {
  // Pierwsza grupa trójki, która się dopasowała, wskazuje postać; kolejność (r, m, d) zależy od niej.
  const postaci = [[1, 2, 3], [6, 5, 4], [7, 8, 9], [12, 11, 10], [15, 14, 13], [16, 17, 18]];
  for (const [r, mi, d] of postaci) if (m[r] !== undefined) return { rok: liczbaZCyfr(m[r]), miesiac: liczbaZCyfr(m[mi]), dzien: liczbaZCyfr(m[d]) };
  return null;
}

// Godzina 0–24, minuty i sekundy 0–59; godzina 24 tylko jako 24:00 albo 24:00:00.
function godzinaPoprawna(g, min, sek) {
  const h = liczbaZCyfr(g);
  const mm = liczbaZCyfr(min);
  const ss = sek === undefined ? 0 : liczbaZCyfr(sek);
  if (h > 24 || mm > 59 || ss > 59) return false;
  return h < 24 || (mm === 0 && ss === 0);
}

// Najczęstsza postać (RRRR-MM-DD GG:MM[:SS], z odstępem albo T): szybka ścieżka rozbioru, bo plik ma tysiące wierszy.
// Wynik jest taki sam jak z ogólnej ścieżki niżej.
const ISO_Z_GODZINA = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/;

// Data z godziną: { podtyp, rok, miesiac, dzien, innaGodzina } albo null, gdy godzina jest niepoprawna.
// `innaGodzina`: godzina w komórce jest inna niż 00:00 i 24:00 (sekundy liczą się, strefa jest pominięta).
function dataZGodzina(d, godz, min, sek) {
  if (!godzinaPoprawna(godz, min, sek)) return null;
  const polnoc = liczbaZCyfr(godz) % 24 === 0 && liczbaZCyfr(min) === 0 && (sek === undefined || liczbaZCyfr(sek) === 0);
  return { podtyp: "data_godzina", ...d, innaGodzina: !polnoc };
}

// Odczyt komórki z datą albo godziną: { podtyp, rok, miesiac, dzien, innaGodzina? } albo null (`innaGodzina` tylko
// przy dacie z godziną). Sama godzina i przedział godzin mają podtyp "godzina" i nie mają daty (rok, miesiac
// i dzien są wtedy undefined). Dzień nie musi istnieć w miesiącu (sprawdza to wywołujący, gdy tego potrzebuje).
function rozbierzCzas(komorka) {
  const tekst = komorka.trim();
  if (tekst === "") return null;
  const szybka = ISO_Z_GODZINA.exec(tekst);
  if (szybka) {
    const d = { rok: liczbaZCyfr(szybka[1]), miesiac: liczbaZCyfr(szybka[2]), dzien: liczbaZCyfr(szybka[3]) };
    return d.miesiac < 1 || d.miesiac > 12 || d.dzien < 1 || d.dzien > 31 ? null : dataZGodzina(d, szybka[4], szybka[5], szybka[6]);
  }
  const przedzial = PRZEDZIAL.exec(tekst);
  if (przedzial) return godzinaPoprawna(przedzial[1], przedzial[2]) && godzinaPoprawna(przedzial[3], przedzial[4]) ? { podtyp: "godzina" } : null;
  const sama = GODZINA.exec(tekst);
  if (sama) return godzinaPoprawna(sama[1], sama[2], sama[3]) ? { podtyp: "godzina" } : null;
  let m = DATA.exec(tekst);
  let reszta = null;
  if (!m) {
    // Data, odstęp albo T i godzina: najdłuższy początek, który jest datą (8 albo 10 znaków).
    for (const dlugosc of [10, 8]) {
      const poczatek = tekst.slice(0, dlugosc);
      const znak = tekst[dlugosc];
      if (tekst.length > dlugosc + 1 && (znak === " " || znak === "T") && DATA.test(poczatek)) {
        m = DATA.exec(poczatek);
        reszta = tekst.slice(dlugosc + 1);
        break;
      }
    }
    if (!m) return null;
  }
  const d = dataZGrup(m);
  if (d.miesiac < 1 || d.miesiac > 12 || d.dzien < 1 || d.dzien > 31) return null;
  if (reszta === null) return { podtyp: "data", ...d };
  const g = GODZINA.exec(reszta);
  return g ? dataZGodzina(d, g[1], g[2], g[3]) : null;
}

/**
 * Rodzaj daty albo godziny w komórce: "data_godzina", "data", "godzina" (sama godzina albo
 * przedział godzin) albo null. Datę od godziny oddziela odstęp albo litera T.
 */
export const podtypCzasu = (komorka) => rozbierzCzas(komorka)?.podtyp ?? null;

/**
 * Dzień { rok, miesiac, dzien } z komórki z datą albo z datą i godziną (godzina jest pomijana, bez
 * przesunięcia strefy i bez przeliczania czasu); null dla samej godziny i dla komórki, która nie jest
 * czasem. Miesiąc 1–12 i dzień 1–31 sprawdza rozpoznanie; czy dzień istnieje w miesiącu, sprawdza wywołujący.
 * `innaGodzina`: komórka ma godzinę inną niż 00:00 i 24:00 (sama data nie ma godziny, więc false).
 */
export function dzienZCzasu(komorka) {
  const c = rozbierzCzas(komorka);
  if (c === null || c.podtyp === "godzina") return null;
  return { rok: c.rok, miesiac: c.miesiac, dzien: c.dzien, innaGodzina: c.innaGodzina === true };
}

export const czyCzas = (komorka) => podtypCzasu(komorka) !== null;

// --- Liczba ---------------------------------------------------------------------------------------

// Opcjonalny minus, najwyżej 9 cyfr i opcjonalnie przecinek albo kropka z 1–6 cyframi; cyfry przed
// separatorem mogą nie wystąpić (",177", "-,848").
const LICZBA = /^(-?)(\d{1,9})?(?:[.,](\d{1,6}))?$/;

export function czyLiczba(komorka) {
  const m = LICZBA.exec(komorka.trim());
  return m !== null && (m[2] !== undefined || m[3] !== undefined);
}

// --- Etykieta ---------------------------------------------------------------------------------------

const ETYKIETA = /^[\p{L} .,\-_/()[\]%0-9]+$/u;
const MAKS_ETYKIET = 12;
const MAKS_ZNAKOW_ETYKIETY = 40;

/**
 * Warunek rodzaju `etykieta` dla niepustych komórek kolumny (po przycięciu spacji): najwyżej 12 różnych
 * wartości, każda do 40 znaków, z liter, odstępów, znaków . , - _ / ( ) [ ] % i najwyżej 4 cyfr.
 */
export function czyEtykieta(niepuste) {
  const rozne = new Set(niepuste);
  if (rozne.size > MAKS_ETYKIET) return false;
  for (const w of rozne) {
    if ([...w].length > MAKS_ZNAKOW_ETYKIETY || !ETYKIETA.test(w) || w.replace(/\D/g, "").length > 4) return false;
  }
  return true;
}

/**
 * Liczba z komórki w postaci porównywalnej: { znak, calkowite, ulamek } bez zer wiodących
 * w części całkowitej i bez zer na końcu części ułamkowej (",177" i "0,177" dają to samo),
 * albo null, gdy komórka nie jest liczbą (rodzaj `liczba`).
 */
export function rozbierzLiczbe(komorka) {
  const m = LICZBA.exec(komorka.trim());
  if (m === null || (m[2] === undefined && m[3] === undefined)) return null;
  const calkowite = (m[2] ?? "").replace(/^0+/, "") || "0";
  const ulamek = (m[3] ?? "").replace(/0+$/, "");
  const zero = calkowite === "0" && ulamek === "";
  return { znak: m[1] === "-" && !zero ? "-" : "", calkowite, ulamek };
}

/** Postać porównywalna komórki: liczba sprowadzona do jednej postaci, inny tekst po przycięciu. */
export function postacPorownywalna(komorka) {
  const l = rozbierzLiczbe(komorka);
  if (l === null) return komorka.trim();
  return `${l.znak}${l.calkowite}${l.ulamek === "" ? "" : `,${l.ulamek}`}`;
}

/**
 * Wartość liczby jako liczba całkowita milionowych części jednostki (6 miejsc po przecinku,
 * najwyżej 15 cyfr, więc bezpieczna liczba całkowita), albo null. Służy do porównań i sum,
 * nie do zapisu.
 */
export function mikro(komorka) {
  const l = rozbierzLiczbe(komorka);
  if (l === null) return null;
  const wartosc = liczbaZCyfr(l.calkowite) * 1_000_000 + liczbaZCyfr(l.ulamek.padEnd(6, "0"));
  return l.znak === "-" ? -wartosc : wartosc;
}

// --- Wzorce numerów i adresów ---------------------------------------------------------------------

// Odstęp między grupami cyfr numeru: każdy znak odstępu (spacja, twarda spacja, wąska twarda spacja…),
// myślnik, kropka, ukośnik albo podkreślnik, także kilka z rzędu. Numer zapisany z takim odstępem to
// nadal numer. Przecinka nie dodajemy: „1,234” to liczba z przecinkiem dziesiętnym, a nie grupy numeru.
// Każdy z tych znaków jest rozłączny z cyfrą, więc dopasowanie nie cofa się i czas rośnie liniowo.
const ODSTEP = "[\\p{Zs}\\-./_]";
const ODSTEPY = new RegExp(ODSTEP, "gu");
const GS1 = gs1(`${ODSTEP}*`, "u");
// Stara postać numeru punktu poboru: „PL”, potem co najmniej 8 liter, cyfr albo znaków „_”. Wielkie
// litery i początek słowa: zwykłe słowo zaczynające się od „pl” („plastikowy”) nie jest numerem.
const PPE_STARY = /(?<![\p{L}\p{N}_])PL[\p{L}\p{N}_]{8,}/u;
// Długi numer w zapisie wykładniczym: tak arkusz pokazuje numer 18-cyfrowy po otwarciu pliku
// („5,9E+17”). Wykładnik co najmniej 9; ilości energii takiego wykładnika nie mają.
const WYKLADNICZY = /(?<![\p{L}\p{N}])\d+(?:[.,]\d+)?[eE]\+?0*(?:9|[1-9]\d+)(?![\p{L}\p{N}])/u;
// Ciąg cyfr, które mogą być rozdzielone odstępami (ODSTEP).
const CIAG_CYFR = new RegExp(`\\d(?:${ODSTEP}*\\d)+`, "gu");

// Zwarty znacznik czasu RRRRMMDD[GG[MM[SS]]] z rokiem 2000–2099 (8, 10, 12 albo 14 cyfr) i poprawną
// datą; godzina może być 24. Taki ciąg nie jest długim numerem.
function zwartyZnacznik(cyfry) {
  if (![8, 10, 12, 14].includes(cyfry.length)) return false;
  const rok = liczbaZCyfr(cyfry.slice(0, 4));
  if (rok < 2000 || rok > 2099 || !poprawnaDoba(rok, liczbaZCyfr(cyfry.slice(4, 6)), liczbaZCyfr(cyfry.slice(6, 8)))) return false;
  if (cyfry.length === 8) return true;
  return godzinaPoprawna(cyfry.slice(8, 10), cyfry.length >= 12 ? cyfry.slice(10, 12) : "00", cyfry.length === 14 ? cyfry.slice(12, 14) : undefined);
}

function dlugiNumer(tekst) {
  for (const m of tekst.matchAll(CIAG_CYFR)) {
    const cyfry = m[0].replace(ODSTEPY, "");
    if (cyfry.length >= 10 && !(m[0] === cyfry && zwartyZnacznik(cyfry))) return true;
  }
  return false;
}

/** Komórka przed regułą „12 i więcej cyfr po usunięciu znaków niecyfrowych”: data, godzina i liczba
 * (mają do 15 cyfr z samej budowy) są zastępowane zerem, każda inna komórka zostaje. */
export const zamaskowanaDlaReguly12 = (komorka) => (czyCzas(komorka) || czyZwartyZnacznik(komorka) || czyLiczba(komorka) ? "0" : komorka);

/** Numer punktu poboru bez odstępów, kropek, ukośników i myślników (do porównań w pamięci). */
export const bezOdstepowNumeru = (tekst) => tekst.replace(ODSTEPY, "");

/** Czy cała komórka (po przycięciu spacji) jest zwartym znacznikiem czasu RRRRMMDD[GG[MM[SS]]]. */
export const czyZwartyZnacznik = (komorka) => /^\d+$/.test(komorka.trim()) && zwartyZnacznik(komorka.trim());

const GS1_WSZYSTKIE = gs1(`${ODSTEP}*`, "gu");
const PPE_STARY_WSZYSTKIE = /(?<![\p{L}\p{N}_])PL[\p{L}\p{N}_]{8,}/gu;

/**
 * Numery punktu poboru znalezione w komórce wzorcem (GS1 z odstępami, kropkami i ukośnikami albo stara
 * postać „PL…”). Tylko do porównania plików w pamięci.
 */
export function numeryPpe(komorka) {
  if (komorka.length < 10) return [];
  return [
    ...[...komorka.matchAll(GS1_WSZYSTKIE)].map((m) => m[0].replace(ODSTEPY, "")),
    ...[...komorka.matchAll(PPE_STARY_WSZYSTKIE)].map((m) => m[0]),
  ];
}

/** Czy komórka wygląda na numer punktu poboru: GS1 albo stara postać „PL…”. */
export function czyPpe(komorka) {
  const tekst = komorka.trim();
  return GS1.test(tekst) || PPE_STARY.test(tekst);
}

/**
 * Trafienie wzorca w komórce: "ppe" (GS1 albo stara postać), "adres" (e-mail), "wykladniczy"
 * (długi numer w zapisie wykładniczym), "numer" (ciąg co najmniej 10 cyfr) albo null. Komórka,
 * która jest datą albo godziną, nie podlega wzorcowi długiego numeru. Kod pocztowy nie jest
 * trafieniem. Wzorce niczego nie zmieniają: pokazują kolumny, które trzeba usunąć.
 */
export function trafienieWzorca(komorka) {
  const tekst = komorka.trim();
  // Najkrótsze trafienie ma 3 znaki („1E9”), więc krótkie komórki bez „@” i „e” nie mają jak trafić.
  if (tekst.length < 10 && !tekst.includes("@") && !tekst.includes("e") && !tekst.includes("E")) return null;
  if (czyPpe(tekst)) return "ppe";
  if (adresEmail(tekst)) return "adres";
  if (WYKLADNICZY.test(tekst)) return "wykladniczy";
  // Liczba (do 9 cyfr całkowitych i 6 po kropce, razem najwyżej 15 cyfr) nie jest numerem, choć kropka
  // jest odstępem w numerze.
  if (tekst.length >= 10 && !czyCzas(tekst) && !czyLiczba(tekst) && dlugiNumer(tekst)) return "numer";
  return null;
}

/**
 * Czy komórka (po przycięciu spacji) ma postać polskiego kodu pocztowego (dwie cyfry, myślnik,
 * trzy cyfry). To nie jest trafienie wzorca ani powód usunięcia: kolumna z takimi komórkami jest
 * tylko wyróżniona, a gdy klient ją zostawi, dostaje podpowiedź, że to może być część adresu.
 */
export const czyKodPocztowy = (komorka) => /^\d{2}-\d{3}$/.test(komorka.trim());

// --- Nazwy ---------------------------------------------------------------------------------------

/** Tekst małymi literami, bez znaków diakrytycznych, z „ł” zamienionym jawnie na „l”. */
export function bezDiakrytykow(tekst) {
  return tekst.normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ł", "l").replaceAll("Ł", "L").toLowerCase();
}

const IDENTYFIKATORY = [
  "ppe", "kodpp", "punkt", "platnik", "klient", "kontrahent", "licznik", "umow", "konto", "nip", "pesel", "regon",
  "nazwisk", "imie", "adres", "ulic", "miejscowosc", "pocztow", "telefon", "email", "e-mail", "nr", "numer", "id",
];
const NAGLOWEK_IDENTYFIKATORA = new RegExp(`(?<![a-z0-9])(?:${IDENTYFIKATORY.map((s) => s.replace("-", "\\-")).join("|")})`);

/** Czy nazwa nagłówka wskazuje na identyfikator: całe słowo albo początek słowa z listy. */
export function naglowekIdentyfikatora(nazwa) {
  return NAGLOWEK_IDENTYFIKATORA.test(bezDiakrytykow(nazwa));
}

/**
 * Czy wartość ma co najmniej dwa wyrazy zaczynające się wielką literą („Jan Kowalski”,
 * „Ul. Długa”). Tylko propozycja usunięcia: nazwiska zapisanego małymi literami nie złapie.
 */
export function nazwaWlasna(wartosc) {
  return wartosc.split(/\s+/).filter((s) => /^\p{Lu}/u.test(s)).length >= 2;
}
