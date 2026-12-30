// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Składanie zgłoszenia w trybie ogólnym i zgłoszenia z samym komentarzem. Tryb Taurona składa
// zgloszenie.js; tu jest też funkcja, która wybiera tryb zestawu plików (zlozZgloszenieZestawu).
//
// Tryb ogólny (zlozZgloszenieOgolny): zestaw plików z ogolny-zestaw.js, pola formularza, komentarz
// i potwierdzenie klienta. ZIP: zgloszenie.json (tryb `ogolny`, operator, opis plików z listą
// kolumn, zakres tylko gdy policzony, uwagi), faktury.json (wersja 2) i instalacja.json
// (wersja 3), gdy są dane, pomiary_N.csv i komentarz.txt jako ostatni. Zapis jest niemożliwy, gdy:
// - jest blokada (bezpiecznik, kilka punktów poboru, sprzeczne wartości, różne punkty);
// - nie ma przyjętego pliku albo pole formularza ma błąd;
// - zestaw ma zatrzymanie (za mało kolumn, usunięte kolumny z datą, liczbami albo energią, brak operatora) albo zgloszenie.json ma ponad 65 536
//   bajtów (`zgloszenie_za_duzy_opis`);
// - klient nie zaznaczył potwierdzenia, że w podglądzie nie ma jego danych osobowych
//   (`ogolny_potwierdzenie_brak`). Potwierdzenie jest tylko przy układzie `nieznany`; pliki układów
//   rozpoznanych mają stałe kolumny, więc zgłoszenie z samymi takimi plikami go nie wymaga
//   (`wymagaPotwierdzenia: false`) i nie ma w zgloszenie.json klucza `sprawdzone_przez_uzytkownika`.
//
// Zgłoszenie z samym komentarzem (zlozZgloszenieKomentarz): jeden ekran z operatorem
// (nieobowiązkowy), wiadomością (obowiązkowa) i opisem układu plików (za zgodą klienta). ZIP ma dwa
// pliki: zgloszenie.json z `tryb: "komentarz"` (bez `pliki`, `zakres`, `uwagi`) i komentarz.txt.
// Opis układu (`odcisk`) buduje odcisk.js; gdy zgloszenie.json przekracza 64 KiB, odpadają z niego
// najstarsze pliki (bez komunikatu, nie ma zatrzymania). Numer zgłoszenia jest nowy przy każdym wysłaniu
// wiadomości; nadaje go wywołujący.
//
// Nazwa pliku wejściowego nie trafia do żadnego z tych zgłoszeń: moduły nie dostają nazw plików.

import { czytajFormularz } from "./formularz.js";
import { dobaZTekstu } from "./kalendarz.js";
import { doJson } from "./json.js";
import { przygotujKomentarz } from "./komentarz.js";
import { OPERATORZY } from "./ogolny.js";
import { uwagiZestawu, zgloszenieOgolne } from "./ogolny-opis.js";
import { bezRaportu, jedenKierunekEnergii, przygotujZestaw, stanZakresu } from "./ogolny-zestaw.js";
import { taryfaNiezgodnaZEtykietami } from "./taryfy.js";
import { okresWPelnychDobach } from "./zakres.js";
import { stanZmianyGrupy } from "./zmiana-grupy.js";
import {
  blokadaPlikowJson, LIMIT_PLIKU_JSON, naglowekZgloszenia, nazwaZip, plikiFormularza, polaBezpiecznika, przygotujPliki, utworzZipZgloszenia,
  uwagiFormularza, zawartoscZip, zlozZgloszenie,
} from "./zgloszenie.js";

const OPERATORY = new Set(OPERATORZY);
const rozmiarJson = (obiekt) => new TextEncoder().encode(doJson(obiekt)).length;

/**
 * Zgłoszenie w trybie ogólnym. Zestaw musi mieć tryb `ogolny`.
 * @param {object} p
 * @param {object} p.zestaw wynik zlozZestaw / przygotujZestaw
 * @param {object} p.formularz surowe wartości pól (formularz.js)
 * @param {string} p.numer numer zgłoszenia XXXX-XXXX
 * @param {string} p.utworzono dzień RRRR-MM-DD z zegara urządzenia
 * @param {string} [p.komentarz] uwagi klienta
 * @param {boolean} [p.potwierdzenie] potwierdzenie klienta, że w podglądzie nie ma jego danych osobowych
 */
export function zlozZgloszenieOgolne({ zestaw, formularz, numer, utworzono, komentarz, potwierdzenie }) {
  if (zestaw.tryb !== "ogolny") throw new Error("zlozZgloszenieOgolne: zestaw w trybie ogolny");
  const blokady = [...zestaw.blokady];
  const form = czytajFormularz(formularz, { operator: zestaw.operator ?? undefined, dzisiaj: utworzono });
  const kom = przygotujKomentarz(komentarz);
  if (kom.blad) form.bledy.push({ pole: "komentarz", kod: kom.blad });
  // Grupa taryfowa z formularza niezgodna ze strefami w pliku: błąd pola taryfa, jak w trybie Taurona. Tylko plik z przycisku
  // „Pobierz dane” w eLiczniku, bo tylko on ma etykiety stref, które znamy (po zamianie T1–T3 na nazwy z raportu godzinowego);
  // pliki PGE i Enei stref nie mają, a etykiet pliku o nieznanym układzie nie znamy.
  if (zestaw.uklad === "elicznik_dane" && taryfaNiezgodnaZEtykietami(form.raport.taryfa, zestaw.analiza?.etykietyCiagu)) form.bledy.push({ pole: "taryfa", kod: "faktura_taryfa_niezgodna" });

  // Faktura poza zakresem plików: tylko przy policzonym zakresie (pelneDoby): układ rozpoznany albo plik
  // o nieznanym układzie z zakresem z dni. Bez zakresu nie ma pełnych dób, więc uwagi też nie ma.
  const r = form.raport;
  const pelneDoby = zestaw.analiza?.pelneDoby ?? null;
  const fakturaPozaZakresem = pelneDoby !== null && Boolean(r.okres_od && r.okres_do) && !okresWPelnychDobach(zestaw.analiza, dobaZTekstu(r.okres_od), dobaZTekstu(r.okres_do));
  const uwagi = [...uwagiZestawu(zestaw), ...uwagiFormularza(form, { miesiacePlikow: zestaw.analiza?.miesiacePlikow ?? null, fakturaPozaZakresem })];
  // Po zmianie grupy (tylko plik „Pobierz dane”) zakres zgłoszenia zależy od odpowiedzi klienta (zmiana-grupy.js).
  const zmianaGrupy = stanZmianyGrupy(zestaw.analiza, form.raport);
  const zakres = zmianaGrupy?.zakres ?? zestaw.zakres;
  const zgloszenie = zgloszenieOgolne({ zestaw: { ...zestaw, zakres }, numer, utworzono, zgoda: form.zgoda, uwagi });
  const { faktury, instalacja } = plikiFormularza(form);
  const zawartosc = zawartoscZip({
    zgloszenie, faktury, instalacja, pomiary: zestaw.przyjete.map((p) => ({ bajty: p.wyjscie.bajty, crc: p.wyjscie.crc })), komentarz: kom.bajty,
  });

  // Numer punktu poboru z pliku jest tylko w pamięci; bezpiecznik plików JSON szuka go także
  // w polach wpisanych ręcznie i w nazwach kolumn.
  const usuniete = zestaw.przyjete.flatMap((p) => (p.stanPliku.ppe === null ? [] : [p.stanPliku.ppe]));
  const wJson = blokadaPlikowJson(zawartosc, usuniete);
  if (wJson) blokady.push({ kod: "blad_bezpiecznik_formularz" });

  const wymagaPotwierdzenia = zestaw.uklad === "nieznany";
  const brakPotwierdzenia = wymagaPotwierdzenia && potwierdzenie !== true;
  const zatrzymania = [...zestaw.zatrzymania];
  if (rozmiarJson(zgloszenie) > LIMIT_PLIKU_JSON && !zatrzymania.includes("zgloszenie_za_duzy_opis")) zatrzymania.push("zgloszenie_za_duzy_opis");
  if (brakPotwierdzenia) zatrzymania.push("ogolny_potwierdzenie_brak");

  let powod = null;
  if (blokady.length > 0) powod = "blokada";
  else if (zestaw.przyjete.length === 0) powod = "brak_plikow";
  else if (form.bledy.length > 0) powod = "bledy_pol";
  else if (zatrzymania.some((z) => z !== "ogolny_potwierdzenie_brak")) powod = "zatrzymanie";
  else if (brakPotwierdzenia) powod = "brak_potwierdzenia";

  return {
    tryb: "ogolny",
    wymagaPotwierdzenia,
    blokady,
    polaBezpiecznika: wJson ? polaBezpiecznika(form.wpisane, usuniete) : [],
    bledyPol: form.bledy,
    ostrzezeniaPol: form.ostrzezenia,
    brakujace: form.brakujace,
    uwagi,
    zakres,
    zmianaGrupy,
    zgoda: form.zgoda,
    zatrzymania,
    zawartosc,
    moznaZapisac: powod === null,
    powod,
    nazwaZip: nazwaZip(numer),
  };
}

/**
 * Zgłoszenie z samym komentarzem.
 * @param {object} p
 * @param {string} p.komentarz wiadomość (obowiązkowa)
 * @param {string} [p.operator] operator sieci wybrany przez klienta (lista OPERATORZY); pusty: bez klucza
 * @param {object[]} [p.odcisk] opis układu plików (odcisk.js), tylko gdy klient zaznaczył jego dołączenie;
 *   gdy zgloszenie.json przekroczy 64 KiB, z opisu odpadają najstarsze pliki (początek listy)
 * @param {string} p.numer nowy numer zgłoszenia XXXX-XXXX
 * @param {string} p.utworzono dzień RRRR-MM-DD z zegara urządzenia
 */
export function zlozZgloszenieKomentarz({ komentarz, operator, odcisk, numer, utworzono }) {
  const bledy = [];
  const kom = przygotujKomentarz(komentarz);
  // Za długa wiadomość ma własny tekst (komentarz_za_dlugi mówi o „uwagach” z kroku 5).
  if (kom.blad) bledy.push({ pole: "komentarz", kod: "komentarz_tylko_za_dlugi" });
  else if (kom.bajty === null) bledy.push({ pole: "komentarz", kod: "komentarz_tylko_pusty" });
  const maOperatora = typeof operator === "string" && operator !== "";
  if (maOperatora && !OPERATORY.has(operator)) bledy.push({ pole: "operator", kod: "blad_wyboru" });

  const zbuduj = (opis) => ({
    // Zgoda na przypadek testowy: pole wymagane przez skrypt przyjmujący; w tym trybie zawsze false
    // (wiadomość nie jest przypadkiem testowym).
    ...naglowekZgloszenia({ numer, utworzono, zgoda: false, tryb: "komentarz" }),
    ...(maOperatora && OPERATORY.has(operator) && { operator }),
    ...(opis.length > 0 && { odcisk: opis }),
  });
  // Opis układu większy niż 64 KiB: narzędzie opuszcza z niego najstarsze pliki (początek listy), aż
  // zgloszenie.json się zmieści, i wysyła wiadomość bez komunikatu. Pliki są w kolejności dodawania,
  // więc zostają najnowsze. Samo `zgloszenie_za_duzy_opis` dotyczy tylko zgłoszenia z plikami.
  let opis = Array.isArray(odcisk) ? [...odcisk] : [];
  while (opis.length > 0 && rozmiarJson(zbuduj(opis)) > LIMIT_PLIKU_JSON) opis = opis.slice(1);
  const zgloszenie = zbuduj(opis);
  const zawartosc = zawartoscZip({ zgloszenie, faktury: null, instalacja: null, pomiary: [], komentarz: kom.bajty });

  const blokady = [];
  if (blokadaPlikowJson(zawartosc, [])) blokady.push({ kod: "blad_bezpiecznik_formularz" });
  const zatrzymania = [];

  let powod = null;
  if (blokady.length > 0) powod = "blokada";
  else if (bledy.length > 0) powod = "bledy_pol";

  return {
    tryb: "komentarz",
    blokady,
    polaBezpiecznika: [],
    bledyPol: bledy,
    ostrzezeniaPol: [],
    brakujace: [],
    uwagi: [],
    zakres: null,
    zgoda: false,
    zatrzymania,
    zawartosc,
    // Opis układu, który naprawdę jest w zgłoszeniu (po opuszczeniu najstarszych plików): to pokazuje
    // strona klientowi przed wysyłką. Bez klucza, gdy opisu nie ma.
    ...(opis.length > 0 && { odcisk: opis }),
    moznaZapisac: powod === null,
    powod,
    nazwaZip: nazwaZip(numer),
  };
}

/**
 * Zgłoszenie dla zestawu plików w dowolnym trybie: Taurona (zgloszenie.js), ogólnego albo bez
 * przyjętego pliku (zapis niemożliwy, powód brak_plikow). Składa zawartość ZIP-a i sprawdza ją pod względem
 * formatu; to, czy zgłoszenie ma sens dla sprawdzenia obliczeń, ocenia zlozZgloszenieDoWyslania.
 */
export function zlozZgloszenieZestawu({ zestaw, formularz, numer, utworzono, komentarz, potwierdzenie }) {
  if (zestaw.tryb === "ogolny") return zlozZgloszenieOgolne({ zestaw, formularz, numer, utworzono, komentarz, potwierdzenie });
  const przygotowane = zestaw.tryb === "tauron" ? zestaw.tauron.wynik : przygotujPliki([]);
  const wynik = zlozZgloszenie({ przygotowane, formularz, numer, utworzono, komentarz });
  // Plik z blokadą z samego odczytu (kilka punktów poboru w pliku) nie jest przyjęty, więc nie trafia do
  // przygotowanych plików; jego blokada musi dojść do wyniku, inaczej zgłoszenie powstałoby bez tego
  // pliku (tak jak przy odczycie wszystkich plików naraz).
  const zOdczytu = zestaw.blokady.filter((b) => b.plik !== undefined);
  if (zOdczytu.length === 0) return { ...wynik, tryb: zestaw.tryb ?? null, zatrzymania: [] };
  return { ...wynik, tryb: zestaw.tryb ?? null, zatrzymania: [], blokady: [...zOdczytu, ...wynik.blokady], moznaZapisac: false, powod: "blokada" };
}

/**
 * Zgłoszenie, które strona zapisuje i wysyła: zlozZgloszenieZestawu z blokadami danych więcej. Obliczenia
 * sprawdzamy na danych z licznika razem z danymi z faktury, więc zgłoszenie bez danych z faktury albo
 * bez pełnego miesiąca nic nie daje, a dane godzinowe to dane osobowe (minimalizacja). Gdy nie ma innej przyczyny,
 * zapis i wysyłka są niemożliwe, jeśli:
 * - w trybie Taurona albo przy układzie z importem w silniku żaden miesiąc nie jest pełny (powód `brak_zakresu`);
 * - plik układu z importem ma tylko jeden kierunek energii albo (plik „Pobierz dane”) kierunki w rozłącznych dobach (powód
 *   `brak_kierunku`); plik „Pobierz dane” bez jednej serii nie dociera tu, bo jest odrzucony przy odczycie;
 * - system rozliczenia to opusty, a dane obejmują od 1 do 5 pełnych miesięcy (powód `opusty_za_krotko`): w opustach
 *   nie ma danych z faktury do porównania, a raport potrzebuje co najmniej 6 miesięcy;
 * - brakuje pola obowiązkowego z faktury, w każdym trybie (powód `brak_danych`). Lista `brakujace` pochodzi
 *   z czytajFormularz, więc przy systemie opustów jest krótsza.
 * To jest ostatnia bramka przed krokiem 6: „Dalej” zatrzymuje te same przyczyny już w kroku, w którym je
 * widać, a ta funkcja pilnuje ich także wtedy, gdy klient dotarłby do kroku 6 inną drogą. Wynik niesie też
 * `bezRaportu`: od 1 do 5 pełnych miesięcy (ogolny-zestaw.js, bezRaportu), od czego zależą teksty „bez raportu”
 * od kroku 4 do ekranu po wysłaniu, i `opustyZaKrotko`: opusty przy takich danych (tekst pod pytaniem o system
 * rozliczenia i zatrzymanie „Dalej” w kroku 2). `wynikWstepny`: wynik wstępny w układzie, który silnik liczy sam,
 * a `opustyWstepny`: to samo przy opustach bez zmiany grupy. Wiersz poleceń (narzedzia/przygotuj.mjs) składa ZIP bez tych blokad.
 */
export function zlozZgloszenieDoWyslania(opcje) {
  const wynik = zlozZgloszenieZestawu(opcje);
  const stan = stanZakresu(opcje.zestaw, wynik.zakres);
  // Po zmianie grupy, dopóki nie ma odpowiedzi o systemie i grupie, nie wiemy jeszcze, czy raport powstanie.
  const bez = wynik.zmianaGrupy?.stan !== "nieustalony" && bezRaportu(opcje.zestaw, wynik.zakres);
  const opusty = opcje.formularz?.faktura?.system_rozliczenia === "opusty";
  // Wynik wstępny w układzie, który silnik liczy sam (zakres ze zgłoszenia): raport nie ocenia wtedy magazynu
  // i nie szacuje produkcji z mocy, więc część podpowiedzi jest inna.
  const wynikWstepny = stan === "raport" && wynik.zakres.klasyfikacja === "wynik_wstepny";
  // Po zmianie grupy pod pytaniem o system stoją teksty o zmianie.
  const opustyWstepny = wynikWstepny && opusty && !wynik.zmianaGrupy;
  const z = { ...wynik, bezRaportu: bez, opustyZaKrotko: bez && opusty, wynikWstepny, opustyWstepny };
  if (!z.moznaZapisac) return z;
  if (stan === "brak") return { ...z, moznaZapisac: false, powod: "brak_zakresu" };
  if (jedenKierunekEnergii(opcje.zestaw)) return { ...z, moznaZapisac: false, powod: "brak_kierunku" };
  if (z.opustyZaKrotko) return { ...z, moznaZapisac: false, powod: "opusty_za_krotko" };
  if (z.brakujace.length > 0) return { ...z, moznaZapisac: false, powod: "brak_danych" };
  return z;
}

/**
 * Całe zgłoszenie z bajtów plików (wiersz poleceń i testy): odczyt, zestaw, złożenie i ZIP. `zip` to
 * null, gdy zapis jest niemożliwy. Opcje: formularz, numer, utworzono, komentarz, potwierdzenie
 * i operator (dla pliku o nieznanym układzie).
 */
export async function przygotujZgloszenieZestawu(bajtyPlikow, { operator = null, ...opcje }) {
  const zestaw = await przygotujZestaw(bajtyPlikow, { operator });
  const wynik = zlozZgloszenieZestawu({ zestaw, ...opcje });
  return { ...wynik, zestaw, zip: wynik.moznaZapisac ? await utworzZipZgloszenia(wynik) : null };
}
