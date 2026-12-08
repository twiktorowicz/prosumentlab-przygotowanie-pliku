// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Komentarz klienta (uwagi do zgłoszenia i treść wiadomości bez pliku): normalizacja, limit
// długości i plik komentarz.txt.
//
// Normalizacja przed zapisem, w tej kolejności:
// 1. CRLF i CR na LF; separatory linii i akapitu (U+2028, U+2029) na LF;
// 2. tabulator na spację;
// 3. pozostałe znaki sterujące (kategoria Cc) i formatujące (Cf) usunięte; zostaje tylko LF;
// 4. co najwyżej dwa znaki LF z rzędu;
// 5. odstępy na początku i na końcu przycięte.
// Komentarz pusty po normalizacji nie ma pliku. Limit 1000 znaków liczy się po normalizacji,
// w punktach kodowych (nie w jednostkach UTF-16 ani w bajtach).
//
// Plik komentarz.txt: UTF-8 bez BOM, z jednym LF na końcu, najwyżej 4096 bajtów (1000 znaków po
// cztery bajty to 4000 bajtów i LF). Skrypt przyjmujący odrzuca plik z innymi znakami sterującymi,
// ze znakami formatującymi i spoza UTF-8, więc te same reguły stosujemy tutaj.
//
// Bezpiecznik identyfikatorów komentarza nie sprawdza: to wiadomość klienta, a nie dane do
// obliczeń. Dlatego komentarz nie trafia do żadnego narzędzia AI i nie obejmuje go zgoda na
// przypadek testowy. Numer ani adres wpisany w komentarzu zostają bez zmian.

export const LIMIT_KOMENTARZA = 1000;
export const LIMIT_PLIKU_KOMENTARZA = 4096;

// CRLF, CR oraz separatory linii (U+2028) i akapitu (U+2029), czyli kategorie Zl i Zp.
const KONCE_LINII = /\r\n|\r|[\p{Zl}\p{Zp}]/gu;
// Znaki sterujące (poza LF) i formatujące.
const DO_USUNIECIA = /[\p{Cc}\p{Cf}]/gu;

/**
 * @param {unknown} wejscie tekst wpisany przez klienta (nie tekst: traktowany jak pusty)
 * @returns {{ tekst: string, dlugosc: number, bajty: Uint8Array | null, blad: "komentarz_za_dlugi" | null }}
 *   `tekst`: komentarz po normalizacji; `dlugosc`: liczba punktów kodowych; `bajty`: zawartość
 *   pliku komentarz.txt albo null (pusty komentarz albo za długi); `blad`: klucz tekstu błędu.
 */
export function przygotujKomentarz(wejscie) {
  const surowy = typeof wejscie === "string" ? wejscie : "";
  const tekst = surowy
    .replace(KONCE_LINII, "\n")
    .replace(/\t/g, " ")
    .replace(DO_USUNIECIA, (znak) => (znak === "\n" ? "\n" : ""))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const dlugosc = [...tekst].length;
  if (dlugosc === 0) return { tekst: "", dlugosc: 0, bajty: null, blad: null };
  if (dlugosc > LIMIT_KOMENTARZA) return { tekst, dlugosc, bajty: null, blad: "komentarz_za_dlugi" };
  const bajty = new TextEncoder().encode(`${tekst}\n`);
  // 1000 znaków po cztery bajty to 4001 bajtów, więc ten warunek jest tylko strażą limitu pliku.
  if (bajty.length > LIMIT_PLIKU_KOMENTARZA) return { tekst, dlugosc, bajty: null, blad: "komentarz_za_dlugi" };
  return { tekst, dlugosc, bajty, blad: null };
}
