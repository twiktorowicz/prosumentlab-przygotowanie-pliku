// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Opis układu pliku (`odcisk`) dla zgłoszenia z samym komentarzem: dla pliku, który klient próbował
// dodać, wynik odczytu bez żadnej wartości z komórek i bez nazwy pliku. Klient zaznacza, czy go
// dołączyć, i widzi dokładną treść przed wysłaniem. Służy nam do rozpoznawania układów plików
// kolejnych operatorów.
//
// Wpis dla jednego pliku:
// - plik tekstowy albo arkusz z odczytaną tabelą: { rodzaj_pliku: "tekst" | "arkusz", wynik,
//   kodowanie_wejscia i separator (dla arkusza zamiast nich `arkusz`: liczba, numer, daty_z_liczb,
//   pominiete_komorki), wiersze_danych, odrzucone_wiersze_przed_naglowkiem,
//   odrzucone_wiersze_po_tabeli, kolumny: [{ nazwa, rodzaj, rola }] };
// - plik z eLicznika (raport godzinowy): bez listy kolumn, bo układ jest znany;
// - plik, którego tabeli nie udało się odczytać: { rodzaj_pliku: "tekst" | "arkusz" | "binarny",
//   wynik: kod, rozmiar } (bez nazw części ZIP-a i bez treści).
// `wynik` to kod z odczytu wielkimi literami: PRZYJETY albo kod odrzucenia (OGOLNY_NIE_ODCZYTANO,
// OGOLNY_ZNAKI, OGOLNY_ZA_DUZY, OGOLNY_KODOWANIE, OGOLNY_WIELE_PUNKTOW, ARKUSZ_XML, BLAD_DATA itd.).
// Plik ze znakami sterującymi dostaje wynik OGOLNY_ZNAKI razem z opisem tabeli: nazwy kolumn są
// wtedy czyszczone ze znaków sterujących i formatujących tak jak w zgloszenie.json.
//
// Nazwa nagłówka w opisie przeszła przez te same wzorce co w zgloszenie.json: numer, adres e-mail
// i słowo PPE dają „(nazwa usunięta)”, nazwa jest czyszczona i ucinana do 60 znaków (nazwaZapis).
// Reguła z nazwami wciąż przepuszcza słowa (nazwisko w nagłówku), dlatego klient widzi opis przed
// wysłaniem. Rola kolumny to propozycja narzędzia, także dla kolumn, które w zgłoszeniu z plikiem
// byłyby usunięte.

import { czyArkusz, czytajArkusz } from "./arkusz.js";
import { dekoduj, LIMIT_BAJTOW } from "./dekodowanie.js";
import { czytajTauron } from "./tauron.js";
import { analizaTabeli, arkuszDoZapisu } from "./ogolny.js";
import { czyBinarny, czytajTekstOgolny, tabelaZArkusza } from "./ogolny-tabela.js";

// Najwięcej plików w opisie: ostatnie, które klient próbował dodać (tyle, ile plików mieści zgłoszenie).
export const MAKS_ODCISK = 12;

const rodzajNieczytelnego = (bajty) => (czyArkusz(bajty) ? "arkusz" : czyBinarny(bajty) ? "binarny" : "tekst");
const nieczytelny = (rozmiar, rodzaj, kod) => ({ rodzaj_pliku: rodzaj, rozmiar, wynik: kod });

// Wpis dla pliku z odczytaną tabelą. `zrodlo`: { kodowanie, separator } albo { arkusz }.
function wpisTabeli(tabela, zrodlo, wynikBazowy, znaki) {
  // Plik z danymi więcej niż jednego punktu poboru: w zgłoszeniu z plikiem byłby odrzucony.
  const { kolumny, punkty } = analizaTabeli(tabela);
  const wynik = znaki ? "OGOLNY_ZNAKI" : punkty.size > 1 ? "OGOLNY_WIELE_PUNKTOW" : wynikBazowy;
  return {
    rodzaj_pliku: zrodlo.arkusz ? "arkusz" : "tekst",
    wynik,
    ...(zrodlo.arkusz
      ? { arkusz: arkuszDoZapisu(zrodlo.arkusz) }
      : { kodowanie_wejscia: zrodlo.kodowanie, separator: zrodlo.separator }),
    wiersze_danych: tabela.dane.length,
    odrzucone_wiersze_przed_naglowkiem: tabela.przed,
    odrzucone_wiersze_po_tabeli: tabela.po,
    kolumny: kolumny.map((k) => ({ nazwa: k.nazwaZapis, rodzaj: k.rodzaj, rola: k.rola })),
  };
}

async function opisz(bajty, rozmiar) {
  // Plik większy niż limit odczytu: strona nie czyta go w całości, tylko początek (do rozpoznania
  // rodzaju), a rozmiar podaje osobno.
  if (rozmiar > LIMIT_BAJTOW) return nieczytelny(rozmiar, rodzajNieczytelnego(bajty), "OGOLNY_ZA_DUZY");
  if (czyArkusz(bajty)) {
    const a = await czytajArkusz(bajty);
    if (!a.ok) return nieczytelny(rozmiar, "arkusz", a.kod);
    const t = tabelaZArkusza(a.tabela);
    if (!t.ok) return nieczytelny(rozmiar, "arkusz", t.kod);
    return wpisTabeli(t.tabela, { arkusz: a.arkusz }, "PRZYJETY", false);
  }
  // Raport godzinowy z eLicznika: znany układ, więc tylko wynik, kodowanie i liczba wierszy.
  const d = dekoduj(bajty);
  if (d.ok) {
    const w = czytajTauron(d.tekst);
    if (w.ok) return { rodzaj_pliku: "tekst", wynik: "PRZYJETY", kodowanie_wejscia: d.kodowanie, separator: "srednik", wiersze_danych: w.wierszeDanych };
    if (w.kod !== "blad_inny_operator" && w.kod !== "blad_nieznany") return nieczytelny(rozmiar, "tekst", w.kod.toUpperCase());
  }
  const t = czytajTekstOgolny(bajty, { dopuscZnaki: true });
  // Plik w UTF-16 ma bajty zerowe, ale jest tekstem w kodowaniu, którego narzędzie nie czyta.
  if (!t.ok) return nieczytelny(rozmiar, t.kod === "OGOLNY_KODOWANIE" ? "tekst" : rodzajNieczytelnego(bajty), t.kod);
  return wpisTabeli(t.tabela, { kodowanie: t.kodowanie, separator: t.separator }, "PRZYJETY", t.znaki === true);
}

/**
 * Wpis opisu układu dla jednego pliku (bajty). `rozmiar`: rozmiar pliku, gdy `bajty` to tylko jego
 * początek (plik większy niż limit odczytu); domyślnie długość bajtów. Nie zgłasza wyjątku: plik,
 * którego odczyt się nie powiódł, dostaje wynik OGOLNY_NIE_ODCZYTANO.
 */
export async function odciskPliku(bajty, rozmiar = bajty.length) {
  try {
    return await opisz(bajty, rozmiar);
  } catch {
    return nieczytelny(rozmiar, rodzajNieczytelnego(bajty), "OGOLNY_NIE_ODCZYTANO");
  }
}

/**
 * Opis układu najwyżej MAKS_ODCISK ostatnich plików z listy w kolejności dodawania. Pozycja listy
 * to bajty pliku albo { bajty, rozmiar } (początek pliku większego niż limit odczytu i jego rozmiar).
 */
export async function odciskPlikow(lista) {
  const wpisy = [];
  for (const p of lista.slice(-MAKS_ODCISK)) wpisy.push(p instanceof Uint8Array ? await odciskPliku(p) : await odciskPliku(p.bajty, p.rozmiar));
  return wpisy;
}
