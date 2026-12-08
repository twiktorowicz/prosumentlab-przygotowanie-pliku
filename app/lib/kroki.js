// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Kolejność kroków kreatora. Przy systemie opustów (net-metering) krok 3 (cena energii) nie ma
// pytań, więc kreator go pomija: z kroku 2 do 4 i z kroku 4 do 2. Liczba kroków i numeracja się nie
// zmieniają: po kroku 2 napis mówi „Krok 4 z 6”, a pasek postępu wypełnia także krok 3. Warunek
// (opusty) jest podawany przy każdym wywołaniu, więc po zmianie systemu rozliczenia krok 3 wraca.

export const KROKI = 6;
const KROK_CENY = 3;

export function nastepnyKrok(krok, opusty) {
  if (krok >= KROKI) return KROKI;
  return opusty && krok + 1 === KROK_CENY ? krok + 2 : krok + 1;
}

export function poprzedniKrok(krok, opusty) {
  if (krok <= 1) return 1;
  return opusty && krok - 1 === KROK_CENY ? krok - 2 : krok - 1;
}
