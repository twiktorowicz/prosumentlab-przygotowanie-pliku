// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Formularz: pola grupy R z najnowszej faktury rozliczeniowej i odpowiedzi o instalacji.
//
// Wejście to surowe wartości pól tak, jak wpisał je klient (tekst), listy wyboru jako
// identyfikatory. Wynik:
// - raport, instalacja: wartości do JSON-a, klucze w ustalonej kolejności; pole puste nie ma
//   klucza, pusta lista też;
// - bledy: pola, których nie da się odczytać albo nie przechodzą kontroli; takie pole nie trafia
//   do danych i blokuje zapis, dopóki klient go nie poprawi albo nie wyczyści;
// - brakujace: puste pola obowiązkowe grupy R; strona zatrzymuje „Dalej” w kroku, w którym leży brakujące pole
//   (brakiKroku), a zgłoszenie z brakami nie jest gotowe do zapisu ani wysyłki (zlozZgloszenieZestawu);
// - uwagi: nietypowe wartości (cena energii, kolejność cen w strefach, długość okresu); tylko
//   informacja, bez blokady;
// - ostrzezenia: nietypowe odpowiedzi o instalacji, które strona pokazuje przy polu (`pole`, `kod`):
//   cena z oferty na magazyn niepasująca do pojemności. Bez blokady i bez wpisu do plików zgłoszenia,
//   więc osobno od `uwagi` (te trafiają do zgloszenie.json);
// - wpisane: wartości z pól wpisanych ręcznie, które trafiają do danych, w tej samej postaci co
//   w danych, z nazwą pola jak w `bledy` (wiersz opłaty z numerem wiersza na stronie). Tylko dla
//   strony: na nich szuka pola, które wywołało blokadę bezpiecznika plików JSON. Wybory z list
//   i okres z list miesiąca nie są wpisane ręcznie.
// Operatora sieci klient nie wybiera: podaje go wywołujący z trybu (plik z eLicznika Taurona
// pochodzi zawsze od Tauron Dystrybucja). Przy systemie opustów faktura ma tylko system
// rozliczenia i operatora; pozostałe pola są pomijane, także gdy mają błąd.
// Okres faktury przychodzi jako miesiąc (`okres_miesiac`, RRRR-MM z listy pełnych miesięcy z plików
// albo z dwóch list, miesiąca i roku) albo jako dwie daty (`okres_od`, `okres_do`); w faktury.json
// są zawsze dwie daty, przy miesiącu jego pierwszy i ostatni dzień.
// Kody błędów odpowiadają kluczom tekstów w app/teksty.js. `faktura_data_format` dotyczy wartości,
// których strona sama nie wytwarza (np. z pliku formularza w narzedzia/przygotuj.mjs). `blad_wyboru`
// strona też wytwarza: okres produkcji spoza listy, gdy klient zostaje w kroku 4 przez przełom roku
// (lista jest liczona przy wejściu do kroku); wtedy strona liczy listę od nowa i pokazuje tekst przy polu.

import { czytajKwote, czytajCene, czytajDziesietna, czytajTekstWolny, liczbaZCyfr } from "./kwoty.js";
import { poprawnaDoba, rokWZakresie, numerDnia, dniMiesiaca, dobaZTekstu, dwie, numerMiesiaca, miesiacZNumeru } from "./kalendarz.js";
import { obiekt } from "./json.js";

const LISTY = {
  sprzedawca: ["tauron_sprzedaz", "pge_obrot", "enea", "energa_obrot", "eon", "pstryk", "inny"],
  taryfa: ["g11", "g12", "g12w", "g13", "g12n", "g12r", "g12as", "inna"],
  rodzaj_faktury: ["rozliczeniowa", "korekta"],
  system_rozliczenia: ["net_billing_rce", "net_billing_rcem", "nie_wiem", "opusty"],
  rodzaj_ceny: ["stala", "dynamiczna"],
  // Czy cena stała jest z taryfy zatwierdzonej przez Prezesa URE, czy z oferty albo cennika.
  rodzaj_umowy: ["taryfa_ure", "oferta", "nie_wiem"],
  magazyn: ["tak", "nie", "nie_wiem"],
  rodzaj_zmiany: ["pompa_ciepla", "samochod_elektryczny", "rozbudowa_pv"],
};

// Liczba stref taryfy; taryfa „inna” ma od 1 do 4 stref. G12n (PGE), G12r (Energa) i G12as (Stoen)
// mają po dwie strefy, jak G12 i G12w.
export const STREFY = { g11: 1, g12: 2, g12w: 2, g13: 3, g12n: 2, g12r: 2, g12as: 2 };
const MAKS_STREF_INNA = 4;

// W kolejności pytań na ekranie (tak je wymienia komunikat o brakujących polach). Opłaty stałe są
// nieobowiązkowe: gdy ich nie ma, te, których stawki znamy, bierze się z taryf operatora i sprzedawcy.
export const OBOWIAZKOWE_R = [
  "system_rozliczenia", "sprzedawca", "okres_od", "okres_do", "rodzaj_ceny", "taryfa", "cena_energii_netto_zl_kwh",
];

// Podział pól obowiązkowych na kroki kreatora: sposób wyceny energii oddanej, sprzedawca z nazwą i
// okres faktury klient wypełnia w kroku 2, resztę (grupa taryfowa z nazwą, rodzaj i cena energii)
// w kroku 3. „Dalej” w każdym z tych kroków stoi, dopóki brakuje pola obowiązkowego tego kroku, a
// ostrzeżenie pod ostatnim polem kroku wymienia tylko jego własne pola (krok 3 nie może mieć braków
// z kroku 2, bo klient nie przeszedłby kroku 2). Lista wynika z OBOWIAZKOWE_R, a nie z kodu strony.
export const POLA_KROKU_2 = ["system_rozliczenia", "sprzedawca", "sprzedawca_nazwa", "okres_od", "okres_do"];

/** Z listy brakujących pól (`brakujace` z czytajFormularz) zostają pola kroku 2, w tej samej kolejności. */
export function brakujaceKroku2(brakujace) {
  return brakujace.filter((p) => POLA_KROKU_2.includes(p));
}

/** Z listy brakujących pól zostają pola spoza kroku 2 (krok 3), w tej samej kolejności. */
export function brakujaceKroku3(brakujace) {
  return brakujace.filter((p) => !POLA_KROKU_2.includes(p));
}

/**
 * Pola do wymienienia w komunikacie o brakach. Bez zaznaczonego „inny okres” klient wybiera miesiąc z listy, więc
 * zamiast początku i końca okresu stoi raz miesiąc faktury (w miejscu pierwszego z nich).
 */
export function brakiDoKomunikatu(brakujace, innyOkres) {
  if (innyOkres) return brakujace;
  const daty = ["okres_od", "okres_do"];
  return [...new Set(brakujace.map((p) => (daty.includes(p) ? "okres_miesiac" : p)))];
}

/**
 * Brakujące pola obowiązkowe, które zatrzymują „Dalej” w kroku `krok` (2 albo 3), w kolejności listy.
 * Pozostałe kroki żadnych braków z faktury nie sprawdzają. Lista `brakujace` pochodzi z czytajFormularz,
 * więc przy systemie opustów (mniej pól obowiązkowych) jest odpowiednio krótsza.
 */
export function brakiKroku(brakujace, krok) {
  if (krok === 2) return brakujaceKroku2(brakujace);
  if (krok === 3) return brakujaceKroku3(brakujace);
  return [];
}

// Kolejność kluczy grupy R w faktury.json (format bez zmian, niezależnie od kolejności pól).
const KOLEJNOSC_R = [
  "sprzedawca", "sprzedawca_nazwa", "operator_dystrybucyjny", "taryfa", "taryfa_nazwa", "okres_od", "okres_do",
  "rodzaj_faktury", "system_rozliczenia", "rodzaj_ceny", "rodzaj_umowy", "cena_energii_netto_zl_kwh", "oplata_mocowa_zl_mies",
  "oplata_abonamentowa_zl_mies", "oplata_stala_sieciowa_zl_mies", "oplata_przejsciowa_zl_mies", "oplaty_stale_inne",
];

// Typowa cena energii netto w zł/kWh, w milionowych częściach złotego (cena ma najwyżej
// 6 miejsc po przecinku). Cena spoza przedziału daje tylko uwagę. Przedział ceny stałej to od 0,20
// do 2,00; ceny dynamicznej, która bywa ujemna, od -2 do 3 (końce włącznie).
const CENA_TYPOWA_OD = 200000;
const CENA_TYPOWA_DO = 2000000;
const CENA_DYNAMICZNA_OD = -2000000;
const CENA_DYNAMICZNA_DO = 3000000;
const OKRES_DLUGI_DNI = 62;

// Cena z czytajCene ("0.51234", przy cenie dynamicznej też "-0.351") jako liczba milionowych części
// złotego, na samych cyfrach; minus zmienia tylko znak wyniku.
function cenaWMilionowych(cena) {
  const minus = cena.startsWith("-");
  const [calkowite, ulamek] = (minus ? cena.slice(1) : cena).split(".");
  const c = liczbaZCyfr(calkowite + ulamek.padEnd(6, "0"));
  return minus ? -c : c;
}

const nietypowaCena = (cena, dynamiczna) => {
  const c = cenaWMilionowych(cena);
  return dynamiczna ? c < CENA_DYNAMICZNA_OD || c > CENA_DYNAMICZNA_DO : c < CENA_TYPOWA_OD || c > CENA_TYPOWA_DO;
};

// Kolejność cen w strefach przy cenie stałej, z taryf grup G: w G12 strefa dzienna, a w G12w
// szczytowa jest droższa niż druga strefa (tak samo w G12n, G12r i G12as); w G13 najdroższy jest szczyt popołudniowy, potem
// przedpołudniowy, a najtańsze pozostałe godziny doby. Ceny w odwrotnej kolejności to zwykle
// pomyłka przy przepisywaniu, ale oferta może mieć inny układ, więc to tylko uwaga
// (FAKTURA_CENY_KOLEJNOSC), bez błędu. Równe ceny są dozwolone (jedna cena we wszystkich strefach).
// Indeksy stref najdroższej i najtańszej to kolejność pól na stronie; strona wstawia ich nazwy
// do tekstu uwagi. Taryfy „inna” nie sprawdzamy, bo nie znamy jej stref.
export const STREFY_KOLEJNOSC = {
  g12: { najdrozsza: 0, najtansza: 1 },
  g12w: { najdrozsza: 0, najtansza: 1 },
  g13: { najdrozsza: 1, najtansza: 2 },
  g12n: { najdrozsza: 0, najtansza: 1 },
  g12r: { najdrozsza: 0, najtansza: 1 },
  g12as: { najdrozsza: 0, najtansza: 1 },
};

// Ceny stref (z czytajCene) w odwrotnej kolejności. Porównanie milionowych części złotego, na
// liczbach całkowitych z cyfr.
function cenyZamienione(taryfa, ceny) {
  const c = ceny.map(cenaWMilionowych);
  if (STREFY[taryfa] === 2) return c[0] < c[1];
  if (taryfa === "g13") {
    const [przedpoludniowy, popoludniowy, pozostale] = c;
    return popoludniowy < przedpoludniowy || pozostale > przedpoludniowy || pozostale > popoludniowy;
  }
  return false;
}

const pusty = (w) => w === undefined || w === null || (typeof w === "string" && w.trim() === "");

function czytajDate(tekst) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tekst.trim());
  if (!m) return { ok: false };
  const rok = liczbaZCyfr(m[1]);
  if (!rokWZakresie(rok) || !poprawnaDoba(rok, liczbaZCyfr(m[2]), liczbaZCyfr(m[3]))) return { ok: false };
  return { ok: true, wartosc: m[0] };
}

function czytajMiesiac(tekst) {
  const m = /^(\d{4})-(\d{2})$/.exec(tekst.trim());
  if (!m) return { ok: false };
  const rok = liczbaZCyfr(m[1]);
  const miesiac = liczbaZCyfr(m[2]);
  if (!rokWZakresie(rok) || miesiac < 1 || miesiac > 12) return { ok: false };
  return { ok: true, wartosc: m[0] };
}

// Okres faktury za jeden miesiąc RRRR-MM: od pierwszego do ostatniego dnia (długość miesiąca
// z kalendarza, luty w latach przestępnych ma 29 dni). Zły miesiąc albo pusty tekst: null.
// Strona wpisuje te daty, gdy klient przechodzi z miesiąca do pól dat („inny okres”).
export function okresMiesiaca(tekst) {
  const m = typeof tekst === "string" ? czytajMiesiac(tekst) : { ok: false };
  if (!m.ok) return null;
  const [rok, miesiac] = m.wartosc.split("-").map(liczbaZCyfr);
  return { od: `${m.wartosc}-01`, do: `${m.wartosc}-${dwie(dniMiesiaca(rok, miesiac))}` };
}

// Sprzedawca z listy wpisany w polu „inny”: nazwa po ujednoliceniu (małe litery, bez polskich
// znaków, znaki inne niż litery i cyfry jako spacje) zawiera jako osobne słowo albo frazę jedną
// z nazw. Tylko podpowiedź na stronie: bez błędu, bez uwagi w zgłoszeniu.
const NAZWY_Z_LISTY = ["tauron", "pge", "enea", "energa", "eon", "e on", "pstryk", "bankilo"];
export function sprzedawcaZListy(tekst) {
  if (typeof tekst !== "string" || tekst.length > 120) return false;
  const t = tekst.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ł/g, "l").replace(/[^a-z0-9]+/g, " ");
  return NAZWY_Z_LISTY.some((nazwa) => ` ${t} `.includes(` ${nazwa} `));
}

// Rysunek faktury pokazuje fakturę Tauron Sprzedaż w sieci Taurona, więc jest widoczny tylko wtedy, gdy
// (1) zgłoszenie jest w trybie Taurona albo w trybie ogólnym z operatorem Tauron Dystrybucja i
// (2) sprzedawca nie jest jeszcze wybrany („”) albo jest nim Tauron Sprzedaż. Faktura innego sprzedawcy
// (Pstryk, PGE Obrót, Enea i pozostali) wygląda inaczej, więc numery pól i legenda opisywałyby cudzą
// fakturę. Strona liczy ten warunek przy każdym przeliczeniu widoku; to jedyne miejsce z nim.
export function rysunekFakturyWidoczny({ tryb, operator, sprzedawca }) {
  const wSieciTaurona = tryb !== "ogolny" || operator === "tauron_dystrybucja";
  return wSieciTaurona && (!sprzedawca || sprzedawca === "tauron_sprzedaz");
}

// Klucz tekstu dla elementu strony z atrybutami `data-tekst` (brzmienie podstawowe), `data-tekst-ogolny`
// (brzmienie dla trybu ogólnego), `data-tekst-bez-rysunku` (brzmienie bez odsyłacza do rysunku faktury)
// i `data-tekst-pstryk` (brzmienie po wyborze Pstryka, w każdym trybie). Przed nimi wszystkimi
// jest `data-tekst-opusty` (brzmienie przy systemie opustów).
// Pierwszy argument to `dataset` elementu (tekst, tekstOgolny, tekstBezRysunku, tekstPstryk). Jeden wybór z
// wszystkich warunków, a nie osobne pętle po atrybutach: druga pętla nadpisałaby pierwszą i tryb ogólny z
// widocznym rysunkiem wróciłby do brzmienia podstawowego. Element z samym `data-tekst-ogolny` zależy
// tylko od trybu, element z samym `data-tekst-bez-rysunku` tylko od rysunku, a element z obydwoma
// (wstęp faktury, pomoc o systemie rozliczenia) bierze brzmienie ogólne, gdy tryb jest ogólny ALBO
// rysunku nie ma. Przy różnych kluczach w obu atrybutach pierwszeństwo ma tryb ogólny.
export function kluczBrzmienia(dataset, { ogolny, bezRysunku, pstryk, opusty }) {
  if (opusty && dataset.tekstOpusty) return dataset.tekstOpusty;
  if (pstryk && dataset.tekstPstryk) return dataset.tekstPstryk;
  if (ogolny && dataset.tekstOgolny) return dataset.tekstOgolny;
  if (bezRysunku && dataset.tekstBezRysunku) return dataset.tekstBezRysunku;
  return dataset.tekst;
}

// Tekst o brakujących polach obowiązkowych. Pola zostają obowiązkowe także przy zgłoszeniu bez raportu
// (`bezRaportu`), tylko tekst nie mówi wtedy o raporcie.
export function kluczBrakow(bezRaportu) {
  return bezRaportu ? "faktura_brak_obowiazkowych_bez_raportu" : "faktura_brak_obowiazkowych";
}

// Miesiąc faktury: okres od pierwszego do ostatniego dnia miesiąca (okresMiesiaca). Faktury za
// miesiąc bieżący jeszcze nie ma, więc miesiąc bieżący i późniejsze są błędem; RRRR-MM porównane
// jako tekst dają kolejność z kalendarza.
// Strona podaje miesiąc z listy z plików (pełny RRRR-MM) albo wybór z dwóch list; „RRRR-” albo
// „-MM” znaczy, że w dwóch listach wybrano tylko jedną część.
function czytajMiesiacFaktury(tekst, r, bledy, dzisiaj) {
  const niepelny = typeof tekst === "string" && /^(\d{4}-|-\d{2})$/.test(tekst.trim());
  const m = typeof tekst === "string" ? czytajMiesiac(tekst) : { ok: false };
  if (!m.ok) {
    bledy.push({ pole: "okres_miesiac", kod: niepelny ? "instalacja_miesiac_niepelny" : "instalacja_miesiac_format" });
    return;
  }
  if (dzisiaj && m.wartosc >= dzisiaj.slice(0, 7)) {
    bledy.push({ pole: "okres_miesiac", kod: "faktura_miesiac_biezacy" });
    return;
  }
  const okres = okresMiesiaca(m.wartosc);
  r.okres_od = okres.od;
  r.okres_do = okres.do;
}

function czytajFakture(f, bledy, brakujace, uwagi, wpisane, { operator, dzisiaj }) {
  let r = {};
  const wybor = (pole) => {
    if (pusty(f[pole])) return;
    if (LISTY[pole].includes(f[pole])) r[pole] = f[pole];
    else bledy.push({ pole, kod: "blad_wyboru" });
  };
  const pole = (nazwa, czytaj, kod) => {
    if (pusty(f[nazwa])) return;
    const w = typeof f[nazwa] === "string" ? czytaj(f[nazwa]) : { ok: false };
    if (w.ok) {
      r[nazwa] = w.wartosc;
      wpisane.push({ pole: nazwa, wartosc: w.wartosc });
    }
    // Kod z odczytu, gdy go podaje (cena w groszach), w pozostałych przypadkach kod pola.
    else bledy.push({ pole: nazwa, kod: w.kod ?? kod });
  };
  // Wartość odrzucona po odczycie (koniec okresu po porównaniu dat) nie trafia do danych.
  const odrzuc = (nazwa) => {
    delete r[nazwa];
    const i = wpisane.findIndex((p) => p.pole === nazwa);
    if (i >= 0) wpisane.splice(i, 1);
  };

  wybor("system_rozliczenia");
  if (r.system_rozliczenia === "opusty") {
    return operator ? { operator_dystrybucyjny: operator, ...r } : r;
  }

  wybor("sprzedawca");
  if (r.sprzedawca === "inny") pole("sprzedawca_nazwa", czytajTekstWolny, "tekst_wolny_blad");
  wybor("taryfa");
  if (r.taryfa === "inna") pole("taryfa_nazwa", czytajTekstWolny, "tekst_wolny_blad");
  if (!pusty(f.okres_miesiac)) {
    if (!pusty(f.okres_od) || !pusty(f.okres_do)) bledy.push({ pole: "okres_miesiac", kod: "blad_wyboru" });
    else czytajMiesiacFaktury(f.okres_miesiac, r, bledy, dzisiaj);
  } else {
    pole("okres_od", czytajDate, "faktura_data_format");
    pole("okres_do", czytajDate, "faktura_data_format");
  }
  if (r.okres_od && r.okres_do && r.okres_do < r.okres_od) {
    odrzuc("okres_do");
    bledy.push({ pole: "okres_do", kod: "faktura_okres" });
  } else if (r.okres_do && dzisiaj && r.okres_do > dzisiaj) {
    // Daty RRRR-MM-DD porównane jako tekst dają tę samą kolejność co w kalendarzu.
    odrzuc("okres_do");
    bledy.push({ pole: "okres_do", kod: "faktura_okres_przyszly" });
  }
  wybor("rodzaj_faktury");
  wybor("rodzaj_ceny");
  // Rodzaj umowy dotyczy tylko ceny stałej: cena dynamiczna nie jest taryfą zatwierdzoną przez
  // Prezesa URE. Odpowiedź przy innej cenie jest pomijana bez błędu (ukryte pole nie blokuje
  // zapisu). Pytanie nie należy do danych obowiązkowych z faktury.
  if (r.rodzaj_ceny === "stala") wybor("rodzaj_umowy");

  let cena = f.cena_energii_netto_zl_kwh;
  // Taryfa „inna”: klient może dodać pole strefy i zostawić je puste; puste pola na końcu listy
  // się nie liczą. Puste pole w środku dalej jest błędem liczby stref.
  if (Array.isArray(cena) && r.taryfa === "inna") {
    let koniec = cena.length;
    while (koniec > 0 && pusty(cena[koniec - 1])) koniec -= 1;
    cena = cena.slice(0, koniec);
  }
  // Grupa ze stałą liczbą stref: puste pola ponad tę liczbę (strona zostawia pola po zmianie grupy na taką,
  // która ma mniej stref, dopóki klient nie wyczyści wpisanej ceny) nie są błędem. Wypełnione są.
  if (Array.isArray(cena) && (STREFY[r.taryfa] ?? 0) > 1) {
    let koniec = cena.length;
    while (koniec > STREFY[r.taryfa] && pusty(cena[koniec - 1])) koniec -= 1;
    cena = cena.slice(0, koniec);
  }
  // Ceny w strefach bez wybranej grupy: grupa wróciła do pustego wyboru po zmianie operatora (strona zostawia
  // wpisane ceny w polach). Błąd stoi przy grupie, a ceny nie są ani błędne, ani brakujące.
  let poZmianieGrupy = false;
  if (Array.isArray(cena) && r.rodzaj_ceny === "dynamiczna") {
    // Przy cenie dynamicznej faktura podaje jedną średnią cenę, bez stref.
    if (!cena.every(pusty)) bledy.push({ pole: "cena_energii_netto_zl_kwh", kod: "faktura_cena_format" });
  } else if (Array.isArray(cena) && r.taryfa === undefined && !cena.every(pusty)) {
    poZmianieGrupy = true;
    bledy.push({ pole: "taryfa", kod: "faktura_taryfa_po_zmianie" });
  } else if (Array.isArray(cena)) {
    if (!cena.every(pusty)) {
      const liczba = STREFY[r.taryfa] ?? (r.taryfa === "inna" ? cena.length : 0);
      if (cena.some(pusty) || cena.length !== liczba || liczba > MAKS_STREF_INNA) {
        bledy.push({ pole: "cena_energii_netto_zl_kwh", kod: "faktura_strefy_liczba" });
      } else {
        const ceny = cena.map((c) => (typeof c === "string" ? czytajCene(c) : { ok: false }));
        const zle = ceny.findIndex((c) => !c.ok);
        if (zle >= 0) bledy.push({ pole: `cena_energii_netto_zl_kwh[${zle}]`, kod: ceny[zle].kod ?? "faktura_cena_format" });
        else {
          r.cena_energii_netto_zl_kwh = ceny.map((c) => c.wartosc);
          ceny.forEach((c, j) => wpisane.push({ pole: `cena_energii_netto_zl_kwh[${j}]`, wartosc: c.wartosc }));
        }
      }
    }
  } else {
    // Minus przyjmuje tylko cena dynamiczna; przy cenie stałej albo bez wybranego rodzaju to błąd faktura_cena_ujemna.
    pole("cena_energii_netto_zl_kwh", (c) => czytajCene(c, { dynamiczna: r.rodzaj_ceny === "dynamiczna" }), "faktura_cena_format");
  }

  for (const nazwa of ["oplata_mocowa_zl_mies", "oplata_abonamentowa_zl_mies", "oplata_stala_sieciowa_zl_mies", "oplata_przejsciowa_zl_mies"]) {
    pole(nazwa, czytajKwote, "faktura_kwota_format");
  }

  const inne = [];
  (Array.isArray(f.oplaty_stale_inne) ? f.oplaty_stale_inne : []).forEach((o, i) => {
    const bezNazwy = pusty(o?.nazwa);
    const bezKwoty = pusty(o?.kwota_zl_mies);
    if (bezNazwy && bezKwoty) return;
    if (bezNazwy || bezKwoty) {
      bledy.push({ pole: `oplaty_stale_inne[${i}]`, kod: "faktura_oplata_niepelna" });
      return;
    }
    const nazwa = czytajTekstWolny(o.nazwa);
    const kwota = czytajKwote(o.kwota_zl_mies);
    if (!nazwa.ok) bledy.push({ pole: `oplaty_stale_inne[${i}].nazwa`, kod: "tekst_wolny_blad" });
    if (!kwota.ok) bledy.push({ pole: `oplaty_stale_inne[${i}].kwota_zl_mies`, kod: "faktura_kwota_format" });
    if (nazwa.ok && kwota.ok) {
      inne.push({ nazwa: nazwa.wartosc, kwota_zl_mies: kwota.wartosc });
      wpisane.push({ pole: `oplaty_stale_inne[${i}].nazwa`, wartosc: nazwa.wartosc }, { pole: `oplaty_stale_inne[${i}].kwota_zl_mies`, wartosc: kwota.wartosc });
    }
  });
  if (inne.length > 0) r.oplaty_stale_inne = inne;

  if (r.okres_od && r.okres_do && numerDnia(dobaZTekstu(r.okres_do)) - numerDnia(dobaZTekstu(r.okres_od)) + 1 > OKRES_DLUGI_DNI) {
    uwagi.push({ kod: "FAKTURA_OKRES_DLUGI" });
  }
  const ceny = r.cena_energii_netto_zl_kwh === undefined ? [] : [r.cena_energii_netto_zl_kwh].flat();
  if (ceny.some((c) => nietypowaCena(c, r.rodzaj_ceny === "dynamiczna"))) uwagi.push({ kod: "FAKTURA_CENA_NIETYPOWA" });
  // Ceny w strefach są w danych tylko przy cenie innej niż dynamiczna i tylko wtedy, gdy wszystkie
  // są poprawne, a ich liczba zgadza się z taryfą.
  const cenyStref = r.cena_energii_netto_zl_kwh;
  if (Array.isArray(cenyStref) && Object.hasOwn(STREFY_KOLEJNOSC, r.taryfa ?? "") && cenyZamienione(r.taryfa, cenyStref)) {
    uwagi.push({ kod: "FAKTURA_CENY_KOLEJNOSC" });
  }

  const wymagane = [...OBOWIAZKOWE_R];
  if (r.sprzedawca === "inny") wymagane.splice(wymagane.indexOf("sprzedawca") + 1, 0, "sprzedawca_nazwa");
  if (r.taryfa === "inna") wymagane.splice(wymagane.indexOf("taryfa") + 1, 0, "taryfa_nazwa");
  const zBledem = new Set(bledy.map((b) => b.pole.replace(/\[.*$/, "")));
  // Błąd przy miesiącu to błąd obu dat okresu, więc żadna nie jest brakująca.
  if (zBledem.has("okres_miesiac")) zBledem.add("okres_od").add("okres_do");
  if (poZmianieGrupy) zBledem.add("cena_energii_netto_zl_kwh");
  for (const nazwa of wymagane) if (!(nazwa in r) && !zBledem.has(nazwa)) brakujace.push(nazwa);

  // Niezaznaczona korekta daje domyślne „rozliczeniowa”; samo to nie jest jeszcze odpowiedzią
  // klienta, więc bez innych pól faktura zostaje pusta (i nie ma faktury.json).
  const odpowiedzi = Object.keys(r).filter((k) => !(k === "rodzaj_faktury" && r[k] === "rozliczeniowa"));
  if (odpowiedzi.length === 0) return {};
  if (operator) r.operator_dystrybucyjny = operator;
  const uporzadkowane = {};
  for (const k of KOLEJNOSC_R) if (k in r) uporzadkowane[k] = r[k];
  r = uporzadkowane;
  return r;
}

// Moc instalacji w kWp (obecna i przed rozbudową): najwyżej 3 cyfry przed przecinkiem i 2 po nim,
// większa od zera.
const FORMAT_MOCY = { calkowitych: 3, miejsc: 2, dodatnia: true };
// Pojemność magazynu (obecnego i z oferty) w kWh.
const FORMAT_POJEMNOSCI = { calkowitych: 4, miejsc: 2, dodatnia: true };
// Liczba całkowita od 1 do 9 999 999 (roczna produkcja w kWh, cena oferty w zł). Najwyżej 7 cyfr,
// więc w polu nie zmieści się numer. Odstęp tylko między grupami po trzy cyfry („6 100”).
const FORMAT_CALKOWITEJ = { calkowitych: 7, miejsc: 0, dodatnia: true };

const OKRES_PRODUKCJI_12 = "ostatnie_12_miesiecy";

/**
 * Wartości listy okresu produkcji: ostatnie 12 miesięcy i trzy ostatnie zakończone lata
 * kalendarzowe (rok z `dzisiaj` pomniejszony o 1, 2 i 3). Bez dnia z zegara: null.
 */
export function okresyProdukcji(dzisiaj) {
  const rok = typeof dzisiaj === "string" ? liczbaZCyfr(dzisiaj.slice(0, 4)) : null;
  if (rok === null) return null;
  return [OKRES_PRODUKCJI_12, ...[1, 2, 3].map((i) => String(rok - i))];
}

/**
 * Okres rocznej produkcji, który najlepiej wpisać: wartość z listy okresyProdukcji i granice okna obliczeń raportu,
 * albo null. Okno to ostatnie 12 miesięcy ciągu pełnych miesięcy z zakresu zgłoszenia (`ciag_do`, `ciag_miesiace`),
 * tak jak liczy je silnik raportu. Podpowiedzią jest:
 * - rok `RRRR`, gdy okno to styczeń–grudzień tego roku, a rok jest na liście (trzy ostatnie zakończone lata);
 * - `ostatnie_12_miesiecy`, gdy okno kończy się w miesiącu tuż przed miesiącem dzisiejszej daty;
 * - gdy pasują obie, rok.
 * Wynik: { okres, od, do }, gdzie `od` i `do` to pierwszy i ostatni miesiąc okna jako „RRRR-MM”.
 * Null: okno nie pasuje do żadnej pozycji listy, ciąg ma mniej niż 12 miesięcy (raport nie liczy wtedy produkcji),
 * brak zakresu albo brak dzisiejszej daty. Czy zakres liczy silnik (układ pliku), ocenia wywołujący
 * (podpowiedzOkresuZestawu); ta funkcja patrzy tylko na zakres i datę. Nie zaznacza niczego na liście: wynik służy
 * wyłącznie do zdania pod polem produkcji.
 * @param {{ciag_do?: string, ciag_miesiace?: number}|null|undefined} zakres zakres zgłoszenia
 * @param {string|undefined} dzisiaj dzień z zegara „RRRR-MM-DD”, ta sama data, z której liczy się lista okresów
 */
export function podpowiedzOkresuProdukcji(zakres, dzisiaj) {
  const lista = okresyProdukcji(dzisiaj);
  const dzis = lista ? /^\d{4}-(\d{2})-\d{2}$/.exec(dzisiaj) : null;
  const koniec = /^(\d{4})-(\d{2})$/.exec(zakres?.ciag_do);
  if (!dzis || !koniec || !(zakres.ciag_miesiace >= 12)) return null;
  const rokDzis = liczbaZCyfr(dzisiaj.slice(0, 4));
  const miesiacDzis = liczbaZCyfr(dzis[1]);
  const miesiacKonca = liczbaZCyfr(koniec[2]);
  const numerKonca = numerMiesiaca(liczbaZCyfr(koniec[1]), miesiacKonca);
  const poczatek = miesiacZNumeru(numerKonca - 11);
  const ostatni = miesiacZNumeru(numerKonca);
  const zapis = (m) => `${m.rok}-${dwie(m.miesiac)}`;
  const granice = { od: zapis(poczatek), do: zapis(ostatni) };
  if (poczatek.miesiac === 1 && lista.includes(String(poczatek.rok))) return { okres: String(poczatek.rok), ...granice };
  if (numerKonca === numerMiesiaca(rokDzis, miesiacDzis) - 1) return { okres: OKRES_PRODUKCJI_12, ...granice };
  return null;
}

// Liczba, która jest poprawna poza tym, że ma za dużo cyfr przed przecinkiem. Inny zły zapis (litera,
// „zł”, za dużo miejsc po przecinku, zero) to zwykły błąd formatu, bo pomyłką nie jest wtedy sama długość.
function zaDuzaLiczba(tekst, opcje) {
  return !czytajDziesietna(tekst, opcje).ok && czytajDziesietna(tekst, { ...opcje, calkowitych: Infinity }).ok;
}

// Liczba całkowita z pola: { ok: true, wartosc: liczba } albo { ok: false, zaDuza }, gdzie `zaDuza`
// znaczy: poprawny zapis, ale za dużo cyfr.
// Długość liczy się przed usunięciem zer wiodących: liczba 6100 zapisana z siedmioma zerami z przodu ma
// 11 cyfr, więc jest za duża.
function czytajCalkowita(tekst) {
  if (typeof tekst === "string" && tekst.replace(/\D/g, "").length > FORMAT_CALKOWITEJ.calkowitych) {
    return { ok: false, zaDuza: czytajDziesietna(tekst, { ...FORMAT_CALKOWITEJ, calkowitych: Infinity }).ok };
  }
  const w = typeof tekst === "string" ? czytajDziesietna(tekst, FORMAT_CALKOWITEJ) : { ok: false };
  return w.ok ? { ok: true, wartosc: liczbaZCyfr(w.wartosc) } : { ok: false, zaDuza: false };
}

// Liczba zapisana jako „X.YY” (dwa miejsca po przecinku, jak daje czytajDziesietna z miejsc: 2) w setnych
// częściach jednostki, na samych cyfrach.
const setneCzesci = (zapis) => liczbaZCyfr(zapis.replace(".", ""));

// Cena z oferty poza przedziałem 500–10 000 zł za 1 kWh pojemności. Pojemność ma zawsze dwa miejsca
// po przecinku, więc w setnych częściach kWh (`setne`) cena w zł jest mniejsza niż 500 × setne / 100
// (czyli 5 × setne) albo większa niż 10 000 × setne / 100 (czyli 100 × setne). Same liczby całkowite,
// progi równe nie dają uwagi.
function cenaOfertyNietypowa(pojemnosc, cena) {
  const setne = setneCzesci(pojemnosc);
  return cena < 5 * setne || cena > 100 * setne;
}

function czytajInstalacje(f, bledy, wpisane, ostrzezenia, { dzisiaj } = {}) {
  const r = {};
  const liczba = (nazwa, opcje) => {
    if (pusty(f[nazwa])) return;
    const w = typeof f[nazwa] === "string" ? czytajDziesietna(f[nazwa], opcje) : { ok: false };
    if (w.ok) {
      r[nazwa] = w.wartosc;
      wpisane.push({ pole: nazwa, wartosc: w.wartosc });
    } else bledy.push({ pole: nazwa, kod: zaDuzaLiczba(f[nazwa], opcje) ? "instalacja_liczba_za_duza" : "instalacja_liczba_format" });
  };
  const wybor = (nazwa) => {
    if (pusty(f[nazwa])) return;
    if (LISTY[nazwa].includes(f[nazwa])) r[nazwa] = f[nazwa];
    else bledy.push({ pole: nazwa, kod: "blad_wyboru" });
  };

  liczba("moc_pv_kwp", FORMAT_MOCY);

  // Roczna produkcja z okresem. Produkcja bez okresu zatrzymuje zapis (okres_brak); okres bez
  // produkcji nie jest zapisywany (i nie jest sprawdzany). Do danych trafiają obie wartości albo żadna.
  if (!pusty(f.produkcja_roczna_kwh)) {
    const produkcja = czytajCalkowita(f.produkcja_roczna_kwh);
    if (!produkcja.ok) bledy.push({ pole: "produkcja_roczna_kwh", kod: produkcja.zaDuza ? "instalacja_liczba_za_duza" : "instalacja_produkcja_format" });
    let okresOk = false;
    if (pusty(f.produkcja_okres)) {
      bledy.push({ pole: "produkcja_okres", kod: "instalacja_produkcja_okres_brak" });
    } else {
      // Z dniem z zegara okres to wartość z listy; bez dnia (wiersz poleceń bez daty) każdy rok z zakresu lat.
      const lista = okresyProdukcji(dzisiaj);
      const rok = typeof f.produkcja_okres === "string" && /^\d{4}$/.test(f.produkcja_okres) ? liczbaZCyfr(f.produkcja_okres) : null;
      okresOk = typeof f.produkcja_okres === "string" && (lista ? lista.includes(f.produkcja_okres) : f.produkcja_okres === OKRES_PRODUKCJI_12 || (rok !== null && rokWZakresie(rok)));
      if (!okresOk) bledy.push({ pole: "produkcja_okres", kod: "blad_wyboru" });
    }
    if (produkcja.ok && okresOk) {
      r.produkcja_roczna_kwh = produkcja.wartosc;
      r.produkcja_okres = f.produkcja_okres;
      wpisane.push({ pole: "produkcja_roczna_kwh", wartosc: String(produkcja.wartosc) });
    }
  }

  wybor("magazyn");
  if (r.magazyn === "tak") {
    liczba("magazyn_pojemnosc_kwh", FORMAT_POJEMNOSCI);
    if (!pusty(f.magazyn_od)) {
      // Strona podaje wybór z dwóch list; „RRRR-” albo „-MM” znaczy, że wybrano tylko jedną część.
      const niepelny = typeof f.magazyn_od === "string" && /^(\d{4}-|-\d{2})$/.test(f.magazyn_od.trim());
      const m = typeof f.magazyn_od === "string" ? czytajMiesiac(f.magazyn_od) : { ok: false };
      if (m.ok) r.magazyn_od = m.wartosc;
      else bledy.push({ pole: "magazyn_od", kod: niepelny ? "instalacja_miesiac_niepelny" : "instalacja_miesiac_format" });
    }
  } else {
    // Oferta na magazyn: pola widać, gdy odpowiedź o magazynie jest inna niż „tak”. Pojemność i cena
    // razem albo żadna z nich. Po zmianie odpowiedzi na „tak” pola są ukryte, więc ich wartość (także
    // błędna albo niepełna) jest pomijana bez błędu.
    const maPojemnosc = !pusty(f.oferta_magazyn_pojemnosc_kwh);
    const maCene = !pusty(f.oferta_magazyn_cena_brutto_zl);
    const pojemnosc = maPojemnosc && typeof f.oferta_magazyn_pojemnosc_kwh === "string" ? czytajDziesietna(f.oferta_magazyn_pojemnosc_kwh, FORMAT_POJEMNOSCI) : { ok: false };
    const cena = maCene ? czytajCalkowita(f.oferta_magazyn_cena_brutto_zl) : { ok: false };
    if (maPojemnosc && !pojemnosc.ok) {
      bledy.push({ pole: "oferta_magazyn_pojemnosc_kwh", kod: zaDuzaLiczba(f.oferta_magazyn_pojemnosc_kwh, FORMAT_POJEMNOSCI) ? "instalacja_liczba_za_duza" : "instalacja_liczba_format" });
    }
    if (maCene && !cena.ok) bledy.push({ pole: "oferta_magazyn_cena_brutto_zl", kod: cena.zaDuza ? "instalacja_liczba_za_duza" : "instalacja_oferta_cena_format" });
    // Niepełna oferta: błąd przy pustym polu, o ile wypełnione jest poprawne (jego własny błąd mówi już, co poprawić).
    if (maPojemnosc && pojemnosc.ok && !maCene) bledy.push({ pole: "oferta_magazyn_cena_brutto_zl", kod: "instalacja_oferta_niepelna" });
    if (maCene && cena.ok && !maPojemnosc) bledy.push({ pole: "oferta_magazyn_pojemnosc_kwh", kod: "instalacja_oferta_niepelna" });
    if (pojemnosc.ok && cena.ok) {
      r.oferta_magazyn_pojemnosc_kwh = pojemnosc.wartosc;
      r.oferta_magazyn_cena_brutto_zl = cena.wartosc;
      wpisane.push({ pole: "oferta_magazyn_pojemnosc_kwh", wartosc: pojemnosc.wartosc }, { pole: "oferta_magazyn_cena_brutto_zl", wartosc: String(cena.wartosc) });
      // Oferta bywa nietypowa (np. cena z falownikiem), więc to tylko ostrzeżenie przy cenie.
      if (cenaOfertyNietypowa(pojemnosc.wartosc, cena.wartosc)) ostrzezenia.push({ pole: "oferta_magazyn_cena_brutto_zl", kod: "instalacja_oferta_nietypowa" });
    }
  }

  const zmiany = [];
  (Array.isArray(f.zmiany) ? f.zmiany : []).forEach((z, i) => {
    if (pusty(z?.rodzaj)) return;
    if (!LISTY.rodzaj_zmiany.includes(z.rodzaj)) {
      bledy.push({ pole: `zmiany[${i}]`, kod: "blad_wyboru" });
      return;
    }
    if (pusty(z.miesiac)) {
      bledy.push({ pole: `zmiany[${i}]`, kod: "instalacja_miesiac_brak" });
      return;
    }
    const m = typeof z.miesiac === "string" ? czytajMiesiac(z.miesiac) : { ok: false };
    if (!m.ok) {
      bledy.push({ pole: `zmiany[${i}]`, kod: "instalacja_miesiac_format" });
      return;
    }
    // Każdy rodzaj zmiany najwyżej raz.
    if (zmiany.some((x) => x.rodzaj === z.rodzaj)) {
      bledy.push({ pole: `zmiany[${i}]`, kod: "blad_wyboru" });
      return;
    }
    const zmiana = { rodzaj: z.rodzaj, miesiac: m.wartosc };
    // Moc instalacji przed rozbudową: nieobowiązkowa, w formacie mocy instalacji, tylko przy
    // rozbudowie instalacji fotowoltaicznej. Przy innej zmianie pole nie ma znaczenia i nie trafia
    // do pliku. Zły format to błąd pola; wpis zmiany zostaje bez tej wartości.
    // Gdy podana jest też obecna moc, moc przed rozbudową musi być od niej mniejsza; inaczej to
    // błąd pola i wartość nie trafia do pliku. Obie mają dwa miejsca po przecinku, więc porównanie
    // setnych części na samych cyfrach.
    if (z.rodzaj === "rozbudowa_pv" && !pusty(z.moc_przed_kwp)) {
      const moc = typeof z.moc_przed_kwp === "string" ? czytajDziesietna(z.moc_przed_kwp, FORMAT_MOCY) : { ok: false };
      if (!moc.ok) bledy.push({ pole: "moc_przed_kwp", kod: zaDuzaLiczba(z.moc_przed_kwp, FORMAT_MOCY) ? "instalacja_liczba_za_duza" : "instalacja_liczba_format" });
      else if (r.moc_pv_kwp !== undefined && setneCzesci(moc.wartosc) >= setneCzesci(r.moc_pv_kwp)) bledy.push({ pole: "moc_przed_kwp", kod: "instalacja_moc_przed_za_duza" });
      else {
        zmiana.moc_przed_kwp = moc.wartosc;
        wpisane.push({ pole: "moc_przed_kwp", wartosc: moc.wartosc });
      }
    }
    zmiany.push(zmiana);
  });
  if (zmiany.length > 0) r.zmiany = zmiany;
  return r;
}

// Budowa danych formularza z pliku (narzedzia/przygotuj.mjs). Strona zawsze buduje poprawny
// obiekt; plik pisany ręcznie może mieć literówkę w kluczu albo zły typ, a wtedy pole zostałoby
// po cichu pominięte. Zwraca ścieżkę pierwszego złego klucza (bez wartości) albo null.
const TEKST = "tekst";
const BUDOWA = {
  faktura: {
    sprzedawca: TEKST, sprzedawca_nazwa: TEKST, taryfa: TEKST, taryfa_nazwa: TEKST,
    okres_miesiac: TEKST, okres_od: TEKST, okres_do: TEKST, rodzaj_faktury: TEKST, system_rozliczenia: TEKST, rodzaj_ceny: TEKST,
    rodzaj_umowy: TEKST,
    cena_energii_netto_zl_kwh: "tekst albo lista tekstów",
    oplata_mocowa_zl_mies: TEKST, oplata_abonamentowa_zl_mies: TEKST, oplata_stala_sieciowa_zl_mies: TEKST,
    oplata_przejsciowa_zl_mies: TEKST,
    oplaty_stale_inne: [{ nazwa: TEKST, kwota_zl_mies: TEKST }],
  },
  instalacja: {
    moc_pv_kwp: TEKST, produkcja_roczna_kwh: TEKST, produkcja_okres: TEKST,
    magazyn: TEKST, magazyn_pojemnosc_kwh: TEKST, magazyn_od: TEKST,
    oferta_magazyn_pojemnosc_kwh: TEKST, oferta_magazyn_cena_brutto_zl: TEKST,
    zmiany: [{ rodzaj: TEKST, miesiac: TEKST, moc_przed_kwp: TEKST }],
  },
  zgoda: "logiczna",
};

function sprawdzBudowe(wartosc, wzor, sciezka) {
  if (wzor === TEKST) return typeof wartosc === "string" ? null : sciezka;
  if (wzor === "logiczna") return typeof wartosc === "boolean" ? null : sciezka;
  if (wzor === "tekst albo lista tekstów") {
    if (typeof wartosc === "string") return null;
    if (!Array.isArray(wartosc)) return sciezka;
    const zly = wartosc.findIndex((w) => typeof w !== "string");
    return zly < 0 ? null : `${sciezka}[${zly}]`;
  }
  if (Array.isArray(wzor)) {
    if (!Array.isArray(wartosc)) return sciezka;
    for (let i = 0; i < wartosc.length; i++) {
      const blad = sprawdzBudowe(wartosc[i], wzor[0], `${sciezka}[${i}]`);
      if (blad) return blad;
    }
    return null;
  }
  if (!obiekt(wartosc)) return sciezka;
  for (const [klucz, w] of Object.entries(wartosc)) {
    const pelna = sciezka ? `${sciezka}.${klucz}` : klucz;
    if (!Object.hasOwn(wzor, klucz)) return pelna;
    const blad = sprawdzBudowe(w, wzor[klucz], pelna);
    if (blad) return blad;
  }
  return null;
}

export function bladBudowyFormularza(dane) {
  if (!obiekt(dane)) return "formularz";
  return sprawdzBudowe(dane, BUDOWA, "");
}

// `operator`: operator sieci z trybu narzędzia (dla Taurona "tauron_dystrybucja"); bez niego
// faktura nie ma tego klucza. `dzisiaj`: dzień RRRR-MM-DD z zegara urządzenia; bez niego okres
// nie jest porównywany z dzisiejszą datą.
export function czytajFormularz(dane = {}, { operator, dzisiaj } = {}) {
  const bledy = [];
  const brakujace = [];
  const uwagi = [];
  const wpisane = [];
  const ostrzezenia = [];
  const raport = czytajFakture(dane.faktura ?? {}, bledy, brakujace, uwagi, wpisane, { operator, dzisiaj });
  const instalacja = czytajInstalacje(dane.instalacja ?? {}, bledy, wpisane, ostrzezenia, { dzisiaj });
  return { raport, instalacja, zgoda: dane.zgoda === true, bledy, brakujace, uwagi, ostrzezenia, wpisane };
}

/**
 * Która uwaga o okresie faktury stoi na ekranie, najwyżej jedna: raport pokazuje, co powinno być na fakturze, tylko dla
 * faktury za jeden pełny miesiąc kalendarzowy z ciągu pełnych miesięcy w danych z licznika (`zakres.ciag_od`–
 * `zakres.ciag_do`). Okres poza tym ciągiem ma jedno z trzech brzmień:
 * - `faktura_r_poza_zakresem_bez_miesiaca`: w zakresie nie ma żadnego pełnego miesiąca (brak `ciag_od`);
 * - `faktura_r_poza_zakresem`: lista miesięcy z pliku jest na ekranie (`listaWidoczna`), więc tekst mówi o liście;
 * - `faktura_r_poza_zakresem_bez_listy`: lista jest schowana (zaznaczony inny okres niż miesiąc albo pusta lista).
 * Okres w ciągu, ale innego kształtu, to `faktura_okres_inny`. Zakres obowiązuje w każdym trybie, także liczony z dni
 * przy pliku o nieznanym układzie. Bez zakresu ciągu nie znamy, więc liczy się tylko kształt. Bez obu dat, przy
 * odwróconych datach i przy zgłoszeniu bez raportu (`bezRaportu`) nie ma żadnej uwagi.
 * To tylko ekran: kody uwag w zgloszenie.json mają własne warunki (FAKTURA_OKRES_DLUGI, FAKTURA_R_POZA_ZAKRESEM).
 */
export function uwagaOkresuFaktury({ od, doDnia, zakres, bezRaportu, listaWidoczna, zmianaGrupy }) {
  if (bezRaportu || !od || !doDnia || od > doDnia) return null;
  // Po zmianie grupy (stanZmianyGrupy) liczą się miesiące od miesiąca zmiany, a faktura, która zaczyna się
  // wcześniej, ma własne brzmienie zamiast uwag o okresie spoza danych i o innym okresie niż miesiąc. Faktura, która
  // kończy się przed pierwszym miesiącem z danymi, idzie zwykłymi uwagami: o strefach z tamtego czasu pliki nic nie mówią.
  if (zmianaGrupy) {
    if (od.slice(0, 7) < zmianaGrupy.miesiac && doDnia.slice(0, 7) >= zmianaGrupy.odDanych) return zmianaGrupy.bezCen ? "faktura_r_przed_zmiana_grupy_bez_cen" : "faktura_r_przed_zmiana_grupy";
    zakres = { ...zakres, ciag_od: zmianaGrupy.miesiac };
  }
  if (zakres && !zakres.ciag_od) return "faktura_r_poza_zakresem_bez_miesiaca";
  if (zakres && !(od.slice(0, 7) >= zakres.ciag_od && doDnia.slice(0, 7) <= zakres.ciag_do)) {
    return listaWidoczna ? "faktura_r_poza_zakresem" : "faktura_r_poza_zakresem_bez_listy";
  }
  const miesiac = okresMiesiaca(od.slice(0, 7));
  return miesiac?.od === od && miesiac.do === doDnia ? null : "faktura_okres_inny";
}
