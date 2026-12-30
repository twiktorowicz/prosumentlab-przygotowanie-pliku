// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Składanie zgłoszenia: pliki z licznika, zakres, formularz, uwagi, zawartość ZIP-a.
// Tę samą funkcję wywołuje strona (main.js) i wiersz poleceń (narzedzia/przygotuj.mjs), więc
// oba dają ten sam ZIP co do bajtu dla tych samych danych, numeru i daty.
//
// ZIP powstaje tylko wtedy, gdy:
// - jest co najmniej jeden przyjęty plik;
// - nie ma blokady: bezpiecznik w pliku albo w plikach JSON, kilka punktów poboru w pliku, różne
//   punkty poboru w plikach, sprzeczne wartości tej samej godziny;
// - żadne pole formularza nie ma błędu.
// Plik, którego narzędzie nie umie odczytać, nie blokuje: po prostu nie trafia do zgłoszenia.
// Duplikat też nie trafia (czytajPliki): ten sam wynik po usunięciu kolumn co plik wcześniej
// przyjęty i te same numery albo żadnych numerów.
// Zakres, faktura spoza zakresu, brak pól obowiązkowych i pliki bez numerów tylko informują.
//
// Treść CSV jest kodowana raz, przy odczycie plików (przygotujPliki), razem z sumą CRC. Złożenie
// zgłoszenia po zmianie pola buduje tylko pliki JSON; archiwum powstaje osobno
// (utworzZipZgloszenia), na stronie po wejściu na krok ze sprawdzeniem zgłoszenia. Archiwum jest
// kompresowane asynchronicznie (zip.js), więc utworzZipZgloszenia i przygotujZgloszenie zwracają
// obietnicę.

import { dekoduj } from "./dekodowanie.js";
import { czytajTauron } from "./tauron.js";
import { analizujZakres, okresWPelnychDobach } from "./zakres.js";
import { czytajFormularz } from "./formularz.js";
import { stanZmianyGrupy } from "./zmiana-grupy.js";
import { taryfaNiezgodnaZEtykietami } from "./taryfy.js";
import { numerMiesiaca, dobaZTekstu } from "./kalendarz.js";
import { liczbaZCyfr } from "./kwoty.js";
import { doJson } from "./json.js";
import { utworzZip } from "./zip.js";
import { crc32 } from "./crc32.js";
import { sprawdzBezpiecznik } from "./bezpiecznik.js";
import { przygotujKomentarz } from "./komentarz.js";

// Wersja narzędzia w zgloszenie.json, w tekście wersji i w adresie wydania na GitHubie. Skrypt
// przyjmujący zgłoszenia odrzuca wersje starsze niż 0.2.0 (pierwsza z wysyłką przez stronę).
export const WERSJA = "0.3.11";
export const ADRES = "raporty@prosumentlab.pl";
// Najwięcej plików w jednym zgłoszeniu, w każdym trybie: miesięczny plik z portalu operatora daje
// rok dopiero w dwunastu plikach. Skrypt przyjmujący ma ten sam limit (pomiary_1.csv … pomiary_12.csv).
export const MAKS_PLIKOW = 12;
// Najwięcej bajtów, jakie ma plik pomiarów w zgłoszeniu (po przygotowaniu, w każdym trybie).
// Większy plik nie wchodzi do zgłoszenia: klient dostaje tekst plik_za_duzy.
export const LIMIT_PLIKU_POMIAROW = 4_194_304;
// Najwięcej bajtów, jakie ma plik JSON w zgłoszeniu (skrypt przyjmujący odrzuca większy).
export const LIMIT_PLIKU_JSON = 65_536;
// Tryb narzędzia i operator sieci, od którego pochodzi plik w tym trybie (eLicznik to portal
// Tauron Dystrybucja). Klient operatora nie wybiera.
const TRYB = "tauron";
const OPERATOR_TRYBU = { tauron: "tauron_dystrybucja" };

const utf8 = (tekst) => new TextEncoder().encode(tekst);

export const nazwaZip = (numer) => `prosumentlab_${numer}.zip`;

// Odnośnik do nowej wiadomości. Temat i treść są już złożone z tekstów (teksty.js); tu tylko
// kodowanie. Odnośnik nie dołącza pliku.
export function odnosnikMailto(temat, tresc) {
  return `mailto:${ADRES}?subject=${encodeURIComponent(temat)}&body=${encodeURIComponent(tresc)}`;
}

// Pliki w kolejności: zgloszenie.json, faktury.json (gdy są pola z faktury), instalacja.json
// (gdy są odpowiedzi), pomiary_1.csv, pomiary_2.csv, …, komentarz.txt (gdy klient napisał uwagi).
// Pomiar to gotowe bajty z sumą CRC ({ bajty, crc }), komentarz to bajty pliku komentarz.txt.
export function zawartoscZip({ zgloszenie, faktury, instalacja, pomiary, komentarz = null }) {
  const pliki = [{ nazwa: "zgloszenie.json", bajty: utf8(doJson(zgloszenie)) }];
  if (faktury) pliki.push({ nazwa: "faktury.json", bajty: utf8(doJson(faktury)) });
  if (instalacja) pliki.push({ nazwa: "instalacja.json", bajty: utf8(doJson(instalacja)) });
  pomiary.forEach((p, i) => {
    const nazwa = `pomiary_${i + 1}.csv`;
    pliki.push({ nazwa, bajty: p.bajty, crc: p.crc });
  });
  if (komentarz) pliki.push({ nazwa: "komentarz.txt", bajty: komentarz });
  return pliki;
}

const PLIKI_JSON = new Set(["zgloszenie.json", "faktury.json", "instalacja.json"]);

/**
 * Reguły bezpiecznika 1–5 na plikach JSON zawartości ZIP-a, przy każdym złożeniu: pola wpisane
 * ręcznie ani nazwy w opisie układu nie mogą wnieść numeru z pliku, słowa PPE, kodu GS1 ani
 * adresu e-mail. `usuniete`: numery usunięte z plików. Pliki inne niż JSON (pomiary, komentarz)
 * nie są tu sprawdzane.
 */
export function blokadaPlikowJson(zawartosc, usuniete) {
  const dekoder = new TextDecoder();
  return zawartosc
    .filter((p) => PLIKI_JSON.has(p.nazwa))
    .some((p) => sprawdzBezpiecznik(dekoder.decode(p.bajty).split("\n").map((tekst, i) => ({ tekst, linia: i + 1 })), usuniete, { regula6: false }));
}

/**
 * Uwagi z formularza i z porównania z zakresem: faktura poza zakresem plików (gdy `fakturaPozaZakresem`),
 * uwagi pól, brak pól obowiązkowych, system opustów i miesiące zmian instalacji spoza miesięcy plików
 * (`miesiacePlikow`: { od, do } albo null). Wspólne dla wszystkich trybów, w tej kolejności.
 */
export function uwagiFormularza(form, { miesiacePlikow = null, fakturaPozaZakresem = false } = {}) {
  const uwagi = [];
  const r = form.raport;
  if (fakturaPozaZakresem) uwagi.push({ kod: "FAKTURA_R_POZA_ZAKRESEM", gdzie: "raport" });
  for (const u of form.uwagi) uwagi.push({ ...u, gdzie: "raport" });
  if (form.brakujace.length > 0) uwagi.push({ kod: "FAKTURA_BRAK_OBOWIAZKOWYCH", gdzie: "raport", pola: [...form.brakujace] });
  if (r.system_rozliczenia === "opusty") uwagi.push({ kod: "FAKTURA_OPUSTY", gdzie: "raport" });
  // Bez żadnej istniejącej godziny (np. plik z samą godziną 03:00 z doby zmiany czasu na letni) nie
  // ma miesięcy plików, więc nie ma z czym porównać miesięcy instalacji.
  if (miesiacePlikow) {
    const od = numerMiesiaca(miesiacePlikow.od.rok, miesiacePlikow.od.miesiac);
    const doM = numerMiesiaca(miesiacePlikow.do.rok, miesiacePlikow.do.miesiac);
    (form.instalacja.zmiany ?? []).forEach((z, i) => {
      const [rok, miesiac] = z.miesiac.split("-").map(liczbaZCyfr);
      const m = numerMiesiaca(rok, miesiac);
      if (m < od || m > doM) uwagi.push({ kod: "INSTALACJA_MIESIAC_POZA_ZAKRESEM", gdzie: `instalacja.zmiany[${i}]` });
    });
  }
  return uwagi;
}

/**
 * Początek `zgloszenie.json` we wszystkich trybach: format, wersja formatu (zostaje 1, dochodzą
 * tylko klucze), wersja narzędzia, numer, dzień, zgoda na przypadek testowy i tryb.
 */
export function naglowekZgloszenia({ numer, utworzono, zgoda, tryb }) {
  return {
    format: "prosumentlab/zgloszenie",
    wersja_formatu: 1,
    narzedzie: WERSJA,
    numer,
    utworzono,
    zgoda_przypadek_testowy: zgoda,
    tryb,
  };
}

/**
 * `faktury.json` (wersja 2: raport może mieć klucz rodzaj_umowy, po rodzaj_ceny, tylko przy cenie
 * stałej) i `instalacja.json` (wersja 3: roczna produkcja z okresem i oferta na magazyn; wersja 2
 * dodała moc_przed_kwp we wpisie rozbudowy) z odczytanego formularza. Plik bez danych to null.
 */
export function plikiFormularza(form) {
  return {
    faktury: Object.keys(form.raport).length > 0 ? { format: "prosumentlab/faktury", wersja_formatu: 2, raport: form.raport } : null,
    instalacja: Object.keys(form.instalacja).length > 0 ? { format: "prosumentlab/instalacja", wersja_formatu: 3, ...form.instalacja } : null,
  };
}

const teSameNumery = (a, b) => a.length === b.length && a.every((w, i) => w === b[i]);

// Duplikat: ten sam wynik co plik wcześniej przyjęty i albo te same usunięte numery (płatnik,
// PPE), albo plik sam nie ma żadnych numerów. Plik z numerami jest duplikatem tylko pliku z tymi
// samymi numerami, więc plik o tych samych wartościach z innym PPE albo płatnikiem wchodzi do
// porównania punktów poboru i blokuje zapis (blad_rozne_ppe), zamiast zniknąć z listy. Kopia
// bez numerów pliku surowego nie wnosi danych ani nie może dać sprzeczności, więc dalej jest
// duplikatem.
function czytajPliki(bajtyPlikow, odczytane) {
  const wyniki = new Map(); // wynik -> lista usuniętych numerów każdego przyjętego pliku
  return bajtyPlikow.map((bajty, indeks) => {
    if (indeks >= MAKS_PLIKOW) return { indeks, stan: "odrzucony", kod: "blad_za_duzo_plikow" };
    // Wyjątek przy odczycie jednego pliku nie może zatrzymać pozostałych ani strony: taki plik
    // narzędzie traktuje jak plik, którego nie odczytało.
    let d;
    let w;
    // Raport już odczytany przez odczytajPlik (strona czyta pliki raz) nie jest czytany ponownie.
    const gotowy = odczytane?.[indeks];
    if (gotowy?.ok === true && gotowy.tryb === "tauron") {
      d = { ok: true, kodowanie: gotowy.kodowanie };
      w = gotowy.odczyt;
    } else {
      try {
        d = dekoduj(bajty);
        if (d.ok) w = czytajTauron(d.tekst);
      } catch {
        return { indeks, stan: "odrzucony", kod: "blad_nieznany" };
      }
    }
    if (!d.ok) return { indeks, stan: "odrzucony", kod: d.kod };
    if (!w.ok) {
      const wynik = { indeks, stan: w.blokada ? "blokada" : "odrzucony", kod: w.kod };
      if (w.wiersz !== undefined) wynik.wiersz = w.wiersz;
      return wynik;
    }
    const bajtyCsv = utf8(w.wynik);
    if (bajtyCsv.length > LIMIT_PLIKU_POMIAROW) return { indeks, stan: "odrzucony", kod: "plik_za_duzy" };
    // Duplikat jest poza ZIP-em i analizą zakresu.
    const wczesniejsze = wyniki.get(w.wynik) ?? [];
    if (wczesniejsze.some((numery) => w.usunieteWartosci.length === 0 || teSameNumery(numery, w.usunieteWartosci))) {
      return { indeks, stan: "odrzucony", kod: "blad_duplikat" };
    }
    wyniki.set(w.wynik, [...wczesniejsze, w.usunieteWartosci]);
    return {
      indeks,
      // Usunięte serie klient widzi jako uwagę przy pliku (tekst plik_serie_usuniete albo
      // plik_serie_usuniete_przed), więc plik z takimi seriami jest przyjęty „z uwagą”. W zgloszenie.json
      // ta uwaga ma kod SERIE_USUNIETE (dodaje go zlozZgloszenie), a lista nazw jest w opisie pliku
      // (usuniete_serie). Sam plik przed zbilansowaniem uwagi nie ma: klient dostaje informację, a stan
      // zostaje „przyjęty”.
      stan: w.uwagi.length > 0 || w.usunieteSerie.length > 0 ? "uwaga" : "przyjety",
      kodowanie: d.kodowanie,
      odczyt: w,
      csv: { bajty: bajtyCsv, crc: crc32(bajtyCsv) },
    };
  });
}

// Część zależna tylko od plików: odczyt, kolejność w ZIP-ie, zakres i blokady plików, a także
// treść CSV zakodowana raz w UTF-8 z sumą CRC. Strona liczy ją raz po zmianie listy plików,
// a przy zmianie pola formularza tylko składa zgłoszenie (zlozZgloszenie). Wynik nie przechowuje
// bajtów wejściowych i nie jest później zmieniany. `odczytane` (opcjonalnie): wyniki odczytajPlik
// (ogolny.js) dla tych samych plików; raporty z nich nie są wtedy czytane drugi raz.
export function przygotujPliki(bajtyPlikow, odczytane) {
  const pliki = czytajPliki(bajtyPlikow, odczytane);
  const blokady = pliki
    .filter((p) => p.stan === "blokada")
    .map((p) => (p.wiersz === undefined ? { kod: p.kod, plik: p.indeks } : { kod: p.kod, plik: p.indeks, wiersz: p.wiersz }));

  // Przyjęte pliki w kolejności pierwszej godziny; tak trafiają do ZIP-a jako pomiary_N.csv.
  const przyjete = pliki
    .filter((p) => p.odczyt)
    .sort((a, b) => a.odczyt.pierwszyPorzadek - b.odczyt.pierwszyPorzadek || a.indeks - b.indeks);
  przyjete.forEach((p, i) => {
    p.nazwa = `pomiary_${i + 1}.csv`;
  });

  const analiza = przyjete.length > 0 ? analizujZakres(przyjete.map((p) => p.odczyt), { zmianaGrupy: true }) : null;
  if (analiza) blokady.push(...analiza.blokady);
  return { pliki, przyjete, analiza, blokady };
}

/**
 * Całe zgłoszenie z bajtów plików (wiersz poleceń i testy).
 * @param {object} p
 * @param {Uint8Array[]} p.pliki bajty plików w kolejności wyboru
 * @param {object} p.formularz surowe wartości pól (formularz.js)
 * @param {string} p.numer numer zgłoszenia XXXX-XXXX
 * @param {string} p.utworzono dzień RRRR-MM-DD z zegara urządzenia, tylko informacja
 * @param {string} [p.komentarz] uwagi klienta (zlozZgloszenie)
 */
// Tu ZIP powstaje od razu, bo wiersz poleceń zapisuje go zawsze; `zip` to null, gdy zapis jest
// niemożliwy. Zwraca obietnicę (kompresja jest asynchroniczna).
export async function przygotujZgloszenie({ pliki, formularz, numer, utworzono, komentarz }) {
  const wynik = zlozZgloszenie({ przygotowane: przygotujPliki(pliki), formularz, numer, utworzono, komentarz });
  return { ...wynik, zip: wynik.moznaZapisac ? await utworzZipZgloszenia(wynik) : null };
}

// Archiwum ZIP ze złożonego zgłoszenia (obietnica). Odmawia (odrzucona obietnica), gdy zapis jest
// niemożliwy: blokada, brak plików albo błąd pola.
export async function utworzZipZgloszenia(wynik) {
  if (!wynik.moznaZapisac) throw new Error(`zapis niemożliwy: ${wynik.powod}`);
  return utworzZip(wynik.zawartosc);
}

/**
 * Pola, których wartość wywołuje bezpiecznik plików JSON (reguły 1–5, bez reguły 6). Wartość jest
 * sprawdzana tak, jak stoi w linii pliku JSON: w cudzysłowie, po kodowaniu JSON. Poza tym linia
 * ma tylko wcięcie, klucz z dwukropkiem i spacją oraz przecinek na końcu, a te nie zmieniają
 * wyniku żadnej z reguł. Każde pole raz, w kolejności listy.
 * @param {{ pole: string, wartosc: string }[]} wpisane wartości z pól wpisanych ręcznie
 * @param {string[]} usuniete numery usunięte z plików (płatnik, PPE)
 * @returns {string[]}
 */
export function polaBezpiecznika(wpisane, usuniete) {
  const pola = wpisane
    .filter(({ wartosc }) => sprawdzBezpiecznik([{ tekst: JSON.stringify(wartosc), linia: 1 }], usuniete, { regula6: false }))
    .map(({ pole }) => pole);
  return [...new Set(pola)];
}

// Zgłoszenie z przygotowanych plików (przygotujPliki) i formularza.
// `komentarz`: uwagi klienta (tekst, bez normalizacji); powstaje z nich plik komentarz.txt, ostatni
// w ZIP-ie. Komentarz za długi to błąd pola `komentarz` (blokuje zapis), pusty po normalizacji
// nie ma pliku. Reszta ZIP-a jest taka sama z komentarzem i bez niego.
export function zlozZgloszenie({ przygotowane, formularz, numer, utworzono, komentarz }) {
  const { pliki, przyjete, analiza } = przygotowane;
  const blokady = [...przygotowane.blokady];

  const form = czytajFormularz(formularz, { operator: OPERATOR_TRYBU[TRYB], dzisiaj: utworzono });
  const kom = przygotujKomentarz(komentarz);
  if (kom.blad) form.bledy.push({ pole: "komentarz", kod: kom.blad });
  // Grupa taryfowa z formularza niezgodna ze strefami w pliku (etykiety ostatniego miesiąca ciągu): błąd pola
  // taryfa, więc zapis i wysyłka są wstrzymane. Bez pełnego miesiąca nie ma czego porównać. Tę samą kontrolę ma tryb ogólny
  // dla pliku z przycisku „Pobierz dane” w eLiczniku (zgloszenie-ogolny.js).
  if (taryfaNiezgodnaZEtykietami(form.raport.taryfa, analiza?.etykietyCiagu)) form.bledy.push({ pole: "taryfa", kod: "faktura_taryfa_niezgodna" });

  // Uwagi w kolejności: pliki, zakres, faktura, instalacja. Pola poza `kod` i `gdzie` służą
  // tylko do komunikatów na stronie i nie trafiają do zgloszenie.json.
  const uwagi = [];
  przyjete.forEach((p, i) => {
    for (const u of p.odczyt.uwagi) uwagi.push({ ...u, gdzie: `pliki[${i}]` });
    // Uwaga o usuniętych seriach tego pliku stoi po jego uwagach z odczytu; lista nazw jest w opisie pliku.
    if (p.odczyt.usunieteSerie.length > 0) uwagi.push({ kod: "SERIE_USUNIETE", gdzie: `pliki[${i}]` });
  });
  if (analiza) for (const u of analiza.uwagi) uwagi.push({ ...u, gdzie: "zakres" });
  const r = form.raport;
  const fakturaPozaZakresem = Boolean(analiza && r.okres_od && r.okres_do && !okresWPelnychDobach(analiza, dobaZTekstu(r.okres_od), dobaZTekstu(r.okres_do)));
  uwagi.push(...uwagiFormularza(form, { miesiacePlikow: analiza?.miesiacePlikow ?? null, fakturaPozaZakresem }));

  // Po zmianie grupy zakres zgłoszenia zależy od odpowiedzi klienta (zmiana-grupy.js).
  const zmianaGrupy = stanZmianyGrupy(analiza, form.raport);
  const zgloszenie = {
    ...naglowekZgloszenia({ numer, utworzono, zgoda: form.zgoda, tryb: TRYB }),
    ppe_porownane: analiza ? analiza.ppePorownane : false,
    pliki: przyjete.map((p) => {
      const o = p.odczyt;
      const opis = {
        nazwa: p.nazwa,
        wariant_wejscia: o.wariant,
        kodowanie_wejscia: p.kodowanie,
        wiersze_danych: o.wierszeDanych,
        pierwszy_znacznik: o.pierwszyZnacznik,
        ostatni_znacznik: o.ostatniZnacznik,
      };
      if (o.usunieteKolumny.length > 0) opis.usuniete_kolumny = [...o.usunieteKolumny];
      // Nazwy serii, które narzędzie usunęło z pliku (lista zamknięta, cztery nazwy spoza serii „netto”;
      // z pliku przed zbilansowaniem tylko dwie bierne); klucza nie ma, gdy nic nie usunięto.
      if (o.usunieteSerie.length > 0) opis.usuniete_serie = [...o.usunieteSerie];
      return opis;
    }),
    zakres: analiza ? zmianaGrupy?.zakres ?? analiza.zakres : { pelne_miesiace: 0, ciag_miesiace: 0, klasyfikacja: "za_krotki" },
  };
  if (uwagi.length > 0) zgloszenie.uwagi = uwagi.map(({ kod, gdzie }) => ({ kod, gdzie }));

  const { faktury, instalacja } = plikiFormularza(form);
  const zawartosc = zawartoscZip({ zgloszenie, faktury, instalacja, pomiary: przyjete.map((p) => p.csv), komentarz: kom.bajty });

  // Bezpiecznik plików JSON przy każdym złożeniu (blokadaPlikowJson).
  const usuniete = przyjete.flatMap((p) => p.odczyt.usunieteWartosci);
  const wJson = blokadaPlikowJson(zawartosc, usuniete);
  if (wJson) blokady.push({ kod: "blad_bezpiecznik_formularz" });

  let powod = null;
  if (blokady.length > 0) powod = "blokada";
  else if (przyjete.length === 0) powod = "brak_plikow";
  else if (form.bledy.length > 0) powod = "bledy_pol";

  return {
    pliki: pliki.map(({ odczyt, csv, ...p }) => ({
      ...p,
      ...(odczyt && {
        wariant: odczyt.wariant,
        wierszeDanych: odczyt.wierszeDanych,
        pierwszyZnacznik: odczyt.pierwszyZnacznik,
        ostatniZnacznik: odczyt.ostatniZnacznik,
        usunieteKolumny: odczyt.usunieteKolumny,
        usunieteSerie: odczyt.usunieteSerie,
        przedBilansem: odczyt.przedBilansem,
        pierwszeWiersze: odczyt.wynik.split("\n").slice(1, 6),
        uwagi: odczyt.uwagi,
      }),
    })),
    blokady,
    // Pola wpisane ręcznie, które wywołały blokadę bezpiecznika plików JSON (strona zatrzymuje
    // „Dalej” w kroku z takim polem). Pusta lista, gdy tej blokady nie ma.
    polaBezpiecznika: wJson ? polaBezpiecznika(form.wpisane, usuniete) : [],
    bledyPol: form.bledy,
    // Ostrzeżenia przy polach kroku 4 (cena z oferty): tylko na ekranie, bez wpisu do plików zgłoszenia.
    ostrzezeniaPol: form.ostrzezenia,
    brakujace: form.brakujace,
    uwagi,
    zakres: zgloszenie.zakres,
    zmianaGrupy,
    miesiace: analiza ? analiza.miesiace : [],
    zgoda: form.zgoda,
    // Kilka plików, a punktów poboru nie da się porównać (plik bez numerów): tylko informacja na
    // stronie, bez zmiany formatu JSON.
    uwagaBezNumerow: przyjete.length > 1 && !zgloszenie.ppe_porownane,
    zawartosc,
    moznaZapisac: powod === null,
    powod,
    nazwaZip: nazwaZip(numer),
  };
}
