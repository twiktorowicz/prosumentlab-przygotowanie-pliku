// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Układy rozpoznane w trybie ogólnym: plik z eBOK PGE (`pge_ebok`), plik z przycisku „Pobierz
// dane” w eLiczniku (`elicznik_dane`) i arkusz albo plik z portalu Enei (`enea_portal`). Układ
// rozpoznany to tryb ogólny z gotową propozycją kolumn, stałymi rolami i liczeniem zakresu.
// Plik, który nie spełnia któregoś warunku układu, jest zwykłym plikiem `nieznany`, a nie błędem.
//
// Warunki (nagłówek porównywany po przycięciu spacji):
// - pge_ebok: kolejno KodPP, DataOdczytu, Kierunek, H01 … H24 (bez względu na wielkość liter);
//   DataOdczytu w każdym wierszu to istniejąca data RRRRMMDD; Kierunek po usunięciu odstępów
//   i kropek, małymi literami, to enczynnapobrana, enczynnaoddana albo enczynnazbilansowana;
//   każda niepusta komórka H01 … H24 jest liczbą (rodzaj `liczba`).
//   Propozycja: KodPP usunięta, reszta zostaje. Zakres z dób: doba liczy się, gdy ma wiersz
//   kierunku „pobrana” i wiersz kierunku „oddana”; seria zbilansowana nie wpływa na zakres,
//   ale ten sam dzień i kierunek z różnymi wartościami to sprzeczność. Narzędzie nie ocenia
//   wartości (pustej serii zbilansowanej ani dób z wartościami rozłożonymi w blokach).
// - elicznik_dane: kolejno Data, Strefa, Wartość, Rodzaj, Status; Rodzaj to „pobrana po
//   zbilansowaniu [kWh]” albo „oddana po zbilansowaniu [kWh]”; Data to RRRR-MM-DD G:MM albo
//   GG:MM z godziną 1–24 i minutami 00; każda niepusta komórka Wartość jest liczbą, a każda niepusta
//   komórka kolumn Strefa i Status spełnia warunek rodzaju `etykieta` (najwyżej 12 różnych wartości
//   itd.; to warunek komórek, nie wynik klasyfikacji kolumny, więc kolumna pusta i strefy „1”, „2”,
//   „3” go spełniają). Wszystkie pięć kolumn zostaje, także stałe. Zakres z godzin: znacznik to
//   koniec godziny, 24:00 kończy ostatnią godzinę tej samej doby. Strefy T1–T3 z pliku zakres bierze
//   po zamianie na nazwy z raportu godzinowego (etykiety-stref.js); sam plik zostaje bez zmian.
// - enea_portal: Dzień i jedna albo dwie kolumny spośród „Energia czynna pobrana (1.8.0) po
//   bilansowaniu” i „Energia czynna oddana (2.8.0) po bilansowaniu”; każda komórka kolumny Dzień
//   to RRRR-MM-DD GG:00:00 z godziną 00–23, opcjonalnie z dopiskiem „ czasu zimowego” albo
//   „ czasu letniego”; każda niepusta komórka kolumn energii jest liczbą. Wszystkie kolumny
//   zostają. Zakres z godzin: znacznik to koniec godziny, 00:00:00 kończy ostatnią godzinę
//   poprzedniej doby. Numer punktu poboru jest tylko w wierszach opisu nad nagłówkiem; narzędzie
//   szuka go wzorcem i trzyma w pamięci do porównania plików.
//
// Daty spoza lat 2010–2099 nie są istniejącymi datami układu (ograniczenie kosztu analizy
// zakresu, tak jak w pliku z eLicznika). Godzina powtórzona w dobie 25-godzinnej i brakująca
// w dobie 23-godzinnej jak w raporcie godzinowym (znacznik 3:00 dwa razy, brak znacznika 3:00).
//
// Zakres układu rozpoznanego jest liczony zawsze (jego kolumny są stałe, więc są wszystkie potrzebne do zakresu).
// Zakres godzinowy wymaga godziny z wartością poboru i wartością oddania (w jednym pliku albo w dwóch);
// gdy żadna godzina nie ma obu (pliki z jedną kolumną albo jednym kierunkiem), zakresu nie ma, jest uwaga
// ZAKRES_BRAK_KIERUNKU. Plik elicznik_dane bez energii pobranej albo bez oddanej nie dochodzi do zakresu: jest odrzucany przy
// odczycie (blad_brak_serii_dane), także gdy drugą serię ma inny plik zgłoszenia.
//
// Plik `nieznany` ma zakres liczony z dni (podstawa "dni", jak z dób pliku PGE), gdy każdy plik zgłoszenia
// ma po decyzjach klienta kolumnę z rolą `data` albo `data_godzina` i energię w jednej z postaci: kolumny
// `pobor` i `oddanie` (jedna albo obie), `wartosc` z `kierunek` albo `godziny_doby` z `kierunek`. Powód dni
// zamiast godzin: w nieznanym pliku nie wiemy, czy znacznik to początek, czy koniec godziny, ani czy czas
// jest w UTC; na poziomie dób prawie nie ma to skutku. Sprzeczności wartości (`blad_sprzeczne`) w takim
// zakresie nie sprawdzamy: zakres tylko informuje.

import { analizujZakres, analizujZakresDni } from "./zakres.js";
import {
  dwie, godzinaZZnacznika, istniejeGodzina, numerDnia, poprawnaDoba, porzadek, rokWZakresie, dobaZNumeru, zPorzadku,
} from "./kalendarz.js";
import { liczbaZCyfr } from "./kwoty.js";
import { przypiszWystapienia } from "./tauron.js";
import { zamienEtykietyStref } from "./etykiety-stref.js";
import { bezDiakrytykow, czyEtykieta, czyLiczba, dzienZCzasu, mikro, postacPorownywalna } from "./ogolny-wzorce.js";

// Operator sieci wynikający z układu; plik `nieznany` nie ma operatora, wybiera go klient.
export const OPERATOR_UKLADU = { pge_ebok: "pge_dystrybucja", elicznik_dane: "tauron_dystrybucja", enea_portal: "enea_operator" };

const normalizuj = (komorka) => komorka.trim().normalize("NFC");

// --- Nagłówki układów -------------------------------------------------------------------------

const NAGLOWEK_PGE = ["kodpp", "dataodczytu", "kierunek", ...Array.from({ length: 24 }, (_, i) => `h${dwie(i + 1)}`)];
const NAGLOWEK_DANE = ["Data", "Strefa", "Wartość", "Rodzaj", "Status"];
const NAGLOWEK_ENEA_POBOR = "Energia czynna pobrana (1.8.0) po bilansowaniu";
const NAGLOWEK_ENEA_ODDANIE = "Energia czynna oddana (2.8.0) po bilansowaniu";

const naglowekPge = (w) => w.length === NAGLOWEK_PGE.length && w.every((c, i) => normalizuj(c).toLowerCase() === NAGLOWEK_PGE[i]);
const naglowekDane = (w) => w.length === NAGLOWEK_DANE.length && w.every((c, i) => normalizuj(c) === NAGLOWEK_DANE[i]);
function naglowekEnea(w) {
  if (w.length < 2 || w.length > 3 || normalizuj(w[0]) !== "Dzień") return false;
  const reszta = w.slice(1).map(normalizuj);
  return reszta.every((c) => c === NAGLOWEK_ENEA_POBOR || c === NAGLOWEK_ENEA_ODDANIE) && new Set(reszta).size === reszta.length;
}

/** Czy wiersz komórek jest nagłówkiem któregoś układu rozpoznanego (pierwszeństwo przed regułą 90%). */
export const czyNaglowekUkladu = (wiersz) => naglowekPge(wiersz) || naglowekDane(wiersz) || naglowekEnea(wiersz);

// --- Komórki układów -----------------------------------------------------------------------------

const KIERUNKI_PGE = new Map([["enczynnapobrana", "pobrana"], ["enczynnaoddana", "oddana"], ["enczynnazbilansowana", "zbilansowana"]]);
const kierunekPge = (komorka) => KIERUNKI_PGE.get(komorka.replace(/[\s.]/g, "").toLowerCase()) ?? null;

const DATA_ZWARTA = /^(\d{4})(\d{2})(\d{2})$/;
function dobaIstniejaca(rok, miesiac, dzien) {
  return rokWZakresie(rok) && poprawnaDoba(rok, miesiac, dzien) ? { rok, miesiac, dzien } : null;
}
function dobaPge(komorka) {
  const m = DATA_ZWARTA.exec(komorka.trim());
  return m ? dobaIstniejaca(liczbaZCyfr(m[1]), liczbaZCyfr(m[2]), liczbaZCyfr(m[3])) : null;
}

const RODZAJE_DANE = new Map([["pobrana po zbilansowaniu [kWh]", "pobor"], ["oddana po zbilansowaniu [kWh]", "oddanie"]]);
const DATA_DANE = /^(\d{4})-(\d{2})-(\d{2}) (\d{1,2}):00$/;
// Znacznik z godziną 1–24: { rok, miesiac, dzien, godzina } albo null.
function znacznikDane(komorka) {
  const m = DATA_DANE.exec(komorka.trim());
  if (!m) return null;
  const doba = dobaIstniejaca(liczbaZCyfr(m[1]), liczbaZCyfr(m[2]), liczbaZCyfr(m[3]));
  const godzina = liczbaZCyfr(m[4]);
  return doba && godzina >= 1 && godzina <= 24 ? { ...doba, godzina } : null;
}

const DATA_ENEA = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):00:00(?: czasu (zimowego|letniego))?$/;
function znacznikEnea(komorka) {
  const m = DATA_ENEA.exec(komorka.trim());
  if (!m) return null;
  const doba = dobaIstniejaca(liczbaZCyfr(m[1]), liczbaZCyfr(m[2]), liczbaZCyfr(m[3]));
  const godzina = liczbaZCyfr(m[4]);
  return doba && godzina <= 23 ? { ...doba, godzina, dopisek: m[5] ?? null } : null;
}

/**
 * Sprawdzenie komórki czasu układu rozpoznanego dla wiersza nagłówka tego układu: funkcja, która
 * mówi, czy wiersz danych ma w kolumnie czasu układu postać czasu tego układu (data PGE, znacznik
 * z eLicznika, znacznik Enei). Dla wiersza, który nie jest nagłówkiem układu, null. Służy do
 * odcięcia wierszy pod tabelą (wiersz „Suma”) także wtedy, gdy krótka tabela nie ma jeszcze
 * rodzaju wzorcowego kolumny czasu.
 */
export function czasUkladuZNaglowka(wiersz) {
  if (naglowekPge(wiersz)) return (w) => dobaPge(w[1]) !== null;
  if (naglowekDane(wiersz)) return (w) => znacznikDane(w[0]) !== null;
  if (naglowekEnea(wiersz)) return (w) => znacznikEnea(w[0]) !== null;
  return null;
}

// Każda niepusta komórka kolumn `od` … `do` (włącznie) jest liczbą w rozumieniu rodzaju `liczba`.
// Kolumny układu rozpoznanego są stałe i klient nie widzi ich listy, więc dziwna komórka w kolumnie
// z ilościami musi odesłać plik do układu `nieznany`, który ma listę kolumn i potwierdzenie.
const liczbyWKolumnach = (dane, od, doKolumny) => dane.every((w) => {
  for (let j = od; j <= doKolumny; j++) if (w[j].trim() !== "" && !czyLiczba(w[j])) return false;
  return true;
});

// Niepuste komórki kolumny `j` spełniają warunek rodzaju `etykieta` (najwyżej 12 różnych wartości itd.).
const etykietyWKolumnie = (dane, j) => czyEtykieta(dane.map((w) => w[j].trim()).filter((k) => k !== ""));

/**
 * Układ pliku: "pge_ebok", "elicznik_dane", "enea_portal" albo "nieznany". `tabela`: z ogolny-tabela.js.
 * Poza nagłówkiem i kolumnami czasu i kierunku układ wymaga, żeby komórki kolumn z ilościami były
 * liczbami (PGE: H01–H24, Enea: kolumny energii, eLicznik: Wartość) i żeby kolumny Strefa i Status
 * pliku z eLicznika miały rodzaj etykiety. Plik, który tego nie spełnia, jest plikiem `nieznany`.
 */
export function rozpoznajUklad(tabela) {
  const n = tabela.naglowek;
  const dane = tabela.dane;
  if (!n) return "nieznany";
  if (naglowekPge(n) && dane.every((w) => dobaPge(w[1]) !== null && kierunekPge(w[2]) !== null) && liczbyWKolumnach(dane, 3, 26)) return "pge_ebok";
  if (naglowekDane(n) && dane.every((w) => znacznikDane(w[0]) !== null && RODZAJE_DANE.has(w[3].trim()))
    && liczbyWKolumnach(dane, 2, 2) && etykietyWKolumnie(dane, 1) && etykietyWKolumnie(dane, 4)) return "elicznik_dane";
  if (naglowekEnea(n) && dane.every((w) => znacznikEnea(w[0]) !== null) && liczbyWKolumnach(dane, 1, n.length - 1)) return "enea_portal";
  return "nieznany";
}

/**
 * Czy w tabeli układu `elicznik_dane` brakuje energii pobranej albo oddanej: żaden wiersz nie ma rodzaju „pobrana po
 * zbilansowaniu” albo żaden nie ma rodzaju „oddana po zbilansowaniu”. Plik z eLicznika ma obie serie w jednym pliku,
 * a raport liczy się z obu, więc plik z jedną serią jest odrzucany przy odczycie (także gdy drugą serię ma inny plik).
 * Tabela bez wierszy danych nie ma żadnej serii.
 */
export function brakSeriiDane(tabela) {
  const serie = new Set(tabela.dane.map((w) => RODZAJE_DANE.get(w[3].trim())));
  return !(serie.has("pobor") && serie.has("oddanie"));
}

/**
 * Propozycja kolumn układu rozpoznanego: dla każdej kolumny { zostaje, rola } (rola null dla
 * kolumny usuniętej). Role z tabeli układów: PGE: DataOdczytu data, Kierunek kierunek, H01–H24
 * godziny_doby; eLicznik: Data data_godzina, Strefa strefa, Wartość wartosc, Rodzaj kierunek,
 * Status inna; Enea: Dzień data_godzina, kolumna poboru pobor, kolumna oddania oddanie.
 */
export function propozycjaUkladu(uklad, naglowek) {
  if (uklad === "pge_ebok") {
    return naglowek.map((_, i) => ({ zostaje: i > 0, rola: i === 0 ? null : i === 1 ? "data" : i === 2 ? "kierunek" : "godziny_doby" }));
  }
  if (uklad === "elicznik_dane") {
    return ["data_godzina", "strefa", "wartosc", "kierunek", "inna"].map((rola) => ({ zostaje: true, rola }));
  }
  if (uklad === "enea_portal") {
    return naglowek.map((c, i) => ({ zostaje: true, rola: i === 0 ? "data_godzina" : normalizuj(c) === NAGLOWEK_ENEA_POBOR ? "pobor" : "oddanie" }));
  }
  return null;
}

// --- Dane do zakresu --------------------------------------------------------------------------

const znacznikKonca = (doba, godzinaPoczatku) => {
  const koniec = godzinaPoczatku + 1;
  if (koniec < 24) return `${doba.rok}-${dwie(doba.miesiac)}-${dwie(doba.dzien)} ${dwie(koniec)}:00`;
  const nastepna = dobaZNumeru(numerDnia(doba) + 1);
  return `${nastepna.rok}-${dwie(nastepna.miesiac)}-${dwie(nastepna.dzien)} 00:00`;
};

// Wiersz zakresu w postaci, jaką czyta analizujZakres: seria, wartość (milionowe części
// jednostki), strefa, godzina początku, wystąpienie i porządek.
function wiersz(seria, wartosc, strefa, doba, godzina, znacznik) {
  return { seria, wh: wartosc, strefa, kompletnosc: "", doba, godzina, wystapienie: 1, znacznik };
}

// `popraw` (opcjonalnie) zmienia wystąpienie godziny po ustaleniu ich z kolejności wierszy; skrajne
// godziny pliku liczone są dopiero po tej poprawce.
function zbierz(wiersze, popraw = null) {
  for (const seria of ["pobor", "oddanie"]) przypiszWystapienia(wiersze.filter((w) => w.seria === seria));
  if (popraw !== null) popraw();
  const istniejace = wiersze.filter((w) => istniejeGodzina(w.doba, w.godzina, w.wystapienie));
  const skrajne = istniejace.length > 0 ? istniejace : wiersze;
  let pierwszy = Infinity;
  let ostatni = -Infinity;
  for (const w of skrajne) {
    if (w.porzadek < pierwszy) pierwszy = w.porzadek;
    if (w.porzadek > ostatni) ostatni = w.porzadek;
  }
  return { typ: "godziny", wiersze, pierwszyPorzadek: pierwszy, ostatniPorzadek: ostatni };
}

// Strefa w wierszach zakresu to etykieta po zamianie oznaczeń T1–T3 na nazwy z raportu godzinowego (etykiety-stref.js):
// ciąg miesięcy i kontrola grupy taryfowej liczą na tych samych etykietach co raport. Plik wyjściowy zostaje z T1–T3.
function godzinoweEliczniku(tabela) {
  const odczytane = [];
  for (const w of tabela.dane) {
    const wartosc = mikro(w[2]);
    if (wartosc === null) continue;
    const { doba, godzina } = godzinaZZnacznika(znacznikDane(w[0]));
    odczytane.push({ seria: RODZAJE_DANE.get(w[3].trim()), wartosc, strefa: w[1].trim(), doba, godzina });
  }
  const etykiety = zamienEtykietyStref(odczytane);
  const wiersze = odczytane.map((o, i) => wiersz(o.seria, o.wartosc, etykiety[i], o.doba, o.godzina, znacznikKonca(o.doba, o.godzina)));
  return zbierz(wiersze);
}

function godzinoweEnei(tabela) {
  const serie = tabela.naglowek.map((c, i) => (i === 0 ? null : normalizuj(c) === NAGLOWEK_ENEA_POBOR ? "pobor" : "oddanie"));
  const wiersze = [];
  const dopiski = [];
  for (const w of tabela.dane) {
    const z = znacznikEnea(w[0]);
    const { doba, godzina } = godzinaZZnacznika(z);
    for (let j = 1; j < serie.length; j++) {
      const wartosc = mikro(w[j]);
      if (wartosc === null) continue;
      const nowy = wiersz(serie[j], wartosc, "", doba, godzina, znacznikKonca(doba, godzina));
      wiersze.push(nowy);
      dopiski.push(z.dopisek);
    }
  }
  // Dopisek przy drugiej godzinie 3:00 doby 25-godzinnej wskazuje wystąpienie wprost.
  return zbierz(wiersze, () => {
    wiersze.forEach((w, i) => {
      if (dopiski[i] !== null && w.godzina === 2 && w.wystapienie !== (dopiski[i] === "zimowego" ? 2 : 1)) {
        w.wystapienie = dopiski[i] === "zimowego" ? 2 : 1;
        w.porzadek = porzadek(w.doba, w.godzina, w.wystapienie);
      }
    });
  });
}

function dobowePge(tabela) {
  const wpisy = [];
  let pierwszy = Infinity;
  let ostatni = -Infinity;
  for (const w of tabela.dane) {
    const doba = dobaPge(w[1]);
    const numer = numerDnia(doba);
    const p = porzadek(doba, 0, 1);
    if (p < pierwszy) pierwszy = p;
    if (p > ostatni) ostatni = p;
    wpisy.push({ kierunek: kierunekPge(w[2]), numer, doba, wartosci: w.slice(3, 27).map(postacPorownywalna).join("|") });
  }
  return { typ: "dni", wpisy, pierwszyPorzadek: pierwszy, ostatniPorzadek: ostatni };
}

const PODSTAWY = { pge_ebok: "dni", elicznik_dane: "godziny", enea_portal: "godziny", nieznany: "dni" };

/**
 * Dane pliku do liczenia zakresu: { typ: "godziny", wiersze, pierwszyPorzadek, ostatniPorzadek }
 * albo { typ: "dni", wpisy, … }. Tylko dla układu rozpoznanego (plik `nieznany`: daneZakresuNieznany).
 */
export function daneZakresu(uklad, tabela) {
  if (uklad === "pge_ebok") return dobowePge(tabela);
  if (uklad === "elicznik_dane") return godzinoweEliczniku(tabela);
  if (uklad === "enea_portal") return godzinoweEnei(tabela);
  return null;
}

// Plik `nieznany`: kolumny, które czyta zakres z dni. `kolumny`: [{ indeks, rola }] kolumn, które zostają po decyzjach
// klienta (w kolejności z pliku). Zwraca { data (indeks pierwszej kolumny `data` albo `data_godzina` albo -1),
// pobor, oddanie (listy indeksów), kierunek (indeks pierwszej kolumny `kierunek` albo -1), wartosci (indeksy kolumn
// `wartosc` i `godziny_doby`, tylko gdy jest kolumna `kierunek`), klucz }. `klucz` identyfikuje dane zakresu:
// zmiana innej kolumny (rola `inna`, `strefa`, usunięcie) go nie zmienia, więc nie liczy zakresu od nowa.
export function kolumnyZakresuNieznany(kolumny) {
  const indeksy = (...role) => kolumny.filter((k) => role.includes(k.rola)).map((k) => k.indeks);
  const data = indeksy("data", "data_godzina")[0] ?? -1;
  const pobor = indeksy("pobor");
  const oddanie = indeksy("oddanie");
  const kierunek = indeksy("kierunek")[0] ?? -1;
  const wartosci = kierunek === -1 ? [] : indeksy("wartosc", "godziny_doby");
  return { data, pobor, oddanie, kierunek, wartosci, klucz: [data, pobor, oddanie, kierunek, wartosci].map(String).join("|") };
}

const BIT_POBOR = 1;
const BIT_ODDANIE = 2;
const BIT_INNA_GODZINA = 4;

// Plik `nieznany`: dane do zakresu z dni. Zwraca { typ: "dni", pobor, oddanie, pierwszyPorzadek, ostatniPorzadek }
// (`pobor` i `oddanie` to mapy porządku północy doby na wiersz { porzadek, znacznik }, jak w analizie z dób
// pliku PGE) albo null, gdy plik nie spełnia warunków zakresu (brak kolumny z datą albo z energią w żadnej
// z postaci). Jeden przebieg po wierszach zbiera dane na dobę (maska bitów), bez obiektu na wiersz.
//
// Dzień to data z pierwszej (w kolejności z pliku) kolumny z rolą `data` albo `data_godzina`, odczytana
// z komórki bez godziny, bez przesunięcia strefy i bez przeliczania czasu; wiersz bez istniejącej daty z lat
// 2010–2099 (jak w układach rozpoznanych) nie liczy się do zakresu. Pobór i oddanie w wierszu to niepusta
// komórka którejkolwiek kolumny `pobor` (albo `oddanie`); w postaci z kolumną `kierunek` (pierwszą z pliku)
// wartość z „pob” (i bez „odd”) to pobór, z „odd” (i bez „pob”) oddanie, po zamianie jak w rolach: małe litery,
// bez znaków diakrytycznych, „ł” na „l”; inna wartość nie liczy się do zakresu, a wiersz liczy się, gdy
// niepusta jest którakolwiek kolumna `wartosc` albo `godziny_doby`.
//
// Skrajna doba: gdy w pliku jest wiersz z godziną inną niż 00:00 i 24:00, pierwsza i ostatnia doba danych pliku
// (z istniejącą datą), w której każdy wiersz ma godzinę 00:00 albo 24:00, nie liczy się do zakresu ani do okresu
// danych. Plik ze znacznikiem końca godziny za cały miesiąc kończy się wierszem z północą następnego dnia i nie ma
// przez to dostać uwagi o niepełnym zakresie. Plik, w którym każda komórka daty ma północ (dane dobowe, doba w
// wierszu, godzina w osobnej kolumnie), tej reguły nie uruchamia, bo żadna doba nie jest wtedy skrajna z powodu
// znacznika; komórka z samą datą nie ma godziny i też jej nie uruchamia.
export function daneZakresuNieznany(tabela, kolumny) {
  const { data, pobor, oddanie, kierunek, wartosci } = kolumnyZakresuNieznany(kolumny);
  if (data === -1 || (pobor.length + oddanie.length === 0 && wartosci.length === 0)) return null;
  const niepusta = (w, lista) => lista.some((j) => w[j].trim() !== "");

  const maski = new Map(); // porządek północy doby -> bity: pobór, oddanie, godzina inna niż północ
  let pierwsza = Infinity;
  let ostatnia = -Infinity;
  let godzinaInna = false;
  let biezacaDoba = null; // rekordy pliku idą zwykle po kolei, więc maskę bieżącej doby trzymamy w zmiennej
  let biezacaMaska = 0;
  for (const w of tabela.dane) {
    const dzien = dzienZCzasu(w[data]);
    if (dzien === null || !rokWZakresie(dzien.rok) || !poprawnaDoba(dzien.rok, dzien.miesiac, dzien.dzien)) continue;
    const p = porzadek(dzien, 0, 1);
    if (p !== biezacaDoba) {
      if (biezacaDoba !== null) maski.set(biezacaDoba, biezacaMaska);
      biezacaDoba = p;
      biezacaMaska = maski.get(p) ?? 0;
      if (p < pierwsza) pierwsza = p;
      if (p > ostatnia) ostatnia = p;
    }
    if (dzien.innaGodzina) {
      godzinaInna = true;
      biezacaMaska |= BIT_INNA_GODZINA;
    }
    if ((biezacaMaska & (BIT_POBOR | BIT_ODDANIE)) === (BIT_POBOR | BIT_ODDANIE)) continue; // doba ma już oba kierunki
    if (niepusta(w, pobor)) biezacaMaska |= BIT_POBOR;
    if (niepusta(w, oddanie)) biezacaMaska |= BIT_ODDANIE;
    if (wartosci.length > 0 && niepusta(w, wartosci)) {
      const rodzaj = bezDiakrytykow(w[kierunek].trim());
      const pob = rodzaj.includes("pob");
      const odd = rodzaj.includes("odd");
      if (pob && !odd) biezacaMaska |= BIT_POBOR;
      if (odd && !pob) biezacaMaska |= BIT_ODDANIE;
    }
  }
  if (biezacaDoba !== null) maski.set(biezacaDoba, biezacaMaska);

  const wynik = { typ: "dni", pobor: new Map(), oddanie: new Map(), pierwszyPorzadek: Infinity, ostatniPorzadek: -Infinity };
  for (const [p, maska] of maski) {
    if (godzinaInna && (p === pierwsza || p === ostatnia) && (maska & BIT_INNA_GODZINA) === 0) continue; // skrajna doba
    if ((maska & (BIT_POBOR | BIT_ODDANIE)) === 0) continue;
    const { rok, miesiac, dzien } = zPorzadku(p).doba;
    const wiersz = { porzadek: p, znacznik: `${rok}-${dwie(miesiac)}-${dwie(dzien)}` };
    if (maska & BIT_POBOR) wynik.pobor.set(p, wiersz);
    if (maska & BIT_ODDANIE) wynik.oddanie.set(p, wiersz);
    if (p < wynik.pierwszyPorzadek) wynik.pierwszyPorzadek = p;
    if (p > wynik.ostatniPorzadek) wynik.ostatniPorzadek = p;
  }
  return wynik;
}

// --- Zakres zestawu plików ---------------------------------------------------------------------

const bezStref = (lista) => lista.filter((u) => !u.kod.startsWith("ZAKRES_"));

// Czy w plikach jest godzina z wartością poboru i wartością oddania.
function jestObaKierunki(pliki) {
  const pobor = new Set();
  const oddanie = new Set();
  for (const p of pliki) {
    for (const w of p.dane.wiersze) {
      if (!istniejeGodzina(w.doba, w.godzina, w.wystapienie)) continue;
      (w.seria === "pobor" ? pobor : oddanie).add(w.porzadek);
    }
  }
  for (const p of pobor) if (oddanie.has(p)) return true;
  return false;
}

// Dni z plików PGE połączone dla analizy z dób.
function polaczDni(pliki) {
  const kierunki = { pobrana: new Map(), oddana: new Map(), zbilansowana: new Map() };
  const konflikty = [];
  for (const p of pliki) {
    for (const w of p.dane.wpisy) {
      const mapa = kierunki[w.kierunek];
      const istniejacy = mapa.get(w.numer);
      const wiersz = { porzadek: porzadek(w.doba, 0, 1), znacznik: `${w.doba.rok}-${dwie(w.doba.miesiac)}-${dwie(w.doba.dzien)}`, wartosci: w.wartosci };
      if (!istniejacy) mapa.set(w.numer, wiersz);
      else if (istniejacy.wartosci !== w.wartosci) konflikty.push(wiersz);
    }
  }
  const klucze = (mapa) => new Map([...mapa.values()].map((w) => [w.porzadek, w]));
  return { godziny: { pobor: klucze(kierunki.pobrana), oddanie: klucze(kierunki.oddana) }, konflikty, nakladanie: { strefa: false, kompletnosc: false } };
}

// Doby plików `nieznany` połączone dla analizy z dób (bez sprzeczności: zakres tylko informuje).
function polaczDniNieznane(pliki) {
  const pobor = new Map();
  const oddanie = new Map();
  for (const p of pliki) {
    for (const [k, w] of p.dane.pobor) if (!pobor.has(k)) pobor.set(k, w);
    for (const [k, w] of p.dane.oddanie) if (!oddanie.has(k)) oddanie.set(k, w);
  }
  return { godziny: { pobor, oddanie }, konflikty: [], nakladanie: { strefa: false, kompletnosc: false } };
}

// Czy w połączonych dobach jest doba z wartością poboru i wartością oddania.
const jestDobaZObomaKierunkami = ({ godziny }) => [...godziny.pobor.keys()].some((k) => godziny.oddanie.has(k));

/**
 * Zakres, punkt poboru i sprzeczności dla zestawu plików jednego zgłoszenia.
 * `uklad`: układ wszystkich plików; `pliki`: [{ ppe, dane }], gdzie `ppe` to numer punktu poboru
 * (tylko w pamięci) albo null, a `dane` to wynik daneZakresu (układy rozpoznane) albo daneZakresuNieznany
 * (plik `nieznany`; null, gdy plik nie spełnia warunków zakresu, a wtedy zakresu zestawu nie ma i `dane`
 * innych plików nie są czytane). Zwraca { blokady, ppePorownane, uwagi, zakres, pelneDoby, miesiacePlikow, etykietyCiagu }
 * (przy zmianie grupy w pliku „Pobierz dane” także `zmianaGrupy`, zakres.js):
 * `zakres` to obiekt z kluczem `podstawa` albo null (zakresu nie liczymy, brak kierunku, brak danych);
 * `pelneDoby` to zbiór numerów dób z pełnymi danymi (dla pge_ebok i `nieznany` z dób liczonych do zakresu, dla
 * pozostałych z godzin) albo null, gdy zakresu nie ma.
 */
export function analizujZestaw(uklad, pliki) {
  const identyfikatory = (p) => (p.ppe === null ? null : { ppe: p.ppe, platnik: "" });
  // Każdy plik układu rozpoznanego ma dane do zakresu (jego kolumny są stałe); plik `nieznany` ma je tylko
  // wtedy, gdy spełnia warunki zakresu z dni, a zakres zestawu jest wtedy, gdy spełniają je wszystkie pliki.
  const liczyc = pliki.length > 0 && (uklad !== "nieznany" || pliki.every((p) => Boolean(p.dane)));
  if (!liczyc) {
    // Tylko porównanie punktów poboru: pliki bez wierszy nie mają godzin.
    const a = analizujZakres(pliki.map((p) => ({ wiersze: [], identyfikatory: identyfikatory(p), pierwszyPorzadek: 0, ostatniPorzadek: 0 })));
    return { blokady: a.blokady, ppePorownane: a.ppePorownane, uwagi: [], zakres: null, pelneDoby: null, miesiacePlikow: null };
  }
  const opis = pliki.map((p) => ({ identyfikatory: identyfikatory(p), pierwszyPorzadek: p.dane.pierwszyPorzadek, ostatniPorzadek: p.dane.ostatniPorzadek }));
  let analiza;
  let brakKierunku;
  let bezDni = false;
  if (uklad === "pge_ebok" || uklad === "nieznany") {
    const polaczone = uklad === "pge_ebok" ? polaczDni(pliki) : polaczDniNieznane(pliki);
    analiza = analizujZakresDni(opis, polaczone);
    brakKierunku = !jestDobaZObomaKierunkami(polaczone);
    bezDni = uklad === "nieznany" && polaczone.godziny.pobor.size === 0 && polaczone.godziny.oddanie.size === 0;
  } else {
    analiza = analizujZakres(opis.map((o, i) => ({ ...o, wiersze: pliki[i].dane.wiersze })), { zmianaGrupy: uklad === "elicznik_dane" });
    brakKierunku = !jestObaKierunki(pliki);
  }
  const wspolne = { blokady: analiza.blokady, ppePorownane: analiza.ppePorownane };
  // Plik `nieznany`, w którym żaden wiersz nie dał dnia z poborem ani z oddaniem (kierunek bez „pob” i „odd”, kolumna
  // daty bez dat, daty spoza lat 2010–2099): zakresu nie ma i uwagi o jednym kierunku też, bo nie ma żadnego kierunku.
  if (bezDni) {
    return { ...wspolne, uwagi: [], zakres: null, pelneDoby: null, miesiacePlikow: null };
  }
  if (brakKierunku) {
    return { ...wspolne, uwagi: [{ kod: "ZAKRES_BRAK_KIERUNKU" }, ...bezStref(analiza.uwagi)], zakres: null, pelneDoby: null, miesiacePlikow: null };
  }
  return {
    ...wspolne,
    uwagi: analiza.uwagi,
    zakres: { podstawa: PODSTAWY[uklad], ...analiza.zakres },
    pelneDoby: analiza.pelneDoby,
    miesiacePlikow: analiza.miesiacePlikow,
    // Etykiety stref ostatniego miesiąca ciągu (po zamianie T1–T3, etykiety-stref.js), do sprawdzenia grupy taryfowej
    // z formularza. Tylko plik „Pobierz dane” ma etykiety stref, które znamy; PGE (zakres z dób), Enea (kolumny bez stref)
    // i plik `nieznany` dają null, nie zbiór pustych etykiet. Null także bez ciągu pełnych miesięcy.
    etykietyCiagu: uklad === "elicznik_dane" ? analiza.etykietyCiagu ?? null : null,
    ...(analiza.zmianaGrupy && { zmianaGrupy: analiza.zmianaGrupy }),
  };
}
