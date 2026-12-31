// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Obsługa strony narzędzia. Cała logika danych jest w app/lib/ (bez DOM); tu tylko:
// odczyt plików wybranych przez klienta (raport z eLicznika, plik innego operatora, arkusz), lista
// kolumn i decyzje klienta w trybie ogólnym, zebranie pól formularza, kreator z sześcioma krokami,
// ekran wiadomości bez pliku, pokazanie wyniku, zapis ZIP-a na urządzeniu i wysyłka. Teksty pochodzą
// wyłącznie z teksty.js i trafiają na stronę jako tekst (textContent), nigdy jako HTML; tekst
// z pliku klienta (nazwa kolumny, nazwa arkusza, wartości) też. Strona wysyła tylko zgłoszenie albo
// wiadomość: jedno żądanie pod /zgloszenie/ po wybraniu „Wyślij zgłoszenie” albo „Wyślij wiadomość”
// (to samo wywołanie w funkcji wyslij). Niczego nie zapisuje w przeglądarce: po zamknięciu karty
// dane znikają.

import { TEKSTY } from "./teksty.js";
import { tekst, wypelnij, znacznikPolski, dataPolska, miesiacZRokiem, kwhDoWyswietlenia, rozmiarDoWyswietlenia } from "./lib/odmiana.js";
import { utworzZipZgloszenia, odnosnikMailto, nazwaZip, WERSJA, ADRES, MAKS_PLIKOW } from "./lib/zgloszenie.js";
import { bezPelnegoMiesiaca, jedenKierunekEnergii, podpowiedzOkresuZestawu, wstawkiZakresu, zestawNieznanegoUkladu, zlozZestawPlikow } from "./lib/ogolny-zestaw.js";
import { zlozZgloszenieDoWyslania, zlozZgloszenieKomentarz } from "./lib/zgloszenie-ogolny.js";
import { odczytajPlik, widok, podglad, zmienKolumny, zmienRole, zmienJednostke, KLUCZE_POSTACI, KLUCZE_UKLADOW, OPERATORZY, ROLE, JEDNOSTKI } from "./lib/ogolny.js";
import { wierszeKolumn, przytnij } from "./lib/ogolny-lista.js";
import { odciskPliku, MAKS_ODCISK } from "./lib/odcisk.js";
import { przygotujKomentarz } from "./lib/komentarz.js";
import { doJson } from "./lib/json.js";
import { losowyNumer } from "./lib/numer.js";
import { LIMIT_BAJTOW } from "./lib/dekodowanie.js";
import { liczbaZCyfr, czytajCene, zeroPrzedPrzecinkiem } from "./lib/kwoty.js";
import { ROK_MIN, dwie } from "./lib/kalendarz.js";
import { brakiKroku, kluczBrzmienia, okresMiesiaca, okresyProdukcji, rysunekFakturyWidoczny, sprzedawcaZListy, brakiDoKomunikatu, kluczBrakow, STREFY_KOLEJNOSC, uwagaOkresuFaktury } from "./lib/formularz.js";
import { grupyOperatora, kluczNazwStref, kluczWskazowkiStref, polaCen } from "./lib/taryfy.js";
import { nowyStanCeny, przejscie, zapiszPola, narysujPole } from "./lib/stan-ceny.js";
import { KROKI, nastepnyKrok, poprzedniKrok } from "./lib/kroki.js";
import { podsumowanie, kluczWstepu } from "./lib/podsumowanie.js";
import { miesiaceFaktury } from "./lib/zakres.js";
import { kluczPomocyMiesiecy, zapowiedzKroku1 } from "./lib/zmiana-grupy.js";
import { sprawdzAdres, wysylkaDostepna, zipZaDuzy, wynikWysylki, wynikWysylkiKomentarza, sekundyCzekania, CZAS_WYSYLKI_MS } from "./lib/wysylka.js";

const t = (klucz, wstawki) => tekst(TEKSTY, klucz, wstawki);
// Bez drugiego argumentu szukają w całym dokumencie. Obiekt dokumentu nie trafia do parametru,
// bo test statyczny zakazuje go pod inną nazwą.
const $ = (wybor, w) => (w === undefined ? document.querySelector(wybor) : w.querySelector(wybor));
const $$ = (wybor, w) => [...(w === undefined ? document.querySelectorAll(wybor) : w.querySelectorAll(wybor))];

function el(nazwa, atrybuty = {}, ...dzieci) {
  const e = document.createElement(nazwa);
  for (const [k, v] of Object.entries(atrybuty)) {
    if (k === "klasa") e.className = v;
    else if (k === "tekst") e.textContent = v;
    else if (v === true) e.setAttribute(k, "");
    else if (v !== false && v !== undefined && v !== null) e.setAttribute(k, v);
  }
  e.append(...dzieci.filter((d) => d !== null && d !== undefined));
  return e;
}

const pokaz = (e, widoczny) => {
  e.hidden = !widoczny;
};

// --- Stan ------------------------------------------------------------------------------------

const NUMER = losowyNumer();
const ADRES_REPOZYTORIUM = `https://github.com/twiktorowicz/prosumentlab-przygotowanie-pliku/releases/tag/v${WERSJA}`;
// Pozycje listy plików w kolejności dodania: { id, nazwa, plik (File), bajty, stan, odczyt }. Stan:
// "czeka" (jeszcze nie czytany), "wczytany", "za_duzy", "blad_odczytu". Czytane są tylko pozycje
// z pierwszych MAKS_PLIKOW; dalsze nie trafiają do pamięci. Bajty wczytanych plików zostają w pamięci
// (do MAKS_PLIKOW plików po najwyżej 10 MB), bo tryb Taurona składa z nich zgłoszenie, a usunięcie
// pozycji z listy może wprowadzić do pierwszych MAKS_PLIKOW plik czekający. `odczyt` to wynik
// odczytajPlik: dla pliku w trybie ogólnym razem z decyzjami klienta (kolumny, role, jednostka),
// które zmieniają tylko stan pliku i nie wymagają ponownego czytania. Ostatnie próby dodania pliku
// (`probowane`) trzymają tylko obiekty File, a opis układu do wiadomości czyta je po jednym.
const pliki = [];
let numerPliku = 0;
let czytanie = false; // trwa odczyt plików: dodawanie i usuwanie są nieaktywne
// Zestaw plików (tryb, układ, zakres, blokady): liczony przy zmianie listy plików, decyzji klienta
// w pliku, operatora i nigdy przy zmianie pola formularza. W trybie Taurona niesie też wynik
// odczytu raportów (zestaw.tauron), którego zmiana pola nie liczy od nowa.
let zestaw = null;
let operatorKlienta = ""; // operator wybrany przez klienta dla pliku o nieznanym układzie
const rozwiniete = new Map(); // id pliku -> zbiór pierwszych kolumn grup rozwiniętych przez klienta
// Ostatnie próby dodania pliku w tej sesji (File, bez treści w pamięci): z nich powstaje opis układu
// do wiadomości bez pliku. Pliki, które klient usunął z listy, też się liczą.
const probowane = [];
let wynik = null;
let odlozone = null;
let czekaPrzeliczenie = false; // zmiana pola czeka na odłożone przeliczenie

// Kreator: sześć kroków na jednej stronie, widoczny jeden (liczba kroków i kolejność w lib/kroki.js).
// Stan tylko w pamięci; przycisk „wstecz” przeglądarki nie zmienia kroku (bez historii przeglądarki).
let aktualnyKrok = 1;
// Ekran: "kreator" (sześć kroków) albo "wiadomosc" (wiadomość bez pliku, jeden ekran). Oba mają to
// samo wysyłanie (funkcja wyslij) i ten sam sposób przygotowania ZIP-a.
let ekran = "kreator";
// Widok kroku 6: "wysylka" (adres i przycisk wysyłki), "zapasowa" (zapis pliku i wiadomość),
// "wyslane" (ekran po wysłaniu).
let widok6 = "wysylka";
// Wysyłka przez stronę działa pod https: i na serwerze próbnym (http: na 127.0.0.1 albo localhost).
const WYSYLKA_DOSTEPNA = wysylkaDostepna(location.protocol, location.hostname);

// ZIP przygotowany po wejściu na krok 5: { wynik, bajty } dla zgłoszenia `wynik`. Każda zmiana
// danych go unieważnia; zapis, odnośnik do wiadomości i wysyłka używają tego samego ZIP-a, więc
// kliknięcie nie czeka na kompresję.
let zip = null;
let budowanyDla = null; // zgłoszenie, dla którego trwa kompresja
// Zgłoszenie, dla którego budowa ZIP-a się nie udała (żadną metodą): krok 6 pokazuje zip_blad,
// a kolejne wejście na krok 5 albo 6 ponawia próbę.
let bladZipu = null;
// Zgłoszenie z tym ZIP-em zostało zapisane albo wysłane: bez pytania przed opuszczeniem strony.
let oddane = false;
let wysylkaTrwa = false;
let bladWysylki = null; // klucz tekstu po nieudanej wysyłce
let wyslanyAdres = "";
let wyslanePotwierdzenie = true;
// Wiadomość bez pliku ma własny numer, nowy przy każdej próbie wysłania (skrypt rozpakowujący nie
// rozpakuje dwóch zgłoszeń pod tym samym numerem). Numer zgłoszenia z plikami się nie zmienia.
let numerWiadomosci = losowyNumer();
const numerZgloszenia = () => (ekran === "wiadomosc" ? numerWiadomosci : NUMER);
// Opis układu prób dodania pliku: { sygnatura, wpisy } liczony przy wejściu na ekran wiadomości.
let opisPlikow = null;
let pustaWiadomosc = false; // klient próbował wysłać pustą wiadomość: pokazujemy komentarz_tylko_pusty
let kluczWyslanejWiadomosci = "wyslane_komentarz";
let bezPotwierdzenia = null; // tekst po odpowiedzi 200 bez potwierdzenia na ekranie wiadomości
// Zapisy w tej wizycie: bajty ostatniego ZIP-a i to, czy kiedykolwiek zapisano ZIP o innej treści.
// Gdy treści były różne, każdy kolejny zapis różni się od co najmniej jednego wcześniejszego.
let poprzedniZapis = null;
let zapisanoRozne = false;

function dzisiaj() {
  const d = new Date();
  return `${d.getFullYear()}-${dwie(d.getMonth() + 1)}-${dwie(d.getDate())}`;
}

// --- Teksty stałe ----------------------------------------------------------------------------

// Tekst z odnośnikiem na końcu, „… Więcej: nazwa dokumentu.”: części przed i po „Więcej: ”, z kropką osobno,
// bo nie należy do odnośnika. Wszystkie słowa pochodzą z tekstu; „Więcej: ” służy tylko jako znacznik podziału.
function podzialNaWiecej(tekst) {
  const podzial = tekst.indexOf("Więcej: ");
  const reszta = tekst.slice(podzial);
  const poDwukropku = reszta.indexOf(" ") + 1;
  return { przed: tekst.slice(0, podzial), etykieta: reszta.slice(0, poDwukropku), fraza: reszta.slice(poDwukropku).replace(/\.$/, ""), kropka: reszta.endsWith(".") ? "." : "" };
}

function wstawTeksty() {
  for (const e of $$("[data-tekst]")) {
    const wartosc = TEKSTY[e.dataset.tekst];
    if (Array.isArray(wartosc)) e.replaceChildren(...wartosc.map((w) => el("li", { tekst: w })));
    else e.textContent = wartosc;
  }
  // Rysunek faktury stoi w krokach 2 i 3 (dwa bloki), więc opis dostaje każdy przez klasę.
  for (const r of $$(".rysunek-strony")) r.setAttribute("aria-label", t("faktura_rysunek_opis"));

  // Zgoda: odnośnik do informacji o przetwarzaniu danych stoi poza etykietą pola, żeby
  // dotknięcie go nie zaznaczało zgody. Nowa karta: strona trzyma dane tylko w pamięci, więc przejście
  // w tej samej karcie skasowałoby wybrane pliki i formularz.
  const zgoda = podzialNaWiecej(t("zgoda"));
  $("#zgoda-etykieta").textContent = zgoda.przed.trimEnd();
  $("#zgoda-wiecej").replaceChildren(
    zgoda.etykieta,
    el("a", { href: "/prywatnosc/#punkt-3", target: "_blank", rel: "noopener noreferrer", tekst: zgoda.fraza }),
    zgoda.kropka,
  );

  // Informacja o narzędziu programistycznym AI, w kroku 6 i na drodze zapasowej: odnośnik zbudowany tak samo,
  // w tym samym zdaniu.
  for (const [id, klucz] of [["#wysylka-ai", "wysylka_ai"], ["#wysylka-ai-zapasowa", "wysylka_ai_zapasowa"]]) {
    const ai = podzialNaWiecej(t(klucz));
    $(id).replaceChildren(
      ai.przed,
      ai.etykieta,
      el("a", { href: "/prywatnosc/#punkt-2", target: "_blank", rel: "noopener noreferrer", tekst: ai.fraza }),
      ai.kropka,
    );
  }

  $("#numer").replaceChildren(...zdanieZNumerem());
  $("#wysylka-co").replaceChildren(...zdanieZNumerem("wysylka_co"));
  $("#w-wyslane-numer").textContent = numerWiadomosci;
  $("#mailto-bez-zalacznika").textContent = t("mailto_bez_zalacznika", { plik: nazwaZip(NUMER) });
  $("#wyslane-numer").textContent = NUMER;

  // Ekran po wysłaniu: słowa z wyslane_brak_odnosnik w tekście wyslane_brak to przycisk, który
  // wraca do kroku 6 z wpisanym adresem. Bez tej frazy w tekście zostaje sam tekst.
  const brak = t("wyslane_brak");
  const popraw = t("wyslane_brak_odnosnik");
  const miejscePoprawy = brak.indexOf(popraw);
  if (miejscePoprawy < 0) {
    $("#wyslane-brak").textContent = brak;
  } else {
    const przycisk = el("button", { type: "button", klasa: "przycisk-tekstowy w-tekscie", id: "wyslane-popraw", tekst: popraw });
    przycisk.addEventListener("click", wrocDoWysylki);
    $("#wyslane-brak").replaceChildren(brak.slice(0, miejscePoprawy), przycisk, brak.slice(miejscePoprawy + popraw.length));
  }

  // Instrukcja pobrania pliku: odnośnik na słowach z tekstu, w nowej karcie (jak przy zgodzie), do
  // strony wspólnej z wyborem operatora. Fraza służy tylko do znalezienia miejsca podziału; bez niej
  // zostaje sam tekst.
  const instrukcja = t("plik_instrukcja");
  const fraza = "jak go pobrać od swojego operatora";
  const miejsce = instrukcja.indexOf(fraza);
  $("#plik-instrukcja").replaceChildren(...(miejsce < 0 ? [instrukcja] : [
    instrukcja.slice(0, miejsce),
    el("a", { href: "/jak-pobrac-dane-z-licznika/", target: "_blank", rel: "noopener noreferrer", tekst: fraza }),
    instrukcja.slice(miejsce + fraza.length),
  ]));

  // Odnośnik do repozytorium na słowie z tekstu wersji („GitHubie”).
  const wersja = t("wersja", { wersja: WERSJA });
  const slowo = /GitHub\p{L}*/u.exec(wersja);
  if (slowo) {
    $("#wersja").replaceChildren(
      wersja.slice(0, slowo.index),
      el("a", { href: ADRES_REPOZYTORIUM, target: "_blank", rel: "noopener noreferrer", tekst: slowo[0] }),
      wersja.slice(slowo.index + slowo[0].length),
    );
  } else {
    $("#wersja").textContent = wersja;
  }
}

// Zdanie z numerem zgłoszenia; czcionką o stałej szerokości jest tylko sam numer.
function zdanieZNumerem(klucz = "numer") {
  const [przed, po] = TEKSTY[klucz].split("{numer}");
  return [przed, el("span", { klasa: "numer-zgloszenia", tekst: NUMER }), po];
}

// --- Pola formularza -------------------------------------------------------------------------

// Każde pole do zaznaczenia, data i lista wyboru (tu, w pozostałych funkcjach i w index.html) ma autocomplete="off":
// inaczej przeglądarka po „wstecz” przywraca je z poprzedniej wizyty już po starcie strony, a stan formularza o tym
// nie wie. Zgodę klient zaznacza przy każdym zgłoszeniu. Wyjątek: pola adresu e-mail mają autocomplete="email".
function zbudujOpcje() {
  for (const pole of $$("[data-opcje]")) {
    const nazwa = pole.dataset.pole;
    const opcje = TEKSTY[pole.dataset.opcje];
    $(".opcje", pole).replaceChildren(
      ...Object.entries(opcje).map(([wartosc, etykieta]) =>
        el("label", { klasa: "opcja" }, el("input", { type: "radio", name: nazwa, value: wartosc, autocomplete: "off" }), el("span", { tekst: etykieta })),
      ),
    );
  }
}

function wybrane(nazwa) {
  return $(`input[name="${nazwa}"]:checked`)?.value ?? "";
}

function wartoscPola(nazwa) {
  return $(`#p-${nazwa}`)?.value ?? "";
}

// Miesiąc i rok z dwóch list (pole <input type="month"> nie działa we wszystkich
// przeglądarkach). Wartość RRRR-MM powstaje tylko, gdy wybrane są obie części. Lata od bieżącego
// wstecz do `rokOd`; obie listy puste na starcie.
function listyMiesiacaIRoku(nazwa, rokOd = ROK_MIN) {
  const miesiac = el("select", { "aria-label": t("instalacja_miesiac"), "data-czesc": "miesiac", autocomplete: "off" }, el("option", { value: "", tekst: t("instalacja_miesiac") }),
    ...TEKSTY.miesiace_mianownik.map((m, i) => el("option", { value: dwie(i + 1), tekst: m })));
  const rok = el("select", { "aria-label": t("instalacja_rok"), "data-czesc": "rok", autocomplete: "off" }, ...pozycjeLat(rokOd));
  return el("div", { klasa: "miesiac-rok", "data-miesiac": nazwa, "data-rok-od": String(rokOd) }, miesiac, rok);
}

// Pozycje listy lat: pusta, potem lata od bieżącego (z dzisiejszej daty) wstecz do `rokOd`.
function pozycjeLat(rokOd) {
  const rokBiezacy = liczbaZCyfr(dzisiaj().slice(0, 4));
  const lata = [];
  for (let r = rokBiezacy; r >= rokOd; r--) lata.push(el("option", { value: String(r), tekst: String(r) }));
  return [el("option", { value: "", tekst: t("instalacja_rok") }), ...lata];
}

// Lata w listach miesiąca i roku liczone od dzisiejszej daty przy wejściu do kroków, w których te listy
// stoją (faktura w kroku 2, magazyn i zmiany w kroku 4), tak jak lista okresów produkcji: strona może
// być otwarta przez przełom roku. Wybrany rok zostaje (lata tylko przybywają).
function odswiezLata() {
  for (const kontener of $$(".miesiac-rok")) {
    const rok = $('[data-czesc="rok"]', kontener);
    const wybrany = rok.value;
    rok.replaceChildren(...pozycjeLat(liczbaZCyfr(kontener.dataset.rokOd)));
    rok.value = wybrany;
  }
}

// Miesiąc faktury: lata od początku net-billingu.
const ROK_FAKTURY_OD = 2022;

// Wartość RRRR-MM z dwóch list. Przy `niepelny` wybór tylko jednej części daje „RRRR-” albo
// „-MM”, co moduł formularza zgłasza jako instalacja_miesiac_niepelny (pole magazynu).
// Przy zmianach niepełny wybór to brak miesiąca (instalacja_miesiac_brak).
function wartoscMiesiaca(kontener, { niepelny = false } = {}) {
  const m = $('[data-czesc="miesiac"]', kontener).value;
  const r = $('[data-czesc="rok"]', kontener).value;
  if (m && r) return `${r}-${m}`;
  if (niepelny && (m || r)) return `${r}-${m}`;
  return "";
}

// Miesiąc faktury: gdy wczytane pliki mają pełne miesiące, jedna lista z pustą pozycją (bez
// wyboru z góry), tymi miesiącami od najnowszego i pozycją „inny miesiąc”. Ta pozycja pokazuje pod
// listą dwie listy (miesiąc i rok) i wtedy wartość pochodzi z nich. Bez pełnego miesiąca w plikach
// listy nie ma, a wartość dają same dwie listy.
const INNY_MIESIAC = "inny";
let miesiaceZPliku = []; // pozycje listy z pliku ({ rok, miesiac, wartosc }), bez pustej i „inny”
const wybranoInny = () => $("#p-okres-lista").value === INNY_MIESIAC;

// „październik 2025”: miesiąc słownie i rok, jak w tabeli miesięcy podglądu.
function miesiacSlownie(rok, miesiac) {
  return `${TEKSTY.miesiace_mianownik[miesiac - 1]} ${rok}`;
}

// Wartość RRRR-MM miesiąca faktury z listy z pliku albo, przy „inny miesiąc” i bez listy, z dwóch
// list (z `niepelny` jak w wartoscMiesiaca).
function wartoscMiesiacaFaktury({ niepelny = false } = {}) {
  if (miesiaceZPliku.length > 0 && !wybranoInny()) return $("#p-okres-lista").value;
  return wartoscMiesiaca($('[data-miesiac="okres_miesiac"]'), { niepelny });
}

// Miesiąc i rok z wartości RRRR-MM w dwóch listach; pusta wartość czyści obie.
function ustawDwieListy(kontener, wartosc) {
  const [r, m] = wartosc ? wartosc.split("-") : ["", ""];
  $('[data-czesc="miesiac"]', kontener).value = m;
  $('[data-czesc="rok"]', kontener).value = r;
}

// Lista miesięcy z pliku po każdej zmianie listy plików. Lata jak w dwóch listach, więc każdy
// miesiąc z listy da się w nich ustawić. Wybór zostaje:
// - miesiąc z listy, który jest na nowej liście, zostaje wybrany;
// - miesiąc z listy, którego na nowej liście nie ma (albo listy już nie ma), przechodzi do dwóch
//   list z tą samą wartością, a na liście (jeśli jest) wybrana jest pozycja „inny miesiąc”;
// - „inny miesiąc” zostaje, także gdy jego miesiąc jest teraz na liście (bez przenoszenia po cichu);
// - lista pojawia się po wyborze w dwóch listach (także niepełnym): wybór zostaje jako „inny miesiąc”;
// - lista znika przy pustej pozycji: dwie listy też są puste, bo schowane w nich wartości nie
//   obowiązywały, a klient nie wybrał miesiąca.
function zbudujListeMiesiecy() {
  const lista = $("#p-okres-lista");
  const polaMiesiaca = $('[data-miesiac="okres_miesiac"]');
  const byla = miesiaceZPliku.length > 0;
  const poprzedni = byla ? lista.value : "";
  const zListy = poprzedni !== INNY_MIESIAC ? poprzedni : "";
  const rokBiezacy = liczbaZCyfr(dzisiaj().slice(0, 4));
  miesiaceZPliku = miesiaceFaktury(analizaZestawu(), { odRoku: ROK_FAKTURY_OD, doRoku: rokBiezacy });
  const jest = miesiaceZPliku.length > 0;
  const naLiscie = miesiaceZPliku.some((m) => m.wartosc === zListy);
  if (zListy && !naLiscie) ustawDwieListy(polaMiesiaca, zListy);
  if (byla && !jest && poprzedni === "") ustawDwieListy(polaMiesiaca, "");
  lista.replaceChildren(
    el("option", { value: "", tekst: t("faktura_miesiac_wybierz") }),
    ...miesiaceZPliku.map((m) => el("option", { value: m.wartosc, tekst: miesiacSlownie(m.rok, m.miesiac) })),
    el("option", { value: INNY_MIESIAC, tekst: t("faktura_miesiac_inny") }),
  );
  if (!jest) lista.value = "";
  else if (!byla) lista.value = wartoscMiesiaca(polaMiesiaca, { niepelny: true }) ? INNY_MIESIAC : "";
  else if (naLiscie) lista.value = zListy;
  else lista.value = poprzedni === "" ? "" : INNY_MIESIAC;
}

let strefInnej = 1;
const stanCeny = nowyStanCeny();
// Liczba pól stref zbudowanych ostatnio: gdy zmiana operatora odbierze grupie taryfowej miejsce na liście,
// pola z wpisanymi cenami zostają (z numerami zamiast nazw) do ponownego przypisania grupy.
let ostatnioStref = 0;

// Operator, według którego rysowana jest lista grup i nazwy stref w kroku 3: ostatni operator zestawu plików
// (w trybie Taurona zawsze Tauron Dystrybucja). Zestaw bez operatora (usunięty ostatni plik, błąd składania
// zestawu, operator jeszcze niewybrany) niczego nie zmienia: lista i wybór klienta zostają. Na starcie
// obowiązuje lista Taurona, jak w poprzedniej wersji.
let operatorFormularza = "tauron_dystrybucja";

// Nazwy stref według operatora i grupy (lib/taryfy.js). Pola ponad nazwy grupy (ceny po zmianie grupy na taką,
// która ma mniej stref), grupa „inna” i grupa bez przypisania mają numery; `ile` to liczba pól.
function nazwyStref(taryfa, ile = strefInnej) {
  const klucz = kluczNazwStref(operatorFormularza, taryfa);
  const nazwy = klucz ? TEKSTY[klucz] : [];
  return Array.from({ length: Math.max(ile, nazwy.length) }, (_, i) => nazwy[i] ?? t("strefa_inna", { n: i + 1 }));
}

function zapamietajCeny() {
  zapiszPola(stanCeny, { jedna: $("#p-cena")?.value ?? null, strefy: $$("[data-strefa]").map((p) => p.value) });
}

// Zaznacza w grupie opcji podaną wartość; "" odznacza całą grupę.
function zaznacz(nazwa, wartosc) {
  for (const p of $$(`input[name="${nazwa}"]`)) p.checked = p.value === wartosc;
}

// Zmiana sprzedawcy albo rodzaju ceny: rodzaj ceny i rodzaj umowy według pamięci (lib/stan-ceny.js).
function zmienStanCeny() {
  const nowe = przejscie(stanCeny, { sprzedawca: wybrane("sprzedawca"), rodzajCeny: wybrane("rodzaj_ceny"), rodzajUmowy: wybrane("rodzaj_umowy") });
  zaznacz("rodzaj_ceny", nowe.rodzajCeny);
  zaznacz("rodzaj_umowy", nowe.rodzajUmowy);
}

// Lista grup taryfowych zależy od operatora (lib/taryfy.js). Zaznaczona grupa, której nowy operator nie ma
// na liście, wraca do pustego wyboru; wpisane ceny zostają w polach (zbudujPolaCen), nic nie ginie bez
// wiedzy klienta. Lista jest rysowana od nowa tylko przy zmianie zestawu grup.
let grupyNaLiscie = "";
function zbudujGrupyTaryfowe() {
  if (zestaw?.operator) operatorFormularza = zestaw.operator;
  const grupy = grupyOperatora(operatorFormularza);
  if (grupy.join() !== grupyNaLiscie) {
    grupyNaLiscie = grupy.join();
    const zaznaczona = wybrane("taryfa");
    $(".opcje", $('[data-pole="taryfa"]')).replaceChildren(
      ...grupy.map((g) => el("label", { klasa: "opcja" }, el("input", { type: "radio", name: "taryfa", value: g, autocomplete: "off", checked: g === zaznaczona }), el("span", { tekst: TEKSTY.opcje_taryfa[g] }))),
    );
  }
  // Nazwy stref zależą też od operatora przy tej samej grupie.
  zbudujPolaCen();
}

// Układ pól ceny (lib/taryfy.js): jedno pole albo pola stref (przy cenie stałej i grupie z kilkoma strefami;
// jedną cenę dla wszystkich stref klient wpisuje w każde pole). Liczba pól stref uwzględnia ceny wpisane
// w polach, które nowa grupa już by schowała albo które zostały po zmianie operatora bez grupy.
function wyborStref() {
  const taryfa = wybrane("taryfa");
  const wpisanychDo = stanCeny.strefy.reduce((ostatnie, c, i) => (c.trim() !== "" ? i + 1 : ostatnie), 0);
  const uklad = polaCen({
    sprzedawca: wybrane("sprzedawca"), rodzajCeny: wybrane("rodzaj_ceny"), taryfa, wyborInnej: wybrane("cena_tryb"), wpisanychDo, ostatnioPokazane: ostatnioStref, strefInnej,
  });
  return { taryfa, ...uklad, strefy: uklad.liczba > 0 };
}

function zbudujPolaCen() {
  zapamietajCeny();
  const { taryfa, znane, wyborTrybu, osierocone, liczba, strefy } = wyborStref();
  pokaz($("#cena-tryb"), wyborTrybu);
  pokaz($("#cena-strefy-jedna"), znane);
  const kontener = $("#cena-pola");
  if (strefy) {
    const nazwy = nazwyStref(taryfa, liczba);
    ostatnioStref = nazwy.length;
    kontener.replaceChildren(...nazwy.map((nazwa, i) => {
      const id = `p-cena-${i}`;
      const pole = el("input", { type: "text", id, inputmode: "decimal", autocomplete: "off", "data-strefa": String(i) });
      pole.value = stanCeny.strefy[i] ?? "";
      return el("div", { klasa: "strefa" }, el("label", { for: id, tekst: nazwa }), pole);
    }));
  } else {
    // Cena dynamiczna może być ujemna, a klawiatura numeryczna telefonu z iOS przy inputmode „decimal” nie ma minusa:
    // przy tej cenie pole dostaje klawiaturę tekstową. Pole jest rysowane od nowa przy każdej zmianie rodzaju ceny.
    const dynamiczna = wybrane("rodzaj_ceny") === "dynamiczna";
    const etykieta = t(dynamiczna ? "faktura_cena_dynamiczna" : "faktura_cena");
    const pole = el("input", { type: "text", id: "p-cena", inputmode: dynamiczna ? "text" : "decimal", autocomplete: "off", "aria-label": etykieta });
    pole.value = narysujPole(stanCeny);
    kontener.replaceChildren(pole);
  }
  pokaz($("#dodaj-strefe"), strefy && taryfa === "inna" && strefInnej < 4);
  // Grupy z nazwanymi strefami mają kolejność z nazw; przy taryfie „inna”, bez przypisanej grupy i w polach ponad
  // nazwy grupy pola mają tylko numery i trzeba je wypełnić w kolejności z faktury.
  pokaz($("#strefy-kolejnosc"), strefy && (taryfa === "inna" || osierocone || liczba > nazwyStref(taryfa, 0).length));
}

// Okres, za który klient podaje roczną produkcję: ostatnie 12 miesięcy i trzy ostatnie zakończone lata
// kalendarzowe, liczone od dzisiejszej daty tak jak pozostałe daty na stronie, z tej samej daty, z której moduł
// formularza sprawdza okres. Lista jest liczona na starcie i przy każdym wejściu do kroku 4 (strona może być
// otwarta przez przełom roku). Pusta pozycja na początku: bez wyboru z góry. Wybrany okres, którego nie ma na
// nowej liście, wraca do pustego wyboru (przy wpisanej produkcji klient dostaje wtedy
// instalacja_produkcja_okres_brak, a moduł nigdy nie dostaje okresu spoza listy). Zwraca true, gdy wybór się zmienił.
function zbudujListeOkresuProdukcji() {
  const lista = $("#p-produkcja_okres");
  const poprzedni = lista.value;
  const opcje = TEKSTY.opcje_produkcja_okres;
  const wartosci = okresyProdukcji(dzisiaj()) ?? [];
  lista.replaceChildren(
    el("option", { value: "" }),
    ...wartosci.map((w) => el("option", { value: w, tekst: /^\d{4}$/.test(w) ? wypelnij(opcje.rok, { rok: w }) : opcje[w] })),
  );
  lista.value = wartosci.includes(poprzedni) ? poprzedni : "";
  return lista.value !== poprzedni;
}

// Zdanie pod polem produkcji: za jaki okres najlepiej ją wpisać. Okres wynika z plików (okno 12 miesięcy, z którego
// liczy raport; reguła w podpowiedzOkresuZestawu), a nie z wyboru na liście: niczego nie zaznaczamy z góry. Bez podpowiedzi
// (zakresu nie liczy silnik, ciąg krótszy niż 12 miesięcy, okno nie pasuje do listy, błąd logiki) element jest pusty i
// ukryty. Liczone od nowa przy każdym przeliczeniu zgłoszenia i przy wejściu do kroku 4, bo samo przejście przez przełom
// miesiąca albo roku nie zmienia wyniku zgłoszenia, a zmienia dzisiejszą datę.
function pokazPodpowiedzOkresu() {
  const element = $("#produkcja-podpowiedz");
  const p = wynik ? podpowiedzOkresuZestawu(zestaw, wynik.zakres, dzisiaj()) : null;
  if (p === null) element.textContent = "";
  else if (/^\d{4}$/.test(p.okres)) element.textContent = t("instalacja_produkcja_podpowiedz_rok", { rok: p.okres });
  else element.textContent = t("instalacja_produkcja_podpowiedz_12", { od: miesiacTekst(p.od), do: miesiacTekst(p.do) });
  pokaz(element, p !== null);
}

const bladWyboruOkresuProdukcji = (w) => w.bledyPol.some((b) => b.pole === "produkcja_okres" && b.kod === "blad_wyboru");

const MAKS_OPLAT = 5;
function dodajOplate() {
  const lista = $("#oplaty-inne");
  const i = lista.children.length;
  if (i >= MAKS_OPLAT) return;
  const idN = `p-oplata-${i}-nazwa`;
  const idK = `p-oplata-${i}-kwota`;
  lista.append(el("div", { klasa: "oplata", "data-oplata": String(i) },
    el("div", { klasa: "pole-czesc" }, el("label", { for: idN, tekst: t("faktura_inne_nazwa") }), el("input", { type: "text", id: idN, maxlength: "60", autocomplete: "off", "data-czesc": "nazwa" })),
    el("div", { klasa: "pole-czesc" }, el("label", { for: idK, tekst: t("faktura_inne_kwota") }), el("input", { type: "text", id: idK, inputmode: "decimal", autocomplete: "off", "data-czesc": "kwota" })),
    el("p", { klasa: "blad", hidden: true }),
  ));
  pokaz($("#dodaj-oplate"), lista.children.length < MAKS_OPLAT);
}

// Zmiany w okresie objętym plikami: pole wyboru, a po zaznaczeniu miesiąc i rok. Przy rozbudowie
// instalacji fotowoltaicznej nad miesiącem jest podpis, a pod nim nieobowiązkowe pole mocy przed
// rozbudową z podpowiedzią i własnym komunikatem błędu.
function zbudujZmiany() {
  $("#zmiany").replaceChildren(...Object.entries(TEKSTY.opcje_zmiany).map(([rodzaj, etykieta], i) => {
    const id = `p-zmiana-${i}`;
    const szczegoly = [listyMiesiacaIRoku(`zmiany-${i}`)];
    if (rodzaj === "rozbudowa_pv") {
      szczegoly.unshift(el("p", { klasa: "podpis", tekst: t("instalacja_rozbudowa_od") }));
      szczegoly.push(el("div", { klasa: "pole", "data-pole": "moc_przed_kwp" },
        el("label", { for: "p-moc_przed_kwp", tekst: t("instalacja_moc_przed") }),
        el("input", { type: "text", id: "p-moc_przed_kwp", inputmode: "decimal", autocomplete: "off", "aria-describedby": "moc-przed-pomoc" }),
        el("p", { klasa: "podpowiedz", id: "moc-przed-pomoc", tekst: t("instalacja_moc_przed_pomoc") }),
        el("p", { klasa: "blad", hidden: true })));
    }
    return el("div", { klasa: "zmiana", "data-zmiana": String(i), "data-rodzaj": rodzaj },
      el("label", { klasa: "opcja" }, el("input", { type: "checkbox", id, autocomplete: "off" }), el("span", { tekst: etykieta })),
      el("div", { klasa: "zmiana-szczegoly", hidden: true }, ...szczegoly),
      el("p", { klasa: "blad", hidden: true }),
      el("p", { klasa: "uwaga", hidden: true }),
    );
  }));
}

// Elementy z warunkiem „sprzedawca=inny” są widoczne tylko przy tej wartości, z warunkiem
// „system_rozliczenia!=opusty” przy każdej innej (także bez wyboru). Schowane pola zachowują
// wpisane wartości; to, czy trafiają do danych, rozstrzyga moduł formularza.
function warunki() {
  for (const e of $$("[data-warunek]")) {
    const [, pole, znak, wartosc] = /^([a-z_]+)(!?=)(.*)$/.exec(e.dataset.warunek);
    pokaz(e, (wybrane(pole) === wartosc) === (znak === "="));
  }
  pokaz($("#korekta-podpowiedz"), $("#p-korekta").checked);
  // Okres faktury: miesiąc z list albo, po zaznaczeniu pola wyboru, dwie daty. Schowane pola
  // zachowują wartości, więc odznaczenie wraca do wybranego miesiąca.
  const innyOkres = $("#p-okres-inny").checked;
  pokaz($("#okres-daty"), innyOkres);
  pokaz($('[data-pole="okres_miesiac"]'), !innyOkres);
  // Lista miesięcy z pliku i jej podpowiedź tylko przy pełnych miesiącach w plikach; dwie listy
  // bez nich albo po wyborze „inny miesiąc”.
  const zPliku = miesiaceZPliku.length > 0;
  pokaz($("#p-okres-lista"), zPliku);
  pokaz($("#faktura-miesiac-pomoc"), zPliku);
  pokaz($('[data-miesiac="okres_miesiac"]'), !zPliku || wybranoInny());
  for (const z of $$("[data-zmiana]")) pokaz($(".zmiana-szczegoly", z), $('input[type="checkbox"]', z).checked);
}

function zbierzFormularz() {
  const { taryfa, strefy } = wyborStref();
  const innyOkres = $("#p-okres-inny").checked;
  const cena = strefy ? $$("[data-strefa]").map((p) => p.value) : ($("#p-cena")?.value ?? "");
  const faktura = {
    sprzedawca: wybrane("sprzedawca"),
    sprzedawca_nazwa: wartoscPola("sprzedawca_nazwa"),
    taryfa,
    taryfa_nazwa: wartoscPola("taryfa_nazwa"),
    okres_miesiac: innyOkres ? "" : wartoscMiesiacaFaktury({ niepelny: true }),
    okres_od: innyOkres ? wartoscPola("okres_od") : "",
    okres_do: innyOkres ? wartoscPola("okres_do") : "",
    rodzaj_faktury: $("#p-korekta").checked ? "korekta" : "rozliczeniowa",
    system_rozliczenia: wybrane("system_rozliczenia"),
    rodzaj_ceny: wybrane("rodzaj_ceny"),
    rodzaj_umowy: wybrane("rodzaj_umowy"),
    cena_energii_netto_zl_kwh: cena,
    oplata_mocowa_zl_mies: wartoscPola("oplata_mocowa_zl_mies"),
    oplata_abonamentowa_zl_mies: wartoscPola("oplata_abonamentowa_zl_mies"),
    oplata_stala_sieciowa_zl_mies: wartoscPola("oplata_stala_sieciowa_zl_mies"),
    oplata_przejsciowa_zl_mies: wartoscPola("oplata_przejsciowa_zl_mies"),
    oplaty_stale_inne: $$("[data-oplata]").map((w) => ({
      nazwa: $('[data-czesc="nazwa"]', w).value,
      kwota_zl_mies: $('[data-czesc="kwota"]', w).value,
    })),
  };
  const instalacja = {
    moc_pv_kwp: wartoscPola("moc_pv_kwp"),
    produkcja_roczna_kwh: wartoscPola("produkcja_roczna_kwh"),
    produkcja_okres: wartoscPola("produkcja_okres"),
    magazyn: wybrane("magazyn"),
    magazyn_pojemnosc_kwh: wartoscPola("magazyn_pojemnosc_kwh"),
    magazyn_od: wartoscMiesiaca($('[data-miesiac="magazyn_od"]'), { niepelny: true }),
    // Oferta na magazyn: pola są ukryte przy odpowiedzi „tak”, a moduł formularza ich wtedy nie zapisuje.
    oferta_magazyn_pojemnosc_kwh: wartoscPola("oferta_magazyn_pojemnosc_kwh"),
    oferta_magazyn_cena_brutto_zl: wartoscPola("oferta_magazyn_cena_brutto_zl"),
    // Moc przed rozbudową tylko z wiersza rozbudowy instalacji fotowoltaicznej.
    zmiany: $$("[data-zmiana]").map((z) => ({
      rodzaj: $('input[type="checkbox"]', z).checked ? z.dataset.rodzaj : "",
      miesiac: wartoscMiesiaca($(".miesiac-rok", z)),
      ...(z.dataset.rodzaj === "rozbudowa_pv" && { moc_przed_kwp: wartoscPola("moc_przed_kwp") }),
    })),
  };
  return { faktura, instalacja, zgoda: $("#p-zgoda").checked };
}

// --- Pliki -----------------------------------------------------------------------------------

// Odczyt pliku, którego strona nie wczytała: plik większy niż limit (nie jest czytany), plik, którego
// przeglądarka nie dała odczytać, i pozycja od numeru MAKS_PLIKOW + 1.
const ODCZYT_ZA_DUZY = { ok: false, kod: "OGOLNY_ZA_DUZY", klucz: "blad_za_duzy_ogolny" };
const ODCZYT_BLAD = { ok: false, kod: "blad_nieznany", klucz: "blad_nieznany" };
const ODCZYT_ZA_DUZO = { ok: false, kod: "blad_za_duzo_plikow", klucz: "blad_za_duzo_plikow" };
let bladZestawu = false; // składanie zestawu rzuciło wyjątek, którego nie dało się obejść

// Wyniki odczytu w kolejności listy, jedna pozycja na plik z listy.
function odczytaneZListy() {
  return pliki.map((p, i) => {
    if (i >= MAKS_PLIKOW) return ODCZYT_ZA_DUZO;
    if (p.stan === "wczytany") return p.odczyt;
    return p.stan === "za_duzy" ? ODCZYT_ZA_DUZY : ODCZYT_BLAD;
  });
}

// Zestaw z odczytanych plików. Gdyby składanie rzuciło wyjątek, pliki są sprawdzane pojedynczo,
// a te, przy których wyjątek się powtarza, dostają blad_nieznany; pozostałe działają dalej. null:
// nawet to się nie udało.
function zlozZestaw() {
  const odczytane = odczytaneZListy();
  const bajty = pliki.map((p) => p.bajty ?? new Uint8Array(0));
  const opcje = { operator: operatorKlienta };
  try {
    return zlozZestawPlikow(odczytane, bajty, opcje);
  } catch (blad) {
    // Błąd zostaje w konsoli przeglądarki (lokalnie, nic nie jest wysyłane).
    console.error(blad);
  }
  try {
    const dobre = odczytane.map((w, i) => {
      try {
        zlozZestawPlikow([w], [bajty[i]], opcje);
        return w;
      } catch {
        return ODCZYT_BLAD;
      }
    });
    return zlozZestawPlikow(dobre, bajty, opcje);
  } catch {
    return null;
  }
}

// Zestaw po zmianie listy plików albo decyzji klienta w pliku: odczyt jest gotowy, liczy się tylko
// układ, zakres i blokady. W trybie Taurona to jedyne miejsce, w którym raporty są czytane od nowa;
// zmiana pola formularza ich nie dotyka.
function przeliczPliki() {
  // Klient potwierdza podgląd, który widzi teraz: każda zmiana zestawu (pliki, kolumny, role, jednostka,
  // operator) odznacza potwierdzenie z kroku 5.
  $("#p-potwierdzenie").checked = false;
  zestaw = zlozZestaw();
  bladZestawu = zestaw === null;
  if (bladZestawu) zestaw = zlozZestawPlikow([], []);
  zbudujListeMiesiecy();
  // Operator zestawu wyznacza grupy taryfowe i nazwy stref w kroku 3.
  zbudujGrupyTaryfowe();
  pokazPliki();
}

// Analiza zakresu zestawu (miesiące pełne, uwagi): w trybie Taurona z odczytu raportów, w trybie
// ogólnym z zestawu; null bez przyjętych plików.
function analizaZestawu() {
  return zestaw.tryb === "tauron" ? zestaw.tauron.wynik.analiza : zestaw.analiza;
}

const przyjetyPlik = (w) => w.stan === "przyjety" || w.stan === "uwaga";
const jestPrzyjetyPlik = () => zestaw.pliki.some(przyjetyPlik);

function ustawBlokadeOdczytu() {
  $("#wybor-plikow").disabled = czytanie;
  for (const b of $$("#lista-plikow button")) b.disabled = czytanie;
  // W czasie odczytu lista kolumn, role, jednostka i operator też stoją: zestaw jest składany dopiero po
  // odczycie wszystkich plików. Pola kolumn, których nie można przywrócić, są nieaktywne zawsze.
  for (const p of $$("#lista-plikow input, #lista-plikow select")) p.disabled = czytanie || p.dataset.zablokowana === "tak";
  $("#kreator-dalej").disabled = czytanie && aktualnyKrok === 1;
}

// Czyta pozycje z pierwszych MAKS_PLIKOW, które jeszcze nie są w pamięci. Plik większy niż limit
// nie jest czytany; błąd odczytu przez przeglądarkę daje blad_nieznany.
async function wczytajBrakujace() {
  for (const p of pliki.slice(0, MAKS_PLIKOW)) {
    if (p.stan !== "czeka") continue;
    if (p.plik.size > LIMIT_BAJTOW) {
      p.stan = "za_duzy";
      continue;
    }
    try {
      p.bajty = new Uint8Array(await p.plik.arrayBuffer());
      p.stan = "wczytany";
    } catch {
      p.stan = "blad_odczytu";
    }
  }
}

// Odczyt wczytanych plików (raport z eLicznika, plik tekstowy, arkusz). Wynik zostaje przy pozycji:
// decyzje klienta w trybie ogólnym zmieniają tylko stan pliku w tym wyniku.
async function odczytajBrakujace() {
  for (const p of pliki.slice(0, MAKS_PLIKOW)) {
    if (p.stan === "wczytany" && p.odczyt === undefined) p.odczyt = await odczytajPlik(p.bajty);
  }
}

async function zmienListe(zmiana) {
  if (czytanie) return;
  czytanie = true;
  ustawBlokadeOdczytu();
  try {
    zmiana();
    await wczytajBrakujace();
    await odczytajBrakujace();
  } finally {
    czytanie = false;
    przeliczPliki();
    przelicz();
  }
}

function dodajPliki(lista) {
  return zmienListe(() => {
    for (const plik of lista) {
      const id = ++numerPliku;
      pliki.push({ id, nazwa: plik.name, plik, bajty: null, stan: "czeka", odczyt: undefined });
      probowane.push({ id, plik });
    }
    // Do opisu układu w wiadomości bez pliku liczą się ostatnie próby (tyle, ile plików mieści zgłoszenie).
    probowane.splice(0, probowane.length - MAKS_ODCISK);
  });
}

function usunPlik(i) {
  return zmienListe(() => {
    pliki.splice(i, 1);
  });
}

// Decyzja klienta w pliku w trybie ogólnym (kolumny, role, jednostka): nowy stan pliku bez
// ponownego czytania, potem zestaw od nowa.
function zmienStanPliku(id, zmiana) {
  const p = pliki.find((x) => x.id === id);
  if (!p || p.odczyt?.tryb !== "ogolny") return;
  p.odczyt = { ...p.odczyt, stan: zmiana(p.odczyt.stan) };
  przeliczPliki();
}

// --- Wynik -----------------------------------------------------------------------------------

function komunikat(klasa, tresc) {
  return el("p", { klasa, tekst: tresc });
}

function tekstKodu(kod, wstawki = {}) {
  return kod in TEKSTY ? t(kod, wstawki) : t(kluczBleduNieznanego());
}

// Klucz tekstu o błędzie, którego narzędzie nie umie nazwać (plik nieodczytany przez przeglądarkę, błąd logiki
// strony, nieznany kod). Tekst blad_nieznany odsyła do eLicznika, więc dostaje go tylko zgłoszenie w trybie
// Taurona. W trybie ogólnym i wtedy, gdy żaden plik nie jest jeszcze przyjęty (tryb nieznany), jest tekst
// neutralny.
function kluczBleduNieznanego() {
  return zestaw?.tryb === "tauron" ? "blad_nieznany" : "blad_nieznany_ogolny";
}

// Klucz tekstu odrzucenia pliku: kod blad_nieznany dostaje tekst według kluczBleduNieznanego.
function kluczOdrzucenia(w) {
  const klucz = w.klucz ?? w.kod;
  return klucz === "blad_nieznany" ? kluczBleduNieznanego() : klucz;
}

// Tekst plakietki przy pliku, według stanu pozycji. Pełne klucze, żeby test sprawdził, że każdy
// istnieje w tekstach.
const KLUCZ_STANU_PLIKU = {
  przyjety: "plik_stan_przyjety",
  uwaga: "plik_stan_uwaga",
  odrzucony: "plik_stan_odrzucony",
};

// Uwagi o zakresie, których tekst ma wstawki „od” i „do” (data początku i końca).
const UWAGI_ZAKRESU_Z_DATAMI = new Set(["ZAKRES_NIEPELNY", "ZAKRES_PRZERWA", "ZAKRES_LUKA"]);

// Teksty o pliku w trybie ogólnym, które moduły zwracają w `komunikaty` widoku pliku. Strona
// ustawia je w kolejności z makiety: tekst o układzie na górze karty, zdanie o postaci pliku pod
// listą kolumn, uwagi o kolumnach pod zdaniem i jednostką.
const KLUCZE_UKLADU = Object.values(KLUCZE_UKLADOW);
const KLUCZE_POSTACI_PLIKU = Object.values(KLUCZE_POSTACI);
const KLUCZE_UWAG_KOLUMN = ["ogolny_naglowek_zastapiony", "ogolny_kod_pocztowy", "ogolny_brak_danych", "ogolny_brak_danych_usuniete", "ogolny_rola_powtorzona"];

// Tekst z pliku (nazwa kolumny) we wstawce tekstu dla klienta: przycięty do podglądu.
const wstawkiPrzyciete = (wstawki = {}) => Object.fromEntries(Object.entries(wstawki).map(([k, v]) => [k, typeof v === "string" ? przytnij(v) : v]));

// Wpis pliku z listy do pokazania: stan i klucz tekstu odrzucenia z zestawu, a dla raportu z eLicznika
// stan po odczycie raportów (duplikat albo plik za duży odrzuca dopiero ten odczyt).
function wpisPliku(i) {
  const w = zestaw.pliki[i];
  if (w.tryb !== "tauron" || !przyjetyPlik(w)) return w;
  const o = zestaw.tauron.wynik.pliki[zestaw.tauron.indeksy.indexOf(i)];
  if (o.odczyt) return { ...w, stan: o.stan, wariant: o.odczyt.wariant, uwagi: o.odczyt.uwagi, usunieteSerie: o.odczyt.usunieteSerie, przedBilansem: o.odczyt.przedBilansem };
  return { ...w, stan: o.stan, klucz: o.kod, wiersz: o.wiersz };
}

// Tekst o seriach, których narzędzie nie dołącza do zgłoszenia. Z pliku przed zbilansowaniem odpada tylko energia bierna,
// więc tekst nie mówi, że potrzebna jest energia po zbilansowaniu.
const tekstUsunietychSerii = ({ usunieteSerie, przedBilansem }) =>
  t(przedBilansem ? "plik_serie_usuniete_przed" : "plik_serie_usuniete", { serie: usunieteSerie.join(", ") });

// Pole wyboru operatora sieci (plik o nieznanym układzie): jedno dla całego zgłoszenia, bez wartości
// wybranej z góry.
function poleOperatora() {
  const id = "operator-pliku";
  const lista = el("select", { id, autocomplete: "off", "data-akcja": "operator", "data-fokus": id, "aria-describedby": "operator-pomoc" },
    el("option", { value: "", selected: operatorKlienta === "" }),
    ...OPERATORZY.map((o) => el("option", { value: o, tekst: TEKSTY.opcje_operator[o], selected: o === operatorKlienta })));
  return el("div", { klasa: "pole-operatora" },
    el("label", { for: id, tekst: t("ogolny_operator") }),
    lista,
    el("p", { klasa: "podpowiedz", id: "operator-pomoc", tekst: t("ogolny_operator_pomoc") }));
}

// Pole wyboru jednostki ilości energii (plik o nieznanym układzie), z propozycją narzędzia.
function poleJednostki(plik, v) {
  const id = `jednostka-${plik.id}`;
  return el("div", { klasa: "pole-operatora" },
    el("label", { for: id, tekst: t("ogolny_jednostka") }),
    el("select", { id, autocomplete: "off", "data-akcja": "jednostka", "data-plik": String(plik.id), "data-fokus": id },
      ...JEDNOSTKI.map((j) => el("option", { value: j, tekst: TEKSTY.opcje_jednostka[j], selected: j === v.jednostka.wartosc }))));
}

// Pozycja listy kolumn pliku o nieznanym układzie (układy rozpoznane nie mają listy kolumn): pole wyboru
// „do zgłoszenia” (nieaktywne, gdy kolumny nie można przywrócić), nazwa i rodzaj słowami, lista wyboru
// roli, do trzech pierwszych wartości, odnośnik rozwijający grupę i powód usunięcia. Teksty z pliku
// (nazwa, wartości) stoją tylko jako tekst.
function wierszKolumny(plik, r) {
  const id = `${plik.id}-${r.klucz}`;
  const dane = { "data-plik": String(plik.id), "data-indeksy": r.indeksy.join(",") };
  const pole = el("input", {
    type: "checkbox",
    id: `kol-${id}`,
    autocomplete: "off",
    ...dane,
    "data-akcja": "kolumna",
    "data-fokus": `kol-${id}`,
    "aria-label": `${t("ogolny_kolumna_wybor")}: ${przytnij(r.nazwa)}`,
    checked: r.zostaje,
    disabled: !r.mozeWrocic || czytanie,
    "data-zablokowana": r.mozeWrocic ? false : "tak",
  });
  const nazwa = el("div", { klasa: "kol-nazwa" }, el("span", { klasa: "kol-nazwa-tekst", tekst: przytnij(r.nazwa) }));
  if (r.grupa) nazwa.append(" ", el("span", { klasa: "kol-rodzaj", tekst: t("ogolny_grupa_liczba", { n: r.grupa.liczba }) }));
  const tresc = [nazwa, el("div", { klasa: "kol-rodzaj", tekst: t(r.kluczRodzaju) })];
  if (r.zostaje && r.rola) {
    const idRoli = `rola-${id}`;
    tresc.push(el("div", { klasa: "kol-rola" },
      el("label", { for: idRoli, tekst: t("ogolny_rola_etykieta") }),
      el("select", { id: idRoli, ...dane, autocomplete: "off", "data-akcja": "rola", "data-fokus": idRoli },
        ...ROLE.map((rola) => el("option", { value: rola, tekst: TEKSTY.opcje_rola[rola], selected: rola === r.rola })))));
  }
  if (r.probka.length > 0) tresc.push(el("div", { klasa: "kol-wartosci", tekst: r.probka.join(" · ") }));
  if (r.grupa) {
    const rozwin = el("button", { type: "button", klasa: "przycisk-tekstowy", id: `grupa-${id}`, tekst: t("ogolny_grupa_pokaz"), disabled: czytanie });
    rozwin.addEventListener("click", () => {
      rozwiniete.set(plik.id, new Set([...(rozwiniete.get(plik.id) ?? []), r.indeksy[0]]));
      pokazPliki();
      // Odnośnik znika z listy, więc fokus przechodzi na pierwszą kolumnę rozwiniętej grupy.
      $(`#kol-${plik.id}-k${r.indeksy[0]}`)?.focus();
    });
    tresc.push(rozwin);
  }
  if (!r.zostaje && r.kluczPowodu) tresc.push(el("div", { klasa: "kol-powod", tekst: t(r.kluczPowodu) }));
  return el("li", { klasa: r.zostaje ? "kolumna" : "kolumna usunieta", "data-kolumna": r.klucz }, pole, el("div", {}, ...tresc));
}

// Karta przyjętego pliku w trybie ogólnym. Plik układu rozpoznanego ma kartę jak plik Taurona: tekst o układzie,
// nazwa operatora i uwagi pliku (arkusz, wiersze pominięte); jego kolumny są stałe, więc nie ma liczby wierszy,
// listy kolumn, pól wyboru, zdania o postaci pliku ani początku pliku (ten klient widzi w podglądzie w kroku 5).
// Plik o nieznanym układzie (układ makiety, ekrany A, B i D): liczba wierszy, tekst o układzie, lista wyboru
// operatora, wiersze pominięte, lista kolumn z rolami, zdanie o postaci pliku, jednostka, uwagi o kolumnach
// i początek pliku wyjściowego w tabeli, którą trzeba przewijać w poziomie we własnej ramce.
function kartaOgolna(plik, czyOperator, kierunekUsuniety = false) {
  const v = widok(plik.odczyt.stan);
  const zKluczy = (klucze) => v.komunikaty.filter((k) => klucze.includes(k.klucz));
  // Wstawka {rola} to klucz roli z modułu; strona zamienia go na nazwę z listy wyboru roli.
  const wstawki = (k) => (k.klucz === "ogolny_rola_powtorzona" ? { rola: TEKSTY.opcje_rola[k.wstawki.rola] } : wstawkiPrzyciete(k.wstawki));
  const zdanie = (k, klasa = "") => komunikat(klasa, t(k.klucz, wstawki(k)));
  const elementy = [];
  if (!v.listyWyboru) {
    // Kolejność: tekst układu, operator, potem uwagi pliku: wybrany arkusz, liczby z arkusza, wiersze pominięte.
    for (const k of zKluczy(KLUCZE_UKLADU)) elementy.push(zdanie(k));
    elementy.push(komunikat("drobny", t("ogolny_operator_nazwa", { nazwa: TEKSTY.opcje_operator[v.operator] })));
    if (v.arkusz && v.arkusz.liczba > 1) elementy.push(komunikat("", t("arkusz_wybrany", { nazwa: przytnij(plik.odczyt.nazwaArkusza) })));
    for (const klucz of ["arkusz_liczby", "ogolny_pominiete"]) for (const k of zKluczy([klucz])) elementy.push(zdanie(k, "drobny"));
    return elementy;
  }
  elementy.push(el("dl", { klasa: "dane-pliku" }, el("dt", { tekst: t("podglad_wiersze") }), el("dd", { tekst: String(v.wierszeDanych) })));
  for (const k of zKluczy(KLUCZE_UKLADU)) elementy.push(zdanie(k));
  if (v.arkusz && v.arkusz.liczba > 1) elementy.push(komunikat("", t("arkusz_wybrany", { nazwa: przytnij(plik.odczyt.nazwaArkusza) })));
  elementy.push(komunikat("", t("ogolny_role_wstep")));
  if (czyOperator) elementy.push(poleOperatora());
  for (const k of zKluczy(["ogolny_pominiete"])) elementy.push(zdanie(k, "drobny"));
  const wiersze = wierszeKolumn(v, rozwiniete.get(plik.id));
  elementy.push(el("ul", { klasa: "kolumny" }, ...wiersze.map((r) => wierszKolumny(plik, r))));
  for (const k of zKluczy(KLUCZE_POSTACI_PLIKU)) elementy.push(zdanie(k, "drobny"));
  elementy.push(poleJednostki(plik, v));
  for (const k of zKluczy(KLUCZE_UWAG_KOLUMN)) elementy.push(zdanie(k, "uwaga"));
  // Usunięta ostatnia kolumna energii pobranej, oddanej albo rodzaju energii: o tym, że w całym zgłoszeniu nie ma
  // już kolumny z tą rolą, wie tylko zestaw, więc tekst dostaje wywołanie z zestawu.
  if (kierunekUsuniety) elementy.push(komunikat("uwaga", t("ogolny_kierunek_usuniety")));
  const poczatek = podglad(plik.odczyt.stan, 5);
  elementy.push(el("p", { klasa: "tytul-podgladu", tekst: t("ogolny_podglad_tytul") }));
  elementy.push(tabela(poczatek.naglowek.map((n) => przytnij(n)), poczatek.wiersze.map((w) => w.map((c) => przytnij(c, 200)))));
  for (const k of zKluczy(["arkusz_liczby"])) elementy.push(zdanie(k, "drobny"));
  return elementy;
}

// Lista plików w kroku 1. Liczy się tylko przy zmianie zestawu (lista plików, decyzje klienta,
// operator), nie przy zmianie pola formularza. Fokus na polu, które klient zmienił, przywraca
// obsluzAkcje po przerysowaniu.
function pokazPliki() {
  const pierwszyPrzyjety = zestaw.pliki.findIndex(przyjetyPlik);
  $("#lista-plikow").replaceChildren(...pliki.map((plik, i) => {
    const w = wpisPliku(i);
    const stan = w.stan === "blokada" ? "odrzucony" : w.stan;
    const tresc = [];
    if (!przyjetyPlik(w)) {
      tresc.push(komunikat("blad", tekstKodu(kluczOdrzucenia(w), { wiersz: w.wiersz })));
      // Pod tekstem odrzucenia odnośnik do wiadomości bez pliku.
      const napisz = el("button", { type: "button", klasa: "przycisk-tekstowy", tekst: t("komentarz_tylko_pokaz") });
      napisz.addEventListener("click", pokazWiadomosc);
      tresc.push(napisz);
      // Plik o nieznanym układzie, którego plik wyjściowy nie przeszedł bezpiecznika albo jest za duży po
      // decyzjach klienta, zostaje z listą kolumn: klient odznacza kolumnę i błąd znika. Plik układu
      // rozpoznanego ma sam tekst błędu: jego kolumn klient nie zmienia, więc nie ma czego odznaczyć.
      if (plik.odczyt?.ok && plik.odczyt.tryb === "ogolny" && plik.odczyt.stan.uklad === "nieznany" && (w.kod === "blad_bezpiecznik" || w.kod === "plik_za_duzy")) {
        tresc.push(el("div", { klasa: "plik-ogolny" }, ...kartaOgolna(plik, false)));
      }
    } else if (w.tryb === "tauron") {
      tresc.push(komunikat("", t(w.wariant === "surowy" ? "plik_przyjety" : "plik_bez_numerow")));
      // Plik z energią przed zbilansowaniem: informacja, nie uwaga, bo klient nie ma nic do zrobienia.
      if (w.przedBilansem) tresc.push(komunikat("", t("plik_przed_bilansem")));
      // Serie, których narzędzie nie dołącza do zgłoszenia (energia bez zbilansowania, energia bierna).
      if ((w.usunieteSerie ?? []).length > 0) tresc.push(komunikat("uwaga", tekstUsunietychSerii(w)));
      for (const u of w.uwagi ?? []) {
        tresc.push(komunikat("uwaga", u.kod === "UWAGA_KOMPLETNOSC" ? t("uwaga_kompletnosc", { n: u.n }) : t(u.kod.toLowerCase())));
      }
    } else {
      tresc.push(el("div", { klasa: "plik-ogolny" }, ...kartaOgolna(plik, i === pierwszyPrzyjety, zestaw.przyjete.some((p) => p.indeks === i && p.kierunekUsuniety))));
    }
    const usun = el("button", { type: "button", klasa: "przycisk-tekstowy", tekst: t("plik_usun"), disabled: czytanie });
    usun.addEventListener("click", () => usunPlik(i));
    return el("li", { klasa: `plik plik-${stan}` },
      el("div", { klasa: "plik-naglowek" },
        el("span", { klasa: "plik-nazwa", tekst: plik.nazwa }),
        el("span", { klasa: `plakietka plakietka-${stan}`, tekst: t(KLUCZ_STANU_PLIKU[stan]) }),
        usun),
      ...tresc);
  }));

  // Pod listą plików tylko blokady zestawu (różne punkty poboru, sprzeczne wartości); blokada z pól
  // formularza stoi w kroku 6, przy zapisie i wysyłce, a „Dalej” zatrzymuje się na nią w kroku z polem,
  // które ją wywołało (bladKroku). Blokady pojedynczych plików stoją przy tych plikach.
  const blokady = [...zestaw.blokady, ...(zestaw.tryb === "tauron" ? zestaw.tauron.wynik.blokady : [])];
  $("#blokady").replaceChildren(...blokady.filter((b) => b.plik === undefined).map((b) => komunikat("blad", tekstBlokady(b))));
}

const miesiacTekst = (rokMiesiac) => {
  const [r, m] = rokMiesiac.split("-").map(liczbaZCyfr);
  return miesiacZRokiem(r, m, TEKSTY.miesiace_dopelniacz);
};

// Wstawki tekstów o zmianie grupy (lib/zmiana-grupy.js): miesiące „RRRR-MM” w dopełniaczu, grupa nazwą z listy.
function wstawkiZmianyGrupy({ n, od, do: doMiesiaca, zmiana, grupa }) {
  return {
    n,
    ...(od && { od: miesiacTekst(od) }),
    ...(doMiesiaca && { do: miesiacTekst(doMiesiaca) }),
    ...(zmiana && { zmiana: miesiacTekst(zmiana) }),
    ...(grupa && { grupa: TEKSTY.opcje_taryfa[grupa] }),
  };
}

// Zatrzymanie kroku 2 i zapisu w opustach przy za krótkich danych; po zmianie grupy tekst mówi, że za krótki
// jest okres od zmiany stref.
function tekstOpustowZaKrotko() {
  const zmiana = wynik.zmianaGrupy;
  return zmiana ? t(zmiana.klucz, wstawkiZmianyGrupy(zmiana.wstawki)) : t("faktura_opusty_za_krotko");
}

// Zakres w kroku 1. Tryb Taurona: raport, wynik wstępny, za krótki zakres albo brak pełnego miesiąca. Tryb ogólny:
// tekst wskazany przez zestaw: przy układzie z importem w silniku (pge_ebok, elicznik_dane, enea_portal) te same teksty co w trybie
// Taurona, w pozostałych układach pełne miesiące bez obietnicy raportu, brak pełnego miesiąca, jeden kierunek
// energii albo zakres, którego narzędzie nie liczy; uwagi o niepełnym zakresie, przerwie i zmianie taryfy są wspólne.
function pokazZakres() {
  const kontener = $("#zakres");
  if (!jestPrzyjetyPlik()) {
    kontener.replaceChildren(komunikat("", t("zakres_pusty")));
    return;
  }
  const z = wynik.zakres;
  const elementy = [];
  if (wynik.uwagaBezNumerow) elementy.push(komunikat("uwaga", t("uwaga_bez_numerow")));
  // Po zmianie grupy krok 1 nie podaje wyniku, bo grupy jeszcze nie zna.
  const zapowiedz = zapowiedzKroku1(analizaZestawu());
  if (zapowiedz) elementy.push(komunikat("", t(zapowiedz.klucz, wstawkiZmianyGrupy(zapowiedz.wstawki))));
  else if (zestaw.tryb === "ogolny") {
    elementy.push(komunikat("", t(zestaw.zakresKlucz, wstawkiZakresu(z, TEKSTY.miesiace_dopelniacz))));
  } else if (z.ciag_miesiace === 0) elementy.push(komunikat("", t("zakres_brak")));
  else {
    const klucz = { raport: "zakres_raport", wynik_wstepny: "zakres_wstepny", za_krotki: "zakres_za_krotki" }[z.klasyfikacja];
    elementy.push(komunikat("", t(klucz, { n: z.ciag_miesiace, od: miesiacTekst(z.ciag_od), do: miesiacTekst(z.ciag_do) })));
  }
  for (const u of wynik.uwagi.filter((x) => x.gdzie === "zakres")) {
    if (u.kod === "ZAKRES_TARYFA") {
      // Zapowiedź po zmianie grupy mówi o innych strefach sama.
      if (zapowiedz) continue;
      elementy.push(komunikat("uwaga", t("zakres_taryfa", { od: miesiacZRokiem(u.od.rok, u.od.miesiac, TEKSTY.miesiace_dopelniacz) })));
    } else if (UWAGI_ZAKRESU_Z_DATAMI.has(u.kod)) {
      elementy.push(komunikat("uwaga", t(u.kod.toLowerCase(), { od: dataPolska(u.od), do: dataPolska(u.do) })));
    }
  }
  kontener.replaceChildren(...elementy);
}

// Komunikat błędu przy polu. `pole` z modułu formularza, np. "oplaty_stale_inne[2].nazwa".
// Wiersz zmiany ma własny komunikat bezpośrednio w sobie; komunikat pola mocy przed rozbudową
// leży głębiej i należy do tego pola.
function kontenerBledu(pole) {
  const m = /^(oplaty_stale_inne|zmiany)\[(\d+)\]/.exec(pole);
  if (m) {
    const wiersz = m[1] === "zmiany" ? $(`[data-zmiana="${m[2]}"]`) : $(`[data-oplata="${m[2]}"]`);
    return wiersz ? $(":scope > .blad", wiersz) : null;
  }
  const nazwa = pole.replace(/\[.*$/, "");
  const kontener = $(`[data-pole="${nazwa}"]`);
  return kontener ? $(":scope > .blad", kontener) : null;
}

function pokazPola() {
  // Komunikaty plików, kreatora i kroku 6 mają własną obsługę.
  for (const b of $$(".blad", $("main"))) {
    if (b.closest("#lista-plikow, #blokady, .kreator-komunikat, #krok-wysylka, #ekran-wiadomosc")) continue;
    b.hidden = true;
    b.textContent = "";
  }
  for (const u of $$("[data-zmiana] .uwaga")) {
    u.hidden = true;
    u.textContent = "";
  }
  for (const { pole, kod } of wynik.bledyPol) {
    const b = kontenerBledu(pole);
    if (!b || !(kod in TEKSTY)) continue;
    const tresc = t(kod);
    if (!b.textContent.includes(tresc)) b.textContent = b.textContent ? `${b.textContent} ${tresc}` : tresc;
    b.hidden = false;
  }
  // Błąd pola taryfa (także niezgodność ze strefami w pliku): pola listy grup są oznaczone jako błędne i wskazują tekst błędu
  // (lista jest rysowana od nowa przy zmianie operatora, więc oznaczenie ustawia się przy każdym przeliczeniu).
  const taryfaNiezgodna = wynik.bledyPol.some((b) => b.pole === "taryfa");
  for (const grupa of $$('input[name="taryfa"]')) {
    if (taryfaNiezgodna) {
      grupa.setAttribute("aria-invalid", "true");
      grupa.setAttribute("aria-describedby", "taryfa-blad");
    } else {
      grupa.removeAttribute("aria-invalid");
      grupa.removeAttribute("aria-describedby");
    }
  }
  // Uwaga o miesiącu zmiany poza zakresem plików: indeks z listy przyjętych zmian.
  const przyjete = $$("[data-zmiana]").filter((z) =>
    $('input[type="checkbox"]', z).checked && wartoscMiesiaca($(".miesiac-rok", z)) &&
    !wynik.bledyPol.some((b) => b.pole === `zmiany[${z.dataset.zmiana}]`));
  for (const u of wynik.uwagi.filter((x) => x.kod === "INSTALACJA_MIESIAC_POZA_ZAKRESEM")) {
    const i = liczbaZCyfr(/\[(\d+)\]/.exec(u.gdzie)[1]);
    // Uwaga nie blokuje zapisu, więc ma styl uwagi, nie błędu.
    const miejsce = przyjete[i] && $(".uwaga", przyjete[i]);
    if (miejsce) {
      miejsce.textContent = t("instalacja_miesiac_poza_zakresem");
      miejsce.hidden = false;
    }
  }
  // Uwaga o okresie faktury: z dat w faktury.json i z zakresu zgłoszenia, niezależnie od kodów w zgloszenie.json.
  const { okres_od: od, okres_do: doDnia } = plikJsonZgloszenia("faktury.json")?.raport ?? {};
  // Lista miesięcy z pliku jest na ekranie, gdy ma pozycje, a okres nie jest wpisywany datami (jak w warunki()).
  const listaWidoczna = miesiaceZPliku.length > 0 && !$("#p-okres-inny").checked;
  const uwagaOkresu = uwagaOkresuFaktury({ od, doDnia, zakres: wynik.zakres, bezRaportu: wynik.bezRaportu, listaWidoczna, zmianaGrupy: wynik.zmianaGrupy });
  // Okres spoza danych i okres sprzed zmiany grupy mają kilka brzmień w jednym elemencie (uwagaOkresuFaktury).
  const pozaDanymi = Boolean(uwagaOkresu) && uwagaOkresu !== "faktura_okres_inny";
  if (pozaDanymi) $("#faktura-poza-zakresem").textContent = t(uwagaOkresu, wynik.zmianaGrupy ? { zmiana: miesiacTekst(wynik.zmianaGrupy.miesiac) } : undefined);
  pokaz($("#faktura-poza-zakresem"), pozaDanymi);
  pokaz($("#faktura-okres-inny"), uwagaOkresu === "faktura_okres_inny");
  pokaz($("#faktura-cena-nietypowa"), wynik.uwagi.some((u) => u.kod === "FAKTURA_CENA_NIETYPOWA"));
  // Ceny w strefach w odwrotnej kolejności: tylko uwaga, z nazwami strefy zwykle najdroższej
  // i najtańszej w tej taryfie.
  const kolejnosc = wynik.uwagi.some((u) => u.kod === "FAKTURA_CENY_KOLEJNOSC") && STREFY_KOLEJNOSC[wybrane("taryfa")];
  const kolejnoscEl = $("#faktura-ceny-kolejnosc");
  if (kolejnosc) {
    const nazwy = nazwyStref(wybrane("taryfa"));
    kolejnoscEl.textContent = t("faktura_ceny_kolejnosc", { najdrozsza: nazwy[kolejnosc.najdrozsza], najtansza: nazwy[kolejnosc.najtansza] });
  } else kolejnoscEl.textContent = "";
  pokaz(kolejnoscEl, Boolean(kolejnosc));
  // Sprzedawca z listy wpisany w polu „inny”: tylko podpowiedź, bez blokady i bez wpisu do plików.
  pokaz($("#sprzedawca-na-liscie"), wybrane("sprzedawca") === "inny" && sprzedawcaZListy(wartoscPola("sprzedawca_nazwa")));
  // Pojemność magazynu nie jest obowiązkowa: przy „tak” i pustym polu tylko uwaga, bez blokady.
  pokaz($("#pojemnosc-brak"), wybrane("magazyn") === "tak" && !wartoscPola("magazyn_pojemnosc_kwh").trim());
  // Cena z oferty niepasująca do pojemności: tylko uwaga pod polem ceny, bez blokady; znika po poprawie.
  pokaz($("#oferta-nietypowa"), wynik.ostrzezeniaPol.some((o) => o.pole === "oferta_magazyn_cena_brutto_zl" && o.kod === "instalacja_oferta_nietypowa"));
  // Uwaga o brakujących polach dopiero wtedy, gdy narzędzie przyjęło co najmniej jeden plik. Ostrzeżenie pod
  // ostatnim polem kroku wymienia tylko pola tego kroku, a „Dalej” w tym kroku stoi, dopóki któregoś brakuje
  // (bladKroku). Krok 3 nie może mieć braków z kroku 2, bo klient nie przeszedłby kroku 2. Sprzedawca nie ma
  // wartości domyślnej, więc brakujący zawsze jest wymieniony.
  const brak = jestPrzyjetyPlik() && wynik.uwagi.find((u) => u.kod === "FAKTURA_BRAK_OBOWIAZKOWYCH");
  for (const [krok, id] of [[2, "#faktura-brak-krok2"], [3, "#faktura-brak"]]) {
    const pola = brak ? brakiKroku(brak.pola, krok) : [];
    const e = $(id);
    e.textContent = pola.length > 0 ? tekstBrakow(pola) : "";
    pokaz(e, pola.length > 0);
  }
}

function tabela(naglowki, wiersze, klasy = []) {
  return el("div", { klasa: "tabela-przewijana" }, el("table", {},
    el("thead", {}, el("tr", {}, ...naglowki.map((n, i) => el("th", { scope: "col", klasa: klasy[i] ?? "", tekst: n })))),
    el("tbody", {}, ...wiersze.map((w) => el("tr", {}, ...w.map((k, i) => el("td", { klasa: klasy[i] ?? "", tekst: k })))))));
}

// Opis pliku na liście zawartości ZIP-a. Nazwa pliku z urządzenia klienta stoi tylko na stronie;
// do ZIP-a nie trafia.
function opisPlikuZip(nazwa, zrodlo) {
  if (nazwa === "zgloszenie.json") return t("opis_zgloszenie");
  if (nazwa === "faktury.json") return t("opis_faktury");
  if (nazwa === "instalacja.json") return t("opis_instalacja");
  if (nazwa === "komentarz.txt") return t("opis_komentarz");
  return t(zestaw.tryb === "ogolny" ? "opis_pomiary_ogolny" : "opis_pomiary", { nazwa: zrodlo.get(nazwa) ?? "" });
}

// Plik pomiarów w trybie ogólnym: liczba wierszy i początek pliku (nagłówek i pierwsze wiersze takie,
// jakie trafią do ZIP-a; linie z pliku są skracane do pokazania, nie w ZIP-ie).
function trescPlikuOgolnego(p) {
  return [
    el("dl", { klasa: "dane-pliku" }, el("dt", { tekst: t("podglad_wiersze") }), el("dd", { tekst: String(p.widok.wierszeDanych) })),
    el("p", { klasa: "drobny", tekst: t("podglad_pierwsze_wiersze") }),
    el("pre", { klasa: "wiersze", tekst: p.wyjscie.tekst.slice(0, 200000).split("\n").slice(0, 6).map((l) => przytnij(l, 400)).join("\n") }),
  ];
}

// Zawartość pozycji na liście: plik JSON i komentarz w całości; plik pomiarów jako liczba wierszy,
// pierwsza i ostatnia godzina, usunięte kolumny i pierwsze wiersze (nagłówek z pliku w ZIP-ie); w trybie
// ogólnym liczba wierszy i początek pliku.
function trescPliku(plikWZip, odczyt, dekoder) {
  if (!odczyt) return [el("pre", { klasa: "wiersze", tekst: dekoder.decode(plikWZip.bajty) })];
  if (odczyt.wyjscie) return trescPlikuOgolnego(odczyt);
  const naglowek = dekoder.decode(plikWZip.bajty.subarray(0, plikWZip.bajty.indexOf(10)));
  const dane = [
    [t("podglad_wiersze"), String(odczyt.wierszeDanych)],
    [t("podglad_pierwsza"), znacznikPolski(odczyt.pierwszyZnacznik)],
    [t("podglad_ostatnia"), znacznikPolski(odczyt.ostatniZnacznik)],
  ];
  if (odczyt.usunieteKolumny.length > 0) dane.push([t("podglad_usuniete"), odczyt.usunieteKolumny.join(", ")]);
  return [
    el("dl", { klasa: "dane-pliku" }, ...dane.flatMap(([nazwa, wartosc]) => [el("dt", { tekst: nazwa }), el("dd", { tekst: wartosc })])),
    // Energia przed zbilansowaniem i usunięte serie: te same teksty co przy pliku w kroku 1, tuż pod usuniętymi kolumnami.
    ...(odczyt.przedBilansem ? [el("p", { klasa: "drobny", tekst: t("plik_przed_bilansem") })] : []),
    ...(odczyt.usunieteSerie.length > 0 ? [el("p", { klasa: "drobny", tekst: tekstUsunietychSerii(odczyt) })] : []),
    el("p", { klasa: "drobny", tekst: t("podglad_pierwsze_wiersze") }),
    el("pre", { klasa: "wiersze", tekst: [naglowek, ...odczyt.pierwszeWiersze].join("\n") }),
  ];
}

// Podgląd zwarty: lista plików w kolejności z ZIP-a, każdy zwinięty, i osobno zwinięta tabela
// miesięcy. Przeliczenie podmienia tylko to, co się zmieniło: element pliku (z nazwą do kliknięcia) o tej samej
// nazwie zostaje ten sam, więc nie znika spod myszy w trakcie kliknięcia i zostaje rozwinięty, jeśli klient go
// rozwinął. Kluczem jest nazwa pliku w ZIP-ie, a dla tabeli miesięcy "miesiace".

// Ustawia dzieci elementu w podanej kolejności. Dziecka, które już stoi na swoim miejscu, nie rusza.
function ulozDzieci(rodzic, dzieci) {
  for (const e of [...rodzic.children]) if (!dzieci.includes(e)) e.remove();
  dzieci.forEach((e, i) => { if (rodzic.children[i] !== e) rodzic.insertBefore(e, rodzic.children[i] ?? null); });
}

// Przenosi nową treść do stojącego już elementu `details`: w `summary` tylko zmienione napisy, pod nim tylko
// zmienione elementy.
function odswiezSzczegoly(stary, nowy) {
  const [nazwa, ...tresc] = stary.children;
  const [nowaNazwa, ...nowaTresc] = nowy.children;
  const napisy = nazwa.children.length > 0 ? [...nazwa.children] : [nazwa];
  const noweNapisy = nowaNazwa.children.length > 0 ? [...nowaNazwa.children] : [nowaNazwa];
  napisy.forEach((e, i) => { if (e.textContent !== noweNapisy[i].textContent) e.textContent = noweNapisy[i].textContent; });
  ulozDzieci(stary, [nazwa, ...nowaTresc.map((e, i) => (tresc[i]?.isEqualNode(e) ? tresc[i] : e))]);
}

function pokazPodglad() {
  // pomiary_N.csv -> odczyt pliku (do pokazania) i nazwa pliku z listy, z którego powstał.
  const odczyty = new Map();
  const zrodlo = new Map();
  if (zestaw.tryb === "ogolny") {
    for (const p of zestaw.przyjete) {
      odczyty.set(p.nazwa, p);
      zrodlo.set(p.nazwa, pliki[p.indeks]?.nazwa ?? "");
    }
  } else {
    for (const p of wynik.pliki.filter((x) => x.nazwa)) {
      odczyty.set(p.nazwa, p);
      zrodlo.set(p.nazwa, pliki[zestaw.tauron.indeksy[p.indeks]]?.nazwa ?? "");
    }
  }
  const dekoder = new TextDecoder();
  const czesci = [
    komunikat("", t("podglad_wstep")),
    komunikat("", t(wynik.zgoda ? "podglad_zgoda_tak" : "podglad_zgoda_nie")),
    el("ul", { klasa: "lista-zip" }, ...wynik.zawartosc.map((z) => el("li", {},
      el("details", { klasa: "plik-zip", "data-plik": z.nazwa },
        el("summary", {}, el("span", { klasa: "mono", tekst: z.nazwa }), el("span", { klasa: "opis-pliku", tekst: opisPlikuZip(z.nazwa, zrodlo) })),
        ...trescPliku(z, odczyty.get(z.nazwa), dekoder))))),
  ];
  if ((wynik.miesiace ?? []).length > 0) {
    czesci.push(el("details", { klasa: "miesiace", "data-plik": "miesiace" },
      el("summary", { tekst: t("podglad_miesiace_tytul") }),
      tabela(
        [t("podglad_miesiac"), t("podglad_pobrana"), t("podglad_oddana")],
        wynik.miesiace.map((m) => [`${TEKSTY.miesiace_mianownik[m.miesiac - 1]} ${m.rok}`, kwhDoWyswietlenia(m.poborWh), kwhDoWyswietlenia(m.oddanieWh)]),
        ["", "liczba", "liczba"],
      ),
      // Sumy są po zbilansowaniu, więc przy pliku sprzed zbilansowania nie dodają się z jego wierszy.
      ...((wynik.pliki ?? []).some((p) => p.przedBilansem) ? [el("p", { klasa: "drobny", tekst: t("podglad_miesiace_przed") })] : [])));
  }
  const kontener = $("#podglad");
  const stare = new Map($$("#podglad details[data-plik]").map((d) => [d.dataset.plik, d]));
  // Stojący element z nową treścią albo, gdy takiego nie ma, nowy.
  const zostaw = (nowy) => {
    const stary = stare.get(nowy.dataset.plik);
    if (!stary) return nowy;
    odswiezSzczegoly(stary, nowy);
    return stary;
  };
  const staraLista = $(".lista-zip", kontener);
  ulozDzieci(kontener, czesci.map((czesc, i) => {
    if (czesc.tagName === "DETAILS") return zostaw(czesc);
    if (czesc.tagName === "UL" && staraLista) {
      ulozDzieci(staraLista, [...czesc.children].map((li) => {
        const szczegoly = zostaw(li.firstElementChild);
        return szczegoly === li.firstElementChild ? li : szczegoly.parentElement;
      }));
      return staraLista;
    }
    return kontener.children[i]?.isEqualNode(czesc) ? kontener.children[i] : czesc;
  }));
}

// Plik JSON odczytany z gotowych bajtów zawartości ZIP-a; null, gdy go tam nie ma.
function plikJsonZgloszenia(nazwa) {
  const z = wynik?.zawartosc.find((x) => x.nazwa === nazwa);
  return z ? JSON.parse(new TextDecoder().decode(z.bajty)) : null;
}

// „Twoje odpowiedzi” nad listą plików. Powstają z plików JSON odczytanych z gotowych bajtów zawartości ZIP-a
// (lib/podsumowanie.js), a nie z pól formularza. Wartości trafiają na stronę tylko jako tekst. „Popraw” otwiera
// krok, z którego pochodzi część; niczego nie czyści. Bez zmiany treści nie jest rysowane od nowa: wyjście z pola
// (na przykład z uwag) przelicza zgłoszenie między naciśnięciem a puszczeniem przycisku myszy, a wymieniony
// w tym czasie przycisk nie dostałby kliknięcia.
let narysowanePodsumowanie = null;
function pokazPodsumowanie() {
  const faktury = plikJsonZgloszenia("faktury.json");
  const czesci = podsumowanie(TEKSTY, {
    zgloszenie: plikJsonZgloszenia("zgloszenie.json"), faktury, instalacja: plikJsonZgloszenia("instalacja.json"), bezRaportu: Boolean(wynik?.bezRaportu),
  });
  const wstep = kluczWstepu(faktury);
  const tresc = JSON.stringify([wstep, czesci]);
  if (tresc === narysowanePodsumowanie) return;
  narysowanePodsumowanie = tresc;
  const elementy = czesci.map((c) => {
    const popraw = el("button", { type: "button", klasa: "przycisk-tekstowy", "aria-label": t("podsumowanie_popraw_opis", { czesc: c.tytul }), "data-popraw": String(c.krok), tekst: t("podsumowanie_popraw") });
    popraw.addEventListener("click", () => pokazKrok(c.krok));
    return el("section", { klasa: "podsumowanie-czesc" },
      el("div", { klasa: "podsumowanie-glowa" }, el("h3", { tekst: c.tytul }), popraw),
      el("dl", {}, ...c.wiersze.flatMap((w) => [el("dt", { tekst: w.etykieta }), el("dd", { klasa: w.brak ? "brak" : "", tekst: w.wartosc })])));
  });
  $("#podsumowanie").replaceChildren(...(czesci.length > 0
    ? [el("h2", { tekst: t("podsumowanie_tytul") }), el("p", { tekst: t(wstep) }), ...elementy]
    : []));
}

// Blokada z pól wpisanych ręcznie (bezpiecznik plików JSON).
const BLOKADA_POL = "blad_bezpiecznik_formularz";

// Tekst o brakujących polach obowiązkowych, ten sam pod polami, po „Dalej” i w kroku 6.
function tekstBrakow(pola) {
  return t(kluczBrakow(Boolean(wynik?.bezRaportu)), { pola: nazwyBrakow(pola) });
}

// Nazwy brakujących pól obowiązkowych do tekstu faktura_brak_obowiazkowych (pola_nazwy), po przecinku.
const nazwyBrakow = (pola) => brakiDoKomunikatu(pola, $("#p-okres-inny").checked).map((p) => TEKSTY.pola_nazwy[p] ?? p).join(", ");

// Nazwa pola do komunikatów (pola_nazwy).
function nazwyPol(bledy) {
  const pola = [...new Set(bledy.map((b) => b.pole.replace(/\[.*$/, "")))];
  return [...new Set(pola.map((p) => TEKSTY.pola_nazwy[p] ?? p))];
}

// --- Kreator ---------------------------------------------------------------------------------

const sekcjaKroku = (n) => $(`section[data-krok="${n}"]`);
const komunikatKroku = (n) => $(".kreator-komunikat", sekcjaKroku(n));

// Widoczny jest jeden krok. Po przejściu strona przewija się na górę, a nagłówek kroku dostaje
// fokus (bez fokusu tylko przy otwarciu strony). Wejście na krok 6 zawsze otwiera widok wysyłki,
// nigdy ekranu po wysłaniu (ten ma własny fokus, pokazWyslane). Wejście na krok 5 przygotowuje ZIP.
function pokazKrok(n, { fokus = true } = {}) {
  aktualnyKrok = n;
  // Powrót z ekranu wiadomości bez pliku: znów nagłówek kreatora z paskiem i przyciskami.
  ekran = "kreator";
  pokaz($("#ekran-wiadomosc"), false);
  pokaz($("#pasek"), true);
  for (const s of $$("section.krok")) pokaz(s, s.dataset.krok === String(n));
  for (const k of $$(".kreator-komunikat")) pokaz(k, false);
  if (n === KROKI) widok6 = "wysylka";
  $("#kreator-krok").textContent = t("kreator_krok", { n, m: KROKI });
  $$("#pasek span").forEach((odcinek, i) => odcinek.classList.toggle("zrobiony", i < n));
  pokaz($("#kreator-wstecz"), n > 1 && widok6 !== "wyslane");
  pokaz($("#kreator-dalej"), n < KROKI);
  ustawBlokadeOdczytu();
  // Lata w listach miesiąca i roku oraz lista okresów produkcji z dzisiejszej daty; zmiana wyboru okresu
  // produkcji (przełom roku) przelicza zgłoszenie.
  if (n === 2 || n === 4) odswiezLata();
  if (n === 4 && zbudujListeOkresuProdukcji()) przelicz();
  if (n === 4) pokazPodpowiedzOkresu();
  if (n >= 5) zbudujZip();
  pokazRozmiar();
  pokazWysylke();
  if (fokus) {
    window.scrollTo(0, 0);
    $("h1", sekcjaKroku(n)).focus({ preventScroll: true });
  }
}

// Pole formularza, w którym jest błąd: element z komunikatem błędu leży bezpośrednio w nim.
function kontenerPola(pole) {
  const b = kontenerBledu(pole);
  return b ? b.parentElement : null;
}

// Pozycje listy `lista` ({ pole, … }, nazwy pól jak w błędach pól), których pole leży w kroku `n`,
// z kontenerem pola, w kolejności na stronie. Pole bez kontenera na stronie pomija.
function wKroku(n, lista) {
  const sekcja = sekcjaKroku(n);
  return wKolejnosci(lista
    .map((b) => ({ ...b, kontener: kontenerPola(b.pole) }))
    .filter((b) => b.kontener && sekcja.contains(b.kontener)));
}

function wKolejnosci(lista) {
  return [...lista].sort((a, b) => (a.kontener === b.kontener ? 0 : a.kontener.compareDocumentPosition(b.kontener) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}

const widoczne = (e) => !e.disabled && e.getClientRects().length > 0;

// Element, który dostaje fokus przy błędzie: konkretne pole ceny w strefie albo część opłaty, gdy
// moduł je wskazuje, w pozostałych przypadkach pierwsze widoczne pole w kontenerze. Pole
// w zwiniętej części (opłaty stałe) najpierw ją rozwija. Błąd całego pola ceny (format jednej
// ceny, liczba stref) wskazuje pierwsze puste pole ceny, a gdy pustego nie ma, pierwsze pole
// ceny: przełącznik jednej ceny i cen w strefach przy taryfie „inna” stoi w tym samym polu
// przed polami cen i nie jest błędny.
function poleDoFokusu({ pole, kontener }) {
  const zwiniete = kontener.closest("details");
  if (zwiniete && !zwiniete.open) zwiniete.open = true;
  if (pole === "cena_energii_netto_zl_kwh") {
    const ceny = $$("#cena-pola input").filter(widoczne);
    const cena = ceny.find((e) => !e.value.trim()) ?? ceny[0];
    if (cena) return cena;
  }
  // Miesiąc faktury przy „inny miesiąc”: błąd dotyczy dwóch list (miesiąc bieżący albo tylko jedna
  // część), a lista z pliku stoi w polu przed nimi i nie jest błędna.
  if (pole === "okres_miesiac" && miesiaceZPliku.length > 0 && wybranoInny()) return $('[data-miesiac="okres_miesiac"] [data-czesc="miesiac"]');
  const strefa = /^cena_energii_netto_zl_kwh\[(\d+)\]$/.exec(pole);
  const czesc = /\.(nazwa|kwota_zl_mies)$/.exec(pole);
  const wskazane = strefa ? $(`#p-cena-${strefa[1]}`) : czesc ? $(`[data-czesc="${czesc[1] === "nazwa" ? "nazwa" : "kwota"}"]`, kontener) : null;
  if (wskazane) return wskazane;
  return $$("input, select", kontener).find(widoczne) ?? kontener;
}

// Tekst blokady z plików taki sam jak pod listą plików.
function tekstBlokady(b) {
  return tekstKodu(b.kod, { ...(b.wiersz !== undefined && { wiersz: b.wiersz }), ...(b.znacznik && { data: znacznikPolski(b.znacznik) }) });
}

// Pole, w którym stoi fokus przy braku: daty okresu faktury są widoczne tylko po zaznaczeniu „inny okres”,
// a bez tego okres wybiera się z list miesiąca (okres_miesiac).
const kontenerBraku = (pole) => ((pole === "okres_od" || pole === "okres_do") && !$("#p-okres-inny").checked ? "okres_miesiac" : pole);

// Co zatrzymuje „Dalej” w kroku `n`: null albo { tekst, fokus }.
// - krok 1: co najmniej jeden przyjęty plik, brak blokad plików, w trybie Taurona i przy układzie z importem
//   w silniku co najmniej jeden pełny miesiąc (bez niego nie sprawdzimy obliczeń), przy układzie z importem oba
//   kierunki energii (jedenKierunekEnergii), a w trybie ogólnym wybrany
//   operator (plik o nieznanym układzie), co najmniej dwie pozostawione kolumny w każdym pliku i opis plików,
//   który mieści się w zgłoszeniu;
// - kroki 2–4: błąd w polu tego kroku (format, miesiąc bieżący, niepełny miesiąc, za duża moc przed
//   rozbudową, grupa taryfowa niezgodna ze strefami w pliku) albo pole tego kroku, które wywołało blokadę
//   bezpiecznika plików JSON (tekst blokady). Pole blokady, którego nie ma w żadnym kroku, nie zatrzymuje:
//   blokada stoi wtedy w kroku 6. W krokach 2 i 3 zatrzymuje też brak pola obowiązkowego z faktury, które leży
//   w tym kroku (brakiKroku), w każdym trybie; fokus idzie na pierwsze takie pole. Krok 2 zatrzymuje też system
//   opustów przy 1–5 pełnych miesiącach danych (wynik.opustyZaKrotko), z fokusem na pytaniu o system rozliczenia;
// - krok 5: uwagi dłuższe niż limit i, w trybie ogólnym przy pliku o nieznanym układzie, brak potwierdzenia
//   klienta; zgoda jest nieobowiązkowa.
function bladKroku(n) {
  if (n === 1) {
    const komunikat = komunikatKroku(1);
    if (!wynik) return { tekst: t(kluczBleduNieznanego()), fokus: komunikat };
    const blokady = wynik.blokady.filter((b) => b.kod !== BLOKADA_POL);
    if (blokady.length > 0) return { tekst: [...new Set(blokady.map(tekstBlokady))].join(" "), fokus: komunikat };
    if (!jestPrzyjetyPlik()) return { tekst: t("kreator_pliki_brak"), fokus: komunikat };
    // Bez pełnego miesiąca nie ma na czym sprawdzić obliczeń: ten sam tekst co w zakresie.
    if (bezPelnegoMiesiaca(zestaw, wynik.zakres)) return { tekst: t("zakres_brak"), fokus: komunikat };
    // Plik układu z importem z jednym kierunkiem energii: raportu z niego nie będzie, tekst jak w opisie zakresu.
    if (jedenKierunekEnergii(zestaw)) return { tekst: t("ogolny_zakres_kierunek"), fokus: komunikat };
    // Zatrzymania trybu ogólnego (za mało kolumn, brak operatora, za duży opis plików); potwierdzenie
    // klienta należy do kroku 5.
    const zatrzymania = (wynik.zatrzymania ?? []).filter((z) => z !== "ogolny_potwierdzenie_brak");
    // Brak operatora: fokus na liście operatora, inaczej na komunikacie.
    if (zatrzymania.length > 0) return { tekst: zatrzymania.map((z) => t(z)).join(" "), fokus: zatrzymania.includes("ogolny_operator_brak") && $("#operator-pliku") ? $("#operator-pliku") : komunikat };
    return null;
  }
  if (n === 5) {
    const brakPotwierdzenia = wynik?.tryb === "ogolny" && wynik.wymagaPotwierdzenia && !$("#p-potwierdzenie").checked;
    const zaDlugie = Boolean(wynik?.bledyPol.some((b) => b.pole === "komentarz"));
    if (!brakPotwierdzenia && !zaDlugie) return null;
    const teksty = [...(brakPotwierdzenia ? [t("ogolny_potwierdzenie_brak")] : []), ...(zaDlugie ? [t("komentarz_za_dlugi")] : [])];
    return { tekst: teksty.join(" "), fokus: brakPotwierdzenia ? $("#p-potwierdzenie") : $("#p-komentarz") };
  }
  if (n >= 2 && n <= 4) {
    // Opusty przy 1–5 pełnych miesiącach: w opustach nie ma danych z faktury do porównania, a raport potrzebuje co
    // najmniej 6 miesięcy. Przy opustach pola kroku 2 poza systemem rozliczenia nie są czytane, więc nic ich nie zasłania.
    if (n === 2 && wynik?.opustyZaKrotko) return { tekst: tekstOpustowZaKrotko(), fokus: poleDoFokusu({ pole: "system_rozliczenia", kontener: kontenerPola("system_rozliczenia") }) };
    const bledne = wKroku(n, wynik?.bledyPol ?? []);
    const blokada = wKroku(n, (wynik?.polaBezpiecznika ?? []).map((pole) => ({ pole })));
    const brakujace = brakiKroku(wynik?.brakujace ?? [], n);
    const braki = wKroku(n, brakujace.map((pole) => ({ pole: kontenerBraku(pole) })));
    if (bledne.length === 0 && blokada.length === 0 && braki.length === 0) return null;
    const teksty = [];
    if (bledne.length > 0) teksty.push(t("kreator_popraw", { pola: nazwyPol(bledne).join(", ") }));
    if (blokada.length > 0) teksty.push(t(BLOKADA_POL));
    if (braki.length > 0) teksty.push(tekstBrakow(brakujace));
    return { tekst: teksty.join(" "), fokus: poleDoFokusu(wKolejnosci([...bledne, ...blokada, ...braki])[0]) };
  }
  return null;
}

function dalej() {
  if (czekaPrzeliczenie) przelicz();
  const blad = bladKroku(aktualnyKrok);
  if (blad) {
    const komunikat = komunikatKroku(aktualnyKrok);
    komunikat.textContent = blad.tekst;
    pokaz(komunikat, true);
    blad.fokus.focus();
    return;
  }
  pokazKrok(nastepnyKrok(aktualnyKrok, opusty()));
}

// „Wstecz” niczego nie sprawdza i niczego nie kasuje.
function wstecz() {
  pokazKrok(poprzedniKrok(aktualnyKrok, opusty()));
}

// Przy systemie opustów krok 3 (cena energii) nie ma pytań i jest pomijany; warunek jest sprawdzany
// przy każdym kliknięciu, więc po zmianie na net-billing krok 3 wraca z wpisanymi wartościami.
const opusty = () => wybrane("system_rozliczenia") === "opusty";

// Komunikat kreatora po zmianie danych: znika, gdy przyczyna zniknęła, inaczej ma aktualną treść.
function odswiezKomunikatKroku() {
  const komunikat = komunikatKroku(aktualnyKrok);
  if (!komunikat || komunikat.hidden) return;
  const blad = bladKroku(aktualnyKrok);
  if (blad) komunikat.textContent = blad.tekst;
  else pokaz(komunikat, false);
}

// Pytanie przeglądarki przed opuszczeniem strony: gdy są wczytane pliki, a zgłoszenie z aktualnymi
// danymi nie zostało wysłane ani zapisane.
function ostrzezPrzedWyjsciem(z) {
  z.preventDefault();
  // Starsze przeglądarki pytają tylko przy ustawionym returnValue.
  z.returnValue = true;
}

let ostrzezenieUstawione = false;
function ustawOstrzezenie() {
  const potrzebne = pliki.length > 0 && !oddane;
  if (potrzebne === ostrzezenieUstawione) return;
  ostrzezenieUstawione = potrzebne;
  if (potrzebne) window.addEventListener("beforeunload", ostrzezPrzedWyjsciem);
  else window.removeEventListener("beforeunload", ostrzezPrzedWyjsciem);
}

// --- ZIP -------------------------------------------------------------------------------------

// Zmiana danych: przygotowany ZIP już im nie odpowiada, a zapisany albo wysłany plik też nie.
function uniewaznijZip() {
  zip = null;
  budowanyDla = null;
  bladZipu = null;
  oddane = false;
  bladWysylki = null;
  ustawOstrzezenie();
}

// Kompresja jest asynchroniczna. Gotowy ZIP trafia do pamięci tylko wtedy, gdy dane się w tym
// czasie nie zmieniły (to samo zgłoszenie i żadna zmiana nie czeka na przeliczenie). Nieudana
// kompresja daje ZIP metodą 0 (zip.js); gdy i to się nie uda, obietnica jest odrzucona: krok 6
// pokazuje zip_blad, a następne wywołanie (wejście na krok 5 albo 6) próbuje od nowa.
let budowa = Promise.resolve(); // budowa ZIP-a w toku (wiadomość bez pliku czeka na nią przy wysyłce)
function zbudujZip() {
  if (!wynik?.moznaZapisac || zip?.wynik === wynik) return Promise.resolve();
  if (budowanyDla === wynik) return budowa;
  const budowany = wynik;
  budowanyDla = budowany;
  bladZipu = null;
  budowa = utworzZipZgloszenia(budowany).then((bajty) => {
    if (wynik !== budowany || czekaPrzeliczenie) return;
    zip = { wynik: budowany, bajty };
    budowanyDla = null;
    pokazRozmiar();
    pokazWysylke();
  }, (blad) => {
    // Błąd zostaje w konsoli przeglądarki (lokalnie, nic nie jest wysyłane).
    console.error(blad);
    if (budowanyDla !== budowany) return;
    budowanyDla = null;
    if (wynik !== budowany || czekaPrzeliczenie) return;
    bladZipu = budowany;
    pokazWysylke();
  });
  return budowa;
}

function aktualnyZip() {
  return zip && zip.wynik === wynik && !czekaPrzeliczenie ? zip : null;
}

// Rozmiar zgłoszenia pod podglądem, gdy ZIP jest gotowy.
function pokazRozmiar() {
  const gotowy = aktualnyZip();
  const e = $("#podglad-rozmiar");
  e.textContent = gotowy ? t("podglad_rozmiar", { rozmiar: rozmiarDoWyswietlenia(gotowy.bajty.length) }) : "";
  pokaz(e, Boolean(gotowy));
}

// --- Krok 6: wysyłka, droga zapasowa, ekran po wysłaniu ----------------------------------------

// Pola wysyłki w obu miejscach, z których strona wysyła: krok 6 kreatora i ekran wiadomości bez pliku.
const POLA_WYSYLKI = {
  kreator: { adres: "#p-adres", blad: "#adres-blad", czekanie: "#wysylka-czekanie" },
  wiadomosc: { adres: "#w-adres", blad: "#w-adres-blad", czekanie: "#w-czekanie" },
};

function pokazWysylke() {
  if (ekran === "wiadomosc") {
    pokazWysylkeWiadomosci();
    return;
  }
  const gotowy = aktualnyZip();
  const zaDuzy = Boolean(gotowy) && zipZaDuzy(gotowy.bajty.length);

  // Powód, dla którego nie ma ZIP-a do zapisu i wysyłki.
  const powod = $("#zapis-powod");
  let tresc = "";
  if (!wynik) tresc = t("zapis_blokada");
  else if (wynik.powod === "brak_plikow") tresc = t("zapis_brak_plikow");
  // Przy blokadzie z pól komunikat o polach stoi tutaj, także gdy pliki mają własną blokadę (ta
  // jest wtedy opisana pod listą plików).
  else if (wynik.powod === "blokada" && wynik.blokady.some((b) => b.kod === BLOKADA_POL)) tresc = t(BLOKADA_POL);
  else if (wynik.powod === "blokada") tresc = t("zapis_blokada");
  else if (wynik.powod === "bledy_pol" && wynik.bledyPol.some((b) => b.pole === "komentarz")) tresc = t("komentarz_za_dlugi");
  else if (wynik.powod === "bledy_pol") tresc = t("zapis_popraw", { pola: nazwyPol(wynik.bledyPol).join(", ") });
  // Bez pełnego miesiąca, z jednym kierunkiem energii, z opustami przy krótkich danych albo bez pól obowiązkowych
  // z faktury: te same teksty co w „Dalej” w krokach 1, 2 i 3.
  else if (wynik.powod === "brak_zakresu") tresc = t("zakres_brak");
  else if (wynik.powod === "brak_kierunku") tresc = t("ogolny_zakres_kierunek");
  else if (wynik.powod === "opusty_za_krotko") tresc = tekstOpustowZaKrotko();
  else if (wynik.powod === "brak_danych") tresc = tekstBrakow(wynik.brakujace);
  // Tryb ogólny: za mało kolumn, brak operatora, za duży opis plików albo brak potwierdzenia klienta.
  else if (wynik.powod === "zatrzymanie") tresc = t(wynik.zatrzymania.find((z) => z !== "ogolny_potwierdzenie_brak") ?? "zapis_blokada");
  else if (wynik.powod === "brak_potwierdzenia") tresc = t("ogolny_potwierdzenie_brak");
  else if (bladZipu === wynik) tresc = t("zip_blad");
  powod.textContent = tresc;
  pokaz(powod, Boolean(tresc) && widok6 !== "wyslane");

  pokaz($("#wysylka-tytul"), widok6 !== "wyslane");
  pokaz($("#widok-wysylka"), widok6 === "wysylka");
  pokaz($("#widok-zapasowa"), widok6 === "zapasowa" || (widok6 === "wysylka" && !WYSYLKA_DOSTEPNA));
  pokaz($("#widok-wyslane"), widok6 === "wyslane");
  // Bez wysyłki przez stronę: zamiast pola adresu i przycisku tekst wysylka_niedostepna, a pod nim
  // od razu droga zapasowa (bez powrotu do wysyłki).
  pokaz($("#wysylka-formularz"), WYSYLKA_DOSTEPNA);
  pokaz($("#wysylka-niedostepna"), !WYSYLKA_DOSTEPNA);
  pokaz($("#zapasowa-pokaz"), WYSYLKA_DOSTEPNA);
  pokaz($("#zapasowa-wroc"), WYSYLKA_DOSTEPNA);
  // Po wysłaniu bez przycisków kreatora: ekran ma własny przycisk.
  pokaz($("#kreator-przyciski"), !(aktualnyKrok === KROKI && widok6 === "wyslane"));

  const przycisk = $("#wyslij");
  przycisk.textContent = t(wysylkaTrwa ? "wysylka_trwa" : "wysylka_przycisk");
  przycisk.disabled = !gotowy || zaDuzy || wysylkaTrwa;
  // Za duży ZIP: przycisk nieaktywny, tekst o zapisie pliku, droga zapasowa pod spodem.
  const klucz = zaDuzy ? "wysylka_za_duzy" : bladWysylki;
  const komunikat = $("#wysylka-komunikat");
  komunikat.textContent = klucz ? t(klucz) : "";
  pokaz(komunikat, Boolean(klucz));
  $("#zapisz").disabled = !gotowy;
  // W trakcie wysyłki dane zgłoszenia zostają takie, jakie wysłano.
  $("#kreator-wstecz").disabled = wysylkaTrwa;
}

// Komunikat po nieudanej wysyłce znika, gdy klient zmienia adres albo znów wybiera przycisk
// wysyłki: nie stoi obok tekstu o błędnym adresie i nie opisuje próby, która jeszcze się nie
// odbyła.
function schowajBladWysylki() {
  if (!bladWysylki) return;
  bladWysylki = null;
  pokazWysylke();
}

// Linia pod przyciskiem wysyłki: po 5 s bez odpowiedzi liczba sekund do końca limitu czasu,
// odświeżana co sekundę. null chowa linię.
function pokazCzekanie(sekundy) {
  const e = $(POLA_WYSYLKI[ekran].czekanie);
  e.textContent = sekundy === null ? "" : t("wysylka_czekanie", { sekundy });
  pokaz(e, sekundy !== null);
}

function pokazBladAdresu(widoczny) {
  const { adres, blad } = POLA_WYSYLKI[ekran];
  pokaz($(blad), widoczny);
  if (widoczny) $(adres).setAttribute("aria-invalid", "true");
  else $(adres).removeAttribute("aria-invalid");
}

function pokazZapasowa() {
  widok6 = "zapasowa";
  pokazWysylke();
  $("#zapasowa-tytul").focus();
}

function wrocZZapasowej() {
  widok6 = "wysylka";
  pokazWysylke();
  $("#wysylka-tytul").focus();
}

// Z ekranu po wysłaniu z powrotem do kroku 6 z wpisanym adresem: ponowna wysyłka tego samego
// zgłoszenia z poprawionym adresem (obowiązuje ostatnie).
function wrocDoWysylki() {
  widok6 = "wysylka";
  $("#kreator-krok").textContent = t("kreator_krok", { n: KROKI, m: KROKI });
  pokaz($("#kreator-wstecz"), true);
  pokazWysylke();
  $("#p-adres").focus();
}

// Ekran po wysłaniu: zgłoszenie Taurona i zgłoszenie z układem, który silnik czyta sam, dostają te same teksty;
// przy pliku o nieznanym układzie (zestawNieznanegoUkladu) klient dowie się później, czy raport powstanie.
// Zgłoszenie „bez raportu” (od 1 do 5 pełnych miesięcy, wyslane.bezRaportu) ma własne teksty. Stan bierze z wyniku,
// z którego powstał wysłany ZIP (`wyslane`), a nie z bieżącego `wynik`: gdy żądanie trwało, klient mógł zmienić dane,
// a ekran ma opisywać to, co wysłano.
function pokazWyslane(wyslane) {
  widok6 = "wyslane";
  const ogolny = zestawNieznanegoUkladu(zestaw);
  const klucz = wyslane.bezRaportu
    ? (wyslanePotwierdzenie ? "wyslane_potwierdzenie_bez_raportu" : "wyslane_bez_potwierdzenia_bez_raportu")
    : wyslanePotwierdzenie ? (ogolny ? "wyslane_potwierdzenie_ogolny" : "wyslane_potwierdzenie") : (ogolny ? "wyslane_bez_potwierdzenia_ogolny" : "wyslane_bez_potwierdzenia");
  const [przed, po] = TEKSTY[klucz].split("{adres}");
  $("#wyslane-potwierdzenie").replaceChildren(przed, el("strong", { klasa: "adres", tekst: wyslanyAdres }), po);
  // Nad paskiem postępu zamiast numeru kroku napis „Gotowe”.
  $("#kreator-krok").textContent = t("kreator_gotowe");
  pokaz($("#kreator-wstecz"), false);
  pokazWysylke();
  window.scrollTo(0, 0);
  $("#wyslane-tytul").focus({ preventScroll: true });
}

// Wysyłka: najpierw sprawdzenie, czy wysyłka przez stronę jest tu dostępna (ukrycie pola
// i przycisku nie jest jedynym zabezpieczeniem), potem zniknięcie komunikatu poprzedniej próby,
// potem adres sprawdzony przed żądaniem (zły adres: tekst przy polu, bez żądania), potem jedno
// żądanie z gotowym ZIP-em, z limitem czasu i odliczaniem pod przyciskiem. Przed żądaniem nie ma
// czekania na kompresję (wiadomość bez pliku czeka na swój maleńki ZIP, gdy jeszcze się buduje).
// Odpowiedź zamienia na tekst moduł wysylka.js. To samo wywołanie wysyła
// zgłoszenie z kroku 6 i wiadomość bez pliku (ekran „wiadomosc”); wiadomość ma własny numer.
async function wyslij() {
  if (!wysylkaDostepna(location.protocol, location.hostname)) return;
  schowajBladWysylki();
  if (czekaPrzeliczenie) przelicz();
  const wiadomosc = ekran === "wiadomosc";
  bezPotwierdzenia = null;
  let gotowy = aktualnyZip();
  // Wiadomość jest maleńka: gdy jej ZIP jeszcze się buduje (klient kliknął tuż po ostatnim znaku),
  // wysyłka czeka na niego zamiast pominąć kliknięcie. ZIP zgłoszenia z kroku 6 jest gotowy od kroku 5.
  if (!gotowy && wiadomosc && wynik?.moznaZapisac) {
    await zbudujZip();
    gotowy = aktualnyZip();
  }
  // Pusta wiadomość nie ma ZIP-a: klient dostaje tekst przy polu, a nie nieaktywny przycisk.
  if (wiadomosc && wynik?.bledyPol.length > 0) {
    pustaWiadomosc = true;
    przelicz();
    $("#w-komentarz").focus();
    return;
  }
  const adres = sprawdzAdres($(POLA_WYSYLKI[ekran].adres).value);
  if (!adres.ok) {
    pokazBladAdresu(true);
    $(POLA_WYSYLKI[ekran].adres).focus();
    return;
  }
  if (!gotowy || zipZaDuzy(gotowy.bajty.length) || wysylkaTrwa) return;
  pokazBladAdresu(false);
  wysylkaTrwa = true;
  bladWysylki = null;
  pokazWysylke();
  const kontroler = new AbortController();
  const limit = setTimeout(() => kontroler.abort(), CZAS_WYSYLKI_MS);
  const poczatek = performance.now();
  const odliczanie = setInterval(() => pokazCzekanie(sekundyCzekania(performance.now() - poczatek)), 1000);
  let odpowiedz = null;
  try {
    const o = await fetch("/zgloszenie/", {
      method: "POST",
      body: gotowy.bajty,
      headers: { "Content-Type": "application/zip", "X-Numer": numerZgloszenia(), "X-Adres": adres.adres },
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      signal: kontroler.signal,
    });
    odpowiedz = { status: o.status, json: await o.json().catch(() => null) };
  } catch {
    // Brak odpowiedzi: błąd sieci, przekroczony czas albo przekierowanie.
    odpowiedz = null;
  } finally {
    clearTimeout(limit);
    clearInterval(odliczanie);
    pokazCzekanie(null);
  }
  wysylkaTrwa = false;
  const w = wiadomosc ? wynikWysylkiKomentarza(odpowiedz) : wynikWysylki(odpowiedz);
  if (w.wyslane) {
    wyslanyAdres = adres.adres;
    wyslanePotwierdzenie = w.potwierdzenie;
    oddane = true;
    ustawOstrzezenie();
    if (wiadomosc && w.potwierdzenie) {
      kluczWyslanejWiadomosci = w.klucz;
      pokazWyslaneWiadomosc();
    } else if (wiadomosc) {
      // 200 bez potwierdzenia: ekran zostaje przy formularzu z tekstem nad nim; ponowna wysyłka (po
      // poprawie adresu) dostaje nowy numer.
      numerWiadomosci = losowyNumer();
      przelicz();
      bezPotwierdzenia = t(w.klucz, { adres: adres.adres });
      pokazWysylke();
      $("#w-bez-potwierdzenia").focus();
    } else pokazWyslane(gotowy.wynik);
    return;
  }
  // Każda próba wysłania wiadomości ma nowy numer; ZIP z nowym numerem powstaje od razu.
  if (wiadomosc) {
    numerWiadomosci = losowyNumer();
    przelicz();
  }
  if (w.przyPolu) {
    pokazBladAdresu(true);
    pokazWysylke();
    $(POLA_WYSYLKI[ekran].adres).focus();
  } else {
    bladWysylki = w.klucz;
    pokazWysylke();
  }
}

// --- Droga zapasowa: zapis i wiadomość -------------------------------------------------------

// Krok 2: „Napisz nową wiadomość” to odnośnik do wiadomości, aktywny dopiero po zapisie. Bez
// adresu (przed zapisem i po każdej zmianie danych) odnośnik nie ma href, ma aria-disabled i opis
// mailto_najpierw_zapisz, widoczny wtedy pod nim.
function ustawWiadomosc(mailto) {
  const m = $("#mailto");
  if (mailto) {
    m.setAttribute("href", mailto);
    m.removeAttribute("aria-disabled");
    m.removeAttribute("aria-describedby");
  } else {
    m.removeAttribute("href");
    m.setAttribute("aria-disabled", "true");
    m.setAttribute("aria-describedby", "mailto-najpierw-zapisz");
  }
  pokaz($("#mailto-najpierw-zapisz"), !mailto);
}

// Potwierdzenie zapisu, komunikat po zapisie i aktywna wiadomość dotyczą zapisanego ZIP-a; po
// zmianie danych przestają mu odpowiadać, więc znikają, a wiadomość znów czeka na zapis.
function schowajPotwierdzenieZapisu() {
  pokaz($("#zapis-gotowe"), false);
  pokaz($("#zapis-ponownie"), false);
  pokaz($("#po-zapisie"), false);
  ustawWiadomosc(null);
}

// Każde przeliczenie unieważnia ZIP i potwierdzenie zapisu. Na krokach 5 i 6 ZIP powstaje od razu
// od nowa.
function przelicz() {
  if (ekran === "wiadomosc") {
    przeliczWiadomosc();
    return;
  }
  clearTimeout(odlozone);
  czekaPrzeliczenie = false;
  ustawTrybStrony();
  warunki();
  schowajPotwierdzenieZapisu();
  uniewaznijZip();
  try {
    if (bladZestawu) throw new Error("zestaw niedostepny");
    wynik = zlozZgloszenieDoWyslania({
      zestaw,
      formularz: zbierzFormularz(),
      numer: NUMER,
      utworzono: dzisiaj(),
      komentarz: $("#p-komentarz").value,
      potwierdzenie: $("#p-potwierdzenie").checked,
    });
    // Po błędzie logiki lista plików i blokady są narysowane od nowa.
    if (bladLogiki) {
      bladLogiki = false;
      pokazPliki();
    }
    // Okres produkcji spoza listy (strona została otwarta przez przełom roku, a lista jest liczona przy
    // wejściu do kroku 4): lista liczy się od nowej daty, więc wartość spoza niej nie zostaje w polu.
    // Błąd zostaje w tym wyniku i jest pokazany przy polu; kolejne przeliczenie liczy już od pustego wyboru.
    if (bladWyboruOkresuProdukcji(wynik)) zbudujListeOkresuProdukcji();
    pokazZakres();
    pokazPola();
    pokazPodsumowanie();
    pokazPodglad();
    pokazLicznik($("#p-komentarz"), $("#komentarz-licznik"));
  } catch (blad) {
    // Błąd zostaje w konsoli przeglądarki (lokalnie, nic nie jest wysyłane), żeby dało się go
    // znaleźć; komunikaty modułów nie zawierają danych z plików.
    console.error(blad);
    pokazBladLogiki();
  }
  ustawTekstyBezRaportu();
  pokazPodpowiedzOkresu();
  ustawBlokadeOdczytu();
  odswiezKomunikatKroku();
  if (aktualnyKrok >= 5) zbudujZip();
  pokazRozmiar();
  pokazWysylke();
}

// Wyjątek z logiki nie unieruchamia strony: zapis i wysyłka są zablokowane z ogólnym komunikatem,
// a każda kolejna zmiana pola albo listy plików liczy wszystko od nowa.
let bladLogiki = false;
function pokazBladLogiki() {
  wynik = null;
  bladLogiki = true;
  $("#podsumowanie").replaceChildren();
  narysowanePodsumowanie = null;
  $("#podglad").replaceChildren();
  $("#blokady").replaceChildren(komunikat("blad", t(kluczBleduNieznanego())));
  schowajPotwierdzenieZapisu();
}

// Brzmienie elementów, które zależy od stanu zgłoszenia, wybiera ta jedna pętla. Trzy brzmienia, każdy element ma jedno:
// - „bez raportu” (od 1 do 5 pełnych miesięcy w trybie Taurona albo przy układzie z importem w silniku): wstęp kroku 4,
//   zdanie przy zgodzie i pomoc pola adresu zamieniają brzmienie (data-tekst-bez-raportu), a ramka na górze kroku 5 jest
//   widoczna;
// - plik o nieznanym układzie (zestawNieznanegoUkladu, bez względu na liczbę miesięcy): uwaga o opustach pod pytaniem
//   o rozliczenie, pomoc pod listą miesięcy, zdanie przy zgodzie i pomoc pola adresu nie obiecują raportu
//   (data-tekst-nieznany), wstęp kroku 4 zostaje podstawowy, a ramka jest schowana;
// - podstawowe: tryb Taurona i układy z importem od 6 miesięcy, a także brak plików.
// Pomoc pod listą miesięcy ma to samo krótkie brzmienie także przy odpowiedzi „net-billing, nie wiem, która cena”
// (data-tekst-system-nie-wiem), bo raport nie pokaże wtedy kwot.
// Stany „bez raportu” i nieznanego układu się wykluczają (przy nieznanym układzie nie ma stanu zakresu). Stan „bez
// raportu” liczy wynik zgłoszenia (bezRaportu), a nieznany układ zestaw; oba przy każdym przeliczeniu od nowa, więc
// teksty idą za zmianą plików w obie strony. Bez wyniku (błąd logiki) „bez raportu” wraca do tekstów podstawowych.
function ustawTekstyBezRaportu() {
  const bezRaportu = Boolean(wynik?.bezRaportu);
  const nieznany = zestawNieznanegoUkladu(zestaw);
  const systemNieWiem = wybrane("system_rozliczenia") === "nie_wiem";
  for (const e of $$("[data-tekst-bez-raportu], [data-tekst-nieznany]")) {
    e.textContent = TEKSTY[(bezRaportu && e.dataset.tekstBezRaportu) || (nieznany && e.dataset.tekstNieznany) || (systemNieWiem && e.dataset.tekstSystemNieWiem) || e.dataset.tekst];
  }
  if (wynik?.opustyWstepny) $('[data-tekst="faktura_opusty"]').textContent = t("faktura_opusty_wstepny");
  ustawTekstyZmianyGrupy(bezRaportu);
  pokaz($("#sprawdzenie-bez-raportu"), bezRaportu);
  for (const e of $$("[data-z-raportem]")) pokaz(e, !bezRaportu);
  // Podpowiedzi pól kroku 4. Produkcja: bez raportu i przy wyniku wstępnym raport jej nie używa (tylko przy 12 pełnych
  // miesiącach), a przy pliku o nieznanym układzie pomoc nie obiecuje szacunku; system rozliczenia tego nie zmienia.
  // Moc: bez raportu schowana; w opustach zdanie o energii do odebrania, także przy wyniku wstępnym, bo bilans liczy się
  // z tym samym współczynnikiem; w net-billingu przy wyniku wstępnym schowana, bo raport nie ocenia magazynu. Cena
  // z oferty: schowana bez raportu, przy wyniku wstępnym i w opustach, gdzie raport jej nie używa.
  const krotko = bezRaportu || Boolean(wynik?.wynikWstepny);
  const opusty = wybrane("system_rozliczenia") === "opusty";
  $("#produkcja-pomoc").textContent = t(krotko ? "instalacja_produkcja_pomoc_niepotrzebna" : nieznany ? "instalacja_produkcja_pomoc_krotko" : "instalacja_produkcja_pomoc");
  $("#moc-pomoc").textContent = t(opusty ? "instalacja_moc_pomoc_opusty" : "instalacja_moc_pomoc");
  // Czytnik ekranu czyta opis z aria-describedby także wtedy, gdy element jest schowany, więc razem z podpowiedzią
  // znika powiązanie.
  for (const [pole, id, schowana] of [["#p-moc_pv_kwp", "moc-pomoc", bezRaportu || (krotko && !opusty)], ["#p-oferta_magazyn_cena_brutto_zl", "oferta-cena-pomoc", krotko || opusty]]) {
    pokaz($(`#${id}`), !schowana);
    if (schowana) $(pole).removeAttribute("aria-describedby");
    else $(pole).setAttribute("aria-describedby", id);
  }
}

// Teksty po zmianie grupy (lib/zmiana-grupy.js). Wywoływane po pętli brzmień, przy każdym przeliczeniu: pomoc pod
// listą miesięcy i tekst pod opustami wracają z niej do zwykłego brzmienia, a ramka kroku 5 ma je ustawiane tutaj.
function ustawTekstyZmianyGrupy(bezRaportu) {
  const zmiana = wynik?.zmianaGrupy ?? null;
  const wstawki = zmiana ? wstawkiZmianyGrupy(zmiana.wstawki) : null;
  if (zmiana) {
    $("#faktura-miesiac-pomoc").textContent = t(kluczPomocyMiesiecy(zmiana, bezRaportu), { zmiana: miesiacTekst(zmiana.miesiac) });
  }
  // Tekst o wyniku: w opustach w miejscu zwykłego tekstu o opustach (zwykły obiecuje to, co zmieniłby magazyn, a przy
  // tak krótkim okresie raport magazynu nie ocenia), inaczej pod pytaniem o grupę.
  const opusty = wybrane("system_rozliczenia") === "opusty";
  if (zmiana && opusty) $('[data-tekst="faktura_opusty"]').textContent = t(zmiana.klucz, wstawki);
  $("#sprawdzenie-bez-raportu").textContent = t(zmiana?.stan === "od_zmiany" ? "sprawdzenie_bez_raportu_zmiana_grupy" : "sprawdzenie_bez_raportu");
  const tresc = zmiana?.klucz && !opusty ? t(zmiana.klucz, wstawki) : "";
  $("#taryfa-zmiana-grupy").textContent = tresc;
  pokaz($("#taryfa-zmiana-grupy"), Boolean(tresc));
}

// Zmiana pola przelicza zgłoszenie po 250 ms, ale ZIP i potwierdzenie zapisu tracą ważność od
// razu: nie odpowiadają już danym na stronie. Adres e-mail nie należy do zgłoszenia.
function przeliczPozniej(z) {
  if (z?.target?.matches?.("#p-adres, #w-adres")) return;
  // Licznik znaków uwag nadąża od razu, przeliczenie zgłoszenia po chwili.
  if (z?.target?.id === "p-komentarz") pokazLicznik($("#p-komentarz"), $("#komentarz-licznik"));
  if (z?.target?.id === "w-komentarz") pokazLicznik($("#w-komentarz"), $("#w-komentarz-licznik"));
  clearTimeout(odlozone);
  czekaPrzeliczenie = true;
  uniewaznijZip();
  pokazRozmiar();
  pokazWysylke();
  schowajPotwierdzenieZapisu();
  odlozone = setTimeout(przelicz, 250);
}

// „Inny okres” po wybranym miesiącu: puste pola dat dostają pierwszy i ostatni dzień tego
// miesiąca. Wpisanych dat nie zmienia; bez pełnego wyboru miesiąca i roku nic nie robi.
function wpiszDatyZMiesiaca() {
  const od = $("#p-okres_od");
  const doDnia = $("#p-okres_do");
  const okres = okresMiesiaca(wartoscMiesiacaFaktury());
  if (!okres || od.value || doDnia.value) return;
  od.value = okres.od;
  doDnia.value = okres.do;
}

// Liczba wpisana od przecinka („,3”) po wyjściu z pola dostaje zero na początku („0,3”); klient
// widzi poprawioną wartość. Moduły dalej przyjmują tylko pełny zapis. Pola cen przyjmują też minus
// („-,5” -> „-0,5”): przy cenie stałej wpis dostaje zero i dopiero potem błąd ujemnej ceny, zamiast błędu formatu.
function uzupelnijZero(pole) {
  const z = zeroPrzedPrzecinkiem(pole.value, { minus: pole.matches("#p-cena, [data-strefa]") });
  if (z !== pole.value) pole.value = z;
}

// Cena po wyjściu z pola: poprawna wartość w postaci z co najmniej dwoma miejscami i przecinkiem
// („1” -> „1,00”, przy cenie dynamicznej „− 0,3” -> „-0,30”); błędna zostaje tak, jak ją wpisano, przy
// niej stoi komunikat.
function uzupelnijCene(pole) {
  const c = czytajCene(pole.value, { dynamiczna: wybrane("rodzaj_ceny") === "dynamiczna" });
  if (c.ok) pole.value = c.wartosc.replace(".", ",");
}

// Zmiana pola (zdarzenie change, u pól tekstowych po wyjściu z pola): reakcje zależne od pola,
// potem przeliczenie od razu. Wybór plików i adres e-mail mają własną obsługę.
function zmianaPola(z) {
  const pole = z.target;
  if (pole.id === "wybor-plikow" || pole.id === "p-adres" || pole.id === "w-adres") return;
  if (AKCJE_PLIKU.has(pole.dataset.akcja)) {
    obsluzAkcjePliku(pole);
    return;
  }
  // Przed rysowaniem pól ceny, bo ich znaczenie zależy od sprzedawcy i rodzaju ceny.
  if (["rodzaj_ceny", "sprzedawca"].includes(pole.name)) zmienStanCeny();
  if (pole.id === "p-okres-inny" && pole.checked) wpiszDatyZMiesiaca();
  // Pole ceny dynamicznej ma inputmode „text” (minus na klawiaturze iOS), a zero przed przecinkiem dostaje jak pola z „decimal”.
  if (pole.matches('input[inputmode="decimal"], #p-cena')) uzupelnijZero(pole);
  if (pole.matches("#p-cena, [data-strefa]")) uzupelnijCene(pole);
  if (["taryfa", "cena_tryb", "rodzaj_ceny", "sprzedawca"].includes(pole.name)) zbudujPolaCen();
  przelicz();
}

// Zapis z gotowego ZIP-a, bez czekania na kompresję. Zmiana czekająca na przeliczenie unieważnia
// ZIP, więc wtedy nic nie jest zapisywane.
function zapisz() {
  if (czekaPrzeliczenie) przelicz();
  const gotowy = aktualnyZip();
  if (!gotowy) return;
  // Pytanie przed opuszczeniem strony zdjęte przed kliknięciem odnośnika z plikiem: przeglądarka
  // może potraktować pobranie jak opuszczenie strony.
  oddane = true;
  ustawOstrzezenie();
  const adres = URL.createObjectURL(new Blob([gotowy.bajty], { type: "application/zip" }));
  const a = el("a", { href: adres, download: gotowy.wynik.nazwaZip });
  document.body.append(a);
  a.click();
  a.remove();
  // Adres pliku musi chwilę żyć, zwłaszcza w Safari na iOS.
  setTimeout(() => URL.revokeObjectURL(adres), 60000);

  if (poprzedniZapis && !rowneBajty(poprzedniZapis, gotowy.bajty)) zapisanoRozne = true;
  poprzedniZapis = gotowy.bajty;
  $("#zapis-gotowe").textContent = t("zapis_gotowe", { plik: wynik.nazwaZip });
  pokaz($("#zapis-gotowe"), true);
  pokaz($("#zapis-ponownie"), zapisanoRozne);

  // Adres w tekście po zapisie i „Napisz nową wiadomość” prowadzą do tej samej wiadomości.
  const mailto = odnosnikMailto(t("mailto_temat", { numer: NUMER }), t("mailto_tresc", { plik: wynik.nazwaZip }));
  const [przed, po] = t("po_zapisie", { plik: wynik.nazwaZip }).split(ADRES);
  $("#po-zapisie").replaceChildren(...(po === undefined ? [przed] : [przed, el("a", { href: mailto, tekst: ADRES }), po]));
  pokaz($("#po-zapisie"), true);
  ustawWiadomosc(mailto);
}

function rowneBajty(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// --- Tryb ogólny: teksty zależne od trybu, decyzje klienta ------------------------------------

// Licznik znaków uwag: liczba znaków po normalizacji (tak je liczy limit) i limit, same liczby.
function pokazLicznik(pole, licznik) {
  licznik.textContent = t("komentarz_licznik", { n: przygotujKomentarz(pole.value).dlugosc });
}

// Rysunek faktury pokazuje fakturę Tauron Sprzedaż, więc jest widoczny w trybie Taurona i w trybie ogólnym przy
// operatorze Tauron Dystrybucja, ale tylko gdy sprzedawca nie jest wybrany albo jest nim Tauron Sprzedaż: faktura
// Pstryka, PGE Obrotu, Enei i innych sprzedawców wygląda inaczej, a podpowiedzi przy polach opisują ją słowami.
// Wybór sprzedawcy jest czytany przy każdym przeliczeniu (przelicz wywołuje ustawTrybStrony), więc rysunek, numery
// pól i teksty bez odsyłacza do rysunku idą za wyborem w obie strony. Sam warunek jest w rysunekFakturyWidoczny.
function rysunekWidoczny() {
  return rysunekFakturyWidoczny({ tryb: zestaw.tryb, operator: zestaw.operator, sprzedawca: wybrane("sprzedawca") });
}

// Teksty i elementy, które zależą od trybu zgłoszenia albo od widoczności rysunku faktury. Od trybu:
// brzmienia z końcówką _ogolny (data-tekst-ogolny), zdanie o plikach w kroku 6 i blok „co dalej” z potwierdzeniem
// klienta w kroku 5. Ten blok jest tylko przy pliku o nieznanym układzie (zestawNieznanegoUkladu): zgłoszenie
// Taurona i zgłoszenie z układem z importem w silniku nie ma czego obiecywać ani potwierdzać.
// Od widoczności rysunku: sam rysunek, numery pól w krokach 2 i 3 (te same co na rysunku)
// oraz podpowiedzi, które odsyłają do numerów na rysunku (data-tekst-bez-rysunku: brzmienie _ogolny, gdy rysunku
// nie ma). Brzmienie elementu wybiera jedna pętla i jedna funkcja (kluczBrzmienia): wstęp faktury i pomoc o
// systemie rozliczenia mają oba atrybuty i biorą brzmienie _ogolny, gdy tryb jest ogólny ALBO rysunku nie ma.
// Przy Pstryku wstęp faktury bierze brzmienie _pstryk (data-tekst-pstryk), w każdym trybie, a przy systemie opustów
// brzmienie _opusty (data-tekst-opusty), przed pozostałymi.
function ustawTrybStrony() {
  const ogolny = zestaw.tryb === "ogolny";
  const bezRysunku = !rysunekWidoczny();
  const pstryk = wybrane("sprzedawca") === "pstryk";
  const opusty = wybrane("system_rozliczenia") === "opusty";
  for (const e of $$("[data-tekst-ogolny], [data-tekst-bez-rysunku]")) e.textContent = TEKSTY[kluczBrzmienia(e.dataset, { ogolny, bezRysunku, pstryk, opusty })];
  $("#wysylka-co").replaceChildren(...zdanieZNumerem(ogolny ? "wysylka_co_ogolny" : "wysylka_co"));
  pokaz($("#ogolny-potwierdzenie-blok"), zestawNieznanegoUkladu(zestaw));
  // Pole potwierdzenia tylko przy pliku o nieznanym układzie: pliki układów rozpoznanych mają stałe kolumny
  // i klient nie ma czego potwierdzać (pliki układów z importem w silniku nie mają też tekstu ogolny_co_dalej).
  pokaz($("#ogolny-potwierdzenie-pole"), ogolny && zestaw.uklad === "nieznany");
  // Rysunek jest w krokach 2 i 3 i ma w obu ten sam warunek; numery pól idą za nim.
  for (const r of $$("details.rysunek-pokaz")) pokaz(r, !bezRysunku);
  for (const n of $$(".nr")) pokaz(n, !bezRysunku);
  // Podpowiedzi o grupach i nazwach stref tylko w trybie ogólnym; w trybie Taurona krok 3 wygląda jak
  // dotąd (operator to zawsze Tauron Dystrybucja, a jego strefy znamy z faktury na rysunku).
  pokaz($("#taryfa-inna-pomoc"), ogolny);
  pokaz($("#taryfa-przedplata-pomoc"), ogolny && operatorFormularza === "enea_operator");
  const wskazowka = ogolny ? kluczWskazowkiStref(kluczNazwStref(operatorFormularza, wybrane("taryfa")), wyborStref().liczba) : null;
  pokaz($("#strefy-nazwy-pomoc"), wskazowka === "strefy_nazwy_pomoc");
  pokaz($("#strefy-nazwy-pomoc-3"), wskazowka === "strefy_nazwy_pomoc_3");
}

// Zmiana w liście kolumn kroku 1: pole wyboru kolumny (albo grupy), rola, jednostka i operator.
// Zmienia stan pliku (zmienKolumny, zmienRole, zmienJednostke) albo operatora, składa zestaw od nowa
// i przywraca fokus na polu, które klient zmienił (lista jest rysowana od nowa).
const AKCJE_PLIKU = new Set(["kolumna", "rola", "jednostka", "operator"]);
function obsluzAkcjePliku(pole) {
  // Pola są w czasie odczytu nieaktywne; zdarzenie, które mimo to dotarło, nie zmienia zestawu.
  if (czytanie) return;
  const akcja = pole.dataset.akcja;
  if (akcja === "operator") {
    operatorKlienta = pole.value;
    przeliczPliki();
  } else {
    const indeksy = (pole.dataset.indeksy ?? "").split(",").filter((i) => i !== "").map(liczbaZCyfr);
    zmienStanPliku(liczbaZCyfr(pole.dataset.plik), (stan) => {
      if (akcja === "kolumna") return zmienKolumny(stan, indeksy, { zostaje: pole.checked });
      if (akcja === "rola") return zmienRole(stan, indeksy, pole.value);
      return zmienJednostke(stan, pole.value);
    });
  }
  przelicz();
  $(`[data-fokus="${pole.dataset.fokus}"]`)?.focus();
}

// --- Wiadomość bez pliku -----------------------------------------------------------------------

// Opis układu prób dodania pliku (odciskPliku, po jednym): bajty każdego pliku albo, dla pliku większego niż limit
// odczytu, tylko jego początek i rozmiar. Liczony przy wejściu na ekran, gdy lista prób się zmieniła.
async function przygotujOpisPlikow() {
  const sygnatura = sygnaturaProb();
  if (opisPlikow?.sygnatura === sygnatura) return;
  // Pliki są czytane i opisywane po jednym: w pamięci jest naraz najwyżej jeden plik, nie wszystkie.
  const wpisy = [];
  for (const { plik } of [...probowane]) {
    const rozmiar = plik.size;
    let bajty;
    try {
      bajty = new Uint8Array(await (rozmiar > LIMIT_BAJTOW ? plik.slice(0, 65536) : plik).arrayBuffer());
    } catch {
      bajty = new Uint8Array(0);
    }
    wpisy.push(await odciskPliku(bajty, rozmiar));
  }
  // Liczenie bywa długie (duży plik, arkusz rozpakowywany strumieniem). Jeśli w tym czasie lista prób się
  // zmieniła, a nowsze liczenie już zapisało swój wynik, starszy wynik go nie nadpisuje.
  if (sygnatura === sygnaturaProb()) opisPlikow = { sygnatura, wpisy };
}

// Lista ostatnich prób dodania pliku jako tekst: opis układu jest gotowy, gdy ma tę samą sygnaturę.
const sygnaturaProb = () => probowane.map((p) => p.id).join(",");
// Opis układu gotowy do pokazania i do zgody: policzony dla aktualnej listy prób i niepusty.
const opisGotowy = () => opisPlikow !== null && opisPlikow.sygnatura === sygnaturaProb() && opisPlikow.wpisy.length > 0;

// Zgłoszenie z samą wiadomością: operator (nieobowiązkowy), wiadomość, opis układu pliku (tylko za
// zgodą klienta, z pokazaniem dokładnej treści) i adres e-mail. Opis, który mieści się w zgłoszeniu,
// pokazuje zOpisem.odcisk (z najstarszych plików odpadło tyle, ile trzeba).
function przeliczWiadomosc() {
  clearTimeout(odlozone);
  czekaPrzeliczenie = false;
  uniewaznijZip();
  const maOpis = opisGotowy();
  const zloz = (opis) => zlozZgloszenieKomentarz({
    komentarz: $("#w-komentarz").value,
    operator: $("#w-operator").value,
    odcisk: opis,
    numer: numerWiadomosci,
    utworzono: dzisiaj(),
  });
  try {
    const zOpisem = maOpis ? zloz(opisPlikow.wpisy) : null;
    // Zgoda na opis układu jest aktywna dopiero, gdy opis jest gotowy do pokazania i da się go wysłać
    // (zgłoszenie z nim nie ma blokady); bez tego pole jest nieaktywne i odznaczone.
    const zgoda = $("#w-odcisk");
    const mozna = Boolean(zOpisem) && zOpisem.blokady.length === 0;
    if (!mozna) zgoda.checked = false;
    zgoda.disabled = !mozna;
    wynik = zgoda.checked ? zOpisem : zloz(undefined);
    pokazStanWiadomosci(zOpisem);
  } catch (blad) {
    // Wyjątek: pokazWysylkeWiadomosci pokazuje komentarz_blad i nie pozwala wysłać.
    console.error(blad);
    wynik = null;
  }
  zbudujZip();
  pokazWysylke();
}

function pokazStanWiadomosci(zOpisem) {
  pokazLicznik($("#w-komentarz"), $("#w-komentarz-licznik"));
  // Pusta wiadomość dostaje komunikat dopiero po próbie wysłania; za długą widać od razu.
  const blad = wynik.bledyPol.find((b) => b.pole === "komentarz");
  const tekstBledu = blad && (blad.kod !== "komentarz_tylko_pusty" || pustaWiadomosc) ? t(blad.kod) : "";
  const komunikatBledu = $("#w-komentarz-blad");
  komunikatBledu.textContent = tekstBledu;
  pokaz(komunikatBledu, tekstBledu !== "");
  if (tekstBledu) $("#w-komentarz").setAttribute("aria-invalid", "true");
  else $("#w-komentarz").removeAttribute("aria-invalid");
  // Opis układu plików tylko wtedy, gdy klient w tej sesji próbował dodać plik.
  pokaz($("#wiadomosc-odcisk"), probowane.length > 0);
  $("#w-odcisk-tresc").textContent = zOpisem?.odcisk ? doJson(zOpisem.odcisk) : "";
}

// Stan ekranu wiadomości: formularz, komunikat po nieudanej próbie, przycisk. Pusta wiadomość nie ma
// ZIP-a, ale przycisk zostaje aktywny, żeby klient zobaczył, czego brakuje; nieaktywny jest w trakcie
// wysyłki i do chwili, gdy gotowa wiadomość czeka na ZIP. Bez wysyłki przez stronę zamiast pól jest
// tekst komentarz_niedostepny.
function pokazWysylkeWiadomosci() {
  const gotowy = aktualnyZip();
  const wyslana = widok6 === "wyslane";
  pokaz($("#wiadomosc-formularz"), !wyslana);
  pokaz($("#wiadomosc-wyslane"), wyslana);
  pokaz($("#wiadomosc-niedostepna"), !WYSYLKA_DOSTEPNA);
  pokaz($("#wiadomosc-wstep"), WYSYLKA_DOSTEPNA);
  pokaz($("#wiadomosc-pola"), WYSYLKA_DOSTEPNA);
  pokaz($("#w-wyslij"), WYSYLKA_DOSTEPNA);
  const przycisk = $("#w-wyslij");
  przycisk.textContent = t(wysylkaTrwa ? "wysylka_trwa" : "komentarz_tylko_przycisk");
  przycisk.disabled = wysylkaTrwa || !wynik || (wynik.moznaZapisac && !gotowy);
  // Bez powodu pokazanego klientowi wiadomość nie zostaje niewysłana po cichu: wyjątek przy składaniu
  // i nieudana budowa ZIP-a dają komentarz_blad.
  const klucz = bladWysylki ?? (!wynik || bladZipu === wynik ? "komentarz_blad" : null);
  const komunikat = $("#w-komunikat");
  komunikat.textContent = klucz ? t(klucz) : "";
  pokaz(komunikat, Boolean(klucz));
  // 200 bez potwierdzenia: formularz zostaje, nad nim tekst (pola zostają, ponowna wysyłka ma nowy numer).
  const bez = $("#w-bez-potwierdzenia");
  bez.textContent = bezPotwierdzenia ?? "";
  pokaz(bez, bezPotwierdzenia !== null && !wyslana);
  $("#w-wroc").disabled = wysylkaTrwa;
  // Zdanie o tym, co trafi do nas, wspomina opis układu pliku tylko wtedy, gdy pole zgody na niego da się zaznaczyć
  // (jest widoczne i aktywne).
  const opisDoWyboru = probowane.length > 0 && !$("#w-odcisk").disabled;
  $("#wiadomosc-co").textContent = t(opisDoWyboru ? "komentarz_tylko_co_opis" : "komentarz_tylko_co");
}

// Wejście na ekran wiadomości z kroku 1 (przycisk pod wyborem plików albo pod tekstem odrzucenia).
// Niczego nie kasuje: lista plików i decyzje klienta zostają. Numer wiadomości jest nowy przy każdym
// wejściu (i przy każdej próbie wysłania).
async function pokazWiadomosc() {
  ekran = "wiadomosc";
  widok6 = "wysylka";
  pustaWiadomosc = false;
  bezPotwierdzenia = null;
  numerWiadomosci = losowyNumer();
  // Przy każdym wejściu zgoda na opis układu jest odznaczona i nieaktywna, dopóki opis nie jest gotowy.
  $("#w-odcisk").checked = false;
  $("#w-odcisk").disabled = true;
  for (const s of $$("section.krok")) pokaz(s, false);
  pokaz($("#ekran-wiadomosc"), true);
  pokaz($("#pasek"), false);
  pokaz($("#kreator-przyciski"), false);
  $("#kreator-krok").textContent = "";
  for (const k of $$(".kreator-komunikat")) pokaz(k, false);
  przeliczWiadomosc();
  window.scrollTo(0, 0);
  $("#wiadomosc-tytul").focus({ preventScroll: true });
  await przygotujOpisPlikow();
  // Opis jest gotowy po chwili (arkusz jest rozpakowywany strumieniem); wiadomość składa się od nowa.
  if (ekran === "wiadomosc") przeliczWiadomosc();
}

// „Wróć do dodawania pliku”: z powrotem do kroku 1, niczego nie kasuje.
function wrocDoPlikow() {
  pokazKrok(1);
  przelicz();
}

function pokazWyslaneWiadomosc() {
  widok6 = "wyslane";
  const [przed, po] = TEKSTY[kluczWyslanejWiadomosci].split("{adres}");
  $("#w-wyslane-potwierdzenie").replaceChildren(przed, el("strong", { klasa: "adres", tekst: wyslanyAdres }), po);
  $("#w-wyslane-numer").textContent = numerWiadomosci;
  pokazWysylke();
  window.scrollTo(0, 0);
  $("#w-wyslane-tytul").focus({ preventScroll: true });
}

// --- Start -----------------------------------------------------------------------------------

function start() {
  wstawTeksty();
  zbudujOpcje();
  $('[data-miesiac="okres_miesiac"]').replaceWith(listyMiesiacaIRoku("okres_miesiac", ROK_FAKTURY_OD));
  $('[data-miesiac="magazyn_od"]').replaceWith(listyMiesiacaIRoku("magazyn_od"));
  // Lista miesięcy z pliku ma nazwę z pustej pozycji; legenda pola jest nazwą grupy, więc nie powtarzamy jej w liście.
  $("#p-okres-lista").setAttribute("aria-label", t("faktura_miesiac_wybierz"));
  zbudujListeOkresuProdukcji();
  zbudujZmiany();
  dodajOplate();
  // Operator w wiadomości bez pliku: ta sama lista co w kroku 1, bez wartości wybranej z góry.
  $("#w-operator").replaceChildren(el("option", { value: "" }), ...OPERATORZY.map((o) => el("option", { value: o, tekst: TEKSTY.opcje_operator[o] })));
  przeliczPliki();

  $("#wybor-plikow").addEventListener("change", async (z) => {
    const lista = [...z.target.files];
    z.target.value = "";
    await dodajPliki(lista);
  });
  const main = $("main");
  main.addEventListener("input", przeliczPozniej);
  main.addEventListener("change", zmianaPola);
  $("#dodaj-strefe").addEventListener("click", () => {
    strefInnej = Math.min(4, strefInnej + 1);
    zbudujPolaCen();
    przelicz();
  });
  $("#dodaj-oplate").addEventListener("click", () => {
    dodajOplate();
    przelicz();
  });
  $("#kreator-dalej").addEventListener("click", dalej);
  $("#kreator-wstecz").addEventListener("click", wstecz);
  $("#zapisz").addEventListener("click", zapisz);
  // Jedno wysyłanie dla obu miejsc: krok 6 i ekran wiadomości bez pliku.
  for (const przycisk of [$("#wyslij"), $("#w-wyslij")]) przycisk.addEventListener("click", wyslij);
  $("#komentarz-tylko-pokaz").addEventListener("click", pokazWiadomosc);
  $("#w-wroc").addEventListener("click", wrocDoPlikow);
  $("#w-odcisk-pokaz").addEventListener("click", () => {
    const tresc = $("#w-odcisk-tresc");
    pokaz(tresc, tresc.hidden);
    $("#w-odcisk-pokaz").setAttribute("aria-expanded", String(!tresc.hidden));
  });
  $("#zapasowa-pokaz").addEventListener("click", pokazZapasowa);
  $("#zapasowa-wroc").addEventListener("click", wrocZZapasowej);
  // Adres e-mail: poprawianie chowa komunikat przy polu i komunikat po nieudanej wysyłce. Wysyłkę
  // zaczyna tylko przycisk; Enter w polu niczego nie wysyła (pole nie leży w formularzu HTML).
  for (const pole of [$("#p-adres"), $("#w-adres")]) {
    pole.addEventListener("input", () => {
      pokazBladAdresu(false);
      schowajBladWysylki();
    });
  }
  przelicz();
  pokazKrok(1, { fokus: false });
}

start();
