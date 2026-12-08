// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// `zgloszenie.json` w trybie ogólnym: opis plików z listą kolumn, uwagi i rozmiar. Wspólne dla
// zestawu plików (który liczy rozmiar opisu już w kroku z plikami) i dla składania zgłoszenia.
//
// Opis pliku (`pliki[]`) to wpis z opisPliku (ogolny.js) z nazwą `pomiary_N.csv` na początku.
// Gdy kilka plików ma identyczną listę kolumn (nazwy, rodzaje, decyzje, role i ich źródła), lista
// `kolumny` jest zapisana przy pierwszym z nich, a kolejne mają zamiast niej `kolumny_jak` z nazwą
// tego pliku. Dzięki temu dwanaście plików o 64 kolumnach tych samych nazw mieści się w limicie
// rozmiaru pliku JSON.
//
// Do zapisu nie trafia nazwa pliku wejściowego ani nazwa arkusza, ani żadna wartość z komórek.

import { doJson } from "./json.js";
import { naglowekZgloszenia } from "./zgloszenie.js";
import { opisPliku } from "./ogolny.js";

/**
 * `pliki[]` dla przyjętych plików zestawu w kolejności z ZIP-a ({ nazwa, stanPliku }).
 */
export function opisPlikowZestawu(przyjete) {
  const pierwsze = new Map(); // lista kolumn jako tekst -> nazwa pierwszego pliku z tą listą
  return przyjete.map((p) => {
    const opis = opisPliku(p.stanPliku);
    const klucz = JSON.stringify(opis.kolumny);
    const wczesniejszy = pierwsze.get(klucz);
    if (wczesniejszy === undefined) {
      pierwsze.set(klucz, p.nazwa);
      return { nazwa: p.nazwa, ...opis };
    }
    const { kolumny, ...reszta } = opis;
    return { nazwa: p.nazwa, ...reszta, kolumny_jak: wczesniejszy };
  });
}

/**
 * Uwagi zestawu plików w kolejności: pliki (kody uwag każdego pliku), potem zakres. Pola poza `kod`
 * i `gdzie` służą tylko stronie.
 */
export function uwagiZestawu(zestaw) {
  const uwagi = [];
  zestaw.przyjete.forEach((p, i) => {
    for (const u of p.widok.uwagi) uwagi.push({ kod: u.kod, gdzie: `pliki[${i}]` });
  });
  for (const u of zestaw.uwagi) uwagi.push(u);
  return uwagi;
}

/**
 * Obiekt `zgloszenie.json` dla zestawu w trybie ogólnym. `uwagi`: lista { kod, gdzie }; zawsze jest
 * w zapisie, także pusta. `zakres` jest tylko przy policzonym zakresie (układ rozpoznany albo plik `nieznany` z dni),
 * a `sprawdzone_przez_uzytkownika` tylko przy układzie `nieznany`.
 */
export function zgloszenieOgolne({ zestaw, numer, utworzono, zgoda, uwagi }) {
  return {
    ...naglowekZgloszenia({ numer, utworzono, zgoda, tryb: "ogolny" }),
    ...(zestaw.operator && { operator: zestaw.operator }),
    ppe_porownane: zestaw.ppePorownane,
    // Potwierdzenie klienta jest tylko przy układzie `nieznany`; pliki układów rozpoznanych (stałe
    // kolumny) nie mają listy kolumn ani potwierdzenia, więc i klucza nie ma.
    ...(zestaw.uklad === "nieznany" && { sprawdzone_przez_uzytkownika: true }),
    pliki: opisPlikowZestawu(zestaw.przyjete),
    ...(zestaw.zakres && { zakres: zestaw.zakres }),
    uwagi: uwagi.map(({ kod, gdzie }) => ({ kod, gdzie })),
  };
}

const NUMER_PRZYKLADOWY = "0000-0000";
const DATA_PRZYKLADOWA = "2026-01-01";

/**
 * Rozmiar w bajtach `zgloszenie.json` zestawu w trybie ogólnym bez uwag z formularza (numer i data
 * mają stałą długość), do sprawdzenia limitu już w kroku z plikami.
 */
export function rozmiarOpisuZestawu(zestaw) {
  const json = doJson(zgloszenieOgolne({ zestaw, numer: NUMER_PRZYKLADOWY, utworzono: DATA_PRZYKLADOWA, zgoda: false, uwagi: uwagiZestawu(zestaw) }));
  return new TextEncoder().encode(json).length;
}
