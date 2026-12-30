// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Pamięć odpowiedzi o cenie energii: kwota wpisana w jednym znaczeniu nie pojawia się w polu o innym znaczeniu.
// Moduł nie dotyka DOM; strona (main.js) odczytuje i ustawia pola. Pamięć żyje tylko w otwartej stronie.
//
// Rodzaj ceny: osobna odpowiedź dla Pstryka i osobna dla pozostałych sprzedawców (także bez wyboru).
// Przy przejściu na Pstryka pierwszy raz zaznacza się cena dynamiczna.
// Rodzaj umowy (źródło ceny stałej): osobna odpowiedź dla każdej wartości listy sprzedawców.
// Cena w pojedynczym polu: osobno cena stała (wspólna dla sprzedawców spoza Pstryka), cena stała Pstryka
// i średnia cena dynamiczna każdego sprzedawcy. Stawki stref: jedna pamięć według kolejności pól.
//
// W zdarzeniu `change` pole wyboru ma już nową wartość, więc poprzedniego sprzedawcę, rodzaj ceny
// i znaczenie narysowanego pola moduł pamięta sam.

const PSTRYK = "pstryk";

export function nowyStanCeny() {
  return {
    sprzedawca: "",
    rodzajCeny: "",
    rodzajPstryka: "",
    rodzajInnych: "",
    umowy: new Map(),
    ceny: new Map(),
    strefy: [],
    // Znaczenie narysowanego pola pojedynczego; null, gdy go nie ma (stoją pola stref).
    znaczeniePola: null,
  };
}

/**
 * Zmiana sprzedawcy albo rodzaju ceny.
 * @param {object} stan
 * @param {{ sprzedawca: string, rodzajCeny: string, rodzajUmowy: string }} odpowiedzi to, co jest teraz
 *   zaznaczone na stronie ("" bez wyboru)
 * @returns {{ rodzajCeny: string, rodzajUmowy: string }} co strona ma zaznaczyć ("": odznaczyć wszystko)
 */
export function przejscie(stan, { sprzedawca, rodzajCeny, rodzajUmowy }) {
  const zmianaSprzedawcy = sprzedawca !== stan.sprzedawca;
  const naPstryka = sprzedawca === PSTRYK;
  const zPstrykaAlboNaNiego = naPstryka !== (stan.sprzedawca === PSTRYK);
  const bylaStala = stan.rodzajCeny === "stala";

  let rodzaj = rodzajCeny;
  if (zPstrykaAlboNaNiego && naPstryka) {
    stan.rodzajInnych = stan.rodzajCeny;
    rodzaj = stan.rodzajPstryka || "dynamiczna";
  } else if (zPstrykaAlboNaNiego) {
    stan.rodzajPstryka = stan.rodzajCeny;
    rodzaj = stan.rodzajInnych;
  }
  const stala = rodzaj === "stala";

  // Odpowiedź o rodzaju umowy zapisujemy opuszczanemu sprzedawcy, tylko gdy pytanie było widoczne.
  if (bylaStala && (zmianaSprzedawcy || !stala)) stan.umowy.set(stan.sprzedawca, rodzajUmowy);
  const zapisana = stan.umowy.get(sprzedawca) ?? "";
  let umowa = rodzajUmowy;
  if (zPstrykaAlboNaNiego || (stala && !bylaStala)) umowa = zapisana;
  else if (zmianaSprzedawcy && stala && umowa === "") umowa = zapisana;

  stan.sprzedawca = sprzedawca;
  stan.rodzajCeny = rodzaj;
  return { rodzajCeny: rodzaj, rodzajUmowy: umowa };
}

/**
 * Wartości z pól narysowanych dotąd trafiają do pamięci, zanim pola zostaną narysowane od nowa.
 * @param {object} stan
 * @param {{ jedna: string|null, strefy: string[] }} pola `jedna` null, gdy pola pojedynczego nie ma;
 *   `strefy` to wartości pól stref w kolejności (puste, gdy ich nie ma)
 */
export function zapiszPola(stan, { jedna, strefy }) {
  // Znaczenie z chwili rysowania, nie z bieżących odpowiedzi: te są już zmienione.
  if (jedna !== null && stan.znaczeniePola !== null) stan.ceny.set(stan.znaczeniePola, jedna);
  strefy.forEach((wartosc, i) => {
    stan.strefy[i] = wartosc;
  });
  stan.znaczeniePola = null;
}

function znaczenie({ sprzedawca, rodzajCeny }) {
  if (rodzajCeny === "dynamiczna") return `dynamiczna:${sprzedawca}`;
  return sprzedawca === PSTRYK ? "stala:pstryk" : "stala:inni";
}

/** Rysowane jest pole pojedyncze: zapamiętuje jego znaczenie i zwraca wartość, którą ma dostać. */
export function narysujPole(stan) {
  stan.znaczeniePola = znaczenie(stan);
  return stan.ceny.get(stan.znaczeniePola) ?? "";
}
