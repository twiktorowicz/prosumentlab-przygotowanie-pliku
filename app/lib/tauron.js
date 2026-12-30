// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Plik godzinowy z eLicznika Taurona: rozpoznanie, sprawdzenia, usunięcie numerów i bezpiecznik.
//
// Dwa warianty nagłówka:
// - surowy, 7 kolumn: plik prosto z eLicznika, z numerem płatnika i numerem PPE;
// - bez numerów (bez_numerow), 5 kolumn: bez tych numerów; przechodzi bez zmian.
// Separator średnik, bez cudzysłowów, puste linie pomijane. Koniec linii to LF poprzedzony
// dowolną liczbą CR (LF, CRLF, a także CR CR LF, który zostaje po przejściu pliku przez pocztę).
// Numer wiersza w komunikatach to numer linii w pliku (nagłówek zwykle ma numer 1).
//
// Narzędzie sprawdza tylko tyle, ile trzeba do podglądu, zakresu i bezpiecznika. Ciągłości
// serii, kolejności wierszy i godzin nieistniejących nie traktuje jako błędów: wpływają tylko
// na liczbę pełnych miesięcy. Pola wiersza przechodzą do wyniku bez zmian.
//
// Numery płatnika i PPE są trzymane tylko w zmiennej, do porównania plików w tym samym
// zgłoszeniu. Nie są nigdzie pokazywane, zapisywane ani przekształcane, także w skrót.

import { rozbierzZnacznik, godzinaZZnacznika, porzadek, dobaZmianyNaZimowy, numerDnia, istniejeGodzina } from "./kalendarz.js";
import { liczbaZCyfr } from "./kwoty.js";
import { sprawdzBezpiecznik } from "./bezpiecznik.js";
import { podzielNaLinie } from "./dekodowanie.js";

export const NAGLOWEK_SUROWY =
  "Nr platnika;Nr punktu poboru energii;Rodzaj energii;Data i godzina;Strefa;Wartosc[kWh/kvar];Kompletnosc[%]";
export const NAGLOWEK_BEZ_NUMEROW = "Rodzaj energii;Data i godzina;Strefa;Wartosc[kWh/kvar];Kompletnosc[%]";
export const USUNIETE_KOLUMNY = ["Nr platnika", "Nr punktu poboru energii"];
// Najwięcej wierszy danych w pliku wejściowym, także tych serii, które narzędzie usuwa: rok
// przestępny z sześcioma seriami ma 52 704 wiersze.
export const LIMIT_WIERSZY = 60000;

// Dokładnie te sześć nazw serii, które eLicznik dopisuje do raportu godzinowego, gdy klient
// zaznaczy odpowiednie pola; każda inna to błąd. Słownik to Map, więc nazwy wbudowane w każdy
// obiekt JS (constructor, toString, __proto__ i podobne) nie są znaną serią. Do raportu
// potrzebne są dwie serie: energia pobrana i oddana. O tym, które trafią do pliku wyjściowego,
// decyduje cały plik:
// - jest choć jeden wiersz „netto” (energia po zbilansowaniu): zostają tylko serie „netto”, a bez
//   kompletu „netto” plik jest odrzucony;
// - nie ma żadnego wiersza „netto”, a są obie serie energii czynnej bez zbilansowania: zostają te
//   dwie, bez zmiany wartości, a zakres, porównanie plików i sumy liczą się z różnicy (zbilansuj).
// Pozostałe serie narzędzie sprawdza wiersz po wierszu jak resztę pliku, ale usuwa z wyniku
// i podaje ich nazwy w usunieteSerie.
const SERIE = new Map([
  ["energia czynna oddana netto", "oddanie"],
  ["energia czynna pobrana netto", "pobor"],
  ["energia czynna oddana", "oddana_bez_bilansu"],
  ["energia czynna pobrana", "pobrana_bez_bilansu"],
  ["energia bierna indukcyjna pobrana", "bierna_indukcyjna"],
  ["energia bierna pojemnościowa pobrana", "bierna_pojemnosciowa"],
]);
const CZYNNE = new Set(["oddanie", "pobor"]);
const CZYNNE_PRZED_BILANSEM = new Set(["oddana_bez_bilansu", "pobrana_bez_bilansu"]);
// Etykieta strefy: pierwszy znak to litera; dalej litery, cyfry 0–9, myślniki i pojedyncze
// spacje (bez spacji na końcu); najwyżej 2 cyfry; od 2 do 40 znaków; najwyżej 8 różnych etykiet
// w pliku. Etykiety G13 z eLicznika to nazwy stref („Reszta dnia”); etykiet innych taryf nie
// znamy, więc reguła dopuszcza też „Strefa 1” albo „T1”. Numer, adres ani formuła arkusza
// („=SUMA”) nie przejdą. Etykieta dłuższa niż 80 jednostek UTF-16 (40 znaków spoza BMP) jest
// odrzucana przed rozbiciem na znaki, a etykieta już sprawdzona nie jest sprawdzana ponownie.
const STREFA = /^\p{L}(?:[\p{L}0-9-]| (?! |$))*$/u;
const MAKS_CYFR_STREFY = 2;
const MAKS_ETYKIET = 8;
const MAKS_JEDNOSTEK_STREFY = 80;
// Wartość w kWh w jednej godzinie: najwyżej trzy cyfry przed przecinkiem (do 999,999 kWh).
const WARTOSC = /^(\d{1,3})(?:,(\d{1,3}))?$/;
// Kompletność w procentach, od 0 do 100.
const KOMPLETNOSC = /^(\d{1,3})(?:,(\d{1,2}))?$/;

const blad = (kod, wiersz) => (wiersz === undefined ? { ok: false, kod } : { ok: false, kod, wiersz });

// Plik tekstowy bez żadnego z dwóch nagłówków: inny raport z eLicznika, jeśli pierwsza linia
// ma średniki i nazwy kolumn eLicznika; w pozostałych przypadkach plik innego operatora.
function nieznanyNaglowek(linia) {
  if (linia.includes(";") && linia.includes("Rodzaj energii") && linia.includes("Wartosc[kWh/kvar]")) {
    return blad("blad_naglowek");
  }
  return blad("blad_inny_operator");
}

// Wartość w kWh z trzema miejscami (albo mniej) jako liczba całkowita Wh: "2,141" -> 2141.
function naWh(m) {
  return liczbaZCyfr(m[1]) * 1000 + (m[2] ? liczbaZCyfr(m[2].padEnd(3, "0")) : 0);
}

// Kompletność od 0 do 100: 100 tylko z zerami po przecinku.
function kompletnoscWZakresie(m) {
  const calosc = liczbaZCyfr(m[1]);
  return calosc < 100 || (calosc === 100 && !/[1-9]/.test(m[2] ?? ""));
}

// Sprawdzona kompletność w setnych częściach procenta: "87,5" -> 8750.
function setneProcenta(kompletnosc) {
  const m = KOMPLETNOSC.exec(kompletnosc);
  return liczbaZCyfr(m[1]) * 100 + liczbaZCyfr((m[2] ?? "").padEnd(2, "0"));
}

const tenSamDzien = (a, b) => a.rok === b.rok && a.miesiac === b.miesiac && a.dzien === b.dzien;

// Godzina 2:00–3:00 w dobie zmiany czasu na zimowy występuje dwa razy (znacznik 03:00 dwa razy).
// Gdy seria ma oba wiersze, wystąpienia idą w kolejności z pliku: pierwszy wiersz to pierwsze
// wystąpienie, każdy następny drugie. Pojedynczy wiersz rozstrzyga sąsiedni wiersz tej samej
// serii: poprzedni 02:00 albo następny 03:00 oznacza pierwsze wystąpienie (czas letni), następny
// 04:00 drugie (czas zimowy). Bez takiego sąsiada: pierwsze wystąpienie.
// Jeden przebieg po serii: wiersze tej godziny zebrane według dnia, potem przypisane grupami.
export function przypiszWystapienia(seria) {
  const grupy = new Map();
  seria.forEach((w, i) => {
    if (w.godzina !== 2 || !dobaZmianyNaZimowy(w.doba)) return;
    const dzien = numerDnia(w.doba);
    if (!grupy.has(dzien)) grupy.set(dzien, []);
    grupy.get(dzien).push(i);
  });
  for (const indeksy of grupy.values()) {
    if (indeksy.length >= 2) {
      indeksy.forEach((i, j) => {
        seria[i].wystapienie = j === 0 ? 1 : 2;
      });
      continue;
    }
    const i = indeksy[0];
    const w = seria[i];
    const poprzedni = seria[i - 1];
    const nastepny = seria[i + 1];
    if (poprzedni && tenSamDzien(poprzedni.doba, w.doba) && poprzedni.godzina === 1) w.wystapienie = 1;
    else if (nastepny && tenSamDzien(nastepny.doba, w.doba) && nastepny.godzina === 3) w.wystapienie = 2;
    else w.wystapienie = 1;
  }
  for (const w of seria) w.porzadek = porzadek(w.doba, w.godzina, w.wystapienie);
}

// Bilans godzinowy serii bez zbilansowania: pobór = max(pobrana − oddana, 0), oddanie = max(oddana −
// pobrana, 0), w Wh. Parę tworzą wiersze tej samej godziny z obu serii (pole porzadek, więc pierwsze
// i drugie wystąpienie 03:00 w dobie zmiany czasu na zimowy to dwie godziny); gdy godzina stoi w serii
// kilka razy, pierwszy z pierwszym, drugi z drugim. Nadmiarowy wiersz jednej serii tworzy parę z ostatnim
// wierszem drugiej. Każda para daje wiersz w obu seriach, „pobor” i „oddanie”, więc porównanie godzin
// (zakres.js) widzi różne różnice w jednej godzinie jako sprzeczność, tak jak w pliku „netto”. Oba wiersze
// pary mają niższą z dwóch kompletności, w zapisie z pliku. Godzina bez żadnego wiersza w drugiej serii
// nie ma bilansu i odpada. Wiersze wejściowe zostają bez zmian.
function zbilansuj(wiersze) {
  const godziny = { oddana_bez_bilansu: new Map(), pobrana_bez_bilansu: new Map() };
  for (const w of wiersze) {
    const mapa = godziny[w.seria];
    if (mapa.has(w.porzadek)) mapa.get(w.porzadek).push(w);
    else mapa.set(w.porzadek, [w]);
  }
  // Wiersz -> wiersze drugiej serii, z którymi tworzy pary (kilka tylko dla ostatniego wiersza godziny).
  const pary = new Map(wiersze.map((w) => [w, []]));
  for (const [p, oddane] of godziny.oddana_bez_bilansu) {
    const pobrane = godziny.pobrana_bez_bilansu.get(p);
    if (!pobrane) continue;
    for (let i = 0; i < Math.max(oddane.length, pobrane.length); i++) {
      const oddany = oddane[Math.min(i, oddane.length - 1)];
      const pobrany = pobrane[Math.min(i, pobrane.length - 1)];
      pary.get(oddany).push(pobrany);
      pary.get(pobrany).push(oddany);
    }
  }
  return wiersze.flatMap((w) => pary.get(w).map((drugi) => {
    const { kompletnosc, niepelna } = setneProcenta(drugi.kompletnosc) < setneProcenta(w.kompletnosc) ? drugi : w;
    return {
      ...w,
      seria: w.seria === "pobrana_bez_bilansu" ? "pobor" : "oddanie",
      wh: Math.max(w.wh - drugi.wh, 0),
      kompletnosc,
      niepelna,
    };
  }));
}

export function czytajTauron(tekst) {
  const linie = podzielNaLinie(tekst);
  let i = linie.findIndex((l) => l.trim() !== "");
  // Pusty plik (zero bajtów albo same puste linie) to plik, którego narzędzie nie odczytało.
  if (i < 0) return blad("blad_nieznany");
  const naglowek = linie[i].replace(/^\ufeff/, "");
  let wariant;
  if (naglowek === NAGLOWEK_SUROWY) wariant = "surowy";
  else if (naglowek === NAGLOWEK_BEZ_NUMEROW) wariant = "bez_numerow";
  else return nieznanyNaglowek(naglowek);

  const kolumn = wariant === "surowy" ? 7 : 5;
  const przesuniecie = kolumn - 5;
  // Wiersze do pliku wyjściowego (linie) i te same wiersze do kontroli, osobno dla serii „netto” i serii
  // bez zbilansowania. Te drugie są zbierane tylko do pierwszego wiersza „netto” (potem null): od niego
  // wiadomo, że do wyniku nie trafią.
  const liniaNaglowka = i + 1;
  const zbior = () => ({ wyjscie: [{ tekst: NAGLOWEK_BEZ_NUMEROW, linia: liniaNaglowka }], wiersze: [] });
  const netto = zbior();
  let bezBilansu = zbior();
  const obecne = new Set();
  const platnicy = new Set();
  const punkty = new Set();
  const usuniete = new Set();
  let przeczytane = 0;

  for (i += 1; i < linie.length; i++) {
    const linia = linie[i];
    if (linia.trim() === "") continue;
    const nr = i + 1;
    const pola = linia.split(";");
    if (pola.length !== kolumn) return blad("blad_wiersz", nr);
    if (przeczytane >= LIMIT_WIERSZY) return blad("blad_za_duzy");
    przeczytane += 1;
    const [nazwaSerii, znacznik, strefa, wartosc, kompletnosc] = pola.slice(przesuniecie);

    const seria = SERIE.get(nazwaSerii);
    if (!seria) return blad("blad_seria", nr);
    const z = rozbierzZnacznik(znacznik);
    if (!z.ok) return blad(z.kod === "nie_godzinowe" ? "blad_nie_godzinowe" : "blad_data", nr);
    const mw = WARTOSC.exec(wartosc);
    const mk = KOMPLETNOSC.exec(kompletnosc);
    if (!mw || !mk || !kompletnoscWZakresie(mk)) return blad("blad_wartosc", nr);

    if (wariant === "surowy") {
      platnicy.add(pola[0]);
      punkty.add(pola[1]);
    }
    obecne.add(seria);
    if (CZYNNE.has(seria)) bezBilansu = null;
    else usuniete.add(nazwaSerii);
    // Seria, której narzędzie nie używa: wiersz poprawny, ale nie trafia do wyniku ani do kontroli.
    const cel = CZYNNE.has(seria) ? netto : CZYNNE_PRZED_BILANSEM.has(seria) ? bezBilansu : null;
    if (!cel) continue;
    const { doba, godzina } = godzinaZZnacznika(z);
    cel.wiersze.push({
      seria, znacznik, strefa, kompletnosc, doba, godzina, wystapienie: 1,
      wh: naWh(mw),
      niepelna: liczbaZCyfr(mk[1]) < 100,
      linia: nr,
    });
    cel.wyjscie.push({ tekst: pola.slice(przesuniecie).join(";"), linia: nr });
  }

  const komplet = (serie) => [...serie].every((s) => obecne.has(s));
  // bezBilansu to null, gdy w pliku jest choć jeden wiersz „netto”.
  const przedBilansem = bezBilansu !== null && komplet(CZYNNE_PRZED_BILANSEM);
  if (przedBilansem) {
    // Te dwie serie zostają w pliku, więc nie są usunięte.
    for (const nazwa of usuniete) if (CZYNNE_PRZED_BILANSEM.has(SERIE.get(nazwa))) usuniete.delete(nazwa);
  } else if (!komplet(CZYNNE)) {
    // Jedna energia jest po zbilansowaniu, a druga tylko przed: w pliku są obie, więc tekst o brakującej
    // energii byłby nieprawdą.
    const pobrana = obecne.has("pobor") || obecne.has("pobrana_bez_bilansu");
    const oddana = obecne.has("oddanie") || obecne.has("oddana_bez_bilansu");
    return blad(pobrana && oddana ? "blad_serie_mieszane" : "blad_brak_serii");
  }
  // Od tego miejsca bezpiecznik, reguły etykiet i opis pliku czytają dokładnie te wiersze, które
  // trafią do pliku wyjściowego.
  const { wyjscie, wiersze: wierszePliku } = przedBilansem ? bezBilansu : netto;
  if (platnicy.size > 1 || punkty.size > 1) return { ok: false, kod: "blad_wiele_ppe", blokada: true };
  // Kolumna pusta w całym pliku (klient wyczyścił ją sam): plik przechodzi, ale bez kompletu
  // numerów nie bierze udziału w porównaniu punktów poboru. Numer, który jest, idzie do
  // bezpiecznika. Kolumna pusta tylko w części wierszy to dwie różne wartości: blad_wiele_ppe.
  const platnik = [...platnicy][0] ?? "";
  const ppe = [...punkty][0] ?? "";
  const usunieteWartosci = [platnik, ppe].filter((w) => w !== "");
  const identyfikatory = platnik !== "" && ppe !== "" ? { platnik, ppe } : null;

  // W pliku wyjściowym znacznik jest drugim polem.
  const trafienie = sprawdzBezpiecznik(wyjscie, usunieteWartosci, { poleZnacznika: 1 });
  if (trafienie) return { ok: false, kod: "blad_bezpiecznik", wiersz: trafienie.linia, blokada: true };

  // Kolumna strefy po bezpieczniku: to, co wygląda na numer albo adres e-mail, blokuje z jego
  // komunikatem; reszta tekstu spoza dozwolonej postaci odrzuca plik.
  const etykiety = new Set();
  for (const w of wierszePliku) {
    if (etykiety.has(w.strefa)) continue;
    if (w.strefa.length > MAKS_JEDNOSTEK_STREFY) return blad("blad_strefa", w.linia);
    const dlugosc = [...w.strefa].length;
    const cyfr = w.strefa.replace(/[^0-9]/g, "").length;
    if (!STREFA.test(w.strefa) || dlugosc < 2 || dlugosc > 40 || cyfr > MAKS_CYFR_STREFY) return blad("blad_strefa", w.linia);
    etykiety.add(w.strefa);
    if (etykiety.size > MAKS_ETYKIET) return blad("blad_strefa", w.linia);
  }

  // Wystąpienia przed bilansem: rozstrzyga je sąsiedni wiersz tej samej serii w pliku.
  for (const s of przedBilansem ? CZYNNE_PRZED_BILANSEM : CZYNNE) przypiszWystapienia(wierszePliku.filter((w) => w.seria === s));
  // Wiersze do zakresu, porównania plików i sum: zawsze energia po zbilansowaniu.
  const wiersze = przedBilansem ? zbilansuj(wierszePliku) : wierszePliku;

  // Liczba godzin z niepełną kompletnością, liczba wierszy oraz pierwsza i ostatnia godzina opisują
  // plik wyjściowy, a nie wiersze po bilansie.
  const uwagi = [];
  const niepelne = new Set(wierszePliku.filter((w) => w.niepelna).map((w) => w.porzadek));
  if (niepelne.size > 0) uwagi.push({ kod: "UWAGA_KOMPLETNOSC", n: niepelne.size });

  // Pierwsza i ostatnia godzina pliku tylko z serii, które w nim zostają, i tylko z godzin
  // istniejących (bez 03:00 doby zmiany czasu na letni), tak jak zakres. Plik bez żadnej istniejącej
  // godziny: ze wszystkich wierszy tych serii.
  const istniejace = wierszePliku.filter((w) => istniejeGodzina(w.doba, w.godzina, w.wystapienie));
  const skrajne = istniejace.length > 0 ? istniejace : wierszePliku;
  let pierwszy = skrajne[0];
  let ostatni = skrajne[0];
  for (const w of skrajne) {
    if (w.porzadek < pierwszy.porzadek) pierwszy = w;
    if (w.porzadek > ostatni.porzadek) ostatni = w;
  }

  return {
    ok: true,
    wariant,
    wynik: wyjscie.map((w) => `${w.tekst}\n`).join(""),
    wiersze,
    // Plik ma energię pobraną i oddaną przed zbilansowaniem (bez serii „netto”).
    przedBilansem,
    identyfikatory,
    usunieteWartosci,
    usunieteKolumny: wariant === "surowy" ? [...USUNIETE_KOLUMNY] : [],
    // Nazwy usuniętych serii w kolejności alfabetycznej, jak stoją w pliku (każda raz).
    usunieteSerie: [...usuniete].sort(),
    wierszeDanych: wierszePliku.length,
    pierwszyZnacznik: pierwszy.znacznik,
    ostatniZnacznik: ostatni.znacznik,
    pierwszyPorzadek: pierwszy.porzadek,
    ostatniPorzadek: ostatni.porzadek,
    uwagi,
  };
}
