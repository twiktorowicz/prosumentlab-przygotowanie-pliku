// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Bezpiecznik identyfikatorów: ostatnie sprawdzenie pliku wyjściowego przed dopuszczeniem go
// do ZIP-a. Sprawdza każdy wiersz wyniku, łącznie z nagłówkiem. W wyniku nie może być:
// 1. żadnej z usuniętych wartości (numer płatnika, numer PPE) o długości co najmniej 6 znaków,
//    także samych cyfr takiej wartości: kolumna PPE ma postać "PPE:" i 18 cyfr, a do innej
//    kolumny mogłyby przeciec same cyfry;
// 2. ciągu 12 i więcej cyfr;
// 3. słowa „PPE” jako całego słowa, bez względu na wielkość liter;
// 4. kodu PPE w standardzie GS1 (590 i 15 cyfr), także z pojedynczymi spacjami albo myślnikami
//    między cyframi;
// 5. adresu e-mail;
// 6. w żadnym polu poza polem znacznika, po usunięciu wszystkiego, co nie jest cyfrą: cyfr
//    żadnej z usuniętych wartości (od 6 cyfr) ani 12 i więcej cyfr z rzędu. Łapie numer zapisany
//    z odstępami, kropkami albo ukośnikami. Pole znacznika jest pominięte, bo data i godzina dają
//    12 cyfr i mogłyby przypadkiem zawierać numer.
// Wynik podaje tylko numer wiersza, nigdy treść.
// Pliki JSON zgłoszenia (pola wpisane ręcznie) przechodzą reguły 1–5 bez reguły 6 (opcja
// `regula6: false`): reguła 6 jest dla kolumn pliku z licznika, a w JSON-ie dwie daty w jednej
// linii dałyby 16 cyfr.

/**
 * Wyrażenie na kod PPE w standardzie GS1: „590” i 15 cyfr, przed każdą z 15 cyfr może stać odstęp
 * opisany klasą `separator` (przy bezpieczniku: pojedyncza spacja albo myślnik; wzorce trybu
 * ogólnego dopuszczają każdy odstęp, kropkę i ukośnik, także podwójne). To jedyne miejsce, w którym
 * zapisany jest kształt numeru GS1.
 */
export const gs1 = (separator = "[ -]?", flagi = "") => new RegExp(`590(?:${separator}\\d){15}`, flagi);

const SLOWO_PPE = /(?<![\p{L}\p{N}_])PPE(?![\p{L}\p{N}_])/iu;
const REGULY_BAZOWE = [/\d{12,}/, gs1()];

// Reguła 5. Adres e-mail to „@” ze znakiem adresu tuż przed nim i ciągiem znaków adresu tuż za
// nim, w którym jest kropka z co najmniej jednym znakiem przed nią i za nią. Znak adresu to każda
// jednostka UTF-16 poza odstępem, „@” i średnikiem. To ten sam warunek co wzorzec
// /[^\s@;]+@[^\s@;]+\.[^\s@;]+/, ale wzorzec szukany od każdej pozycji cofał się po całym polu bez
// „@” i czas rósł z kwadratem długości pola. Tu sprawdzenie zaczyna się tylko od „@”, a ciąg za
// każdym „@” kończy się najpóźniej na następnym „@”, więc każdy znak jest czytany najwyżej dwa
// razy.
const ZNAK_ADRESU = /[^\s@;]/;
export function adresEmail(tekst) {
  for (let at = tekst.indexOf("@"); at >= 0; at = tekst.indexOf("@", at + 1)) {
    if (at === 0 || !ZNAK_ADRESU.test(tekst[at - 1])) continue;
    let kropka = -1;
    let koniec = at + 1;
    while (koniec < tekst.length && ZNAK_ADRESU.test(tekst[koniec])) {
      if (kropka < 0 && koniec > at + 1 && tekst[koniec] === ".") kropka = koniec;
      koniec++;
    }
    if (kropka >= 0 && kropka < koniec - 1) return true;
  }
  return false;
}

// `linie`: [{tekst, linia}], gdzie `linia` to numer linii w pliku wejściowym.
// `poleZnacznika`: numer pola (od 0, separator średnik) pomijanego w regule 6.
// `regula6`: false wyłącza regułę 6. `slowoPpe`: false wyłącza regułę 3 (słowo „PPE”); tak sprawdzany
// jest plik wyjściowy trybu ogólnego, bo samo słowo w komórce nie jest numerem (numer łapią pozostałe
// reguły i wzorce trybu ogólnego). Tryb Taurona zawsze z regułą słowa.
export function sprawdzBezpiecznik(linie, usunieteWartosci, { poleZnacznika = -1, regula6: zRegula6 = true, slowoPpe = true } = {}) {
  const reguly = slowoPpe ? [REGULY_BAZOWE[0], SLOWO_PPE, REGULY_BAZOWE[1]] : REGULY_BAZOWE;
  const szukane = new Set();
  const cyfryUsunietych = new Set();
  for (const w of usunieteWartosci) {
    const cyfry = w.replace(/\D/g, "");
    if (w.length >= 6) szukane.add(w);
    if (cyfry.length >= 6) {
      szukane.add(cyfry);
      cyfryUsunietych.add(cyfry);
    }
  }
  const lista = [...szukane];
  const listaCyfr = [...cyfryUsunietych];
  const regula6 = (tekst) =>
    tekst.split(";").some((pole, i) => {
      if (i === poleZnacznika) return false;
      const cyfry = pole.replace(/\D/g, "");
      return cyfry.length >= 12 || listaCyfr.some((w) => cyfry.includes(w));
    });
  for (const { tekst, linia } of linie) {
    if (lista.some((w) => tekst.includes(w)) || reguly.some((r) => r.test(tekst)) || adresEmail(tekst) || (zRegula6 && regula6(tekst))) return { linia };
  }
  return null;
}
