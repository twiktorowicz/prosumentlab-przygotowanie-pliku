// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Odczyt tabeli z pliku tekstowego w trybie ogólnym: kodowanie, separator, cudzysłowy, najdłuższy
// ciąg wierszy o tej samej liczbie kolumn, nagłówek, wiersze opisu przed tabelą i sumy pod nią,
// znaki zabronione, limity. Arkusz daje tę samą tabelę z innego źródła (tabelaZArkusza), więc
// dalej obowiązują te same reguły.
//
// Wynik odczytu: { ok: true, kodowanie, separator, tabela } albo { ok: false, kod }.
// - kod: OGOLNY_ZA_DUZY (plik ponad 10 MB, ponad 300 000 wierszy albo ponad 64 kolumny),
//   OGOLNY_KODOWANIE (UTF-16), OGOLNY_ZNAKI (znak sterujący albo formatujący, pole z końcem linii),
//   OGOLNY_NIE_ODCZYTANO (plik binarny, brak tabeli, mniej niż dwa wiersze danych). Odrzucenie
//   niesie tylko kod, bez żadnej treści z pliku.
// - tabela: { naglowek, dane, szerokosc, przed, po, ppeWOpisie }. `naglowek` to komórki nagłówka
//   albo null, gdy plik nie ma nagłówka (pierwszy wiersz ciągu jest danymi). `dane` to wiersze
//   danych, każdy z dokładnie `szerokosc` komórek, bez zmiany tekstu komórek. `przed` i `po` to
//   liczby odrzuconych wierszy przed nagłówkiem i po tabeli; ich treści tabela nie niesie.
//   `ppeWOpisie` to numery punktu poboru znalezione wzorcem w odrzuconych wierszach przed
//   nagłówkiem (tylko do porównania plików, nigdzie nie pokazywane).
//
// Zasady:
// - Kodowanie: ściśle UTF-8 (z BOM albo bez); gdy się nie uda, Windows-1250 albo ISO-8859-2,
//   zależnie od tego, których polskich liter jest w bajtach więcej (przy remisie ISO-8859-2).
//   Plik z BOM UTF-16 jest odrzucany przed dekodowaniem.
// - Wiersze: koniec linii CRLF albo LF; puste linie i wiersze z samymi pustymi komórkami są
//   pomijane. Cudzysłowy według RFC 4180; pole, które zaczyna się cudzysłowem i nie kończy się
//   w tej samej linii, ma w środku koniec linii: plik jest odrzucony.
// - Separator: średnik, tabulator albo przecinek, ten, który daje najdłuższy ciąg wierszy o tej
//   samej liczbie kolumn (co najmniej dwóch); przy remisie pierwszeństwo w tej kolejności.
// - Ciąg: wiersz ma szerokość W, gdy ma W elementów albo W + 1 elementów z pustym ostatnim
//   (separator na końcu linii nie jest kolumną). Wygrywa najdłuższy ciąg, przy remisie pierwszy,
//   a przy tym samym początku mniejsza szerokość.
// - Nagłówek: kolumna ma rodzaj wzorcowy `czas` albo `liczba`, gdy pasuje do niego co najmniej
//   90% jej niepustych komórek w ciągu. Wiersz jest zgodny, gdy każda niepusta komórka kolumny
//   z rodzajem wzorcowym do niego pasuje. Od początku ciągu pomijane są wiersze niezgodne;
//   ostatni pominięty jest nagłówkiem, wcześniejsze to wiersze opisu. Gdy pierwszy wiersz jest
//   zgodny, nagłówka nie ma. Gdy żadna kolumna nie ma rodzaju wzorcowego, nagłówkiem jest
//   pierwszy wiersz. Wiersz równy nagłówkowi układu rozpoznanego jest nagłówkiem bez względu
//   na te reguły. Od końca ciągu odcinane są wiersze niezgodne (na przykład wiersz „Suma”).
//   Gdy nagłówek wyznaczył układ rozpoznany, odcinane są też wiersze na końcu, których komórka
//   w kolumnie czasu nie ma postaci czasu tego układu: w krótkiej tabeli kolumna czasu nie ma
//   jeszcze rodzaju wzorcowego i wiersz „Suma” zostałby wierszem danych, a plik spadłby do
//   układu `nieznany`. To cięcie obowiązuje tylko wtedy, gdy po nim plik jest układem rozpoznanym;
//   wiersz bez czasu w środku tabeli zostaje i plik jest `nieznany` (wtedy tylko wiersze niezgodne).
// - Plik z mniej niż dwoma wierszami danych jest odrzucony: w jednym wierszu nie da się odróżnić
//   kolumny stałej od danych.

import { LIMIT_BAJTOW, podzielNaLinie } from "./dekodowanie.js";
import { czyCzas, czyLiczba, numeryPpe } from "./ogolny-wzorce.js";
import { czasUkladuZNaglowka, czyNaglowekUkladu, rozpoznajUklad } from "./ogolny-uklady.js";

export const LIMIT_WIERSZY_OGOLNY = 300_000;
export const LIMIT_KOLUMN_OGOLNY = 64;

const blad = (kod) => ({ ok: false, kod });
// Znak sterujący, formatujący albo rozdzielający linie i akapity.
const ZABRONIONE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

// --- Kodowanie ------------------------------------------------------------------------------------

// Bajty polskich liter, które rozróżniają kodowania: Windows-1250 (Ą ą Ś ś Ź ź) i ISO-8859-2
// (Ą ą Ś ś Ź ź na innych miejscach). Litery ć, ę, ł, ń, ó, ż mają w obu te same bajty.
const POLSKIE_1250 = new Set([0xa5, 0xb9, 0x8c, 0x9c, 0x8f, 0x9f]);
const POLSKIE_ISO = new Set([0xa1, 0xb1, 0xa6, 0xb6, 0xac, 0xbc]);
const zaczynaSie = (bajty, poczatek) => bajty.length >= poczatek.length && poczatek.every((b, i) => bajty[i] === b);

/** Plik PDF (początek `%PDF`) i plik z bajtem zerowym są plikami binarnymi, nie tekstowymi. */
export const czyBinarny = (bajty) => zaczynaSie(bajty, [0x25, 0x50, 0x44, 0x46]) || bajty.includes(0);

/**
 * Dekoduje plik tekstowy. Zwraca { ok: true, tekst, kodowanie } (kodowanie: utf-8, utf-8-bom,
 * windows-1250 albo iso-8859-2) albo { ok: false, kod }.
 */
export function dekodujOgolny(bajty) {
  if (bajty.length > LIMIT_BAJTOW) return blad("OGOLNY_ZA_DUZY");
  if (zaczynaSie(bajty, [0xff, 0xfe]) || zaczynaSie(bajty, [0xfe, 0xff])) return blad("OGOLNY_KODOWANIE");
  if (czyBinarny(bajty)) return blad("OGOLNY_NIE_ODCZYTANO");
  const bom = zaczynaSie(bajty, [0xef, 0xbb, 0xbf]);
  try {
    // ignoreBOM: false (domyślnie) usuwa znacznik BOM z początku tekstu.
    return { ok: true, tekst: new TextDecoder("utf-8", { fatal: true }).decode(bajty), kodowanie: bom ? "utf-8-bom" : "utf-8" };
  } catch {
    let w1250 = 0;
    let iso = 0;
    for (let i = 0; i < bajty.length; i++) {
      const b = bajty[i];
      if (b < 0x80) continue;
      if (POLSKIE_1250.has(b)) w1250++;
      if (POLSKIE_ISO.has(b)) iso++;
    }
    const kodowanie = w1250 > iso ? "windows-1250" : "iso-8859-2";
    return { ok: true, tekst: new TextDecoder(kodowanie).decode(bajty), kodowanie };
  }
}

// --- Wiersze --------------------------------------------------------------------------------------

// Jedna linia jako pola. Cudzysłów na początku pola otwiera pole w cudzysłowach (podwojony
// cudzysłów w środku to cudzysłów); cudzysłów w środku pola bez cudzysłowów jest zwykłym znakiem.
// `otwarte`: pole w cudzysłowach nie kończy się w tej linii.
function rozbierzLinie(linia, separator) {
  if (!linia.includes('"')) return { pola: linia.split(separator), otwarte: false };
  const pola = [];
  let i = 0;
  const n = linia.length;
  for (;;) {
    if (linia[i] === '"') {
      let pole = "";
      i += 1;
      let zamkniete = false;
      while (i < n) {
        if (linia[i] === '"') {
          if (linia[i + 1] === '"') {
            pole += '"';
            i += 2;
            continue;
          }
          zamkniete = true;
          i += 1;
          break;
        }
        pole += linia[i];
        i += 1;
      }
      if (!zamkniete) return { pola: [...pola, pole], otwarte: true };
      // Znaki za zamykającym cudzysłowem aż do separatora dopisujemy do pola.
      let reszta = "";
      while (i < n && linia[i] !== separator) reszta += linia[i++];
      pola.push(pole + reszta);
    } else {
      const koniec = linia.indexOf(separator, i);
      if (koniec < 0) {
        pola.push(linia.slice(i));
        return { pola, otwarte: false };
      }
      pola.push(linia.slice(i, koniec));
      i = koniec;
    }
    if (i >= n) return { pola, otwarte: false };
    i += 1; // separator
    if (i >= n) {
      pola.push("");
      return { pola, otwarte: false };
    }
  }
}

const pusteKomorki = (pola) => pola.every((p) => p.trim() === "");

// Wiersze pliku dla jednego separatora. `przekroczono`: więcej niż 300 000 niepustych wierszy.
function wierszeZTekstu(linie, separator) {
  const wiersze = [];
  let otwarte = false;
  for (const linia of linie) {
    if (linia.trim() === "") continue;
    const w = rozbierzLinie(linia, separator);
    if (pusteKomorki(w.pola)) continue;
    if (wiersze.length >= LIMIT_WIERSZY_OGOLNY) return { przekroczono: true };
    if (w.otwarte) otwarte = true;
    wiersze.push(w.pola);
  }
  return { wiersze, otwarte };
}

// Najdłuższy ciąg kolejnych wierszy o tej samej szerokości W >= 2. Wiersz o c elementach ma
// szerokość c, a gdy ostatni element jest pusty, także c - 1. Jeden przebieg: dla każdej
// szerokości trzymamy długość bieżącego ciągu.
function najdluzszyCiag(wiersze) {
  let najlepszy = null;
  let biezace = new Map();
  for (let i = 0; i < wiersze.length; i++) {
    const w = wiersze[i];
    const c = w.length;
    const szerokosci = c >= 3 && w[c - 1].trim() === "" ? [c, c - 1] : [c];
    const nowe = new Map();
    for (const szer of szerokosci) {
      if (szer < 2) continue;
      const poprzedni = biezace.get(szer);
      const wpis = poprzedni ? { start: poprzedni.start, dlugosc: poprzedni.dlugosc + 1 } : { start: i, dlugosc: 1 };
      nowe.set(szer, wpis);
      if (
        !najlepszy ||
        wpis.dlugosc > najlepszy.dlugosc ||
        (wpis.dlugosc === najlepszy.dlugosc && wpis.start === najlepszy.start && szer < najlepszy.szer)
      ) {
        najlepszy = { ...wpis, szer };
      }
    }
    biezace = nowe;
  }
  return najlepszy;
}

const NAZWY_SEPARATOROW = { ";": "srednik", "\t": "tabulator", ",": "przecinek" };

// --- Tabela z ciągu wierszy ---------------------------------------------------------------------

// Rodzaj wzorcowy każdej kolumny ciągu: "czas", "liczba" albo null (co najmniej 90% niepustych
// komórek pasuje do rodzaju; czas ma pierwszeństwo).
function rodzajeWzorcowe(wiersze, szerokosc) {
  const niepuste = new Array(szerokosc).fill(0);
  const czasy = new Array(szerokosc).fill(0);
  const liczby = new Array(szerokosc).fill(0);
  for (const w of wiersze) {
    for (let j = 0; j < szerokosc; j++) {
      const k = w[j];
      if (k.trim() === "") continue;
      niepuste[j] += 1;
      if (czyCzas(k)) czasy[j] += 1;
      if (czyLiczba(k)) liczby[j] += 1;
    }
  }
  return niepuste.map((n, j) => {
    if (n === 0) return null;
    if (czasy[j] * 10 >= 9 * n) return "czas";
    if (liczby[j] * 10 >= 9 * n) return "liczba";
    return null;
  });
}

function wierszZgodny(wiersz, rodzaje) {
  for (let j = 0; j < rodzaje.length; j++) {
    const r = rodzaje[j];
    if (r === null || wiersz[j].trim() === "") continue;
    if (r === "czas" ? !czyCzas(wiersz[j]) : !czyLiczba(wiersz[j])) return false;
  }
  return true;
}

function dodajNumery(zbior, wiersze) {
  for (const w of wiersze) for (const k of w) for (const n of numeryPpe(k)) zbior.add(n);
}

/**
 * Tabela z ciągu wierszy o jednakowej szerokości: wyznacza nagłówek, wiersze opisu i sumy.
 * `ciag`: wiersze, każdy z `szerokosc` komórek. `przedPoza` i `poPoza`: wiersze pliku przed
 * ciągiem i (liczba) po ciągu. Zwraca { ok: true, tabela } albo { ok: false, kod }.
 */
export function tabelaZCiagu(ciag, szerokosc, przedPoza = [], poPoza = 0) {
  const rodzaje = rodzajeWzorcowe(ciag, szerokosc);
  let naglowek = ciag.findIndex((w) => czyNaglowekUkladu(w));
  const czasUkladu = naglowek >= 0 ? czasUkladuZNaglowka(ciag[naglowek]) : null;
  let opis;
  if (naglowek >= 0) {
    opis = naglowek;
  } else {
    const pierwszyZgodny = rodzaje.some((r) => r !== null) ? ciag.findIndex((w) => wierszZgodny(w, rodzaje)) : -1;
    if (pierwszyZgodny === 0) {
      naglowek = -1;
      opis = 0;
    } else if (pierwszyZgodny > 0) {
      naglowek = pierwszyZgodny - 1;
      opis = naglowek;
    } else {
      naglowek = 0;
      opis = 0;
    }
  }
  const odDanych = naglowek + 1;
  // Od końca odcinamy wiersze niezgodne, ale zostawiamy co najmniej jeden wiersz danych. Gdy nagłówek
  // wyznaczył układ rozpoznany, odcinamy też wiersze bez czasu układu, ale tylko wtedy, gdy po takim cięciu
  // plik jest układem rozpoznanym; inaczej (wiersz bez czasu w środku, dane co 15 minut) odcinamy
  // wyłącznie wiersze niezgodne, żeby nie tracić poprawnych wierszy pliku, który i tak jest `nieznany`.
  const odetnij = (czyOdciac) => {
    let k = ciag.length;
    while (k > odDanych + 1 && czyOdciac(ciag[k - 1])) k -= 1;
    return k;
  };
  let koniec = odetnij((w) => !wierszZgodny(w, rodzaje));
  if (czasUkladu !== null) {
    const zCzasem = odetnij((w) => !wierszZgodny(w, rodzaje) || !czasUkladu(w));
    if (zCzasem !== koniec && rozpoznajUklad({ naglowek: ciag[naglowek], dane: ciag.slice(odDanych, zCzasem) }) !== "nieznany") koniec = zCzasem;
  }
  const dane = ciag.slice(odDanych, koniec);
  if (dane.length < 2) return blad("OGOLNY_NIE_ODCZYTANO");
  const ppe = new Set();
  dodajNumery(ppe, przedPoza);
  dodajNumery(ppe, ciag.slice(0, opis));
  return {
    ok: true,
    tabela: {
      naglowek: naglowek >= 0 ? ciag[naglowek] : null,
      dane,
      szerokosc,
      przed: przedPoza.length + opis,
      po: poPoza + (ciag.length - koniec),
      ppeWOpisie: [...ppe],
    },
  };
}

/** Tabela z wyniku czytnika arkusza (wiersze o jednakowej szerokości, bez wierszy poza ciągiem). */
export function tabelaZArkusza(wiersze) {
  return tabelaZCiagu(wiersze, wiersze[0].length);
}

// --- Plik tekstowy -------------------------------------------------------------------------------

/**
 * Odczyt pliku tekstowego (bajty) w trybie ogólnym. Opcja `dopuscZnaki` (tylko do opisu układu
 * pliku, którego klient nie mógł dodać): plik ze znakami sterującymi albo formatującymi albo z polem
 * z końcem linii nie jest odrzucany, tylko oznaczony `znaki: true`; jego tabela służy wtedy wyłącznie
 * do opisu układu (nazwy kolumn po czyszczeniu, rodzaje, role) i nigdy do pliku wyjściowego.
 */
export function czytajTekstOgolny(bajty, { dopuscZnaki = false } = {}) {
  const d = dekodujOgolny(bajty);
  if (!d.ok) return blad(d.kod);
  const linie = podzielNaLinie(d.tekst);
  let najlepszy = null;
  for (const separator of [";", "\t", ","]) {
    if (!d.tekst.includes(separator)) continue;
    const w = wierszeZTekstu(linie, separator);
    if (w.przekroczono) return blad("OGOLNY_ZA_DUZY");
    const ciag = najdluzszyCiag(w.wiersze);
    if (ciag && (!najlepszy || ciag.dlugosc > najlepszy.ciag.dlugosc)) najlepszy = { separator, wiersze: w.wiersze, otwarte: w.otwarte, ciag };
  }
  if (!najlepszy) return blad("OGOLNY_NIE_ODCZYTANO");
  const { wiersze, ciag, separator } = najlepszy;
  if (ciag.szer > LIMIT_KOLUMN_OGOLNY) return blad("OGOLNY_ZA_DUZY");
  // Pole z końcem linii w środku i znaki zabronione w jakiejkolwiek komórce. Tabulator w komórce
  // pliku z innym separatorem też jest znakiem sterującym; tabulator jako separator nie jest komórką.
  const znaki = najlepszy.otwarte || wiersze.some((w) => w.some((k) => ZABRONIONE.test(k)));
  if (znaki && !dopuscZnaki) return blad("OGOLNY_ZNAKI");

  const wCiagu = wiersze.slice(ciag.start, ciag.start + ciag.dlugosc).map((w) => (w.length > ciag.szer ? w.slice(0, ciag.szer) : w));
  const t = tabelaZCiagu(wCiagu, ciag.szer, wiersze.slice(0, ciag.start), wiersze.length - ciag.start - ciag.dlugosc);
  if (!t.ok) return t;
  return { ok: true, kodowanie: d.kodowanie, separator: NAZWY_SEPARATOROW[separator], tabela: t.tabela, ...(znaki && { znaki: true }) };
}
