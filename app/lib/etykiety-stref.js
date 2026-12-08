// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Zamiana oznaczeń stref z pliku z przycisku „Pobierz dane” w eLiczniku (T1, T2, T3) na nazwy stref z raportu
// godzinowego. Raport godzinowy ma w kolumnie stref nazwy („Cała doba”, „Szczyt przedpołudniowy” i dalsze), a plik
// „Pobierz dane” oznaczenia T1–T3. Żeby ciąg pełnych miesięcy i kontrola grupy taryfowej widziały te same
// etykiety, co raport liczony po stronie ProsumentLab, dane do zakresu biorą etykiety po zamianie. Sam plik w
// zgłoszeniu zostaje bez zmian, z T1–T3: ta funkcja nie dotyka pliku wyjściowego.
//
// Reguły (każdy wiersz ma dobę i oznaczenie strefy):
// - doba, w której jest T3, to doba grupy trójstrefowej (G13): T1, T2 i T3 tej doby zamieniają się kolejno na
//   „Szczyt przedpołudniowy”, „Szczyt popołudniowy” i „Reszta dnia” (taka jest kolejność stref tej grupy; w dobie
//   weekendowej jest sama T3);
// - miesiąc, w którym wszystkie wiersze mają T1, to miesiąc grupy jednostrefowej (G11): T1 zamienia się na
//   „Cała doba”;
// - reszta zostaje bez zmian: T1 i T2 w miesiącu bez T3 (grupa dwustrefowa, której nazw stref nie znamy), T1 w dobie
//   bez T3 w miesiącu, w którym inna doba ma T3 albo T2 (zmiana taryfy w środku miesiąca zostaje widoczna jako
//   osobna etykieta i przerywa ciąg miesięcy), a także każda inna etykieta, także nazwa strefy.
// Doba i miesiąc wiersza to doba godziny, do której wiersz należy: znacznik 24:00 kończy ostatnią godzinę tej samej doby.

import { ETYKIETY_STREF } from "./taryfy.js";

// Oznaczenia T1–T3 w kolejności stref grupy trójstrefowej.
const NAZWY_TROJSTREFOWEJ = new Map([
  ["T1", ETYKIETY_STREF.g13[0]],
  ["T2", ETYKIETY_STREF.g13[1]],
  ["T3", ETYKIETY_STREF.g13[2]],
]);
const NAZWA_JEDNOSTREFOWEJ = ETYKIETY_STREF.g11[0];

const kluczDoby = ({ rok, miesiac, dzien }) => `${rok}-${miesiac}-${dzien}`;
const kluczMiesiaca = ({ rok, miesiac }) => `${rok}-${miesiac}`;

/**
 * Etykiety stref po zamianie. Czysta funkcja: wejście zostaje nietknięte.
 * @param {{ doba: { rok: number, miesiac: number, dzien: number }, strefa: string }[]} wiersze
 * @returns {string[]} etykiety w kolejności wierszy
 */
export function zamienEtykietyStref(wiersze) {
  const dobyZT3 = new Set();
  const miesiaceInne = new Set();
  for (const { doba, strefa } of wiersze) {
    if (strefa === "T3") dobyZT3.add(kluczDoby(doba));
    if (strefa !== "T1") miesiaceInne.add(kluczMiesiaca(doba));
  }
  return wiersze.map(({ doba, strefa }) => {
    if (dobyZT3.has(kluczDoby(doba)) && NAZWY_TROJSTREFOWEJ.has(strefa)) return NAZWY_TROJSTREFOWEJ.get(strefa);
    if (strefa === "T1" && !miesiaceInne.has(kluczMiesiaca(doba))) return NAZWA_JEDNOSTREFOWEJ;
    return strefa;
  });
}
