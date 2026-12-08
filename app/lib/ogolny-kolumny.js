// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Kolumny trybu ogólnego: rodzaj, trafienia wzorców, propozycja zostawienia albo usunięcia,
// role i grupy kolejnych kolumn. Tu powstaje opis kolumn tabeli; decyzje klienta i wyniki
// pochodne (postać pliku, jednostka, plik wyjściowy) składa ogolny.js.
//
// Rodzaj kolumny (pierwszy z listy, który pasuje; komórki po przycięciu spacji):
// - pusta: wszystkie komórki puste;
// - stala: wszystkie komórki równe (co najmniej dwa wiersze danych);
// - czas: każda niepusta komórka to data, godzina albo data z godziną;
// - liczba: każda niepusta komórka to liczba (ogolny-wzorce.js);
// - etykieta: najwyżej 12 różnych wartości, każda do 40 znaków, z liter, odstępów, znaków
//   . , - _ / ( ) [ ] % i najwyżej 4 cyfr;
// - tekst: wszystko inne.
//
// Propozycja (kolumna może być usunięta „z możliwością przywrócenia” albo bez):
// - trafienie wzorca w komórce (numer, adres e-mail): usunięta, bez możliwości przywrócenia;
// - kolumna punktu poboru (każda niepusta komórka to numer punktu poboru; w układzie pge_ebok
//   kolumna KodPP bez względu na postać): usunięta, bez możliwości przywrócenia;
// - kolumna stała: usunięta; nagłówek wskazujący na identyfikator: usunięta; tekst i kolumna
//   pusta: usunięta; etykieta z wyrazami pisanymi wielką literą (co najmniej dwa w jednej
//   wartości, „Jan Kowalski”): usunięta z powodem `nazwy`; pozostałe zostają;
// - układ rozpoznany ma własną propozycję (ogolny-uklady.js), ale trafienia wzorców mają
//   pierwszeństwo. Kolumny układu rozpoznanego są stałe: klient niczego w nich nie zmienia, więc żadna
//   nie jest „do przywrócenia”.
// Trafienie wzorca w samej nazwie nagłówka nie usuwa kolumny: w pliku wyjściowym jej nazwa to
// `kolumna_<n>`, a w zapisie `(nazwa usunięta)`. Nazwa w zapisie jest czyszczona ze znaków
// sterujących i formatujących i ucinana do 60 znaków.
//
// Role: propozycja narzędzia dla pliku `nieznany` według nagłówka (małe litery, bez
// znaków diakrytycznych) i wartości; role są liczone raz dla wszystkich kolumn, także usuniętych,
// żeby przywrócona kolumna miała rolę. Układ rozpoznany ma role z tabeli układu.

import { sprawdzBezpiecznik } from "./bezpiecznik.js";
import { liczbaZCyfr } from "./kwoty.js";
import {
  bezDiakrytykow, bezOdstepowNumeru, czyCzas, czyEtykieta, czyKodPocztowy, czyLiczba, czyPpe, naglowekIdentyfikatora, nazwaWlasna, podtypCzasu, trafienieWzorca, zamaskowanaDlaReguly12,
} from "./ogolny-wzorce.js";
import { propozycjaUkladu } from "./ogolny-uklady.js";

export const ROLE = ["data", "godzina", "data_godzina", "pobor", "oddanie", "wartosc", "kierunek", "godziny_doby", "strefa", "jednostka", "inna", "nie_wiem"];
export const JEDNOSTKI = ["kWh", "Wh", "MWh", "nie_wiem"];
export const NAZWA_USUNIETA = "(nazwa usunięta)";
const JEDNOSTKI_Z_NAGLOWKA = new Map([["kwh", "kWh"], ["wh", "Wh"], ["mwh", "MWh"]]);

const ZNAKI_STEROWANIA = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
const MAKS_ZNAKOW_NAZWY_ZAPISU = 60;
const MAKS_ZNAKOW_PROBKI = 30;

const obetnij = (tekst, n) => [...tekst].slice(0, n).join("");

/** Rodzaj kolumny z jej komórek: pusta, stala, czas, liczba, etykieta albo tekst. */
export function rodzajKolumny(komorki) {
  const przyciete = komorki.map((k) => k.trim());
  const niepuste = przyciete.filter((k) => k !== "");
  if (niepuste.length === 0) return "pusta";
  if (przyciete.length >= 2 && przyciete.every((k) => k === przyciete[0])) return "stala";
  if (niepuste.every(czyCzas)) return "czas";
  if (niepuste.every(czyLiczba)) return "liczba";
  if (czyEtykieta(niepuste)) return "etykieta";
  return "tekst";
}

// Rodzaj do wyznaczania roli: jak rodzaj wzorcowy (co najmniej 90% niepustych komórek pasuje do
// daty albo do liczby), żeby jeden dopisek w kolumnie dat nie zmieniał roli. Kolumna stała
// też ma tu rodzaj z wartości, bo po przywróceniu ma dostać rolę.
function rodzajRoli(niepuste) {
  if (niepuste.length === 0) return "pusta";
  const czasy = niepuste.filter(czyCzas).length;
  if (czasy * 10 >= niepuste.length * 9) return "czas";
  if (niepuste.filter(czyLiczba).length * 10 >= niepuste.length * 9) return "liczba";
  return czyEtykieta(niepuste) ? "etykieta" : "tekst";
}

// Nazwa nagłówka z trafieniem wzorca: wzorce numerów i adresów oraz reguły bezpiecznika (słowo PPE, ciąg
// 12 i więcej cyfr, kod GS1, adres e-mail, 12 i więcej cyfr po usunięciu znaków niecyfrowych). Nazwa jest
// sprawdzana po usunięciu znaków sterujących i formatujących, bo to w takiej postaci trafia do zapisu
// („Licznik 12345<U+200B>67890” to numer). Słowo „PPE” w nazwie zastępuje ją w zapisie, bo bezpiecznik
// plików JSON zgłoszenia też je zna.
function nazwaZTrafieniem(nazwa) {
  if (nazwa === null) return false;
  const czysta = nazwa.replace(ZNAKI_STEROWANIA, "");
  if (czysta.trim() === "") return false;
  return trafienieWzorca(czysta) !== null || sprawdzBezpiecznik([{ tekst: zamaskowanaDlaReguly12(czysta), linia: 1 }], [], {}) !== null;
}

const normalizujPunkt = (komorka) => bezOdstepowNumeru(komorka.trim());

// --- Role ----------------------------------------------------------------------------------------

const wystepuje = (tekst, slowa) => slowa.some((s) => tekst.includes(s));
const osobnyWyraz = (tekst, wyraz) => new RegExp(`(?:^|[\\s()[\\]])${wyraz.replace(/[+-]/g, "\\$&")}(?:$|[\\s()[\\]])`).test(tekst);
const SLOWA_POBORU = ["pob", "zuzy", "1.8.0", "z sieci"];
const SLOWA_ODDANIA = ["odd", "2.8.0", "do sieci", "wprowadz"];
const jestPoborem = (n) => wystepuje(n, SLOWA_POBORU) || osobnyWyraz(n, "a+");
const jestOddaniem = (n) => wystepuje(n, SLOWA_ODDANIA) || osobnyWyraz(n, "a-");

// Nazwa rozbita na przedrostek i końcowe cyfry: { przedrostek, cyfry } albo null, gdy nazwa nie kończy się
// cyfrą. Końcowe cyfry znajduje pętla od końca (wzorzec z leniwym przedrostkiem miał czas kwadratowy).
function koncowkaLiczbowa(nazwa) {
  let i = nazwa.length;
  while (i > 0 && nazwa.charCodeAt(i - 1) >= 48 && nazwa.charCodeAt(i - 1) <= 57) i -= 1;
  return i === nazwa.length ? null : { przedrostek: nazwa.slice(0, i), cyfry: nazwa.slice(i) };
}

// Role kolumn pliku `nieznany`. `opisy`: [{ naglowek (tekst albo null), rodzaj (rodzajRoli),
// niepuste, wartosci (różne wartości przycięte), podtyp (rodzaj daty, gdy czas) }].
function proponujRole(opisy) {
  const n = opisy.length;
  const nazwa = opisy.map((o) => (o.naglowek === null ? "" : bezDiakrytykow(o.naglowek)));
  const role = new Array(n).fill(null);

  // Grupy co najmniej 23 kolejnych kolumn liczb o nazwach różniących się tylko liczbą na końcu.
  const jestInna = (j) => opisy[j].rodzaj === "liczba" && wystepuje(nazwa[j], ["kvar", "biern", "moc"]);
  const kandydat = (j) => opisy[j].naglowek !== null && opisy[j].rodzaj === "liczba" && !jestInna(j) && koncowkaLiczbowa(opisy[j].naglowek.trim()) !== null;
  const przedrostek = (j) => koncowkaLiczbowa(opisy[j].naglowek.trim()).przedrostek;
  for (let j = 0; j < n; ) {
    if (!kandydat(j)) {
      j += 1;
      continue;
    }
    let k = j;
    while (k + 1 < n && kandydat(k + 1) && przedrostek(k + 1) === przedrostek(j)) k += 1;
    if (k - j + 1 >= 23) for (let i = j; i <= k; i++) role[i] = "godziny_doby";
    j = k + 1;
  }

  // Najpierw kolumny etykiet, bo rola „wartosc” zależy od tego, czy jest kolumna „kierunek”.
  for (let j = 0; j < n; j++) {
    const o = opisy[j];
    if (o.rodzaj !== "etykieta") continue;
    const w = o.wartosci.map(bezDiakrytykow);
    if (w.some((x) => x.includes("pob")) && w.some((x) => x.includes("odd"))) role[j] = "kierunek";
    else if (o.wartosci.length > 0 && o.wartosci.every((x) => JEDNOSTKI_Z_NAGLOWKA.has(x.toLowerCase()) && JEDNOSTKI_Z_NAGLOWKA.get(x.toLowerCase()) === x)) role[j] = "jednostka";
    else if (wystepuje(nazwa[j], ["stref", "taryf"])) role[j] = "strefa";
  }
  const jestKierunek = role.includes("kierunek");

  for (let j = 0; j < n; j++) {
    if (role[j] !== null) continue;
    const o = opisy[j];
    if (o.rodzaj === "czas") {
      role[j] = o.podtyp;
    } else if (o.rodzaj === "liczba") {
      if (jestInna(j)) role[j] = "inna";
      else if (jestPoborem(nazwa[j]) && !jestOddaniem(nazwa[j])) role[j] = "pobor";
      else if (jestOddaniem(nazwa[j]) && !jestPoborem(nazwa[j])) role[j] = "oddanie";
      else if (o.wartosci.every((x) => /^\d{1,2}$/.test(x) && liczbaZCyfr(x) <= 24) && wystepuje(nazwa[j], ["godz", "hour"])) role[j] = "godzina";
      else if (wystepuje(nazwa[j], ["wartosc", "ilosc", "wolumen", "energia"]) && jestKierunek) role[j] = "wartosc";
      else if (wystepuje(nazwa[j], ["stref", "taryf"])) role[j] = "strefa";
    }
    role[j] ??= "nie_wiem";
  }
  for (let j = 0; j < n; j++) role[j] ??= "nie_wiem";
  return role;
}

// --- Kolumny ---------------------------------------------------------------------------------------

/**
 * Opis kolumn tabeli. Zwraca tablicę obiektów (po jednym na kolumnę, w kolejności z pliku):
 * - indeks (od 0), numer (od 1), rodzaj, nazwa (tekst nagłówka albo `kolumna_<n>`), nazwaWyjscie
 *   (nazwa w pliku wyjściowym), nazwaZapis (nazwa w zapisie i opisie układu), nazwaZastapiona
 *   (trafienie wzorca w nagłówku);
 * - zostaje (propozycja), mozeWrocic (false także dla każdej kolumny układu rozpoznanego: decyzji klienta
 *   tam nie ma), powod ("wzorzec", "punkt_poboru", "stala", "naglowek",
 *   "tekst", "pusta", "nazwy"; brak, gdy kolumna zostaje), wzorzec (kolumna ma trafienie);
 * - kodPocztowy (choć jedna komórka ma postać kodu pocztowego; tylko wyróżnienie, nie powód usunięcia);
 * - probka (do trzech pierwszych wartości skróconych do 30 znaków; pusta dla kolumn z trafieniem
 *   wzorca i dla kolumny punktu poboru);
 * - rola i rolaZrodlo ("uklad" albo "narzedzie");
 * - punkty: różne wartości numeru punktu poboru w kolumnie (tylko dla kolumny punktu poboru).
 */
export function analizujKolumny(tabela, uklad) {
  const { naglowek, dane, szerokosc } = tabela;
  const zUkladu = propozycjaUkladu(uklad, naglowek ?? []);
  const kolumny = [];
  const opisyRol = [];
  for (let j = 0; j < szerokosc; j++) {
    const komorki = new Array(dane.length);
    for (let i = 0; i < dane.length; i++) komorki[i] = dane[i][j];
    const przyciete = komorki.map((k) => k.trim());
    const niepuste = przyciete.filter((k) => k !== "");
    const rodzaj = rodzajKolumny(komorki);
    const tekstNaglowka = naglowek ? naglowek[j] : null;
    const nazwaZastapiona = naglowek !== null && nazwaZTrafieniem(tekstNaglowka);
    const nazwaWyjscie = naglowek === null || nazwaZastapiona ? `kolumna_${j + 1}` : tekstNaglowka;
    const nazwaZapis = naglowek === null ? `kolumna_${j + 1}` : nazwaZastapiona ? NAZWA_USUNIETA : obetnij(tekstNaglowka.replace(ZNAKI_STEROWANIA, ""), MAKS_ZNAKOW_NAZWY_ZAPISU);

    const wzorzec = niepuste.some((k) => trafienieWzorca(k) !== null);
    const kodpp = uklad === "pge_ebok" && j === 0;
    const punktPoboru = kodpp || (niepuste.length > 0 && niepuste.every(czyPpe));
    const rozneWartosci = [...new Set(niepuste)];

    let propozycja;
    if (punktPoboru) propozycja = { zostaje: false, powod: "punkt_poboru", mozeWrocic: false };
    else if (wzorzec) propozycja = { zostaje: false, powod: "wzorzec", mozeWrocic: false };
    else if (zUkladu) propozycja = { zostaje: zUkladu[j].zostaje, mozeWrocic: false, powod: "naglowek" };
    else if (rodzaj === "stala") propozycja = { zostaje: false, powod: "stala", mozeWrocic: true };
    else if (naglowek !== null && naglowekIdentyfikatora(tekstNaglowka)) propozycja = { zostaje: false, powod: "naglowek", mozeWrocic: true };
    else if (rodzaj === "tekst" || rodzaj === "pusta") propozycja = { zostaje: false, powod: rodzaj, mozeWrocic: true };
    else if (rodzaj === "etykieta" && rozneWartosci.some(nazwaWlasna)) propozycja = { zostaje: false, powod: "nazwy", mozeWrocic: true };
    else propozycja = { zostaje: true, mozeWrocic: true };

    const ukryta = punktPoboru || wzorzec;
    const podtypy = new Map();
    for (const k of niepuste) {
      const t = podtypCzasu(k);
      if (t) podtypy.set(t, (podtypy.get(t) ?? 0) + 1);
    }
    let podtyp = "data_godzina";
    let najwiecej = -1;
    for (const t of ["data_godzina", "data", "godzina"]) {
      if ((podtypy.get(t) ?? 0) > najwiecej) {
        podtyp = t;
        najwiecej = podtypy.get(t) ?? 0;
      }
    }
    opisyRol.push({ naglowek: tekstNaglowka, rodzaj: rodzajRoli(niepuste), wartosci: rozneWartosci, podtyp });
    kolumny.push({
      indeks: j,
      numer: j + 1,
      rodzaj,
      nazwa: naglowek === null ? `kolumna_${j + 1}` : tekstNaglowka,
      nazwaWyjscie,
      nazwaZapis,
      nazwaZastapiona,
      zostaje: propozycja.zostaje,
      mozeWrocic: propozycja.mozeWrocic,
      ...(propozycja.zostaje ? {} : { powod: propozycja.powod }),
      wzorzec,
      kodPocztowy: !ukryta && niepuste.some(czyKodPocztowy),
      probka: ukryta ? [] : niepuste.slice(0, 3).map((k) => obetnij(k, MAKS_ZNAKOW_PROBKI)),
      punkty: punktPoboru ? [...new Set(niepuste.map(normalizujPunkt))] : [],
      rodzajRoli: opisyRol.at(-1).rodzaj,
    });
  }
  const role = zUkladu ? zUkladu.map((z) => z.rola ?? "nie_wiem") : proponujRole(opisyRol);
  kolumny.forEach((k, j) => {
    k.rola = role[j];
    k.rolaZrodlo = zUkladu ? "uklad" : "narzedzie";
  });
  return kolumny;
}

// --- Grupy kolejnych kolumn ----------------------------------------------------------------------

/**
 * Grupy kolejnych kolumn: co najmniej cztery kolumny tego samego rodzaju i z tą samą propozycją i rolą,
 * których nazwy z nagłówka różnią się tylko liczbą na końcu (H01 … H24). Zwraca
 * [{ od, do, indeksy, liczba }]. Plik bez nagłówka nie ma grup.
 */
export function grupujKolumny(kolumny, maNaglowek) {
  if (!maNaglowek) return [];
  const przedrostek = (k) => koncowkaLiczbowa(k.nazwa.trim())?.przedrostek;
  // Grupa ma jedną rolę (strona pokazuje jedną listę ról dla całej grupy): kolumna z inną propozycją roli
  // (na przykład liczby całkowite w kolumnie „godzina”) dzieli grupę.
  const ta_sama = (a, b) => a.rodzaj === b.rodzaj && a.zostaje === b.zostaje && a.powod === b.powod && a.rola === b.rola && a.rolaZrodlo === b.rolaZrodlo
    && przedrostek(a) !== undefined && przedrostek(a) === przedrostek(b);
  const grupy = [];
  for (let j = 0; j < kolumny.length; ) {
    let k = j;
    while (k + 1 < kolumny.length && ta_sama(kolumny[j], kolumny[k + 1])) k += 1;
    if (k - j + 1 >= 4) {
      grupy.push({ od: kolumny[j].nazwa, do: kolumny[k].nazwa, indeksy: kolumny.slice(j, k + 1).map((c) => c.indeks), liczba: k - j + 1 });
    }
    j = k + 1;
  }
  return grupy;
}

// --- Jednostka ---------------------------------------------------------------------------------------

const JEDNOSTKA_W_NAGLOWKU = /(?:^|[\s([])(kwh|wh|mwh)(?:$|[\s)\]])/i;

/**
 * Jednostka energii z nazw kolumn z ilością (role pobor, oddanie, wartosc, godziny_doby) w nawiasie
 * albo po odstępie („[kWh]”, „(Wh)”, „Pobór kWh”). Gdy kolumny podają różne jednostki, nie zgaduje.
 * `kolumny`: [{ nazwa (tekst nagłówka albo null), rola }]. Zwraca "kWh", "Wh", "MWh" albo null.
 */
export function jednostkaZNaglowkow(kolumny) {
  const znalezione = new Set();
  for (const k of kolumny) {
    if (!["pobor", "oddanie", "wartosc", "godziny_doby"].includes(k.rola) || k.nazwa === null) continue;
    const m = JEDNOSTKA_W_NAGLOWKU.exec(k.nazwa);
    if (m) znalezione.add(JEDNOSTKI_Z_NAGLOWKA.get(m[1].toLowerCase()));
  }
  return znalezione.size === 1 ? [...znalezione][0] : null;
}

/** Jednostka z kolumny z rolą `jednostka`, która ma jedną wartość: "kWh", "Wh", "MWh" albo null. */
export function jednostkaZKolumny(wartosci) {
  const rozne = [...new Set(wartosci.map((w) => w.trim()).filter((w) => w !== ""))];
  return rozne.length === 1 && JEDNOSTKI_Z_NAGLOWKA.get(rozne[0].toLowerCase()) === rozne[0] ? rozne[0] : null;
}

/** Postać pliku z ról kolumn, które zostają: doba_w_wierszu, kolumnowy, dlugi albo nieustalona. */
export function postacPliku(role) {
  if (role.includes("godziny_doby")) return "doba_w_wierszu";
  if (role.includes("pobor") || role.includes("oddanie")) return "kolumnowy";
  if (role.includes("wartosc")) return "dlugi";
  return "nieustalona";
}
