// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Lista kolumn pliku w trybie ogólnym do pokazania na stronie (krok „plik z licznika”): wiersze
// listy z grupami kolejnych kolumn i skracanie tekstów z pliku do podglądu. Bez DOM: strona tylko
// zamienia wiersze na elementy, a decyzje klienta zapisuje przez zmienKolumny, zmienRole
// i zmienJednostke (ogolny.js).

// Najwięcej znaków tekstu z pliku (nazwa kolumny, nazwa arkusza) pokazywanych na stronie. Tekst
// z pliku klienta nie ma ograniczenia długości, a na stronie ma się zmieścić w wierszu.
export const MAKS_ZNAKOW_PODGLADU = 60;

/**
 * Tekst z pliku skrócony do `maks` znaków (punktów kodowych, nie jednostek UTF-16) z wielokropkiem.
 * Tylko do pokazania na stronie (wstawiany przez textContent); do zgłoszenia nie trafia.
 */
export function przytnij(tekst, maks = MAKS_ZNAKOW_PODGLADU) {
  const znaki = [...String(tekst)];
  return znaki.length <= maks ? znaki.join("") : `${znaki.slice(0, maks).join("")}…`;
}

/**
 * Wiersze listy kolumn z widoku pliku (`widok` z ogolny.js), w kolejności z pliku. Grupa kolejnych
 * kolumn (`v.grupy`: co najmniej cztery kolumny o nazwach różniących się liczbą na końcu) to jedna
 * pozycja, chyba że jej pierwsza kolumna jest w zbiorze `rozwiniete` (klient wybrał „Pokaż każdą
 * kolumnę osobno”; zwinąć jej z powrotem się nie da). Wiersz:
 * { klucz, indeksy, grupa ({ od, do, liczba } albo null), nazwa, kluczRodzaju, zostaje, mozeWrocic,
 *   kluczPowodu (null: bez dopisku powodu; widok daje go tylko kolumnie usuniętej), rola, rolaZrodlo, probka }.
 * Pozycja grupy ma nazwę „pierwsza – ostatnia”, wartości i rolę pierwszej kolumny, a decyzję
 * i możliwość przywrócenia wspólne dla wszystkich kolumn grupy.
 */
export function wierszeKolumn(v, rozwiniete = new Set()) {
  const zGrupy = new Map(v.grupy.filter((g) => !rozwiniete.has(g.indeksy[0])).map((g) => [g.indeksy[0], g]));
  const wiersze = [];
  for (let j = 0; j < v.kolumny.length; j++) {
    const k = v.kolumny[j];
    const g = zGrupy.get(k.indeks);
    if (!g) {
      wiersze.push({
        klucz: `k${k.indeks}`,
        indeksy: [k.indeks],
        grupa: null,
        nazwa: k.nazwa,
        kluczRodzaju: k.kluczRodzaju,
        zostaje: k.zostaje,
        mozeWrocic: k.mozeWrocic,
        kluczPowodu: k.kluczPowodu ?? null,
        rola: k.rola,
        rolaZrodlo: k.rolaZrodlo,
        probka: k.probka,
      });
      continue;
    }
    const czlonkowie = g.indeksy.map((i) => v.kolumny[i]);
    const zostaje = czlonkowie.every((c) => c.zostaje);
    wiersze.push({
      klucz: `g${k.indeks}`,
      indeksy: [...g.indeksy],
      grupa: { od: g.od, do: g.do, liczba: g.liczba },
      nazwa: `${g.od} – ${g.do}`,
      kluczRodzaju: k.kluczRodzaju,
      zostaje,
      mozeWrocic: czlonkowie.every((c) => c.mozeWrocic),
      kluczPowodu: k.kluczPowodu ?? null,
      rola: k.rola,
      rolaZrodlo: k.rolaZrodlo,
      probka: k.probka,
    });
    // Kolumny grupy są już na liście: pomijamy je w dalszej pętli.
    j += g.liczba - 1;
  }
  return wiersze;
}
