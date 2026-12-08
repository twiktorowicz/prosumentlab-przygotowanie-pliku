// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Tryb ogólny: odczyt pliku (tekstowego albo arkusza), stan pliku, widok dla strony, zmiany
// klienta jako czyste funkcje stanu, plik wyjściowy i opis pliku do zgłoszenia. Bez DOM: te same
// funkcje działają w przeglądarce i w Node.
//
// Przepływ:
// 1. `odczytajPlik(bajty)` (asynchronicznie, bo arkusz jest rozpakowywany strumieniem) rozpoznaje
//    rodzaj pliku w kolejności: arkusz albo plik binarny, raport godzinowy z eLicznika (tryb
//    `tauron`), inny raport z eLicznika (`blad_naglowek`), każdy inny plik tekstowy (tryb
//    ogólny). Zwraca { ok: true, tryb: "ogolny", stan, nazwaArkusza? }, { ok: true, tryb:
//    "tauron", kodowanie, odczyt } albo { ok: false, kod, klucz, … }.
// 2. `widok(stan)` daje to, co widzi klient: kolumny z rodzajem, propozycją i rolą, grupy kolumn,
//    postać pliku, jednostkę, uwagi i teksty do pokazania.
// 3. `zmienKolumny`, `zmienRole`, `zmienJednostke` zwracają nowy stan i niczego nie zmieniają
//    w starym. Układ rozpoznany ma kolumny, role i jednostkę stałe: ich zmiana nic nie robi.
// 4. `plikWyjsciowy(stan)` buduje plik CSV (średnik, UTF-8 bez BOM, LF) z bezpiecznikiem
//    i limitem rozmiaru, `podglad(stan)` pierwsze wiersze, `opisPliku(stan)` wpis do
//    `pliki[]` w zgłoszeniu (bez nazwy pliku, bez żadnej wartości z komórek).
//
// Zestaw plików jednego zgłoszenia (tryb, układ, punkt poboru, zakres) składa ogolny-zestaw.js.
//
// Numer punktu poboru ze stanu (`ppe`) jest tylko w pamięci, do porównania plików. Nigdzie nie
// jest pokazywany ani zapisywany.

import { czyArkusz, czytajArkusz } from "./arkusz.js";
import { sprawdzBezpiecznik } from "./bezpiecznik.js";
import { crc32 } from "./crc32.js";
import { dekoduj, LIMIT_BAJTOW } from "./dekodowanie.js";
import { czytajTauron } from "./tauron.js";
import { LIMIT_PLIKU_POMIAROW } from "./zgloszenie.js";
import { analizujKolumny, grupujKolumny, JEDNOSTKI, jednostkaZKolumny, jednostkaZNaglowkow, postacPliku, ROLE } from "./ogolny-kolumny.js";
import { czytajTekstOgolny, tabelaZArkusza } from "./ogolny-tabela.js";
import { brakSeriiDane, OPERATOR_UKLADU, rozpoznajUklad } from "./ogolny-uklady.js";
import { trafienieWzorca, zamaskowanaDlaReguly12 } from "./ogolny-wzorce.js";

export { JEDNOSTKI, ROLE };
export const OPERATORZY = ["tauron_dystrybucja", "pge_dystrybucja", "enea_operator", "energa_operator", "stoen_operator", "inny"];

// Kod odrzucenia pliku z odczytu na klucz tekstu dla klienta (app/teksty.js). Kod OGOLNY_KODOWANIE
// to plik w UTF-16.
export const KLUCZE_KODOW = {
  ARKUSZ_INNY_FORMAT: "blad_arkusz_inny",
  ARKUSZ_ZIP: "arkusz_nie_odczytano",
  ARKUSZ_CZESC: "arkusz_nie_odczytano",
  ARKUSZ_XML: "arkusz_nie_odczytano",
  ARKUSZ_PRZEGLADARKA: "blad_arkusz_przegladarka",
  ARKUSZ_ELICZNIK: "arkusz_elicznik",
  OGOLNY_ZA_DUZY: "blad_za_duzy_ogolny",
  OGOLNY_ZNAKI: "ogolny_znaki",
  OGOLNY_NIE_ODCZYTANO: "ogolny_nie_odczytano",
  OGOLNY_KODOWANIE: "blad_kodowanie_ogolny",
};
// Uwaga pliku albo zakresu na klucz tekstu.
export const KLUCZE_UWAG = {
  OGOLNY_NAGLOWEK_ZASTAPIONY: "ogolny_naglowek_zastapiony",
  OGOLNY_BRAK_CZASU: "ogolny_brak_danych",
  OGOLNY_BRAK_LICZB: "ogolny_brak_danych",
  ZAKRES_BRAK_KIERUNKU: "ogolny_zakres_kierunek",
};
// Powód usunięcia kolumny na klucz tekstu. Dla kolumny pustej i usuniętej przez klienta tekstu
// powodu nie ma: pierwsza ma rodzaj „pusta kolumna”, druga nie wymaga wyjaśnienia.
export const KLUCZE_POWODOW = {
  wzorzec: "ogolny_powod_wzorzec",
  punkt_poboru: "ogolny_powod_punkt",
  stala: "ogolny_powod_stala",
  naglowek: "ogolny_powod_naglowek",
  tekst: "ogolny_powod_tekst",
  nazwy: "ogolny_powod_nazwy",
};
// Role, przy których powtórzenie w jednym pliku daje ostrzeżenie `ogolny_rola_powtorzona`.
const ROLE_POWTARZANE = new Set(["data", "godzina", "data_godzina", "pobor", "oddanie", "wartosc", "kierunek"]);
// Role energii, których usunięcie przez klienta (gdy nie zostaje kolumna z tą rolą w żadnym pliku) zatrzymuje „Dalej”.
const ROLE_ENERGII = ["pobor", "oddanie", "kierunek"];
export const KLUCZE_POSTACI = { dlugi: "ogolny_postac_dlugi", kolumnowy: "ogolny_postac_kolumnowy", doba_w_wierszu: "ogolny_postac_doba" };
export const KLUCZE_UKLADOW = { pge_ebok: "ogolny_uklad_pge", elicznik_dane: "ogolny_uklad_elicznik_dane", enea_portal: "ogolny_uklad_enea", nieznany: "ogolny_wstep" };

const utf8 = (tekst) => new TextEncoder().encode(tekst);
const blad = (kod, reszta = {}) => ({ ok: false, kod, klucz: KLUCZE_KODOW[kod] ?? kod, ...reszta });

// --- Odczyt pliku ------------------------------------------------------------------------------------

/**
 * Układ, kolumny i numery punktu poboru tabeli: { uklad, kolumny, punkty }. Numer punktu poboru to
 * wartości kolumn punktu poboru, a w układzie Enei także numery znalezione wzorcem w wierszach opisu
 * nad nagłówkiem. `punkty` to zbiór: więcej niż jedna wartość oznacza plik z kilku punktów. Numery
 * są tylko w pamięci.
 */
export function analizaTabeli(tabela) {
  const uklad = rozpoznajUklad(tabela);
  const kolumny = analizujKolumny(tabela, uklad);
  const punkty = new Set(kolumny.flatMap((k) => k.punkty));
  if (uklad === "enea_portal") for (const p of tabela.ppeWOpisie) punkty.add(p);
  return { uklad, kolumny, punkty };
}

/** Klucz `arkusz` w zapisie (opis pliku i opis układu): liczby i znacznik dat, bez nazwy arkusza. */
export const arkuszDoZapisu = (arkusz) => ({
  liczba: arkusz.liczba,
  numer: arkusz.numer,
  daty_z_liczb: arkusz.datyZLiczb,
  pominiete_komorki: arkusz.pominieteKomorki,
});

function zbudujStan(tabela, zrodlo) {
  const { uklad, kolumny, punkty } = analizaTabeli(tabela);
  if (punkty.size > 1) return null;
  return {
    tabela,
    kodowanie: zrodlo.kodowanie,
    separator: zrodlo.separator,
    arkusz: zrodlo.arkusz,
    uklad,
    kolumny,
    grupy: grupujKolumny(kolumny, tabela.naglowek !== null),
    ppe: punkty.size === 1 ? [...punkty][0] : null,
    decyzje: { zostaje: {}, rola: {}, jednostka: null },
  };
}

async function odczytaj(bajty) {
  if (bajty.length > LIMIT_BAJTOW) return blad("OGOLNY_ZA_DUZY");
  if (czyArkusz(bajty)) {
    const a = await czytajArkusz(bajty);
    if (!a.ok) return blad(a.kod);
    const t = tabelaZArkusza(a.tabela);
    if (!t.ok) return blad(t.kod);
    const stan = zbudujStan(t.tabela, { kodowanie: null, separator: null, arkusz: a.arkusz });
    if (!stan) return blad("ogolny_wiele_punktow", { blokada: true });
    if (stan.uklad === "elicznik_dane" && brakSeriiDane(stan.tabela)) return blad("blad_brak_serii_dane");
    return { ok: true, tryb: "ogolny", stan, nazwaArkusza: a.nazwaDoPodgladu };
  }
  // Raport godzinowy z eLicznika (jego własne dekodowanie i reguły): tryb Taurona. Plik z nagłówkiem
  // raportu, ale z błędem, dostaje komunikat o tym błędzie; inny raport z eLicznika blad_naglowek.
  const d = dekoduj(bajty);
  if (d.ok) {
    const w = czytajTauron(d.tekst);
    if (w.ok) return { ok: true, tryb: "tauron", kodowanie: d.kodowanie, odczyt: w };
    if (w.kod !== "blad_inny_operator" && w.kod !== "blad_nieznany") {
      return { ok: false, tryb: "tauron", kod: w.kod, klucz: w.kod, ...(w.wiersz !== undefined && { wiersz: w.wiersz }), ...(w.blokada && { blokada: true }) };
    }
  }
  const t = czytajTekstOgolny(bajty);
  if (!t.ok) return blad(t.kod);
  const stan = zbudujStan(t.tabela, { kodowanie: t.kodowanie, separator: t.separator, arkusz: null });
  if (!stan) return blad("ogolny_wiele_punktow", { blokada: true });
  // Plik „Pobierz dane” z jedną serią energii jest odrzucony jak raport godzinowy bez jednej z serii: nie ustala trybu ani układu.
  if (stan.uklad === "elicznik_dane" && brakSeriiDane(stan.tabela)) return blad("blad_brak_serii_dane");
  return { ok: true, tryb: "ogolny", stan };
}

/**
 * Odczyt jednego pliku w kroku „plik z licznika”. Wyjątek przy odczycie jednego pliku nie
 * zatrzymuje pozostałych: taki plik jest plikiem, którego narzędzie nie odczytało.
 */
export async function odczytajPlik(bajty) {
  try {
    return await odczytaj(bajty);
  } catch {
    return blad("OGOLNY_NIE_ODCZYTANO");
  }
}

// --- Stan pochodny ---------------------------------------------------------------------------------

// Kolumny z uwzględnieniem decyzji klienta: zostaje, powód usunięcia, rola i jej źródło. Kolumna, której
// nie można zmienić (trafienie wzorca, kod punktu poboru i każda kolumna układu rozpoznanego), zostaje albo
// jest usunięta tak, jak proponuje narzędzie.
function efektywne(stan) {
  const staleRole = stan.uklad !== "nieznany";
  return stan.kolumny.map((k) => {
    const decyzja = stan.decyzje.zostaje[k.indeks];
    const zostaje = k.mozeWrocic ? (decyzja ?? k.zostaje) : k.zostaje;
    const rolaKlienta = staleRole ? undefined : stan.decyzje.rola[k.indeks];
    return {
      indeks: k.indeks,
      zostaje,
      powod: zostaje ? undefined : decyzja === false ? "klient" : k.powod,
      rola: zostaje ? (rolaKlienta ?? k.rola) : null,
      rolaZrodlo: zostaje ? (rolaKlienta !== undefined ? "klient" : k.rolaZrodlo) : null,
      // Rola kolumny, którą usunął klient (po jego zmianach, bez nich z propozycji narzędzia); null dla każdej innej.
      rolaUsunieta: !zostaje && decyzja === false ? (rolaKlienta ?? k.rola) : null,
    };
  });
}

// Propozycja jednostki dla pliku `nieznany` z kolumn, które zostają: z nagłówków kolumn
// z ilością, potem z kolumny z rolą `jednostka`.
function propozycjaJednostki(stan, ef) {
  const kolumny = ef.filter((e) => e.zostaje).map((e) => ({ nazwa: stan.tabela.naglowek ? stan.kolumny[e.indeks].nazwa : null, rola: e.rola }));
  const z = jednostkaZNaglowkow(kolumny);
  if (z !== null) return { wartosc: z, zrodlo: "naglowek" };
  for (const e of ef) {
    if (!e.zostaje || e.rola !== "jednostka") continue;
    const k = jednostkaZKolumny(stan.tabela.dane.map((w) => w[e.indeks]));
    if (k !== null) return { wartosc: k, zrodlo: "kolumna" };
  }
  return { wartosc: "nie_wiem", zrodlo: null };
}

function jednostkaPliku(stan, ef) {
  if (stan.uklad !== "nieznany") return { wartosc: "kWh", zrodlo: "uklad" };
  if (stan.decyzje.jednostka !== null) return { wartosc: stan.decyzje.jednostka, zrodlo: "klient" };
  return propozycjaJednostki(stan, ef);
}

/**
 * Widok pliku dla strony i dla zgłoszenia:
 * { uklad, operator, kodowanie, separator, arkusz, naglowek, odrzuconePrzed, odrzuconePo,
 *   wierszeDanych, kolumny, grupy, postac, jednostka, uwagi, komunikaty, zatrzymania, listyWyboru }.
 * - kolumny[]: { indeks, numer, nazwa, nazwaWyjscie, nazwaZapis, rodzaj, zostaje, mozeWrocic, powod,
 *   kluczPowodu, kluczRodzaju, rola, rolaZrodlo, probka, kodPocztowy, naglowekZastapiony };
 * - jednostka: { wartosc, zrodlo } (zrodlo: uklad, naglowek, kolumna, klient albo null);
 * - uwagi: [{ kod }] (OGOLNY_NAGLOWEK_ZASTAPIONY, OGOLNY_BRAK_CZASU, OGOLNY_BRAK_LICZB);
 * - komunikaty: [{ klucz, wstawki? }] do pokazania pod listą kolumn;
 * - zatrzymania: klucze tekstów, które zatrzymują „Dalej” z powodu tego pliku: za mało kolumn
 *   (ogolny_za_malo_kolumn) albo usunięcie przez klienta wszystkich kolumn z datą albo wszystkich
 *   kolumn z liczbami, które narzędzie zostawiało (ogolny_brak_danych_usuniete). Gdy takiej kolumny
 *   nie było w propozycji, jest tylko uwaga OGOLNY_BRAK_CZASU albo OGOLNY_BRAK_LICZB bez zatrzymania;
 * - usunieteRoleEnergii: role `pobor`, `oddanie` i `kierunek` kolumn, które usunął klient (rola po jego zmianach,
 *   bez nich z propozycji). Zatrzymanie `ogolny_kierunek_usuniety` zależy od całego zgłoszenia (rola mogła
 *   zostać w innym pliku), więc ustala je zestaw (ogolny-zestaw.js), nie widok pojedynczego pliku;
 * - komunikaty obejmują też tekst `ogolny_rola_powtorzona` (po jednym na rolę wybraną w co najmniej dwóch
 *   pozostawionych kolumnach pliku `nieznany`, ze wstawką { rola }), bez kodu w uwagach i bez zatrzymania.
 */
export function widok(stan) {
  const ef = efektywne(stan);
  const kolumny = stan.kolumny.map((k, j) => ({
    indeks: k.indeks,
    numer: k.numer,
    nazwa: k.nazwa,
    nazwaWyjscie: k.nazwaWyjscie,
    nazwaZapis: k.nazwaZapis,
    rodzaj: k.rodzaj,
    kluczRodzaju: `ogolny_rodzaj_${k.rodzaj}`,
    zostaje: ef[j].zostaje,
    mozeWrocic: k.mozeWrocic,
    ...(ef[j].powod !== undefined && { powod: ef[j].powod, kluczPowodu: KLUCZE_POWODOW[ef[j].powod] ?? null }),
    rola: ef[j].rola,
    rolaZrodlo: ef[j].rolaZrodlo,
    probka: k.probka,
    kodPocztowy: k.kodPocztowy,
    naglowekZastapiony: k.nazwaZastapiona,
  }));
  const zostajace = kolumny.filter((k) => k.zostaje);
  const uwagi = [];
  for (const k of zostajace) if (k.naglowekZastapiony) uwagi.push({ kod: "OGOLNY_NAGLOWEK_ZASTAPIONY" });
  if (!zostajace.some((k) => k.rodzaj === "czas")) uwagi.push({ kod: "OGOLNY_BRAK_CZASU" });
  if (!zostajace.some((k) => k.rodzaj === "liczba")) uwagi.push({ kod: "OGOLNY_BRAK_LICZB" });
  // Jedna uwaga nazwy zastąpionej na zapis, choć kolumn może być kilka: lista kodów w zgłoszeniu
  // nie niesie liczby, więc powtórzenia zostają jednym wpisem.
  const kody = [...new Set(uwagi.map((u) => u.kod))].map((kod) => ({ kod }));

  const komunikaty = [{ klucz: KLUCZE_UKLADOW[stan.uklad] }];
  if (stan.tabela.przed > 0 || stan.tabela.po > 0) komunikaty.push({ klucz: "ogolny_pominiete", wstawki: { przed: stan.tabela.przed, po: stan.tabela.po } });
  if (stan.arkusz) komunikaty.push({ klucz: "arkusz_liczby" });
  for (const k of zostajace) if (k.naglowekZastapiony) komunikaty.push({ klucz: "ogolny_naglowek_zastapiony", wstawki: { nazwa: k.nazwaWyjscie } });
  // Kolumna z kodami pocztowymi, którą klient zostawił: podpowiedź, że to może być część adresu. Nie blokuje.
  for (const k of zostajace) if (k.kodPocztowy) komunikaty.push({ klucz: "ogolny_kod_pocztowy", wstawki: { kolumna: k.nazwaWyjscie } });
  // Brak daty albo liczb po decyzjach klienta: gdy propozycja narzędzia je zostawiała, a klient usunął
  // wszystkie takie kolumny, „Dalej” jest zatrzymane i tekst o tym zastępuje zwykłą uwagę; gdy ich nie
  // zostawiała (data w zapisie, którego narzędzie nie zna), jest tylko uwaga, bo blokada zatrzymałaby
  // dobry plik.
  const zostawialy = (czy) => stan.kolumny.some((k) => k.zostaje && czy(k));
  const zostaja = (czy) => stan.kolumny.some((k, j) => ef[j].zostaje && czy(k));
  const czasowa = (k) => k.rodzaj === "czas";
  const liczbowa = (k) => k.rodzaj === "liczba" || k.rola === "godziny_doby";
  const usunietoDane = (zostawialy(czasowa) && !zostaja(czasowa)) || (zostawialy(liczbowa) && !zostaja(liczbowa));
  if (usunietoDane) komunikaty.push({ klucz: "ogolny_brak_danych_usuniete" });
  else if (kody.some((u) => u.kod === "OGOLNY_BRAK_CZASU" || u.kod === "OGOLNY_BRAK_LICZB")) komunikaty.push({ klucz: "ogolny_brak_danych" });

  // Ta sama rola przy kilku kolumnach pliku `nieznany`: ostrzeżenie bez blokady (powtórzenie bywa poprawne:
  // pobór w każdej fazie, pobór przed bilansowaniem i po nim, data w dwóch zapisach). Role godziny_doby, strefa,
  // jednostka, inna i nie_wiem się nie liczą; grupa godzin doby to jedna pozycja. Kolejność jak pierwsze wystąpienie
  // roli w pliku.
  if (stan.uklad === "nieznany") {
    const liczby = new Map();
    for (const k of zostajace) if (ROLE_POWTARZANE.has(k.rola)) liczby.set(k.rola, (liczby.get(k.rola) ?? 0) + 1);
    for (const [rola, ile] of liczby) if (ile >= 2) komunikaty.push({ klucz: "ogolny_rola_powtorzona", wstawki: { rola } });
  }

  const postac = postacPliku(zostajace.map((k) => k.rola));
  if (KLUCZE_POSTACI[postac]) komunikaty.push({ klucz: KLUCZE_POSTACI[postac] });

  return {
    uklad: stan.uklad,
    operator: OPERATOR_UKLADU[stan.uklad] ?? null,
    kodowanie: stan.kodowanie,
    separator: stan.separator,
    arkusz: stan.arkusz,
    naglowek: stan.tabela.naglowek !== null,
    odrzuconePrzed: stan.tabela.przed,
    odrzuconePo: stan.tabela.po,
    wierszeDanych: stan.tabela.dane.length,
    kolumny,
    grupy: stan.grupy,
    postac,
    jednostka: jednostkaPliku(stan, ef),
    uwagi: kody,
    komunikaty,
    zatrzymania: [...(zostajace.length < 2 ? ["ogolny_za_malo_kolumn"] : []), ...(usunietoDane ? ["ogolny_brak_danych_usuniete"] : [])],
    usunieteRoleEnergii: ROLE_ENERGII.filter((rola) => ef.some((e) => e.rolaUsunieta === rola)),
    listyWyboru: stan.uklad === "nieznany",
  };
}

// --- Zmiany klienta -----------------------------------------------------------------------------------

function indeksyPoprawne(stan, indeksy) {
  return indeksy.filter((i) => Number.isInteger(i) && i >= 0 && i < stan.kolumny.length);
}

/**
 * Nowy stan z kolumnami (grupa to lista indeksów) zostawionymi albo usuniętymi. Kolumny, których nie
 * można zmienić (trafienie wzorca, kod punktu poboru, każda kolumna układu rozpoznanego), zostają takie,
 * jak proponuje narzędzie. Decyzja zgodna z propozycją narzędzia wraca do propozycji.
 */
export function zmienKolumny(stan, indeksy, { zostaje }) {
  const decyzje = { ...stan.decyzje, zostaje: { ...stan.decyzje.zostaje } };
  for (const i of indeksyPoprawne(stan, indeksy)) {
    const k = stan.kolumny[i];
    if (!k.mozeWrocic) continue;
    if (zostaje === k.zostaje) delete decyzje.zostaje[i];
    else decyzje.zostaje[i] = zostaje;
  }
  return { ...stan, decyzje };
}

/** Nowy stan z rolą kolumn zmienioną przez klienta (źródło `klient`); rola z propozycji wraca do `narzedzie`. */
export function zmienRole(stan, indeksy, rola) {
  if (!ROLE.includes(rola)) throw new Error(`nieznana rola: ${rola}`);
  if (stan.uklad !== "nieznany") return stan;
  const decyzje = { ...stan.decyzje, rola: { ...stan.decyzje.rola } };
  for (const i of indeksyPoprawne(stan, indeksy)) {
    if (rola === stan.kolumny[i].rola) delete decyzje.rola[i];
    else decyzje.rola[i] = rola;
  }
  return { ...stan, decyzje };
}

/** Nowy stan z jednostką wybraną przez klienta; wybór równy propozycji narzędzia wraca do jej źródła. */
export function zmienJednostke(stan, jednostka) {
  if (!JEDNOSTKI.includes(jednostka)) throw new Error(`nieznana jednostka: ${jednostka}`);
  if (stan.uklad !== "nieznany") return stan;
  const propozycja = propozycjaJednostki(stan, efektywne(stan));
  return { ...stan, decyzje: { ...stan.decyzje, jednostka: jednostka === propozycja.wartosc ? null : jednostka } };
}

// --- Plik wyjściowy -----------------------------------------------------------------------------------

const pole = (tekst) => (tekst.includes(";") || tekst.includes('"') ? `"${tekst.replaceAll('"', '""')}"` : tekst);

function zostajaceIndeksy(stan) {
  return efektywne(stan).filter((e) => e.zostaje).map((e) => e.indeks);
}

/** Początek pliku wyjściowego: { naglowek, wiersze } z pięcioma pierwszymi wierszami (komórki bez zmian). */
export function podglad(stan, ile = 5) {
  const zostaje = zostajaceIndeksy(stan);
  return {
    naglowek: zostaje.map((j) => stan.kolumny[j].nazwaWyjscie),
    wiersze: stan.tabela.dane.slice(0, ile).map((w) => zostaje.map((j) => w[j])),
  };
}

/**
 * Plik wyjściowy: pozostawione kolumny w pierwotnej kolejności, nagłówek w pierwszym wierszu,
 * komórki bez zmian (także spacje na brzegach), separator zawsze średnik, pole w cudzysłowach tylko
 * gdy zawiera średnik albo cudzysłów, UTF-8 bez BOM, LF po każdym wierszu. Zwraca
 * { ok: true, tekst, bajty, crc } albo { ok: false, kod }: `plik_za_duzy` (ponad 4 194 304
 * bajty) albo `blad_bezpiecznik` (z numerem wiersza pliku wyjściowego, bez treści).
 *
 * Bezpiecznik sprawdza każdy wiersz jeszcze raz wzorcami numerów i adresów (z każdym odstępem, kropką
 * i ukośnikiem między grupami cyfr) oraz regułami bezpiecznika: ciąg 12 i więcej cyfr, kod GS1, adres
 * e-mail, numer punktu poboru usunięty z pliku i 12 i więcej cyfr po usunięciu znaków niecyfrowych
 * w polu. Reguły cyfr nie dotyczą komórek, które są datą, godziną, zwartym znacznikiem czasu albo
 * liczbą (mają do 15 cyfr z samej budowy): są zastępowane zerem. Reguły słowa „PPE” w trybie
 * ogólnym nie ma: samo słowo w komórce, która zostaje, nie jest numerem (tryb Taurona stosuje ją
 * bez zmian). Kolumny z numerem są usuwane wcześniej, więc to ostatnia straż.
 */
export function plikWyjsciowy(stan) {
  // Plik wyjściowy zależy tylko od tabeli i od zbioru pozostawionych kolumn (rola i jednostka go nie
  // zmieniają), a stan jest niezmienny (zmiany dają nowy obiekt). Wynik jest więc zapamiętany przy tabeli
  // pod kluczem „zbiór kolumn”: pliki, których klient nie zmienił, i zmiany roli albo jednostki nie
  // składają pliku z bezpiecznikiem od nowa. Przy jednej tabeli pamiętane jest kilka ostatnich zbiorów.
  const klucz = zostajaceIndeksy(stan).join(",");
  let wyniki = BUFOR_WYJSCIA.get(stan.tabela);
  if (wyniki === undefined) {
    wyniki = new Map();
    BUFOR_WYJSCIA.set(stan.tabela, wyniki);
  }
  let wynik = wyniki.get(klucz);
  if (wynik === undefined) {
    wynik = zbudujPlikWyjsciowy(stan);
    if (wyniki.size >= MAKS_ZBIOROW_KOLUMN) wyniki.delete(wyniki.keys().next().value);
    wyniki.set(klucz, wynik);
  }
  return wynik;
}

const BUFOR_WYJSCIA = new WeakMap();
const MAKS_ZBIOROW_KOLUMN = 6;

function zbudujPlikWyjsciowy(stan) {
  const zostaje = zostajaceIndeksy(stan);
  const naglowek = zostaje.map((j) => stan.kolumny[j].nazwaWyjscie);
  const linie = [naglowek.map(pole).join(";")];
  for (const w of stan.tabela.dane) {
    let linia = "";
    for (let i = 0; i < zostaje.length; i++) linia += (i > 0 ? ";" : "") + pole(w[zostaje[i]]);
    linie.push(linia);
  }
  const tekst = `${linie.join("\n")}\n`;
  const bajty = utf8(tekst);
  if (bajty.length > LIMIT_PLIKU_POMIAROW) return { ok: false, kod: "plik_za_duzy" };

  const doSprawdzenia = [{ tekst: naglowek.map((n) => pole(zamaskowanaDlaReguly12(n))).join(";"), linia: 1 }];
  stan.tabela.dane.forEach((w, i) => {
    doSprawdzenia.push({ tekst: zostaje.map((j) => pole(zamaskowanaDlaReguly12(w[j]))).join(";"), linia: i + 2 });
  });
  const usuniete = stan.ppe === null ? [] : [stan.ppe];
  const trafienie = sprawdzBezpiecznik(doSprawdzenia, usuniete, { slowoPpe: false });
  if (trafienie) return { ok: false, kod: "blad_bezpiecznik", wiersz: trafienie.linia };
  for (let i = 0; i < stan.tabela.dane.length; i++) {
    const w = stan.tabela.dane[i];
    if (zostaje.some((j) => trafienieWzorca(w[j]) !== null)) return { ok: false, kod: "blad_bezpiecznik", wiersz: i + 2 };
  }
  return { ok: true, tekst, bajty, crc: crc32(bajty) };
}

// --- Opis pliku w zgłoszeniu ---------------------------------------------------------------------------

/**
 * Wpis do `pliki[]` w `zgloszenie.json` (bez klucza `nazwa`): wariant wejścia, układ, kodowanie
 * i separator (dla arkusza zamiast nich `arkusz`), brak nagłówka, liczby odrzuconych wierszy,
 * liczba wierszy danych, opis układu (postać, jednostka i jej źródło) i lista kolumn z rodzajem,
 * decyzją, powodem albo rolą i jej źródłem. Nie zawiera nazwy pliku, nazwy arkusza ani żadnej
 * wartości z komórek; nazwy nagłówków przeszły przez wzorce (nazwaZapis).
 */
export function opisPliku(stan) {
  const w = widok(stan);
  const opis = { wariant_wejscia: "ogolny", uklad: stan.uklad };
  if (stan.arkusz) {
    opis.arkusz = arkuszDoZapisu(stan.arkusz);
  } else {
    opis.kodowanie_wejscia = stan.kodowanie;
    opis.separator = stan.separator;
  }
  if (!w.naglowek) opis.naglowek = false;
  opis.odrzucone_wiersze_przed_naglowkiem = w.odrzuconePrzed;
  opis.odrzucone_wiersze_po_tabeli = w.odrzuconePo;
  opis.wiersze_danych = w.wierszeDanych;
  opis.opis_ukladu = { postac: w.postac, jednostka: w.jednostka.wartosc, ...(w.jednostka.zrodlo !== null && { jednostka_zrodlo: w.jednostka.zrodlo }) };
  opis.kolumny = w.kolumny.map((k) =>
    k.zostaje
      ? { nazwa: k.nazwaZapis, rodzaj: k.rodzaj, zostaje: true, rola: k.rola, rola_zrodlo: k.rolaZrodlo }
      : { nazwa: k.nazwaZapis, rodzaj: k.rodzaj, zostaje: false, powod: k.powod },
  );
  return opis;
}
