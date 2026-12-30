// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Grupy taryfowe na liście w kroku „Cena energii”, nazwy stref przy polach cen i układ pól ceny. Grupy i nazwy
// zależą od operatora sieci z kroku 1. Nazwy stref pochodzą z taryfy sprzedawcy z urzędu na obszarze
// operatora, bo formularz pyta o cenę energii, czyli o część faktury od sprzedawcy: G12w ma strefy szczytową
// i pozaszczytową u Taurona i Enei, a dzienną i nocną w PGE, Enerdze i Stoenie (szczytową nazywa je tam tylko
// sam operator sieci, sprzedawca z urzędu używa dziennej i nocnej). Grupy G12n (PGE), G12r (Energa) i G12as
// (Stoen) są dwustrefowe, G13 ma tylko Tauron. Pozostałe grupy, które mają cenę w taryfie sprzedawcy z urzędu
// tylko w części obszarów albo wcale, klient wpisuje jako „inna”.
//
// Operator bez wyboru albo spoza tabeli dostaje listę operatora „inny”: grupy G11, G12 i G12w z ogólnymi
// nazwami stref (droższa i tańsza), bo nazw stref u nieznanego operatora nie znamy.
//
// Moduł nie dotyka DOM i nie zawiera tekstów dla klienta: zwraca klucze tekstów z app/teksty.js.

import { STREFY } from "./formularz.js";

const OGOLNE = ["g11", "g12", "g12w", "inna"];

// Grupy na liście, w kolejności na ekranie. „inna” jest zawsze ostatnia.
export const GRUPY_OPERATORA = {
  tauron_dystrybucja: ["g11", "g12", "g12w", "g13", "inna"],
  pge_dystrybucja: ["g11", "g12", "g12w", "g12n", "inna"],
  enea_operator: ["g11", "g12", "g12w", "inna"],
  energa_operator: ["g11", "g12", "g12w", "g12r", "inna"],
  stoen_operator: ["g11", "g12", "g12w", "g12as", "inna"],
  inny: OGOLNE,
};

// Klucz tekstu z nazwami stref grupy u operatora. Pierwsza nazwa to strefa droższa (dzienna albo
// szczytowa), druga tańsza; kolejność cen w faktury.json jest ta sama dla wszystkich grup.
const NAZWY_STREF = {
  tauron_dystrybucja: { g12: "strefy_g12", g12w: "strefy_g12w", g13: "strefy_g13" },
  pge_dystrybucja: { g12: "strefy_g12", g12w: "strefy_g12", g12n: "strefy_g12" },
  enea_operator: { g12: "strefy_g12", g12w: "strefy_g12w" },
  energa_operator: { g12: "strefy_g12", g12w: "strefy_g12", g12r: "strefy_g12w" },
  stoen_operator: { g12: "strefy_g12", g12w: "strefy_g12", g12as: "strefy_g12" },
  inny: { g12: "strefy_ogolne_2", g12w: "strefy_ogolne_2" },
};

const znany = (operator) => typeof operator === "string" && Object.hasOwn(GRUPY_OPERATORA, operator);

export function grupyOperatora(operator) {
  return GRUPY_OPERATORA[znany(operator) ? operator : "inny"];
}

// Klucz tekstu z nazwami stref albo null: grupa jednostrefowa, „inna” i grupa, której operator nie
// ma na liście, nie mają nazw.
export function kluczNazwStref(operator, taryfa) {
  const nazwy = NAZWY_STREF[znany(operator) ? operator : "inny"];
  return typeof taryfa === "string" && Object.hasOwn(nazwy, taryfa) ? nazwy[taryfa] : null;
}

/**
 * Klucz tekstu ze wskazówką pod polami stref albo null. Godziny w tekście trzystrefowym są z taryfy G13 Taurona
 * (klucz nazw `strefy_g13`). Gdy pól jest więcej niż nazw w grupie, nie ma żadnej z nich. Ogólne nazwy stref
 * operatora „inny” nie pochodzą z taryfy, więc wskazówki tam nie ma.
 * @param {string|null} kluczNazw wynik kluczNazwStref
 * @param {number} liczba liczba pól stref na ekranie
 */
export function kluczWskazowkiStref(kluczNazw, liczba) {
  if (kluczNazw === "strefy_g13") return liczba === 3 ? "strefy_nazwy_pomoc_3" : null;
  if (kluczNazw === "strefy_g12" || kluczNazw === "strefy_g12w") return liczba === 2 ? "strefy_nazwy_pomoc" : null;
  return null;
}

/**
 * Układ pól ceny energii: jedno pole albo pola stref.
 * @param {object} p
 * @param {string} p.sprzedawca wartość z listy sprzedawców ("" bez wyboru)
 * @param {string} p.rodzajCeny "stala", "dynamiczna" albo "" (bez wyboru liczy się jak cena stała)
 * @param {string} p.taryfa grupa taryfowa ("" bez wyboru)
 * @param {string} p.wyborInnej przy grupie „inna”: "jedna" albo "strefy"
 * @param {number} p.wpisanychDo liczba pól stref do ostatniego z wpisaną ceną (0, gdy żadne nie ma ceny)
 * @param {number} p.ostatnioPokazane liczba pól stref pokazanych ostatnio
 * @param {number} p.strefInnej liczba pól stref wybrana przez klienta przy grupie „inna”
 * @returns {{ znane: boolean, wyborTrybu: boolean, osierocone: boolean, liczba: number }} `liczba` to liczba pól
 *   stref (0: jedno pole ceny). `znane`: grupa ma kilka stref. `wyborTrybu`: grupa „inna” (klient wybiera jedną
 *   cenę albo ceny w strefach). `osierocone`: bez grupy, ale z wpisanymi cenami w polach stref.
 *
 * Pstryk z ceną stałą ma jedną cenę na całą dobę bez względu na grupę. Cena dynamiczna też ma jedno pole.
 * Pola z wpisaną ceną nie znikają, gdy nowa grupa ma mniej stref (G13 zmienione na G12) ani gdy grupa wróciła
 * do pustego wyboru po zmianie operatora: zostają, dopóki klient ich nie przypisze albo nie wyczyści.
 */
export function polaCen({ sprzedawca, rodzajCeny, taryfa, wyborInnej, wpisanychDo, ostatnioPokazane, strefInnej }) {
  const stala = rodzajCeny !== "dynamiczna" && sprzedawca !== "pstryk";
  const strefGrupy = STREFY[taryfa] ?? 0;
  const znane = stala && strefGrupy > 1;
  const wyborTrybu = stala && taryfa === "inna";
  const osierocone = stala && taryfa === "" && ostatnioPokazane > 0 && wpisanychDo > 0;
  let liczba = 0;
  if (znane) liczba = Math.max(strefGrupy, wpisanychDo);
  else if (osierocone) liczba = Math.max(ostatnioPokazane, wpisanychDo);
  else if (wyborTrybu && wyborInnej === "strefy") liczba = strefInnej;
  return { znane, wyborTrybu, osierocone, liczba };
}

// Etykiety stref w pliku godzinowym Taurona (raport godzinowy, a w pliku z przycisku „Pobierz dane” po zamianie
// T1–T3, etykiety-stref.js) dla grup, których etykiety znamy. G11 ma jedną etykietę na całą
// dobę (potwierdzoną w pliku tej grupy), G13 trzy: szczyty przed- i popołudniowy oraz resztę dnia (etykiety
// z plików G13 i z opisu stref tej grupy). Etykiet G12 i G12w nie znamy, więc ich tu nie ma. Stała nie ma
// dat: etykiety stref w plikach mogą zmienić się razem z taryfą, a wtedy trzeba je uzupełnić tutaj.
export const ETYKIETY_STREF = Object.freeze({
  g11: Object.freeze(["Cała doba"]),
  g13: Object.freeze(["Szczyt przedpołudniowy", "Szczyt popołudniowy", "Reszta dnia"]),
});

/**
 * Czy grupa taryfowa z formularza nie pasuje do etykiet stref w pliku godzinowym Taurona (prawda: niezgodność).
 * Używają jej tryb Taurona i tryb ogólny z plikiem z przycisku „Pobierz dane” w eLiczniku.
 * @param {string|undefined} taryfa grupa z formularza ("g11", "g12", "g12w", "g13", "inna", … albo "" bez wyboru)
 * @param {Iterable<string>|null} etykiety zbiór etykiet stref z ostatniego miesiąca ciągu; null albo pusty,
 *   gdy pliki nie mają pełnego miesiąca (nie ma czego porównać, więc nie ma niezgodności)
 *
 * Reguła:
 * - G11 i G13: niezgodność, gdy w zbiorze jest etykieta spoza etykiet tej grupy (zbiór częściowy jest zgodny);
 * - G12 i G12w (etykiet nie znamy): niezgodność tylko wtedy, gdy wszystkie etykiety zbioru należą do etykiet
 *   G11 albo wszystkie do etykiet G13, także zbiór częściowy: dwustrefowa grupa nie ma etykiet jednej doby ani
 *   etykiet trójstrefowych;
 * - każda inna grupa i brak wyboru: bez sprawdzenia.
 * Tak samo porównuje silnik raportu.
 */
export function taryfaNiezgodnaZEtykietami(taryfa, etykiety) {
  const zbior = new Set(etykiety ?? []);
  if (zbior.size === 0) return false;
  const wszystkieZ = (znane) => [...zbior].every((e) => znane.includes(e));
  if (taryfa === "g11" || taryfa === "g13") return !wszystkieZ(ETYKIETY_STREF[taryfa]);
  if (taryfa === "g12" || taryfa === "g12w") return wszystkieZ(ETYKIETY_STREF.g11) || wszystkieZ(ETYKIETY_STREF.g13);
  return false;
}
