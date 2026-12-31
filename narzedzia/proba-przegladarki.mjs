#!/usr/bin/env node
// Próba narzędzia w prawdziwej przeglądarce (Chrome albo Chromium bez okna), sterowanej przez
// protokół DevTools, bez bibliotek. Pliki wejściowe powstają z generatora danych syntetycznych.
// Nie wchodzi do `node --test`: wymaga zainstalowanej przeglądarki. W CI biegnie jako osobne
// zadanie `proba-przegladarki` (Chrome z obrazu runnera, bez --no-sandbox); kod wyjścia inny
// niż 0 daje czerwone zadanie.
//
// Użycie:
//   node narzedzia/proba-przegladarki.mjs --chrome "/ścieżka/do/chrome" [--zostaw] [--blad-probny] [--tylko-ogolna] [--tylko-nowe] [--czesc kreator|ogolna] [--zrzuty-do katalog]
//   CHROME="/ścieżka/do/chrome" node narzedzia/proba-przegladarki.mjs
// macOS: /Applications/Google Chrome.app/Contents/MacOS/Google Chrome
//
// Sprawdza kreator w dwóch wariantach: zwykły ekran (1280 px) i telefon (390 px z emulacją ekranu
// dotykowego, pointer: coarse). W każdym: przejście przez sześć kroków, „Dalej” zatrzymane błędem
// w polu, brakiem pól obowiązkowych z faktury w krokach 2 i 3 (pole po polu, z fokusem na pierwszym brakującym) i brakiem
// pełnego miesiąca w kroku 1 (tryb Taurona, plik PGE i arkusz Enei), „Wstecz” bez utraty danych, rozmiar ZIP-a po
// kompresji, wysyłka z każdą odpowiedzią atrapy przyjmowania zgłoszeń (serwer z opcją zgłoszeń;
// odpowiedź wybiera część adresu przed „@”), droga zapasowa (zapis i wiadomość) i pytanie przed
// opuszczeniem strony (beforeunload); Enter w polu adresu niczego nie wysyła. Do tego: wysyłka
// niedostępna pod inną nazwą serwera niż 127.0.0.1 i localhost (także kliknięcie ukrytego przycisku
// nie wysyła żądania), ciało wysłanego żądania równe zapisanemu plikowi ZIP, podwójne kliknięcie
// „Wyślij zgłoszenie” z jednym żądaniem, ZIP ponad limit wysyłki (przeglądarka bez
// CompressionStream), nieudana kompresja (ZIP metodą 0) i nieudana budowa ZIP-a (zip_blad,
// ponowienie przy kolejnym wejściu na krok), formularz (opusty, ceny, okres, magazyn), blokady
// (także blokada z pól wpisanych ręcznie, która zatrzymuje „Dalej” w kroku z polem) i lista
// plików, zmiany z wersji 0.1.4 i 0.1.5 w obu wariantach. Także w obu wariantach: odliczanie pod
// przyciskiem wysyłki po 5 s bez odpowiedzi, znikanie komunikatu po nieudanej wysyłce przy
// zmianie adresu i przy kolejnym kliknięciu, zero przed liczbą wpisaną od przecinka, zdanie
// sprawdzenie_dalej na końcu kroku 5, uwaga o kolejności cen w strefach, fokus na polu ceny
// przy błędzie ceny w taryfie „inna” i miesiąc faktury z listy pełnych miesięcy z plików (wybór
// z listy i z dwóch list, zmiana listy plików po wyborze, plik bez pełnego miesiąca w trybie ogólnym bez importu; w trybie
// Taurona taki plik zatrzymuje „Dalej” już w kroku 1). Zgłoszenia „bez raportu”: od 1 do 5 pełnych miesięcy teksty „bez raportu”
// we wstępie kroku 4, w ramce i przy zgodzie w kroku 5, w pomocy pola adresu i na ekranie po wysłaniu (oba warianty potwierdzenia),
// od 12 miesięcy teksty zwykłe, zmiana tekstów po dodaniu i usunięciu pliku, braki z faktury w krokach 2 i 3 także w trybie ogólnym.
// Do tego sprawdzenia, które zastąpiły testy statyczne strony: struktura strony w DOM (kolejność
// i atrybuty pól, zdań i uwag, numery przy polach, „Co to znaczy?”, rozwijane części, ekran po
// wysłaniu), odczyt pliku w toku, zakres lat pól dat, zapis i wysyłka w tym samym zadaniu co
// kliknięcie, kolejność zdjęcia pytania przed opuszczeniem strony i pobrania pliku, wpisy w historii
// przeglądarki, stan wiadomości przed i po zapisie, zapis_ponownie po zmianie danych i to, że zmiana
// pola nie czyta plików z licznika od nowa.
// Tryb ogólny i wiadomość bez pliku (w obu wariantach, 1280 px i 390 px z dotykiem): plik PGE (dwanaście
// miesięcy, układ rozpoznany, grupa godzin jako jedna pozycja i jej rozwinięcie, usunięcie i przywrócenie
// kolumny, KodPP bez możliwości przywrócenia, tabela z początkiem pliku przewijana palcem we własnej
// ramce), arkusz XLSX z Enei (także z dwoma tabelami i nazwą arkusza z kodem HTML), „Pobierz dane”
// z eLicznika, plik o nieznanym układzie (operator, role, jednostka, za mało kolumn, zgloszenie.json
// z decyzjami klienta), potwierdzenie w kroku 5, pole uwag z licznikiem i limitem, komentarz.txt
// w podglądzie, krok 6 z każdą odpowiedzią atrapy (także 400 zly_zip, 403 i 415), a dla wiadomości bez
// pliku: pusta i za długa wiadomość, opis układu plików za zgodą klienta z pokazaniem treści, nowy numer
// przy każdej próbie, ZIP z dwoma plikami, „Wróć do dodawania pliku”, tekst zamiast pól pod inną nazwą
// serwera. Raz, w 1280 px: arkusz XLSX z częścią 40 MiB po rozpakowaniu przy rozmiarze w nagłówku 100
// bajtów (około 9 MB po spakowaniu), trzy razy: odczyt kończy się tekstem blad_za_duzy_ogolny bez awarii
// karty, z pomiarem stosu JS i RSS karty. Opcja --tylko-ogolna uruchamia tylko ten zestaw (praca nad
// tymi ekranami); pełna próba biegnie bez niej.
// Nowe pola kroków 3 i 4 i grupy taryfowe (w obu wariantach): rodzaj umowy tylko przy cenie stałej, roczna produkcja
// z okresem (lista okresów od dzisiejszej daty, błędy i „Dalej”), oferta na magazyn (schowana i niezapisywana po
// odpowiedzi „tak”), instalacja.json w wersji 3 i faktury.json w wersji 2 z nowymi kluczami w ZIP-ie wysłanym przez
// stronę, lista grup taryfowych i nazwy stref według operatora (Tauron, PGE, Enea, Energa, Stoen, „inny”), grupa
// po zmianie operatora wraca do pustego wyboru, a wpisane ceny zostają, Pstryk z ceną stałą z jednym polem ceny,
// opusty pomijają krok 3 („Krok 4 z 6”), rysunek faktury w krokach 2 i 3 niezależnie zwijany i bez powtórzonych
// identyfikatorów. Raz, w 1280 px: opis układu plików w wiadomości bez pliku, gdy starsze liczenie kończy się po
// nowszym. Opcja --tylko-nowe uruchamia tylko ten zestaw i sprawdzenie struktury strony (praca nad tymi ekranami),
// a --zrzuty-do kopiuje przed sprzątaniem zrzuty tego zestawu do podanego katalogu.
// Raport z eLicznika z sześcioma seriami (w obu wariantach): plik przyjęty „z uwagą” z tekstem o usuniętych
// seriach w kroku 1 i w podglądzie, zgloszenie.json z listą usuniętych serii, w wysłanym ZIP-ie pomiary jak dla pliku
// z samymi seriami „netto” i bez wierszy usuniętych serii.
// Raport z eLicznika tylko z energią przed zbilansowaniem (w obu wariantach): plik „Przyjęty” z informacją w kroku 1
// i w podglądzie, dopisek pod tabelą miesięcy, wiersze bez zmian w wysłanym ZIP-ie, energia bierna usunięta z uwagą,
// ten sam miesiąc w obu postaciach bez blokady, plik z mieszanymi seriami odrzucony, 320 px bez przewijania w poziomie.
// „Twoje odpowiedzi” w kroku 5 (oba warianty; tryb Taurona i w części „ogolna” plik PGE): wiersze z plików zgłoszenia,
// „Popraw” przy każdej części, nowa cena w podsumowaniu, faktury.json i wysłanym ZIP-ie, a w trybie Taurona także
// braki odpowiedzi i system opustów.
// Na końcu: karta ze stroną nie wysyła żadnego zapytania poza 127.0.0.1 i poza własne pliki oraz
// POST pod /zgloszenie/, nie pisze w konsoli błędów i nie zostawia niczego w przeglądarce.
//
// Czas i podział na dwa zadania CI: próba czeka na stan strony (czekajNaStan, spokoj, zdarzenia przeglądarki), nie na
// stałe przerwy. Zmierzone lokalnie przy obu częściach uruchomionych równolegle: „kreator” około 95 s, „ogolna” około
// 65 s; pełna próba bez --czesc biegnie po kolei, więc trwa dłużej. Część tego czasu próba zostawia celowo: odliczanie przy braku odpowiedzi na dwóch szerokościach,
// odpowiedzi „brak-odpowiedzi” z limitem skróconym do 2 s i przygotowanie plików wejściowych na starcie. To stałe czasy
// wybrane przez próbę, nie przez stronę: limit 2 s (podmiana `setTimeout`), limit 10 s w próbie odliczania
// (window.__probaLimitWysylki) i czas przygotowania plików (generator) ustawia próba; strona narzuca tylko 5 s do
// pierwszej linii odliczania.
// Opcja --czesc dzieli próbę na dwie części, każdą z końcowym sprawdzeniem
// sieci, konsoli i pamięci przeglądarki: „kreator” (strona, kreator, wysyłka, zapis, formularz, listy plików,
// zmiany z kolejnych wydań, czas przeliczenia) i „ogolna” (tryb ogólny, wiadomość bez pliku, nowe pola i grupy
// taryfowe, serie dodatkowe, wyścig liczenia opisu układu, bomba ZIP). Bez opcji biegnie wszystko, jedna po drugiej.
// Na końcu skrypt wypisuje liczbę sprawdzeń, czas próby i liczbę przekroczonych limitów czekania (dopisek, nie
// sprawdzenie; na zdrowej maszynie 0).
//
// Wszystko, co skrypt tworzy, leży w jednym katalogu tymczasowym (pliki wejściowe, profil
// przeglądarki, pobrany ZIP, zrzuty). Katalog jest usuwany, a przeglądarka i serwer zamykane
// zawsze: po próbie, po wyjątku, po przekroczeniu czasu i po Ctrl+C. Z opcją --zostaw katalog
// zostaje do obejrzenia. Opcja --blad-probny rzuca wyjątek w trakcie próby, żeby sprawdzić
// sprzątanie. Skrypt nie zakłada niczego poza tym katalogiem, ale sama przeglądarka może na
// Linuksie założyć własne pliki w katalogu domowym (na przykład ~/.pki); ich skrypt nie usuwa.
//
// Kod wyjścia: 0 wszystko w porządku, 1 co najmniej jedno sprawdzenie nie przeszło, 2 złe
// wywołanie, 3 próba przerwana wyjątkiem.

import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { utworzSerwer } from "./serwer.mjs";
import {
  generuj, generujElicznikDane, generujEneaPortal, generujPgeEbok, generujTabele, PPE_FIKCYJNE, PLATNICY_FIKCYJNI, SERIA_ODDANA, SERIA_ODDANIE, SERIA_POBRANA, SERIE_BIERNE, SERIE_DODATKOWE, ukladEneaPortal, ukladNieznany, zapiszXlsx,
} from "./generator.mjs";
import { czytajZip } from "../test/pomoc/czytnik-zip.mjs";
import { czesciZip, zbudujZip } from "../test/pomoc/zip-warianty.mjs";
import { TEKSTY } from "../app/teksty.js";
import { CZAS_WYSYLKI_MS } from "../app/lib/wysylka.js";
import { rozmiarDoWyswietlenia, tekst } from "../app/lib/odmiana.js";
import { ROK_MIN, ROK_MAKS } from "../app/lib/kalendarz.js";

const { values } = parseArgs({
  options: {
    chrome: { type: "string" }, zostaw: { type: "boolean", default: false }, "blad-probny": { type: "boolean", default: false }, "tylko-ogolna": { type: "boolean", default: false },
    "tylko-nowe": { type: "boolean", default: false }, "zrzuty-do": { type: "string" }, czesc: { type: "string" },
  },
});
const CZESC = values.czesc;
if (CZESC !== undefined && !["kreator", "ogolna"].includes(CZESC)) {
  process.stderr.write("proba-przegladarki: --czesc przyjmuje kreator albo ogolna\n");
  process.exit(2);
}
const CHROME = values.chrome ?? process.env.CHROME;
if (!CHROME) {
  process.stderr.write("proba-przegladarki: podaj ścieżkę przeglądarki (--chrome albo zmienna CHROME)\n");
  process.exit(2);
}

const CZAS_STARTU_MS = 20000;
const CZAS_POLECENIA_MS = 30000;
// Zegar przeliczenia po zdarzeniu `input` w stronie i jego czas w próbie (podmiana `setTimeout` niżej).
const ZEGAR_PRZELICZENIA_STRONY_MS = 250;
const ZEGAR_PRZELICZENIA_W_PROBIE_MS = 20;

// Stan do sprzątania. Każdy element może nie istnieć, jeśli próba przerwała się wcześniej.
let PRACA = null;
let serwer = null;
let chrome = null;
let ws = null;

// Zamyka przeglądarkę i czeka na jej wyjście, bo pisze do profilu jeszcze chwilę po sygnale.
// Nie czeka na zdarzenie, które już minęło; po 5 s dobija ją SIGKILL, po 10 s przestaje czekać.
function zakonczChrome(p) {
  if (!p || p.pid === undefined || p.exitCode !== null || p.signalCode !== null) return Promise.resolve();
  return new Promise((ok) => {
    const dobij = setTimeout(() => p.kill("SIGKILL"), 5000);
    const poddaj = setTimeout(ok, 10000);
    p.once("exit", () => {
      clearTimeout(dobij);
      clearTimeout(poddaj);
      ok();
    });
    p.kill();
  });
}

let posprzatane = false;
async function sprzataj() {
  if (posprzatane) return;
  posprzatane = true;
  try {
    ws?.close();
  } catch {
    // połączenie już zamknięte
  }
  await zakonczChrome(chrome);
  if (serwer) {
    serwer.closeAllConnections?.();
    await new Promise((ok) => serwer.close(() => ok()));
  }
  if (!PRACA) return;
  if (values["zrzuty-do"]) {
    mkdirSync(values["zrzuty-do"], { recursive: true });
    for (const nazwa of readdirSync(join(PRACA, "zrzuty")).filter((n) => ["-nowe-pola-", "-serie-", "-przed-bilansem-", "-stopka-", "-podsumowanie-", "-uwagi-", "-zapasowa-ai-", "-zmiana-grupy-", "-opusty-wstepny", "-brak-bez-raportu", "-wstep-opusty", "-krok4-krotko"].some((m) => n.includes(m)))) cpSync(join(PRACA, "zrzuty", nazwa), join(values["zrzuty-do"], nazwa));
  }
  if (values.zostaw) process.stdout.write(`Zrzuty i pliki: ${PRACA}\n`);
  else rmSync(PRACA, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

for (const sygnal of ["SIGINT", "SIGTERM"]) {
  process.once(sygnal, () => {
    process.stderr.write(`proba-przegladarki: przerwana (${sygnal}), sprzątam\n`);
    sprzataj().finally(() => process.exit(130));
  });
}

const wyniki = [];
const sprawdz = (opis, warunek, szczegoly = "") => wyniki.push(`${warunek ? "OK  " : "BŁĄD"} ${opis}${szczegoly ? ` (${szczegoly})` : ""}`);
// Czekania na stan strony, które skończyły się limitem zamiast spełnionym warunkiem: spokój strony po
// działaniu, załadowanie strony po przejściu i koniec zapisu pliku. Limity są długie, więc na zdrowej
// maszynie licznik zostaje na zerze; wynik trafia do podsumowania jako dopisek, nie jako sprawdzenie.
const przekroczenia = { "spokój strony": 0, "załadowanie strony": 0, "zapis pliku": 0 };

// Struktura strony w DOM: kolejność i atrybuty elementów, od których zależy to, co widzi klient
// i co czyta czytnik ekranu (kolejność pól i zdań, podpisy, opisy, numery przy polach, rozwijane
// części). Funkcja działa w karcie przeglądarki (wysyła ją `js`), więc nie używa niczego
// z Node'a; sprawdza także kroki schowane na starcie. Zwraca nazwy elementów, które nie
// pasują do wzoru.
function strukturaStrony() {
  const bledy = [];
  const q = (s, w = document) => w.querySelector(s);
  // Ciągły fragment dzieci rodzica pasuje do kolejnych selektorów (między nimi nic nie stoi).
  const ciag = (nazwa, rodzic, selektory) => {
    const dzieci = rodzic ? [...rodzic.children] : [];
    if (!dzieci.some((_, i) => selektory.every((s, j) => dzieci[i + j]?.matches(s)))) bledy.push(nazwa);
  };

  // Sześć kroków w main, każdy z nagłówkiem h1 dostępnym dla fokusu.
  const kroki = [...document.querySelectorAll("main > section.krok")].map((s) => `${s.dataset.krok}:${q(":scope > h1[tabindex='-1']", s)?.dataset.tekst}`).join(",");
  if (kroki !== "1:krok_pliki,2:krok_faktura,3:krok_cena,4:krok_dodatkowe,5:krok_sprawdzenie,6:krok_wysylka") bledy.push(`kroki: ${kroki}`);
  // Komunikat kreatora tuż pod nagłówkiem kroków 1–4, w krokach 5 i 6 go nie ma.
  for (const id of ["krok-pliki", "krok-faktura", "krok-cena", "krok-dodatkowe", "krok-sprawdzenie"]) {
    ciag(`komunikat kreatora w kroku ${id}`, q(`#${id}`), ["h1", "p.blad.kreator-komunikat[role='alert']"]);
  }
  if (q("#krok-wysylka .kreator-komunikat")) bledy.push("komunikat kreatora w kroku 6");

  // Krok 1: panel „Co zostaje u Ciebie…” w rozwijanej części.
  ciag("krok 1: wstęp i akapit o operatorze", q("#krok-pliki"), ["p.wstep[data-tekst='wstep_opis']", "p.drobny[data-tekst='wstep_operator']", "details.panel"]);
  ciag("krok 1: wybór pliku, instrukcja, pole pliku, przycisk, lista, blokady, zakres, odnośnik do wiadomości", q("#krok-pliki"),
    ["p[data-tekst='pliki_wybor']", "p#plik-instrukcja", "input#wybor-plikow[type='file'][multiple]", "label[for='wybor-plikow']", "ul#lista-plikow", "div#blokady", "div#zakres",
      "button#komentarz-tylko-pokaz[data-tekst='komentarz_tylko_pokaz']:last-child"]);
  // Krok 2: wstęp, rozwijany rysunek, pierwsze pole.
  ciag("krok 2: wstęp, rysunek, system rozliczenia", q("#krok-faktura"), ["p[data-tekst='faktura_wstep']", "details.rysunek-pokaz", "fieldset[data-pole='system_rozliczenia']"]);
  ciag("krok 2: rysunek rozwijany (napis, rysunek)", q("#krok-faktura details.rysunek-pokaz"), ["summary[data-tekst='faktura_rysunek_pokaz']", "figure.rysunek"]);
  // Okres faktury: lista z pliku, dwie listy, podpowiedź, błąd; potem daty i pole „inny okres”.
  ciag("okres: lista z pliku, dwie listy, podpowiedź, błąd", q("fieldset[data-pole='okres_miesiac']"), ["legend", "select#p-okres-lista", "div[data-miesiac='okres_miesiac']", "p#faktura-miesiac-pomoc", "p.blad"]);
  ciag("okres: pole miesiąca, daty, pole „inny okres”", q("#faktura-pola"), ["fieldset[data-pole='okres_miesiac']", "#okres-daty", "label.opcja:has(#p-okres-inny)"]);
  ciag("sprzedawca_nazwa: etykieta, pole, podpowiedź, uwaga, błąd", q("[data-pole='sprzedawca_nazwa']"), ["label[for='p-sprzedawca_nazwa']", "input#p-sprzedawca_nazwa", "p.podpowiedz", "p#sprzedawca-na-liscie.uwaga", "p.blad"]);
  ciag("taryfa: opcje, zdanie przy cenie stałej, podpowiedzi sprzedawców, podpowiedzi o grupie „inna” i o przedpłacie, tekst po zmianie grupy, błąd", q("[data-pole='taryfa']"),
    ["div.opcje", "p.podpowiedz[data-warunek='rodzaj_ceny=stala']", "p.podpowiedz[data-tekst='pstryk_taryfa'][data-warunek='sprzedawca=pstryk']", "p.podpowiedz[data-tekst='pge_taryfa'][data-warunek='sprzedawca=pge_obrot']", "p.podpowiedz[data-tekst='enea_taryfa'][data-warunek='sprzedawca=enea']", "p#taryfa-inna-pomoc.podpowiedz", "p#taryfa-przedplata-pomoc.podpowiedz", "p#taryfa-zmiana-grupy.uwaga", "p.blad"]);
  ciag("rodzaj ceny: legenda, pomoc, opcje, obwoluta z warunkiem sprzedawcy z uwagą o cenie stałej Pstryka (warunek rodzaju ceny), błąd", q("[data-pole='rodzaj_ceny']"),
    ["legend", "details.pomoc", "div.opcje", "div[data-warunek='sprzedawca=pstryk']:has(> p.uwaga[data-tekst='pstryk_cena_stala'][data-warunek='rodzaj_ceny=stala'])", "p.blad"]);
  ciag("taryfa: legenda z numerem i dwiema nazwami (zwykła, przy cenie dynamicznej)", q("[data-pole='taryfa'] > legend"),
    ["span.nr", "span[data-tekst='faktura_taryfa'][data-warunek='rodzaj_ceny!=dynamiczna']", "span[data-tekst='faktura_taryfa_dynamiczna'][data-warunek='rodzaj_ceny=dynamiczna']"]);
  // Cena: pola stref i zdanie pod nimi; uwagi pod polami cen.
  ciag("cena: pola stref, zdanie cena_strefy_jedna, zdanie o nazwach stref", q("[data-pole='cena_energii_netto_zl_kwh']"), ["#cena-pola", "#cena-strefy-jedna", "p#strefy-nazwy-pomoc.podpowiedz"]);
  ciag("cena: uwaga o nietypowej cenie, o kolejności cen, błąd", q("[data-pole='cena_energii_netto_zl_kwh']"), ["p#faktura-cena-nietypowa.uwaga", "p#faktura-ceny-kolejnosc.uwaga", "p.blad"]);
  // Krok 3: kontener z polami, uwaga o braku pól na końcu. Zdanie o opustach stoi tylko w kroku 2 (przy opustach
  // kreator pomija krok 3). W kontenerze rysunek faktury na górze, potem rodzaj ceny, rodzaj umowy i grupa taryfowa.
  ciag("krok 3: kontener pól z warunkiem, uwaga o brakujących polach", q("#krok-cena"), ["#cena-kontener[data-warunek='system_rozliczenia!=opusty']", "p#faktura-brak:last-child"]);
  ciag("krok 3: rysunek faktury, rodzaj ceny, rodzaj umowy (tylko przy cenie stałej), grupa taryfowa", q("#cena-kontener"),
    ["details.rysunek-pokaz", "fieldset[data-pole='rodzaj_ceny']", "fieldset[data-pole='rodzaj_umowy'][data-warunek='rodzaj_ceny=stala']", "fieldset[data-pole='taryfa']"]);
  ciag("krok 3: rysunek rozwijany (napis, rysunek)", q("#krok-cena details.rysunek-pokaz"), ["summary[data-tekst='faktura_rysunek_pokaz']", "figure.rysunek"]);
  ciag("rodzaj umowy: etykieta, opcje, podpowiedź, błąd", q("[data-pole='rodzaj_umowy']"), ["legend[data-tekst='faktura_rodzaj_umowy']", "div.opcje", "p.podpowiedz[data-tekst='pomoc_rodzaj_umowy']", "p.blad"]);
  if (q("#krok-cena [data-tekst='faktura_opusty']") || document.querySelectorAll("[data-tekst='faktura_opusty']").length !== 1) bledy.push("zdanie faktura_opusty tylko w kroku 2");
  // Dwa rysunki faktury (kroki 2 i 3) bez powtórzonych identyfikatorów i z opisem dla czytnika ekranu na obu.
  const identyfikatory = [...document.querySelectorAll("[id]")].map((e) => e.id);
  const powtorzone = identyfikatory.filter((id, i) => identyfikatory.indexOf(id) !== i);
  if (powtorzone.length > 0) bledy.push(`powtórzone identyfikatory: ${[...new Set(powtorzone)].join(", ")}`);
  const rysunki = [...document.querySelectorAll(".rysunek-strony")];
  if (rysunki.length !== 2 || rysunki.some((r) => r.getAttribute("role") !== "img" || !r.getAttribute("aria-label")) || q("#rysunek-faktury")) bledy.push("dwa rysunki faktury z aria-label, bez id");
  // Krok 4: moc, produkcja i okres, magazyn, oferta na magazyn po pytaniu o magazyn, zmiany.
  ciag("krok 4: moc, produkcja, okres produkcji, magazyn, pojemność, od kiedy, oferta, zmiany", q("#krok-dodatkowe"),
    ["div.pole[data-pole='moc_pv_kwp']", "div.pole[data-pole='produkcja_roczna_kwh']", "div.pole[data-pole='produkcja_okres']", "fieldset[data-pole='magazyn']", "div.pole[data-pole='magazyn_pojemnosc_kwh']",
      "fieldset[data-pole='magazyn_od']", "div.oferta[data-warunek='magazyn!=tak']", "fieldset[data-pole='zmiany']"]);
  ciag("produkcja: etykieta, pole, podpowiedź, zdanie o okresie (ukryte i puste na starcie), błąd", q("[data-pole='produkcja_roczna_kwh']"),
    ["label[for='p-produkcja_roczna_kwh']", "input#p-produkcja_roczna_kwh[aria-describedby='produkcja-pomoc produkcja-podpowiedz']", "p#produkcja-pomoc.podpowiedz", "p#produkcja-podpowiedz.podpowiedz[hidden]", "p.blad"]);
  if (q("#produkcja-podpowiedz")?.textContent !== "") bledy.push("zdanie o okresie produkcji na starcie jest puste");
  ciag("moc instalacji: etykieta, pole, podpowiedź, błąd", q("[data-pole='moc_pv_kwp']"), ["label[for='p-moc_pv_kwp']", "input#p-moc_pv_kwp[aria-describedby='moc-pomoc']", "p#moc-pomoc.podpowiedz", "p.blad"]);
  ciag("cena oferty: etykieta, pole, podpowiedź, uwaga, błąd", q("[data-pole='oferta_magazyn_cena_brutto_zl']"), ["label[for='p-oferta_magazyn_cena_brutto_zl']", "input#p-oferta_magazyn_cena_brutto_zl[aria-describedby='oferta-cena-pomoc']", "p#oferta-cena-pomoc.podpowiedz", "p#oferta-nietypowa.uwaga", "p.blad"]);
  ciag("okres produkcji: etykieta, lista, błąd", q("[data-pole='produkcja_okres']"), ["label[for='p-produkcja_okres']", "select#p-produkcja_okres", "p.blad"]);
  ciag("oferta na magazyn: tekst, pojemność, cena", q("div.oferta"), ["p#oferta-opis", "div.pole[data-pole='oferta_magazyn_pojemnosc_kwh']", "div.pole[data-pole='oferta_magazyn_cena_brutto_zl']"]);
  if (q("div.oferta")?.getAttribute("role") !== "group" || q("div.oferta")?.getAttribute("aria-labelledby") !== "oferta-opis") bledy.push("oferta na magazyn: grupa nazwana tekstem instalacja_oferta");
  // Korekta i opłaty stałe.
  if (!q("[data-pole='rodzaj_faktury'] input#p-korekta[type='checkbox']") || !q("[data-pole='rodzaj_faktury'] [data-tekst='faktura_korekta_pole']")) bledy.push("korekta jako pole wyboru");
  const oplaty = [...document.querySelectorAll("details.oplaty")];
  if (oplaty.length !== 1 || oplaty[0].open) bledy.push("opłaty stałe: jedno zwinięte details");
  else {
    ciag("opłaty stałe: napis i wstęp", oplaty[0], ["summary[data-tekst='faktura_oplaty']", "p[data-tekst='faktura_oplaty_wstep']"]);
    for (const p of ["oplata_mocowa_zl_mies", "oplata_abonamentowa_zl_mies", "oplata_stala_sieciowa_zl_mies", "oplata_przejsciowa_zl_mies", "oplaty_stale_inne"]) {
      if (!q(`[data-pole='${p}']`, oplaty[0])) bledy.push(`opłaty stałe: pole ${p} poza details`);
    }
  }
  if ([...document.querySelectorAll("details")].some((d) => d.open)) bledy.push("rozwijana część otwarta na starcie");
  // „Co to znaczy?”: pięć części, pod etykietą pola albo (okres) pod całą grupą.
  for (const [pole, klucze] of [["system_rozliczenia", ["pomoc_system"]], ["taryfa", ["pomoc_taryfa"]], ["rodzaj_ceny", ["pomoc_rodzaj_ceny"]], ["cena_energii_netto_zl_kwh", ["pomoc_cena_stala", "pomoc_cena_dynamiczna"]]]) {
    const d = q(`[data-pole='${pole}'] > legend + details.pomoc`);
    if (!d || q("summary", d)?.dataset.tekst !== "co_to_znaczy" || klucze.some((k) => !q(`[data-tekst='${k}']`, d))) bledy.push(`„Co to znaczy?” przy ${pole}`);
  }
  if (!q("label.opcja:has(#p-okres-inny) + details.pomoc > summary[data-tekst='co_to_znaczy'] + p[data-tekst='pomoc_okres']")) bledy.push("„Co to znaczy?” przy okresie");
  if (document.querySelectorAll("details.pomoc").length !== 5) bledy.push("liczba części „Co to znaczy?”");
  // Numery przy polach jak na rysunku faktury, ukryte przed czytnikiem ekranu.
  const NUMERY = { rodzaj_faktury: 1, okres_miesiac: 2, okres_od: 2, okres_do: 2, sprzedawca: 3, taryfa: 4, system_rozliczenia: 5, cena_energii_netto_zl_kwh: 6,
    oplaty_stale_inne: 7, oplata_mocowa_zl_mies: 8, oplata_abonamentowa_zl_mies: 9, oplata_stala_sieciowa_zl_mies: 10, oplata_przejsciowa_zl_mies: 11, rodzaj_ceny: 12 };
  for (const [pole, nr] of Object.entries(NUMERY)) {
    const znaczki = [...document.querySelectorAll(`[data-pole='${pole}'] .nr`)];
    if (znaczki.length !== 1 || znaczki[0].textContent !== String(nr) || znaczki[0].getAttribute("aria-hidden") !== "true") bledy.push(`numer przy polu ${pole}`);
  }
  if (document.querySelectorAll(".nr").length !== Object.keys(NUMERY).length) bledy.push("liczba numerów przy polach");
  // Pola z liczbą (ceny w strefach są sprawdzane osobno, bo powstają po wyborze taryfy).
  for (const wybor of ["#p-oplata_mocowa_zl_mies", "#p-oplata_abonamentowa_zl_mies", "#p-oplata_stala_sieciowa_zl_mies", "#p-oplata_przejsciowa_zl_mies", "#p-moc_pv_kwp",
    "#p-magazyn_pojemnosc_kwh", "#p-moc_przed_kwp", "#p-cena", "[data-czesc='kwota']", "#p-oferta_magazyn_pojemnosc_kwh"]) {
    if (q(wybor)?.getAttribute("inputmode") !== "decimal") bledy.push(`inputmode decimal: ${wybor}`);
  }
  // Liczby całkowite (produkcja w kWh, cena oferty w zł): klawiatura numeryczna.
  for (const wybor of ["#p-produkcja_roczna_kwh", "#p-oferta_magazyn_cena_brutto_zl"]) {
    if (q(wybor)?.getAttribute("inputmode") !== "numeric") bledy.push(`inputmode numeric: ${wybor}`);
  }
  // Krok 5: podgląd, rozmiar, zgoda, numer, zdanie na końcu kroku.
  ciag("krok 5: tytuł, komunikat kreatora, ramka „bez raportu”, odpowiedzi, podgląd, rozmiar, potwierdzenie, zgoda, uwagi, numer, zdanie na końcu", q("#krok-sprawdzenie"),
    ["h1", "p.kreator-komunikat", "p#sprawdzenie-bez-raportu.uwaga", "div#podsumowanie", "h2[data-tekst='podglad_tytul']", "#podglad", "#podglad-rozmiar", "#ogolny-potwierdzenie-blok", "div.zgoda", "p[data-tekst='zgoda_bez']", "div.pole-komentarz[data-pole='komentarz']", "p#numer", "p[data-tekst='sprawdzenie_dalej']:last-child"]);
  ciag("krok 5: potwierdzenie w trybie ogólnym: tekst o dalszych krokach, pole i etykieta", q("#ogolny-potwierdzenie-blok"), ["p[data-tekst='ogolny_co_dalej']", "div.zgoda"]);
  ciag("potwierdzenie: pole i etykieta", q("#ogolny-potwierdzenie-blok .zgoda"), ["input#p-potwierdzenie[type='checkbox']", "label[for='p-potwierdzenie'][data-tekst='ogolny_potwierdzenie']"]);
  ciag("zgoda: pole, etykieta, odnośnik", q("#p-zgoda")?.closest(".zgoda"), ["input#p-zgoda", "label#zgoda-etykieta", "span#zgoda-wiecej"]);
  ciag("uwagi klienta: etykieta, podpowiedź, pole, licznik, błąd", q("[data-pole='komentarz']"),
    ["label[for='p-komentarz'][data-tekst='komentarz_etykieta']", "p#komentarz-pomoc.podpowiedz", "textarea#p-komentarz", "p#komentarz-licznik", "p.blad"]);
  ciag("wiadomość bez pliku: tytuł, tekst po 200 bez potwierdzenia, wstęp, tekst o niedostępności, pola, przyciski, czekanie", q("#wiadomosc-formularz"),
    ["h1#wiadomosc-tytul[tabindex='-1']", "p#w-bez-potwierdzenia.uwaga[role='status']", "p#wiadomosc-wstep", "p#wiadomosc-niedostepna", "#wiadomosc-pola", ".przyciski-wiadomosci", "p#w-czekanie"]);
  ciag("wiadomość bez pliku: operator, wiadomość, opis układu, adres, ramka, komunikat", q("#wiadomosc-pola"),
    ["div.pole[data-pole='operator_wiadomosc']", "div.pole-komentarz", "#wiadomosc-odcisk", "div.pole[data-pole='adres_wiadomosc']", "p#wiadomosc-co.ramka", "p#w-komunikat[role='alert']"]);
  ciag("wiadomość bez pliku: pole operatora, uwaga o fakturze", q("[data-pole='operator_wiadomosc']"), ["label[for='w-operator']", "select#w-operator", "p#w-operator-pomoc"]);
  ciag("wiadomość bez pliku: etykieta, pole wiadomości, licznik, błąd", q("[data-pole='komentarz_wiadomosc']"), ["label[for='w-komentarz'][data-tekst='komentarz_tylko_pole']", "textarea#w-komentarz", "p#w-komentarz-licznik", "p#w-komentarz-blad[role='alert']"]);
  ciag("wiadomość bez pliku: pole adresu", q("[data-pole='adres_wiadomosc']"), ["label[for='w-adres']", "input#w-adres[type='email'][autocomplete='email'][inputmode='email']", "p#w-adres-blad[role='alert']"]);
  ciag("wiadomość bez pliku: przyciski „Wróć do dodawania pliku” i „Wyślij wiadomość”", q(".przyciski-wiadomosci"), ["button#w-wroc", "button#w-wyslij"]);
  ciag("wiadomość bez pliku: ekran po wysłaniu", q("#wiadomosc-wyslane"), ["h1#w-wyslane-tytul[tabindex='-1']", "div.ramka-numer", "p#w-wyslane-potwierdzenie", "a.przycisk[href='/'][target='_blank'][rel='noopener noreferrer']"]);
  // Krok 6: tytuł, powód blokady, trzy widoki; w wysyłce formularz z adresem, ramką, przyciskiem.
  ciag("krok 6: tytuł, powód blokady, widoki", q("#krok-wysylka"), ["h1#wysylka-tytul", "p#zapis-powod[aria-live='polite']", "#widok-wysylka", "#widok-zapasowa", "#widok-wyslane"]);
  ciag("krok 6: wysyłka niedostępna, formularz, droga zapasowa", q("#widok-wysylka"), ["p#wysylka-niedostepna", "#wysylka-formularz", "button#zapasowa-pokaz"]);
  ciag("krok 6: adres, ramka, komunikat, przycisk, czekanie", q("#wysylka-formularz"), ["div.pole[data-pole='adres']", "p#wysylka-co", "p#wysylka-ai.podpowiedz", "p#wysylka-komunikat[role='alert']", "button#wyslij", "p#wysylka-czekanie"]);
  ciag("krok 6: pole adresu", q("[data-pole='adres']"),
    ["label[for='p-adres']", "input#p-adres[type='email'][autocomplete='email'][inputmode='email'][aria-describedby='adres-pomoc']", "p#adres-pomoc", "p#adres-blad[role='alert']"]);
  // Droga zapasowa: tytuł, dwa kroki (zapis, wiadomość), powrót.
  ciag("droga zapasowa: tytuł, kroki, powrót", q("#widok-zapasowa"), ["h2#zapasowa-tytul[tabindex='-1']", "div#droga-zapis", "button#zapasowa-wroc"]);
  const drogi = [...document.querySelectorAll("#droga-zapis > .krok-drogi")];
  if (drogi.length !== 2) bledy.push("droga zapasowa: dwa kroki");
  else {
    ciag("droga zapasowa, krok 1: zapis, potwierdzenie, zapis_gdzie", drogi[0], ["h3[data-tekst='droga_zapis_krok1']", "button#zapisz", "p#zapis-gotowe[aria-live='polite']", "p#zapis-ponownie", "p[data-tekst='zapis_gdzie']"]);
    ciag("droga zapasowa, krok 2: wiadomość", drogi[1], ["h3[data-tekst='droga_zapis_krok2']", "p#po-zapisie[aria-live='polite']", "p#mailto-bez-zalacznika", "a#mailto[aria-disabled='true']", "p#mailto-najpierw-zapisz"]);
  }
  // Ekran po wysłaniu.
  ciag("ekran po wysłaniu: tytuł, numer, potwierdzenie, ramka, pytanie, przycisk na stronę", q("#widok-wyslane"),
    ["h1#wyslane-tytul", "div.ramka-numer", "p#wyslane-potwierdzenie", "p#wyslane-brak", "p[data-tekst='wyslane_pytanie']", "a.przycisk[href='/'][target='_blank'][rel='noopener noreferrer']"]);
  ciag("ekran po wysłaniu: numer dużym krojem", q("#widok-wyslane .ramka-numer"), ["span[data-tekst='wyslane_numer']", "span#wyslane-numer.numer-duzy", "span[data-tekst='wyslane_numer_pomoc']"]);
  return bledy;
}

async function proba() {
  const poczatek = Date.now();
  PRACA = mkdtempSync(join(tmpdir(), "proba-przegladarki-"));
  for (const k of ["pliki", "pobrane", "zrzuty"]) mkdirSync(join(PRACA, k));
  const plik = (nazwa, bajty) => {
    const p = join(PRACA, "pliki", nazwa);
    writeFileSync(p, bajty);
    return p;
  };
  const plikRok = plik("eLicznik_2025.csv", generuj({ od: "2025-01-01", do: "2025-12-31", ziarno: 5 }).surowy);
  const plikStyczen = plik("eLicznik_styczen.csv", generuj({ od: "2026-01-01", do: "2026-01-31", ziarno: 5 }).surowy);
  const plikDwanascie = plik("eLicznik_dwanascie_miesiecy.csv", generuj({ od: "2025-12-01", do: "2026-11-30", ziarno: 5 }).surowy);
  const plikZly = plik("zepsuty.csv", generuj({ od: "2025-02-01", do: "2025-02-02", ziarno: 5, ppeWStrefie: { znacznik: "2025-02-01 05:00", seria: "pobor" } }).surowy);
  const plikArkusz = plik("arkusz.xlsx", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]));
  const plikiRoczne = [2022, 2023, 2024, 2025].map((r) => plik(`rok_${r}.csv`, generuj({ od: `${r}-01-01`, do: `${r}-12-31`, ziarno: 3 }).surowy));
  // Sześć lat: bez kompresji ZIP ma ponad 5 MiB (limit wysyłki przez stronę).
  const plikiSzesciuLat = [2018, 2019, 2020, 2021, 2022, 2023].map((r) => plik(`lata_${r}.csv`, generuj({ od: `${r}-01-01`, do: `${r}-12-31`, ziarno: 3 }).surowy));
  // Czternaście plików jednodniowych (limit 12 pozycji), kopia pliku pod inną nazwą (duplikat),
  // plik bez kolumn z numerami i plik z samą nieistniejącą godziną 03:00 z doby zmiany czasu.
  const plikiDni = Array.from({ length: 14 }, (_, i) => {
    const dzien = `2025-03-${String(i + 1).padStart(2, "0")}`;
    return plik(`dzien_${i + 1}.csv`, generuj({ od: dzien, do: dzien, ziarno: 5 }).surowy);
  });
  const plikKopia = plik("kopia_stycznia.csv", readFileSync(plikStyczen));
  // Ten sam styczeń z sześcioma seriami z eLicznika (dwie „netto” i cztery dodatkowe): po usunięciu serii dodatkowych
  // wynik jest taki sam jak dla pliku stycznia z samymi seriami „netto”.
  const plikSzescSerii = plik("szesc_serii.csv", generuj({ od: "2026-01-01", do: "2026-01-31", ziarno: 5, dodatkowe: SERIE_DODATKOWE }).surowy);
  const pomiaryStycznia = Buffer.from(generuj({ od: "2026-01-01", do: "2026-01-31", ziarno: 5 }).bezNumerow);
  // Ten sam styczeń tylko z energią pobraną i oddaną przed zbilansowaniem (także z energią bierną) oraz plik, w którym
  // po zbilansowaniu jest tylko energia pobrana.
  const PRZED_BILANSEM = { od: "2026-01-01", do: "2026-01-31", ziarno: 5, bezNetto: true };
  const przedBilansem = generuj({ ...PRZED_BILANSEM, dodatkowe: [SERIA_ODDANA, SERIA_POBRANA] });
  const plikPrzed = plik("przed_zbilansowaniem.csv", przedBilansem.surowy);
  const pomiaryPrzed = Buffer.from(przedBilansem.bezNumerow);
  const plikPrzedBierna = plik("przed_zbilansowaniem_bierna.csv", generuj({ ...PRZED_BILANSEM, dodatkowe: SERIE_DODATKOWE }).surowy);
  const plikMieszany = plik("serie_mieszane.csv", new TextDecoder().decode(generuj({ od: "2026-01-01", do: "2026-01-31", ziarno: 5, dodatkowe: SERIE_DODATKOWE }).bezNumerow)
    .split("\n").filter((l) => !l.startsWith(`${SERIA_ODDANIE};`)).join("\n"));
  const plikInnyPunkt = plik("inny_punkt.csv", generuj({ od: "2026-02-01", do: "2026-02-28", ziarno: 5, ppe: PPE_FIKCYJNE[1] }).surowy);
  const plikBezNumerow = plik("bez_numerow.csv", generuj({ od: "2026-02-01", do: "2026-02-28", ziarno: 5 }).bezNumerow);
  // Bez pełnego miesiąca „Dalej” w kroku 1 stoi (nie ma na czym sprawdzić obliczeń), więc sprawdzenia kroków 2 i 3 używają pełnego
  // stycznia. Narzędzie porównuje grupę taryfową ze strefami w ostatnim miesiącu pliku, a generator zna tylko etykiety G11 i G13:
  // - plikStyczenMieszany: styczeń z zmianą taryfy w połowie miesiąca, więc zbiór etykiet nie należy w całości ani do G11, ani do
  //   G13 i grupy G12, G12w, „inna” (oraz G12n i inne dwustrefowe) przechodzą bez błędu niezgodności;
  // - plikStyczen (etykiety G13) i plikStyczenG11 (etykiety G11) służą sprawdzeniom, w których grupa G13 albo G11 ma być zgodna.
  const plikStyczenMieszany = plik("styczen_zmiana_taryfy.csv", generuj({ od: "2026-01-01", do: "2026-01-31", ziarno: 5, zmianaTaryfy: { od: "2026-01-16", taryfa: "G11" } }).surowy);
  const plikStyczenG11 = plik("styczen_g11.csv", generuj({ od: "2026-01-01", do: "2026-01-31", ziarno: 5, taryfa: "G11" }).surowy);
  const plikKrotkiInnyPpe = plik("styczen_bez_ostatniej_doby_inny_ppe.csv", generuj({ od: "2026-01-01", do: "2026-01-30", ziarno: 5, ppe: PPE_FIKCYJNE[1], platnik: PLATNICY_FIKCYJNI[1] }).surowy);
  // Dane do końca bieżącego miesiąca (z zegara komputera, jak w przeglądarce): ten miesiąc jest
  // pełny w pliku, więc trafia na listę miesięcy faktury, a jego wybór to błąd pola.
  const teraz = new Date();
  const MIESIAC_BIEZACY = `${teraz.getFullYear()}-${String(teraz.getMonth() + 1).padStart(2, "0")}`;
  const ostatniDzien = new Date(teraz.getFullYear(), teraz.getMonth() + 1, 0).getDate();
  const plikBiezacy = plik("biezacy_miesiac.csv", generuj({ od: `${MIESIAC_BIEZACY}-01`, do: `${MIESIAC_BIEZACY}-${ostatniDzien}`, ziarno: 5 }).surowy);
  const plikMarzec = plik("marzec_0300.csv", generuj({
    od: "2025-03-30", do: "2025-03-30", ziarno: 5, obetnijKoniec: 22,
    podmien: ["oddanie", "pobor"].map((seria) => ({ znacznik: "2025-03-30 01:00", seria, pole: "znacznik", tekst: "2025-03-30 03:00" })),
  }).surowy);

  // Tryb ogólny: pliki z generatora we wszystkich układach. Plik o nieznanym układzie ma kolumnę punktu
  // poboru (fikcyjny numer), stałą kolumnę z numerem licznika (fikcyjny numer płatnika) i kolumnę opisów
  // tekstem (piętnaście różnych słów, więc nie jest krótką etykietą).
  const plikPge = plik("raport_pge.csv", generujPgeEbok({ od: "2025-12-01", do: "2026-11-30" }).bajty);
  const plikEnea = plik("raport_enea.xlsx", (await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31" })).xlsx);
  // Arkusz z dwoma tabelami: dłuższa w arkuszu o nazwie z kodem HTML (strona pokazuje ją tylko jako tekst).
  const arkuszEnei = ukladEneaPortal({ od: "2026-10-01", do: "2026-10-31" }).skoroszyt.arkusze[0];
  const plikDwaArkusze = plik("dwa_arkusze.xlsx", await zapiszXlsx({ arkusze: [{ ...arkuszEnei, nazwa: "Dane <b>x" }, { nazwa: "Zestawienie", wiersze: arkuszEnei.wiersze.slice(0, 8), scalenia: [] }] }));
  // Pliki bez pełnego miesiąca (zakres za krótki, bez miesięcy do pokazania w tekście).
  const plikPgeKrotki = plik("pge_krotki.csv", generujPgeEbok({ od: "2026-10-01", do: "2026-10-10" }).bajty);
  // Jeden kierunek energii w pliku układu z importem: „Dalej” w kroku 1 stoi, a drugi kierunek w drugim pliku to zdejmuje.
  const plikPgePobor = plik("pge_pobor.csv", generujPgeEbok({ od: "2026-10-01", do: "2026-10-31", kierunki: ["pobrana"] }).bajty);
  const plikPgeOddanie = plik("pge_oddanie.csv", generujPgeEbok({ od: "2026-10-01", do: "2026-10-31", kierunki: ["oddana"] }).bajty);
  const plikEneaPobor = plik("enea_pobor.xlsx", (await generujEneaPortal({ od: "2026-10-01", do: "2026-10-31", kolumny: ["pobor"] })).xlsx);
  const plikEneaKrotki = plik("enea_krotki.xlsx", (await generujEneaPortal({ od: "2026-10-01", do: "2026-10-02" })).xlsx);
  const plikDaneKrotki = plik("dane_krotki.csv", generujElicznikDane({ od: "2026-10-01", do: "2026-10-03" }).bajty);
  const plikDane = plik("pobierz_dane.csv", generujElicznikDane({ od: "2026-10-01", do: "2026-10-31" }).bajty);
  // Plik „Pobierz dane” za 6 pełnych miesięcy (zakres wstępny, bez „bez raportu”).
  const plikDaneSzescMiesiecy = plik("pobierz_dane_6.csv", generujElicznikDane({ od: "2026-05-01", do: "2026-10-31" }).bajty);
  // Plik „Pobierz dane” z oznaczeniami stref T1–T3, jak w pliku z eLicznika (grupa G13).
  const plikDaneT = plik("pobierz_dane_t.csv", generujElicznikDane({ od: "2026-10-01", do: "2026-10-31", oznaczenia: "T" }).bajty);
  // Pliki trybu ogólnego bez importu w silniku (układ `nieznany`) do sprawdzeń miesiąca faktury: jedna doba (bez pełnego
  // miesiąca), pełny styczeń i cały rok. W trybie Taurona i przy układach z importem (PGE, Enea, „Pobierz dane”) plik bez
  // pełnego miesiąca zatrzymuje „Dalej” w kroku 1, a plik o nieznanym układzie przechodzi dalej, więc sprawdzenia „bez pełnego
  // miesiąca” w krokach 2 i 3 używają tych plików. Wszystkie mają ten sam układ, więc razem nie dają trybu mieszanego;
  // operatora „inny” wybiera za próbę uzupelnijBraki w kroku 1.
  const plikNieznanyNaDni = (nazwa, od, doDnia) => { const t = ukladNieznany({ od, do: doDnia }); return plik(nazwa, generujTabele({ naglowki: t.naglowki, wiersze: t.wiersze })); };
  const plikNieznanyJednaDoba = plikNieznanyNaDni("dane_doba.csv", "2025-03-03", "2025-03-03");
  const plikNieznanyStyczen = plikNieznanyNaDni("dane_styczen.csv", "2026-01-01", "2026-01-31");
  const plikNieznanyRok2025 = plikNieznanyNaDni("dane_rok_2025.csv", "2025-01-01", "2025-12-31");
  // Zgłoszenia „bez raportu” (od 1 do 5 pełnych miesięcy): pięć miesięcy i siedem miesięcy Taurona, które razem dają 12, oraz plik PGE
  // za trzy miesiące (układ z importem w silniku).
  const plikStyczenLuty = plik("styczen_luty_2025.csv", generuj({ od: "2025-01-01", do: "2025-02-28", ziarno: 5 }).surowy);
  const plikMajGrudzien = plik("maj_grudzien_2025.csv", generuj({ od: "2025-05-01", do: "2025-12-31", ziarno: 5 }).surowy);
  const plikPiecMiesiecy = plik("piec_miesiecy.csv", generuj({ od: "2025-01-01", do: "2025-05-31", ziarno: 5 }).surowy);
  const plikSiedemMiesiecy = plik("siedem_miesiecy.csv", generuj({ od: "2025-06-01", do: "2025-12-31", ziarno: 5 }).surowy);
  // Czerwiec, który razem z pięcioma miesiącami daje sześć, czyli granicę wyniku wstępnego.
  const plikCzerwiec = plik("czerwiec_2025.csv", generuj({ od: "2025-06-01", do: "2025-06-30", ziarno: 5 }).surowy);
  // Cztery miesiące, które z siedmioma od czerwca dają rok bez maja.
  const plikStyczenKwiecien = plik("styczen_kwiecien_2025.csv", generuj({ od: "2025-01-01", do: "2025-04-30", ziarno: 5 }).surowy);
  const plikPgeTrzy = plik("pge_trzy_miesiace.csv", generujPgeEbok({ od: "2026-08-01", do: "2026-10-31" }).bajty);
  const SLOWA_OPISU = ["odczyt zdalny", "szacunek", "odczyt ręczny", "korekta", "awaria łącza", "brak danych", "dane wstępne", "wymiana", "przegląd", "plomba", "test", "kontrola", "pomiar", "weryfikacja", "serwis"];
  let nrOpisu = 0;
  const tabelaNieznana = ukladNieznany({
    od: "2026-10-01", do: "2026-10-05", strefa: true,
    dodatkowe: [
      { nazwa: "Punkt poboru", wartosc: () => PPE_FIKCYJNE[0] },
      { nazwa: "Nr licznika", wartosc: () => PLATNICY_FIKCYJNI[0] },
      { nazwa: "Uwagi odczytu", wartosc: () => SLOWA_OPISU[nrOpisu++ % SLOWA_OPISU.length] },
    ],
  });
  const plikNieznany = plik("tabela_nieznana.csv", generujTabele({ naglowki: tabelaNieznana.naglowki, wiersze: tabelaNieznana.wiersze }));
  // Plik o nieznanym układzie z jedną dobą w wierszu i 24 kolumnami godzin (grupa kolumn jako jedna pozycja listy).
  const dobaNieznana = ukladNieznany({ od: "2026-10-01", do: "2026-10-12", postac: "doba" });
  const plikNieznanyDoba = plik("tabela_doba.csv", generujTabele({ naglowki: dobaNieznana.naglowki, wiersze: dobaNieznana.wiersze }));
  // Plik o nieznanym układzie bez kolumny z datą od początku: uwaga bez zatrzymania „Dalej”.
  const bezCzasuTabela = ukladNieznany({ od: "2026-10-01", do: "2026-10-05" });
  const plikBezCzasu = plik("tabela_bez_czasu.csv", generujTabele({ naglowki: bezCzasuTabela.naglowki.slice(1), wiersze: bezCzasuTabela.wiersze.map((r) => r.slice(1)) }));
  // Plik o nieznanym układzie z miesiącem danych (data i godzina, pobór, oddanie; znacznik końca godziny, ostatni wiersz
  // z 1 listopada): zakres z dni, lista miesięcy w kroku 2, usunięcie oddania i ta sama rola przy dwóch kolumnach.
  const tabelaMiesiac = ukladNieznany({ od: "2026-10-01", do: "2026-10-31" });
  // Ten sam układ bez pełnego miesiąca (dziesięć dni): zakres z dni ma zero pełnych miesięcy, a wysyłka nie jest blokowana.
  const tabelaDziesiecDni = ukladNieznany({ od: "2026-10-01", do: "2026-10-10" });
  const plikNieznanyDziesiecDni = plik("tabela_dziesiec_dni.csv", generujTabele({ naglowki: tabelaDziesiecDni.naglowki, wiersze: tabelaDziesiecDni.wiersze }));
  const plikNieznanyMiesiac = plik("tabela_miesiac.csv", generujTabele({ naglowki: tabelaMiesiac.naglowki, wiersze: tabelaMiesiac.wiersze }));
  // Plik o nieznanym układzie z kolumną tekstu, którą klient może przywrócić, a której plik wyjściowy nie przejdzie
  // bezpiecznika: dwanaście cyfr w trzech grupach rozdzielonych literami (wzorce numerów ich nie widzą, reguła
  // dwunastu cyfr po usunięciu znaków niecyfrowych tak).
  let nrBlokady = 0;
  const tabelaBlokady = ukladNieznany({
    od: "2026-10-01", do: "2026-10-05",
    dodatkowe: [{ nazwa: "Opis odczytu", wartosc: () => `opis ${SLOWA_OPISU[nrBlokady % SLOWA_OPISU.length]} ${nrBlokady++}${["1234", "5678", "9012"].join("x")}` }],
  });
  const plikBlokada = plik("tabela_blokada.csv", generujTabele({ naglowki: tabelaBlokady.naglowki, wiersze: tabelaBlokady.wiersze }));
  const plikPdf = plik("dokument.pdf", new TextEncoder().encode("%PDF-1.4\n1 0 obj\n<< >>\nendobj\n"));
  const plikOle = plik("stary_arkusz.xls", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]));
  // Arkusz XLSX z częścią 40 MiB po rozpakowaniu (komentarz XML z losowych liter a, b, c, który pakuje
  // się do około 9 MB, czyli poniżej limitu pliku 10 MiB) i rozmiarem części w nagłówku zapisanym jako
  // 100 bajtów: czytnik nie może zaufać nagłówkowi i ma przerwać rozpakowywanie przy limicie 32 MiB.
  const bombaBajty = await (async () => {
    const maly = czesciZip(await zapiszXlsx(ukladEneaPortal({ od: "2026-10-01", do: "2026-10-02" }).skoroszyt));
    const wypelnienie = Buffer.alloc(40 * 1024 * 1024);
    // Generator xorshift32: powtarzalny, szybki, wystarczająco nieregularny, żeby deflate nie zwinął danych.
    let x = 0x2545f491;
    for (let i = 0; i < wypelnienie.length; i++) {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      wypelnienie[i] = 97 + ((x >>> 8) % 3);
    }
    const czesci = maly.map((c) => {
      if (c.nazwa !== "xl/worksheets/sheet1.xml") return c;
      const xml = Buffer.from(c.bajty).toString("utf8");
      const miejsce = xml.indexOf("?>") + 2;
      return { ...c, rozmiar: 100, bajty: Buffer.concat([Buffer.from(xml.slice(0, miejsce)), Buffer.from("<!--"), wypelnienie, Buffer.from("-->"), Buffer.from(xml.slice(miejsce))]) };
    });
    return zbudujZip(czesci);
  })();
  if (bombaBajty.length >= 10 * 1024 * 1024) throw new Error(`bomba ZIP ma ${bombaBajty.length} bajtów: powyżej limitu pliku, próba nie sprawdziłaby rozpakowywania`);
  const rozmiarBomby = bombaBajty.length;
  const plikBomba = plik("bomba.xlsx", bombaBajty);

  // Serwer z atrapą przyjmowania zgłoszeń: odpowiedź wybiera część adresu e-mail przed „@”.
  serwer = utworzSerwer(undefined, { zgloszenie: true });
  await new Promise((ok) => serwer.listen(0, "127.0.0.1", ok));
  const PORT = serwer.address().port;
  const ADRES = `http://127.0.0.1:${PORT}/`;
  // Ta sama strona pod nazwą inną niż 127.0.0.1 i localhost, jak serwer próbny w sieci domowej:
  // wysyłka przez stronę ma być niedostępna. Nazwa w domenie .invalid prowadzi do 127.0.0.1 tylko
  // w tej przeglądarce (--host-resolver-rules), więc nie wychodzi do żadnego serwera nazw.
  const ADRES_INNY = `http://proba.invalid:${PORT}/`;
  const ZGLOSZENIE = `${ADRES}zgloszenie/`;

  // Jedyne adresy, jakie przeglądarka dostaje od skryptu, to about:blank, ADRES i ADRES_INNY.
  // Flagi wyłączają jej własny ruch w tle (aktualizacje składników, synchronizację, pingi) i dostęp
  // do pęku kluczy systemu, żeby nic nie wychodziło poza katalog tymczasowy i poza 127.0.0.1.
  // Bez kopii stron w pamięci (BackForwardCache) powrót „wstecz” wczytuje stronę od nowa, a tylko wtedy
  // przeglądarka mogłaby przywrócić zaznaczone opcje.
  chrome = spawn(CHROME, [
    "--headless=new", "--disable-features=BackForwardCache", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    "--disable-background-networking", "--disable-component-update", "--disable-sync", "--no-pings",
    "--use-mock-keychain", "--password-store=basic", "--host-resolver-rules=MAP proba.invalid 127.0.0.1",
    `--user-data-dir=${join(PRACA, "profil")}`, "--remote-debugging-port=0", "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  const wsUrl = await new Promise((ok, blad) => {
    let bufor = "";
    const limit = setTimeout(() => blad(new Error(`przeglądarka nie wystartowała w ${CZAS_STARTU_MS / 1000} s`)), CZAS_STARTU_MS);
    chrome.stderr.on("data", (d) => {
      bufor += d;
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(bufor);
      if (m) {
        clearTimeout(limit);
        ok(m[1]);
      }
    });
    chrome.once("error", (e) => {
      clearTimeout(limit);
      blad(e);
    });
    chrome.once("exit", (kod, sygnal) => {
      clearTimeout(limit);
      blad(new Error(`przeglądarka zakończyła się przed startem (kod ${kod}, sygnał ${sygnal})`));
    });
  });

  ws = new WebSocket(wsUrl);
  await new Promise((ok, blad) => {
    ws.addEventListener("open", ok);
    ws.addEventListener("error", () => blad(new Error("brak połączenia z przeglądarką")));
  });
  let nr = 0;
  const oczekujace = new Map();
  const zdarzenia = [];
  ws.addEventListener("message", (m) => {
    const w = JSON.parse(m.data);
    if (w.id && oczekujace.has(w.id)) {
      const { ok, blad } = oczekujace.get(w.id);
      oczekujace.delete(w.id);
      if (w.error) blad(new Error(JSON.stringify(w.error)));
      else ok(w.result);
    } else if (w.method) zdarzenia.push(w);
  });
  ws.addEventListener("close", () => {
    for (const { blad } of oczekujace.values()) blad(new Error("połączenie z przeglądarką zamknięte"));
    oczekujace.clear();
  });
  const cdp = (method, params = {}, sessionId) => new Promise((ok, blad) => {
    const id = ++nr;
    const limit = setTimeout(() => {
      oczekujace.delete(id);
      blad(new Error(`${method}: brak odpowiedzi w ${CZAS_POLECENIA_MS / 1000} s`));
    }, CZAS_POLECENIA_MS);
    oczekujace.set(id, {
      ok: (w) => { clearTimeout(limit); ok(w); },
      blad: (e) => { clearTimeout(limit); blad(e); },
    });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId && { sessionId }) }));
  });
  const { targetId } = await cdp("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
  const strona = (m, p) => cdp(m, p, sessionId);
  for (const d of ["Page", "Runtime", "Log", "Network", "DOM"]) await strona(`${d}.enable`);
  await cdp("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: join(PRACA, "pobrane"), eventsEnabled: true });
  // Podmiana `setTimeout` działa przed skryptami strony; kod strony zostaje bez zmian. Zamienia dwie
  // wartości: 60 000 ms (limit czasu wysyłki) na 2 s, żeby odpowiedź „brak-odpowiedzi” nie trzymała
  // próby minuty, a 250 ms (zegar przeliczenia po `input`, niżej) na 20 ms. Próba odliczania ustawia
  // na chwilę window.__probaLimitWysylki (dłużej niż 5 s, po których pojawia się linia z odliczaniem),
  // więc odliczanie liczy sekundy do końca prawdziwego limitu. Ta sama wartość 60 000 ms jest też
  // w stronie przy zwolnieniu adresu pobranego pliku (`URL.revokeObjectURL`), więc i to zwolnienie
  // przychodzi po 2 s (albo 10 s) zamiast po minucie; wyniki się nie zmieniają, bo pobieranie zaczyna
  // się wcześniej.
  // Ta sama podmiana liczy oczekujące zegary strony krótsze niż 1 s (u nas to przeliczenie po
  // zdarzeniu `input`): `spokoj` czeka, aż ich nie będzie, zamiast stałej przerwy. Zegary o innych
  // czasach (limit wysyłki i zwolnienie adresu pliku po podmianie, 2 s albo 10 s) się nie liczą.
  // Zegar przeliczenia po `input` (250 ms w stronie) działa w próbie 20 ms: po każdym wpisanym polu
  // próba i tak czeka na przeliczenie, więc przy 250 ms ponad 60 takich czekań to około 15 s samego
  // czekania. Sprawdzenia nie zależą od długości zegara, tylko od tego, że przeliczenie następuje
  // po zdarzeniu, a nie w jego trakcie (sprawdzenie zmiany pola tuż przed zapisem działa w jednym
  // zadaniu karty, więc też). Żeby próba używała prawdziwych 250 ms, ustaw `ZEGAR_PRZELICZENIA_W_PROBIE_MS` na 250.
  await strona("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { const st = window.setTimeout, ct = window.clearTimeout; const czeka = new Set();
    window.__probaSetTimeout = st; window.__probaZegary = czeka;
    window.setTimeout = function (f, ms, ...a) {
      const m = ms === ${CZAS_WYSYLKI_MS} ? (window.__probaLimitWysylki ?? 2000) : ms === ${ZEGAR_PRZELICZENIA_STRONY_MS} ? ${ZEGAR_PRZELICZENIA_W_PROBIE_MS} : ms;
      if (typeof f !== "function" || !(m < 1000)) return st.call(window, f, m, ...a);
      const id = st.call(window, (...b) => { czeka.delete(id); return f(...b); }, m, ...a);
      czeka.add(id);
      return id; };
    window.clearTimeout = function (id) { czeka.delete(id); return ct.call(window, id); }; })()` });

  const czekaj = (ms) => new Promise((ok) => setTimeout(ok, ms));
  async function js(wyrazenie) {
    const w = await strona("Runtime.evaluate", { expression: wyrazenie, awaitPromise: true, returnByValue: true });
    if (w.exceptionDetails) throw new Error(`JS: ${w.exceptionDetails.exception?.description ?? w.exceptionDetails.text}`);
    return w.result.value;
  }
  // Spokój strony po działaniu: kolejne zadanie karty (zdarzenia `toggle` i `focus` oraz mikrozadania
  // z kliknięcia są już obsłużone; z `ramka` także następna klatka, dla zdarzenia `resize`), potem brak
  // oczekujących zegarów strony (przeliczenie po `input`) i, na krokach 5 i 6, rozstrzygnięty ZIP:
  // strona buduje go asynchronicznie po każdej zmianie, a rozstrzygnięty znaczy, że stoi powód blokady
  // (także zip_blad) albo przycisk zapisu jest aktywny (ZIP gotowy). Limit to 10 s; gdy go przekroczy,
  // zwiększa licznik `przekroczenia` (wynik w podsumowaniu próby). Własny zegar używa niepodmienionego
  // `setTimeout`, więc się nie liczy.
  const spokoj = async (ramka = false) => {
    const nastapil = await czekajNaSpokoj(ramka);
    if (!nastapil) przekroczenia["spokój strony"]++;
    return nastapil;
  };
  const czekajNaSpokoj = (ramka) => js(`(async () => { const st = window.__probaSetTimeout ?? setTimeout; const koniec = performance.now() + 10000;
    const tura = () => new Promise((ok) => { let gotowe = false; const dalej = () => { if (!gotowe) { gotowe = true; st(ok, 0); } };
      if (${ramka}) { requestAnimationFrame(dalej); st(dalej, 100); } else dalej(); });
    const zipRozstrzygniety = () => Number(document.querySelector('section.krok:not([hidden])')?.dataset.krok ?? 0) < 5 ||
      document.querySelector('#zapis-powod').textContent !== '' || !document.querySelector('#zapisz').disabled;
    const cisza = () => !(window.__probaZegary?.size > 0) && zipRozstrzygniety();
    await tura();
    while (!cisza() && performance.now() < koniec) await new Promise((ok) => st(ok, 5));
    await tura();
    return cisza(); })()`);
  async function szerokosc(px) {
    await strona("Emulation.setDeviceMetricsOverride", { width: px, height: 900, deviceScaleFactor: 1, mobile: px < 600 });
    await spokoj(true);
  }
  let biezacaSzerokosc = 1280;
  async function zrzut(nazwa) {
    const { cssContentSize } = await strona("Page.getLayoutMetrics");
    const { data } = await strona("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: biezacaSzerokosc, height: Math.ceil(cssContentSize.height), scale: 1 } });
    writeFileSync(join(PRACA, "zrzuty", `${nazwa}.png`), Buffer.from(data, "base64"));
  }
  // Ustawia pliki w polu wyboru i czeka na skutek: zdarzenie `change` pola (przeglądarka wysyła je
  // po ustawieniu plików, a strona od razu zdejmuje pole z użytku na czas odczytu), potem koniec
  // odczytu (pole znów aktywne). Z `czekac` = false tylko ustawia pliki (próba sama obserwuje odczyt w toku).
  async function ustawPliki(sciezki, czekac = true) {
    const { root } = await strona("DOM.getDocument");
    const { nodeId } = await strona("DOM.querySelector", { nodeId: root.nodeId, selector: "#wybor-plikow" });
    if (czekac) await js("(() => { window.__probaZmianaPliku = false; document.querySelector('#wybor-plikow').addEventListener('change', () => { window.__probaZmianaPliku = true; }, { once: true }); })()");
    await strona("DOM.setFileInputFiles", { nodeId, files: sciezki });
    if (czekac) await czekajNaStan("window.__probaZmianaPliku && !document.querySelector('#wybor-plikow').disabled", 40000);
  }
  // Przejście na adres. Gdy strona pyta przed opuszczeniem (beforeunload, przeglądarka pokazuje
  // pytanie tylko po działaniu użytkownika na stronie), przejście czeka na odpowiedź: próba
  // odpowiada „opuść” i zwraca rodzaj okna, inaczej null.
  // Grupa taryfowa, którą uzupelnijBraki wybiera w kroku 3: musi być zgodna ze strefami w pliku (G13 dla plików z generatora,
  // G12 dla pliku ze zmianą taryfy w miesiącu, G11 dla pliku G11). Każde otwarcie strony przywraca G13.
  let grupaDomyslna = "g13";
  async function otworz(adres = ADRES) {
    grupaDomyslna = "g13";
    const od = zdarzenia.length;
    let skonczone = false;
    const przejscie = strona("Page.navigate", { url: adres }).finally(() => {
      skonczone = true;
    });
    let okno = null;
    for (let i = 0; i < 1000 && !skonczone && !okno; i++) {
      okno = zdarzenia.slice(od).find((z) => z.method === "Page.javascriptDialogOpening")?.params.type ?? null;
      if (!okno) await czekaj(5);
    }
    if (okno) await strona("Page.handleJavaScriptDialog", { accept: true });
    await przejscie;
    // Strona buduje się synchronicznie w skrypcie modułu, który kończy się przed zdarzeniem `load`.
    // (Bez `spokoj`: z wyłączonym skryptem strony zegary w karcie nie działają.)
    if (!await czekajNa(async () => zdarzenia.slice(od).some((z) => z.method === "Page.loadEventFired"), 15000)) przekroczenia["załadowanie strony"]++;
    return okno;
  }
  // Strona przelicza zgłoszenie po zdarzeniu `input` z opóźnieniem 250 ms (zegar karty), a po zdarzeniu
  // `change` od razu. Odczyt stanu zaraz po `input` zobaczyłby stan sprzed przeliczenia, a stałe
  // czekanie w Node nie wystarcza na wolnej maszynie. Dlatego po `input` czeka sama karta, aż zegar
  // przeliczenia odpali: podmieniony `setTimeout` (nagłówek próby) liczy zegary strony krótsze niż 1 s,
  // więc czekanie kończy się zaraz po przeliczeniu, bez zgadywania czasu i niezależnie od obciążenia
  // procesora. Pole adresu e-mail nie wchodzi do przeliczenia, więc po nim nie czeka.
  const POCZEKAJ_NA_PRZELICZENIE = `await new Promise((ok) => { const st = window.__probaSetTimeout ?? setTimeout; const koniec = performance.now() + 10000;
    const pytaj = () => (window.__probaZegary?.size > 0 && performance.now() < koniec ? st(pytaj, 5) : ok()); pytaj(); });`;
  // Sprawdzenia „nic się nie stało” (brak żądania, brak nowego pliku): po zegarze strony jeszcze 50 ms
  // zegara karty, bo strona rozstrzyga w zdarzeniu kliknięcia, a ewentualne żądanie zaczyna się
  // w tym samym zadaniu albo po kompresji maleńkiego ZIP-a wiadomości; stan do sprawdzenia nie istnieje.
  const poPrzeliczeniu = () => js(`(async () => { ${POCZEKAJ_NA_PRZELICZENIE}
    await new Promise((ok) => (window.__probaSetTimeout ?? setTimeout)(ok, 50)); })()`);
  const wpisz = (wybor, wartosc, zdarzenie = "change") =>
    js(`(async () => { const e = document.querySelector(${JSON.stringify(wybor)}); e.value = ${JSON.stringify(wartosc)}; e.dispatchEvent(new Event(${JSON.stringify(zdarzenie)}, { bubbles: true }));
      ${zdarzenie === "input" && !/adres/.test(wybor) ? POCZEKAJ_NA_PRZELICZENIE : ""} })()`);
  // Czekanie na stan strony zamiast stałego czasu: warunek (wyrażenie JavaScript wykonywane w karcie)
  // jest sprawdzany co 5 ms, aż się spełni albo minie limit; zwraca, czy się spełnił. Wyjątek w
  // warunku (na przykład brak elementu) liczy się jak niespełniony warunek; sprawdzenie po
  // czekaniu samo czyta stan i oblewa tak jak przy stałym czasie.
  const czekajNaStan = (warunek, ms = 5000) =>
    js(`new Promise((ok) => { const koniec = performance.now() + ${ms};
      const krok = () => { let spelniony = false; try { spelniony = Boolean(${warunek}); } catch { spelniony = false; }
        if (spelniony || performance.now() >= koniec) ok(spelniony); else (window.__probaSetTimeout ?? setTimeout)(krok, 5); };
      krok(); })`);
  // Po działaniu, które zmienia listę plików (usunięcie pliku, przycisk grupy): strona zdejmuje pole
  // wyboru z użytku na czas odczytu, więc koniec odczytu to znów aktywne pole.
  const poOdczycie = async () => {
    await czekajNaStan("!document.querySelector('#wybor-plikow').disabled", 40000);
    await spokoj();
  };
  const tekstEl = (wybor) => js(`document.querySelector(${JSON.stringify(wybor)})?.textContent ?? ""`);
  const klik = async (wybor) => {
    await js(`document.querySelector(${JSON.stringify(wybor)}).click()`);
    await spokoj();
  };
  // Kliknięcie prawdziwymi zdarzeniami myszy (naciśnięcie i puszczenie w tym samym miejscu ekranu), jak u klienta: pole,
  // z którego się wychodzi, dostaje `change` między nimi, a element wymieniony w tym czasie nie dostaje kliknięcia.
  const klikMysza = async (wybor) => {
    const [x, y] = await js(`(() => { const e = document.querySelector(${JSON.stringify(wybor)}); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    for (const type of ["mousePressed", "mouseReleased"]) await strona("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    await spokoj();
  };
  const widoczny = (wybor) => js(`(() => { const e = document.querySelector(${JSON.stringify(wybor)}); return Boolean(e) && !e.hidden && e.getClientRects().length > 0; })()`);
  const bezPrzewijaniaWPoziomie = async (px) => (await js("document.documentElement.scrollWidth")) <= px;
  // Zapis i wysyłka są możliwe, gdy nie ma powodu blokady (powód stoi w kroku 6, także gdy krok
  // jest schowany); sam przycisk jest aktywny dopiero przy gotowym ZIP-ie (kroki 5 i 6).
  const zapisMozliwy = () => js("document.querySelector('#zapis-powod').textContent === ''");
  // Zapis i wysyłka, gdy jedyną przeszkodą mogą być braki pól obowiązkowych z faktury (powód brak_danych, tekst
  // faktura_brak_obowiazkowych albo, bez raportu, faktura_brak_obowiazkowych_bez_raportu): sprawdzenia, które dotyczą innych pól (ceny, opłaty, instalacja) i nie wypełniają całej faktury.
  const zapisPozaBrakami = () => js("(() => { const t = document.querySelector('#zapis-powod').textContent; return t === '' || t.startsWith('Bez tych danych nie przygotujemy raportu: ') || t.startsWith('Bez tych danych nie sprawdzimy obliczeń: '); })()");

  // Kreator.
  const krok = () => js("Number(document.querySelector('section.krok:not([hidden])')?.dataset.krok ?? 0)");
  const dalej = async () => {
    await js("document.querySelector('#kreator-dalej').click()");
    await spokoj();
  };
  const wstecz = async () => {
    await js("document.querySelector('#kreator-wstecz').click()");
    await spokoj();
  };
  // Braki z faktury zatrzymują „Dalej” w krokach 2 i 3, a bez nich zapis i wysyłka są niemożliwe, więc przejście przez te
  // kroki i zapis wymagają kompletu pól. Funkcja uzupełnia tylko puste pola podanych kroków (domyślnie obu): krok 2 (sposób
  // wyceny, sprzedawca z nazwą, miesiąc z listy z pliku albo z dwóch list), krok 3 (rodzaj ceny, grupa taryfowa z nazwą, ceny).
  // Pola już wybrane przez próbę zostają. Wartości są takie, jakie przyjmuje plik z generatora (grupa G13 z trzema cenami).
  // Pola schowanych kroków też się uzupełniają (kliknięcie i wpis działają bez wyświetlenia).
  const uzupelnijBraki = async (kroki = [2, 3]) => {
    // Fragment kodu strony: wpisuje wartość (tekst albo wyrażenie JS, gdy `wyrazenie`) w pole, o ile jest puste.
    const wpisz = (s, v, wyrazenie = false) => `{ const e = document.querySelector(${JSON.stringify(s)}); if (e && !e.value) { e.value = ${wyrazenie ? v : JSON.stringify(v)}; e.dispatchEvent(new Event("input", { bubbles: true })); } }`;
    // Krok 1: plik o nieznanym układzie wymaga operatora sieci; próba wybiera „inny albo nie wiem”.
    if (kroki.includes(1)) {
      await js(`(() => { const s = document.querySelector('#operator-pliku'); if (s && s.value === '') { s.value = 'inny'; s.dispatchEvent(new Event("change", { bubbles: true })); } })()`);
      await poPrzeliczeniu();
    }
    if (kroki.includes(2)) {
      await js(`(() => {
        const wybrany = (n) => Boolean(document.querySelector('input[name="' + n + '"]:checked'));
        const klik = (n, v) => document.querySelector('input[name="' + n + '"][value="' + v + '"]').click();
        if (!wybrany('system_rozliczenia')) klik('system_rozliczenia', 'net_billing_rce');
        if (document.querySelector('input[name="system_rozliczenia"]:checked').value === 'opusty') return;
        if (!wybrany('sprzedawca')) klik('sprzedawca', 'tauron_sprzedaz');
      })()`);
      await poPrzeliczeniu();
      await js(`(() => {
        if (document.querySelector('input[name="system_rozliczenia"]:checked').value === 'opusty') return;
        ${wpisz("#p-sprzedawca_nazwa", "Inna firma")}
        const jawne = (e) => Boolean(e) && !e.closest('[hidden]');
        const rok = String(new Date().getFullYear() - 1);
        if (document.querySelector('#p-okres-inny').checked) {
          ${wpisz("#p-okres_od", "rok + '-05-01'", true)}
          ${wpisz("#p-okres_do", "rok + '-05-31'", true)}
          return;
        }
        const lista = document.querySelector('#p-okres-lista'); const dwie = document.querySelector('[data-miesiac="okres_miesiac"]');
        if (jawne(lista) && lista.value === '') { lista.value = lista.options[1].value; lista.dispatchEvent(new Event("change", { bubbles: true })); }
        else if (jawne(dwie) && ![...dwie.querySelectorAll('select')].some((x) => x.value)) {
          dwie.querySelector('[data-czesc="miesiac"]').value = '05'; dwie.querySelector('[data-czesc="rok"]').value = rok;
          dwie.querySelector('select').dispatchEvent(new Event("change", { bubbles: true }));
        }
      })()`);
    }
    if (kroki.includes(3)) {
      await js(`(() => {
        if (document.querySelector('input[name="system_rozliczenia"]:checked')?.value === 'opusty') return;
        const wybrany = (n) => Boolean(document.querySelector('input[name="' + n + '"]:checked'));
        const klik = (n, v) => document.querySelector('input[name="' + n + '"][value="' + v + '"]').click();
        if (!wybrany('rodzaj_ceny')) klik('rodzaj_ceny', 'stala');
        // Lista grup zależy od operatora sieci (G13 jest tylko u Taurona): gdy domyślnej grupy nie ma, zostaje „inna” (bez porównania ze strefami w pliku).
        const grupa = document.querySelector('input[name="taryfa"][value=' + JSON.stringify(${JSON.stringify(grupaDomyslna)}) + ']') ? ${JSON.stringify(grupaDomyslna)} : 'inna';
        if (!wybrany('taryfa')) klik('taryfa', grupa);
      })()`);
      await poPrzeliczeniu();
      await js(`(() => {
        ${wpisz("#p-taryfa_nazwa", "Inna grupa")}
        for (const e of document.querySelectorAll('#cena-pola input')) if (!e.value) { e.value = '0,60000'; e.dispatchEvent(new Event("input", { bubbles: true })); }
      })()`);
    }
    await poPrzeliczeniu();
  };
  const kompletFormularza = () => uzupelnijBraki();
  // Przejście do kroku `n` przyciskami kreatora; false, gdy „Dalej” zatrzymało. W krokach 2 i 3 uzupełnia braki z faktury
  // (uzupelnijBraki), bo bez nich „Dalej” stoi; sprawdzenia samego zatrzymania klikają „Dalej” wprost (dalej()).
  async function naKrok(n) {
    for (let i = 0; i < 10; i++) {
      const k = await krok();
      if (k === n) return true;
      if (k < n) {
        await uzupelnijBraki([k]);
        await dalej();
      } else await wstecz();
      if ((await krok()) === k) return false;
    }
    return (await krok()) === n;
  }
  const stanKreatora = () => js(`(() => { const widac = (s) => { const e = document.querySelector(s); return Boolean(e) && !e.hidden && e.getClientRects().length > 0; };
    const s = document.querySelector('section.krok:not([hidden])');
    return { krok: Number(s?.dataset.krok ?? 0), widoczne: document.querySelectorAll('section.krok:not([hidden])').length,
      napis: document.querySelector('#kreator-krok').textContent, pasek: document.querySelectorAll('#pasek span.zrobiony').length,
      pasekUkryty: document.querySelector('#pasek').getAttribute('aria-hidden') === 'true',
      wstecz: widac('#kreator-wstecz'), dalej: widac('#kreator-dalej'), dalejAktywny: !document.querySelector('#kreator-dalej').disabled,
      fokusNaglowek: document.activeElement === s?.querySelector('h1'), przewiniecie: Math.round(window.scrollY),
      komunikat: (() => { const k = s?.querySelector('.kreator-komunikat'); return Boolean(k) && widac('section.krok:not([hidden]) .kreator-komunikat') && k.textContent; })(),
      fokus: document.activeElement === s?.querySelector('.kreator-komunikat') ? 'komunikat' : (document.activeElement?.id || document.activeElement?.tagName || '') }; })()`);
  // Pytanie przy opuszczaniu strony: zdarzenie beforeunload, które strona odwołuje.
  const pytaPrzedWyjsciem = () => js("(() => { const z = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(z); return z.defaultPrevented; })()");
  // Żądania pod /zgloszenie/ ze zdarzeń sieci karty.
  const zgloszenia = () => zdarzenia.filter((z) => z.method === "Network.requestWillBeSent" && z.params.request.url === ZGLOSZENIE).map((z) => z.params.request);
  // Żądania pod ścieżkę /zgloszenie/ pod każdą nazwą serwera (także proba.invalid).
  const zgloszeniaWszedzie = () => zdarzenia.filter((z) => z.method === "Network.requestWillBeSent" && new URL(z.params.request.url).pathname === "/zgloszenie/").length;
  // Ciało żądania jako bajty: z wpisów zdarzenia albo, gdy ich nie ma, z
  // Network.getRequestPostData. null, gdy przeglądarka nie poda ciała bez utraty bajtów.
  async function cialoZadania(z) {
    const wpisy = z.params.request.postDataEntries;
    if (wpisy?.length && wpisy.every((w) => typeof w.bytes === "string")) return Buffer.concat(wpisy.map((w) => Buffer.from(w.bytes, "base64")));
    try {
      const w = await strona("Network.getRequestPostData", { requestId: z.params.requestId });
      return w.base64Encoded ? Buffer.from(w.postData, "base64") : null;
    } catch {
      return null;
    }
  }
  // Wyrażenie odczytujące stan kroku 6 w karcie; używa go stan6 oraz odliczanie, które czyta stan
  // zegarem karty.
  const STAN6 = `(() => { const widac = (s) => { const e = document.querySelector(s); return Boolean(e) && !e.hidden && e.getClientRects().length > 0; };
    const k = document.querySelector('#wysylka-komunikat'); const b = document.querySelector('#wyslij');
    return { wysylka: widac('#widok-wysylka'), formularz: widac('#wysylka-formularz'), zapasowa: widac('#widok-zapasowa'), wyslane: widac('#widok-wyslane'),
      niedostepna: widac('#wysylka-niedostepna') && document.querySelector('#wysylka-niedostepna').textContent,
      adresBlad: widac('#adres-blad') && document.querySelector('#adres-blad').textContent, komunikat: widac('#wysylka-komunikat') && k.textContent,
      przycisk: b.textContent, aktywny: !b.disabled, wroc: widac('#zapasowa-wroc'), pokazZapasowa: widac('#zapasowa-pokaz'),
      wstecz: widac('#kreator-wstecz'), wsteczAktywny: !document.querySelector('#kreator-wstecz').disabled, dalej: widac('#kreator-dalej'),
      przyciski: widac('#kreator-przyciski'), tytul: widac('#wysylka-tytul'), adres: document.querySelector('#p-adres').value,
      fokus: document.activeElement?.id ?? '', zapisz: !document.querySelector('#zapisz').disabled,
      czekanie: widac('#wysylka-czekanie') && document.querySelector('#wysylka-czekanie').textContent }; })()`;
  const stan6 = () => js(STAN6);
  let fetchWZadaniu = null; // wynik podmiany `fetch` z ostatniego wyslijZAdresem
  // Czeka na skutek kliknięcia „Wyślij”. `ile` = 1: żądanie ma wyjść, więc czeka na zdarzenie sieci z
  // żądaniem, a gdy `doKonca`, także na koniec wysyłki (strona ustawia napis przycisku po każdej
  // odpowiedzi, więc napis inny niż „Wysyłanie…” znaczy, że odpowiedź jest już pokazana). `ile` = 0:
  // strona rozstrzyga w zdarzeniu kliknięcia (zły adres, pusta wiadomość), więc czeka tylko zegar
  // karty, żeby ewentualne żądanie zdążyło się pokazać. Zwraca liczbę nowych żądań.
  const koniecWysylki = (przycisk, ms = 10000) => czekajNaStan(`document.querySelector(${JSON.stringify(przycisk)}).textContent !== ${JSON.stringify(TEKSTY.wysylka_trwa)}`, ms);
  async function poWyslaniu(przycisk, przed, ile, doKonca) {
    if (ile === 0) {
      await poPrzeliczeniu();
      return zgloszenia().length - przed;
    }
    await czekajNa(async () => zgloszenia().length > przed, 5000);
    if (doKonca) await koniecWysylki(przycisk);
    return zgloszenia().length - przed;
  }
  // Przycisk jest aktywny dopiero przy gotowym ZIP-ie; kliknięcie nieaktywnego przycisku nic nie robi.
  const czekajNaPrzycisk = (przycisk) => czekajNaStan(`!document.querySelector(${JSON.stringify(przycisk)}).disabled`);
  async function wyslijZAdresem(adres, ile = 1, doKonca = true) {
    await wpisz("#p-adres", adres, "input");
    await czekajNaPrzycisk("#wyslij");
    const przed = zgloszenia().length;
    // Podmiana `fetch` na czas kliknięcia: czy żądanie wyszło w tym samym zadaniu co kliknięcie.
    fetchWZadaniu = await js(`(() => { const f = window.fetch; let wywolany = false; window.fetch = function (...a) { wywolany = true; return f.apply(this, a); };
      document.querySelector('#wyslij').click(); window.fetch = f; return wywolany; })()`);
    return poWyslaniu("#wyslij", przed, ile, doKonca);
  }

  // Zapisy liczone ze zdarzeń przeglądarki: plik o tej samej nazwie przeglądarka sterowana przez
  // DevTools nadpisuje, zamiast dopisać (1), więc liczba plików w katalogu nie rośnie.
  const zapisy = () => zdarzenia.filter((z) => z.method === "Browser.downloadWillBegin").length;
  const czekajNaZapis = async (przed, numer) => {
    const jest = () => readdirSync(join(PRACA, "pobrane")).includes(`prosumentlab_${numer}.zip`);
    // Plik pojawia się w katalogu, zanim przeglądarka skończy go pisać: koniec zapisu to zdarzenie
    // `Browser.downloadProgress` każdego nowego pobrania ze stanem `completed`.
    const skonczone = () => {
      const nowe = zdarzenia.filter((z) => z.method === "Browser.downloadWillBegin").slice(przed);
      return nowe.every((n) => zdarzenia.some((z) => z.method === "Browser.downloadProgress" && z.params.guid === n.params.guid && z.params.state === "completed"));
    };
    if (!await czekajNa(async () => zapisy() > przed && jest() && skonczone(), 10000)) przekroczenia["zapis pliku"]++;
    return zapisy() - przed;
  };
  const numerStrony = async () => (await tekstEl("#numer")).match(/[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}/)?.[0] ?? "";
  const D = "example.invalid";
  const SIEC = "Nie udało się wysłać zgłoszenia. Sprawdź połączenie z internetem i spróbuj jeszcze raz albo zapisz plik i wyślij go e-mailem.";
  const SERWER = "Nie udało się przyjąć zgłoszenia. Spróbuj za kilka minut albo zapisz plik i wyślij go e-mailem.";
  const LIMIT = "Z tego urządzenia albo na ten adres wysłano w ciągu ostatnich 24 godzin kilka zgłoszeń. Spróbuj później albo zapisz plik i wyślij go e-mailem.";
  const ZA_DUZY = "Przygotowany plik zgłoszenia jest za duży, żeby wysłać go przez stronę. Zapisz plik i wyślij go e-mailem.";
  const ADRES_BLAD = `Wpisz adres e-mail w postaci nazwa${"@"}domena.pl.`;

  // --- Tryb ogólny i wiadomość bez pliku ---------------------------------------------------------
  // Pliki z generatora we wszystkich układach: eBOK PGE (CSV, dwanaście miesięcy), Enea (arkusz XLSX),
  // „Pobierz dane” z eLicznika i plik o nieznanym układzie (z kolumną punktu poboru, stałą kolumną
  // z numerem licznika i kolumną opisów tekstem).
  const plakietkiStrony = () => js("[...document.querySelectorAll('.plakietka')].map(e => e.textContent)");
  const czekajNa = async (warunek, ms = 10000) => {
    const koniec = Date.now() + ms;
    for (;;) {
      if (await warunek()) return true;
      if (Date.now() >= koniec) return false;
      await czekaj(5);
    }
  };
  // Dodaje pliki i czeka, aż lista ma co najmniej `ile` pozycji, a odczyt się skończy.
  // (Koniec odczytu, czyli aktywne pole wyboru, czeka już `ustawPliki`.)
  const dodaj = async (sciezki, ile) => {
    await ustawPliki(sciezki);
    return czekajNa(async () => (await js("document.querySelectorAll('#lista-plikow > li').length")) >= ile, 40000);
  };
  // Zamiana plików zgłoszenia na podane: w kroku 1 usuwa wszystkie pliki z listy, dodaje podane i wraca do kroku, z którego
  // wyszła. Pozwala sprawdzić opusty na danych z co najmniej sześcioma miesiącami (plik ze zmianą taryfy w styczniu liczy
  // tylko miesiące od zmiany, więc jest za krótki) i wrócić do poprzednich plików z tym samym formularzem.
  const zamienPliki = async (sciezki) => {
    const k = await krok();
    await naKrok(1);
    while ((await js("document.querySelectorAll('.plik').length")) > 0) {
      await js("document.querySelector('.plik button').click()");
      await poOdczycie();
    }
    await dodaj(sciezki, sciezki.length);
    await naKrok(k);
  };
  // Karta i lista kolumn pliku z listy (według pozycji).
  const karta = (i = 0) => js(`(() => { const li = document.querySelectorAll('#lista-plikow > li')[${i}]; if (!li) return null;
    const tekst = (e, s) => e.querySelector(s)?.textContent ?? null;
    const tab = li.querySelector('.tabela-przewijana');
    return {
      plakietka: tekst(li, '.plakietka'), wiersze: tekst(li, '.dane-pliku dd'), blad: tekst(li, ':scope > .blad'),
      zdania: [...li.querySelectorAll('.plik-ogolny > p')].map((p) => p.textContent),
      uwagi: [...li.querySelectorAll('.plik-ogolny > p.uwaga')].map((p) => p.textContent),
      operator: Boolean(li.querySelector('#operator-pliku')),
      kolumny: [...li.querySelectorAll('.kolumna')].map((k) => { const pole = k.querySelector('input[type=checkbox]'); const rola = k.querySelector('.kol-rola');
        return { nazwa: k.querySelector('.kol-nazwa').textContent, rodzaj: [...k.querySelectorAll('.kol-rodzaj')].at(-1).textContent, zaznaczona: pole.checked, nieaktywna: pole.disabled,
          usunieta: k.classList.contains('usunieta'), lista: Boolean(rola?.querySelector('select')),
          rola: rola ? (rola.querySelector('select')?.selectedOptions[0].textContent ?? rola.textContent) : null,
          wartosci: tekst(k, '.kol-wartosci'), powod: tekst(k, '.kol-powod'), grupa: Boolean(k.querySelector('button')) }; }),
      tabela: tab && { naglowki: [...tab.querySelectorAll('th')].map((th) => th.textContent), wiersze: tab.querySelectorAll('tbody tr').length, przewija: tab.scrollWidth > tab.clientWidth },
    }; })()`);
  const nazwyKolumn = (k) => k.kolumny.map((c) => c.nazwa);
  // Pole wyboru i lista ról kolumny o danej nazwie (nazwa bez dopisku o liczbie kolumn grupy).
  const kolumnaDom = (nazwa) => `[...document.querySelectorAll('.kolumna')].find((k) => k.querySelector('.kol-nazwa-tekst').textContent === ${JSON.stringify(nazwa)})`;
  const kliknijKolumne = async (nazwa) => {
    await js(`${kolumnaDom(nazwa)}.querySelector('input[type=checkbox]').click()`);
    await spokoj();
  };
  const ustawListe = async (selektor, wartosc) => {
    await wpisz(selektor, wartosc, "change");
    await spokoj();
  };
  const zmienRoleKolumny = async (nazwa, wartosc) => {
    await js(`(() => { const s = ${kolumnaDom(nazwa)}.querySelector('select'); s.value = ${JSON.stringify(wartosc)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await spokoj();
  };
  const fokusId = () => js("document.activeElement?.id ?? ''");
  const zakresTekst = () => tekstEl("#zakres");
  // Zawartość pliku z podglądu w kroku 5 (zwinięte pozycje są w DOM).
  const zPodgladu = (nazwa) => js(`document.querySelector('#podglad details[data-plik="${nazwa}"] pre')?.textContent ?? ''`);
  const listaPodgladu = () => js("[...document.querySelectorAll('#podglad .lista-zip > li > details > summary .mono')].map((s) => s.textContent)");
  const TEKST = TEKSTY;
  const nazwaOp = (klucz) => TEKST.ogolny_operator_nazwa.replace("{nazwa}", TEKST.opcje_operator[klucz]);

  // Ciało ostatniego żądania jako ZIP: lista { nazwa, bajty } z czytnika testów.
  const zipZadania = async () => {
    const z = zdarzenia.filter((e) => e.method === "Network.requestWillBeSent" && e.params.request.url === ZGLOSZENIE).at(-1);
    const cialo = z ? await cialoZadania(z) : null;
    return cialo ? czytajZip(new Uint8Array(cialo)) : null;
  };
  const jsonZip = (zip, nazwa) => JSON.parse(new TextDecoder().decode(zip.find((p) => p.nazwa === nazwa).bajty));
  const naglowekZadania = (z, nazwa) => Object.entries(z?.headers ?? {}).find(([k]) => k.toLowerCase() === nazwa)?.[1];

  const probaOgolna = async (wariant, px) => {
    const w = (opis) => `${wariant}, tryb ogólny: ${opis}`;
    biezacaSzerokosc = px;
    await szerokosc(px);
    await otworz();
    const numer = await numerStrony();

    // 1. Plik PGE, dwanaście miesięcy: układ rozpoznany, karta jak plik Taurona (tekst o układzie i nazwa operatora),
    // bez listy kolumn, pól wyboru, liczby wierszy, zdania o postaci pliku i tabeli z początkiem pliku (N110).
    await dodaj([plikPge], 1);
    let k = await karta();
    sprawdz(w("pge: plik przyjęty, karta jak plik Taurona: tekst o układzie bez zdania o układzie niepotwierdzonym i nazwa operatora, nic więcej"),
      k.plakietka === "Przyjęty" && JSON.stringify(k.zdania) === JSON.stringify([TEKST.ogolny_uklad_pge, nazwaOp("pge_dystrybucja")]) && !k.operator && k.uwagi.length === 0, JSON.stringify(k.zdania));
    const elementyListy = "#lista-plikow .plik-ogolny input, #lista-plikow .plik-ogolny select, #lista-plikow .plik-ogolny button, #lista-plikow .plik-ogolny table, #lista-plikow .plik-ogolny ul, #lista-plikow .plik-ogolny dl";
    sprawdz(w("pge: karta bez liczby wierszy, listy kolumn, pól wyboru, odnośnika „Pokaż każdą kolumnę osobno”, zdania o postaci pliku i tabeli z początkiem pliku"),
      k.wiersze === null && k.kolumny.length === 0 && k.tabela === null && !(await js(`Boolean(document.querySelector(${JSON.stringify(elementyListy)}))`)) &&
      !k.zdania.includes(TEKST.ogolny_postac_doba) && !k.zdania.includes(TEKST.ogolny_podglad_tytul) && !k.zdania.includes(TEKST.ogolny_role_wstep), JSON.stringify(k));
    const zakres = await zakresTekst();
    // Plik z układem z importem w silniku ma w kroku 1 te same teksty zakresu co tryb Taurona (zakres_raport przy 12 miesiącach).
    sprawdz(w("pge: zakres jak w trybie Taurona: zakres_raport (12 pełnych miesięcy), bez tekstów trybu ogólnego"),
      // Szablon kończy się „{do}.”, a wstawka z datą ma własną kropkę po „r”, więc strona składa jedną kropkę.
      zakres === TEKST.zakres_raport.wiele.replace("{n}", "12").replace("{od}", "grudnia 2025 r.").replace("{do}.", "listopada 2026 r."), zakres);
    sprawdz(w("pge: odnośnik „Nie udało się dodać pliku? Napisz do nas” na końcu kroku, widoczny"), (await widoczny("#komentarz-tylko-pokaz")) && (await tekstEl("#komentarz-tylko-pokaz")) === TEKST.komentarz_tylko_pokaz);
    sprawdz(w("pge: bez poziomego przewijania strony"), await bezPrzewijaniaWPoziomie(px));
    await zrzut(`${wariant}-ogolny-1-pge`);

    // Kroki 2 i 3: brzmienia trybu ogólnego, bez rysunku faktury Taurona (operator PGE).
    await naKrok(2);
    const wstepFaktury = await tekstEl('#krok-faktura [data-tekst="faktura_wstep"]');
    sprawdz(w("krok 2: faktura_wstep_ogolny i brak rysunku faktury Taurona przy operatorze PGE"), wstepFaktury === TEKST.faktura_wstep_ogolny && !(await widoczny("#krok-faktura details.rysunek-pokaz")), wstepFaktury);
    sprawdz(w("krok 2: pomoc_system_ogolny"), (await tekstEl('#krok-faktura [data-tekst="pomoc_system"]')) === TEKST.pomoc_system_ogolny);
    // W trybie ogólnym pól nie opisuje rysunek: numery przy polach są ukryte, a widoczne teksty kroków 2 i 3 nie odsyłają do rysunku ani do eLicznika.
    const numeryUkryte = () => js("(() => { const n = [...document.querySelectorAll('.nr')]; return n.length > 0 && n.every((e) => e.hidden && e.getClientRects().length === 0); })()");
    // Tekst widoczny w kroku, z rozwiniętymi częściami „Co to znaczy?” (zwinięte nie wchodzą do innerText); stan zwinięcia wraca.
    const widocznyTekstKroku = (id) => js(`(() => { const k = document.querySelector(${JSON.stringify(id)}); const d = [...k.querySelectorAll('details.pomoc')];
      const byly = d.map((e) => e.open); d.forEach((e) => { e.open = true; }); const tekst = k.innerText; d.forEach((e, i) => { e.open = byly[i]; }); return tekst; })()`);
    const tekstKroku2 = await widocznyTekstKroku("#krok-faktura");
    sprawdz(w("krok 2: pomoc_okres_ogolny, numery przy polach ukryte, widoczny tekst bez słów „rysunku” i „eLicznik”"),
      (await tekstEl('#krok-faktura [data-tekst="pomoc_okres"]')) === TEKST.pomoc_okres_ogolny && (await numeryUkryte()) && !/rysunku|eLicznik/.test(tekstKroku2) && tekstKroku2.includes(TEKST.pomoc_okres_ogolny), tekstKroku2.slice(0, 300));
    await naKrok(3);
    const tekstKroku3 = await widocznyTekstKroku("#krok-cena");
    sprawdz(w("krok 3: pomoc_taryfa_ogolny i pomoc_cena_stala_ogolny, numery przy polach ukryte, widoczny tekst bez słów „rysunku” i „eLicznik”"),
      (await tekstEl('#krok-cena [data-tekst="pomoc_taryfa"]')) === TEKST.pomoc_taryfa_ogolny && (await tekstEl('#krok-cena [data-tekst="pomoc_cena_stala"]')) === TEKST.pomoc_cena_stala_ogolny &&
      (await numeryUkryte()) && !/rysunku|eLicznik/.test(tekstKroku3) && tekstKroku3.includes(TEKST.pomoc_taryfa_ogolny) && tekstKroku3.includes(TEKST.pomoc_cena_stala_ogolny), tekstKroku3.slice(0, 300));
    await naKrok(5);
    let st = await stanKreatora();
    sprawdz(w("krok 5: wynik kroków 1–4 bez błędu, krok 5 z napisem „Krok 5 z 6”"), st.krok === 5 && st.napis === "Krok 5 z 6", JSON.stringify(st));

    // Krok 5: plik układu z importem w silniku (pge_ebok) nie ma ani pola potwierdzenia (N111), ani tekstu ogolny_co_dalej:
    // cały blok jest schowany, zostają zgoda i pole uwag.
    sprawdz(w("krok 5: pge_ebok: bez ogolny_co_dalej i bez pola ogolny_potwierdzenie, uwagi pod zgodą"),
      (await js(`(() => { const b = document.querySelector('#ogolny-potwierdzenie-blok'); return b.hidden && b.getClientRects().length === 0; })()`)) &&
      !(await widocznyTekstKroku("#krok-sprawdzenie")).includes(TEKST.ogolny_co_dalej) &&
      !(await widoczny("#p-potwierdzenie")) && !(await widoczny('label[for="p-potwierdzenie"]')) &&
      (await js("document.querySelector('#p-zgoda').closest('.zgoda').nextElementSibling.nextElementSibling.dataset.pole === 'komentarz'")));
    sprawdz(w("krok 5: pole uwag z etykietą komentarz_etykieta, podpowiedzią i licznikiem „0 / 1000”"),
      (await tekstEl('label[for="p-komentarz"]')) === TEKST.komentarz_etykieta && (await tekstEl("#komentarz-pomoc")) === TEKST.komentarz_pomoc && (await tekstEl("#komentarz-licznik")) === "0 / 1000");
    // Licznik czytamy w tym samym zadaniu karty co wpisanie i zdarzenie `input`, przed zegarem przeliczenia:
    // gdyby czekało się na przeliczenie, to ono samo narysowałoby licznik i nie byłoby widać, czy strona
    // rysuje go od razu. Przeliczenie czeka dopiero potem, bo następne sprawdzenie (komunikat przy polu) go potrzebuje.
    const licznikUwag = await js(`(() => { const e = document.querySelector("#p-komentarz"); e.value = "x".repeat(1001);
      e.dispatchEvent(new Event("input", { bubbles: true })); return document.querySelector("#komentarz-licznik").textContent; })()`);
    await js(`(async () => { ${POCZEKAJ_NA_PRZELICZENIE} })()`);
    await spokoj();
    sprawdz(w("krok 5: licznik uwag nadąża od razu: „1001 / 1000”"), licznikUwag === "1001 / 1000");
    sprawdz(w("krok 5: uwagi dłuższe niż 1000 znaków: komentarz_za_dlugi przy polu"), (await tekstEl('[data-pole="komentarz"] > .blad')) === TEKST.komentarz_za_dlugi && (await widoczny('[data-pole="komentarz"] > .blad')));
    await dalej();
    st = await stanKreatora();
    sprawdz(w("krok 5: za długie uwagi zatrzymują „Dalej” z komentarz_za_dlugi, fokus na polu uwag"),
      st.krok === 5 && st.komunikat === TEKST.komentarz_za_dlugi && st.fokus === "p-komentarz", JSON.stringify(st));
    await wpisz("#p-komentarz", "Uwagi do pliku.\r\n\r\nDruga linia.", "input");
    await dalej();
    st = await stanKreatora();
    sprawdz(w("krok 5: bez potwierdzenia i z uwagami w limicie „Dalej” prowadzi do kroku 6"), st.krok === 6, JSON.stringify(st));
    await naKrok(5);
    const lista = await listaPodgladu();
    sprawdz(w("podgląd w kroku 5: pliki pomiarów i komentarz.txt jako ostatni, uwagi widać w treści"),
      lista[0] === "zgloszenie.json" && lista.at(-1) === "komentarz.txt" && lista.includes("pomiary_1.csv") && (await zPodgladu("komentarz.txt")) === "Uwagi do pliku.\n\nDruga linia.\n", lista.join(", "));
    const pomiary = await js(`(() => { const d = document.querySelector('#podglad details[data-plik="pomiary_1.csv"]'); return { opis: d.querySelector('.opis-pliku').textContent, wiersze: d.querySelector('dd').textContent, poczatek: d.querySelector('pre').textContent.split('\\n') }; })()`);
    sprawdz(w("podgląd w kroku 5: plik pomiarów z liczbą wierszy i początkiem pliku (nagłówek bez KodPP, sześć linii)"),
      pomiary.wiersze === "1095" && pomiary.poczatek.length === 6 && pomiary.poczatek[0].startsWith("DataOdczytu;Kierunek;H01;") && !pomiary.poczatek[0].includes("KodPP"), JSON.stringify(pomiary).slice(0, 200));
    sprawdz(w("podgląd w kroku 5: opis pliku pomiarów w trybie ogólnym (opis_pomiary_ogolny z nazwą pliku z listy) i opis komentarz.txt (opis_komentarz)"),
      pomiary.opis === TEKST.opis_pomiary_ogolny.replace("{nazwa}", "raport_pge.csv") &&
      (await js("document.querySelector('#podglad details[data-plik=\"komentarz.txt\"] .opis-pliku')?.textContent")) === TEKST.opis_komentarz, pomiary.opis);
    const zgloszenieJson = JSON.parse(await zPodgladu("zgloszenie.json"));
    sprawdz(w("zgloszenie.json: tryb ogólny, operator PGE, układ pge_ebok, bez klucza sprawdzone_przez_uzytkownika, zakres z dni, role i źródło układu, kolumny jak dotąd"),
      zgloszenieJson.tryb === "ogolny" && zgloszenieJson.operator === "pge_dystrybucja" && !("sprawdzone_przez_uzytkownika" in zgloszenieJson) && zgloszenieJson.pliki[0].uklad === "pge_ebok" && zgloszenieJson.pliki[0].kolumny.length === 27 &&
      zgloszenieJson.zakres.podstawa === "dni" && zgloszenieJson.pliki[0].kolumny[1].rola === "data" && zgloszenieJson.pliki[0].kolumny[1].rola_zrodlo === "uklad", JSON.stringify(zgloszenieJson).slice(0, 300));
    sprawdz(w("krok 5: opis pomiarów i podgląd bez nazwy pliku z urządzenia w pliku zgłoszenia"), !JSON.stringify(zgloszenieJson).includes("raport_pge"));
    await zrzut(`${wariant}-ogolny-2-krok5`);

    // Krok 6: tekst o plikach w trybie ogólnym i każda odpowiedź atrapy.
    await naKrok(6);
    const wysylkaCo = await tekstEl("#wysylka-co");
    sprawdz(w("krok 6: wysylka_co_ogolny z numerem zgłoszenia czcionką o stałej szerokości"),
      wysylkaCo === TEKST.wysylka_co_ogolny.replace("{numer}", numer) && (await js("document.querySelector('#wysylka-co .numer-zgloszenia')?.textContent")) === numer, wysylkaCo);
    let n = 0;
    let s6;
    for (const [lokalna, tekst, opis] of [["zly-zip", TEKST.wysylka_blad_trwaly, "400 zly_zip"], ["zabronione", TEKST.wysylka_blad_trwaly, "403"], ["zly-typ", TEKST.wysylka_blad_trwaly, "415"],
      ["za-duze", TEKST.wysylka_za_duzy, "413 za_duze"], ["limit", TEKST.wysylka_blad_limit, "429 limit"], ["niedostepne", TEKST.wysylka_blad_serwera, "503 niedostepne"]]) {
      n = await wyslijZAdresem(`${lokalna}@${D}`);
      s6 = await stan6();
      sprawdz(w(`${opis}: jedno żądanie, ${tekst.slice(0, 40)}…, przycisk znów aktywny, droga zapasowa widoczna`), n === 1 && s6.komunikat === tekst && s6.aktywny && s6.pokazZapasowa && !s6.wyslane, JSON.stringify(s6));
    }
    n = await wyslijZAdresem(`zly-adres@${D}`);
    s6 = await stan6();
    sprawdz(w("400 zly_adres: wysylka_adres_blad przy polu, bez komunikatu"), n === 1 && s6.adresBlad === ADRES_BLAD && s6.komunikat === false && s6.aktywny, JSON.stringify(s6));
    const ostatnie = zgloszenia().at(-1);
    const zip = await zipZadania();
    sprawdz(w("żądanie: X-Numer z numerem strony, w ZIP-ie zgloszenie.json (tryb ogólny, ten numer), pomiary_1.csv bez KodPP (po faktury.json, bo faktura jest uzupełniona) i komentarz.txt jako ostatni"),
      naglowekZadania(ostatnie, "x-numer") === numer && zip && zip.map((p) => p.nazwa).join(",") === "zgloszenie.json,faktury.json,pomiary_1.csv,komentarz.txt" && jsonZip(zip, "zgloszenie.json").numer === numer &&
      jsonZip(zip, "zgloszenie.json").tryb === "ogolny" && !new TextDecoder().decode(zip[2].bajty).split("\n")[0].includes("KodPP") && new TextDecoder().decode(zip[3].bajty) === "Uwagi do pliku.\n\nDruga linia.\n", zip?.map((p) => p.nazwa).join(","));
    n = await wyslijZAdresem(`bez-potwierdzenia@${D}`);
    s6 = await stan6();
    sprawdz(w("200 bez potwierdzenia: pge_ebok, ekran po wysłaniu z tekstem trybu Taurona wyslane_bez_potwierdzenia i adresem"),
      n === 1 && s6.wyslane && (await tekstEl("#wyslane-potwierdzenie")) === TEKST.wyslane_bez_potwierdzenia.replace("{adres}", `bez-potwierdzenia@${D}`), JSON.stringify(s6));
    await zrzut(`${wariant}-ogolny-3-wyslane`);

    // Odpowiedź z potwierdzeniem. Układ z importem w silniku (pge_ebok, enea_portal, plik z przycisku „Pobierz dane”) ma brzmienie
    // trybu Taurona: przy co najmniej 6 pełnych miesiącach wyslane_potwierdzenie, przy zakresie „za krótki” brzmienie „bez raportu”;
    // w kroku 5 bez ogolny_co_dalej i bez pola potwierdzenia. Plik o nieznanym układzie zostaje przy brzmieniu trybu ogólnego
    // (wyslane_potwierdzenie_ogolny), a w kroku 5 ma ogolny_co_dalej i pole potwierdzenia, które klient zaznacza przed wysyłką.
    for (const [opis, sciezka, ogolny, adres, klucz] of [
      ["pge_ebok", plikPge, false, "jan", "wyslane_potwierdzenie"],
      // Arkusz Enei za jeden miesiąc to zakres „za krótki”: ekran po wysłaniu ma teksty „bez raportu” (zgłoszenie z za krótkiego zakresu).
      ["enea_portal", plikEnea, false, "jan", "wyslane_potwierdzenie_bez_raportu"],
      ["enea_portal", plikEnea, false, "bez-potwierdzenia", "wyslane_bez_potwierdzenia_bez_raportu"],
      // Plik „Pobierz dane” za jeden miesiąc to zakres „za krótki”: teksty „bez raportu”, jak przy arkuszu Enei.
      ["elicznik_dane, jeden miesiąc", plikDane, false, "jan", "wyslane_potwierdzenie_bez_raportu"],
      ["elicznik_dane, jeden miesiąc", plikDane, false, "bez-potwierdzenia", "wyslane_bez_potwierdzenia_bez_raportu"],
      // Plik „Pobierz dane” za 6 pełnych miesięcy: teksty trybu Taurona bez „bez raportu”.
      ["elicznik_dane, 6 miesięcy", plikDaneSzescMiesiecy, false, "jan", "wyslane_potwierdzenie"],
      ["elicznik_dane, 6 miesięcy", plikDaneSzescMiesiecy, false, "bez-potwierdzenia", "wyslane_bez_potwierdzenia"],
      // Plik o nieznanym układzie: brzmienie trybu ogólnego.
      ["nieznany", plikNieznanyMiesiac, true, "jan", "wyslane_potwierdzenie_ogolny"],
      ["nieznany", plikNieznanyMiesiac, true, "bez-potwierdzenia", "wyslane_bez_potwierdzenia_ogolny"],
    ]) {
      await otworz();
      await dodaj([sciezka], 1);
      await naKrok(5);
      const blokCoDalej = await js(`(() => { const b = document.querySelector('#ogolny-potwierdzenie-blok'); return { schowany: b.hidden, tekst: b.querySelector('p').textContent, pole: !b.querySelector('#ogolny-potwierdzenie-pole').hidden }; })()`);
      sprawdz(w(`${opis}, krok 5: ${ogolny ? "ogolny_co_dalej widoczny z polem potwierdzenia" : "blok z ogolny_co_dalej schowany"}`),
        ogolny ? (!blokCoDalej.schowany && blokCoDalej.tekst === TEKST.ogolny_co_dalej && blokCoDalej.pole) : blokCoDalej.schowany, JSON.stringify(blokCoDalej));
      if (ogolny) await klik("#p-potwierdzenie");
      await naKrok(6);
      n = await wyslijZAdresem(`${adres}@${D}`);
      const potwierdzenie = await tekstEl("#wyslane-potwierdzenie");
      sprawdz(w(`200 (${adres}): ${opis}, ekran po wysłaniu z tekstem ${klucz} (${ogolny ? "tryb ogólny" : "tryb Taurona"}) i adresem`),
        n === 1 && potwierdzenie === TEKST[klucz].replace("{adres}", `${adres}@${D}`), potwierdzenie);
    }

    // 2. Arkusz XLSX od Enei: układ rozpoznany z arkusza, wiersze pominięte, liczby z arkusza.
    await otworz();
    await dodaj([plikEnea], 1);
    k = await karta();
    sprawdz(w("enea (arkusz): karta jak plik Taurona: tekst o układzie, operator, zdanie o liczbach z arkusza, wiersze pominięte („2 przed nią i 1 po niej”), bez zdania o postaci pliku"),
      k.plakietka === "Przyjęty" && JSON.stringify(k.zdania) === JSON.stringify([TEKST.ogolny_uklad_enea, nazwaOp("enea_operator"), TEKST.arkusz_liczby, "Narzędzie pominęło wiersze, które nie należą do tabeli z danymi: 2 przed nią i 1 po niej."]), JSON.stringify(k.zdania));
    sprawdz(w("enea (arkusz): bez liczby wierszy, listy kolumn, pól wyboru i tabeli z początkiem pliku"),
      k.wiersze === null && k.kolumny.length === 0 && k.tabela === null && !(await js("Boolean(document.querySelector('#lista-plikow .plik-ogolny input, #lista-plikow .plik-ogolny table, #lista-plikow .plik-ogolny ul'))")), JSON.stringify(k));
    sprawdz(w("enea (arkusz): zakres jednego miesiąca jak w trybie Taurona (zakres_za_krotki, forma „1 pełny miesiąc”)"), (await zakresTekst()) === TEKST.zakres_za_krotki.jeden.replace("{n}", "1"), await zakresTekst());
    sprawdz(w("enea (arkusz): bez poziomego przewijania strony"), await bezPrzewijaniaWPoziomie(px));
    sprawdz(w("enea (arkusz z jednym arkuszem): bez tekstu arkusz_wybrany"), !k.zdania.some((z) => z.startsWith("W tym pliku jest kilka arkuszy")));
    await zrzut(`${wariant}-ogolny-4-enea`);
    await otworz();
    await dodaj([plikDwaArkusze], 1);
    k = await karta();
    sprawdz(w("arkusz z dwoma tabelami: arkusz_wybrany z nazwą arkusza z najdłuższą tabelą jako tekst (kod HTML w nazwie nie tworzy elementów)"),
      k.zdania.includes(TEKST.arkusz_wybrany.replace("{nazwa}", "Dane <b>x")) && (await js("document.querySelectorAll('#lista-plikow b').length")) === 0 && k.wiersze === null && k.kolumny.length === 0, JSON.stringify(k.zdania));
    sprawdz(w("arkusz z dwoma tabelami (układ rozpoznany): kolejność karty: tekst układu, operator, potem uwagi pliku: arkusz_wybrany, arkusz_liczby, wiersze pominięte"),
      JSON.stringify(k.zdania) === JSON.stringify([TEKST.ogolny_uklad_enea, nazwaOp("enea_operator"), TEKST.arkusz_wybrany.replace("{nazwa}", "Dane <b>x"), TEKST.arkusz_liczby,
        "Narzędzie pominęło wiersze, które nie należą do tabeli z danymi: 2 przed nią i 1 po niej."]), JSON.stringify(k.zdania));

    // Zakres bez pełnego miesiąca. Układy z importem w silniku (plik PGE za 1–10.10.2026, arkusz Enei za dwie doby): tekst zakres_brak jak
    // w trybie Taurona, a „Dalej” w kroku 1 stoi (z takich danych nie przygotujemy raportu ani nie sprawdzimy obliczeń).
    for (const [opis, sciezka] of [["pge_ebok", plikPgeKrotki], ["enea_portal", plikEneaKrotki], ["elicznik_dane („Pobierz dane”, trzy dni)", plikDaneKrotki]]) {
      await otworz();
      await dodaj([sciezka], 1);
      sprawdz(w(`${opis} bez pełnego miesiąca: zakres_brak w kroku 1 jak w trybie Taurona`), (await zakresTekst()).startsWith(TEKST.zakres_brak), await zakresTekst());
      await dalej();
      const stoi = await stanKreatora();
      sprawdz(w(`${opis} bez pełnego miesiąca: „Dalej” stoi w kroku 1 z komunikatem zakres_brak`), (await krok()) === 1 && stoi.komunikat === TEKST.zakres_brak, JSON.stringify(stoi));
    }
    // Układ bez importu (plik o nieznanym układzie za jedną dobę): ogolny_zakres_brak, wysyłka możliwa, „Dalej” przechodzi.
    {
      await otworz();
      await dodaj([plikNieznanyJednaDoba], 1);
      sprawdz(w("nieznany bez pełnego miesiąca: ogolny_zakres_brak, nie zakres_brak"), (await zakresTekst()).startsWith(TEKST.ogolny_zakres_brak), await zakresTekst());
      await naKrok(2);
      sprawdz(w("nieznany bez pełnego miesiąca: „Dalej” przechodzi do kroku 2"), (await krok()) === 2);
    }

    // 3. „Pobierz dane” z eLicznika: układ rozpoznany, operator Tauron Dystrybucja, rysunek faktury widoczny.
    await otworz();
    await dodaj([plikDane], 1);
    k = await karta();
    sprawdz(w("pobierz dane: karta jak plik Taurona: tekst o układzie (bez drugiego zdania o zakładce Raporty) i operator, bez zdania o postaci pliku, listy kolumn i tabeli"),
      JSON.stringify(k.zdania) === JSON.stringify([TEKST.ogolny_uklad_elicznik_dane, nazwaOp("tauron_dystrybucja")]) &&
      k.wiersze === null && k.kolumny.length === 0 && k.tabela === null, JSON.stringify(k));
    await naKrok(2);
    sprawdz(w("pobierz dane: krok 2 z rysunkiem faktury Taurona (operator Tauron Dystrybucja)"), (await widoczny("#krok-faktura details.rysunek-pokaz")) && (await tekstEl('#krok-faktura [data-tekst="faktura_wstep"]')) === TEKST.faktura_wstep_ogolny);
    sprawdz(w("pobierz dane: krok 2 z numerami pól i pomoc_okres z odwołaniem do rysunku"),
      (await js("[...document.querySelectorAll('.nr')].every((e) => !e.hidden)")) && (await tekstEl('#krok-faktura [data-tekst="pomoc_okres"]')) === TEKST.pomoc_okres);

    // 4. Plik o nieznanym układzie: lista wyboru operatora, role i jednostka do poprawienia.
    await otworz();
    await dodaj([plikNieznany], 1);
    k = await karta();
    sprawdz(w("nieznany: ogolny_wstep, ogolny_role_wstep i lista operatora bez wartości wybranej z góry (siedem pozycji, pierwsza pusta)"),
      k.zdania[0] === TEKST.ogolny_wstep && k.zdania[1] === TEKST.ogolny_role_wstep && k.operator &&
      (await js("(() => { const s = document.querySelector('#operator-pliku'); return JSON.stringify([s.value, [...s.options].map((o) => o.textContent)]); })()")) === JSON.stringify(["", ["", ...Object.values(TEKST.opcje_operator)]]), JSON.stringify(k.zdania.slice(0, 2)));
    sprawdz(w("nieznany: etykieta „Kto jest Twoim operatorem sieci?” i podpowiedź pod listą"), (await tekstEl('label[for="operator-pliku"]')) === TEKST.ogolny_operator && (await tekstEl("#operator-pomoc")) === TEKST.ogolny_operator_pomoc);
    sprawdz(w("nieznany: kolumny: dane do zgłoszenia zaznaczone z listą ról, punkt poboru bez możliwości przywrócenia, numer licznika i opisy usunięte z możliwością przywrócenia"),
      JSON.stringify(nazwyKolumn(k)) === JSON.stringify(["Data i godzina", "Pobór [kWh]", "Oddanie [kWh]", "Strefa", "Punkt poboru", "Nr licznika", "Uwagi odczytu"]) &&
      k.kolumny.slice(0, 4).every((c) => c.zaznaczona && c.lista) && k.kolumny[0].rola === TEKST.opcje_rola.data_godzina && k.kolumny[1].rola === TEKST.opcje_rola.pobor && k.kolumny[2].rola === TEKST.opcje_rola.oddanie && k.kolumny[3].rola === TEKST.opcje_rola.strefa &&
      k.kolumny[4].nieaktywna && !k.kolumny[4].zaznaczona && k.kolumny[4].powod === TEKST.ogolny_powod_punkt && k.kolumny[4].wartosci === null &&
      !k.kolumny[5].nieaktywna && !k.kolumny[5].zaznaczona && k.kolumny[5].powod === TEKST.ogolny_powod_stala && k.kolumny[5].wartosci === Array(3).fill(PLATNICY_FIKCYJNI[0]).join(" · ") &&
      !k.kolumny[6].nieaktywna && !k.kolumny[6].zaznaczona && k.kolumny[6].powod === TEKST.ogolny_powod_tekst && k.kolumny[6].wartosci.split(" · ").length === 3, JSON.stringify(k.kolumny));
    sprawdz(w("nieznany: lista ról ma dwanaście pozycji z tekstów, jednostka z nagłówka (kWh), zdanie o postaci, zakres z dni bez pełnego miesiąca (pięć dób)"),
      (await js("[...document.querySelector('.kolumna select').options].map((o) => o.textContent).join('|')")) === Object.values(TEKST.opcje_rola).join("|") &&
      (await js("(() => { const s = document.querySelector('[data-akcja=\"jednostka\"]'); return [s.value, [...s.options].map((o) => o.textContent).join('|'), document.querySelector('label[for=\"' + s.id + '\"]').textContent]; })()")).join("/") === `kWh/${Object.values(TEKST.opcje_jednostka).join("|")}/${TEKST.ogolny_jednostka}` &&
      k.zdania.includes(TEKST.ogolny_postac_kolumnowy) && (await zakresTekst()).startsWith(TEKST.ogolny_zakres_brak), await zakresTekst());
    sprawdz(w("nieznany: bez poziomego przewijania strony"), await bezPrzewijaniaWPoziomie(px));
    await zrzut(`${wariant}-ogolny-5-nieznany`);
    await dalej();
    st = await stanKreatora();
    sprawdz(w("nieznany: „Dalej” bez operatora: krok 1 zostaje, ogolny_operator_brak, fokus na liście operatora"), st.krok === 1 && st.komunikat === TEKST.ogolny_operator_brak && st.fokus === "operator-pliku", JSON.stringify(st));
    // W czasie odczytu kolejnego pliku pola listy kolumn, ról, jednostki i operatora są nieaktywne (poza kolumnami bez
    // możliwości przywrócenia, które są nieaktywne zawsze), a po odczycie wracają do stanu sprzed.
    const odczytPol = await js(`(async () => {
      const stan = () => [...document.querySelectorAll('#lista-plikow input, #lista-plikow select')].map((e) => e.disabled);
      const przed = stan();
      const lista = new DataTransfer();
      lista.items.add(new File(['x'], 'odczyt.csv', { type: 'text/csv' }));
      const wejscie = document.querySelector('#wybor-plikow');
      wejscie.files = lista.files;
      wejscie.dispatchEvent(new Event('change', { bubbles: true }));
      const w = stan();
      await new Promise((ok) => { const koniec = performance.now() + 40000; const pytaj = () => { if (!document.querySelector('#wybor-plikow').disabled || performance.now() > koniec) ok(); else (window.__probaSetTimeout ?? setTimeout)(pytaj, 20); }; pytaj(); });
      return { przed, w, po: stan() };
    })()`);
    sprawdz(w("odczyt w toku: pola kolumn, ról, jednostki i operatora nieaktywne; po odczycie stan sprzed odczytu"),
      odczytPol.przed.length > 8 && odczytPol.przed.includes(false) && odczytPol.w.every(Boolean) && odczytPol.po.length === odczytPol.przed.length + 0 && JSON.stringify(odczytPol.po) === JSON.stringify(odczytPol.przed), JSON.stringify({ przed: odczytPol.przed.length, w: odczytPol.w.length, po: odczytPol.po.length }));
    await ustawListe("#operator-pliku", "enea_operator");
    sprawdz(w("nieznany: po wyborze operatora lista zostaje na wybranej pozycji, fokus na liście, komunikat znika"),
      (await js("document.querySelector('#operator-pliku').value")) === "enea_operator" && (await fokusId()) === "operator-pliku" && (await stanKreatora()).komunikat === false);
    await zmienRoleKolumny("Pobór [kWh]", "nie_wiem");
    await ustawListe('[data-akcja="jednostka"]', "Wh");
    k = await karta();
    sprawdz(w("nieznany: zmiana roli i jednostki: nowa rola na liście, jednostka wybrana, fokus przy zmianie"), k.kolumny[1].rola === TEKST.opcje_rola.nie_wiem && (await js("document.querySelector('[data-akcja=\"jednostka\"]').value")) === "Wh" && (await fokusId()).startsWith("jednostka-"), JSON.stringify(k.kolumny[1]));
    await kliknijKolumne("Nr licznika");
    k = await karta();
    sprawdz(w("nieznany: przywrócenie kolumny z możliwością przywrócenia: zaznaczona, z listą ról, w tabeli"), k.kolumny[5].zaznaczona && k.kolumny[5].lista && k.tabela.naglowki.includes("Nr licznika"), JSON.stringify(k.kolumny[5]));
    await kliknijKolumne("Nr licznika");
    // Za mało kolumn: zostaje jedna, „Dalej” zatrzymane; wracają wszystkie.
    for (const nazwa of ["Data i godzina", "Oddanie [kWh]", "Strefa"]) await kliknijKolumne(nazwa);
    k = await karta();
    await dalej();
    st = await stanKreatora();
    sprawdz(w("nieznany: jedna pozostawiona kolumna po usunięciu daty i oddania: przy pliku ogolny_brak_danych_usuniete zamiast ogolny_brak_danych, „Dalej” zatrzymane z ogolny_za_malo_kolumn, ogolny_brak_danych_usuniete i ogolny_kierunek_usuniety (wszystkie teksty, jak przy zbiegu innych zatrzymań)"),
      k.uwagi.includes(TEKST.ogolny_brak_danych_usuniete) && !k.uwagi.includes(TEKST.ogolny_brak_danych) && st.krok === 1 && st.komunikat === `${TEKST.ogolny_za_malo_kolumn} ${TEKST.ogolny_brak_danych_usuniete} ${TEKST.ogolny_kierunek_usuniety}`, JSON.stringify({ uwagi: k.uwagi, st }));
    for (const nazwa of ["Data i godzina", "Oddanie [kWh]", "Strefa"]) await kliknijKolumne(nazwa);

    // N113: usunięcie całej daty albo wszystkich kolumn z liczbami, które narzędzie zostawiało, zatrzymuje „Dalej” (zostają co najmniej dwie kolumny).
    await kliknijKolumne("Data i godzina");
    k = await karta();
    await dalej();
    st = await stanKreatora();
    sprawdz(w("nieznany: usunięta Data: przy pliku ogolny_brak_danych_usuniete, „Dalej” zatrzymane tym tekstem (bez ogolny_za_malo_kolumn), fokus na komunikacie"),
      k.uwagi.includes(TEKST.ogolny_brak_danych_usuniete) && st.krok === 1 && st.komunikat === TEKST.ogolny_brak_danych_usuniete, JSON.stringify({ uwagi: k.uwagi, st }));
    await kliknijKolumne("Data i godzina");
    k = await karta();
    sprawdz(w("nieznany: po przywróceniu Daty komunikat przy pliku znika"), !k.uwagi.includes(TEKST.ogolny_brak_danych_usuniete) && !k.uwagi.includes(TEKST.ogolny_brak_danych), JSON.stringify(k.uwagi));
    for (const nazwa of ["Pobór [kWh]", "Oddanie [kWh]"]) await kliknijKolumne(nazwa);
    k = await karta();
    await dalej();
    st = await stanKreatora();
    sprawdz(w("nieznany: usunięte kolumny z liczbami (Strefa i Data zostają): ogolny_brak_danych_usuniete i ogolny_kierunek_usuniety (usunięte pobór i oddanie), „Dalej” zatrzymane oboma tekstami"),
      k.uwagi.includes(TEKST.ogolny_brak_danych_usuniete) && k.uwagi.includes(TEKST.ogolny_kierunek_usuniety) && st.krok === 1 && st.komunikat === `${TEKST.ogolny_brak_danych_usuniete} ${TEKST.ogolny_kierunek_usuniety}`, JSON.stringify({ uwagi: k.uwagi, st }));
    await kliknijKolumne("Pobór [kWh]");
    k = await karta();
    await dalej();
    st = await stanKreatora();
    sprawdz(w("nieznany: po przywróceniu samego Poboru (Oddanie nadal usunięte) zostaje tylko ogolny_kierunek_usuniety, „Dalej” zatrzymane tym tekstem"),
      !k.uwagi.includes(TEKST.ogolny_brak_danych_usuniete) && k.uwagi.includes(TEKST.ogolny_kierunek_usuniety) && st.krok === 1 && st.komunikat === TEKST.ogolny_kierunek_usuniety, JSON.stringify({ uwagi: k.uwagi, st }));
    await kliknijKolumne("Oddanie [kWh]");
    k = await karta();
    await dalej();
    st = await stanKreatora();
    sprawdz(w("nieznany: po przywróceniu obu kolumn z liczbami komunikaty przy pliku znikają, „Dalej” przechodzi do kroku 2"), !k.uwagi.includes(TEKST.ogolny_kierunek_usuniety) && !k.uwagi.includes(TEKST.ogolny_brak_danych_usuniete) && st.krok === 2, JSON.stringify({ uwagi: k.uwagi, st }));
    sprawdz(w("nieznany: operator wybrany, dwie kolumny i więcej: „Dalej” prowadzi do kroku 2"), st.krok === 2, JSON.stringify(st));
    sprawdz(w("nieznany: przy operatorze Enea nie ma rysunku faktury Taurona"), !(await widoczny("#krok-faktura details.rysunek-pokaz")));
    sprawdz(w("nieznany, operator Enea, krok 2: numery pól ukryte, pomoc_okres_ogolny"), (await numeryUkryte()) && (await tekstEl('#krok-faktura [data-tekst="pomoc_okres"]')) === TEKST.pomoc_okres_ogolny);
    await naKrok(1);
    await ustawListe("#operator-pliku", "tauron_dystrybucja");
    await naKrok(2);
    sprawdz(w("nieznany: po zmianie operatora na Tauron Dystrybucja rysunek faktury jest widoczny"), await widoczny("#krok-faktura details.rysunek-pokaz"));
    // Tryb ogólny z operatorem Tauron Dystrybucja: rysunek widoczny, więc numery pól i podpowiedzi z odwołaniem do rysunku jak w
    // trybie Taurona, a brzmienia zależne od trybu (wstęp, system rozliczenia) zostają ogólne.
    const numeryWidoczne = () => js("(() => { const n = [...document.querySelectorAll('.nr')]; return n.length > 0 && n.every((e) => !e.hidden); })()");
    sprawdz(w("nieznany, operator Tauron Dystrybucja, krok 2: numery pól widoczne, pomoc_okres z odwołaniem do rysunku, wstęp i system nadal _ogolny"),
      (await numeryWidoczne()) && (await tekstEl('#krok-faktura [data-tekst="pomoc_okres"]')) === TEKST.pomoc_okres &&
      (await tekstEl('#krok-faktura [data-tekst="faktura_wstep"]')) === TEKST.faktura_wstep_ogolny && (await tekstEl('#krok-faktura [data-tekst="pomoc_system"]')) === TEKST.pomoc_system_ogolny);
    // Sprzedawca steruje rysunkiem także w trybie ogólnym: Tauron Sprzedaż zostawia rysunek (wstęp i system nadal _ogolny, bo tryb
    // jest ogólny), PGE Obrót go chowa razem z numerami pól. Wybór sprzedawcy zdejmujemy na końcu, żeby dalsze sprawdzenia
    // zaczynały od stanu bez wyboru jak dotąd.
    const widokSprzedawcy = async () => ({
      rysunek: await widoczny("#krok-faktura details.rysunek-pokaz"), numery: await numeryWidoczne(),
      wstep: (await tekstEl('#krok-faktura [data-tekst="faktura_wstep"]')) === TEKST.faktura_wstep_ogolny,
      system: (await tekstEl('#krok-faktura [data-tekst="pomoc_system"]')) === TEKST.pomoc_system_ogolny,
    });
    await klik('input[name="sprzedawca"][value="tauron_sprzedaz"]');
    let widokSp = await widokSprzedawcy();
    sprawdz(w("nieznany, operator Tauron Dystrybucja, sprzedawca Tauron Sprzedaż: rysunek i numery pól widoczne, faktura_wstep i pomoc_system w brzmieniu _ogolny"),
      widokSp.rysunek && widokSp.numery && widokSp.wstep && widokSp.system, JSON.stringify(widokSp));
    await klik('input[name="sprzedawca"][value="pge_obrot"]');
    widokSp = await widokSprzedawcy();
    sprawdz(w("nieznany, operator Tauron Dystrybucja, sprzedawca PGE Obrót: rysunek i numery pól schowane, faktura_wstep i pomoc_system w brzmieniu _ogolny"),
      !widokSp.rysunek && !widokSp.numery && widokSp.wstep && widokSp.system, JSON.stringify(widokSp));
    await js("(() => { const r = document.querySelector('input[name=\"sprzedawca\"]:checked'); r.checked = false; r.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await spokoj();
    widokSp = await widokSprzedawcy();
    sprawdz(w("nieznany, operator Tauron Dystrybucja, bez wybranego sprzedawcy: rysunek i numery pól znów widoczne"), widokSp.rysunek && widokSp.numery && widokSp.wstep && widokSp.system, JSON.stringify(widokSp));
    // Tryb ogólny: przy Pstryku wstęp kroku 2 to faktura_wstep_pstryk, a po zmianie sprzedawcy wraca brzmienie ogólne.
    const wstepKroku2 = () => tekstEl('#krok-faktura [data-tekst="faktura_wstep"]');
    await klik('input[name="sprzedawca"][value="pstryk"]');
    const wstepPstryk = await wstepKroku2();
    await klik('input[name="sprzedawca"][value="pge_obrot"]');
    sprawdz(w("nieznany: wstęp kroku 2 po wyborze Pstryka to faktura_wstep_pstryk, po zmianie sprzedawcy faktura_wstep_ogolny"),
      wstepPstryk === TEKST.faktura_wstep_pstryk && (await wstepKroku2()) === TEKST.faktura_wstep_ogolny, wstepPstryk);
    await js("(() => { const r = document.querySelector('input[name=\"sprzedawca\"]:checked'); r.checked = false; r.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await spokoj();
    await naKrok(3);
    sprawdz(w("nieznany, operator Tauron Dystrybucja, krok 3: rysunek i numery pól widoczne, pomoc_taryfa i pomoc_cena_stala z odwołaniem do rysunku"),
      (await widoczny("#krok-cena details.rysunek-pokaz")) && (await numeryWidoczne()) && (await tekstEl('#krok-cena [data-tekst="pomoc_taryfa"]')) === TEKST.pomoc_taryfa &&
      (await tekstEl('#krok-cena [data-tekst="pomoc_cena_stala"]')) === TEKST.pomoc_cena_stala);
    await naKrok(5);
    sprawdz(w("nieznany, krok 5: ogolny_co_dalej i niezaznane pole potwierdzenia z etykietą ogolny_potwierdzenie"),
      (await js(`(() => { const b = document.querySelector('#ogolny-potwierdzenie-blok'); return !b.hidden && b.querySelector('p').textContent === ${JSON.stringify(TEKST.ogolny_co_dalej)} && b.querySelector('label').textContent === ${JSON.stringify(TEKST.ogolny_potwierdzenie)} && !b.querySelector('input').checked; })()`)) && (await widoczny("#p-potwierdzenie")));
    await dalej();
    st = await stanKreatora();
    sprawdz(w("nieznany, krok 5: „Dalej” bez potwierdzenia: krok 5 zostaje, ogolny_potwierdzenie_brak, fokus na polu potwierdzenia"),
      st.krok === 5 && st.komunikat === TEKST.ogolny_potwierdzenie_brak && st.fokus === "p-potwierdzenie", JSON.stringify(st));
    await klik("#p-potwierdzenie");
    const nieznanyJson = JSON.parse(await zPodgladu("zgloszenie.json"));
    const kolumnyJson = nieznanyJson.pliki[0].kolumny;
    sprawdz(w("zgloszenie.json (nieznany): operator z listy, jednostka Wh ze źródłem klient, rola nie_wiem ze źródłem klient, rola z narzędzia"),
      nieznanyJson.operator === "tauron_dystrybucja" && nieznanyJson.sprawdzone_przez_uzytkownika === true && nieznanyJson.pliki[0].opis_ukladu.jednostka === "Wh" && nieznanyJson.pliki[0].opis_ukladu.jednostka_zrodlo === "klient" &&
      kolumnyJson[1].rola === "nie_wiem" && kolumnyJson[1].rola_zrodlo === "klient" && kolumnyJson[0].rola === "data_godzina" && kolumnyJson[0].rola_zrodlo === "narzedzie" && nieznanyJson.zakres === undefined,
      JSON.stringify(nieznanyJson.pliki[0]).slice(0, 400));
    sprawdz(w("zgloszenie.json (nieznany): kolumna punktu poboru i stała bez roli, nazwa nagłówka bez numeru"), kolumnyJson[4].zostaje === false && kolumnyJson[4].rola === undefined && kolumnyJson[5].zostaje === false && kolumnyJson[5].powod === "stala" && !JSON.stringify(nieznanyJson).includes(PPE_FIKCYJNE[0]));
    sprawdz(w("krok 5 (nieznany): pomiary_1.csv bez usuniętych kolumn w początku pliku"), !(await zPodgladu("pomiary_1.csv")).includes("Punkt poboru") && !(await zPodgladu("pomiary_1.csv")).includes("Nr licznika"));

    // Zmiana roli w kroku 1 też odznacza potwierdzenie z kroku 5.
    await naKrok(1);
    await zmienRoleKolumny("Pobór [kWh]", "pobor");
    await naKrok(5);
    sprawdz(w("nieznany: po zmianie roli w kroku 1 potwierdzenie z kroku 5 odznaczone"), !(await js("document.querySelector('#p-potwierdzenie').checked")));
    // Zmiana kolumn też odznacza potwierdzenie; klient potwierdza to, co widzi teraz.
    await klik("#p-potwierdzenie");
    sprawdz(w("nieznany: potwierdzenie zaznaczone przed zmianą kolumn"), await js("document.querySelector('#p-potwierdzenie').checked"));
    await naKrok(1);
    await kliknijKolumne("Nr licznika");
    await kliknijKolumne("Nr licznika");
    await naKrok(5);
    sprawdz(w("nieznany: po zmianie kolumn w kroku 1 potwierdzenie odznaczone, „Dalej” znów wymaga potwierdzenia"), !(await js("document.querySelector('#p-potwierdzenie').checked")) && (await dalej(), (await krok()) === 5));

    // Plik o nieznanym układzie z 24 kolumnami godzin: grupa jako jedna pozycja z listą ról, rozwijanie, tabela przewijana palcem.
    await otworz();
    await dodaj([plikNieznanyDoba], 1);
    k = await karta();
    sprawdz(w("nieznany z godzinami: kolumny Data i grupa „H01 – H24 (24 kolumny)” jako jedna pozycja z jednym polem wyboru i listą ról"),
      JSON.stringify(nazwyKolumn(k)) === JSON.stringify(["Data", "H01 – H24 (24 kolumny)"]) && k.kolumny[1].grupa && k.kolumny[1].zaznaczona && !k.kolumny[1].nieaktywna && k.kolumny[1].lista && k.kolumny[1].rola === TEKST.opcje_rola.godziny_doby, JSON.stringify(k.kolumny));
    sprawdz(w("nieznany z godzinami: zdanie o postaci pliku, tytuł i tabela z pięcioma wierszami"),
      k.zdania.includes(TEKST.ogolny_postac_doba) && k.zdania.includes(TEKST.ogolny_podglad_tytul) && k.tabela.wiersze === 5 && k.tabela.naglowki.length === 25 && k.tabela.naglowki[0] === "Data", JSON.stringify(k.tabela));
    if (px < 600) {
      // Szeroka tabela przewija się dotykiem w poziomie we własnej ramce, a strona stoi.
      sprawdz(w("nieznany z godzinami: tabela z początkiem pliku szersza niż ramka"), k.tabela.przewija, JSON.stringify(k.tabela));
      // Gest to zdarzenia dotyku wysyłane wprost (dotknięcie, kilka przesunięć, puszczenie) przy włączonej
      // emulacji dotyku; gotowy gest przeglądarki (Input.synthesizeScrollGesture) bywa na Linuksie bez
      // ekranu nieskuteczny. Punkt jest liczony dopiero po ustaniu przewijania strony do tabeli (dwie
      // klatki bez zmiany położenia) i musi trafiać w samą tabelę, nie w element nad nią.
      const przed = await js(`(async () => { const t = document.querySelector('.plik-ogolny .tabela-przewijana'); t.scrollIntoView({ block: 'center', behavior: 'instant' });
        const klatka = () => new Promise((ok) => requestAnimationFrame(() => ok()));
        let r = t.getBoundingClientRect();
        for (let i = 0; i < 60; i++) { await klatka(); const n = t.getBoundingClientRect(); const stoi = n.top === r.top && n.left === r.left; r = n; if (stoi && i > 1) break; }
        const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2), trafiony = document.elementFromPoint(x, y);
        window.__probaDotyk = { start: 0, move: 0, end: 0, cancel: 0 };
        for (const [zdarzenie, klucz] of [["touchstart", "start"], ["touchmove", "move"], ["touchend", "end"], ["touchcancel", "cancel"]]) t.addEventListener(zdarzenie, () => { window.__probaDotyk[klucz]++; }, { passive: true });
        return { x, y, przesuniecie: t.scrollLeft, wTabeli: Boolean(trafiony && t.contains(trafiony)), trafiony: trafiony ? trafiony.tagName : null, maxTouchPoints: navigator.maxTouchPoints, coarse: matchMedia('(pointer: coarse)').matches }; })()`);
      sprawdz(w("nieznany z godzinami: punkt gestu trafia w tabelę z początkiem pliku"), przed.wTabeli, JSON.stringify(przed));
      const dotyk = (type, x, id = 1) => strona("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: przed.y, id }] });
      await dotyk("touchStart", przed.x);
      for (let i = 1; i <= 12; i++) {
        await dotyk("touchMove", przed.x - i * 20);
        // Stała przerwa: tempo ruchu palca (20 ms między punktami gestu), nie czekanie na skutek.
        await czekaj(20);
      }
      await dotyk("touchEnd", przed.x - 240);
      await czekajNaStan("document.querySelector('.plik-ogolny .tabela-przewijana').scrollLeft > 0", 3000);
      // Stała przerwa: animacja przewijania po geście dotykowym nie ma stanu, na który dałoby się czekać
      // (położenie zmienia się do ustania ruchu), a sprawdzenie niżej czyta położenie końcowe.
      await czekaj(300);
      const po = await js("(() => { const t = document.querySelector('.plik-ogolny .tabela-przewijana'); return { przesuniecie: t.scrollLeft, stronaX: window.scrollX, szerokosc: document.documentElement.scrollWidth, zdarzenia: window.__probaDotyk }; })()");
      sprawdz(w("nieznany z godzinami: przesunięcie palcem przewija tabelę w poziomie we własnej ramce, strona nie przewija się w bok"), przed.przesuniecie === 0 && po.przesuniecie > 0 && po.stronaX === 0 && po.szerokosc <= px, JSON.stringify({ przed, po }));
    }
    await js("document.querySelector('.kolumna button').click()");
    await spokoj();
    k = await karta();
    sprawdz(w("nieznany z godzinami: „Pokaż każdą kolumnę osobno”: 25 pozycji, bez grupy, fokus na kolumnie H01"), k.kolumny.length === 25 && k.kolumny.every((c) => !c.grupa) && k.kolumny[1].nazwa === "H01" && (await fokusId()).startsWith("kol-"), JSON.stringify(nazwyKolumn(k).slice(0, 4)));
    await kliknijKolumne("H05");
    k = await karta();
    sprawdz(w("nieznany z godzinami: usunięcie kolumny „H05”: pozycja przekreślona bez roli i bez dopisku powodu, nagłówek tabeli bez niej, fokus na polu"),
      k.kolumny[5].usunieta && !k.kolumny[5].zaznaczona && !k.kolumny[5].nieaktywna && k.kolumny[5].rola === null && k.kolumny[5].powod === null && !k.tabela.naglowki.includes("H05") && (await fokusId()) === "kol-1-k5", JSON.stringify(k.kolumny[5]));
    await kliknijKolumne("H05");
    k = await karta();
    sprawdz(w("nieznany z godzinami: przywrócenie kolumny: zaznaczona, rola wraca, nagłówek tabeli ją ma"), k.kolumny[5].zaznaczona && !k.kolumny[5].usunieta && k.kolumny[5].rola === TEKST.opcje_rola.godziny_doby && k.tabela.naglowki.includes("H05"), JSON.stringify(k.kolumny[5]));

    // Plik bez kolumny z datą od początku: uwaga ogolny_brak_danych przy pliku, „Dalej” nie jest zatrzymane (N113).
    await otworz();
    await dodaj([plikBezCzasu], 1);
    await ustawListe("#operator-pliku", "inny");
    k = await karta();
    await dalej();
    st = await stanKreatora();
    sprawdz(w("nieznany bez kolumny z datą od początku: ogolny_brak_danych przy pliku, bez ogolny_brak_danych_usuniete, „Dalej” przechodzi do kroku 2"),
      k.uwagi.includes(TEKST.ogolny_brak_danych) && !k.uwagi.includes(TEKST.ogolny_brak_danych_usuniete) && st.krok === 2, JSON.stringify({ uwagi: k.uwagi, st }));

    // N115: usunięcie kolumny Oddanie (jedynej z rolą oddanie w zgłoszeniu) zatrzymuje „Dalej” tekstem przy pliku; przywrócenie puszcza.
    const zakresMiesiaca = "Pliki obejmują 1 pełny miesiąc z rzędu, od października 2026 r. do października 2026 r.";
    await otworz();
    await dodaj([plikNieznanyMiesiac], 1);
    await ustawListe("#operator-pliku", "inny");
    await kliknijKolumne("Oddanie [kWh]");
    k = await karta();
    // Usuniętej kolumny nie da się opisać rolą: lista ról jest tylko przy kolumnach, które zostają. Wyjście, gdy narzędzie
    // źle rozpoznało kolumnę, to przywrócenie, zmiana roli i ponowne usunięcie (sprawdzane niżej).
    const oddanieUsuniete = k.kolumny.find((c) => c.nazwa === "Oddanie [kWh]");
    sprawdz(w("N115 nieznany: usunięta kolumna nie ma listy ról (rolę zmienia się po przywróceniu)"), oddanieUsuniete.usunieta && !oddanieUsuniete.lista && oddanieUsuniete.rola === null, JSON.stringify(oddanieUsuniete));
    await dalej();
    st = await stanKreatora();
    sprawdz(w("N115 nieznany: usunięte Oddanie: przy pliku ogolny_kierunek_usuniety (styl uwagi), bez ogolny_brak_danych_usuniete, „Dalej” zatrzymane tym tekstem i fokus na komunikacie"),
      k.uwagi.includes(TEKST.ogolny_kierunek_usuniety) && !k.uwagi.includes(TEKST.ogolny_brak_danych_usuniete) && st.krok === 1 && st.komunikat === TEKST.ogolny_kierunek_usuniety, JSON.stringify({ uwagi: k.uwagi, st }));
    await kliknijKolumne("Oddanie [kWh]");
    k = await karta();
    await dalej();
    st = await stanKreatora();
    sprawdz(w("N115 nieznany: po przywróceniu Oddania tekst przy pliku znika, „Dalej” przechodzi do kroku 2"), !k.uwagi.includes(TEKST.ogolny_kierunek_usuniety) && st.krok === 2, JSON.stringify({ uwagi: k.uwagi, st }));
    // Zmiana roli Oddania na „coś innego” przed usunięciem: kolumna ze zmienioną rolą nie zatrzymuje (wyjście, gdy narzędzie źle ją rozpoznało).
    await naKrok(1);
    await zmienRoleKolumny("Oddanie [kWh]", "inna");
    await kliknijKolumne("Oddanie [kWh]");
    k = await karta();
    await dalej();
    st = await stanKreatora();
    sprawdz(w("N115 nieznany: Oddanie ze zmienioną rolą (inna) i usunięte: bez ogolny_kierunek_usuniety, „Dalej” przechodzi, zakres bez obu kierunków (ogolny_zakres_kierunek)"),
      !k.uwagi.includes(TEKST.ogolny_kierunek_usuniety) && st.krok === 2, JSON.stringify({ uwagi: k.uwagi, st }));
    await naKrok(1);
    sprawdz(w("N115 nieznany: z samym poborem zakres to ogolny_zakres_kierunek, bez pełnych miesięcy"), (await zakresTekst()).startsWith(TEKST.ogolny_zakres_kierunek), await zakresTekst());

    // N116: zakres pliku nieznanego z dni: tekst ogolny_zakres_miesiace i lista miesięcy w kroku 2 (październik); bez daty zakres znika.
    await otworz();
    await dodaj([plikNieznanyMiesiac], 1);
    await ustawListe("#operator-pliku", "inny");
    sprawdz(w("N116 nieznany: zakres z dni: ogolny_zakres_miesiace (1 pełny miesiąc, październik 2026), bez zakres_niepelny (ostatni wiersz z północą 1 listopada to skrajna doba, która się nie liczy)"),
      (await zakresTekst()) === zakresMiesiaca && (await js("[...document.querySelectorAll('#zakres > p')].length")) === 1, await zakresTekst());
    await naKrok(2);
    const pozycjeMiesiecy = await js("(() => { const l = document.querySelector('#p-okres-lista'); return { widac: !l.hidden && l.getClientRects().length > 0, pozycje: [...l.options].map((o) => o.textContent) }; })()");
    sprawdz(w("N116 nieznany: krok 2: lista pełnych miesięcy z pliku z samym październikiem 2026 (jak przy układach rozpoznanych)"),
      pozycjeMiesiecy.widac && JSON.stringify(pozycjeMiesiecy.pozycje.slice(1, -1)) === JSON.stringify(["październik 2026"]), JSON.stringify(pozycjeMiesiecy));
    await naKrok(1);
    await zmienRoleKolumny("Data i godzina", "inna");
    sprawdz(w("N116 nieznany: rola daty zmieniona na „coś innego”: zakres liczony od nowa, wraca ogolny_zakres"), (await zakresTekst()) === TEKST.ogolny_zakres, await zakresTekst());
    await naKrok(2);
    sprawdz(w("N116 nieznany: bez zakresu krok 2 nie ma listy miesięcy z pliku (dwie listy)"), !(await js("(() => { const l = document.querySelector('#p-okres-lista'); return !l.hidden && l.getClientRects().length > 0; })()")));
    await naKrok(1);
    await zmienRoleKolumny("Data i godzina", "data_godzina");
    sprawdz(w("N116 nieznany: rola daty z propozycji: zakres wraca"), (await zakresTekst()).startsWith(zakresMiesiaca), await zakresTekst());

    // N117: zmiana roli Oddania na pobór: ostrzeżenie ogolny_rola_powtorzona z nazwą roli, bez zatrzymania „Dalej”.
    const powtorzona = (rola) => TEKST.ogolny_rola_powtorzona.replace("{rola}", rola);
    await zmienRoleKolumny("Oddanie [kWh]", "pobor");
    k = await karta();
    await dalej();
    st = await stanKreatora();
    sprawdz(w("N117 nieznany: Oddanie jako pobór: przy pliku jedno zdanie ogolny_rola_powtorzona z „energia pobrana z sieci” (styl uwagi), zakres ogolny_zakres_kierunek, „Dalej” przechodzi"),
      k.uwagi.filter((u) => u.startsWith("Przy kilku kolumnach")).join("|") === powtorzona(TEKST.opcje_rola.pobor) && (await naKrok(1), (await zakresTekst()).startsWith(TEKST.ogolny_zakres_kierunek)) && st.krok === 2, JSON.stringify({ uwagi: k.uwagi, st }));
    await zmienRoleKolumny("Oddanie [kWh]", "oddanie");
    k = await karta();
    sprawdz(w("N117 nieznany: powrót do propozycji zdejmuje ostrzeżenie"), !k.uwagi.some((u) => u.startsWith("Przy kilku kolumnach")), JSON.stringify(k.uwagi));

    // Plik, którego plik wyjściowy nie przechodzi bezpiecznika po przywróceniu kolumny przez klienta: karta z listą kolumn
    // zostaje (z komunikatem bezpiecznika), klient odznacza kolumnę i błąd znika.
    await otworz();
    await dodaj([plikBlokada], 1);
    k = await karta();
    sprawdz(w("blokada po przywróceniu kolumny: przed przywróceniem plik przyjęty, kolumna „Opis odczytu” usunięta z możliwością przywrócenia"),
      k.plakietka === "Przyjęty" && k.kolumny.at(-1).nazwa === "Opis odczytu" && !k.kolumny.at(-1).zaznaczona && !k.kolumny.at(-1).nieaktywna, JSON.stringify(k.kolumny.at(-1)));
    await kliknijKolumne("Opis odczytu");
    k = await karta();
    sprawdz(w("blokada po przywróceniu kolumny: plik odrzucony z komunikatem blad_bezpiecznik, lista kolumn i tabela zostają, kolumna zaznaczona do odznaczenia"),
      k.plakietka === "Odrzucony" && (k.blad ?? "").includes("nadal jest coś, co wygląda na numer albo adres e-mail") && k.kolumny.length === 4 && k.kolumny.at(-1).zaznaczona && !k.kolumny.at(-1).nieaktywna && k.tabela?.wiersze === 5, JSON.stringify({ blad: k.blad, kolumny: k.kolumny.length }));
    sprawdz(w("blokada po przywróceniu kolumny: fokus zostaje na polu kolumny (element istnieje po odświeżeniu listy), „Dalej” zatrzymane blokadą"),
      (await fokusId()).startsWith("kol-") && (await (async () => { await dalej(); const s = await stanKreatora(); return s.krok === 1 && s.komunikat.includes("nadal jest coś"); })()));
    await kliknijKolumne("Opis odczytu");
    k = await karta();
    sprawdz(w("blokada po odznaczeniu kolumny: plik znów przyjęty, bez komunikatu"), k.plakietka === "Przyjęty" && k.blad === null, JSON.stringify({ p: k.plakietka, b: k.blad }));

    // 5. Raport z eLicznika (tryb Taurona): pole uwag jest w każdym trybie, komentarz.txt jest ostatni w podglądzie,
    // a potwierdzenie trybu ogólnego się nie pokazuje.
    await otworz();
    await dodaj([plikStyczen], 1);
    await naKrok(5);
    sprawdz(w("tryb Taurona, krok 5: brak potwierdzenia trybu ogólnego, jest pole uwag"), !(await widoczny("#ogolny-potwierdzenie-blok")) && (await widoczny("#p-komentarz")));
    await wpisz("#p-komentarz", "Uwaga do raportu.", "input");
    sprawdz(w("tryb Taurona, krok 5: komentarz.txt jako ostatni plik w podglądzie, zgłoszenie z komentarzem nie ma potwierdzenia trybu ogólnego"),
      (await listaPodgladu()).at(-1) === "komentarz.txt" && JSON.parse(await zPodgladu("zgloszenie.json")).tryb === "tauron");
    await dalej();
    sprawdz(w("tryb Taurona: „Dalej” z krokiem 5 bez potwierdzenia przechodzi do kroku 6"), (await krok()) === 6);

    // 6. Plik, którego przeglądarka nie dała odczytać (arrayBuffer odrzuca obietnicę): tekst zależy od trybu zgłoszenia.
    // Tryb ogólny i tryb jeszcze nieznany dostają tekst neutralny, tryb Taurona zostaje przy tekście o eLiczniku.
    const psujOdczyt = () => js("Blob.prototype.arrayBuffer = () => Promise.reject(new Error('próba: plik nie do odczytu'))");
    await otworz();
    await psujOdczyt();
    await dodaj([plikPge], 1);
    k = await karta();
    sprawdz(w("plik nieczytelny dla przeglądarki, tryb nieznany: plakietka „Odrzucony” i blad_nieznany_ogolny"), k.plakietka === "Odrzucony" && k.blad === TEKST.blad_nieznany_ogolny, JSON.stringify({ p: k.plakietka, b: k.blad }));
    await otworz();
    await dodaj([plikPge], 1);
    await psujOdczyt();
    await dodaj([plikKopia], 2);
    k = await karta(1);
    sprawdz(w("plik nieczytelny dla przeglądarki, zgłoszenie w trybie ogólnym: blad_nieznany_ogolny"), (await karta(0)).plakietka === "Przyjęty" && k.plakietka === "Odrzucony" && k.blad === TEKST.blad_nieznany_ogolny, JSON.stringify({ p: k.plakietka, b: k.blad }));
    await otworz();
    await dodaj([plikStyczen], 1);
    await psujOdczyt();
    await dodaj([plikPge], 2);
    k = await karta(1);
    sprawdz(w("plik nieczytelny dla przeglądarki, zgłoszenie w trybie Taurona: blad_nieznany o eLiczniku, jak dotąd"), (await karta(0)).plakietka === "Przyjęty" && k.plakietka === "Odrzucony" && k.blad === TEKST.blad_nieznany, JSON.stringify({ p: k.plakietka, b: k.blad }));
    await otworz();
  };

  // Wiadomość bez pliku: jeden ekran zamiast sześciu kroków, ten sam sposób wysyłania.
  const probaWiadomosci = async (wariant, px) => {
    const w = (opis) => `${wariant}, wiadomość bez pliku: ${opis}`;
    biezacaSzerokosc = px;
    await szerokosc(px);
    await otworz();
    const numerKreatora = await numerStrony();
    const odZadan = zgloszenia().length;
    const widokWiadomosci = () => js(`(() => { const widac = (s) => { const e = document.querySelector(s); return Boolean(e) && !e.hidden && e.getClientRects().length > 0; };
      const kroki = [...document.querySelectorAll('section.krok')].filter((s) => !s.hidden).length;
      return { ekran: widac('#ekran-wiadomosc'), kroki, pasek: widac('#pasek'), przyciski: widac('#kreator-przyciski'), napis: document.querySelector('#kreator-krok').textContent,
        tytul: document.querySelector('#wiadomosc-tytul').textContent, wstep: widac('#wiadomosc-wstep') && document.querySelector('#wiadomosc-wstep').textContent,
        pola: widac('#wiadomosc-pola'), niedostepna: widac('#wiadomosc-niedostepna') && document.querySelector('#wiadomosc-niedostepna').textContent, odcisk: widac('#wiadomosc-odcisk'),
        wyslij: widac('#w-wyslij'), wyslijAktywny: !document.querySelector('#w-wyslij').disabled, wyslijNapis: document.querySelector('#w-wyslij').textContent, wroc: widac('#w-wroc'),
        wiadomoscBlad: widac('#w-komentarz-blad') && document.querySelector('#w-komentarz-blad').textContent, adresBlad: widac('#w-adres-blad') && document.querySelector('#w-adres-blad').textContent,
        komunikat: widac('#w-komunikat') && document.querySelector('#w-komunikat').textContent, licznik: document.querySelector('#w-komentarz-licznik').textContent,
        czekanie: widac('#w-czekanie') && document.querySelector('#w-czekanie').textContent,
        bez: widac('#w-bez-potwierdzenia') && document.querySelector('#w-bez-potwierdzenia').textContent, odciskAktywny: !document.querySelector('#w-odcisk').disabled,
        odciskZaznaczony: document.querySelector('#w-odcisk').checked, numerPomoc: document.querySelector('#wiadomosc-wyslane .ramka-numer span:last-child').textContent,
        wyslana: widac('#wiadomosc-wyslane'), wyslanaTytul: document.querySelector('#w-wyslane-tytul').textContent, wyslanaNumer: document.querySelector('#w-wyslane-numer').textContent,
        wyslanaPotwierdzenie: document.querySelector('#w-wyslane-potwierdzenie').textContent, wyslanaAdres: document.querySelector('#w-wyslane-potwierdzenie strong')?.textContent ?? null,
        fokus: document.activeElement?.id ?? '' }; })()`);
    const wyslijWiadomosc = async (adres, ile = 1, doKonca = true) => {
      await wpisz("#w-adres", adres, "input");
      await czekajNaPrzycisk("#w-wyslij");
      const przed = zgloszenia().length;
      await js("document.querySelector('#w-wyslij').click()");
      return poWyslaniu("#w-wyslij", przed, ile, doKonca);
    };

    // Wejście bez próby dodania pliku: nie ma opisu układu, jest operator, wiadomość, adres i ramka.
    await klik("#komentarz-tylko-pokaz");
    let v = await widokWiadomosci();
    sprawdz(w("ekran zamiast sześciu kroków: żaden krok nie jest widoczny, bez paska, przycisków kreatora i napisu o kroku, tytuł z fokusem"),
      v.ekran && v.kroki === 0 && !v.pasek && !v.przyciski && v.napis === "" && v.tytul === TEKSTY.komentarz_tylko_tytul && v.fokus === "wiadomosc-tytul", JSON.stringify(v));
    sprawdz(w("wstęp, pola, ramka, przyciski „Wróć do dodawania pliku” i „Wyślij wiadomość”; bez opisu układu, bo plik nie był dodawany"),
      v.wstep === TEKSTY.komentarz_tylko_wstep && v.pola && !v.odcisk && !v.odciskAktywny && v.wyslij && v.wroc && v.wyslijNapis === TEKSTY.komentarz_tylko_przycisk &&
      (await tekstEl("#wiadomosc-co")) === TEKSTY.komentarz_tylko_co && (await tekstEl('label[for="w-komentarz"]')) === TEKSTY.komentarz_tylko_pole && (await tekstEl('label[for="w-operator"]')) === TEKSTY.ogolny_operator &&
      (await tekstEl("#w-operator-pomoc")) === TEKSTY.ogolny_operator_pomoc && (await tekstEl('label[for="w-adres"]')) === TEKSTY.wysylka_adres, JSON.stringify(v));
    sprawdz(w("lista operatora: pusta pozycja i sześć operatorów, bez wartości wybranej z góry"),
      (await js("(() => { const s = document.querySelector('#w-operator'); return JSON.stringify([s.value, [...s.options].map((o) => o.textContent)]); })()")) === JSON.stringify(["", ["", ...Object.values(TEKSTY.opcje_operator)]]));
    sprawdz(w(`bez poziomego przewijania, ${px} px`), await bezPrzewijaniaWPoziomie(px));
    await zrzut(`${wariant}-wiadomosc-1`);

    // Pusta wiadomość: tekst przy polu dopiero po próbie, bez żądania; za długa: komunikat od razu.
    sprawdz(w("przed próbą wysłania pusta wiadomość nie ma komunikatu, licznik „0 / 1000”"), v.wiadomoscBlad === false && v.licznik === "0 / 1000", JSON.stringify(v));
    let n = await wyslijWiadomosc(`jan@${D}`, 0);
    v = await widokWiadomosci();
    sprawdz(w("pusta wiadomość: komentarz_tylko_pusty przy polu, fokus w polu wiadomości, bez żądania"), n === 0 && v.wiadomoscBlad === TEKSTY.komentarz_tylko_pusty && v.fokus === "w-komentarz", JSON.stringify(v));
    // Licznik czytamy od razu po `input`, w tym samym zadaniu karty (jak w kroku 5): przeliczenie po zegarze
    // samo rysuje licznik, więc po czekaniu na nie nie widać, czy strona rysuje go od razu.
    const licznikWiadomosci = await js(`(() => { const e = document.querySelector("#w-komentarz"); e.value = "y".repeat(1001);
      e.dispatchEvent(new Event("input", { bubbles: true })); return document.querySelector("#w-komentarz-licznik").textContent; })()`);
    await js(`(async () => { ${POCZEKAJ_NA_PRZELICZENIE} })()`);
    await spokoj();
    v = await widokWiadomosci();
    sprawdz(w("wiadomość dłuższa niż 1000 znaków: komentarz_tylko_za_dlugi przy polu (nie komentarz_za_dlugi) i „1001 / 1000” (licznik od razu i po przeliczeniu)"),
      v.wiadomoscBlad === TEKSTY.komentarz_tylko_za_dlugi && v.licznik === "1001 / 1000" && licznikWiadomosci === "1001 / 1000", JSON.stringify({ v, licznikWiadomosci }));
    n = await wyslijWiadomosc(`jan@${D}`, 0);
    sprawdz(w("za długa wiadomość: bez żądania"), n === 0);
    await wpisz("#w-komentarz", "Pobrałem plik od operatora, ale narzędzie go nie przyjmuje. Proszę o pomoc.", "input");
    await ustawListe("#w-operator", "enea_operator");

    // Błędy: adres przy polu, pozostałe odpowiedzi jako komentarz_blad; każda próba ma nowy numer.
    n = await wyslijWiadomosc("jan", 0);
    v = await widokWiadomosci();
    sprawdz(w("zły adres wpisany przez klienta: wysylka_adres_blad przy polu adresu, bez żądania"), n === 0 && v.adresBlad === ADRES_BLAD && v.komunikat === false, JSON.stringify(v));
    n = await wyslijWiadomosc(`zly-adres@${D}`);
    v = await widokWiadomosci();
    sprawdz(w("400 zly_adres: wysylka_adres_blad przy polu adresu, bez komunikatu, przycisk znów aktywny"), n === 1 && v.adresBlad === ADRES_BLAD && v.komunikat === false && v.wyslijAktywny && v.wyslijNapis === TEKSTY.komentarz_tylko_przycisk, JSON.stringify(v));
    for (const [lokalna, opis] of [["za-duze", "413"], ["limit", "429"], ["niedostepne", "503"], ["zly-zip", "400 zly_zip"], ["zabronione", "403"], ["zly-typ", "415"]]) {
      n = await wyslijWiadomosc(`${lokalna}@${D}`);
      v = await widokWiadomosci();
      const oczekiwany = lokalna === "limit" ? TEKSTY.wysylka_blad_limit_komentarz : TEKSTY.komentarz_blad;
      sprawdz(w(`${opis}: ${lokalna === "limit" ? "wysylka_blad_limit_komentarz" : "komentarz_blad z adresem do napisania"}, przycisk znów aktywny, bez wysyłki`), n === 1 && v.komunikat === oczekiwany && v.adresBlad === false && v.wyslijAktywny && !v.wyslana, JSON.stringify(v));
    }
    n = await wyslijWiadomosc(`brak-odpowiedzi@${D}`, 1, false);
    v = await widokWiadomosci();
    sprawdz(w("w trakcie wysyłki: przycisk nieaktywny z napisem wysylka_trwa, „Wróć” nieaktywny"), n === 1 && !v.wyslijAktywny && v.wyslijNapis === TEKSTY.wysylka_trwa && (await js("document.querySelector('#w-wroc').disabled")), JSON.stringify(v));
    await koniecWysylki("#w-wyslij");
    v = await widokWiadomosci();
    sprawdz(w("brak odpowiedzi do końca limitu czasu: komentarz_blad, przycisk znów aktywny"), v.komunikat === TEKSTY.komentarz_blad && v.wyslijAktywny && v.wyslijNapis === TEKSTY.komentarz_tylko_przycisk, JSON.stringify(v));
    const numery = zgloszenia().slice(odZadan).map((z) => naglowekZadania(z, "x-numer"));
    sprawdz(w("każda próba wysłania wiadomości ma inny numer, żadna nie ma numeru zgłoszenia z plikami"), new Set(numery).size === numery.length && numery.length === 8 && !numery.includes(numerKreatora), numery.join(", "));
    await wpisz("#w-adres", `j@${D}`, "input");
    sprawdz(w("zmiana adresu po nieudanej wysyłce chowa komunikat"), (await widokWiadomosci()).komunikat === false);

    // 200 bez potwierdzenia: formularz zostaje, nad nim tekst; pola zostają; ponowna wysyłka ma nowy numer.
    n = await wyslijWiadomosc(`bez-potwierdzenia@${D}`);
    v = await widokWiadomosci();
    const numerBez = naglowekZadania(zgloszenia().at(-1), "x-numer");
    sprawdz(w("200 bez potwierdzenia: ekran zostaje przy formularzu, nad nim wyslane_komentarz_bez_potwierdzenia z adresem, pola zostają, fokus na tekście"),
      n === 1 && !v.wyslana && v.pola && v.bez === TEKSTY.wyslane_komentarz_bez_potwierdzenia.replace("{adres}", `bez-potwierdzenia@${D}`) && v.fokus === "w-bez-potwierdzenia" && v.wyslijAktywny &&
      (await js("document.querySelector('#w-adres').value")) === `bez-potwierdzenia@${D}` && (await js("document.querySelector('#w-komentarz').value")).startsWith("Pobrałem plik") && (await js("document.querySelector('#w-operator').value")) === "enea_operator", JSON.stringify(v));
    n = await wyslijWiadomosc(`jan@${D}`);
    v = await widokWiadomosci();
    const ostatnie = zgloszenia().at(-1);
    const zip = await zipZadania();
    sprawdz(w("ponowna wysyłka po 200 bez potwierdzenia ma nowy numer; po poprawnej odpowiedzi tekst nad formularzem znika, jest ekran wysłanej wiadomości"),
      n === 1 && naglowekZadania(ostatnie, "x-numer") !== numerBez && v.wyslana && v.bez === false && v.wyslanaNumer === naglowekZadania(ostatnie, "x-numer"), JSON.stringify(v));
    sprawdz(w("ekran wysłanej wiadomości: tytuł, wyslane_komentarz z adresem, numer z podpowiedzią wyslane_numer_pomoc_komentarz (nie tekst o zgodzie), fokus na tytule"),
      v.wyslanaTytul === TEKSTY.wyslane_komentarz_tytul && v.wyslanaPotwierdzenie === TEKSTY.wyslane_komentarz.replace("{adres}", `jan@${D}`) && v.numerPomoc === TEKSTY.wyslane_numer_pomoc_komentarz && v.fokus === "w-wyslane-tytul", JSON.stringify(v));
    sprawdz(w("ZIP wiadomości: tylko zgloszenie.json (tryb komentarz, operator, numer z nagłówka, bez klucza pliki i bez odcisku) i komentarz.txt"),
      zip && zip.map((p) => p.nazwa).join(",") === "zgloszenie.json,komentarz.txt" && jsonZip(zip, "zgloszenie.json").tryb === "komentarz" && jsonZip(zip, "zgloszenie.json").operator === "enea_operator" &&
      jsonZip(zip, "zgloszenie.json").numer === naglowekZadania(ostatnie, "x-numer") && !("pliki" in jsonZip(zip, "zgloszenie.json")) && !("odcisk" in jsonZip(zip, "zgloszenie.json")) &&
      new TextDecoder().decode(zip[1].bajty) === "Pobrałem plik od operatora, ale narzędzie go nie przyjmuje. Proszę o pomoc.\n", zip?.map((p) => p.nazwa).join(","));
    sprawdz(w("po wysłaniu strona nie pyta przed opuszczeniem"), !(await pytaPrzedWyjsciem()));
    await zrzut(`${wariant}-wiadomosc-2-wyslana`);
    await otworz();
    await klik("#komentarz-tylko-pokaz");
    await wpisz("#w-komentarz", "Druga wiadomość.", "input");
    n = await wyslijWiadomosc(`jan@${D}`);
    v = await widokWiadomosci();
    sprawdz(w("200 z potwierdzeniem na świeżym ekranie: wyslane_komentarz z adresem"), n === 1 && v.wyslana && v.wyslanaPotwierdzenie === TEKSTY.wyslane_komentarz.replace("{adres}", `jan@${D}`), JSON.stringify(v));

    // Po próbie dodania pliku: opis układu za zgodą klienta, z pokazaniem dokładnej treści.
    await otworz();
    await dodaj([plikPdf, plikNieznany, plikOle], 3);
    const przyciskiOdrzuconego = await js("[...document.querySelectorAll('#lista-plikow > li')[0].querySelectorAll('button')].map((b) => b.textContent)");
    sprawdz(w("pod tekstem odrzuconego pliku odnośnik „Nie udało się dodać pliku? Napisz do nas”"), JSON.stringify(przyciskiOdrzuconego) === JSON.stringify([TEKSTY.plik_usun, TEKSTY.komentarz_tylko_pokaz]), JSON.stringify(przyciskiOdrzuconego));
    await js("document.querySelectorAll('#lista-plikow > li')[0].querySelectorAll('button')[1].click()");
    await czekajNa(async () => (await tekstEl("#w-odcisk-tresc")) !== "");
    v = await widokWiadomosci();
    sprawdz(w("po próbie dodania pliku: pole wyboru opisu układu widoczne, niezaznaczone, z tekstem komentarz_odcisk i przyciskiem „Pokaż, co zostanie dołączone”"),
      v.odcisk && (await js("document.querySelector('#w-odcisk').checked")) === false && (await tekstEl("#wiadomosc-odcisk .opcja-zgody span")) === TEKSTY.komentarz_odcisk && (await tekstEl("#w-odcisk-pokaz")) === TEKSTY.komentarz_odcisk_pokaz &&
      (await js("document.querySelector('#w-odcisk-pokaz').getAttribute('aria-expanded')")) === "false" && !(await widoczny("#w-odcisk-tresc")), JSON.stringify(v));
    sprawdz(w("pole opisu układu widoczne i aktywne: komentarz_tylko_co_opis"), (await tekstEl("#wiadomosc-co")) === TEKSTY.komentarz_tylko_co_opis, await tekstEl("#wiadomosc-co"));
    await klik("#w-odcisk-pokaz");
    sprawdz(w("zgoda na opis układu aktywna dopiero po przygotowaniu opisu (tu: opis jest gotowy i zgoda aktywna, niezaznaczona)"), v.odciskAktywny && !v.odciskZaznaczony, JSON.stringify(v));
    const opis = await tekstEl("#w-odcisk-tresc");
    const opisJson = JSON.parse(opis);
    sprawdz(w("opis układu po rozwinięciu: trzy pliki (binarny, tekst z tabelą, arkusz OLE), bez wartości z komórek i bez nazw plików"),
      (await widoczny("#w-odcisk-tresc")) && opisJson.length === 3 && opisJson[0].rodzaj_pliku === "binarny" && opisJson[1].rodzaj_pliku === "tekst" && opisJson[1].wynik === "PRZYJETY" && opisJson[2].rodzaj_pliku === "arkusz" &&
      !opis.includes(PLATNICY_FIKCYJNI[0]) && !opis.includes(PPE_FIKCYJNE[0]) && !/dokument|tabela_nieznana|stary_arkusz/.test(opis) && opisJson[1].kolumny.some((c) => c.nazwa === "Nr licznika" && c.rola === "nie_wiem"), opis.slice(0, 300));
    await wpisz("#w-komentarz", "Mam trzy pliki, żaden nie działa.", "input");
    await js("document.querySelector('#w-odcisk').click()");
    await czekajNaPrzycisk("#w-wyslij");
    n = await wyslijWiadomosc(`jan@${D}`);
    const zOpisem = await zipZadania();
    sprawdz(w("po zaznaczeniu opisu układu w ZIP-ie zgloszenie.json ma klucz odcisk równy pokazanemu opisowi"), n === 1 && zOpisem && JSON.stringify(jsonZip(zOpisem, "zgloszenie.json").odcisk) === JSON.stringify(opisJson), zOpisem?.map((p) => p.nazwa).join(","));

    // Zgoda jest odznaczana przy każdym wejściu na ekran wiadomości.
    await klik("#w-wroc");
    await klik("#komentarz-tylko-pokaz");
    await czekajNa(async () => (await widokWiadomosci()).odciskAktywny);
    v = await widokWiadomosci();
    sprawdz(w("ponowne wejście na ekran: zgoda na opis układu odznaczona (była zaznaczona), aktywna"), v.odciskAktywny && !v.odciskZaznaczony, JSON.stringify(v));

    // Nieudana budowa ZIP-a wiadomości: komentarz_blad zamiast niemego przycisku.
    await otworz();
    await klik("#komentarz-tylko-pokaz");
    await js("(() => { window.__probaSetUint32 = DataView.prototype.setUint32; DataView.prototype.setUint32 = function () { throw new Error('próba: zepsuta budowa ZIP-a'); }; })()");
    await wpisz("#w-komentarz", "Wiadomość z zepsutą budową ZIP-a.", "input");
    await czekajNaStan(`(() => { const k = document.querySelector('#w-komunikat'); return !k.hidden && k.textContent === ${JSON.stringify(TEKSTY.komentarz_blad)}; })()`);
    v = await widokWiadomosci();
    sprawdz(w("nieudana budowa ZIP-a wiadomości: komentarz_blad przy przycisku, bez żądania"), v.komunikat === TEKSTY.komentarz_blad, JSON.stringify(v));
    await otworz();

    // „Wróć do dodawania pliku”: z powrotem do kroku 1, niczego nie kasuje.
    await otworz();
    await dodaj([plikNieznany], 1);
    await klik("#komentarz-tylko-pokaz");
    await wpisz("#w-komentarz", "Tekst, który zostaje w polu.", "input");
    await klik("#w-wroc");
    const st = await stanKreatora();
    v = await widokWiadomosci();
    sprawdz(w("„Wróć do dodawania pliku”: krok 1 z paskiem i przyciskami, lista plików bez zmian, ekran wiadomości schowany"),
      st.krok === 1 && st.napis === "Krok 1 z 6" && !v.ekran && v.pasek && v.przyciski && (await js("document.querySelectorAll('#lista-plikow > li').length")) === 1, JSON.stringify({ st, v }));
    await klik("#komentarz-tylko-pokaz");
    sprawdz(w("ponowne wejście: tekst wiadomości zostaje w polu"), (await js("document.querySelector('#w-komentarz').value")) === "Tekst, który zostaje w polu.");

    // Pod nazwą inną niż 127.0.0.1 i localhost wysyłka jest niedostępna: tekst zamiast pól.
    await otworz(ADRES_INNY);
    await klik("#komentarz-tylko-pokaz");
    v = await widokWiadomosci();
    // Schowane pola dostają poprawną wiadomość i adres, a przycisk czeka na aktywność: tylko warunek
    // dostępności wysyłki na początku `wyslij()` może wtedy zatrzymać żądanie (przy pustej wiadomości
    // zatrzymałaby je walidacja, więc usunięcie tego warunku nie zmieniałoby wyniku).
    await wpisz("#w-komentarz", "Wiadomość z poprawnym tekstem.", "input");
    await wpisz("#w-adres", `jan@${D}`, "input");
    await czekajNaPrzycisk("#w-wyslij");
    const przedNiedostepna = zgloszeniaWszedzie();
    await js("document.querySelector('#w-wyslij').click()");
    // Sprawdzenie braku: żądanie, gdyby wyszło, zaczyna się w zdarzeniu kliknięcia albo po kompresji maleńkiego
    // ZIP-a wiadomości, więc wystarczy zegar karty po zegarze strony (`poPrzeliczeniu`), bez czekania na limit.
    await poPrzeliczeniu();
    await spokoj();
    sprawdz(w("pod inną nazwą serwera: komentarz_niedostepny zamiast pól, bez wstępu i przycisku wysyłki, przycisk „Wróć” zostaje, kliknięcie ukrytego przycisku z wpisaną wiadomością i adresem nie wysyła"),
      v.niedostepna === TEKSTY.komentarz_niedostepny && !v.pola && !v.wstep && !v.wyslij && v.wroc && zgloszeniaWszedzie() === przedNiedostepna, JSON.stringify(v));
    await otworz();
  };

  // --- Nowe pola kroków 3 i 4, grupy taryfowe i nazwy stref według operatora, opusty bez kroku 3 -------------
  // Rodzaj umowy (tylko przy cenie stałej), roczna produkcja z okresem, oferta na magazyn (schowana przy odpowiedzi
  // „tak”), lista grup taryfowych i nazwy stref według operatora z kroku 1 (tryb Taurona wygląda jak dotąd),
  // Pstryk z ceną stałą, zmiana operatora po wpisaniu cen, rysunek faktury w krokach 2 i 3 i pomijanie kroku 3
  // przy opustach. Tabela grup i nazw poniżej jest zapisana osobno od kodu strony.
  const probaNowychPol = async (wariant, px) => {
    const w = (opis) => `${wariant}, nowe pola i grupy: ${opis}`;
    biezacaSzerokosc = px;
    await szerokosc(px);
    const rok = Number(await js("new Date().getFullYear()"));
    const radio = (nazwa, wartosc) => klik(`input[name="${nazwa}"][value="${wartosc}"]`);
    const grupy = () => js("[...document.querySelectorAll('input[name=\"taryfa\"]')].map((e) => e.value)");
    const etykietyGrup = () => js("[...document.querySelectorAll('input[name=\"taryfa\"]')].map((e) => e.parentElement.textContent)");
    const zaznaczonaGrupa = () => js("document.querySelector('input[name=\"taryfa\"]:checked')?.value ?? ''");
    const etykietyStref = () => js("[...document.querySelectorAll('#cena-pola label')].map((e) => e.textContent)");
    const polaCen = () => js("[...document.querySelectorAll('#cena-pola input')].map((e) => e.value)");
    const wpiszCeny = async (...ceny) => {
      for (const [i, c] of ceny.entries()) await wpisz(`#p-cena-${i}`, c);
      await spokoj();
    };
    const bladPola = (pole) => js(`(() => { const b = document.querySelector('[data-pole="${pole}"] > .blad'); return b && !b.hidden && b.getClientRects().length > 0 ? b.textContent : false; })()`);
    const podpowiedzi = () => js(`(() => { const widac = (s) => { const e = document.querySelector(s); return Boolean(e) && !e.hidden && e.getClientRects().length > 0; };
      return { inna: widac('#taryfa-inna-pomoc'), przedplata: widac('#taryfa-przedplata-pomoc'), nazwy: widac('#strefy-nazwy-pomoc'), jedna: widac('#cena-strefy-jedna'), kolejnosc: widac('#strefy-kolejnosc') }; })()`);
    const jsonPodgladu = async (nazwa) => {
      const tekst = await zPodgladu(nazwa);
      return tekst ? JSON.parse(tekst) : null;
    };
    const razem = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const rysunkiWidoczne = () => js("[...document.querySelectorAll('details.rysunek-pokaz')].map((d) => !d.hidden)");
    const popraw = (pole) => TEKST.kreator_popraw.replace("{pola}", TEKST.pola_nazwy[pole]);

    // Grupy taryfowe i nazwy stref według operatora.
    const dn = TEKST.strefy_g12;
    const sp = TEKST.strefy_g12w;
    const OPERATORY = {
      tauron_dystrybucja: { grupy: ["g11", "g12", "g12w", "g13", "inna"], nazwy: { g12: dn, g12w: sp, g13: TEKST.strefy_g13 } },
      pge_dystrybucja: { grupy: ["g11", "g12", "g12w", "g12n", "inna"], nazwy: { g12: dn, g12w: dn, g12n: dn } },
      enea_operator: { grupy: ["g11", "g12", "g12w", "inna"], nazwy: { g12: dn, g12w: sp } },
      energa_operator: { grupy: ["g11", "g12", "g12w", "g12r", "inna"], nazwy: { g12: dn, g12w: dn, g12r: sp } },
      stoen_operator: { grupy: ["g11", "g12", "g12w", "g12as", "inna"], nazwy: { g12: dn, g12w: dn, g12as: dn } },
      inny: { grupy: ["g11", "g12", "g12w", "inna"], nazwy: { g12: TEKST.strefy_ogolne_2, g12w: TEKST.strefy_ogolne_2 } },
    };
    // Lista grup operatora z napisami opcji i nazwy stref po wybraniu każdej grupy z kilkoma strefami (cena stała).
    const sprawdzOperatora = async (operator, opis) => {
      const o = OPERATORY[operator];
      sprawdz(w(`${opis}: lista grup ${o.grupy.join(", ")} z napisami z opcje_taryfa, „inna” na końcu`),
        razem(await grupy(), o.grupy) && razem(await etykietyGrup(), o.grupy.map((g) => TEKST.opcje_taryfa[g])), JSON.stringify(await grupy()));
      for (const [grupa, nazwy] of Object.entries(o.nazwy)) {
        await radio("taryfa", grupa);
        sprawdz(w(`${opis}, grupa ${TEKST.opcje_taryfa[grupa]}: nazwy stref przy polach cen i dwie albo trzy ceny`), razem(await etykietyStref(), nazwy) && (await polaCen()).length === nazwy.length, JSON.stringify(await etykietyStref()));
      }
    };

    // 0. Grupa z formularza a strefy w pliku (tryb Taurona), na osobnej stronie z pełnym styczniem: plik ma etykiety G13, więc G11 nie pasuje,
    // a G13 pasuje. Błąd stoi przy liście grup, pola listy mają aria-invalid i aria-describedby, „Dalej” zostaje
    // w kroku 3 z fokusem na liście, a zapis jest wstrzymany; po wyborze zgodnej grupy wszystko znika.
    await otworz();
    await dodaj([plikStyczen], 1);
    await naKrok(3);
    const oznaczenieGrup = () => js(`(() => { const r = [...document.querySelectorAll('input[name="taryfa"]')]; const b = document.querySelector('#taryfa-blad');
      return { ile: r.length, bledne: r.filter((e) => e.getAttribute('aria-invalid') === 'true').length, opisane: r.filter((e) => e.getAttribute('aria-describedby') === 'taryfa-blad').length,
        bladWPolu: Boolean(b) && b.parentElement === document.querySelector('[data-pole="taryfa"]') }; })()`);
    await radio("taryfa", "g11");
    sprawdz(w("grupa G11 przy etykietach G13 w pliku: przy liście grup tekst faktura_taryfa_niezgodna"), (await bladPola("taryfa")) === TEKST.faktura_taryfa_niezgodna, JSON.stringify(await bladPola("taryfa")));
    let oz = await oznaczenieGrup();
    sprawdz(w("grupa G11 przy etykietach G13 w pliku: wszystkie pola listy grup z aria-invalid i aria-describedby wskazującym tekst błędu"), oz.ile === 5 && oz.bledne === oz.ile && oz.opisane === oz.ile && oz.bladWPolu, JSON.stringify(oz));
    sprawdz(w("grupa G11 przy etykietach G13 w pliku: zapis wstrzymany"), (await zapisPozaBrakami()) === false);
    // Rodzaj ceny i ceny uzupełnione (grupa zostaje wybrana: G11), żeby „Dalej” zatrzymał tylko niezgodna grupa.
    await uzupelnijBraki([3]);
    await dalej();
    const stGrupy = await stanKreatora();
    sprawdz(w("grupa G11 przy etykietach G13 w pliku: „Dalej” zatrzymane w kroku 3 z nazwą pola „grupa taryfowa”, fokus na liście grup"),
      stGrupy.krok === 3 && stGrupy.komunikat === popraw("taryfa") && (await js("document.activeElement?.name")) === "taryfa" && (await js("document.activeElement?.closest('[data-pole=\"taryfa\"]') !== null")), JSON.stringify(stGrupy));
    await radio("taryfa", "g12");
    sprawdz(w("grupa G12 przy etykietach G13 w pliku: ten sam błąd (etykiet G12 nie znamy, ale wszystkie etykiety pliku są z G13)"), (await bladPola("taryfa")) === TEKST.faktura_taryfa_niezgodna, JSON.stringify(await bladPola("taryfa")));
    await radio("taryfa", "inna");
    sprawdz(w("grupa „inna” przy etykietach G13 w pliku: bez błędu i bez oznaczeń na liście"), (await bladPola("taryfa")) === false && (await oznaczenieGrup()).bledne === 0, JSON.stringify(await oznaczenieGrup()));
    await radio("taryfa", "g13");
    await uzupelnijBraki([3]); // G13 ma trzy pola cen, a wcześniej wybrane grupy miały mniej
    oz = await oznaczenieGrup();
    sprawdz(w("po wyborze grupy G13 zgodnej z plikiem: błąd przy liście znika, pola listy bez aria-invalid i aria-describedby, zapis możliwy"),
      (await bladPola("taryfa")) === false && oz.bledne === 0 && oz.opisane === 0 && (await zapisPozaBrakami()), JSON.stringify([await bladPola("taryfa"), oz]));
    await dalej();
    sprawdz(w("po wyborze grupy G13 zgodnej z plikiem: „Dalej” w kroku 3 przechodzi do kroku 4"), (await krok()) === 4, String(await krok()));
    await wstecz();

    // 0a. Ta sama kontrola przy pliku „Pobierz dane” (oznaczenia T1–T3 zamienione na nazwy stref): G11 błąd, G13 zgodna.
    await otworz();
    await dodaj([plikDaneT], 1);
    await naKrok(3);
    await radio("taryfa", "g11");
    sprawdz(w("pobierz dane z T1–T3 i grupa G11: przy liście grup tekst faktura_taryfa_niezgodna, pola listy z aria-invalid, zapis wstrzymany"),
      (await bladPola("taryfa")) === TEKST.faktura_taryfa_niezgodna && (await oznaczenieGrup()).bledne === (await oznaczenieGrup()).ile && (await zapisPozaBrakami()) === false, JSON.stringify(await oznaczenieGrup()));
    await radio("taryfa", "g13");
    await uzupelnijBraki([3]);
    sprawdz(w("pobierz dane z T1–T3 i grupa G13: bez błędu, zapis możliwy"), (await bladPola("taryfa")) === false && (await oznaczenieGrup()).bledne === 0 && (await zapisPozaBrakami()));

    // 1. Tryb Taurona (raport z eLicznika, styczeń bez ostatniej doby, żeby wybór grup nie dawał błędu niezgodności): krok 3 jak dotąd, rysunek faktury na górze, rodzaj umowy, Pstryk, opusty.
    await otworz();
    await dodaj([plikStyczenMieszany], 1);
    await naKrok(3);
    let st = await stanKreatora();
    const rysunek3 = await js(`(() => { const d = document.querySelector('#krok-cena details.rysunek-pokaz'); const kontener = document.querySelector('#cena-kontener');
      const poza = [...document.querySelectorAll('#krok-cena > *')].filter((e) => !e.matches('h1, .kreator-komunikat, #cena-kontener, #faktura-brak')).length;
      return { pierwszy: kontener.firstElementChild === d, zwiniety: !d.open, widoczny: !d.hidden && d.getClientRects().length > 0, napis: d.querySelector('summary').textContent,
        przedRodzajem: Boolean(d.compareDocumentPosition(document.querySelector('[data-pole="rodzaj_ceny"]')) & Node.DOCUMENT_POSITION_FOLLOWING), poza,
        opisy: [...document.querySelectorAll('.rysunek-strony')].map((r) => r.getAttribute('aria-label')), legenda: d.querySelectorAll('.legenda li').length, zakres: d.querySelector('figcaption .drobny').textContent }; })()`);
    sprawdz(w("krok 3: rysunek faktury na górze, zwinięty, nad polem „rodzaj ceny”, bez wstępu, ta sama legenda i dopisek, opis dla czytnika ekranu na obu rysunkach"),
      st.krok === 3 && rysunek3.pierwszy && rysunek3.zwiniety && rysunek3.widoczny && rysunek3.napis === TEKST.faktura_rysunek_pokaz && rysunek3.przedRodzajem && rysunek3.poza === 0 &&
      rysunek3.opisy.length === 2 && rysunek3.opisy.every((o) => o === TEKST.faktura_rysunek_opis) && rysunek3.legenda === TEKST.faktura_legenda.length && rysunek3.zakres === TEKST.faktura_rysunek_zakres, JSON.stringify(rysunek3));
    sprawdz(w("tryb Taurona: numery przy polach widoczne w krokach 2 i 3, brzmienia pomoc_taryfa, pomoc_okres i pomoc_cena_stala z odwołaniem do rysunku"),
      (await js("(() => { const n = [...document.querySelectorAll('.nr')]; return n.length > 0 && n.every((e) => !e.hidden); })()")) &&
      (await tekstEl('#krok-cena [data-tekst="pomoc_taryfa"]')) === TEKST.pomoc_taryfa && (await tekstEl('#krok-cena [data-tekst="pomoc_cena_stala"]')) === TEKST.pomoc_cena_stala &&
      (await tekstEl('#krok-faktura [data-tekst="pomoc_okres"]')) === TEKST.pomoc_okres);
    await js("document.querySelector('#krok-cena details.rysunek-pokaz > summary').click()");
    await spokoj();
    const otwarcie3 = await js(`(() => { const [a, b] = document.querySelectorAll('#krok-cena .rysunek-strony img'); const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return { otwarty: document.querySelector('#krok-cena details.rysunek-pokaz').open, krok2Zwiniety: !document.querySelector('#krok-faktura details.rysunek-pokaz').open,
        zaladowane: a.naturalWidth > 0 && b.naturalWidth > 0, obok: Math.abs(ra.top - rb.top) < 1 && rb.left > ra.right, podSoba: rb.top >= ra.bottom }; })()`);
    sprawdz(w("krok 3: rysunek rozwija się niezależnie od rysunku w kroku 2, obie strony załadowane, strony obok siebie albo jedna pod drugą jak w kroku 2"),
      otwarcie3.otwarty && otwarcie3.krok2Zwiniety && otwarcie3.zaladowane && (px >= 600 ? otwarcie3.obok : otwarcie3.podSoba), JSON.stringify(otwarcie3));
    await js("document.querySelector('#krok-cena details.rysunek-pokaz > summary').click()");

    // Rodzaj umowy: tylko przy cenie stałej, zaraz po rodzaju ceny w faktury.json (wersja formatu 2).
    const umowa = () => js(`(() => { const e = document.querySelector('[data-pole="rodzaj_umowy"]');
      return { widac: !e.hidden && e.getClientRects().length > 0, legenda: e.querySelector('legend').textContent, opcje: [...e.querySelectorAll('input')].map((i) => i.value), etykiety: [...e.querySelectorAll('.opcja span')].map((s) => s.textContent),
        podpowiedz: e.querySelector('.podpowiedz').textContent, zaznaczona: e.querySelector('input:checked')?.value ?? '' }; })()`);
    let u = await umowa();
    sprawdz(w("rodzaj umowy: bez wybranego rodzaju ceny pytanie jest schowane"), !u.widac, JSON.stringify(u));
    await radio("rodzaj_ceny", "stala");
    u = await umowa();
    sprawdz(w("rodzaj umowy przy cenie stałej: pytanie faktura_rodzaj_umowy, trzy odpowiedzi, podpowiedź pomoc_rodzaj_umowy, bez odpowiedzi wybranej z góry"),
      u.widac && u.legenda === TEKST.faktura_rodzaj_umowy && razem(u.opcje, ["taryfa_ure", "oferta", "nie_wiem"]) && razem(u.etykiety, Object.values(TEKST.opcje_rodzaj_umowy)) && u.podpowiedz === TEKST.pomoc_rodzaj_umowy && u.zaznaczona === "", JSON.stringify(u));
    let f = await jsonPodgladu("faktury.json");
    sprawdz(w("rodzaj umowy bez odpowiedzi: klucza nie ma w faktury.json"), f !== null && !("rodzaj_umowy" in f.raport), JSON.stringify(f?.raport));
    await radio("rodzaj_umowy", "oferta");
    f = await jsonPodgladu("faktury.json");
    let klucze = Object.keys(f.raport);
    sprawdz(w("rodzaj umowy „oferta”: w faktury.json (wersja formatu 2) zaraz po rodzaju ceny"), f.wersja_formatu === 2 && f.raport.rodzaj_umowy === "oferta" && klucze[klucze.indexOf("rodzaj_ceny") + 1] === "rodzaj_umowy", JSON.stringify(f));
    await radio("rodzaj_ceny", "dynamiczna");
    u = await umowa();
    f = await jsonPodgladu("faktury.json");
    sprawdz(w("cena dynamiczna: pytanie schowane, odpowiedź nie trafia do faktury.json"), !u.widac && !("rodzaj_umowy" in f.raport), JSON.stringify([u.widac, f.raport]));
    await radio("rodzaj_ceny", "stala");
    u = await umowa();
    f = await jsonPodgladu("faktury.json");
    sprawdz(w("powrót do ceny stałej: pytanie wraca z poprzednią odpowiedzią, odpowiedź znów w faktury.json"), u.widac && u.zaznaczona === "oferta" && f.raport.rodzaj_umowy === "oferta", JSON.stringify([u.zaznaczona, f.raport.rodzaj_umowy]));

    // Tryb Taurona: lista z G13, nazwy stref jak w poprzedniej wersji, bez nowych podpowiedzi.
    await sprawdzOperatora("tauron_dystrybucja", "tryb Taurona");
    let p = await podpowiedzi();
    sprawdz(w("tryb Taurona: bez podpowiedzi o grupie „inna”, o przedpłacie i o nazwach stref (krok 3 jak dotąd), zdanie o jednej cenie w każdym polu zostaje"), !p.inna && !p.przedplata && !p.nazwy && p.jedna, JSON.stringify(p));
    sprawdz(w(`krok 3, ${px} px: bez poziomego przewijania`), await bezPrzewijaniaWPoziomie(px));
    await zrzut(`${wariant}-nowe-pola-3-cena-tauron`);

    // Pstryk z ceną stałą: jedno pole ceny bez względu na grupę.
    await naKrok(2);
    await radio("sprzedawca", "pstryk");
    await naKrok(3);
    sprawdz(w("Pstryk: wybór sprzedawcy ustawia cenę dynamiczną"), (await js("document.querySelector('input[name=\"rodzaj_ceny\"]:checked')?.value")) === "dynamiczna");
    await radio("rodzaj_ceny", "stala");
    await radio("taryfa", "g12");
    const jedna = await js(`(() => ({ pola: document.querySelectorAll('#cena-pola input').length, strefy: document.querySelectorAll('[data-strefa]').length, tryb: document.querySelector('#cena-tryb').hidden, zdanie: document.querySelector('#cena-strefy-jedna').hidden }))()`);
    sprawdz(w("N67: Pstryk z ceną stałą i grupą G12: jedno pole ceny, bez pól stref, bez wyboru jednej ceny i bez zdania o jednej cenie w każdym polu"), jedna.pola === 1 && jedna.strefy === 0 && jedna.tryb && jedna.zdanie, JSON.stringify(jedna));
    await wpisz("#p-cena", "0,55");
    f = await jsonPodgladu("faktury.json");
    sprawdz(w("N67: w faktury.json jedna cena (tekst, nie lista)"), f.raport.sprzedawca === "pstryk" && f.raport.taryfa === "g12" && f.raport.cena_energii_netto_zl_kwh === "0.55", JSON.stringify(f.raport));
    await radio("taryfa", "inna");
    sprawdz(w("Pstryk z ceną stałą i grupą „inna”: jedno pole ceny bez wyboru jednej ceny i cen w strefach"), (await js("document.querySelectorAll('#cena-pola input').length")) === 1 && (await js("document.querySelector('#cena-tryb').hidden")));
    await radio("taryfa", "g12");
    await naKrok(2);
    await radio("sprzedawca", "tauron_sprzedaz");
    await naKrok(3);
    sprawdz(w("po zmianie sprzedawcy z Pstryka pola stref grupy G12 wracają (strefa dzienna i nocna)"), razem(await etykietyStref(), dn), JSON.stringify(await etykietyStref()));

    // Opusty pomijają krok 3.
    await wpiszCeny("0,61000", "0,42000");
    await naKrok(2);
    await js("document.querySelector('#krok-faktura details.rysunek-pokaz > summary').click()");
    const krok2Otwarty = await js("({ k2: document.querySelector('#krok-faktura details.rysunek-pokaz').open, k3: document.querySelector('#krok-cena details.rysunek-pokaz').open })");
    sprawdz(w("rysunek faktury w kroku 2 rozwija się niezależnie od rysunku w kroku 3"), krok2Otwarty.k2 && !krok2Otwarty.k3, JSON.stringify(krok2Otwarty));
    await js("document.querySelector('#krok-faktura details.rysunek-pokaz > summary').click()");
    // Opusty przy jednym pełnym miesiącu (Taurona) zatrzymują „Dalej” w kroku 2 (probaBezRaportu sprawdza to dokładnie); dalsze
    // sprawdzenia opustów idą na pliku z 12 miesiącami, a po nich wracają poprzednie pliki.
    await radio("system_rozliczenia", "opusty");
    await zamienPliki([plikRok]);
    await dalej();
    st = await stanKreatora();
    sprawdz(w("opusty: „Dalej” z kroku 2 pomija krok 3: krok 4, napis „Krok 4 z 6”, cztery odcinki paska, krok 3 schowany"),
      st.krok === 4 && st.napis === "Krok 4 z 6" && st.pasek === 4 && st.widoczne === 1 && (await js("document.querySelector('#krok-cena').hidden")), JSON.stringify(st));
    await wstecz();
    st = await stanKreatora();
    sprawdz(w("opusty: „Wstecz” z kroku 4 prowadzi do kroku 2, nie do kroku 3"), st.krok === 2 && st.napis === "Krok 2 z 6" && st.pasek === 2, JSON.stringify(st));
    await dalej();
    await dalej();
    sprawdz(w("opusty: z kroku 4 „Dalej” prowadzi do kroku 5, a „Wstecz” z kroku 5 do kroku 4"), (await krok()) === 5 && (await (async () => { await wstecz(); return krok(); })()) === 4);
    await wstecz();
    await radio("system_rozliczenia", "net_billing_rce");
    await zamienPliki([plikStyczenMieszany]);
    await dalej();
    st = await stanKreatora();
    sprawdz(w("po zmianie na net-billing krok 3 wraca („Dalej” z kroku 2 prowadzi do kroku 3), grupa G12 i wpisane ceny na miejscu"),
      st.krok === 3 && st.napis === "Krok 3 z 6" && (await zaznaczonaGrupa()) === "g12" && razem(await polaCen(), ["0,61000", "0,42000"]), JSON.stringify(st));
    await dalej();
    await wstecz();
    sprawdz(w("bez opustów „Wstecz” z kroku 4 prowadzi do kroku 3"), (await krok()) === 3);

    // 2. Krok 4: roczna produkcja z okresem i oferta na magazyn.
    await naKrok(4);
    const pola4 = await js(`(() => { const widac = (s) => { const e = document.querySelector(s); return Boolean(e) && !e.hidden && e.getClientRects().length > 0; };
      const okres = document.querySelector('#p-produkcja_okres'); const etykieta = (id) => document.querySelector('label[for="' + id + '"]').textContent;
      return { kolejnosc: [...document.querySelectorAll('#krok-dodatkowe [data-pole]')].map((e) => e.dataset.pole).filter((p) => p !== 'moc_przed_kwp').join(','),
        produkcja: etykieta('p-produkcja_roczna_kwh'), pomoc: document.querySelector('#produkcja-pomoc').textContent, okresEtykieta: etykieta('p-produkcja_okres'),
        okresy: [...okres.options].map((o) => [o.value, o.textContent]), okresWartosc: okres.value, produkcjaPusta: document.querySelector('#p-produkcja_roczna_kwh').value === '',
        oferta: widac('#oferta-magazyn'), opis: document.querySelector('#oferta-opis').textContent, pojemnosc: etykieta('p-oferta_magazyn_pojemnosc_kwh'), cena: etykieta('p-oferta_magazyn_cena_brutto_zl') }; })()`);
    const okresy = [["", ""], ["ostatnie_12_miesiecy", TEKST.opcje_produkcja_okres.ostatnie_12_miesiecy], ...[1, 2, 3].map((i) => [String(rok - i), TEKST.opcje_produkcja_okres.rok.replace("{rok}", String(rok - i))])];
    sprawdz(w("krok 4: produkcja i okres po mocy instalacji, oferta po pytaniu o magazyn, przed zmianami; etykiety i podpowiedź z tekstów"),
      pola4.kolejnosc === "moc_pv_kwp,produkcja_roczna_kwh,produkcja_okres,magazyn,magazyn_pojemnosc_kwh,magazyn_od,oferta_magazyn_pojemnosc_kwh,oferta_magazyn_cena_brutto_zl,zmiany" &&
      pola4.produkcja === TEKST.instalacja_produkcja && pola4.pomoc === TEKST.instalacja_produkcja_pomoc_niepotrzebna && pola4.okresEtykieta === TEKST.instalacja_produkcja_okres && pola4.opis === TEKST.instalacja_oferta_bez_raportu &&
      pola4.pojemnosc === TEKST.instalacja_oferta_pojemnosc && pola4.cena === TEKST.instalacja_oferta_cena, JSON.stringify(pola4));
    sprawdz(w("krok 4: lista okresu: pusta pozycja, ostatnie 12 miesięcy i trzy ostatnie zakończone lata od dzisiejszej daty; bez wyboru z góry, produkcja pusta"),
      razem(pola4.okresy, okresy) && pola4.okresWartosc === "" && pola4.produkcjaPusta, JSON.stringify(pola4.okresy));
    sprawdz(w("krok 4: bez odpowiedzi o magazynie oferta jest widoczna"), pola4.oferta);

    // Produkcja bez okresu zatrzymuje „Dalej”; okres bez produkcji nie jest zapisywany.
    await wpisz("#p-moc_pv_kwp", "6,5");
    await radio("magazyn", "nie");
    await wpisz("#p-produkcja_roczna_kwh", "6100");
    await dalej();
    st = await stanKreatora();
    sprawdz(w("produkcja bez okresu: „Dalej” zatrzymane w kroku 4, komunikat z nazwą „okres produkcji”, fokus na liście okresu, instalacja_produkcja_okres_brak przy liście"),
      st.krok === 4 && st.komunikat === popraw("produkcja_okres") && st.fokus === "p-produkcja_okres" && (await bladPola("produkcja_okres")) === TEKST.instalacja_produkcja_okres_brak, JSON.stringify(st));
    await wpisz("#p-produkcja_okres", String(rok - 1));
    st = await stanKreatora();
    sprawdz(w("po wyborze okresu błąd i komunikat kreatora znikają"), st.komunikat === false && (await bladPola("produkcja_okres")) === false, JSON.stringify(st));
    for (const zly of ["0", "6100,5", "12 34"]) {
      await wpisz("#p-produkcja_roczna_kwh", zly);
      await dalej();
      st = await stanKreatora();
      sprawdz(w(`produkcja ${JSON.stringify(zly)}: instalacja_produkcja_format przy polu, „Dalej” zatrzymane, fokus na polu`),
        st.krok === 4 && (await bladPola("produkcja_roczna_kwh")) === TEKST.instalacja_produkcja_format && st.komunikat === popraw("produkcja_roczna_kwh") && st.fokus === "p-produkcja_roczna_kwh", JSON.stringify(st));
    }
    // Za dużo cyfr (osiem) ma własny tekst zamiast tekstu formatu.
    const osiemCyfr = ["1234", "5678"].join("");
    await wpisz("#p-produkcja_roczna_kwh", osiemCyfr);
    await dalej();
    st = await stanKreatora();
    sprawdz(w("produkcja z ośmioma cyframi: instalacja_liczba_za_duza przy polu, „Dalej” zatrzymane, fokus na polu"),
      st.krok === 4 && (await bladPola("produkcja_roczna_kwh")) === TEKST.instalacja_liczba_za_duza &&
      st.komunikat === popraw("produkcja_roczna_kwh") && st.fokus === "p-produkcja_roczna_kwh", JSON.stringify(st));
    await wpisz("#p-produkcja_roczna_kwh", "");
    let ins = await jsonPodgladu("instalacja.json");
    sprawdz(w("okres bez produkcji: bez błędu, okres nie jest zapisywany"), !("produkcja_okres" in ins) && !("produkcja_roczna_kwh" in ins) && (await bladPola("produkcja_okres")) === false && (await stanKreatora()).komunikat === false, JSON.stringify(ins));
    await wpisz("#p-produkcja_roczna_kwh", "6 100");
    sprawdz(w("produkcja „6 100” (odstęp między grupami cyfr): bez błędu"), (await bladPola("produkcja_roczna_kwh")) === false && (await stanKreatora()).komunikat === false);

    // Oferta na magazyn.
    await wpisz("#p-oferta_magazyn_cena_brutto_zl", "24 000");
    await dalej();
    st = await stanKreatora();
    sprawdz(w("oferta z samą ceną: instalacja_oferta_niepelna przy pojemności, „Dalej” zatrzymane, fokus na polu pojemności"),
      st.krok === 4 && (await bladPola("oferta_magazyn_pojemnosc_kwh")) === TEKST.instalacja_oferta_niepelna && st.komunikat === popraw("oferta_magazyn_pojemnosc_kwh") && st.fokus === "p-oferta_magazyn_pojemnosc_kwh", JSON.stringify(st));
    await wpisz("#p-oferta_magazyn_cena_brutto_zl", "24 000 zł");
    await dalej();
    st = await stanKreatora();
    sprawdz(w("cena „24 000 zł”: instalacja_oferta_cena_format przy polu ceny, „Dalej” zatrzymane, fokus na polu ceny"),
      st.krok === 4 && (await bladPola("oferta_magazyn_cena_brutto_zl")) === TEKST.instalacja_oferta_cena_format && st.komunikat === popraw("oferta_magazyn_cena_brutto_zl") && st.fokus === "p-oferta_magazyn_cena_brutto_zl", JSON.stringify(st));
    // Pojemność z oferty z siedmioma cyframi: własny tekst za dużej liczby przy polu pojemności.
    await wpisz("#p-oferta_magazyn_pojemnosc_kwh", "1000000");
    await wpisz("#p-oferta_magazyn_cena_brutto_zl", "24 000");
    await dalej();
    st = await stanKreatora();
    sprawdz(w("pojemność z oferty „1000000”: instalacja_liczba_za_duza przy polu pojemności, „Dalej” zatrzymane, fokus na polu pojemności"),
      st.krok === 4 && (await bladPola("oferta_magazyn_pojemnosc_kwh")) === TEKST.instalacja_liczba_za_duza && st.komunikat === popraw("oferta_magazyn_pojemnosc_kwh") && st.fokus === "p-oferta_magazyn_pojemnosc_kwh", JSON.stringify(st));
    // Cena z oferty niepasująca do pojemności (1 zł przy 10 kWh): uwaga pod polem ceny, bez błędu i bez blokady,
    // oferta zapisana bez zmian, zgloszenie.json bez zmian względem oferty z typową ceną; uwaga znika po
    // poprawie ceny, po zmianie samej pojemności i po odpowiedzi „magazyn: tak”.
    const uwagaOferty = () => widoczny("#oferta-nietypowa");
    const bezNumeru = ({ numer, utworzono, ...reszta }) => reszta;
    await wpisz("#p-oferta_magazyn_pojemnosc_kwh", "10");
    await wpisz("#p-oferta_magazyn_cena_brutto_zl", "1");
    sprawdz(w("oferta 10 kWh i 1 zł: pod polem ceny stoi instalacja_oferta_nietypowa w stylu uwagi, bez błędu pola i bez komunikatu kreatora"),
      (await uwagaOferty()) && (await tekstEl("#oferta-nietypowa")) === TEKST.instalacja_oferta_nietypowa &&
      (await js("document.querySelector('#oferta-nietypowa').classList.contains('uwaga') && document.querySelector('#oferta-nietypowa').closest('[data-pole]').dataset.pole")) === "oferta_magazyn_cena_brutto_zl" &&
      (await bladPola("oferta_magazyn_cena_brutto_zl")) === false && (await bladPola("oferta_magazyn_pojemnosc_kwh")) === false && (await stanKreatora()).komunikat === false);
    ins = await jsonPodgladu("instalacja.json");
    const zgloszenieTania = await jsonPodgladu("zgloszenie.json");
    sprawdz(w("oferta 10 kWh i 1 zł: instalacja.json ma ofertę bez zmian"), ins.oferta_magazyn_pojemnosc_kwh === "10.00" && ins.oferta_magazyn_cena_brutto_zl === 1, JSON.stringify(ins));
    // Uwaga nie zatrzymuje „Dalej”: krok 5, a po „Wstecz” krok 4 z tą samą uwagą.
    await dalej();
    st = await stanKreatora();
    sprawdz(w("oferta 10 kWh i 1 zł: „Dalej” przechodzi do kroku 5"), st.krok === 5, JSON.stringify(st));
    await wstecz();
    st = await stanKreatora();
    sprawdz(w("oferta 10 kWh i 1 zł: po „Wstecz” krok 4, uwaga i wartości na miejscu"),
      st.krok === 4 && (await uwagaOferty()) && (await js("document.querySelector('#p-oferta_magazyn_cena_brutto_zl').value")) === "1", JSON.stringify(st));
    await wpisz("#p-oferta_magazyn_cena_brutto_zl", "5000");
    sprawdz(w("oferta 10 kWh i 5000 zł (próg równy): bez uwagi"), !(await uwagaOferty()));
    await wpisz("#p-oferta_magazyn_cena_brutto_zl", "1");
    sprawdz(w("oferta 10 kWh i 1 zł: uwaga wraca"), await uwagaOferty());
    await radio("magazyn", "tak");
    sprawdz(w("oferta 10 kWh i 1 zł, odpowiedź „magazyn: tak”: uwaga schowana razem z polami oferty"), !(await uwagaOferty()) && !(await widoczny("#oferta-magazyn")));
    await radio("magazyn", "nie");
    sprawdz(w("po powrocie do odpowiedzi „nie”: uwaga wraca razem z polami oferty"), (await uwagaOferty()) && (await widoczny("#oferta-magazyn")));
    await wpisz("#p-oferta_magazyn_cena_brutto_zl", "50");
    sprawdz(w("oferta 10 kWh i 50 zł: uwaga stoi"), await uwagaOferty());
    await wpisz("#p-oferta_magazyn_pojemnosc_kwh", "0,1");
    sprawdz(w("zmiana samej pojemności na 0,1 kWh (50 zł, czyli 500 zł za 1 kWh, próg równy): uwaga znika"), !(await uwagaOferty()));
    await wpisz("#p-oferta_magazyn_pojemnosc_kwh", "10");
    await wpisz("#p-oferta_magazyn_cena_brutto_zl", "24 000");
    sprawdz(w("po poprawie ceny (24 000 zł) uwaga znika"), !(await uwagaOferty()));
    const zgloszenieTypowa = await jsonPodgladu("zgloszenie.json");
    sprawdz(w("zgloszenie.json przy 1 zł jest taki sam jak przy 24 000 zł (bez numeru i znacznika czasu): uwagi o cenie nie ma w zgłoszeniu"),
      razem(bezNumeru(zgloszenieTania), bezNumeru(zgloszenieTypowa)), JSON.stringify(zgloszenieTania));
    ins = await jsonPodgladu("instalacja.json");
    const OCZEKIWANA_INSTALACJA = [["format", "prosumentlab/instalacja"], ["wersja_formatu", 3], ["moc_pv_kwp", "6.50"], ["produkcja_roczna_kwh", 6100], ["produkcja_okres", String(rok - 1)],
      ["magazyn", "nie"], ["oferta_magazyn_pojemnosc_kwh", "10.00"], ["oferta_magazyn_cena_brutto_zl", 24000]];
    sprawdz(w("instalacja.json w podglądzie: wersja formatu 3, klucze w kolejności (produkcja i okres po mocy, oferta po magazynie), cena z odstępem jako liczba całkowita"), razem(Object.entries(ins), OCZEKIWANA_INSTALACJA), JSON.stringify(ins));
    for (const odpowiedz of ["nie_wiem", "nie"]) {
      await radio("magazyn", odpowiedz);
      sprawdz(w(`oferta przy odpowiedzi „${odpowiedz}”: widoczna z wpisanymi wartościami`), (await widoczny("#oferta-magazyn")) && (await js("document.querySelector('#p-oferta_magazyn_cena_brutto_zl').value")) === "24 000");
    }
    await radio("magazyn", "tak");
    ins = await jsonPodgladu("instalacja.json");
    sprawdz(w("magazyn „tak”: pola oferty znikają i nie są zapisywane (instalacja.json bez kluczy oferty), pytanie o pojemność jest"),
      !(await widoczny("#oferta-magazyn")) && (await widoczny("#p-magazyn_pojemnosc_kwh")) && !("oferta_magazyn_pojemnosc_kwh" in ins) && !("oferta_magazyn_cena_brutto_zl" in ins) && ins.magazyn === "tak", JSON.stringify(ins));
    await radio("magazyn", "nie");
    await wpisz("#p-oferta_magazyn_cena_brutto_zl", "24 000 zł");
    await radio("magazyn", "tak");
    await dalej();
    sprawdz(w("błąd w schowanym polu oferty (po odpowiedzi „tak”) nie zatrzymuje „Dalej”"), (await krok()) === 5 && (await bladPola("oferta_magazyn_cena_brutto_zl")) === false);
    await naKrok(4);
    await radio("magazyn", "nie");
    await wpisz("#p-oferta_magazyn_cena_brutto_zl", "24 000");
    sprawdz(w(`krok 4, ${px} px: bez poziomego przewijania`), await bezPrzewijaniaWPoziomie(px));
    await zrzut(`${wariant}-nowe-pola-4-dodatkowe`);

    // Nowe klucze w ZIP-ie wysłanym przez stronę.
    await naKrok(6);
    const wyslane = await wyslijZAdresem(`jan@${D}`);
    const zip = await zipZadania();
    const instalacjaZip = zip && jsonZip(zip, "instalacja.json");
    const fakturyZip = zip && jsonZip(zip, "faktury.json");
    const kluczeZip = Object.keys(fakturyZip?.raport ?? {});
    sprawdz(w("ZIP wysłany przez stronę: instalacja.json (wersja 3) z nowymi kluczami w kolejności, faktury.json (wersja 2) z rodzaj_umowy po rodzaj_ceny"),
      wyslane === 1 && razem(Object.entries(instalacjaZip ?? {}), OCZEKIWANA_INSTALACJA) && fakturyZip.wersja_formatu === 2 && fakturyZip.raport.rodzaj_umowy === "oferta" &&
      kluczeZip[kluczeZip.indexOf("rodzaj_ceny") + 1] === "rodzaj_umowy", JSON.stringify([instalacjaZip, kluczeZip]));

    // 3. PGE (tryb ogólny): G12n, podpowiedzi, brak rysunku faktury Taurona w krokach 2 i 3, ostrzeżenie o kolejności cen.
    await otworz();
    await dodaj([plikPge], 1);
    await naKrok(3);
    sprawdz(w("PGE: rysunek faktury Taurona schowany w kroku 3 (i w kroku 2)"), razem(await rysunkiWidoczne(), [false, false]), JSON.stringify(await rysunkiWidoczne()));
    await radio("rodzaj_ceny", "stala");
    await sprawdzOperatora("pge_dystrybucja", "PGE");
    p = await podpowiedzi();
    sprawdz(w("PGE: pod listą grup taryfa_inna_pomoc (bez zdania o przedpłacie), pod polami cen strefy_nazwy_pomoc"),
      p.inna && !p.przedplata && p.nazwy && (await tekstEl("#taryfa-inna-pomoc")) === TEKST.taryfa_inna_pomoc && (await tekstEl("#strefy-nazwy-pomoc")) === TEKST.strefy_nazwy_pomoc, JSON.stringify(p));
    await radio("taryfa", "g12n");
    await wpiszCeny("0,40000", "0,70000");
    const kolejnosc = await js("(() => { const e = document.querySelector('#faktura-ceny-kolejnosc'); return !e.hidden && e.getClientRects().length > 0 ? e.textContent : false; })()");
    sprawdz(w("G12n: ceny w odwrotnej kolejności dają ostrzeżenie z nazwami stref „strefa dzienna” i „strefa nocna”"), kolejnosc === TEKST.faktura_ceny_kolejnosc.replace("{najdrozsza}", dn[0]).replace("{najtansza}", dn[1]), String(kolejnosc));
    await wpiszCeny("0,70000", "0,40000");
    f = await jsonPodgladu("faktury.json");
    sprawdz(w("G12n: w faktury.json grupa g12n i dokładnie dwie ceny, bez ostrzeżenia o kolejności"),
      f.raport.taryfa === "g12n" && razem(f.raport.cena_energii_netto_zl_kwh, ["0.70000", "0.40000"]) && !(await widoczny("#faktura-ceny-kolejnosc")), JSON.stringify(f.raport));
    sprawdz(w(`krok 3, ${px} px: bez poziomego przewijania`), await bezPrzewijaniaWPoziomie(px));
    await zrzut(`${wariant}-nowe-pola-3-cena-pge`);

    // 4. Enea (arkusz): lista bez grup spoza taryfy, zdanie o przedpłacie pod listą.
    await otworz();
    await dodaj([plikEnea], 1);
    await naKrok(3);
    sprawdz(w("Enea: rysunek faktury Taurona schowany w kroku 3"), razem(await rysunkiWidoczne(), [false, false]));
    await radio("rodzaj_ceny", "stala");
    await sprawdzOperatora("enea_operator", "Enea");
    p = await podpowiedzi();
    sprawdz(w("Enea: pod listą grup taryfa_inna_pomoc i taryfa_przedplata_pomoc, pod polami cen strefy_nazwy_pomoc"),
      p.inna && p.przedplata && p.nazwy && (await tekstEl("#taryfa-przedplata-pomoc")) === TEKST.taryfa_przedplata_pomoc, JSON.stringify(p));

    // 5. Plik o nieznanym układzie: operator z kroku 1 (Stoen, Energa, „inny”), zmiana operatora po wpisaniu cen.
    await otworz();
    await dodaj([plikNieznany], 1);
    await ustawListe("#operator-pliku", "stoen_operator");
    await naKrok(3);
    await radio("rodzaj_ceny", "stala");
    await sprawdzOperatora("stoen_operator", "Stoen (wybrany w kroku 1)");
    await wpiszCeny("0,61000", "0,42000");
    f = await jsonPodgladu("faktury.json");
    sprawdz(w("Stoen G12as: w faktury.json grupa g12as i dokładnie dwie ceny"), f.raport.taryfa === "g12as" && razem(f.raport.cena_energii_netto_zl_kwh, ["0.61000", "0.42000"]) && f.raport.operator_dystrybucyjny === "stoen_operator", JSON.stringify(f.raport));
    await naKrok(1);
    await ustawListe("#operator-pliku", "inny");
    await naKrok(3);
    sprawdz(w("N68: po zmianie operatora na „inny” lista grup bez G12as, grupa wraca do pustego wyboru, wpisane ceny zostają w dwóch polach z numerami stref i zdaniem o kolejności"),
      razem(await grupy(), OPERATORY.inny.grupy) && (await zaznaczonaGrupa()) === "" && razem(await polaCen(), ["0,61000", "0,42000"]) &&
      razem(await etykietyStref(), [1, 2].map((n) => TEKST.strefa_inna.replace("{n}", String(n)))) && (await podpowiedzi()).kolejnosc, JSON.stringify([await zaznaczonaGrupa(), await polaCen(), await etykietyStref()]));
    sprawdz(w("N68: przy liście grup błąd faktura_taryfa_po_zmianie, przy cenach żadnego błędu (nic nie ginie bez wiedzy klienta)"),
      (await bladPola("taryfa")) === TEKST.faktura_taryfa_po_zmianie && (await bladPola("cena_energii_netto_zl_kwh")) === false, JSON.stringify([await bladPola("taryfa"), await bladPola("cena_energii_netto_zl_kwh")]));
    sprawdz(w("N68: błąd faktura_taryfa_po_zmianie: wszystkie pola listy grup z aria-invalid i aria-describedby na tekst błędu"),
      await js(`(() => { const r = [...document.querySelectorAll('input[name="taryfa"]')]; return r.length > 0 && r.every((e) => e.getAttribute('aria-invalid') === 'true' && e.getAttribute('aria-describedby') === 'taryfa-blad'); })()`));
    await dalej();
    st = await stanKreatora();
    sprawdz(w("N68: „Dalej” zatrzymane z nazwą pola „grupa taryfowa”, fokus na liście grup (pierwszy przycisk wyboru)"),
      st.krok === 3 && st.komunikat === popraw("taryfa") && (await js("document.activeElement?.name")) === "taryfa" && (await js("document.activeElement?.closest('[data-pole=\"taryfa\"]') !== null")), JSON.stringify(st));
    sprawdz(w(`N68: krok 3, ${px} px: bez poziomego przewijania`), await bezPrzewijaniaWPoziomie(px));
    await zrzut(`${wariant}-nowe-pola-3-cena-n68`);
    await radio("taryfa", "g12");
    sprawdz(w("N68: po przypisaniu grupy G12 ceny na miejscu, nazwy ogólne („strefa droższa”, „strefa tańsza”), błąd znika"),
      razem(await polaCen(), ["0,61000", "0,42000"]) && razem(await etykietyStref(), TEKST.strefy_ogolne_2) && (await bladPola("taryfa")) === false && (await bladPola("cena_energii_netto_zl_kwh")) === false && !(await podpowiedzi()).kolejnosc, JSON.stringify(await etykietyStref()));
    sprawdz(w("N68: po przypisaniu grupy „Dalej” w kroku 3 przechodzi do kroku 4"), (await dalej(), (await krok()) === 4));
    await wstecz();
    f = await jsonPodgladu("faktury.json");
    sprawdz(w("N68: w faktury.json grupa g12 i te same dwie ceny"), f.raport.taryfa === "g12" && razem(f.raport.cena_energii_netto_zl_kwh, ["0.61000", "0.42000"]), JSON.stringify(f.raport));
    // Grupa, którą nowy operator też ma, zostaje zaznaczona; nazwy stref zmieniają się według operatora.
    await naKrok(1);
    await ustawListe("#operator-pliku", "enea_operator");
    await naKrok(3);
    sprawdz(w("zmiana operatora na Eneę: grupa G12 zostaje zaznaczona, nazwy stref dzienna i nocna, ceny na miejscu"), (await zaznaczonaGrupa()) === "g12" && razem(await etykietyStref(), dn) && razem(await polaCen(), ["0,61000", "0,42000"]));
    await radio("taryfa", "g12w");
    sprawdz(w("Enea G12w: strefa szczytowa i pozaszczytowa, ceny na miejscu"), razem(await etykietyStref(), sp) && razem(await polaCen(), ["0,61000", "0,42000"]));
    await naKrok(1);
    await ustawListe("#operator-pliku", "energa_operator");
    await naKrok(3);
    sprawdz(w("zmiana operatora z Enei na Energę przy G12w: grupa zostaje, nazwy stref według Energi (dzienna i nocna)"), (await zaznaczonaGrupa()) === "g12w" && razem(await etykietyStref(), dn));
    await sprawdzOperatora("energa_operator", "Energa (wybrana w kroku 1)");
    await naKrok(1);
    await ustawListe("#operator-pliku", "inny");
    await naKrok(3);
    await sprawdzOperatora("inny", "operator „inny”");
    p = await podpowiedzi();
    sprawdz(w("operator „inny”: taryfa_inna_pomoc, bez strefy_nazwy_pomoc (ogólne nazwy stref nie pochodzą z taryfy) i bez zdania o przedpłacie"), p.inna && !p.przedplata && !p.nazwy && p.jedna, JSON.stringify(p));
    sprawdz(w("operator „inny”: rysunek faktury Taurona schowany w kroku 3"), razem(await rysunkiWidoczne(), [false, false]));
    await naKrok(1);
    await ustawListe("#operator-pliku", "tauron_dystrybucja");
    await naKrok(3);
    sprawdz(w("plik o nieznanym układzie i operator Tauron Dystrybucja: rysunek faktury widoczny w kroku 3 (i w kroku 2), lista grup z G13"),
      razem(await rysunkiWidoczne(), [true, true]) && razem(await grupy(), OPERATORY.tauron_dystrybucja.grupy), JSON.stringify(await rysunkiWidoczne()));
    sprawdz(w("operator Tauron w trybie ogólnym: podpowiedź taryfa_inna_pomoc jest (tryb ogólny), bez zdania o przedpłacie"), (await podpowiedzi()).inna && !(await podpowiedzi()).przedplata);

    // Zmiana grupy na taką z mniejszą liczbą stref nie chowa wpisanej ceny (G13 zmienione na G12, potem zmiana operatora na PGE).
    await radio("rodzaj_ceny", "stala");
    await radio("taryfa", "g13");
    await wpiszCeny("0,60000", "0,70000", "0,40000");
    await radio("taryfa", "g12");
    sprawdz(w("G13 zmienione na G12 (Tauron): trzy pola z wpisanymi cenami zostają, trzecie z numerem strefy i zdaniem o kolejności, ceny na miejscu"),
      razem(await etykietyStref(), [...dn, TEKST.strefa_inna.replace("{n}", "3")]) && razem(await polaCen(), ["0,60000", "0,70000", "0,40000"]) && (await podpowiedzi()).kolejnosc, JSON.stringify([await etykietyStref(), await polaCen()]));
    sprawdz(w("G13 zmienione na G12: faktura_strefy_liczba przy cenach (grupa jest wybrana), „Dalej” zatrzymane z nazwą pola „cena energii”"),
      (await bladPola("cena_energii_netto_zl_kwh")) === TEKST.faktura_strefy_liczba && (await bladPola("taryfa")) === false && (await (async () => { await dalej(); return (await stanKreatora()).komunikat; })()) === popraw("cena_energii_netto_zl_kwh"));
    await naKrok(1);
    await ustawListe("#operator-pliku", "pge_dystrybucja");
    await naKrok(3);
    sprawdz(w("po zmianie operatora na PGE (G12 jest na liście): grupa G12 zostaje, trzy pola z cenami zostają, błąd cen jak wcześniej"),
      (await zaznaczonaGrupa()) === "g12" && razem(await polaCen(), ["0,60000", "0,70000", "0,40000"]) && (await bladPola("cena_energii_netto_zl_kwh")) === TEKST.faktura_strefy_liczba);
    await wpisz("#p-cena-2", "");
    sprawdz(w("po wyczyszczeniu trzeciej ceny błąd znika, w faktury.json dwie ceny"), (await bladPola("cena_energii_netto_zl_kwh")) === false && razem((await jsonPodgladu("faktury.json")).raport.cena_energii_netto_zl_kwh, ["0.60000", "0.70000"]));
    await radio("taryfa", "g12w");
    sprawdz(w("po zmianie grupy i wyczyszczeniu trzeciej ceny wracają dwa pola"), (await polaCen()).length === 2);

    // Tryb Taurona: usunięcie pliku i dodanie go ponownie nie przerysowuje listy grup ani nie kasuje wyboru
    // (operator to zawsze Tauron, a zestaw bez pliku nie ma operatora).
    await otworz();
    await dodaj([plikStyczen], 1);
    await naKrok(3);
    await radio("rodzaj_ceny", "stala");
    await radio("taryfa", "g13");
    await wpiszCeny("0,60000", "0,70000", "0,40000");
    await naKrok(1);
    await klik("#lista-plikow .plik-naglowek button");
    await czekajNa(async () => (await js("document.querySelectorAll('#lista-plikow > li').length")) === 0);
    sprawdz(w("po usunięciu pliku lista grup z G13 i wybór G13 zostają, trzy ceny w polach"),
      razem(await grupy(), OPERATORY.tauron_dystrybucja.grupy) && (await zaznaczonaGrupa()) === "g13" && razem(await polaCen(), ["0,60000", "0,70000", "0,40000"]), JSON.stringify([await grupy(), await zaznaczonaGrupa(), await polaCen()]));
    await dodaj([plikStyczen], 1);
    await naKrok(3);
    sprawdz(w("po dodaniu pliku krok 3 jak przed usunięciem: G13, nazwy trzech stref, trzy ceny, bez błędów przy grupie i cenach"),
      (await zaznaczonaGrupa()) === "g13" && razem(await etykietyStref(), TEKST.strefy_g13) && razem(await polaCen(), ["0,60000", "0,70000", "0,40000"]) &&
      (await bladPola("taryfa")) === false && (await bladPola("cena_energii_netto_zl_kwh")) === false);
    sprawdz(w("tryb Taurona po usunięciu i dodaniu pliku: nowe podpowiedzi trybu ogólnego nadal schowane"), !(await widoczny("#taryfa-inna-pomoc")) && !(await widoczny("#strefy-nazwy-pomoc")));

    // Lista okresów produkcji jest liczona przy wejściu do kroku 4 z dzisiejszej daty: po przełomie roku okres, którego
    // nie ma już na liście, wraca do pustego wyboru i przy wpisanej produkcji klient dostaje instalacja_produkcja_okres_brak.
    await otworz();
    await dodaj([plikStyczen], 1);
    await naKrok(4);
    await wpisz("#p-produkcja_roczna_kwh", "6100");
    await wpisz("#p-produkcja_okres", String(rok - 3));
    await naKrok(5);
    await js(`(() => { const D = Date; window.__probaDate = D;
      window.Date = class extends D { getFullYear() { return super.getFullYear() + 1; } }; })()`);
    await wstecz();
    const lista = await js("[...document.querySelectorAll('#p-produkcja_okres option')].map((o) => o.value)");
    sprawdz(w("po przełomie roku lista okresów liczona od nowej daty przy wejściu do kroku 4"), razem(lista, ["", "ostatnie_12_miesiecy", String(rok), String(rok - 1), String(rok - 2)]), JSON.stringify(lista));
    sprawdz(w("okres spoza nowej listy wraca do pustego wyboru, przy produkcji błąd instalacja_produkcja_okres_brak, a w instalacja.json nie ma okresu"),
      (await js("document.querySelector('#p-produkcja_okres').value")) === "" && (await js("(() => { const b = document.querySelector('[data-pole=\"produkcja_okres\"] > .blad'); return b.hidden ? false : b.textContent; })()")) === TEKST.instalacja_produkcja_okres_brak &&
      !("produkcja_okres" in ((await jsonPodgladu("instalacja.json")) ?? {})));
    await js("window.Date = window.__probaDate");
    await wpisz("#p-produkcja_okres", String(rok - 1));
    sprawdz(w("okres z listy: błąd znika"), (await js("document.querySelector('#p-produkcja_okres').value")) === String(rok - 1) && (await bladPola("produkcja_okres")) === false);

    // Przełom roku w kroku 4: klient zostaje w kroku, a strona liczy już od nowej daty. Wybrany wcześniej okres nie
    // jest na nowej liście, więc dostaje blad_wyboru przy polu, lista okresów liczy się od nowa, a wartość spoza listy
    // nie zostaje w polu. Kolejna zmiana pola liczy już od pustego wyboru (instalacja_produkcja_okres_brak).
    await otworz();
    await dodaj([plikStyczen], 1);
    await naKrok(4);
    await wpisz("#p-produkcja_roczna_kwh", "6100");
    await wpisz("#p-produkcja_okres", String(rok - 3));
    sprawdz(w("przełom roku w kroku 4, przed zmianą daty: okres z listy bez błędu"), (await bladPola("produkcja_okres")) === false);
    await js(`(() => { const D = Date; window.__probaDate = D;
      window.Date = class extends D { getFullYear() { return super.getFullYear() + 1; } }; })()`);
    await wpisz("#p-moc_pv_kwp", "6,5");
    await spokoj();
    const listaPo = await js("[...document.querySelectorAll('#p-produkcja_okres option')].map((o) => o.value)");
    sprawdz(w("przełom roku w kroku 4: lista okresów liczona od nowa, wartość spoza listy nie zostaje w polu, przy polu blad_wyboru"),
      razem(listaPo, ["", "ostatnie_12_miesiecy", String(rok), String(rok - 1), String(rok - 2)]) && (await js("document.querySelector('#p-produkcja_okres').value")) === "" &&
      (await js("(() => { const b = document.querySelector('[data-pole=\"produkcja_okres\"] > .blad'); return b.hidden ? false : b.textContent; })()")) === TEKST.blad_wyboru, JSON.stringify(listaPo));
    await dalej();
    st = await stanKreatora();
    sprawdz(w("przełom roku w kroku 4: „Dalej” zatrzymane z nazwą pola „okres produkcji”, fokus na liście okresu"), st.krok === 4 && st.komunikat === popraw("produkcja_okres") && st.fokus === "p-produkcja_okres", JSON.stringify(st));
    await js("window.Date = window.__probaDate");
    await wpisz("#p-produkcja_okres", String(rok - 1));
    sprawdz(w("przełom roku w kroku 4: po wyborze z listy błąd znika"), (await bladPola("produkcja_okres")) === false && (await stanKreatora()).komunikat === false);

    // Podpowiedź okresu produkcji (0.3.5): zdanie pod polem produkcji z okna 12 miesięcy z plików i z dzisiejszej daty. Dzisiejsza
    // data jest ustawiona na stałe (14 grudnia 2026), żeby próba nie zależała od dnia, w którym biegnie; po bloku wraca prawdziwa.
    const ustawDate = (r, m, d) => js(`(() => { const D = window.__probaDate ?? Date; window.__probaDate = D;
      window.Date = class extends D { constructor(...a) { if (a.length === 0) super(${r}, ${m - 1}, ${d}, 12); else super(...a); } }; })()`);
    const podpowiedz = () => js(`(() => { const e = document.querySelector('#produkcja-podpowiedz'); const pole = document.querySelector('#p-produkcja_roczna_kwh');
      const opisy = pole.getAttribute('aria-describedby').split(' ').map((id) => document.getElementById(id));
      return { tekst: e.textContent, ukryty: e.hidden, widac: !e.hidden && e.getClientRects().length > 0, opisy: pole.getAttribute('aria-describedby'),
        opisyIstnieja: opisy.every(Boolean), opisPomocy: opisy[0]?.textContent, lista: document.querySelector('#p-produkcja_okres').value,
        wybranych: [...document.querySelectorAll('#p-produkcja_okres option')].filter((o) => o.selected && o.value !== '').length,
        okresy: [...document.querySelectorAll('#p-produkcja_okres option')].map((o) => o.value) }; })()`);
    const zdanieRok = (r) => TEKST.instalacja_produkcja_podpowiedz_rok.replace("{rok}", r);
    const zdanie12 = TEKST.instalacja_produkcja_podpowiedz_12.replace("{od}", `${TEKST.miesiace_dopelniacz[11]} 2025 r.`).replace("{do}", `${TEKST.miesiace_dopelniacz[10]} 2026 r.`);
    const opisyPola = "produkcja-pomoc produkcja-podpowiedz";
    const okresyDnia = ["", "ostatnie_12_miesiecy", "2025", "2024", "2023"];
    await otworz();
    await ustawDate(2026, 12, 14);
    await dodaj([plikRok], 1);
    await naKrok(4);
    let pd = await podpowiedz();
    sprawdz(w("podpowiedź okresu: okno styczeń–grudzień 2025 daje zdanie o roku 2025, widoczne pod pomocą pola"),
      pd.tekst === zdanieRok("2025") && pd.widac && (await tekstEl("#produkcja-pomoc")) === TEKST.instalacja_produkcja_pomoc, JSON.stringify(pd));
    sprawdz(w("podpowiedź okresu: pole produkcji ma aria-describedby z pomocą i podpowiedzią, oba elementy istnieją"), pd.opisy === opisyPola && pd.opisyIstnieja && pd.opisPomocy === TEKST.instalacja_produkcja_pomoc, JSON.stringify(pd));
    sprawdz(w("podpowiedź okresu: lista okresów bez zmian (pusty wybór i cztery pozycje), nic nie jest wybrane z góry"), razem(pd.okresy, okresyDnia) && pd.lista === "" && pd.wybranych === 0, JSON.stringify(pd));
    await zamienPliki([plikDwanascie]);
    pd = await podpowiedz();
    sprawdz(w("podpowiedź okresu: po zamianie plików na ciąg grudzień 2025 – listopad 2026 zdanie o ostatnich 12 miesiącach z miesiącami w dopełniaczu"),
      pd.tekst === zdanie12 && pd.widac && pd.opisy === opisyPola && pd.lista === "" && pd.wybranych === 0 && razem(pd.okresy, okresyDnia), JSON.stringify(pd));
    await zamienPliki([plikStyczen]);
    pd = await podpowiedz();
    sprawdz(w("podpowiedź okresu: po zamianie plików na krótszy zakres zdanie znika (element pusty i ukryty), opisy pola bez zmian"),
      pd.tekst === "" && pd.ukryty && !pd.widac && pd.opisy === opisyPola && pd.lista === "", JSON.stringify(pd));
    await zamienPliki([plikRok]);
    pd = await podpowiedz();
    sprawdz(w("podpowiedź okresu: po powrocie do pliku z rokiem 2025 zdanie wraca"), pd.tekst === zdanieRok("2025") && pd.widac, JSON.stringify(pd));
    // Wybór innego okresu niż podpowiedziany nie daje błędu ani uwagi, a zdanie zostaje.
    await wpisz("#p-produkcja_roczna_kwh", "6100");
    await wpisz("#p-produkcja_okres", "2024");
    pd = await podpowiedz();
    sprawdz(w("podpowiedź okresu: wybór innego okresu niż podpowiedziany: bez błędu przy polach, zdanie bez zmian, lista na wybranym okresie"),
      (await bladPola("produkcja_okres")) === false && (await bladPola("produkcja_roczna_kwh")) === false && (await stanKreatora()).komunikat === false && pd.tekst === zdanieRok("2025") && pd.lista === "2024", JSON.stringify(pd));
    await wpisz("#p-produkcja_okres", "");
    await wpisz("#p-produkcja_roczna_kwh", "");
    // Zmiana daty w otwartej karcie bez zmiany wyboru na liście (pusty wybór zostaje pusty): zdanie liczy się przy wejściu do kroku 4.
    await naKrok(5);
    await ustawDate(2029, 6, 1);
    await wstecz();
    pd = await podpowiedz();
    sprawdz(w("podpowiedź okresu: po zmianie daty w otwartej karcie zdanie liczy się od nowa przy wejściu do kroku 4 (rok 2025 nie jest już na liście: bez zdania)"),
      pd.tekst === "" && pd.ukryty && razem(pd.okresy, ["", "ostatnie_12_miesiecy", "2028", "2027", "2026"]) && pd.lista === "", JSON.stringify(pd));
    await js("window.Date = window.__probaDate");
  };

  // Zapowiedź wyniku po zmianie grupy taryfowej: krok 1 nie podaje wyniku, lista miesięcy zaczyna się od miesiąca zmiany,
  // a tekst o wyniku stoi pod pytaniem o grupę (w opustach w miejscu zwykłego tekstu o opustach) i idzie za odpowiedziami w obie strony.
  const probaZmianyGrupy = async (wariant, px) => {
    const w = (opis) => `${wariant}, zmiana grupy: ${opis}`;
    const szer = px > 500 ? px : 375;
    const ROK = { od: "2025-11-01", do: "2026-10-31", ziarno: 5, taryfa: "G11" };
    const zmiana = (od, taryfa = "G13") => ({ zmianaTaryfy: { od, taryfa } });
    const plikOdMaja = plik("zmiana_od_maja.csv", generuj({ ...ROK, ...zmiana("2026-05-01") }).surowy);
    const plikOdLipca = plik("zmiana_od_lipca.csv", generuj({ ...ROK, ...zmiana("2026-07-01") }).surowy);
    const plikDanych = plik("zmiana_dane.csv", generujElicznikDane({ ...ROK, oznaczenia: "T", ...zmiana("2026-10-01", "G12") }).bajty);
    const plikOdMarca = plik("zmiana_8_miesiecy.csv", generuj({ ...ROK, od: "2026-03-01", ...zmiana("2026-07-01") }).surowy);
    const od = (miesiac) => ({ zmiana: `${miesiac} 2026 r.` });
    const lipiec = od("lipca");
    const wybierz = async (nazwa, wartosc) => {
      await js(`document.querySelector('input[name="${nazwa}"][value="${wartosc}"]').click()`);
      await poPrzeliczeniu();
    };
    const zdania = () => js("[...document.querySelectorAll('#zakres > *')].map((e) => e.textContent)");
    const tresc = async (wybor) => (await widoczny(wybor)) ? tekstEl(wybor) : "";
    const oczekuj = async (opis, wybor, klucz, wstawki) => {
      const jest = await tresc(wybor);
      const ma = klucz ? tekst(TEKSTY, klucz, wstawki) : "";
      sprawdz(w(opis), jest === ma, `${JSON.stringify(jest)} zamiast ${JSON.stringify(ma)}`);
    };
    biezacaSzerokosc = szer;
    await szerokosc(szer);

    // G2: od kroku 1 do wysłania.
    await otworz();
    await dodaj([plikOdLipca], 1);
    const krok1 = tekst(TEKSTY, "zakres_zmiana_grupy", { n: 12, od: "listopada 2025 r.", do: "października 2026 r.", ...lipiec });
    sprawdz(w("krok 1: sama zapowiedź, bez wyniku i bez zakres_taryfa"), JSON.stringify(await zdania()) === JSON.stringify([krok1]), JSON.stringify(await zdania()));
    await zrzut(`${wariant}-zmiana-grupy-g2-krok1`);
    await naKrok(2);
    await wybierz("system_rozliczenia", "net_billing_rce");
    await wybierz("sprzedawca", "tauron_sprzedaz");
    const lista = await js("[...document.querySelector('#p-okres-lista').options].map((o) => o.value).filter((v) => /^\\d/.test(v))");
    sprawdz(w("krok 2: lista miesięcy od miesiąca zmiany"), JSON.stringify(lista) === JSON.stringify(["2026-10", "2026-09", "2026-08", "2026-07"]), JSON.stringify(lista));
    await oczekuj("krok 2: pomoc pod listą", "#faktura-miesiac-pomoc", "faktura_miesiac_pomoc_zmiana_grupy", lipiec);
    await wpisz("#p-okres-lista", "2026-10");
    await zrzut(`${wariant}-zmiana-grupy-g2-krok2`);
    await naKrok(3);
    await oczekuj("krok 3: bez grupy nie ma tekstu o wyniku", "#taryfa-zmiana-grupy", null);
    await wybierz("rodzaj_ceny", "stala");
    await wybierz("taryfa", "g13");
    await oczekuj("krok 3: G13, tekst o raporcie", "#taryfa-zmiana-grupy", "zmiana_grupy_raport", { n: 12, grupa: "G13", ...lipiec });
    sprawdz(w("krok 3: bez poziomego przewijania"), await bezPrzewijaniaWPoziomie(szer));
    await zrzut(`${wariant}-zmiana-grupy-g2-krok3`);
    await naKrok(1);
    sprawdz(w("powrót do kroku 1 po podaniu grupy: ten sam tekst"), JSON.stringify(await zdania()) === JSON.stringify([krok1]), JSON.stringify(await zdania()));
    await naKrok(5);
    sprawdz(w("krok 5: bez ramki „bez raportu”"), !(await widoczny("#sprawdzenie-bez-raportu")));
    await naKrok(6);
    const wyslane = await wyslijZAdresem(`jan@${D}`);
    const zip = await zipZadania();
    const zgl = zip ? jsonZip(zip, "zgloszenie.json") : null;
    sprawdz(w("wysłane: zakres z miesiącami sprzed zmiany"), wyslane === 1 && zgl?.zakres.ciag_od === "2025-11" && zgl.zakres.ciag_miesiace === 12 && zgl.zakres.klasyfikacja === "raport", JSON.stringify(zgl?.zakres));

    // G3 i G5 na tym samym pliku: grupa „inna”, potem faktura sprzed zmiany.
    await otworz();
    await dodaj([plikOdLipca], 1);
    await naKrok(2);
    await wybierz("system_rozliczenia", "net_billing_rce");
    await wybierz("sprzedawca", "tauron_sprzedaz");
    await wpisz("#p-okres-lista", "2026-10");
    await naKrok(3);
    await wybierz("rodzaj_ceny", "stala");
    await wybierz("taryfa", "inna");
    await oczekuj("G3: grupa „inna”", "#taryfa-zmiana-grupy", "zmiana_grupy_inna_za_krotki", lipiec);
    await zrzut(`${wariant}-zmiana-grupy-g3-krok3`);
    await naKrok(5);
    await oczekuj("G3: ramka kroku 5", "#sprawdzenie-bez-raportu", "sprawdzenie_bez_raportu_zmiana_grupy");
    await zrzut(`${wariant}-zmiana-grupy-g3-krok5`);
    await naKrok(2);
    await oczekuj("G3: po powrocie do kroku 2 pomoc pod listą bez zdań o cenach", "#faktura-miesiac-pomoc", "faktura_miesiac_pomoc_zmiana_grupy_bez_cen", lipiec);
    await naKrok(3);
    await wybierz("taryfa", "g13");
    await naKrok(2);
    await oczekuj("G3 zmienione na G13: pomoc pod listą znów ze zdaniem o cenach", "#faktura-miesiac-pomoc", "faktura_miesiac_pomoc_zmiana_grupy", lipiec);
    await wpisz("#p-okres-lista", "inny");
    await js(`(() => { const d = document.querySelector('[data-miesiac="okres_miesiac"]'); d.querySelector('[data-czesc="miesiac"]').value = "03";
      d.querySelector('[data-czesc="rok"]').value = "2026"; d.querySelector('select').dispatchEvent(new Event("change", { bubbles: true })); })()`);
    await poPrzeliczeniu();
    await oczekuj("G5: uwaga o fakturze sprzed zmiany", "#faktura-poza-zakresem", "faktura_r_przed_zmiana_grupy", lipiec);
    sprawdz(w("G5, cena stała: uwaga zaczyna się od miesiąca zmiany w dopełniaczu"), (await tekstEl("#faktura-poza-zakresem")).startsWith("Od lipca 2026 r. w Twoim pliku są inne strefy niż wcześniej."));
    await zrzut(`${wariant}-zmiana-grupy-g5-krok2`);
    await naKrok(3);
    await oczekuj("G5: cena stała", "#taryfa-zmiana-grupy", "zmiana_grupy_stara_cena", { grupa: "G13", ...lipiec });
    await zrzut(`${wariant}-zmiana-grupy-g5-krok3`);
    await wybierz("rodzaj_ceny", "dynamiczna");
    await oczekuj("G5: cena dynamiczna", "#taryfa-zmiana-grupy", "zmiana_grupy_raport", { n: 12, grupa: "G13", ...lipiec });
    await naKrok(2);
    await oczekuj("G5: po powrocie z ceną dynamiczną uwaga bez zdań o cenach", "#faktura-poza-zakresem", "faktura_r_przed_zmiana_grupy_bez_cen", lipiec);
    sprawdz(w("G5, cena dynamiczna: uwaga zaczyna się od miesiąca zmiany w dopełniaczu"), (await tekstEl("#faktura-poza-zakresem")).startsWith("Od lipca 2026 r. w Twoim pliku są inne strefy niż wcześniej."));
    await oczekuj("G5: i pomoc pod listą też", "#faktura-miesiac-pomoc", "faktura_miesiac_pomoc_zmiana_grupy_bez_cen", lipiec);

    // G7: „Pobierz dane”, G12 od października.
    await otworz();
    await dodaj([plikDanych], 1);
    await naKrok(2);
    await wybierz("system_rozliczenia", "net_billing_rce");
    await wybierz("sprzedawca", "tauron_sprzedaz");
    await wpisz("#p-okres-lista", "2026-10");
    await naKrok(3);
    await wybierz("rodzaj_ceny", "stala");
    await wybierz("taryfa", "g12");
    await oczekuj("G7: jeden miesiąc od zmiany", "#taryfa-zmiana-grupy", "zmiana_grupy_jeden_miesiac", { grupa: "G12" });
    await zrzut(`${wariant}-zmiana-grupy-g7-krok3`);

    // G19: opusty w obu wariantach. Pod pytaniem o system stoi jeden tekst, w miejscu zwykłego.
    const uwagiSystemu = () => js(`[...document.querySelectorAll('[data-pole="system_rozliczenia"] p.uwaga')].filter((e) => e.getClientRects().length > 0).map((e) => e.textContent)`);
    const jedenTekst = async (opis, klucz, wstawki) => {
      const jest = await uwagiSystemu();
      sprawdz(w(opis), JSON.stringify(jest) === JSON.stringify([tekst(TEKSTY, klucz, wstawki)]), JSON.stringify(jest));
    };
    await otworz();
    await dodaj([plikOdMaja], 1);
    await naKrok(2);
    await wybierz("system_rozliczenia", "opusty");
    await jedenTekst("G19: 6 miesięcy od zmiany, jeden tekst pod pytaniem o system, zwykłego nie ma", "faktura_opusty_zmiana_grupy", od("maja"));
    await zrzut(`${wariant}-zmiana-grupy-g19-wstepny-krok2`);
    await zamienPliki([plikOdLipca]);
    await naKrok(2);
    await jedenTekst("G19: za krótko, jeden tekst w miejscu zwykłego", "faktura_opusty_za_krotko_zmiana_grupy", lipiec);
    await zrzut(`${wariant}-zmiana-grupy-g19-za-krotko-krok2`);
    await dalej();
    const stan = await stanKreatora();
    sprawdz(w("G19: „Dalej” stoi w kroku 2 z tym samym tekstem"), stan.krok === 2 && stan.komunikat === tekst(TEKSTY, "faktura_opusty_za_krotko_zmiana_grupy", lipiec), JSON.stringify(stan));
    sprawdz(w("krok 2: bez poziomego przewijania"), await bezPrzewijaniaWPoziomie(szer));
    await wybierz("system_rozliczenia", "net_billing_rce");
    const poPowrocie = await uwagiSystemu();
    sprawdz(w("G19: po powrocie do net-billingu pod pytaniem o system nie ma tekstu o opustach"), poPowrocie.length === 0, JSON.stringify(poPowrocie));

    // G26: faktura sprzed danych z pliku. G29: cena sprzed zmiany przy wyniku wstępnym.
    const fakturaZa = async (plikDoDodania, miesiac, rok) => {
      await otworz();
      await dodaj([plikDoDodania], 1);
      await naKrok(2);
      await wybierz("system_rozliczenia", "net_billing_rce");
      await wybierz("sprzedawca", "tauron_sprzedaz");
      await wpisz("#p-okres-lista", "inny");
      await js(`(() => { const d = document.querySelector('[data-miesiac="okres_miesiac"]'); d.querySelector('[data-czesc="miesiac"]').value = "${miesiac}";
        d.querySelector('[data-czesc="rok"]').value = "${rok}"; d.querySelector('select').dispatchEvent(new Event("change", { bubbles: true })); })()`);
      await poPrzeliczeniu();
    };
    const naKrok3ZG13 = async () => {
      await naKrok(3);
      await wybierz("rodzaj_ceny", "stala");
      await wybierz("taryfa", "g13");
    };
    await fakturaZa(plikOdLipca, "03", "2025");
    await oczekuj("G26: faktura sprzed danych, zwykła uwaga o okresie spoza danych", "#faktura-poza-zakresem", "faktura_r_poza_zakresem");
    await naKrok3ZG13();
    await oczekuj("G26: tekst o cenach w kroku 3 zostaje", "#taryfa-zmiana-grupy", "zmiana_grupy_stara_cena", { grupa: "G13", ...lipiec });
    await fakturaZa(plikOdMarca, "05", "2026");
    await naKrok3ZG13();
    await oczekuj("G29: cena sprzed zmiany przy wyniku wstępnym", "#taryfa-zmiana-grupy", "zmiana_grupy_stara_cena_wstepny", { n: 8, grupa: "G13", ...lipiec });
    sprawdz(w("G29: bez poziomego przewijania"), await bezPrzewijaniaWPoziomie(szer));
    await zrzut(`${wariant}-zmiana-grupy-g29-krok3`);
    await szerokosc(px);
    biezacaSzerokosc = px;
  };

  // Trzy teksty zależne od odpowiedzi i plików: opusty z wynikiem wstępnym, brakujące pola bez raportu i wstęp kroku 2
  // przy opustach. Na telefonie także: wybór opustów prawdziwym kliknięciem nie wypycha zaznaczonej odpowiedzi z okna.
  const probaTrzechTekstow = async (wariant, px) => {
    const w = (opis) => `${wariant}, trzy teksty: ${opis}`;
    const szer = px > 500 ? px : 375;
    const plikMiesiecy = (ile) => plik(`trzy_${ile}.csv`, generuj({ od: "2025-01-01", do: new Date(Date.UTC(2025, ile, 0)).toISOString().slice(0, 10), ziarno: 5 }).surowy);
    const [trzy, osiem, dwanascie] = [3, 8, 12].map(plikMiesiecy);
    const plikOdLipca = plik("trzy_zmiana.csv", generuj({ od: "2025-11-01", do: "2026-10-31", ziarno: 5, taryfa: "G11", zmianaTaryfy: { od: "2026-07-01", taryfa: "G13" } }).surowy);
    const plikPgeOsiem = plik("trzy_pge.csv", generujPgeEbok({ od: "2025-01-01", do: "2025-08-31", ziarno: 5 }).bajty);
    const wybierz = async (nazwa, wartosc) => {
      await js(`document.querySelector('input[name="${nazwa}"][value="${wartosc}"]').click()`);
      await poPrzeliczeniu();
    };
    const OPUSTY = '[data-tekst="faktura_opusty"]';
    const WSTEP = '#krok-faktura [data-tekst="faktura_wstep"]';
    const rowny = async (opis, wybor, klucz) => {
      const jest = await tekstEl(wybor);
      sprawdz(w(opis), jest === TEKSTY[klucz], JSON.stringify(jest));
    };
    const poczatek = (klucz) => TEKSTY[klucz].split("{pola}")[0];
    const braki = async (opis, wybor, klucz) => {
      const jest = await tekstEl(wybor);
      sprawdz(w(opis), jest.startsWith(poczatek(klucz)), JSON.stringify(jest));
    };
    biezacaSzerokosc = szer;
    await szerokosc(szer);

    // Opusty z wynikiem wstępnym: zmiana odpowiedzi i zmiana plików, w obie strony.
    await otworz();
    await dodaj([osiem], 1);
    await naKrok(2);
    await wybierz("system_rozliczenia", "opusty");
    await rowny("opusty, 8 miesięcy: faktura_opusty_wstepny", OPUSTY, "faktura_opusty_wstepny");
    await zrzut(`${wariant}-opusty-wstepny`);
    await wybierz("system_rozliczenia", "net_billing_rce");
    sprawdz(w("po powrocie do net-billingu tekstu o opustach nie widać"), !(await widoczny(OPUSTY)));
    await wybierz("system_rozliczenia", "opusty");
    await rowny("i z powrotem opusty: znów faktura_opusty_wstepny", OPUSTY, "faktura_opusty_wstepny");
    await zamienPliki([dwanascie]);
    await rowny("opusty, 12 miesięcy: zwykłe faktura_opusty", OPUSTY, "faktura_opusty");
    await zamienPliki([osiem]);
    await rowny("opusty, znów 8 miesięcy: faktura_opusty_wstepny", OPUSTY, "faktura_opusty_wstepny");

    // Brakujące pola: pod polami, po „Dalej” i w kroku 6, przy zmianie plików.
    const trzyMiejsca = async (opis, klucz) => {
      await dalej();
      const stan = await stanKreatora();
      sprawdz(w(`${opis}: po „Dalej”`), stan.krok === 2 && String(stan.komunikat).includes(poczatek(klucz)), JSON.stringify(stan.komunikat));
      await braki(`${opis}: pod polami kroku 2`, "#faktura-brak-krok2", klucz);
      await braki(`${opis}: w kroku 6`, "#zapis-powod", klucz);
    };
    await otworz();
    await dodaj([trzy], 1);
    await naKrok(2);
    await wybierz("system_rozliczenia", "net_billing_rce");
    await trzyMiejsca("3 miesiące", "faktura_brak_obowiazkowych_bez_raportu");
    await zrzut(`${wariant}-brak-bez-raportu-krok2`);
    await zamienPliki([osiem]);
    await trzyMiejsca("8 miesięcy", "faktura_brak_obowiazkowych");
    await zamienPliki([trzy]);
    await trzyMiejsca("znów 3 miesiące", "faktura_brak_obowiazkowych_bez_raportu");
    await naKrok(3);
    await braki("3 miesiące: pod polami kroku 3", "#faktura-brak", "faktura_brak_obowiazkowych_bez_raportu");
    await zrzut(`${wariant}-brak-bez-raportu-krok3`);

    // Zmiana odpowiedzi po zmianie grupy: przed podaniem grupy, „inna” i G13.
    await otworz();
    await dodaj([plikOdLipca], 1);
    await naKrok(3);
    await braki("zmiana grupy przed podaniem grupy: dzisiejszy tekst", "#faktura-brak", "faktura_brak_obowiazkowych");
    await wybierz("taryfa", "inna");
    await braki("zmiana grupy, „inna”: tekst bez raportu", "#faktura-brak", "faktura_brak_obowiazkowych_bez_raportu");
    await wybierz("taryfa", "g13");
    await braki("zmiana grupy, G13: znów dzisiejszy tekst", "#faktura-brak", "faktura_brak_obowiazkowych");

    // Wstęp kroku 2: po wybranym Pstryku i w trybie ogólnym, z powrotem do net-billingu.
    for (const [opis, plikWstepu, sprzedawca, zwykly] of [["Pstryk", osiem, "pstryk", "faktura_wstep_pstryk"], ["Tauron", osiem, "tauron_sprzedaz", "faktura_wstep"], ["tryb ogólny", plikPgeOsiem, "pge_obrot", "faktura_wstep_ogolny"]]) {
      await otworz();
      await dodaj([plikWstepu], 1);
      await naKrok(2);
      await wybierz("system_rozliczenia", "net_billing_rce");
      await wybierz("sprzedawca", sprzedawca);
      await rowny(`${opis}, net-billing: ${zwykly}`, WSTEP, zwykly);
      const rysunek = await widoczny("#krok-faktura details.rysunek-pokaz");
      await wybierz("system_rozliczenia", "opusty");
      await rowny(`${opis}, opusty: faktura_wstep_opusty`, WSTEP, "faktura_wstep_opusty");
      sprawdz(w(`${opis}, opusty: rysunek faktury bez zmian`), (await widoczny("#krok-faktura details.rysunek-pokaz")) === rysunek);
      if (opis !== "Tauron") await zrzut(`${wariant}-wstep-opusty-${sprzedawca}`);
      await wybierz("system_rozliczenia", "net_billing_rce");
      await rowny(`${opis}, z powrotem net-billing: ${zwykly}`, WSTEP, zwykly);
    }

    // Opusty: wstęp kroku 2 ten sam przy 3, 8 i 12 miesiącach, a „Dalej” zatrzymuje się tylko przy 3.
    for (const [ile, plikOpustow] of [[3, trzy], [8, osiem], [12, dwanascie]]) {
      await otworz();
      await dodaj([plikOpustow], 1);
      await naKrok(2);
      await wybierz("system_rozliczenia", "opusty");
      await rowny(`opusty, ${ile} mies.: faktura_wstep_opusty`, WSTEP, "faktura_wstep_opusty");
      await dalej();
      const stan = await stanKreatora();
      sprawdz(w(`opusty, ${ile} mies.: „Dalej” ${ile === 3 ? "zostaje w kroku 2" : "przechodzi"}`),
        ile === 3 ? stan.krok === 2 && stan.komunikat === TEKSTY.faktura_opusty_za_krotko : stan.krok === 4, JSON.stringify(stan));
    }

    // Plik o nieznanym układzie w opustach: tekst bez zapowiedzi oceny magazynu; po podmianie na plik Taurona wracają jego teksty.
    const nieznanyOsiem = plikNieznanyNaDni("trzy_nieznany_8.csv", "2025-01-01", "2025-08-31");
    await otworz();
    await dodaj([nieznanyOsiem], 1);
    await naKrok(2);
    await wybierz("system_rozliczenia", "opusty");
    await rowny("opusty, plik nieznany, 8 mies.: faktura_opusty_nieznany", OPUSTY, "faktura_opusty_nieznany");
    await zrzut(`${wariant}-opusty-nieznany`);
    await zamienPliki([plikNieznanyRok2025]);
    await rowny("opusty, plik nieznany, 12 mies.: faktura_opusty_nieznany", OPUSTY, "faktura_opusty_nieznany");
    await zamienPliki([dwanascie]);
    await rowny("opusty, po podmianie na Taurona z 12 mies.: faktura_opusty", OPUSTY, "faktura_opusty");
    await zamienPliki([nieznanyOsiem]);
    await rowny("opusty, znów plik nieznany: faktura_opusty_nieznany", OPUSTY, "faktura_opusty_nieznany");
    await zamienPliki([osiem]);
    await rowny("opusty, po podmianie na Taurona z 8 mies.: faktura_opusty_wstepny", OPUSTY, "faktura_opusty_wstepny");

    // Krok 4: podpowiedzi pod mocą, produkcją i ceną z oferty. Każdy wiersz to pliki, system i oczekiwane klucze
    // (moc `null`: schowana); zmiana plików i systemu w obie strony. Stan czytany z elementów strony, więc także przy
    // opustach z 3 miesiącami, gdzie „Dalej” nie dopuszcza do kroku 4.
    const krok4 = () => js(`(() => { const e = (s) => document.querySelector(s); return { moc: e('#moc-pomoc').hidden ? null : e('#moc-pomoc').textContent, mocOpis: e('#p-moc_pv_kwp').getAttribute('aria-describedby'),
      oferta: !e('#oferta-cena-pomoc').hidden, ofertaOpis: e('#p-oferta_magazyn_cena_brutto_zl').getAttribute('aria-describedby'),
      produkcja: e('#produkcja-pomoc').textContent, produkcjaOpis: e('#p-produkcja_roczna_kwh').getAttribute('aria-describedby') }; })()`);
    const sprawdzKrok4 = async (opis, [moc, produkcja, oferta]) => {
      const jest = await krok4();
      const ma = { moc: moc && TEKSTY[moc], mocOpis: moc ? "moc-pomoc" : null, oferta, ofertaOpis: oferta ? "oferta-cena-pomoc" : null,
        produkcja: TEKSTY[produkcja], produkcjaOpis: "produkcja-pomoc produkcja-podpowiedz" };
      sprawdz(w(`krok 4, ${opis}: podpowiedzi mocy, produkcji i ceny z oferty`), JSON.stringify(jest) === JSON.stringify(ma), JSON.stringify(jest));
    };
    const KROTKIE = [null, "instalacja_produkcja_pomoc_niepotrzebna", false];
    const ZWYKLE = ["instalacja_moc_pomoc", "instalacja_produkcja_pomoc", true];
    const NIEZNANE = ["instalacja_moc_pomoc", "instalacja_produkcja_pomoc_krotko", true];
    await otworz();
    await dodaj([trzy], 1);
    await naKrok(2);
    await wybierz("system_rozliczenia", "net_billing_rce");
    await naKrok(4);
    for (const [i, [opis, plikKroku, oczekiwane]] of [["3 miesiące", trzy, KROTKIE], ["8 miesięcy", osiem, KROTKIE], ["12 miesięcy", dwanascie, ZWYKLE], ["znów 8 miesięcy", osiem, KROTKIE], ["plik nieznany, 8 mies.", nieznanyOsiem, NIEZNANE], ["plik nieznany, 12 mies.", plikNieznanyRok2025, NIEZNANE], ["znów 3 miesiące", trzy, KROTKIE]].entries()) {
      if (i > 0) await zamienPliki([plikKroku]);
      sprawdz(w(`krok 4, ${opis}: na ekranie`), (await krok()) === 4);
      await sprawdzKrok4(opis, oczekiwane);
      if (i < 3) await zrzut(`${wariant}-krok4-${[3, 8, 12][i]}-miesiecy`);
    }
    for (const [opis, plikKroku, wOpustach, poPowrocie] of [
      ["12 miesięcy", dwanascie, ["instalacja_moc_pomoc_opusty", "instalacja_produkcja_pomoc", false], ZWYKLE],
      ["plik nieznany, 8 mies.", nieznanyOsiem, ["instalacja_moc_pomoc_opusty", "instalacja_produkcja_pomoc_krotko", false], NIEZNANE],
      ["3 miesiące", trzy, KROTKIE, KROTKIE],
      // Wynik wstępny: w opustach zdanie o mocy stoi, po powrocie do net-billingu znika.
      ["8 miesięcy", osiem, ["instalacja_moc_pomoc_opusty", "instalacja_produkcja_pomoc_niepotrzebna", false], KROTKIE],
    ]) {
      await otworz();
      await dodaj([plikKroku], 1);
      await naKrok(2);
      await wybierz("system_rozliczenia", "opusty");
      await sprawdzKrok4(`opusty, ${opis}`, wOpustach);
      if (opis !== "3 miesiące") {
        sprawdz(w(`krok 4, opusty, ${opis}: na ekranie`), await naKrok(4));
        await sprawdzKrok4(`opusty na ekranie, ${opis}`, wOpustach);
        if (opis === "12 miesięcy") await zrzut(`${wariant}-krok4-opusty`);
        await naKrok(2);
      }
      await wybierz("system_rozliczenia", "net_billing_rce");
      await sprawdzKrok4(`z powrotem net-billing, ${opis}`, poPowrocie);
    }

    // Telefon: prawdziwe kliknięcie „system opustów” przy pytaniu na ekranie (okno 375 × 667).
    if (szer === 375) {
      const ODPOWIEDZ = `document.querySelector('input[name="system_rozliczenia"][value="opusty"]')`;
      const polozenie = () => js(`(() => { const r = ${ODPOWIEDZ}.closest('label').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, gora: Math.round(r.top), dol: Math.round(r.bottom), okno: window.innerHeight }; })()`);
      for (const [opis, przewin, wymagane] of [
        ["pytanie na górze okna", `document.querySelector('[data-pole="system_rozliczenia"]').scrollIntoView({ block: "start" })`, true],
        ["odpowiedź na dole okna", `${ODPOWIEDZ}.closest('label').scrollIntoView({ block: "end" })`, true],
        ["odpowiedź przy samej górze okna (pytanie nad oknem)", `${ODPOWIEDZ}.closest('label').scrollIntoView({ block: "start" })`, false],
      ]) {
        await strona("Emulation.setDeviceMetricsOverride", { width: 375, height: 667, deviceScaleFactor: 1, mobile: true });
        await otworz();
        await dodaj([osiem], 1);
        await naKrok(2);
        await js(przewin);
        await spokoj();
        const przed = await polozenie();
        for (const type of ["mousePressed", "mouseReleased"]) await strona("Input.dispatchMouseEvent", { type, x: przed.x, y: przed.y, button: "left", clickCount: 1 });
        await poPrzeliczeniu();
        await spokoj(true);
        const po = await polozenie();
        const zaznaczona = await js(`${ODPOWIEDZ}.checked`);
        const wOknie = po.gora >= 0 && po.dol <= po.okno;
        sprawdz(w(`kliknięcie, ${opis}: przesunięcie ${po.gora - przed.gora} px, przed ${przed.gora}–${przed.dol}, po ${po.gora}–${po.dol}, okno ${po.okno} px, w całości w oknie: ${wOknie ? "tak" : "nie"}`), zaznaczona && (wOknie || !wymagane));
      }
      await szerokosc(szer);
    }
    await szerokosc(px);
    biezacaSzerokosc = px;
  };

  // Raport z eLicznika z sześcioma seriami: dwie „netto” i cztery dodatkowe (energia czynna bez zbilansowania i energia
  // bierna). Narzędzie usuwa serie dodatkowe z pliku, mówi o tym tekstem plik_serie_usuniete w kroku 1 i w podglądzie
  // (plik jest przyjęty „z uwagą”), zapisuje ich nazwy w zgloszenie.json i wysyła pomiary takie same jak dla pliku
  // z samymi seriami „netto”.
  const probaSerii = async (wariant, px) => {
    const w = (opis) => `${wariant}, serie dodatkowe: ${opis}`;
    biezacaSzerokosc = px;
    await szerokosc(px);
    await otworz();
    await zrzut(`${wariant}-stopka-wersji`);
    sprawdz(w("stopka: wersja 0.3.12"), (await tekstEl("#wersja")).startsWith("To jest wersja 0.3.12. "));
    const numer = await numerStrony();
    const tekstSerii = TEKSTY.plik_serie_usuniete.replace("{serie}", SERIE_DODATKOWE.join(", "));
    await dodaj([plikSzescSerii], 1);
    const li = () => js(`(() => { const li = document.querySelectorAll('#lista-plikow > li')[0];
      return { plakietka: li.querySelector('.plakietka').textContent, uwagi: [...li.querySelectorAll('p.uwaga')].map((p) => p.textContent), tekst: li.textContent }; })()`);
    const k = await li();
    sprawdz(w("krok 1: plik przyjęty z uwagą, tekst plik_serie_usuniete z nazwami czterech usuniętych serii w kolejności alfabetycznej, bez słów o energii biernej w starym brzmieniu"),
      k.plakietka === TEKSTY.plik_stan_uwaga && k.uwagi.length === 1 && k.uwagi[0] === tekstSerii && !k.tekst.includes("zostawia te wiersze bez zmian"), JSON.stringify(k));
    sprawdz(w("krok 1: zakres z samych serii „netto” (styczeń: jeden pełny miesiąc)"), (await tekstEl("#zakres")).includes("1 pełny miesiąc"), await tekstEl("#zakres"));
    await zrzut(`${wariant}-serie-krok1`);

    sprawdz(w("do kroku 5"), await naKrok(5));
    const podglad = await listaPodgladu();
    // Dane z faktury uzupełnia przejście przez kroki 2 i 3 (bez nich „Dalej” stoi), więc w ZIP-ie jest też faktury.json.
    sprawdz(w("podgląd: lista plików zgłoszenia (zgloszenie.json, faktury.json, pomiary_1.csv) bez serii dodatkowych w nazwach"), JSON.stringify(podglad) === JSON.stringify(["zgloszenie.json", "faktury.json", "pomiary_1.csv"]), JSON.stringify(podglad));
    const zgl = JSON.parse(await zPodgladu("zgloszenie.json"));
    sprawdz(w("podgląd zgloszenie.json: usuniete_serie z czterema nazwami, na końcu wpisu pliku po usuniete_kolumny"),
      JSON.stringify(zgl.pliki[0].usuniete_serie) === JSON.stringify(SERIE_DODATKOWE) && JSON.stringify(Object.keys(zgl.pliki[0]).slice(-2)) === JSON.stringify(["usuniete_kolumny", "usuniete_serie"]), JSON.stringify(zgl.pliki[0]));
    sprawdz(w("podgląd zgloszenie.json: bez uwagi o energii biernej"), !JSON.stringify(zgl.uwagi ?? []).includes("BIERNA"), JSON.stringify(zgl.uwagi));
    sprawdz(w("podgląd zgloszenie.json: uwaga SERIE_USUNIETE przy pliku 0, jedna"),
      (zgl.uwagi ?? []).filter((u) => u.kod === "SERIE_USUNIETE").length === 1 && (zgl.uwagi ?? []).some((u) => u.kod === "SERIE_USUNIETE" && u.gdzie === "pliki[0]"), JSON.stringify(zgl.uwagi));
    await js("document.querySelector('#podglad details[data-plik=\"pomiary_1.csv\"] summary').click()");
    await spokoj();
    const wPodgladzie = await js(`(() => { const d = document.querySelector('#podglad details[data-plik="pomiary_1.csv"]');
      return { tekst: [...d.querySelectorAll('p.drobny')].map((p) => p.textContent), pre: d.querySelector('pre').textContent, usuniete: d.querySelector('dl').textContent }; })()`);
    sprawdz(w("podgląd pliku pomiarów: tekst plik_serie_usuniete pod usuniętymi kolumnami, pierwsze wiersze bez usuniętych serii"),
      wPodgladzie.tekst[0] === tekstSerii && wPodgladzie.usuniete.includes(TEKSTY.podglad_usuniete) && !wPodgladzie.pre.includes("bierna") && !wPodgladzie.pre.includes("energia czynna pobrana;"), JSON.stringify(wPodgladzie).slice(0, 300));
    await zrzut(`${wariant}-serie-podglad`);

    sprawdz(w("do kroku 6"), await naKrok(6));
    const wyslane = await wyslijZAdresem(`jan@${D}`);
    const zip = await zipZadania();
    sprawdz(w("wysyłka: jedno żądanie, ZIP z zgloszenie.json, faktury.json i pomiary_1.csv"), wyslane === 1 && JSON.stringify(zip?.map((x) => x.nazwa)) === JSON.stringify(["zgloszenie.json", "faktury.json", "pomiary_1.csv"]), JSON.stringify(zip?.map((x) => x.nazwa)));
    const pomiary = zip?.find((x) => x.nazwa === "pomiary_1.csv")?.bajty;
    sprawdz(w("wysłany ZIP: pomiary_1.csv bajt w bajt jak dla pliku z samymi seriami „netto”, bez żadnej usuniętej serii"),
      Boolean(pomiary) && Buffer.compare(Buffer.from(pomiary), pomiaryStycznia) === 0, `${pomiary?.length} B, oczekiwane ${pomiaryStycznia.length} B`);
    const wyslanyJson = zip ? jsonZip(zip, "zgloszenie.json") : null;
    sprawdz(w("wysłany ZIP: zgloszenie.json z usuniete_serie, numer i wersja 0.3.12"),
      JSON.stringify(wyslanyJson?.pliki?.[0]?.usuniete_serie) === JSON.stringify(SERIE_DODATKOWE) && wyslanyJson.numer === numer && wyslanyJson.narzedzie === "0.3.12", JSON.stringify(wyslanyJson?.pliki?.[0]));
    sprawdz(w("po przyjęciu: ekran z numerem zgłoszenia"), (await stan6()).wyslane);
  };

  // Raport z eLicznika tylko z energią pobraną i oddaną przed zbilansowaniem: plik przyjęty bez uwagi, z informacją
  // plik_przed_bilansem w kroku 1 i w podglądzie, sumy miesięczne jak dla pliku „netto” z dopiskiem pod tabelą,
  // a w wysłanym ZIP-ie wiersze z pliku bez zmiany wartości.
  const probaPrzedBilansem = async (wariant, px) => {
    const w = (opis) => `${wariant}, przed zbilansowaniem: ${opis}`;
    const rowne = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const karty = () => js(`[...document.querySelectorAll('#lista-plikow > li')].map((li) => ({ plakietka: li.querySelector('.plakietka').textContent,
      teksty: [...li.querySelectorAll(':scope > p')].map((p) => p.textContent), uwagi: [...li.querySelectorAll('p.uwaga')].map((p) => p.textContent) }))`);
    const miesiace = () => js(`(() => { const d = document.querySelector('#podglad details[data-plik="miesiace"]'); if (!d) return null;
      return { wiersze: [...d.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent)), dopisek: [...d.querySelectorAll('.tabela-przewijana ~ p')].map((p) => p.textContent) }; })()`);
    const wPodgladzie = (nazwa) => js(`(() => { const d = document.querySelector('#podglad details[data-plik="${nazwa}"]');
      return { teksty: [...d.querySelectorAll('p.drobny')].map((p) => p.textContent), pre: d.querySelector('pre').textContent }; })()`);
    const rozwinPodglad = async () => {
      await js("document.querySelectorAll('#podglad details').forEach((d) => { d.open = true; })");
      await spokoj();
    };
    const tekstBiernych = TEKSTY.plik_serie_usuniete_przed.replace("{serie}", SERIE_BIERNE.join(", "));
    biezacaSzerokosc = px;
    await szerokosc(px);
    await otworz();

    // Wzorzec: ten sam styczeń z seriami „netto”, bez dopisku pod tabelą.
    await dodaj([plikStyczen], 1);
    const zakresNetto = await tekstEl("#zakres");
    sprawdz(w("plik „netto”: bez informacji o energii przed zbilansowaniem"), rowne((await karty())[0].teksty, [TEKSTY.plik_przyjety]), JSON.stringify(await karty()));
    await naKrok(5);
    const sumyNetto = await miesiace();
    sprawdz(w("plik „netto”: tabela miesięcy bez dopisku"), sumyNetto?.wiersze.length === 1 && sumyNetto.dopisek.length === 0, JSON.stringify(sumyNetto));

    // Sam plik przed zbilansowaniem.
    await zamienPliki([plikPrzed]);
    await naKrok(1);
    let k = await karty();
    sprawdz(w("krok 1: plakietka „Przyjęty”, pod plik_przyjety stoi plik_przed_bilansem, bez żadnej uwagi"),
      k.length === 1 && k[0].plakietka === TEKSTY.plik_stan_przyjety && rowne(k[0].teksty, [TEKSTY.plik_przyjety, TEKSTY.plik_przed_bilansem]) && k[0].uwagi.length === 0, JSON.stringify(k));
    sprawdz(w("krok 1: zakres taki sam jak dla pliku „netto”"), (await tekstEl("#zakres")) === zakresNetto, await tekstEl("#zakres"));
    await szerokosc(320);
    sprawdz(w("krok 1: 320 px bez poziomego przewijania"), await bezPrzewijaniaWPoziomie(320));
    await szerokosc(px);
    await zrzut(`${wariant}-przed-bilansem-krok1`);
    sprawdz(w("do kroku 5"), await naKrok(5));
    await rozwinPodglad();
    const p = await wPodgladzie("pomiary_1.csv");
    sprawdz(w("podgląd pliku: plik_przed_bilansem nad pierwszymi wierszami, wiersze takie jak w pliku"),
      rowne(p.teksty, [TEKSTY.plik_przed_bilansem, TEKSTY.podglad_pierwsze_wiersze]) && p.pre === pomiaryPrzed.toString("utf8").split("\n").slice(0, 6).join("\n"), JSON.stringify(p));
    let m = await miesiace();
    sprawdz(w("tabela miesięcy: sumy jak dla pliku „netto”, pod tabelą podglad_miesiace_przed"), rowne(m?.wiersze, sumyNetto?.wiersze) && rowne(m?.dopisek, [TEKSTY.podglad_miesiace_przed]), JSON.stringify(m));
    await szerokosc(320);
    sprawdz(w("krok 5 z rozwiniętym podglądem: 320 px bez poziomego przewijania"), await bezPrzewijaniaWPoziomie(320));
    await szerokosc(px);
    await zrzut(`${wariant}-przed-bilansem-podglad`);
    sprawdz(w("do kroku 6"), await naKrok(6));
    const wyslane = await wyslijZAdresem(`jan@${D}`);
    const zip = await zipZadania();
    const pomiary = zip?.find((x) => x.nazwa === "pomiary_1.csv")?.bajty;
    sprawdz(w("wysłany ZIP: jedno żądanie, pomiary_1.csv bajt w bajt jak wiersze pliku bez numerów"),
      wyslane === 1 && Boolean(pomiary) && Buffer.compare(Buffer.from(pomiary), pomiaryPrzed) === 0, `${wyslane}, ${pomiary?.length} B, oczekiwane ${pomiaryPrzed.length} B`);
    const z = zip ? jsonZip(zip, "zgloszenie.json") : null;
    sprawdz(w("wysłany ZIP: zgloszenie.json bez usuniete_serie i bez uwag o pliku"),
      Boolean(z) && !("usuniete_serie" in z.pliki[0]) && !(z.uwagi ?? []).some((u) => u.gdzie.startsWith("pliki[")), JSON.stringify([z?.pliki, z?.uwagi]));

    // Z energią bierną: „Przyjęty z uwagą” i oba teksty.
    await otworz();
    await dodaj([plikPrzedBierna], 1);
    k = await karty();
    sprawdz(w("energia bierna: plakietka „Przyjęty z uwagą”, plik_przed_bilansem i plik_serie_usuniete_przed z dwiema nazwami"),
      k[0].plakietka === TEKSTY.plik_stan_uwaga && rowne(k[0].teksty, [TEKSTY.plik_przyjety, TEKSTY.plik_przed_bilansem, tekstBiernych]) && rowne(k[0].uwagi, [tekstBiernych]), JSON.stringify(k));
    await naKrok(5);
    sprawdz(w("energia bierna: oba teksty także w podglądzie pliku"),
      rowne((await wPodgladzie("pomiary_1.csv")).teksty, [TEKSTY.plik_przed_bilansem, tekstBiernych, TEKSTY.podglad_pierwsze_wiersze]), JSON.stringify(await wPodgladzie("pomiary_1.csv")));

    // Ten sam miesiąc w pliku „netto” i przed zbilansowaniem, potem usunięcie tego drugiego.
    await zamienPliki([plikStyczen, plikPrzed]);
    await naKrok(1);
    k = await karty();
    sprawdz(w("ten sam miesiąc w obu postaciach: oba pliki „Przyjęty”, bez blokady, zakres jak dla jednego"),
      rowne(k.map((x) => x.plakietka), [TEKSTY.plik_stan_przyjety, TEKSTY.plik_stan_przyjety]) && (await tekstEl("#blokady")) === "" && (await tekstEl("#zakres")) === zakresNetto, JSON.stringify([k, await tekstEl("#blokady")]));
    await naKrok(5);
    m = await miesiace();
    sprawdz(w("ten sam miesiąc w obu postaciach: energia policzona raz, dopisek pod tabelą"), rowne(m?.wiersze, sumyNetto?.wiersze) && rowne(m?.dopisek, [TEKSTY.podglad_miesiace_przed]), JSON.stringify(m));
    await naKrok(1);
    await js("document.querySelectorAll('#lista-plikow > li')[1].querySelector('.plik-naglowek button').click()");
    await poOdczycie();
    await naKrok(5);
    m = await miesiace();
    sprawdz(w("po usunięciu pliku przed zbilansowaniem: dopisek pod tabelą znika, sumy bez zmian"), rowne(m?.wiersze, sumyNetto?.wiersze) && m?.dopisek.length === 0, JSON.stringify(m));

    // Jedna energia po zbilansowaniu, druga tylko przed.
    await otworz();
    await dodaj([plikMieszany], 1);
    k = await karty();
    sprawdz(w("jedna energia po zbilansowaniu, druga tylko przed: „Odrzucony” i blad_serie_mieszane"), k[0].plakietka === TEKSTY.plik_stan_odrzucony && rowne(k[0].teksty, [TEKSTY.blad_serie_mieszane]), JSON.stringify(k));
  };

  // Opis układu plików w wiadomości bez pliku: starsze liczenie, które kończy się po nowszym, nie nadpisuje jego
  // wyniku. Odczyt pierwszego pliku z listy prób jest wstrzymany w karcie do czasu, aż nowsze liczenie się skończy.
  // „Twoje odpowiedzi” w kroku 5. Części z nazwą, etykietami i wartościami tak, jak stoją na stronie.
  const odpowiedzi = () => js(`[...document.querySelectorAll('#podsumowanie section')].map((s) => ({ tytul: s.querySelector('h3').textContent,
    wiersze: [...s.querySelectorAll('dt')].map((dt) => [dt.textContent, dt.nextElementSibling.textContent]) }))`);
  const wierszeCzesci = async (tytul) => (await odpowiedzi()).find((c) => c.tytul === tytul)?.wiersze ?? [];
  const przyciskiPopraw = () => js("[...document.querySelectorAll('#podsumowanie button')].map((b) => { const r = b.getBoundingClientRect(); return { krok: b.dataset.popraw, napis: b.textContent, opis: b.getAttribute('aria-label'), dotyk: r.height >= 44 && r.width >= 44 }; })");
  const popraw5 = (n) => klik(`#podsumowanie button[data-popraw="${n}"]`);
  const fakturaZPodgladu = async () => JSON.parse((await zPodgladu("faktury.json")) || "{}").raport ?? {};
  const OKRES_ROKU = "od grudnia 2025 r. do listopada 2026 r. (pełne miesiące)";

  // Oba tryby: odpowiedzi z plików zgłoszenia, „Popraw” przy cenie, nowa cena w podsumowaniu, faktury.json i ZIP-ie.
  const probaOdpowiedzi = async (wariant, px, { nazwa, plikDanych, operator, grupa, strefy }) => {
    const w = (opis) => `${wariant}, odpowiedzi (${nazwa}): ${opis}`;
    const radio = (n, v) => klik(`input[name="${n}"][value="${v}"]`);
    biezacaSzerokosc = px;
    await szerokosc(px);
    await otworz();
    await dodaj([plikDanych], 1);
    await naKrok(2);
    await radio("system_rozliczenia", "net_billing_rcem");
    await radio("sprzedawca", "tauron_sprzedaz");
    await ustawListe("#p-okres-lista", "2026-10");
    await naKrok(3);
    await radio("rodzaj_ceny", "stala");
    await radio("rodzaj_umowy", "oferta");
    await radio("taryfa", grupa);
    // Zera na końcu i jedno miejsce po przecinku: podsumowanie ma zapis z pliku, a nie z pola.
    const ceny = ["0,71000", "1,12000", "0,45500"].slice(0, strefy.length);
    for (const [i, c] of ceny.entries()) await wpisz(`#p-cena-${i}`, c, "input");
    await js("document.querySelector('#dodaj-oplate').click()");
    await wpisz("#p-oplata-0-nazwa", "Opłata &lt", "input");
    await wpisz("#p-oplata-0-kwota", "12,5", "input");
    await wpisz("#p-oplata_mocowa_zl_mies", "11,11", "input");
    await naKrok(4);
    await wpisz("#p-moc_pv_kwp", "6,5", "input");
    await radio("magazyn", "nie");
    await wpisz("#p-oferta_magazyn_pojemnosc_kwh", "10", "input");
    await wpisz("#p-oferta_magazyn_cena_brutto_zl", "24000", "input");
    await naKrok(5);
    await spokoj();

    const naglowki = await js("[...document.querySelectorAll('#krok-sprawdzenie h2')].map((h) => h.textContent)");
    sprawdz(w("„Twoje odpowiedzi” nad „Pliki zgłoszenia”, pod nimi zdanie wstępu"), JSON.stringify(naglowki) === JSON.stringify([TEKSTY.podsumowanie_tytul, TEKSTY.podglad_tytul]) &&
      (await tekstEl("#podsumowanie > p")) === TEKSTY.podsumowanie_wstep, JSON.stringify(naglowki));
    const CENY = (cenaPierwsza) => [
      ["Rodzaj ceny", "stała, ze stawką z cennika"], ["Cena z taryfy sprzedawcy", "nie, z oferty albo cennika sprzedawcy"], ["Grupa taryfowa", TEKSTY.opcje_taryfa[grupa]],
      ...strefy.map((s, i) => [`Cena netto, ${s}`, `${[cenaPierwsza, "1,12", "0,455"][i]} zł za 1 kWh`]),
      ["Opłata handlowa i inne opłaty sprzedawcy", "Opłata &lt: 12,50 zł netto za miesiąc"], ["Opłata mocowa", "11,11 zł netto za miesiąc"],
    ];
    const oczekiwane = [
      { tytul: "Plik z licznika", wiersze: [["Operator sieci", operator], ["Okres danych", OKRES_ROKU]] },
      { tytul: "Faktura", wiersze: [["Sprzedawca energii", "Tauron Sprzedaż"], ["Miesiąc faktury", "październik 2026"], ["Rozliczenie energii oddanej", "net-billing, cena miesięczna (RCEm)"]] },
      { tytul: "Cena energii", wiersze: CENY("0,71") },
      { tytul: "Dodatkowe dane", wiersze: [["Moc instalacji", "6,5 kWp"], ["Masz już magazyn energii", "nie"], ["Oferta na magazyn", "10 kWh za 24\u00a0000 zł brutto"]] },
    ];
    const stan = await odpowiedzi();
    sprawdz(w("cztery części z wierszami z plików zgłoszenia"), JSON.stringify(stan) === JSON.stringify(oczekiwane), JSON.stringify(stan));
    sprawdz(w("nazwa opłaty ze znakami specjalnymi stoi jako tekst, wartości bez elementów w środku"), (await js("document.querySelectorAll('#podsumowanie dd *').length")) === 0);
    const przyciski = await przyciskiPopraw();
    sprawdz(w("„Popraw” przy każdej części, z opisem dla czytnika ekranu i celem dotyku 44 px"),
      JSON.stringify(przyciski.map((p) => [p.krok, p.napis, p.opis, p.dotyk])) === JSON.stringify(oczekiwane.map((c, i) => [String(i + 1), "Popraw", `Popraw część „${c.tytul}”`, true])), JSON.stringify(przyciski));
    for (const szer of [320, 390, px]) {
      await szerokosc(szer);
      sprawdz(w(`krok 5, ${szer} px: bez poziomego przewijania`), await bezPrzewijaniaWPoziomie(szer));
    }
    await zrzut(`${wariant}-podsumowanie-${nazwa}`);
    await klik("#p-zgoda");

    for (const n of [1, 2, 4, 3]) {
      await popraw5(n);
      const s = await stanKreatora();
      sprawdz(w(`„Popraw” w części ${n}: krok ${n} z fokusem na nagłówku`), s.krok === n && s.fokusNaglowek, JSON.stringify(s));
      if (n !== 3) {
        sprawdz(w(`„Dalej” z kroku ${n} wraca do kroku 5 bez zatrzymania`), await naKrok(5));
        await spokoj();
      }
    }
    await wpisz("#p-cena-0", "0,99000", "input");
    await dalej();
    await dalej();
    await spokoj();
    sprawdz(w("po zmianie ceny i „Dalej”: krok 5 z nową ceną w podsumowaniu, reszta odpowiedzi bez zmian"),
      (await krok()) === 5 && JSON.stringify(await wierszeCzesci("Cena energii")) === JSON.stringify(CENY("0,99")) && JSON.stringify((await odpowiedzi()).filter((c) => c.tytul !== "Cena energii")) === JSON.stringify(oczekiwane.filter((c) => c.tytul !== "Cena energii")),
      JSON.stringify(await odpowiedzi()));
    const plik = await fakturaZPodgladu();
    sprawdz(w("nowa cena w faktury.json w podglądzie"), [plik.cena_energii_netto_zl_kwh].flat()[0] === "0.99000", JSON.stringify(plik));
    sprawdz(w("zgoda po „Popraw” zostaje"), await js("document.querySelector('#p-zgoda').checked"));
    await naKrok(6);
    const wyslane = await wyslijZAdresem(`jan@${D}`);
    const zip = await zipZadania();
    sprawdz(w("wysłany ZIP ma nową cenę"), wyslane === 1 && [zip && jsonZip(zip, "faktury.json").raport.cena_energii_netto_zl_kwh].flat()[0] === "0.99000");
  };

  // Tryb Taurona: Pstryk bez odpowiedzi z kroku 4 i system opustów.
  const probaOdpowiedziBraki = async (wariant, px) => {
    const w = (opis) => `${wariant}, odpowiedzi: ${opis}`;
    const radio = (n, v) => klik(`input[name="${n}"][value="${v}"]`);
    biezacaSzerokosc = px;
    await szerokosc(px);
    await otworz();
    await dodaj([plikDwanascie], 1);
    await naKrok(2);
    await radio("system_rozliczenia", "net_billing_rce");
    await radio("sprzedawca", "pstryk");
    await klik("#p-okres-inny");
    await wpisz("#p-okres_od", "2026-01-01", "input");
    await wpisz("#p-okres_do", "2026-02-28", "input");
    await naKrok(3);
    await radio("taryfa", "g13");
    await wpisz("#p-cena", "-0,12", "input");
    await naKrok(5);
    await spokoj();
    sprawdz(w("Pstryk, cena dynamiczna: okres faktury datami, bez źródła ceny i opłat sprzedawcy, ujemna średnia cena"),
      JSON.stringify(await wierszeCzesci("Faktura")) === JSON.stringify([["Sprzedawca energii", "Pstryk"], ["Okres faktury", "od 1.01.2026 do 28.02.2026"], ["Rozliczenie energii oddanej", "net-billing, cena zmienna w ciągu doby (RCE)"]]) &&
      JSON.stringify(await wierszeCzesci("Cena energii")) === JSON.stringify([["Rodzaj ceny", "dynamiczna, zmienia się co godzinę"], ["Grupa taryfowa", "G13"], ["Średnia cena netto", "-0,12 zł za 1 kWh"]]),
      JSON.stringify(await odpowiedzi()));
    const dodatkowe = await wierszeCzesci("Dodatkowe dane");
    sprawdz(w("bez odpowiedzi z kroku 4 trzy wiersze „brak odpowiedzi” (nie „nie”), oznaczone klasą"),
      JSON.stringify(dodatkowe) === JSON.stringify([["Moc instalacji", "brak odpowiedzi"], ["Masz już magazyn energii", "brak odpowiedzi"], ["Oferta na magazyn", "brak odpowiedzi"]]) &&
      (await js("document.querySelectorAll('#podsumowanie dd.brak').length")) === 3, JSON.stringify(dodatkowe));
    await zrzut(`${wariant}-podsumowanie-pstryk`);

    await popraw5(2);
    await radio("system_rozliczenia", "opusty");
    await dalej();
    sprawdz(w("opusty po „Popraw” w fakturze: „Dalej” z kroku 2 omija krok 3"), (await krok()) === 4);
    await radio("magazyn", "tak");
    await js(`(() => { const m = document.querySelector('[data-miesiac="magazyn_od"]'); m.querySelector('[data-czesc="miesiac"]').value = '05'; m.querySelector('[data-czesc="rok"]').value = '2025';
      m.querySelector('select').dispatchEvent(new Event("change", { bubbles: true })); })()`);
    await poPrzeliczeniu();
    await dalej();
    await spokoj();
    const stan = await odpowiedzi();
    sprawdz(w("opusty: bez części „Cena energii”, w fakturze tylko sposób rozliczenia, magazyn z pojemnością bez odpowiedzi"),
      JSON.stringify(stan.map((c) => c.tytul)) === JSON.stringify(["Plik z licznika", "Faktura", "Dodatkowe dane"]) &&
      JSON.stringify(stan[1].wiersze) === JSON.stringify([["Rozliczenie energii oddanej", "system opustów (net-metering)"]]) &&
      JSON.stringify(stan[2].wiersze) === JSON.stringify([["Moc instalacji", "brak odpowiedzi"], ["Masz już magazyn energii", "tak"], ["Pojemność magazynu", "brak odpowiedzi"], ["Magazyn działa od", "maj 2025"]]),
      JSON.stringify(stan));
    sprawdz(w("opusty: „Popraw” tylko przy trzech częściach"), JSON.stringify((await przyciskiPopraw()).map((p) => p.krok)) === JSON.stringify(["1", "2", "4"]));
    sprawdz(w("opusty: wstęp bez zdania o cenach i opłatach"), (await tekstEl("#podsumowanie > p")) === TEKSTY.podsumowanie_wstep_opusty, await tekstEl("#podsumowanie > p"));
    await zrzut(`${wariant}-podsumowanie-opusty`);
    await popraw5(4);
    sprawdz(w("opusty: „Popraw” w dodatkowych danych otwiera krok 4 z zachowanymi wartościami"), (await krok()) === 4 && (await js("document.querySelector('input[name=\"magazyn\"]:checked')?.value")) === "tak");
    await dalej();
    sprawdz(w("opusty: „Dalej” z kroku 4 wraca do kroku 5"), (await krok()) === 5);
  };

  // „Popraw” i rozwijanie nazwy pliku prawdziwym kliknięciem prosto z pola uwag, przy pliku o nieznanym układzie:
  // pierwsze kliknięcie działa, a uwagi, potwierdzenie i zgoda zostają.
  const probaPoprawPoUwadze = async (wariant, px) => {
    const w = (opis) => `${wariant}, prosto z uwag: ${opis}`;
    biezacaSzerokosc = px;
    await szerokosc(px);
    await otworz();
    await dodaj([plikNieznanyStyczen], 1);
    await naKrok(5);
    await spokoj();
    await klik("#p-potwierdzenie");
    await klik("#p-zgoda");
    const dopisz = async (tekst) => {
      await js("(() => { const t = document.querySelector('#p-komentarz'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); })()");
      await strona("Input.insertText", { text: tekst });
      await poPrzeliczeniu();
      await spokoj();
    };
    await dopisz("Uwaga z proby.");
    // Przycisk myszy puszczony po przeliczeniu (dłużej niż 250 ms od wciśnięcia): przeliczenie nie może podmienić nazwy
    // pliku pod myszą, a rozwinięty plik ma treść z ostatnim znakiem uwag.
    const KOMENTARZ = 'document.querySelector(\'#podglad details[data-plik="komentarz.txt"]\')';
    const trescKomentarza = () => js(`${KOMENTARZ}?.querySelector("pre")?.textContent.trimEnd() ?? null`);
    await strona("Input.insertText", { text: " Dalszy ciag." });
    const [x, y] = await js(`(() => { const e = ${KOMENTARZ}.querySelector("summary"); e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await strona("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await new Promise((ok) => setTimeout(ok, 600));
    await poPrzeliczeniu();
    const przedPuszczeniem = await trescKomentarza();
    await strona("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
    await spokoj();
    sprawdz(w("przeliczenie z ostatnią zmianą uwag kończy się przed puszczeniem przycisku"), przedPuszczeniem === "Uwaga z proby. Dalszy ciag.", String(przedPuszczeniem));
    sprawdz(w("kliknięcie nazwy komentarz.txt zaraz po ostatnim znaku uwag rozwija go z pełną treścią"),
      (await js(`${KOMENTARZ}.open`)) && (await trescKomentarza()) === "Uwaga z proby. Dalszy ciag.", String(await js(`${KOMENTARZ}.open`)));
    await klikMysza('#podglad details[data-plik="faktury.json"] > summary');
    sprawdz(w("pierwsze kliknięcie nazwy pliku w podglądzie rozwija go"), await js("document.querySelector('#podglad details[data-plik=\"faktury.json\"]').open"));
    await dopisz(" Koniec.");
    sprawdz(w("po dalszym pisaniu rozwinięte pliki zostają rozwinięte, a komentarz.txt ma nową treść"),
      (await js(`${KOMENTARZ}.open && document.querySelector('#podglad details[data-plik="faktury.json"]').open`)) && (await trescKomentarza()) === "Uwaga z proby. Dalszy ciag. Koniec.", String(await trescKomentarza()));
    await klikMysza('#podsumowanie button[data-popraw="2"]');
    sprawdz(w("pierwsze kliknięcie „Popraw” otwiera krok 2"), (await krok()) === 2, String(await krok()));
    await naKrok(5);
    await spokoj();
    const stan = await js("[document.querySelector('#p-komentarz').value, document.querySelector('#p-potwierdzenie').checked, document.querySelector('#p-zgoda').checked]");
    sprawdz(w("po „Popraw” i powrocie do kroku 5 uwagi, potwierdzenie i zgoda zostają"), JSON.stringify(stan) === JSON.stringify(["Uwaga z proby. Dalszy ciag. Koniec.", true, true]), JSON.stringify(stan));
    // Zmiana listy plików: komentarz.txt znika po usunięciu uwag i wraca po wpisaniu, a reszta listy stoi jak stała.
    const lista = () => js("[...document.querySelectorAll('#podglad details.plik-zip')].map((d) => d.dataset.plik + (d.open ? '+' : ''))");
    const zUwagami = await lista();
    await wpisz("#p-komentarz", "", "input");
    await spokoj();
    const bezUwag = await lista();
    sprawdz(w("po usunięciu uwag komentarz.txt znika z listy, a pozostałe pliki zostają jak były"),
      JSON.stringify(bezUwag) === JSON.stringify(zUwagami.filter((n) => !n.startsWith("komentarz.txt"))) && bezUwag.includes("faktury.json+"), JSON.stringify(bezUwag));
    await wpisz("#p-komentarz", "Nowa uwaga.", "input");
    await spokoj();
    const znow = await lista();
    sprawdz(w("po wpisaniu uwag komentarz.txt wraca na swoje miejsce, zwinięty"),
      JSON.stringify(znow) === JSON.stringify(zUwagami.map((n) => n.replace(/^komentarz\.txt\+$/, "komentarz.txt"))) && (await trescKomentarza()) === "Nowa uwaga.", JSON.stringify(znow));
  };

  // Uwagi kroku 2 o tym, czego nie będzie w raporcie: okres faktury (najwyżej jedna naraz), system „nie wiem” i Pstryk
  // z RCEm. Dane Taurona mają przerwę: styczeń i luty są pełne, ale ciąg pełnych miesięcy to maj–grudzień.
  const probaUwagOkresu = async (wariant, px) => {
    const w = (opis) => `${wariant}, uwagi kroku 2: ${opis}`;
    const radio = (n, v) => klik(`input[name="${n}"][value="${v}"]`);
    const UWAGI = { poza: "#faktura-poza-zakresem", inny: "#faktura-okres-inny", niewiem: '[data-tekst="faktura_system_nie_wiem"]', rcem: '[data-tekst="pstryk_rcem"]' };
    const widac = async () => {
      const w2 = [];
      for (const [nazwa, wybor] of Object.entries(UWAGI)) if (await widoczny(wybor)) w2.push(nazwa);
      return w2.join();
    };
    const daty = async (od, doDnia) => {
      await wpisz("#p-okres_od", od);
      await wpisz("#p-okres_do", doDnia);
      await spokoj();
      return widac();
    };
    biezacaSzerokosc = px;
    await szerokosc(px);
    await otworz();
    await dodaj([plikStyczenLuty, plikMajGrudzien], 2);
    await naKrok(2);
    await radio("system_rozliczenia", "net_billing_rce");
    await radio("sprzedawca", "tauron_sprzedaz");
    await wybierzZListy("2025-06");
    await spokoj();
    sprawdz(w("pełny miesiąc z ciągu: bez uwagi"), (await widac()) === "", await widac());
    // Miesiąca sprzed przerwy na liście nie ma, więc podaje się go przez „inny miesiąc”.
    await wybierzMiesiac("01", "2025");
    await spokoj();
    sprawdz(w("pełny miesiąc sprzed przerwy w danych: nie ma go na liście, a uwaga mówi o miesiącach z listy"),
      !(await js("[...document.querySelector('#p-okres-lista').options].some((o) => o.value === '2025-01')")) &&
      (await widac()) === "poza" && (await tekstEl(UWAGI.poza)) === TEKSTY.faktura_r_poza_zakresem, await widac());
    await zrzut(`${wariant}-uwagi-okres-poza`);
    await klik("#p-okres-inny");
    for (const [opis, od, doDnia] of [["część miesiąca", "2025-06-01", "2025-06-20"], ["przełom miesięcy", "2025-06-15", "2025-07-14"], ["dwa miesiące", "2025-06-01", "2025-07-31"]]) {
      const s = await daty(od, doDnia);
      sprawdz(w(`${opis}: tylko uwaga o innym okresie`), s === "inny" && (await tekstEl(UWAGI.inny)) === TEKSTY.faktura_okres_inny, s);
    }
    await zrzut(`${wariant}-uwagi-okres-inny`);
    const spoza = await daty("2024-03-01", "2024-05-15");
    sprawdz(w("okres spoza danych i dłuższy niż miesiąc: tylko uwaga o okresie spoza danych"), spoza === "poza", spoza);
    await radio("system_rozliczenia", "nie_wiem");
    await daty("2025-06-01", "2025-06-30");
    sprawdz(w("system „nie wiem”: uwaga pod pytaniem o rozliczenie"), (await widac()) === "niewiem" && (await tekstEl(UWAGI.niewiem)) === TEKSTY.faktura_system_nie_wiem, await widac());
    await zrzut(`${wariant}-uwagi-nie-wiem`);
    await dalej();
    sprawdz(w("uwaga nie zatrzymuje „Dalej”"), (await krok()) === 3, String(await krok()));
    await naKrok(2);
    await radio("system_rozliczenia", "net_billing_rce");
    sprawdz(w("zmiana odpowiedzi o rozliczeniu chowa uwagę"), (await widac()) === "", await widac());

    // Przy 1–5 pełnych miesiącach żadnej uwagi, a po dodaniu dłuższego pliku wracają.
    await otworz();
    await dodaj([plikPiecMiesiecy], 1);
    await naKrok(2);
    await radio("system_rozliczenia", "nie_wiem");
    await radio("sprzedawca", "tauron_sprzedaz");
    await klik("#p-okres-inny");
    const krotkie = [await daty("2024-03-01", "2024-03-31"), await daty("2025-02-01", "2025-02-20")];
    await radio("system_rozliczenia", "net_billing_rcem");
    await radio("sprzedawca", "pstryk");
    krotkie.push(await widac());
    sprawdz(w("1–5 pełnych miesięcy: żadnej uwagi (okres, „nie wiem”, Pstryk z RCEm)"), krotkie.every((x) => x === ""), JSON.stringify(krotkie));
    await naKrok(1);
    await dodaj([plikSiedemMiesiecy], 2);
    await naKrok(2);
    sprawdz(w("po dodaniu dłuższego pliku uwagi wracają"), (await widac()) === "inny,rcem", await widac());

  };

  // Plik o nieznanym układzie ma zakres liczony z dni, więc ciąg obowiązuje jak w każdym trybie.
  const probaUwagNieznanego = async (wariant, px) => {
    biezacaSzerokosc = px;
    await szerokosc(px);
    await otworz();
    await dodaj([plikNieznanyStyczen], 1);
    await naKrok(2);
    await klik('input[name="system_rozliczenia"][value="net_billing_rce"]');
    await klik('input[name="sprzedawca"][value="tauron_sprzedaz"]');
    await klik("#p-okres-inny");
    const widac = [];
    for (const [od, doDnia] of [["2024-03-01", "2024-03-31"], ["2026-01-01", "2026-01-31"]]) {
      await wpisz("#p-okres_od", od);
      await wpisz("#p-okres_do", doDnia);
      await spokoj();
      widac.push([await widoczny("#faktura-poza-zakresem"), await widoczny("#faktura-okres-inny")]);
    }
    // Plik ze styczniem to 1–5 miesięcy, ale przy nieznanym układzie nie ma stanu „bez raportu”, więc uwagi stoją.
    sprawdz(`${wariant}, uwagi kroku 2, nieznany układ: pełny miesiąc spoza danych wpisany datami z uwagą faktura_r_poza_zakresem_bez_listy, miesiąc z danych bez uwagi`,
      JSON.stringify(widac) === JSON.stringify([[true, false], [false, false]]) && (await tekstEl("#faktura-poza-zakresem")) === TEKSTY.faktura_r_poza_zakresem_bez_listy, JSON.stringify(widac));
  };

  // Lista miesięcy tylko z liczonego ciągu i brzmienie uwagi zależne od listy, pomoc pod listą po zmianie odpowiedzi
  // i danych, a w podglądzie treść po zmianie plików.
  const probaListyIPodgladu = async (wariant, px) => {
    const w = (opis) => `${wariant}, lista i podgląd: ${opis}`;
    const radio = (n, v) => klik(`input[name="${n}"][value="${v}"]`);
    const pomoc = () => tekstEl("#faktura-miesiac-pomoc");
    const lista = () => js("[...document.querySelector('#p-okres-lista').options].map((o) => o.value)");
    const usunPlik = async (i) => {
      await js(`document.querySelectorAll('.plik')[${i}].querySelector('button').click()`);
      await poOdczycie();
    };
    biezacaSzerokosc = px;
    await szerokosc(px);

    // Rok 2025 bez maja: liczone są miesiące od czerwca.
    await otworz();
    await dodaj([plikStyczenKwiecien, plikSiedemMiesiecy], 2);
    await naKrok(2);
    await radio("system_rozliczenia", "net_billing_rce");
    await radio("sprzedawca", "tauron_sprzedaz");
    const oczekiwane = ["", "2025-12", "2025-11", "2025-10", "2025-09", "2025-08", "2025-07", "2025-06", "inny"];
    sprawdz(w("rok bez maja: na liście tylko miesiące od czerwca do grudnia"), JSON.stringify(await lista()) === JSON.stringify(oczekiwane), JSON.stringify(await lista()));
    const uwaga = async (klucz, listaNaEkranie) => (await widoczny("#faktura-poza-zakresem")) && (await widoczny("#p-okres-lista")) === listaNaEkranie &&
      (await tekstEl("#faktura-poza-zakresem")) === TEKSTY[klucz] && !(await widoczny("#faktura-okres-inny"));
    await wybierzMiesiac("02", "2025");
    await spokoj();
    sprawdz(w("luty przez „inny miesiąc”: uwaga o miesiącach z listy przy widocznej liście"), await uwaga("faktura_r_poza_zakresem", true), await tekstEl("#faktura-poza-zakresem"));
    // Przy „inny miesiąc” wybrany jest miesiąc spoza listy, więc pomoc, która stoi razem z uwagą, mówi o miesiącu z listy.
    sprawdz(w("luty przez „inny miesiąc”: pomoc pod listą i uwaga stoją razem"),
      (await widoczny("#faktura-miesiac-pomoc")) && (await widoczny("#faktura-poza-zakresem")) &&
      (await pomoc()) === "Na liście są pełne miesiące z Twojego pliku. W net-billingu raport pokaże, co powinno być na fakturze za miesiąc z tej listy, i porównasz te liczby z fakturą.", await pomoc());
    await klik("#p-okres-inny");
    await wpisz("#p-okres_od", "2025-02-01");
    await wpisz("#p-okres_do", "2025-02-28");
    await spokoj();
    sprawdz(w("ten sam okres wpisany datami: uwaga _bez_listy, listy nie ma"), await uwaga("faktura_r_poza_zakresem_bez_listy", false), await tekstEl("#faktura-poza-zakresem"));
    await klik("#p-okres-inny");
    await spokoj();
    sprawdz(w("po odznaczeniu innego okresu: znów uwaga o miesiącach z listy"), await uwaga("faktura_r_poza_zakresem", true), await tekstEl("#faktura-poza-zakresem"));

    // Pomoc pod listą przy „net-billing, nie wiem, która cena”, w obie strony.
    for (const [system, klucz] of [["nie_wiem", "faktura_miesiac_pomoc_bez_raportu"], ["net_billing_rcem", "faktura_miesiac_pomoc"], ["nie_wiem", "faktura_miesiac_pomoc_bez_raportu"], ["net_billing_rce", "faktura_miesiac_pomoc"]]) {
      await radio("system_rozliczenia", system);
      sprawdz(w(`rozliczenie ${system}: pomoc pod listą ${klucz}`), (await widoczny("#faktura-miesiac-pomoc")) && (await pomoc()) === TEKSTY[klucz], await pomoc());
    }

    // Skrócenie danych z 6 do 5 miesięcy.
    await otworz();
    await dodaj([plikPiecMiesiecy, plikCzerwiec], 2);
    await naKrok(2);
    sprawdz(w("6 miesięcy: pełna pomoc i czerwiec na liście"), (await pomoc()) === TEKSTY.faktura_miesiac_pomoc && (await lista()).includes("2025-06"), await pomoc());
    await naKrok(1);
    await usunPlik(1);
    await naKrok(2);
    sprawdz(w("po usunięciu czerwca: krótka pomoc i bez czerwca na liście"), (await pomoc()) === TEKSTY.faktura_miesiac_pomoc_bez_raportu && !(await lista()).includes("2025-06"), await pomoc());

    // Podgląd po zmianie plików. Rozwinięty pomiary_1.csv: nazwa źródła i treść bez numeru zgłoszenia.
    const pomiary = () => js(`(() => { const d = document.querySelector('#podglad details[data-plik="pomiary_1.csv"]');
      return d && { otwarty: d.open, nazwa: d.querySelector("summary").textContent, tresc: [...d.children].slice(1).map((e) => e.textContent).join("|"),
        miesiace: document.querySelector('#podglad details.miesiace table')?.textContent ?? null }; })()`);
    const zgodne = (a, b) => a !== null && a.nazwa === b.nazwa && a.tresc === b.tresc && a.miesiace === b.miesiace;
    const swiezy = async (sciezka) => {
      await otworz();
      await dodaj([sciezka], 1);
      await naKrok(5);
      await spokoj();
      return pomiary();
    };
    const drugi = await swiezy(plikSiedemMiesiecy);
    const nieznany = await swiezy(plikNieznanyMiesiac);
    const pierwszy = await swiezy(plikPiecMiesiecy);
    await otworz();
    await dodaj([plikPiecMiesiecy, plikSiedemMiesiecy], 2);
    await naKrok(5);
    await spokoj();
    await klik('#podglad details[data-plik="pomiary_1.csv"] > summary');
    await js("window.__probaPodglad = document.querySelector('#podglad details[data-plik=\"pomiary_1.csv\"]')");
    const przed = await pomiary();
    await naKrok(1);
    await usunPlik(0);
    await naKrok(5);
    await spokoj();
    const po = await pomiary();
    sprawdz(w("po usunięciu pierwszego pliku: rozwinięty pomiary_1.csv to ten sam element z nazwą i wierszami drugiego pliku"),
      przed.nazwa.includes("piec_miesiecy.csv") && przed.otwarty && po.otwarty && po.nazwa.includes("siedem_miesiecy.csv") && po.tresc !== przed.tresc &&
      po.nazwa === drugi.nazwa && po.tresc === drugi.tresc && (await js("window.__probaPodglad === document.querySelector('#podglad details[data-plik=\"pomiary_1.csv\"]')")), JSON.stringify(po).slice(0, 200));

    // Tauron, inny układ, Tauron: za każdym razem podgląd jak na świeżej stronie z tym plikiem.
    await zamienPliki([plikPiecMiesiecy]);
    await spokoj();
    sprawdz(w("zamiana na plik Taurona: podgląd jak dla samego tego pliku"), zgodne(await pomiary(), pierwszy), JSON.stringify(await pomiary()).slice(0, 200));
    await zamienPliki([plikNieznanyMiesiac]);
    await spokoj();
    sprawdz(w("zamiana na inny układ: podgląd jak dla samego tego pliku"), zgodne(await pomiary(), nieznany), JSON.stringify(await pomiary()).slice(0, 200));
    await zamienPliki([plikPiecMiesiecy]);
    await spokoj();
    sprawdz(w("zamiana z powrotem na plik Taurona: podgląd jak dla samego tego pliku"), zgodne(await pomiary(), pierwszy), JSON.stringify(await pomiary()).slice(0, 200));
    sprawdz(w("podgląd ma każdy plik raz i jedną listę"), await js("(() => { const n = [...document.querySelectorAll('#podglad details[data-plik]')].map((d) => d.dataset.plik); return new Set(n).size === n.length && document.querySelectorAll('#podglad .lista-zip').length === 1; })()"));
  };

  const probaWyscigu = async () => {
    const w = (opis) => `komputer, opis układu plików: ${opis}`;
    biezacaSzerokosc = 1280;
    await szerokosc(1280);
    await otworz();
    await dodaj([plikNieznany], 1);
    const rozmiar = readFileSync(plikNieznany).length;
    await js(`(() => { const oryginal = Blob.prototype.arrayBuffer; let wstrzymaj = true;
      window.__probaZwolnij = () => {};
      Blob.prototype.arrayBuffer = function () {
        if (wstrzymaj && this.size === ${rozmiar}) { wstrzymaj = false; return new Promise((ok) => { window.__probaZwolnij = ok; }).then(() => oryginal.call(this)).then((b) => { window.__probaStareGotowe = true; return b; }); }
        return oryginal.call(this);
      }; })()`);
    const zgoda = () => js("({ aktywna: !document.querySelector('#w-odcisk').disabled, tresc: document.querySelector('#w-odcisk-tresc').textContent })");
    // Pierwsze liczenie (jeden plik na liście prób) czeka na odczyt pliku.
    await klik("#komentarz-tylko-pokaz");
    let z = await zgoda();
    sprawdz(w("pierwsze liczenie czeka na odczyt pliku: zgoda na opis układu nieaktywna"), !z.aktywna && z.tresc === "", JSON.stringify(z));
    sprawdz(w("pole opisu układu widoczne, ale nieaktywne: komentarz_tylko_co"), (await widoczny("#wiadomosc-odcisk")) && (await tekstEl("#wiadomosc-co")) === TEKSTY.komentarz_tylko_co, await tekstEl("#wiadomosc-co"));
    // Klient wraca, dodaje drugi plik i wchodzi na ekran ponownie: nowsze liczenie (dwa pliki) kończy się od razu.
    await klik("#w-wroc");
    await dodaj([plikPge], 2);
    await klik("#komentarz-tylko-pokaz");
    sprawdz(w("nowsze liczenie (dwa pliki) kończy się, zgoda na opis układu aktywna"), await czekajNa(async () => (await zgoda()).aktywna, 15000));
    sprawdz(w("po aktywacji pola zgody: komentarz_tylko_co_opis"), (await tekstEl("#wiadomosc-co")) === TEKSTY.komentarz_tylko_co_opis, await tekstEl("#wiadomosc-co"));
    // Teraz kończy się starsze liczenie: wynik nowszego zostaje.
    await js("window.__probaZwolnij()");
    await czekajNaStan("window.__probaStareGotowe === true", 15000);
    await spokoj();
    // Wynik starszego liczenia ma zostać odrzucony. Plik próby to CSV, a opis układu liczy się dla tekstu
    // synchronicznie, więc reszta starszego liczenia po odczycie pliku biegnie w tym samym łańcuchu
    // mikrozadań co ustawienie flagi `__probaStareGotowe`. Próba widzi flagę dopiero w następnym
    // zadaniu karty, czyli po tym łańcuchu: dodatkowa przerwa nie jest potrzebna.
    z = await zgoda();
    await klik("#w-odcisk-pokaz");
    const opis = JSON.parse(await tekstEl("#w-odcisk-tresc") || "[]");
    sprawdz(w("starsze liczenie, które skończyło się po nowszym, nie nadpisuje wyniku: zgoda nadal aktywna, opis obejmuje oba pliki"), z.aktywna && opis.length === 2, JSON.stringify({ z: z.aktywna, plikow: opis.length }));
  };

  // Plik XLSX, który po rozpakowaniu ma 40 MiB w jednej części przy małym rozmiarze w nagłówku: strona kończy
  // odczyt kodem OGOLNY_ZA_DUZY (tekst blad_za_duzy_ogolny) bez awarii karty i nadal działa.
  const probaBombyZip = async () => {
    biezacaSzerokosc = 1280;
    await szerokosc(1280);
    await otworz();
    // Pomiary: stos JS karty (Runtime.getHeapUsage, co kilka milisekund) i RSS procesu karty z ps (co 200 ms).
    // Są przybliżone, ale pokazują, czy odczyt ZIP-a o 40 MiB po rozpakowaniu nie dokłada setek megabajtów.
    const rssKarty = () => {
      const ps = spawnSync("ps", ["-A", "-o", "rss=,command="], { encoding: "utf8" });
      const rss = (ps.stdout ?? "").split("\n").filter((l) => l.includes(PRACA) && l.includes("--type=renderer")).map((l) => Number(l.trim().split(/\s+/)[0]));
      return rss.length ? Math.max(...rss) * 1024 : 0;
    };
    const pomiary = [];
    const pomiaryRss = [];
    let czynny = true;
    const probkujStos = async () => {
      while (czynny) {
        try {
          pomiary.push((await strona("Runtime.getHeapUsage")).usedSize);
        } catch {
          // karta mogła zniknąć: brak pomiaru
        }
        // Stała przerwa: odstęp próbkowania stosu JS, nie czekanie na skutek.
        await czekaj(5);
      }
    };
    const probkujRss = async () => {
      while (czynny) {
        pomiaryRss.push(rssKarty());
        // Stała przerwa: odstęp próbkowania pamięci procesu karty, nie czekanie na skutek.
        await czekaj(200);
      }
    };
    const przed = await strona("Runtime.getHeapUsage");
    const rssPrzed = rssKarty();
    const pomiar = Promise.all([probkujStos(), probkujRss()]);
    const t0 = Date.now();
    await ustawPliki([plikBomba, plikBomba, plikBomba], false);
    const gotowe = await czekajNa(async () => (await js("document.querySelectorAll('#lista-plikow > li').length")) >= 3 && !(await js("document.querySelector('#wybor-plikow').disabled")), 60000);
    const czasOdczytu = Date.now() - t0;
    await spokoj();
    czynny = false;
    await pomiar;
    const teksty = await js("[...document.querySelectorAll('#lista-plikow > li')].map((li) => li.textContent)");
    const szczytSterty = Math.max(0, ...pomiary);
    const szczytRss = Math.max(0, ...pomiaryRss);
    sprawdz("bomba ZIP w arkuszu (część 40 MiB po rozpakowaniu, mały rozmiar w nagłówku), trzy razy: każdy plik odrzucony tekstem blad_za_duzy_ogolny",
      gotowe && teksty.length === 3 && teksty.every((t) => t.includes(TEKSTY.blad_za_duzy_ogolny) && t.includes("Odrzucony")), String(teksty[0]).slice(0, 160));
    sprawdz("bomba ZIP: karta żyje po odczycie (wyrażenie w stronie działa), strona przyjmuje potem zwykły plik",
      (await js("1 + 1")) === 2 && await dodaj([plikPge], 4) && (await plakietkiStrony()).join(",") === "Odrzucony,Odrzucony,Odrzucony,Przyjęty");
    const mib = (b) => `${(b / 1048576).toFixed(0)} MiB`;
    sprawdz("bomba ZIP: pomiar pamięci karty w czasie odczytu trzech plików (stos JS i RSS procesu karty), bez awarii i bez wzrostu rzędu setek megabajtów",
      pomiary.length > 0 && szczytSterty - przed.usedSize < 256 * 1048576 && (szczytRss === 0 || szczytRss - rssPrzed < 512 * 1048576),
      `plik ${(rozmiarBomby / 1048576).toFixed(1)} MiB, odczyt trzech plików ${(czasOdczytu / 1000).toFixed(1)} s, stos JS przed ${mib(przed.usedSize)}, szczyt ${mib(szczytSterty)} (${pomiary.length} próbek), RSS karty przed ${mib(rssPrzed)}, szczyt ${mib(szczytRss)} (${pomiaryRss.length} próbek)`);
    await otworz();
  };

  const koncowe = async () => {
    // Sieć, konsola, polityka treści, przechowywanie w przeglądarce: końcowe sprawdzenie każdej części próby.
    // Zdarzenia sieci pochodzą z karty ze stroną, więc sprawdzenie dotyczy zapytań strony. Ruch samej
    // przeglądarki jest poza nim; ten wyłączają flagi przy starcie.
    const zapytania = zdarzenia.filter((z) => z.method === "Network.requestWillBeSent").map((z) => ({ url: z.params.request.url, metoda: z.params.request.method }));
    // Jedyny dopuszczony adres data: to wbudowana ikona kalendarza pola daty w Chrome (obrazek SVG),
    // nie zapytanie strony. blob: to ZIP zapisywany przez stronę.
    const obce = zapytania.filter(({ url }) => !url.startsWith(ADRES) && !url.startsWith(ADRES_INNY) && !url.startsWith("blob:") && !url.startsWith("data:image/svg+xml"));
    sprawdz("karta: żadnych zapytań poza 127.0.0.1 (także pod nazwą proba.invalid)", obce.length === 0, obce.map((z) => z.url).join(", "));
    const wlasne = zapytania.filter(({ url }) => url.startsWith(ADRES) || url.startsWith(ADRES_INNY)).map(({ url, metoda }) => ({ sciezka: new URL(url).pathname, metoda }));
    const zle = wlasne.filter(({ sciezka, metoda }) => !(metoda === "GET" && /^\/(?:[A-Za-z0-9_\-/]+\.(?:js|css|svg|woff2|ico))?$/.test(sciezka)) && !(metoda === "POST" && sciezka === "/zgloszenie/"));
    sprawdz("karta: zapytania tylko o pliki strony i POST pod /zgloszenie/", zle.length === 0, JSON.stringify([...new Set(zle.map((z) => `${z.metoda} ${z.sciezka}`))]));
    sprawdz("karta: żądania pod /zgloszenie/ tylko metodą POST i tylko z kliknięcia wysyłki", zgloszenia().every((z) => z.method === "POST") && zgloszenia().length > 0, String(zgloszenia().length));
    const bledy = zdarzenia
      .filter((z) => z.method === "Runtime.exceptionThrown" ||
        (z.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(z.params.type)) ||
        (z.method === "Log.entryAdded" && ["error", "warning"].includes(z.params.entry.level)))
      // Czcionki lokalnie nie istnieją (są na stronie), favicon.ico też: 404 rozpoznajemy po adresie.
      // Odpowiedzi atrapy z kodem błędu (400, 413, 429, 503) i przerwane żądanie bez odpowiedzi
      // przeglądarka wpisuje do konsoli z adresem /zgloszenie/; to zamierzone przypadki próby.
      .filter((z) => !/favicon\.ico|\/czcionki\/|\/zgloszenie\/$/.test(z.params.entry?.url ?? ""))
      // Przejście próby na inną stronę bez działania użytkownika: przeglądarka nie pokazuje pytania
      // z beforeunload i odnotowuje to w konsoli (to potwierdza, że strona pytanie ustawiła).
      .filter((z) => !(z.params.entry?.text ?? "").startsWith("Blocked attempt to show a 'beforeunload' confirmation panel for a frame that never had a user gesture"))
      // Zamierzona nieudana budowa ZIP-a w próbie 4b: strona zapisuje błąd w konsoli.
      .filter((z) => !(z.method === "Runtime.consoleAPICalled" && JSON.stringify(z.params.args ?? []).includes("próba: zepsuta budowa ZIP-a")))
      // Pod nazwą proba.invalid po HTTP (jak serwer próbny w sieci domowej) przeglądarka pomija
      // nagłówek Cross-Origin-Opener-Policy, bo działa on tylko na stronie z HTTPS albo localhost.
      .filter((z) => !((z.params.entry?.url ?? "").startsWith(ADRES_INNY) && (z.params.entry?.text ?? "").startsWith("The Cross-Origin-Opener-Policy header has been ignored")))
      .map((z) => `${z.params.entry?.text ?? z.params.exceptionDetails?.exception?.description ?? JSON.stringify(z.params.args?.map((a) => a.value ?? a.description))} ${z.params.entry?.url ?? ""}`);
    sprawdz("konsola bez błędów i naruszeń polityki treści", bledy.length === 0, bledy.join(" | "));
    sprawdz("przechowywanie w przeglądarce puste", (await js("localStorage.length + sessionStorage.length + document.cookie.length")) === 0);
  };

  // Wynik próby: lista sprawdzeń, dopisek (np. pomiar czasu przeliczenia), liczba sprawdzeń i czas próby,
  // a na końcu liczba przekroczonych limitów czekania (z podziałem na miejsca, gdy jest większa od 0).
  // To dopisek, nie sprawdzenie: nie zmienia liczby sprawdzeń ani kodu wyjścia.
  const podsumowanie = (dopisek = "") => {
    const przekroczone = Object.values(przekroczenia).reduce((a, b) => a + b, 0);
    const miejsca = przekroczone > 0 ? ` (${Object.entries(przekroczenia).filter(([, n]) => n > 0).map(([m, n]) => `${m}: ${n}`).join(", ")})` : "";
    process.stdout.write(`${wyniki.join("\n")}\n${dopisek}\nLiczba sprawdzeń: ${wyniki.length}, czas próby: ${Math.round((Date.now() - poczatek) / 1000)} s, przekroczone limity czekania: ${przekroczone}${miejsca}\n`);
    return wyniki.some((x) => x.startsWith("BŁĄD")) ? 1 : 0;
  };

  // Część „ogolna” próby podzielonej na dwa zadania CI (--czesc ogolna): tryb ogólny, wiadomość bez pliku, nowe pola
  // i grupy taryfowe, serie dodatkowe, wyścig liczenia opisu układu i bomba ZIP, w obu wariantach, z końcowym
  // sprawdzeniem sieci, konsoli i pamięci przeglądarki.
  if (CZESC === "ogolna") {
    for (const [wariant, px, dotyk] of [["komputer", 1280, false], ["telefon", 390, true]]) {
      if (dotyk) await strona("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
      await probaOgolna(wariant, px);
      await probaWiadomosci(wariant, px);
      await probaNowychPol(wariant, px);
      await probaSerii(wariant, px);
      await probaPrzedBilansem(wariant, px);
      await probaZmianyGrupy(wariant, px);
      await probaTrzechTekstow(wariant, px);
      await probaUwagNieznanego(wariant, px);
      await probaOdpowiedzi(wariant, px, { nazwa: "pge", plikDanych: plikPge, operator: "PGE Dystrybucja", grupa: "g12", strefy: TEKSTY.strefy_g12 });
      if (!dotyk) {
        await probaWyscigu();
        await probaBombyZip();
      }
      if (dotyk) await strona("Emulation.setTouchEmulationEnabled", { enabled: false });
    }
    await koncowe();
    return podsumowanie();
  }

  // Tylko tryb ogólny i wiadomość bez pliku (do pracy nad tymi ekranami; pełna próba biegnie bez tej opcji).
  if (values["tylko-ogolna"]) {
    for (const [wariant, px, dotyk] of [["komputer", 1280, false], ["telefon", 390, true]]) {
      if (dotyk) await strona("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
      await probaOgolna(wariant, px);
      await probaWiadomosci(wariant, px);
      if (dotyk) await strona("Emulation.setTouchEmulationEnabled", { enabled: false });
    }
    await probaBombyZip();
    return podsumowanie();
  }

  if (values["tylko-nowe"]) {
    await szerokosc(1280);
    await otworz();
    const strukturaNowe = await js(`(${strukturaStrony.toString()})()`);
    sprawdz("struktura strony", strukturaNowe.length === 0, strukturaNowe.join("; "));
    for (const [wariant, px, dotyk] of [["komputer", 1280, false], ["telefon", 390, true]]) {
      if (dotyk) await strona("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
      await probaNowychPol(wariant, px);
      await probaSerii(wariant, px);
      await probaPrzedBilansem(wariant, px);
      await probaZmianyGrupy(wariant, px);
      await probaTrzechTekstow(wariant, px);
      if (!dotyk) await probaWyscigu();
      if (dotyk) await strona("Emulation.setTouchEmulationEnabled", { enabled: false });
    }
    return podsumowanie();
  }

  // 1. Pusta strona (raz, 1280 px).
  await szerokosc(1280);
  await otworz();
  if (values["blad-probny"]) throw new Error("błąd próbny (--blad-probny)");
  sprawdz("tytuł strony", (await js("document.title")) === "Narzędzie do przygotowania pliku");
  sprawdz("teksty wstawione do wszystkich elementów", (await js("[...document.querySelectorAll('[data-tekst]')].filter(e => !e.textContent.trim()).length")) === 0);
  sprawdz("numer zgłoszenia w zdaniu", /^Numer Twojego zgłoszenia to [0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}\./.test(await tekstEl("#numer")));
  const czcionki = await js(`(() => { const p = document.querySelector('#numer'); const s = p.querySelector('.numer-zgloszenia');
    return { zdanie: getComputedStyle(p).fontFamily, numer: s && getComputedStyle(s).fontFamily, dzieci: p.querySelectorAll('*').length }; })()`);
  sprawdz("czcionką o stałej szerokości tylko numer", czcionki.dzieci === 1 && /Mono/.test(czcionki.numer) && !/Mono/.test(czcionki.zdanie), JSON.stringify(czcionki));
  sprawdz("powód w kroku 6: brak plików", (await tekstEl("#zapis-powod")) === "Najpierw wybierz plik godzinowy.");
  sprawdz("bez uwagi o brakujących polach na pustej stronie", await js("document.querySelector('#faktura-brak').hidden"));
  const odnosniki = await js("[...document.querySelectorAll('#plik-instrukcja a, #zgoda-wiecej a, #wersja a')].map(a => [a.getAttribute('href'), a.target, a.rel])");
  sprawdz("odnośnik do repozytorium prowadzi do wydania v0.3.12", odnosniki[2]?.[0]?.endsWith("/releases/tag/v0.3.12"), String(odnosniki[2]?.[0]));
  sprawdz("odnośniki instrukcji, zgody i repozytorium w nowej karcie", odnosniki.length === 3 && odnosniki.every(([, t, r]) => t === "_blank" && r === "noopener noreferrer"), JSON.stringify(odnosniki));
  sprawdz("krok 1: „jak go pobrać od swojego operatora” prowadzi do /jak-pobrac-dane-z-licznika/, pod zdaniem o wyborze pliku", await js(`(() => { const p = document.querySelector('#plik-instrukcja'); const a = p.querySelector('a');
    return p.previousElementSibling.dataset.tekst === 'pliki_wybor' && !document.querySelector('[data-tekst="pliki_wybor_inny"]') &&
      p.textContent === 'Nie masz jeszcze pliku? Zobacz, jak go pobrać od swojego operatora.' && a.textContent === 'jak go pobrać od swojego operatora' && a.getAttribute('href') === '/jak-pobrac-dane-z-licznika/'; })()`));
  sprawdz("odnośnik zgody poza etykietą pola", await js("!document.querySelector('#zgoda-etykieta a') && document.querySelector('#zgoda-wiecej a').getAttribute('href') === '/prywatnosc/#punkt-3'"));
  sprawdz("zakres przed dodaniem pliku: zakres_pusty", (await tekstEl("#zakres")) === "Zakres pojawi się tu po dodaniu pliku.");
  sprawdz("stopka: tekst wersji z numerem 0.3.12 i z obu przyciskami wysyłki", (await tekstEl("#wersja")) === "To jest wersja 0.3.12. Kod tej wersji jest publiczny na GitHubie. Narzędzie wysyła dane dopiero po wybraniu „Wyślij zgłoszenie” albo „Wyślij wiadomość”. Nie wysyła niczego do usług AI.");
  const panel = await js(`(() => { const d = document.querySelector('#krok-pliki details.panel');
    return { otwarty: d.open, napis: d.querySelector('summary').textContent, trafia: [...d.querySelectorAll('ul')][1].children.length, ostatni: [...d.querySelectorAll('ul')][1].lastElementChild.textContent }; })()`);
  sprawdz("krok 1: „Co zostaje u Ciebie, a co trafia do nas?” zwinięte, adres e-mail na liście „Trafia do nas”",
    !panel.otwarty && panel.napis === "Co zostaje u Ciebie, a co trafia do nas?" && panel.trafia === 5 && panel.ostatni === "adres e-mail, który wpiszesz w ostatnim kroku", JSON.stringify(panel));
  const listy = await js("[...document.querySelectorAll('[data-miesiac=\"magazyn_od\"] select')].map(s => s.options[0].textContent)");
  sprawdz("puste pozycje list: „miesiąc” i „rok”", JSON.stringify(listy) === JSON.stringify(["miesiąc", "rok"]), JSON.stringify(listy));
  const [rokTeraz, miesiacTeraz] = await js("(() => { const d = new Date(); return [String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0')]; })()");
  const strukturaBledy = await js(`(${strukturaStrony.toString()})()`);
  sprawdz("struktura strony: kroki, kolejność pól, zdań i uwag, numery przy polach, „Co to znaczy?”, rozwijane części zwinięte, ekran po wysłaniu",
    strukturaBledy.length === 0, strukturaBledy.join("; "));
  // Bez JavaScriptu (przed uruchomieniem skryptu strony) widoczny jest tylko krok 1: pozostałe kroki
  // chowa atrybut hidden w HTML-u, nie dopiero skrypt.
  await strona("Emulation.setScriptExecutionDisabled", { value: true });
  await otworz();
  const bezSkryptu = await js("[...document.querySelectorAll('section.krok:not([hidden])')].map((e) => e.dataset.krok)");
  await strona("Emulation.setScriptExecutionDisabled", { value: false });
  await otworz();
  sprawdz("bez JavaScriptu widoczny tylko krok 1, pozostałe schowane w HTML-u", JSON.stringify(bezSkryptu) === JSON.stringify(["1"]), JSON.stringify(bezSkryptu));

  // Miesiąc faktury w dwóch listach (miesiąc i rok). Gdy pliki mają pełne miesiące, najpierw
  // pozycja „inny miesiąc” na liście miesięcy z pliku, która te dwie listy pokazuje. Zdarzenie
  // change jak przy wyborze z listy.
  const wybierzMiesiac = (m, r) => js(`(() => { const l = document.querySelector('#p-okres-lista');
    if (!l.hidden && l.value !== 'inny') { l.value = 'inny'; l.dispatchEvent(new Event("change", { bubbles: true })); }
    const k = document.querySelector('[data-miesiac="okres_miesiac"]');
    k.querySelector('[data-czesc="miesiac"]').value = ${JSON.stringify(m)}; k.querySelector('[data-czesc="rok"]').value = ${JSON.stringify(r)};
    k.querySelector('select').dispatchEvent(new Event("change", { bubbles: true })); })()`);
  // Wybór z listy miesięcy z pliku (wartość RRRR-MM, "" albo "inny").
  const wybierzZListy = (wartosc) => wpisz("#p-okres-lista", wartosc);
  const wartosciMiesiaca = () => js("[...document.querySelectorAll('[data-miesiac=\"okres_miesiac\"] select')].map(s => s.value).join('/')");
  const wartoscListy = () => js("document.querySelector('#p-okres-lista').value");
  // Pole miesiąca faktury: lista z pliku, jej pozycje, podpowiedź i dwie listy.
  const stanMiesiaca = () => js(`(() => { const widac = (e) => Boolean(e) && !e.hidden && e.getClientRects().length > 0;
    const l = document.querySelector('#p-okres-lista'); const dwie = document.querySelector('[data-miesiac="okres_miesiac"]');
    return { lista: widac(l), wartosc: l.value, pozycje: [...l.options].map(o => o.textContent), pomoc: widac(document.querySelector('#faktura-miesiac-pomoc')),
      dwie: widac(dwie), wartosciDwoch: [...dwie.querySelectorAll('select')].map(s => s.value).join('/') }; })()`);
  const fakturyWPodgladzie = () => js("document.querySelector('#podglad details[data-plik=\"faktury.json\"] pre')?.textContent ?? ''");

  // 2. Przejście przez sześć kroków, wysyłka z każdą odpowiedzią atrapy i droga zapasowa. Ta sama
  // próba na zwykłym ekranie (1280 px) i na telefonie (390 px z ekranem dotykowym).
  const probaKreatora = async (wariant, px) => {
    const w = (opis) => `${wariant}: ${opis}`;
    biezacaSzerokosc = px;
    await szerokosc(px);
    await otworz();
    const numer = await numerStrony();

    // Krok 1.
    let st = await stanKreatora();
    sprawdz(w("start: widoczny tylko krok 1, napis „Krok 1 z 6”, jeden odcinek paska, bez „Wstecz”, z „Dalej”"),
      st.krok === 1 && st.widoczne === 1 && st.napis === "Krok 1 z 6" && st.pasek === 1 && st.pasekUkryty && !st.wstecz && st.dalej, JSON.stringify(st));
    const przyklejone = await js("[...document.querySelectorAll('body *')].filter((e) => ['sticky', 'fixed'].includes(getComputedStyle(e).position)).map((e) => e.id || e.className || e.tagName)");
    sprawdz(w("nic na stronie nie jest przyklejone do ekranu (position: sticky ani fixed)"), przyklejone.length === 0, przyklejone.join(", "));
    const dlugoscHistorii = await js("history.length");
    sprawdz(w("krok 1: tytuł, wstęp i akapit o operatorze"), (await tekstEl("#krok-pliki h1")) === "Plik z licznika" &&
      (await tekstEl('[data-tekst="wstep_opis"]')) === TEKSTY.wstep_opis && (await widoczny('[data-tekst="wstep_operator"]')));
    sprawdz(w("przed dodaniem pliku bez pytania przy opuszczaniu strony"), !(await pytaPrzedWyjsciem()));
    await dalej();
    st = await stanKreatora();
    sprawdz(w("„Dalej” bez pliku: krok 1 zostaje, kreator_pliki_brak, fokus na komunikacie"),
      st.krok === 1 && st.komunikat === "Dodaj plik z danymi z licznika, żeby przejść dalej." && st.fokus === "komunikat", JSON.stringify(st));
    await ustawPliki([plikRok, plikStyczen, plikArkusz]);
    st = await stanKreatora();
    sprawdz(w("po dodaniu pliku komunikat kreatora znika"), st.komunikat === false, JSON.stringify(st));
    const plakietki = await js("[...document.querySelectorAll('.plakietka')].map(e => e.textContent)");
    sprawdz(w("plakietki plików"), JSON.stringify(plakietki) === JSON.stringify(["Przyjęty", "Przyjęty", "Odrzucony"]), plakietki.join(", "));
    sprawdz(w("plik_przyjety w nowym brzmieniu przy przyjętym pliku"), (await js("document.querySelectorAll('.plik')[0].textContent")).includes("Narzędzie odczytało plik. Do zgłoszenia trafi jego kopia bez numeru punktu poboru i numeru płatnika. Twój oryginalny plik zostaje bez zmian i nie jest wysyłany."));
    // Plik zaczynający się jak arkusz, ale bez poprawnego ZIP-a: arkusz_nie_odczytano, a pod tekstem
    // odrzucenia odnośnik do wiadomości bez pliku.
    sprawdz(w("komunikat przy uszkodzonym arkuszu: arkusz_nie_odczytano i odnośnik „Nie udało się dodać pliku? Napisz do nas”"),
      (await js("document.querySelectorAll('.plik')[2].textContent")).includes("Otwórz go w arkuszu kalkulacyjnym, zapisz jeszcze raz jako XLSX albo CSV") &&
      JSON.stringify(await js("[...document.querySelectorAll('.plik')[2].querySelectorAll('button')].map((b) => b.textContent)")) === JSON.stringify(["Usuń plik", "Nie udało się dodać pliku? Napisz do nas"]));
    const zakres = await tekstEl("#zakres");
    sprawdz(w("zakres w kroku 1: 13 miesięcy, jedna kropka po „r.”"), zakres.includes("Dane obejmują 13 pełnych miesięcy z rzędu, od stycznia 2025 r. do stycznia 2026 r. Do pełnego raportu potrzeba 12, więc okres jest wystarczająco długi.") && !zakres.includes(".."), zakres.slice(0, 110));
    sprawdz(w("wczytane pliki: strona pyta przed opuszczeniem"), await pytaPrzedWyjsciem());
    sprawdz(w(`krok 1, ${px} px: bez poziomego przewijania`), await bezPrzewijaniaWPoziomie(px));
    await zrzut(`${wariant}-1-plik`);
    await js("window.scrollTo(0, 100000)");
    await dalej();
    st = await stanKreatora();
    sprawdz(w("„Dalej” z plikiem: krok 2 z 6, dwa odcinki paska, „Wstecz” widoczne, przewinięcie na górę, fokus na tytule kroku"),
      st.krok === 2 && st.widoczne === 1 && st.napis === "Krok 2 z 6" && st.pasek === 2 && st.wstecz && st.dalej && st.przewiniecie === 0 && st.fokusNaglowek, JSON.stringify(st));

    // Krok 2: faktura.
    const faktura = await js(`(() => ({
      tytul: document.querySelector('#krok-faktura h1').textContent,
      wstep: document.querySelector('#krok-faktura [data-tekst="faktura_wstep"]').textContent,
      zwiniete: [...document.querySelectorAll('#krok-faktura details')].every(d => !d.open),
      pierwsze: document.querySelector('#krok-faktura [data-pole]').dataset.pole,
      numery: [...document.querySelectorAll('.nr')].every(n => n.getAttribute('aria-hidden') === 'true'),
      sprzedawcy: [...document.querySelectorAll('[name="sprzedawca"]')].map(e => e.value).join(","),
      rysunek: document.querySelector('#krok-faktura details.rysunek-pokaz > summary').textContent,
    }))()`);
    sprawdz(w("krok 2: tytuł „Faktura”, wstęp, rozwijane części zwinięte, system rozliczenia jako pierwsze pole"),
      faktura.tytul === "Faktura" && faktura.wstep.startsWith("Przepisz dane z najnowszej faktury") && faktura.zwiniete && faktura.pierwsze === "system_rozliczenia", JSON.stringify(faktura));
    sprawdz(w("krok 2: rysunek faktury rozwijany, napis faktura_rysunek_pokaz"), faktura.rysunek === "Pokaż rysunek faktury z numerami pól", faktura.rysunek);
    sprawdz(w("numery pól ukryte przed czytnikiem ekranu, Pstryk przed „inny”"), faktura.numery && faktura.sprzedawcy.endsWith("pstryk,inny"), faktura.sprzedawcy);
    await js("document.querySelector('#krok-faktura details.rysunek-pokaz > summary').click()");
    await spokoj();
    const rysunek = await js(`(() => { const [a, b] = document.querySelectorAll('#krok-faktura .rysunek-strony img'); const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return { zaladowane: a.naturalWidth > 0 && b.naturalWidth > 0, obok: Math.abs(ra.top - rb.top) < 1 && rb.left > ra.right, podSoba: rb.top >= ra.bottom, szerokosc: ra.width,
        opis: document.querySelector('#krok-faktura .rysunek-strony').getAttribute('aria-label') }; })()`);
    sprawdz(w("rysunek po rozwinięciu: obie strony załadowane, opis dla czytnika ekranu"), rysunek.zaladowane && rysunek.opis?.startsWith("Schemat dwóch stron faktury"), JSON.stringify(rysunek));
    if (px >= 600) sprawdz(w("rysunek: strony obok siebie"), rysunek.obok, `szerokość strony ${rysunek.szerokosc.toFixed(0)} px`);
    else {
      sprawdz(w("rysunek: strony jedna pod drugą"), rysunek.podSoba);
      const srednica = (18 * rysunek.szerokosc) / 262;
      sprawdz(w("rysunek: kółko z numerem co najmniej 20 px"), srednica >= 20, `${srednica.toFixed(1)} px`);
    }
    await js("document.querySelector('#krok-faktura details.rysunek-pokaz > summary').click()");
    await js("document.querySelector('#krok-faktura details.pomoc summary').click()");
    sprawdz(w("„Co to znaczy?” rozwija się kliknięciem"), (await js("document.querySelector('#krok-faktura details.pomoc').open")) && (await js("document.querySelector('#krok-faktura details.pomoc p').getBoundingClientRect().height")) > 0);
    await js("document.querySelector('#krok-faktura details.pomoc summary').click()");
    // Pliki mają 13 pełnych miesięcy: jedna lista od najnowszego, bez wyboru z góry.
    const listaZPliku = await stanMiesiaca();
    const POZYCJE_13 = ["wybierz miesiąc", "styczeń 2026", "grudzień 2025", "listopad 2025", "październik 2025", "wrzesień 2025", "sierpień 2025", "lipiec 2025",
      "czerwiec 2025", "maj 2025", "kwiecień 2025", "marzec 2025", "luty 2025", "styczeń 2025", "inny miesiąc"];
    sprawdz(w("faktura: lista pełnych miesięcy z plików od najnowszego, pusta pozycja wybrana, na końcu „inny miesiąc”, podpowiedź, bez dwóch list"),
      listaZPliku.lista && listaZPliku.wartosc === "" && JSON.stringify(listaZPliku.pozycje) === JSON.stringify(POZYCJE_13) && listaZPliku.pomoc && !listaZPliku.dwie,
      JSON.stringify(listaZPliku));
    sprawdz(w("faktura: podpowiedź faktura_miesiac_pomoc pod listą"),
      (await tekstEl("#faktura-miesiac-pomoc")) === "Na liście są pełne miesiące z Twojego pliku. W net-billingu raport pokaże, co powinno być na fakturze za miesiąc z tej listy, i porównasz te liczby z fakturą.");
    await wybierzZListy("inny");
    const okres = await js(`(() => {
      const widac = (e) => Boolean(e) && !e.hidden && e.getClientRects().length > 0;
      const [m, r] = document.querySelectorAll('[data-miesiac="okres_miesiac"] select');
      return { legenda: document.querySelector('[data-pole="okres_miesiac"] legend').textContent, widoczny: widac(m) && widac(r), daty: widac(document.querySelector('#okres-daty')),
        puste: m.value === '' && r.value === '', miesiace: [...m.options].map(o => o.textContent), lata: [...r.options].map(o => o.value),
        lista: widac(document.querySelector('#p-okres-lista')), etykiety: [m.getAttribute('aria-label'), r.getAttribute('aria-label')] };
    })()`);
    const lataOczekiwane = [""];
    for (let r = Number(rokTeraz); r >= 2022; r--) lataOczekiwane.push(String(r));
    sprawdz(w("faktura: „inny miesiąc” pokazuje pod listą dwie puste listy z etykietami „miesiąc” i „rok”, bez pól dat, lata od bieżącego do 2022"),
      okres.legenda === "2Miesiąc, za który jest faktura" && okres.lista && okres.widoczny && !okres.daty && okres.puste && okres.miesiace[1] === "styczeń" &&
      JSON.stringify(okres.lata) === JSON.stringify(lataOczekiwane) && JSON.stringify(okres.etykiety) === JSON.stringify(["miesiąc", "rok"]), JSON.stringify(okres));
    await wybierzZListy("");
    sprawdz(w(`krok 2, ${px} px: bez poziomego przewijania`), await bezPrzewijaniaWPoziomie(px));
    await zrzut(`${wariant}-2-faktura`);

    // Krok 2 ma to samo ostrzeżenie pod ostatnim polem, ale tylko z polami obowiązkowymi tego kroku
    // (nie ma w nim grupy taryfowej, rodzaju ceny i ceny energii). Sprzedawca nie ma wartości domyślnej.
    const brakKroku2 = () => js(`(() => { const u = document.querySelector('#faktura-brak-krok2'); return { widac: !u.hidden && u.getClientRects().length > 0, tekst: u.textContent,
      ostatni: document.querySelector('#krok-faktura').lastElementChild === u }; })()`);
    const POCZATEK_BRAKU = "Bez tych danych nie przygotujemy raportu: ";
    const KONIEC_BRAKU = ". Uzupełnij je, żeby przejść dalej.";
    // Pole, na którym stoi fokus po zatrzymaniu „Dalej”: nazwa grupy opcji albo id pola.
    const fokusPola = () => js("document.activeElement?.name || document.activeElement?.id || document.activeElement?.tagName || ''");
    let b2 = await brakKroku2();
    sprawdz(w("krok 2: uwaga faktura_brak_obowiazkowych pod ostatnim polem kroku, tylko z polami kroku 2 (bez grupy taryfowej, rodzaju ceny i ceny energii)"),
      b2.widac && b2.ostatni && b2.tekst === `${POCZATEK_BRAKU}sposób wyceny energii oddanej, sprzedawca, miesiąc faktury${KONIEC_BRAKU}`, JSON.stringify(b2));
    sprawdz(w("krok 2: żaden sprzedawca nie jest zaznaczony z góry"), (await js("document.querySelectorAll('input[name=\"sprzedawca\"]:checked').length")) === 0);

    // Brak danych obowiązkowych zatrzymuje „Dalej” w kroku 2: krok zostaje, komunikat kreatora z polami tego kroku,
    // fokus na pierwszym brakującym polu. Pole po polu: sposób wyceny, sprzedawca, miesiąc.
    await dalej();
    st = await stanKreatora();
    sprawdz(w("„Dalej” bez danych z faktury: krok 2 zostaje, komunikat kreatora z polami kroku 2, fokus na pierwszym polu (sposób wyceny energii oddanej)"),
      st.krok === 2 && st.komunikat === `${POCZATEK_BRAKU}sposób wyceny energii oddanej, sprzedawca, miesiąc faktury${KONIEC_BRAKU}` && (await fokusPola()) === "system_rozliczenia", `${JSON.stringify(st)} ${await fokusPola()}`);
    await js("document.querySelector('input[name=\"system_rozliczenia\"][value=\"net_billing_rce\"]').click()");
    await poPrzeliczeniu();
    b2 = await brakKroku2();
    sprawdz(w("krok 2: po wyborze sposobu wyceny ostrzeżenie wymienia sprzedawcę i okres"),
      b2.widac && b2.tekst === `${POCZATEK_BRAKU}sprzedawca, miesiąc faktury${KONIEC_BRAKU}`, JSON.stringify(b2));
    sprawdz(w("krok 2: po wyborze sposobu wyceny komunikat kreatora idzie za zmianą (bez sposobu wyceny)"),
      (await stanKreatora()).komunikat === `${POCZATEK_BRAKU}sprzedawca, miesiąc faktury${KONIEC_BRAKU}`);
    await dalej();
    sprawdz(w("„Dalej” bez sprzedawcy: krok 2 zostaje, fokus na sprzedawcy"), (await krok()) === 2 && (await fokusPola()) === "sprzedawca", await fokusPola());
    await js("document.querySelector('input[name=\"sprzedawca\"][value=\"tauron_sprzedaz\"]').click()");
    await poPrzeliczeniu();
    b2 = await brakKroku2();
    sprawdz(w("krok 2: po wyborze sprzedawcy ostrzeżenie wymienia już tylko okres"),
      b2.widac && b2.tekst === `${POCZATEK_BRAKU}miesiąc faktury${KONIEC_BRAKU}`, JSON.stringify(b2));
    await dalej();
    st = await stanKreatora();
    sprawdz(w("„Dalej” bez miesiąca faktury: krok 2 zostaje, fokus na liście miesięcy z pliku"),
      st.krok === 2 && st.komunikat === `${POCZATEK_BRAKU}miesiąc faktury${KONIEC_BRAKU}` && (await fokusPola()) === "p-okres-lista", `${JSON.stringify(st)} ${await fokusPola()}`);
    sprawdz(w("zatrzymanie brakiem: komunikat kreatora pod tytułem kroku, uwaga pod ostatnim polem zostaje"),
      (await js("document.querySelector('#krok-faktura h1').nextElementSibling.classList.contains('kreator-komunikat')")) && (await brakKroku2()).widac);

    // Błąd w polu zatrzymuje: miesiąc bieżący.
    await wybierzMiesiac(miesiacTeraz, rokTeraz);
    await spokoj();
    await dalej();
    st = await stanKreatora();
    const fokusMiesiaca = await js("document.activeElement === document.querySelector('[data-miesiac=\"okres_miesiac\"] [data-czesc=\"miesiac\"]')");
    sprawdz(w("„inny miesiąc”, miesiąc bieżący i „Dalej”: krok 2 zostaje, kreator_popraw z nazwą pola, fokus na liście miesiąca z dwóch list"),
      st.krok === 2 && st.komunikat === "Popraw zaznaczone pole, aby przejść dalej: miesiąc faktury." && fokusMiesiaca, JSON.stringify(st));
    sprawdz(w("przy polu błąd faktura_miesiac_biezacy"), (await tekstEl('[data-pole="okres_miesiac"] > .blad')) === "Faktury za ten miesiąc jeszcze nie ma. Wybierz miesiąc, który już się skończył.");
    sprawdz(w("komunikat kreatora pod tytułem kroku"), await js("document.querySelector('#krok-faktura h1').nextElementSibling.classList.contains('kreator-komunikat')"));
    await zrzut(`${wariant}-2a-faktura-blad`);
    await wybierzZListy("2026-01");
    await spokoj();
    sprawdz(w("po wyborze z listy komunikat kreatora znika, dwie listy schowane"), (await stanKreatora()).komunikat === false && !(await stanMiesiaca()).dwie);
    sprawdz(w("styczeń 2026 z listy: okres w faktury.json od 2026-01-01 do 2026-01-31, bez uwagi o okresie spoza danych"),
      (await fakturyWPodgladzie()).includes('"okres_od": "2026-01-01",\n    "okres_do": "2026-01-31",') && !(await widoczny("#faktura-poza-zakresem")), await fakturyWPodgladzie());
    b2 = await brakKroku2();
    sprawdz(w("krok 2: komplet pól kroku 2: ostrzeżenie znika, choć w kroku 3 są braki"),
      !b2.widac && b2.tekst === "" && !(await js("document.querySelector('#faktura-brak').hidden")), JSON.stringify(b2));
    await dalej();

    // Krok 3: cena energii. Braki kroku 3 zatrzymują „Dalej” tak samo, pole po polu: rodzaj ceny, grupa, cena.
    st = await stanKreatora();
    sprawdz(w("krok 3 „Cena energii” po uzupełnieniu kroku 2"), st.krok === 3 && st.fokusNaglowek && (await tekstEl("#krok-cena h1")) === "Cena energii", JSON.stringify(st));
    const brakiKroku3 = () => js(`(() => { const widac = (u) => !u.hidden && u.getClientRects().length > 0;
      const u = document.querySelector('#faktura-brak');
      return { widac: widac(u), tekst: u.textContent, ostatni: document.querySelector('#krok-cena').lastElementChild === u }; })()`);
    const TRZY_BRAKI = `${POCZATEK_BRAKU}rodzaj ceny, grupa taryfowa, cena energii${KONIEC_BRAKU}`;
    const tylkoKrok3 = await brakiKroku3();
    sprawdz(w("krok 3: uwaga faktura_brak_obowiazkowych pod ostatnim polem z polami kroku 3, bez zdania o kroku „Faktura”"),
      tylkoKrok3.widac && tylkoKrok3.ostatni && tylkoKrok3.tekst === TRZY_BRAKI && !(await js("Boolean(document.querySelector('#faktura-brak-w-kroku-faktura'))")), JSON.stringify(tylkoKrok3));
    await dalej();
    st = await stanKreatora();
    sprawdz(w("„Dalej” bez danych z faktury w kroku 3: krok zostaje, komunikat kreatora z polami kroku 3, fokus na pierwszym polu (rodzaj ceny)"),
      st.krok === 3 && st.komunikat === TRZY_BRAKI && (await fokusPola()) === "rodzaj_ceny", `${JSON.stringify(st)} ${await fokusPola()}`);
    await js("document.querySelector('input[name=\"rodzaj_ceny\"][value=\"stala\"]').click()");
    await poPrzeliczeniu();
    await dalej();
    sprawdz(w("„Dalej” bez grupy taryfowej: krok 3 zostaje, fokus na grupie, komunikat bez rodzaju ceny"),
      (await krok()) === 3 && (await fokusPola()) === "taryfa" && (await stanKreatora()).komunikat === `${POCZATEK_BRAKU}grupa taryfowa, cena energii${KONIEC_BRAKU}`, await fokusPola());
    await js("document.querySelector('input[name=\"taryfa\"][value=\"g13\"]').click()");
    await poPrzeliczeniu();
    await dalej();
    sprawdz(w("„Dalej” bez ceny: krok 3 zostaje, fokus na pierwszym polu ceny"),
      (await krok()) === 3 && (await fokusPola()) === "p-cena-0" && (await stanKreatora()).komunikat === `${POCZATEK_BRAKU}cena energii${KONIEC_BRAKU}`, await fokusPola());
    await js(`(() => {
      const klik = (s) => document.querySelector(s).click();
      const wpisz = (s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); };
      klik('input[name="rodzaj_ceny"][value="stala"]');
      klik('input[name="taryfa"][value="g13"]');
      wpisz('#p-cena-0', '0,60000'); wpisz('#p-cena-1', '0,70000'); wpisz('#p-cena-2', '0,40000');
      wpisz('#p-oplata_abonamentowa_zl_mies', '5,67'); wpisz('#p-oplata_stala_sieciowa_zl_mies', '8,9');
      wpisz('#p-oplata-0-nazwa', 'Opłata handlowa'); wpisz('#p-oplata-0-kwota', '9,99000');
    })()`);
    await poPrzeliczeniu();
    sprawdz(w("strefy G13 z nazwami z faktury"), JSON.stringify(await js("[...document.querySelectorAll('#cena-pola label')].map(e => e.textContent)")) === JSON.stringify(["szczyt przedpołudniowy", "szczyt popołudniowy", "pozostałe godziny doby"]));
    sprawdz(w("komplet pól: bez uwagi o brakujących polach, komunikat kreatora zniknął"), (await js("document.querySelector('#faktura-brak').hidden")) && (await stanKreatora()).komunikat === false);
    // Brak miesiąca w kroku 2 przy kompletnym kroku 3: „Wstecz”, czyszczenie miesiąca i „Dalej” stoi w kroku 2; po uzupełnieniu
    // miesiąca „Dalej” przechodzi do kroku 3 bez uwagi.
    await wstecz();
    st = await stanKreatora();
    sprawdz(w("„Wstecz” z kroku 3: krok 2, fokus na tytule"), st.krok === 2 && st.fokusNaglowek && st.napis === "Krok 2 z 6", JSON.stringify(st));
    await wybierzZListy("");
    await spokoj();
    await dalej();
    sprawdz(w("krok 3 z kompletem, brak miesiąca w kroku 2: „Dalej” stoi w kroku 2 z komunikatem o okresie"),
      (await krok()) === 2 && (await stanKreatora()).komunikat === `${POCZATEK_BRAKU}miesiąc faktury${KONIEC_BRAKU}` && (await fokusPola()) === "p-okres-lista", `${await krok()} ${await fokusPola()}`);
    await wybierzZListy("2026-01");
    await spokoj();
    await dalej();
    const znowuMiesiac = await brakiKroku3();
    sprawdz(w("po uzupełnieniu miesiąca „Dalej” przechodzi do kroku 3, bez uwagi o polach kroku 3"),
      (await stanKreatora()).krok === 3 && !znowuMiesiac.widac && znowuMiesiac.tekst === "", JSON.stringify(znowuMiesiac));
    await wpisz("#p-oplata_mocowa_zl_mies", "12,341", "input");
    await js("document.querySelector('details.oplaty').open = false");
    await dalej();
    st = await stanKreatora();
    const oplaty = await js("({ otwarte: document.querySelector('details.oplaty').open, fokus: document.activeElement?.id })");
    sprawdz(w("„12,341” i „Dalej”: krok 3 zostaje, kreator_popraw „opłata mocowa”, opłaty rozwinięte, fokus na polu"),
      st.krok === 3 && st.komunikat === "Popraw zaznaczone pole, aby przejść dalej: opłata mocowa." && oplaty.otwarte && oplaty.fokus === "p-oplata_mocowa_zl_mies", `${JSON.stringify(st)} ${JSON.stringify(oplaty)}`);
    sprawdz(w("przy polu błąd formatu kwoty"), (await tekstEl('[data-pole="oplata_mocowa_zl_mies"] .blad')).includes("na przykład 12,34"));
    await wpisz("#p-oplata_mocowa_zl_mies", "12,34000");
    await spokoj();
    sprawdz(w(`krok 3, ${px} px: bez poziomego przewijania`), await bezPrzewijaniaWPoziomie(px));
    await zrzut(`${wariant}-3-cena`);
    await dalej();

    // Krok 4: dodatkowe dane.
    st = await stanKreatora();
    sprawdz(w("krok 4 „Dodatkowe dane” ze wstępem"), st.krok === 4 && (await tekstEl("#krok-dodatkowe h1")) === "Dodatkowe dane" &&
      (await tekstEl('[data-tekst="instalacja_wstep"]')) === "Te odpowiedzi nie są obowiązkowe, ale bez nich raport pokaże mniej. Jeśli nie chcesz ich podawać, przejdź dalej.", JSON.stringify(st));
    const opcjeZmian = await js("[...document.querySelectorAll('[data-zmiana] .opcja span')].map(s => s.textContent)");
    sprawdz(w("opcje zmian w nowym brzmieniu"), JSON.stringify(opcjeZmian) === JSON.stringify(["doszła pompa ciepła", "doszedł samochód elektryczny", "rozbudowa instalacji fotowoltaicznej"]), JSON.stringify(opcjeZmian));
    await js(`(() => {
      const wpisz = (s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); };
      wpisz('#p-moc_pv_kwp', '7,2');
      document.querySelector('input[name="magazyn"][value="tak"]').click();
      wpisz('#p-magazyn_pojemnosc_kwh', '10');
      const m = document.querySelector('[data-miesiac="magazyn_od"]');
      m.querySelector('[data-czesc="miesiac"]').value = '04'; m.querySelector('[data-czesc="rok"]').value = '2022';
      m.querySelector('select').dispatchEvent(new Event("change", { bubbles: true }));
      const z = document.querySelector('[data-zmiana="0"]');
      z.querySelector('input[type="checkbox"]').click();
      z.querySelector('[data-czesc="miesiac"]').value = '07'; z.querySelector('[data-czesc="rok"]').value = '2025';
      z.querySelector('select').dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    await poPrzeliczeniu();
    const rozbudowaPrzed = await js("(() => { const s = document.querySelector('[data-rodzaj=\"rozbudowa_pv\"] .zmiana-szczegoly'); return !s.hidden; })()");
    await js("document.querySelector('[data-rodzaj=\"rozbudowa_pv\"] input[type=\"checkbox\"]').click()");
    await spokoj();
    const rozbudowa = await js(`(() => { const z = document.querySelector('[data-rodzaj="rozbudowa_pv"]'); const widac = (e) => Boolean(e) && !e.hidden && e.getClientRects().length > 0;
      return { szczegoly: widac(z.querySelector('.zmiana-szczegoly')), podpis: z.querySelector('.podpis')?.textContent, listy: z.querySelectorAll('.miesiac-rok select').length,
        etykieta: z.querySelector('label[for="p-moc_przed_kwp"]')?.textContent, pole: widac(z.querySelector('#p-moc_przed_kwp')), pomoc: z.querySelector('#moc-przed-pomoc')?.textContent,
        inne: document.querySelectorAll('[data-rodzaj="pompa_ciepla"] .podpis, [data-rodzaj="pompa_ciepla"] #p-moc_przed_kwp').length }; })()`);
    sprawdz(w("rozbudowa instalacji: szczegóły dopiero po zaznaczeniu; podpis miesiąca, pole mocy przed z podpowiedzią"),
      !rozbudowaPrzed && rozbudowa.szczegoly && rozbudowa.podpis === "Od kiedy działa większa instalacja" && rozbudowa.listy === 2 && rozbudowa.etykieta === "Moc przed rozbudową w kWp" &&
      rozbudowa.pole && rozbudowa.pomoc === "Wpisz, jeśli ją znasz. Musi być mniejsza niż obecna moc instalacji." && rozbudowa.inne === 0, JSON.stringify(rozbudowa));
    await js(`(() => { const z = document.querySelector('[data-rodzaj="rozbudowa_pv"]');
      z.querySelector('[data-czesc="miesiac"]').value = '05'; z.querySelector('[data-czesc="rok"]').value = '2025';
      z.querySelector('select').dispatchEvent(new Event("change", { bubbles: true })); })()`);
    await wpisz("#p-moc_przed_kwp", "8", "input");
    await dalej();
    st = await stanKreatora();
    sprawdz(w("moc przed rozbudową większa niż obecna i „Dalej”: krok 4 zostaje, komunikat z nazwą pola „moc przed rozbudową”, fokus na polu"),
      st.krok === 4 && st.komunikat === "Popraw zaznaczone pole, aby przejść dalej: moc przed rozbudową." && st.fokus === "p-moc_przed_kwp", JSON.stringify(st));
    sprawdz(w("przy polu mocy przed: instalacja_moc_przed_za_duza"), (await tekstEl('[data-pole="moc_przed_kwp"] .blad')) === "Moc przed rozbudową musi być mniejsza niż obecna moc instalacji." &&
      (await js("document.querySelector('[data-rodzaj=\"rozbudowa_pv\"] > .blad').hidden")));
    await wpisz("#p-moc_przed_kwp", "3,7");
    await spokoj();
    sprawdz(w(`krok 4, ${px} px: bez poziomego przewijania`), await bezPrzewijaniaWPoziomie(px));
    await zrzut(`${wariant}-4-dodatkowe`);
    await dalej();
    sprawdz(w("po poprawie „Dalej” prowadzi do kroku 5"), (await krok()) === 5);

    // „Wstecz” bez utraty danych: kroki 4, 3 i 2 z wpisanymi wartościami, potem znów do kroku 5.
    await wstecz();
    const wartosci4 = await js("[document.querySelector('#p-moc_pv_kwp').value, document.querySelector('#p-moc_przed_kwp').value, document.querySelector('[data-rodzaj=\"rozbudowa_pv\"] input[type=\"checkbox\"]').checked]");
    await wstecz();
    const wartosci3 = await js("[...document.querySelectorAll('#cena-pola input')].map(e => e.value).concat(document.querySelector('#p-oplata_mocowa_zl_mies').value)");
    await wstecz();
    const wartosci2 = await js("[document.querySelector('input[name=\"sprzedawca\"]:checked')?.value, document.querySelector('input[name=\"system_rozliczenia\"]:checked')?.value]");
    sprawdz(w("„Wstecz” niczego nie kasuje: wartości w krokach 4, 3 i 2 zostają"),
      JSON.stringify(wartosci4) === JSON.stringify(["7,2", "3,7", true]) && JSON.stringify(wartosci3) === JSON.stringify(["0,60000", "0,70000", "0,40000", "12,34000"]) &&
      JSON.stringify(wartosci2) === JSON.stringify(["tauron_sprzedaz", "net_billing_rce"]) && (await wartoscListy()) === "2026-01",
      JSON.stringify([wartosci4, wartosci3, wartosci2]));
    sprawdz(w("„Wstecz” do kroku 1: pliki zostają"), (await naKrok(1)) && (await js("document.querySelectorAll('.plik').length")) === 3);
    sprawdz(w("z kroku 1 do kroku 5 bez zatrzymania"), await naKrok(5));

    // Krok 5: sprawdzenie i zgoda.
    await spokoj();
    st = await stanKreatora();
    const podglad = await js(`(() => {
      const pod = document.querySelector('#podglad');
      return { tytul: document.querySelector('#krok-sprawdzenie h1').textContent, podtytul: document.querySelector('#krok-sprawdzenie > h2').textContent,
        akapity: [...pod.children].filter(e => e.tagName === 'P').map(p => p.textContent),
        lista: [...pod.querySelectorAll('.lista-zip > li > details.plik-zip > summary')].map(s => s.textContent),
        otwarte: pod.querySelectorAll('details[open]').length,
        rozmiar: (() => { const r = document.querySelector('#podglad-rozmiar'); return !r.hidden && r.getClientRects().length > 0 && r.textContent; })() };
    })()`);
    sprawdz(w("krok 5: tytuł „Sprawdzenie i zgoda”, „Pliki zgłoszenia”, wstęp o plikach przygotowanych przez narzędzie, stan zgody"),
      st.krok === 5 && podglad.tytul === "Sprawdzenie i zgoda" && podglad.podtytul === "Pliki zgłoszenia" &&
      JSON.stringify(podglad.akapity) === JSON.stringify(["Tak wyglądają pliki przygotowane przez narzędzie. Tylko one trafią do nas, a plik pobrany od operatora zostaje u Ciebie. Wybierz nazwę pliku, żeby zobaczyć, co jest w środku.", "Zgoda niezaznaczona"]), JSON.stringify(podglad));
    sprawdz(w("podgląd: lista plików w kolejności z ZIP-a, wszystkie zwinięte"), JSON.stringify(podglad.lista) === JSON.stringify([
      "zgloszenie.jsonopis zgłoszenia: wersja narzędzia, numer, zakres danych i uwagi",
      "faktury.jsonliczby i nazwy przepisane z faktury",
      "instalacja.jsonodpowiedzi o instalacji",
      "pomiary_1.csvdane godzinowe z pliku eLicznik_2025.csv, bez numeru punktu poboru i numeru płatnika",
      "pomiary_2.csvdane godzinowe z pliku eLicznik_styczen.csv, bez numeru punktu poboru i numeru płatnika",
    ]) && podglad.otwarte === 0, JSON.stringify(podglad.lista));
    sprawdz(w("podgląd: rozmiar zgłoszenia po kompresji w KB"), /^Rozmiar zgłoszenia: \d+ KB\.$/.test(podglad.rozmiar || ""), String(podglad.rozmiar));
    const miesiace = await js(`(() => { const d = document.querySelector('#podglad details.miesiace');
      return { jest: Boolean(d), otwarte: d?.open, naglowki: [...(d?.querySelectorAll('th') ?? [])].length, wiersze: [...(d?.querySelectorAll('tbody tr') ?? [])].map((tr) => tr.cells[0].textContent) }; })()`);
    sprawdz(w("podgląd: tabela miesięcy osobno, zwinięta, z miesiącami słownie i rokiem (13 wierszy, trzy kolumny)"),
      miesiace.jest && !miesiace.otwarte && miesiace.naglowki === 3 && miesiace.wiersze.length === 13 && miesiace.wiersze.includes("styczeń 2025") && miesiace.wiersze.includes("styczeń 2026"), JSON.stringify(miesiace));
    const zgodaBez = await js("(() => { const z = document.querySelector('#p-zgoda').closest('.zgoda').nextElementSibling; return z?.dataset.tekst === 'zgoda_bez' && !z.hidden && z.getClientRects().length > 0 && z.textContent; })()");
    sprawdz(w("zgoda_bez pod polem zgody, numer zgłoszenia pod polem uwag"), zgodaBez === "Darmowy raport przygotujemy także bez tej zgody. Pomagasz nam już samym plikiem i danymi z faktury, bo sprawdzimy na nich obliczenia. Bez zgody plik i liczby z faktury usuniemy najpóźniej 3 dni po wysłaniu raportu." &&
      (await widoczny("#numer")), String(zgodaBez));
    // Pozycja rozwinięta przez klienta zostaje rozwinięta po przeliczeniu (zmiana zgody przebudowuje podgląd).
    await js("document.querySelector('#podglad details[data-plik=\"faktury.json\"]').open = true");
    await klik("#p-zgoda");
    sprawdz(w("zgoda zmienia ZIP: podgląd „Zgoda zaznaczona”, rozmiar znów widoczny po kompresji"),
      (await tekstEl("#podglad")).includes("Zgoda zaznaczona") && /^Rozmiar zgłoszenia: \d+ KB\.$/.test(await tekstEl("#podglad-rozmiar")) && !(await js("document.querySelector('#podglad-rozmiar').hidden")));
    const otwartePo = await js("[...document.querySelectorAll('#podglad details[open]')].map((d) => d.dataset.plik)");
    sprawdz(w("podgląd: przeliczenie nie zwija pozycji rozwiniętej przez klienta, pozostałe zostają zwinięte"), JSON.stringify(otwartePo) === JSON.stringify(["faktury.json"]), JSON.stringify(otwartePo));
    await js("document.querySelector('#podglad details[data-plik=\"faktury.json\"]').open = false");
    const ostatniaLinia = await js(`(() => { const s = document.querySelector('#krok-sprawdzenie'); const p = s.lastElementChild;
      const pr = p.getBoundingClientRect(), pn = document.querySelector('#numer').getBoundingClientRect(), pp = document.querySelector('#kreator-przyciski').getBoundingClientRect();
      return { tekst: p.textContent, klasa: p.className, widac: !p.hidden && p.getClientRects().length > 0,
        podNumerem: pr.top >= pn.bottom, nadPrzyciskami: pr.bottom <= pp.top, krojPodpowiedzi: getComputedStyle(p).fontSize === getComputedStyle(document.querySelector('[data-tekst="zgoda_bez"]')).fontSize }; })()`);
    sprawdz(w("krok 5: ostatnia linia sprawdzenie_dalej krojem podpowiedzi, pod numerem, tuż nad przyciskami"),
      ostatniaLinia.tekst === "Wybranie „Dalej” jeszcze niczego nie wysyła. W następnym kroku podasz adres e-mail i wyślesz zgłoszenie." &&
      ostatniaLinia.klasa === "podpowiedz" && ostatniaLinia.widac && ostatniaLinia.podNumerem && ostatniaLinia.nadPrzyciskami && ostatniaLinia.krojPodpowiedzi, JSON.stringify(ostatniaLinia));
    sprawdz(w(`krok 5, ${px} px: bez poziomego przewijania`), await bezPrzewijaniaWPoziomie(px));
    await zrzut(`${wariant}-5-sprawdzenie`);
    await dalej();

    // Krok 6: wysyłka.
    st = await stanKreatora();
    let s6 = await stan6();
    sprawdz(w("krok 6 z 6: pasek pełny, „Wstecz” bez „Dalej”, fokus na tytule „Wysyłka”"),
      st.krok === 6 && st.napis === "Krok 6 z 6" && st.pasek === 6 && st.wstecz && !st.dalej && st.fokusNaglowek && (await tekstEl("#wysylka-tytul")) === "Wysyłka", JSON.stringify(st));
    sprawdz(w("przejście przez sześć kroków nie dodaje wpisów do historii przeglądarki"), (await js("history.length")) === dlugoscHistorii, `${dlugoscHistorii} -> ${await js("history.length")}`);
    sprawdz(w("krok 6 na serwerze próbnym (127.0.0.1): pole adresu, przycisk aktywny, odnośnik do drogi zapasowej, bez wysylka_niedostepna"),
      s6.wysylka && s6.formularz && !s6.zapasowa && s6.niedostepna === false && s6.przycisk === "Wyślij zgłoszenie" && s6.aktywny && s6.pokazZapasowa, JSON.stringify(s6));
    const pole = await js("(() => { const p = document.querySelector('#p-adres'); return [p.type, p.autocomplete, p.inputMode, document.querySelector('label[for=\"p-adres\"]').textContent, document.querySelector('#adres-pomoc').textContent]; })()");
    sprawdz(w("pole adresu: type=email, autocomplete=email, inputmode=email, etykieta i podpowiedź"), JSON.stringify(pole) === JSON.stringify(["email", "email", "email", "Twój adres e-mail", "Na ten adres wyślemy potwierdzenie, a w ciągu 10 dni roboczych raport. Sprawdź go dokładnie, bo bez poprawnego adresu nie odpiszemy."]), JSON.stringify(pole));
    sprawdz(w("ramka wysylka_co z numerem zgłoszenia czcionką o stałej szerokości"),
      (await tekstEl("#wysylka-co")) === `Do ProsumentLab trafią pliki przygotowane przez narzędzie (zgłoszenie ${numer}), bez numeru PPE i numeru płatnika, oraz Twój adres e-mail. Plik pobrany od operatora i faktura zostają u Ciebie.` &&
      (await js("document.querySelector('#wysylka-co .numer-zgloszenia')?.textContent")) === numer);
    const ai = await js("(() => { const p = document.querySelector('#wysylka-ai'); const a = p.querySelector('a'); return [p.textContent, a.textContent, a.getAttribute('href'), a.target, a.rel]; })()");
    sprawdz(w("pod ramką: wysylka_ai, odnośnik bez kropki do /prywatnosc/#punkt-2 w nowej karcie"),
      (await widoczny("#wysylka-ai")) && JSON.stringify(ai) === JSON.stringify([TEKSTY.wysylka_ai, "informacja o przetwarzaniu danych, punkt 2", "/prywatnosc/#punkt-2", "_blank", "noopener noreferrer"]), JSON.stringify(ai));
    const aiZapasowa = () => js("(() => { const p = document.querySelector('#wysylka-ai-zapasowa'); const a = p.querySelector('a'); return [p.textContent, a.textContent, a.getAttribute('href'), a.target, p === p.parentElement.lastElementChild]; })()");
    const oczekiwaneAi = [TEKSTY.wysylka_ai_zapasowa, "informacja o przetwarzaniu danych, punkt 2", "/prywatnosc/#punkt-2", "_blank", true];
    await klik("#zapasowa-pokaz");
    sprawdz(w("droga zapasowa: na końcu wysylka_ai_zapasowa z odnośnikiem do punktu 2"), (await widoczny("#wysylka-ai-zapasowa")) && JSON.stringify(await aiZapasowa()) === JSON.stringify(oczekiwaneAi), JSON.stringify(await aiZapasowa()));
    await zrzut(`${wariant}-zapasowa-ai-informacja`);
    await klik("#zapasowa-wroc");
    sprawdz(w("odnośnik do drogi zapasowej: wysylka_zapasowa_pokaz"), (await tekstEl("#zapasowa-pokaz")) === "Wolę zapisać plik i wysłać go e-mailem");
    sprawdz(w(`krok 6, ${px} px: bez poziomego przewijania`), await bezPrzewijaniaWPoziomie(px));
    await zrzut(`${wariant}-6-wysylka`);

    // Adres sprawdzany w narzędziu: zły adres daje tekst przy polu, bez żądania.
    for (const zly of ["", "jan", `jan@domena`, `jań@${D}`, `-jan@${D}`, `ja n@${D}`, `ja;n@${D}`, `a@b@${D}`]) {
      const wyslane = await wyslijZAdresem(zly, 0);
      s6 = await stan6();
      sprawdz(w(`adres ${JSON.stringify(zly)}: wysylka_adres_blad przy polu, fokus na polu, bez żądania`), wyslane === 0 && s6.adresBlad === ADRES_BLAD && s6.fokus === "p-adres" && s6.aktywny, JSON.stringify(s6));
    }
    await wpisz("#p-adres", `jan@${D}`, "input");
    sprawdz(w("poprawianie adresu chowa tekst przy polu"), (await stan6()).adresBlad === false);
    // Enter w polu adresu z poprawnym adresem: klawisz z protokołu DevTools, jak z klawiatury.
    await js("document.querySelector('#p-adres').focus()");
    const przedEnter = zgloszeniaWszedzie();
    for (const type of ["keyDown", "keyUp"]) {
      await strona("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, ...(type === "keyDown" && { text: "\r" }) });
    }
    await spokoj();
    s6 = await stan6();
    sprawdz(w("Enter w polu adresu: bez żądania, widok wysyłki bez zmian, fokus w polu"),
      zgloszeniaWszedzie() === przedEnter && s6.wysylka && !s6.wyslane && s6.przycisk === "Wyślij zgłoszenie" && s6.aktywny && s6.fokus === "p-adres" && s6.adres === `jan@${D}`, JSON.stringify(s6));

    // Każda odpowiedź atrapy.
    let n = await wyslijZAdresem(`zly-adres@${D}`);
    s6 = await stan6();
    sprawdz(w("400 zly_adres: jedno żądanie, wysylka_adres_blad przy polu, przycisk znów aktywny"), n === 1 && s6.adresBlad === ADRES_BLAD && s6.komunikat === false && s6.aktywny && s6.przycisk === "Wyślij zgłoszenie", JSON.stringify(s6));
    // Żądanie wychodzi w tym samym zadaniu co kliknięcie: przed `fetch` strona niczego nie czeka
    // (na przykład na kompresję), bo ZIP jest gotowy od wejścia na krok 5.
    sprawdz(w("wysyłka: żądanie wychodzi w tym samym zadaniu co kliknięcie, bez czekania na kompresję"), fetchWZadaniu === true);
    for (const [lokalna, tekst, opis] of [["za-duze", ZA_DUZY, "413 za_duze: wysylka_za_duzy"], ["limit", LIMIT, "429 limit: wysylka_blad_limit"], ["niedostepne", SERWER, "503 niedostepne: wysylka_blad_serwera"]]) {
      n = await wyslijZAdresem(`${lokalna}@${D}`);
      s6 = await stan6();
      sprawdz(w(`${opis}, przycisk znów aktywny, droga zapasowa widoczna`), n === 1 && s6.komunikat === tekst && s6.adresBlad === false && s6.aktywny && s6.pokazZapasowa && !s6.wyslane, JSON.stringify(s6));
    }
    const ostatnie = zgloszenia().at(-1);
    const naglowki = Object.fromEntries(Object.entries(ostatnie?.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    sprawdz(w("żądanie: POST pod /zgloszenie/, typ application/zip, X-Numer z numerem strony, X-Adres z adresem, z treścią"),
      ostatnie?.method === "POST" && naglowki["content-type"] === "application/zip" && naglowki["x-numer"] === numer && naglowki["x-adres"] === `niedostepne@${D}` && ostatnie?.hasPostData === true, JSON.stringify({ metoda: ostatnie?.method, naglowki }));
    await wpisz("#p-adres", `brak-odpowiedzi@${D}`, "input");
    await czekajNaPrzycisk("#wyslij");
    const przedBrakiem = zgloszenia().length;
    await js("document.querySelector('#wyslij').click()");
    await czekajNa(async () => zgloszenia().length > przedBrakiem, 5000);
    s6 = await stan6();
    sprawdz(w("w trakcie wysyłki: przycisk nieaktywny z napisem wysylka_trwa, „Wstecz” nieaktywne, przed upływem 5 s bez odliczania"), !s6.aktywny && s6.przycisk === "Wysyłanie…" && !s6.wsteczAktywny && s6.czekanie === false, JSON.stringify(s6));
    await koniecWysylki("#wyslij");
    s6 = await stan6();
    sprawdz(w("brak odpowiedzi do końca limitu czasu: wysylka_blad_sieci, przycisk znów aktywny, bez odliczania"), zgloszenia().length - przedBrakiem === 1 && s6.komunikat === SIEC && s6.aktywny && s6.przycisk === "Wyślij zgłoszenie" && s6.wsteczAktywny && s6.czekanie === false, JSON.stringify(s6));
    sprawdz(w("po nieudanych wysyłkach strona dalej pyta przed opuszczeniem"), await pytaPrzedWyjsciem());

    // Komunikat po nieudanej wysyłce znika, gdy klient zmienia adres, i gdy znów wybiera przycisk,
    // także z błędnym adresem: błąd adresu i błąd poprzedniej próby nie stoją obok siebie.
    await wpisz("#p-adres", "jan@", "input");
    s6 = await stan6();
    sprawdz(w("po nieudanej wysyłce zmiana adresu: komunikat poprzedniej próby znika"), s6.komunikat === false && s6.adresBlad === false && s6.aktywny, JSON.stringify(s6));
    n = await wyslijZAdresem(`limit@${D}`);
    sprawdz(w("kolejna nieudana próba: wysylka_blad_limit"), n === 1 && (await stan6()).komunikat === LIMIT);
    await js("document.querySelector('#p-adres').value = 'jan'");
    await js("document.querySelector('#wyslij').click()");
    await spokoj();
    s6 = await stan6();
    sprawdz(w("„Wyślij zgłoszenie” z błędnym adresem po nieudanej próbie: tylko wysylka_adres_blad, bez komunikatu poprzedniej próby, bez żądania"),
      s6.adresBlad === ADRES_BLAD && s6.komunikat === false && zgloszenia().length - przedBrakiem === 2, JSON.stringify(s6));
    n = await wyslijZAdresem(`niedostepne@${D}`);
    s6 = await stan6();
    sprawdz(w("poprawny adres po błędnym: tekst przy polu znika, nowa próba ma własny komunikat"), n === 1 && s6.adresBlad === false && s6.komunikat === SERWER, JSON.stringify(s6));
    await wpisz("#p-adres", `zly-adres@${D}`, "input");
    await czekajNaPrzycisk("#wyslij");
    const przedKliknieciem = zgloszenia().length;
    await js("document.querySelector('#wyslij').click()");
    const zaraz = await stan6();
    await poWyslaniu("#wyslij", przedKliknieciem, 1, true);
    s6 = await stan6();
    sprawdz(w("kliknięcie z poprawnym adresem po nieudanej próbie: komunikat znika od razu, odpowiedź zly_adres tylko przy polu"),
      zaraz.komunikat === false && zgloszenia().length - przedKliknieciem === 1 && s6.adresBlad === ADRES_BLAD && s6.komunikat === false, JSON.stringify({ zaraz, s6 }));

    // Odliczanie: limit w próbie wydłużony do 10 s, żeby linia (po 5 s) i dwa odczyty zdążyły się
    // pojawić także na wolnej maszynie. Czas odczytów mierzy karta, tym samym zegarem co odliczanie
    // strony, więc opóźnienia między poleceniami DevTools i obciążenie procesora nie zmieniają wyniku:
    // karta zapisuje, ile milisekund po kliknięciu odczytała stan, a sprawdzenia porównują liczbę
    // sekund z tym czasem. Strona pokazuje liczbę zaokrągloną w górę, odświeżaną co 1 s, licząc od chwili
    // tuż przed żądaniem (nie wcześniej niż kliknięcie). Pokazana liczba minus (60 s − czas od kliknięcia)
    // leży więc między 0 (zaokrąglenie w górę) a 2 s (zaokrąglenie i do 1 s od ostatniego odświeżenia);
    // przyjmujemy przedział od −0,1 s do 2,1 s (0,1 s na zaokrąglenie ticków).
    await wpisz("#p-adres", `brak-odpowiedzi@${D}`, "input");
    await czekajNaPrzycisk("#wyslij");
    await js("window.__probaLimitWysylki = 10000");
    const przedOdliczaniem = zgloszenia().length;
    const odliczanie = await js(`new Promise((ok) => {
      const odczyt = () => ${STAN6};
      const t0 = performance.now();
      const od = () => Math.round(performance.now() - t0);
      const wyniki = {};
      document.querySelector('#wyslij').click();
      setTimeout(() => { wyniki.po3 = { ...odczyt(), ms: od() }; }, 3000);
      const krok = () => {
        const ms = od();
        const stan = odczyt();
        if (!wyniki.pierwszy && stan.czekanie) wyniki.pierwszy = { ...stan, ms, polozenie: document.querySelector('#wyslij').nextElementSibling?.id === 'wysylka-czekanie' };
        else if (wyniki.pierwszy && !wyniki.drugi && ms - wyniki.pierwszy.ms >= 1100 && stan.czekanie) wyniki.drugi = { ...stan, ms };
        if (wyniki.drugi || ms > 9000) ok(wyniki);
        else setTimeout(krok, 50);
      };
      krok();
    })`);
    await zrzut(`${wariant}-6a-odliczanie`);
    await koniecWysylki("#wyslij", 15000);
    const poLimicie = await stan6();
    await js("window.__probaLimitWysylki = undefined");
    const { po3, pierwszy, drugi } = odliczanie;
    const sekundy = (s) => Number(/^Czekamy na odpowiedź, jeszcze najwyżej (\d+) s\.$/.exec(s.czekanie || "")?.[1] ?? NaN);
    const zgodneZCzasem = (o) => {
      const roznica = sekundy(o) - (CZAS_WYSYLKI_MS / 1000 - o.ms / 1000);
      return -0.1 <= roznica && roznica <= 2.1;
    };
    sprawdz(w("odliczanie: przez pierwsze 5 s bez linii"), Boolean(po3) && po3.czekanie === false && !po3.aktywny, JSON.stringify(po3));
    sprawdz(w("odliczanie: po 5 s linia wysylka_czekanie pod przyciskiem z liczbą sekund do końca limitu 60 s"),
      Boolean(pierwszy) && pierwszy.polozenie && pierwszy.ms >= 5000 && zgodneZCzasem(pierwszy) && pierwszy.komunikat === false, JSON.stringify(pierwszy));
    // Pierwszy odczyt jest najwyżej 50 ms po odświeżeniu, drugi co najmniej 1,1 s później, więc przy
    // odświeżaniu rzadszym niż co 1 s liczba by się nie zmieniła.
    sprawdz(w("odliczanie: liczba sekund maleje co sekundę"),
      Boolean(pierwszy) && Boolean(drugi) && sekundy(drugi) < sekundy(pierwszy) && zgodneZCzasem(drugi),
      `${pierwszy?.czekanie} (${pierwszy?.ms} ms) -> ${drugi?.czekanie} (${drugi?.ms} ms)`);
    sprawdz(w("odliczanie: po limicie linia znika razem z wysylka_blad_sieci, jedno żądanie"),
      poLimicie.czekanie === false && poLimicie.komunikat === SIEC && poLimicie.aktywny && zgloszenia().length - przedOdliczaniem === 1, JSON.stringify(poLimicie));

    n = await wyslijZAdresem(`bez-potwierdzenia@${D}`);
    s6 = await stan6();
    const wyslane = await js(`(() => ({ tytul: document.querySelector('#wyslane-tytul').textContent, numer: document.querySelector('#wyslane-numer').textContent,
      numerCzcionka: getComputedStyle(document.querySelector('#wyslane-numer')).fontFamily, potwierdzenie: document.querySelector('#wyslane-potwierdzenie').textContent,
      adres: document.querySelector('#wyslane-potwierdzenie strong')?.textContent, brak: document.querySelector('#wyslane-brak').textContent,
      przycisk: document.querySelector('#wyslane-brak button')?.textContent, pytanie: document.querySelector('[data-tekst="wyslane_pytanie"]').textContent,
      strona: (() => { const a = document.querySelector('#widok-wyslane a.przycisk'); return [a.textContent, a.getAttribute('href'), a.target, a.rel]; })(),
      fokus: document.activeElement?.id, napis: document.querySelector('#kreator-krok').textContent }))()`);
    sprawdz(w("200 bez potwierdzenia: ekran po wysłaniu z wyslane_bez_potwierdzenia i adresem, bez przycisków kreatora, fokus na tytule, nad paskiem „Gotowe”"),
      n === 1 && s6.wyslane && !s6.wysylka && !s6.tytul && !s6.przyciski && wyslane.tytul === "Zgłoszenie wysłane" && wyslane.fokus === "wyslane-tytul" && wyslane.napis === "Gotowe" &&
      wyslane.potwierdzenie === `Zgłoszenie do nas dotarło, ale nie udało się wysłać potwierdzenia na adres bez-potwierdzenia@${D}. Raport spróbujemy wysłać na ten adres w ciągu 10 dni roboczych. Jeśli adres jest błędny, popraw go i wyślij zgłoszenie jeszcze raz.` &&
      wyslane.adres === `bez-potwierdzenia@${D}`, JSON.stringify({ s6, wyslane }));
    sprawdz(w("ekran po wysłaniu: numer dużym krojem o stałej szerokości, ramka z przyciskiem poprawy, pytanie, przycisk na stronę w nowej karcie"),
      wyslane.numer === numer && /Mono/.test(wyslane.numerCzcionka) && wyslane.brak === "Nie widzisz potwierdzenia po kilku minutach? Sprawdź folder ze spamem. Jeśli go tam nie ma, adres mógł być błędny: popraw go i wyślij zgłoszenie jeszcze raz. Liczy się ostatnie." &&
      wyslane.przycisk === "popraw go i wyślij zgłoszenie jeszcze raz" && wyslane.pytanie === "Masz pytanie? Napisz na raporty@prosumentlab.pl i podaj numer zgłoszenia." &&
      JSON.stringify(wyslane.strona) === JSON.stringify(["Przejdź na stronę ProsumentLab", "/", "_blank", "noopener noreferrer"]), JSON.stringify(wyslane));
    sprawdz(w("po udanej wysyłce strona nie pyta przed opuszczeniem"), !(await pytaPrzedWyjsciem()));
    sprawdz(w(`ekran po wysłaniu, ${px} px: bez poziomego przewijania`), await bezPrzewijaniaWPoziomie(px));
    await zrzut(`${wariant}-7-wyslane`);
    await js("document.querySelector('#wyslane-popraw').click()");
    await spokoj();
    s6 = await stan6();
    sprawdz(w("„popraw go i wyślij zgłoszenie jeszcze raz”: krok 6 z wpisanym adresem, fokus na polu, „Wstecz” widoczne, napis „Krok 6 z 6”"),
      s6.wysylka && s6.formularz && !s6.wyslane && s6.adres === `bez-potwierdzenia@${D}` && s6.fokus === "p-adres" && s6.wstecz && s6.przyciski && s6.aktywny && (await krok()) === 6 &&
      (await tekstEl("#kreator-krok")) === "Krok 6 z 6", JSON.stringify(s6));
    n = await wyslijZAdresem(`jan@${D}`);
    s6 = await stan6();
    sprawdz(w("200 z potwierdzeniem (każdy inny adres): wyslane_potwierdzenie z poprawionym adresem"), n === 1 && s6.wyslane &&
      (await tekstEl("#wyslane-potwierdzenie")) === `Potwierdzenie wysłaliśmy na adres jan@${D}. Na ten sam adres przyjdzie raport, w ciągu 10 dni roboczych.`, await tekstEl("#wyslane-potwierdzenie"));
    await js("document.querySelector('#wyslane-popraw').click()");
    await spokoj();

    // Droga zapasowa. Zmiana danych po wysłaniu: strona znów pyta przed opuszczeniem.
    await wstecz();
    await klik("#p-zgoda");
    sprawdz(w("zmiana danych po wysyłce: strona znów pyta przed opuszczeniem"), await pytaPrzedWyjsciem());
    await dalej();
    await klik("#zapasowa-pokaz");
    s6 = await stan6();
    const zapasowa = await js(`(() => { const m = document.querySelector('#mailto');
      return { tytul: document.querySelector('#zapasowa-tytul').textContent, kroki: [...document.querySelectorAll('#droga-zapis h3')].map(h => h.textContent),
        href: m.hasAttribute('href'), aria: m.getAttribute('aria-disabled'), wroc: document.querySelector('#zapasowa-wroc').textContent,
        gdzie: document.querySelector('[data-tekst="zapis_gdzie"]').textContent }; })()`);
    sprawdz(w("droga zapasowa: zapasowa_tytul, krok 1 zapis i krok 2 wiadomość, „Napisz nową wiadomość” nieaktywne, zapasowa_wroc; fokus na tytule"),
      s6.zapasowa && !s6.wysylka && s6.wroc && s6.zapisz && s6.fokus === "zapasowa-tytul" && zapasowa.tytul === "Zapisz plik i wyślij go e-mailem" &&
      JSON.stringify(zapasowa.kroki) === JSON.stringify(["Krok 1. Zapisz plik na tym urządzeniu.", "Krok 2. Napisz wiadomość i dołącz zapisany plik."]) && !zapasowa.href && zapasowa.aria === "true" &&
      zapasowa.wroc === "Wróć do wysyłki przez stronę", JSON.stringify({ s6, zapasowa }));
    const ZAPISANO = `Zapisano plik prosumentlab_${numer}.zip.`;
    const potwierdzenie = () => js(`(() => { const g = document.querySelector('#zapis-gotowe'), p = document.querySelector('#zapis-ponownie'), m = document.querySelector('#mailto');
      return { gotowe: !g.hidden && g.getClientRects().length > 0 && g.textContent, ponownie: !p.hidden && p.getClientRects().length > 0 && p.textContent,
        href: m.getAttribute('href') ?? '', aria: m.getAttribute('aria-disabled'), poZapisie: !document.querySelector('#po-zapisie').hidden,
        odnosnikPoZapisie: document.querySelector('#po-zapisie a')?.getAttribute('href') ?? null, tekstOdnosnika: document.querySelector('#po-zapisie a')?.textContent ?? null,
        opis: m.getAttribute('aria-describedby'), najpierw: !document.querySelector('#mailto-najpierw-zapisz').hidden && document.querySelector('#mailto-najpierw-zapisz').getClientRects().length > 0,
        kursor: getComputedStyle(m).cursor }; })()`);
    const przedZapisem = await potwierdzenie();
    sprawdz(w("wiadomość przed zapisem: opis „najpierw zapisz” widoczny, wygląd nieaktywny (kursor)"), przedZapisem.najpierw && przedZapisem.kursor === "not-allowed", JSON.stringify(przedZapisem));
    sprawdz(w("wiadomość przed zapisem: w mailto_bez_zalacznika nazwa pliku z numerem zgłoszenia"), (await tekstEl("#mailto-bez-zalacznika")).includes(`prosumentlab_${numer}.zip`));
    sprawdz(w("zapis_gdzie bez zdania o tym, że narzędzie niczego nie wysyła"), zapasowa.gdzie === "Plik zapisze się na tym urządzeniu: na komputerze zwykle w folderze Pobrane, na iPhonie w aplikacji Pliki (w Safari w folderze „Pobrane rzeczy”, w Chrome w folderze „Chrome”).");
    sprawdz(w(`droga zapasowa, ${px} px: bez poziomego przewijania`), await bezPrzewijaniaWPoziomie(px));
    await zrzut(`${wariant}-8-zapasowa`);
    let przed = zapisy();
    // Zapis w tym samym zadaniu co kliknięcie (przeglądarka wymaga gestu użytkownika przy pobraniu):
    // potwierdzenie i wiadomość są od razu, pytanie przed opuszczeniem strony zdjęte przed pobraniem
    // pliku (przeglądarka może uznać pobranie za opuszczenie strony).
    const odRazu = await js(`(() => {
      const kolejnosc = [];
      window.removeEventListener = function (typ, ...reszta) { if (typ === 'beforeunload') kolejnosc.push('pytanie zdjęte'); return EventTarget.prototype.removeEventListener.call(this, typ, ...reszta); };
      const klik = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () { if (this.hasAttribute('download')) kolejnosc.push('pobranie'); return klik.call(this); };
      document.querySelector('#zapisz').click();
      delete window.removeEventListener; delete HTMLAnchorElement.prototype.click;
      const g = document.querySelector('#zapis-gotowe'), m = document.querySelector('#mailto');
      return { kolejnosc, gotowe: !g.hidden, wiadomosc: m.hasAttribute('href') }; })()`);
    const nowe = await czekajNaZapis(przed, numer);
    sprawdz(w("zapis: potwierdzenie i aktywna wiadomość od razu po kliknięciu, bez czekania"), odRazu.gotowe && odRazu.wiadomosc, JSON.stringify(odRazu));
    sprawdz(w("zapis: pytanie przed opuszczeniem strony zdjęte przed pobraniem pliku"), JSON.stringify(odRazu.kolejnosc) === JSON.stringify(["pytanie zdjęte", "pobranie"]), JSON.stringify(odRazu.kolejnosc));
    const sciezkaZip = join(PRACA, "pobrane", `prosumentlab_${numer}.zip`);
    sprawdz(w("ZIP zapisany pod nazwą z numerem, od razu po kliknięciu"), nowe === 1 && readdirSync(join(PRACA, "pobrane")).includes(`prosumentlab_${numer}.zip`));
    if (nowe === 1) {
      const bajty = readFileSync(sciezkaZip);
      const zawartosc = czytajZip(bajty);
      sprawdz(w("zawartość ZIP-a"), JSON.stringify(zawartosc.map((p) => p.nazwa)) === JSON.stringify(["zgloszenie.json", "faktury.json", "instalacja.json", "pomiary_1.csv", "pomiary_2.csv"]));
      sprawdz(w("ZIP skompresowany: metoda 8 w każdym pliku, pliki pomiarów wyraźnie mniejsze"),
        zawartosc.every((p) => p.metoda === 8) && zawartosc.filter((p) => p.nazwa.endsWith(".csv")).every((p) => p.skompresowany * 3 < p.rozmiar),
        JSON.stringify(zawartosc.map((p) => [p.nazwa, p.metoda, p.skompresowany, p.rozmiar])));
      sprawdz(w("rozmiar w podglądzie równy rozmiarowi zapisanego ZIP-a"), (await tekstEl("#podglad-rozmiar")) === `Rozmiar zgłoszenia: ${rozmiarDoWyswietlenia(bajty.length)}.`, `${await tekstEl("#podglad-rozmiar")} / ${bajty.length} B`);
      const z = JSON.parse(new TextDecoder().decode(zawartosc[0].bajty));
      sprawdz(w("zgloszenie.json: numer, zgoda niezaznaczona po drugiej zmianie, klasyfikacja, wersja 0.3.12"), z.numer === numer && z.zgoda_przypadek_testowy === false && z.zakres.klasyfikacja === "raport" && z.narzedzie === "0.3.12", JSON.stringify(z).slice(0, 200));
      const tekstZip = bajty.toString("latin1");
      sprawdz(w("w ZIP-ie nie ma numerów PPE ani płatnika ani nazw plików ani adresu e-mail"), !tekstZip.includes(PPE_FIKCYJNE[0]) && !tekstZip.includes(PLATNICY_FIKCYJNI[0]) && !tekstZip.includes("eLicznik") && !tekstZip.includes(D));
      const fak = JSON.parse(new TextDecoder().decode(zawartosc[1].bajty));
      sprawdz(w("faktury.json z miesiąca: okres_od i okres_do, opłata „12,34000” jako 12.34"), fak.raport.okres_od === "2026-01-01" && fak.raport.okres_do === "2026-01-31" && fak.raport.oplata_mocowa_zl_mies === "12.34", JSON.stringify(fak.raport));
      const inst = JSON.parse(new TextDecoder().decode(zawartosc[2].bajty));
      sprawdz(w("instalacja.json w wersji 3: magazyn, pompa ciepła i rozbudowa z mocą przed"),
        inst.wersja_formatu === 3 && inst.magazyn_od === "2022-04" && JSON.stringify(inst.zmiany) === JSON.stringify([{ rodzaj: "pompa_ciepla", miesiac: "2025-07" }, { rodzaj: "rozbudowa_pv", miesiac: "2025-05", moc_przed_kwp: "3.70" }]), JSON.stringify(inst));
    }
    let pz = await potwierdzenie();
    sprawdz(w("po zapisie: zapis_gotowe, „Napisz nową wiadomość” aktywne z mailto, komunikat po zapisie"),
      pz.gotowe === ZAPISANO && pz.ponownie === false && pz.href.startsWith("mailto:raporty@prosumentlab.pl?subject=Dane%20do%20darmowego%20raportu%2C%20zg%C5%82oszenie%20") &&
      pz.href.endsWith(`&body=${encodeURIComponent(`Pamiętaj o załączniku: plik prosumentlab_${numer}.zip. Bez niego nie przygotujemy raportu.`)}`) && pz.aria === null && pz.poZapisie, JSON.stringify(pz));
    sprawdz(w("po zapisie: adres w komunikacie to odnośnik z tym samym mailto: co „Napisz nową wiadomość”"),
      pz.odnosnikPoZapisie === pz.href && pz.tekstOdnosnika === "raporty@prosumentlab.pl", JSON.stringify(pz));
    sprawdz(w("po zapisie: wiadomość bez aria-describedby „najpierw zapisz”"), pz.opis === null, JSON.stringify(pz));
    sprawdz(w("po zapisie: opis „najpierw zapisz” schowany, wiadomość wygląda na aktywną (kursor)"), !pz.najpierw && pz.kursor !== "not-allowed", JSON.stringify(pz));
    sprawdz(w("po zapisie strona nie pyta przed opuszczeniem"), !(await pytaPrzedWyjsciem()));
    przed = zapisy();
    await js("document.querySelector('#zapisz').click()");
    await czekajNaZapis(przed, numer);
    pz = await potwierdzenie();
    sprawdz(w("drugi zapis tej samej treści: zapis_gotowe bez zapis_ponownie"), zapisy() === przed + 1 && pz.gotowe === ZAPISANO && pz.ponownie === false, JSON.stringify(pz));
    // Inna treść: zmiana zgody w kroku 5, powrót do kroku 6 (widok wysyłki), znów droga zapasowa.
    await wstecz();
    await klik("#p-zgoda");
    sprawdz(w("zmiana danych po zapisie: strona znów pyta przed opuszczeniem"), await pytaPrzedWyjsciem());
    await dalej();
    s6 = await stan6();
    sprawdz(w("powrót do kroku 6 otwiera widok wysyłki"), s6.wysylka && !s6.zapasowa, JSON.stringify(s6));
    await klik("#zapasowa-pokaz");
    pz = await potwierdzenie();
    sprawdz(w("po zmianie danych potwierdzenie zapisu schowane, wiadomość znów nieaktywna"), pz.gotowe === false && pz.href === "" && pz.aria === "true", JSON.stringify(pz));
    sprawdz(w("po zmianie danych wiadomość znów z aria-describedby „najpierw zapisz”"), pz.opis === "mailto-najpierw-zapisz", JSON.stringify(pz));
    sprawdz(w("po zmianie danych opis „najpierw zapisz” znów widoczny, wiadomość wygląda na nieaktywną (kursor)"), pz.najpierw && pz.kursor === "not-allowed", JSON.stringify(pz));
    przed = zapisy();
    await js("document.querySelector('#zapisz').click()");
    await czekajNaZapis(przed, numer);
    pz = await potwierdzenie();
    sprawdz(w("zapis innej treści w tej samej wizycie: zapis_gotowe i zapis_ponownie"), zapisy() === przed + 1 && pz.gotowe === ZAPISANO &&
      pz.ponownie === "To nowsza wersja pliku. Wyślij tylko ją; jeśli przeglądarka dopisała do nazwy (1) albo (2), wybierz plik z najwyższym numerem.", JSON.stringify(pz));
    // Zmiana danych chowa także zapis_ponownie (dotyczy zapisanego pliku); kolejny zapis znów go pokazuje.
    await wstecz();
    await klik("#p-zgoda");
    await dalej();
    await klik("#zapasowa-pokaz");
    pz = await potwierdzenie();
    sprawdz(w("po zmianie danych zapis_ponownie też schowany"), pz.gotowe === false && pz.ponownie === false, JSON.stringify(pz));
    przed = zapisy();
    await js("document.querySelector('#zapisz').click()");
    await czekajNaZapis(przed, numer);
    await klik("#zapasowa-wroc");
    s6 = await stan6();
    sprawdz(w("zapasowa_wroc: z powrotem widok wysyłki, fokus na tytule kroku"), s6.wysylka && !s6.zapasowa && s6.fokus === "wysylka-tytul", JSON.stringify(s6));
  };
  await probaKreatora("komputer", 1280);

  // Prawdziwe pytanie przeglądarki przed opuszczeniem strony: po zapisie (ostatnia czynność
  // próby) go nie ma, także po działaniu użytkownika na stronie.
  await strona("Runtime.evaluate", { expression: "document.querySelector('#p-adres').focus()", userGesture: true });
  sprawdz("komputer: po zapisie przejście na inną stronę bez pytania przeglądarki", (await otworz(ADRES_INNY)) === null);

  // 3. Wysyłka niedostępna: ta sama strona pod nazwą inną niż 127.0.0.1 i localhost.
  await ustawPliki([plikStyczen]);
  sprawdz("inna nazwa serwera: z kroku 1 do kroku 6", await naKrok(6));
  let s6 = await stan6();
  sprawdz("inna nazwa serwera: bez pola adresu i przycisku, wysylka_niedostepna, od razu droga zapasowa bez powrotu do wysyłki",
    s6.wysylka && !s6.formularz && !s6.pokazZapasowa && s6.zapasowa && !s6.wroc && s6.zapisz &&
    s6.niedostepna === "Wysyłka przez stronę działa tylko pod adresem prosumentlab.pl. Zapisz plik i wyślij go e-mailem.", JSON.stringify(s6));
  sprawdz("inna nazwa serwera: droga zapasowa ma informację o AI", (await widoczny("#wysylka-ai-zapasowa")) && (await tekstEl("#wysylka-ai-zapasowa")) === TEKSTY.wysylka_ai_zapasowa);
  await zrzut("komputer-9-niedostepna");
  // Funkcja wysyłki sama sprawdza, czy wysyłka jest dostępna: kliknięcie ukrytego, aktywnego
  // przycisku z poprawnym adresem nie wysyła żądania.
  await wpisz("#p-adres", `jan@${D}`, "input");
  const przedNiedostepna = zgloszeniaWszedzie();
  const ukrytyAktywny = await js("(() => { const b = document.querySelector('#wyslij'); return !b.disabled && b.getClientRects().length === 0; })()");
  await js("document.querySelector('#wyslij').click()");
  await spokoj();
  s6 = await stan6();
  sprawdz("inna nazwa serwera: kliknięcie ukrytego przycisku wysyłki z poprawnym adresem nie wysyła żądania",
    ukrytyAktywny && zgloszeniaWszedzie() === przedNiedostepna && !s6.wyslane && s6.zapasowa && s6.przycisk === "Wyślij zgłoszenie", JSON.stringify({ ukrytyAktywny, s6 }));
  // Wczytany plik, zgłoszenie niewysłane i niezapisane, działanie użytkownika na stronie:
  // przeglądarka pyta przed przejściem na inną stronę.
  await strona("Runtime.evaluate", { expression: "document.querySelector('#zapasowa-tytul').focus()", userGesture: true });
  sprawdz("niewysłane zgłoszenie: przejście na inną stronę z pytaniem przeglądarki (beforeunload)", (await otworz()) === "beforeunload");

  // 3b. Podwójne kliknięcie „Wyślij zgłoszenie” daje jedno żądanie; ciało wysłanego żądania to te
  // same bajty co plik zapisany z tych samych danych.
  await ustawPliki([plikStyczen]);
  sprawdz("wysyłka i zapis: z kroku 1 do kroku 6", await naKrok(6));
  const numer3b = await numerStrony();
  // Podwójne kliknięcie myszą z protokołu DevTools. Atrapa nie odpowiada, więc drugie kliknięcie
  // trafia w trakcie wysyłki; po limicie czasu (w próbie 2 s) przycisk jest znów aktywny.
  await wpisz("#p-adres", `brak-odpowiedzi@${D}`, "input");
  await czekajNaPrzycisk("#wyslij");
  const [x3b, y3b] = await js("(() => { const b = document.querySelector('#wyslij'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()");
  const przedPodwojnym = zgloszenia().length;
  for (const clickCount of [1, 2]) {
    await strona("Input.dispatchMouseEvent", { type: "mousePressed", x: x3b, y: y3b, button: "left", clickCount });
    await strona("Input.dispatchMouseEvent", { type: "mouseReleased", x: x3b, y: y3b, button: "left", clickCount });
  }
  await czekajNa(async () => zgloszenia().length > przedPodwojnym, 5000);
  await poPrzeliczeniu();
  sprawdz("podwójne kliknięcie myszą „Wyślij zgłoszenie”: jedno żądanie, przycisk w trakcie nieaktywny",
    zgloszenia().length - przedPodwojnym === 1 && !(await stan6()).aktywny, String(zgloszenia().length - przedPodwojnym));
  await koniecWysylki("#wyslij");
  // Dwa kliknięcia w jednym zadaniu strony, odpowiedź 200.
  await wpisz("#p-adres", `jan@${D}`, "input");
  await czekajNaPrzycisk("#wyslij");
  const przedDwoma = zgloszenia().length;
  await js("(() => { const b = document.querySelector('#wyslij'); b.click(); b.click(); })()");
  await poWyslaniu("#wyslij", przedDwoma, 1, true);
  sprawdz("dwa kliknięcia „Wyślij zgłoszenie” jedno po drugim: jedno żądanie, ekran po wysłaniu",
    zgloszenia().length - przedDwoma === 1 && (await stan6()).wyslane, String(zgloszenia().length - przedDwoma));
  const zadania3b = zdarzenia.filter((z) => z.method === "Network.requestWillBeSent" && z.params.request.url === ZGLOSZENIE).slice(-2);
  const ciala3b = await Promise.all(zadania3b.map(cialoZadania));
  await js("document.querySelector('#wyslane-popraw').click()");
  await spokoj();
  await klik("#zapasowa-pokaz");
  const przedZapisem3b = zapisy();
  await js("document.querySelector('#zapisz').click()");
  if ((await czekajNaZapis(przedZapisem3b, numer3b)) === 1) {
    const zapisany = readFileSync(join(PRACA, "pobrane", `prosumentlab_${numer3b}.zip`));
    sprawdz("ciało obu wysłanych żądań to te same bajty co zapisany plik ZIP (te same dane)",
      ciala3b.length === 2 && ciala3b.every((c) => c !== null && Buffer.compare(c, zapisany) === 0),
      JSON.stringify({ zapisany: zapisany.length, ciala: ciala3b.map((c) => c?.length ?? null) }));
    sprawdz("zapisany plik ZIP po wysyłkach: zawartość z numerem strony", JSON.parse(new TextDecoder().decode(czytajZip(zapisany)[0].bajty)).numer === numer3b);
  } else sprawdz("ciało obu wysłanych żądań to te same bajty co zapisany plik ZIP (te same dane)", false, "brak pliku");

  // 4. ZIP ponad limit wysyłki: przeglądarka bez CompressionStream (metoda 0) i sześć plików
  // rocznych.
  const { identifier: bezKompresji } = await strona("Page.addScriptToEvaluateOnNewDocument", { source: "delete window.CompressionStream;" });
  await otworz();
  await ustawPliki(plikiSzesciuLat);
  sprawdz("sześć plików rocznych przyjętych", (await js("[...document.querySelectorAll('.plakietka')].filter(e => e.textContent === 'Przyjęty').length")) === 6);
  sprawdz("bez kompresji: do kroku 6", await naKrok(6));
  s6 = await stan6();
  const rozmiarDuzy = await tekstEl("#podglad-rozmiar");
  sprawdz("ZIP ponad 5 MiB: przycisk wysyłki nieaktywny, wysylka_za_duzy, droga zapasowa widoczna",
    !s6.aktywny && s6.komunikat === ZA_DUZY && s6.pokazZapasowa && s6.zapisz && /^Rozmiar zgłoszenia: [5-9],\d MB\.$/.test(rozmiarDuzy), `${JSON.stringify(s6)} ${rozmiarDuzy}`);
  const numerDuzy = await numerStrony();
  await klik("#zapasowa-pokaz");
  const przedDuzym = zapisy();
  await js("document.querySelector('#zapisz').click()");
  if ((await czekajNaZapis(przedDuzym, numerDuzy)) === 1) {
    const duzy = czytajZip(readFileSync(join(PRACA, "pobrane", `prosumentlab_${numerDuzy}.zip`)));
    sprawdz("bez CompressionStream: ZIP z metodą 0, zapis działa", duzy.every((p) => p.metoda === 0) && duzy.length === 8, JSON.stringify(duzy.map((p) => [p.nazwa, p.metoda])));
  } else sprawdz("bez CompressionStream: ZIP z metodą 0, zapis działa", false, "brak pliku");
  await strona("Page.removeScriptToEvaluateOnNewDocument", { identifier: bezKompresji });

  // 4a. Kompresja, która nie powiedzie się w trakcie (strumień zgłasza błąd): ZIP metodą 0,
  // wysyłka i zapis działają.
  const { identifier: zlaKompresja } = await strona("Page.addScriptToEvaluateOnNewDocument", { source: `(() => {
    window.CompressionStream = class { constructor(f) { if (f !== "deflate-raw") throw new TypeError("format");
      const t = new TransformStream({ transform(_, k) { k.error(new Error("próba: zepsuta kompresja")); } }); this.readable = t.readable; this.writable = t.writable; } }; })()` });
  await otworz();
  await ustawPliki([plikStyczen]);
  sprawdz("nieudana kompresja: do kroku 6", await naKrok(6));
  s6 = await stan6();
  sprawdz("nieudana kompresja: przycisk wysyłki i zapis aktywne, bez komunikatu, rozmiar w podglądzie",
    s6.aktywny && s6.zapisz && s6.komunikat === false && (await zapisMozliwy()) && /^Rozmiar zgłoszenia: /.test(await tekstEl("#podglad-rozmiar")), JSON.stringify(s6));
  const numerZlej = await numerStrony();
  await klik("#zapasowa-pokaz");
  const przedZla = zapisy();
  await js("document.querySelector('#zapisz').click()");
  if ((await czekajNaZapis(przedZla, numerZlej)) === 1) {
    const zla = czytajZip(readFileSync(join(PRACA, "pobrane", `prosumentlab_${numerZlej}.zip`)));
    sprawdz("nieudana kompresja: zapisany ZIP metodą 0 w każdym pliku", zla.length >= 2 && zla.every((p) => p.metoda === 0), JSON.stringify(zla.map((p) => [p.nazwa, p.metoda])));
  } else sprawdz("nieudana kompresja: zapisany ZIP metodą 0 w każdym pliku", false, "brak pliku");
  await strona("Page.removeScriptToEvaluateOnNewDocument", { identifier: zlaKompresja });

  // 4b. Budowa ZIP-a nie udaje się żadną metodą (zapis nagłówków zgłasza błąd): krok 6 pokazuje
  // zip_blad, przyciski nieaktywne; kolejne wejście na krok ponawia próbę.
  await otworz();
  await ustawPliki([plikStyczen]);
  sprawdz("nieudana budowa ZIP-a: do kroku 4", await naKrok(4));
  await js("(() => { window.__probaSetUint32 = DataView.prototype.setUint32; DataView.prototype.setUint32 = function () { throw new Error('próba: zepsuta budowa ZIP-a'); }; })()");
  await dalej();
  await dalej();
  s6 = await stan6();
  const ZIP_BLAD = "Nie udało się przygotować plików zgłoszenia. Wybierz „Wstecz”, a potem „Dalej”, żeby spróbować jeszcze raz.";
  sprawdz("nieudana budowa ZIP-a: krok 6 z zip_blad, wysyłka i zapis nieaktywne, bez rozmiaru",
    (await krok()) === 6 && (await tekstEl("#zapis-powod")) === ZIP_BLAD && (await widoczny("#zapis-powod")) && !s6.aktywny && !s6.zapisz &&
    (await js("document.querySelector('#podglad-rozmiar').hidden")), JSON.stringify({ powod: await tekstEl("#zapis-powod"), s6 }));
  await js("DataView.prototype.setUint32 = window.__probaSetUint32");
  await wstecz();
  await dalej();
  s6 = await stan6();
  sprawdz("nieudana budowa ZIP-a: po powrocie na krok próba od nowa, ZIP gotowy, bez komunikatu",
    (await krok()) === 6 && (await tekstEl("#zapis-powod")) === "" && s6.aktywny && s6.zapisz, JSON.stringify({ powod: await tekstEl("#zapis-powod"), s6 }));

  // 5. Formularz na zwykłym ekranie: system opustów, cena dynamiczna, korekta, okres, magazyn.
  await szerokosc(1280);
  biezacaSzerokosc = 1280;
  await otworz();
  await ustawPliki([plikRok, plikStyczen]);
  await naKrok(2);
  await js(`(() => {
    const klik = (s) => document.querySelector(s).click();
    const wpisz = (s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); };
    klik('input[name="system_rozliczenia"][value="net_billing_rce"]');
    klik('input[name="sprzedawca"][value="tauron_sprzedaz"]');
    klik('input[name="rodzaj_ceny"][value="stala"]');
    klik('input[name="taryfa"][value="g13"]');
    wpisz('#p-cena-0', '0,60000'); wpisz('#p-cena-1', '0,70000'); wpisz('#p-cena-2', '0,40000');
    wpisz('#p-oplata_mocowa_zl_mies', '12,34');
    wpisz('#p-moc_pv_kwp', '7,2');
    klik('input[name="magazyn"][value="tak"]');
    wpisz('#p-magazyn_pojemnosc_kwh', '10');
  })()`);
  await wybierzZListy("2026-01");
  await poPrzeliczeniu();
  sprawdz("formularz: komplet pól, zapis możliwy", (await zapisMozliwy()) && (await js("document.querySelector('#faktura-brak').hidden")));
  await wpisz('[data-miesiac="magazyn_od"] [data-czesc="miesiac"]', "04");
  await spokoj();
  sprawdz("magazyn: sam miesiąc bez roku daje komunikat i blokuje zapis", (await tekstEl('[data-pole="magazyn_od"] .blad')) === "Wybierz miesiąc i rok albo zostaw oba pola puste." &&
    !(await zapisMozliwy()) && (await tekstEl("#zapis-powod")).includes("od kiedy działa magazyn"));
  await wpisz('[data-miesiac="magazyn_od"] [data-czesc="rok"]', "2022");
  await spokoj();
  const pojemnosc = () => js(`(() => { const u = document.querySelector('#pojemnosc-brak');
    return { widac: !u.hidden, tekst: u.textContent, klasa: u.className, pod: u.previousElementSibling?.id }; })()`);
  await wpisz("#p-magazyn_pojemnosc_kwh", "", "input");
  let poj = await pojemnosc();
  sprawdz("magazyn „tak” bez pojemności: uwaga instalacja_pojemnosc_brak pod polem, zapis możliwy",
    poj.widac && poj.klasa === "uwaga" && poj.pod === "p-magazyn_pojemnosc_kwh" && (await zapisPozaBrakami()) &&
    poj.tekst === "Pojemność magazynu nie jest obowiązkowa. Jeśli jej nie znasz, zostaw to pole puste.", JSON.stringify(poj));
  await klik('input[name="magazyn"][value="nie"]');
  sprawdz("magazyn „nie”: bez uwagi o pojemności", !(await pojemnosc()).widac);
  await klik('input[name="magazyn"][value="tak"]');
  await wpisz("#p-magazyn_pojemnosc_kwh", "10", "input");
  poj = await pojemnosc();
  sprawdz("po wpisaniu pojemności uwaga znika", !poj.widac && (await zapisPozaBrakami()), JSON.stringify(poj));

  await klik('input[name="system_rozliczenia"][value="opusty"]');
  let podgladTeraz = await fakturyWPodgladzie();
  sprawdz("opusty: pozostałe pola faktury schowane, tekst o opustach widoczny w kroku 2",
    !(await widoczny("#faktura-pola")) && !(await widoczny("#p-okres-lista")) && !(await widoczny('[data-miesiac="okres_miesiac"] select')) && (await tekstEl('[data-pole="system_rozliczenia"] .uwaga')).startsWith("W systemie opustów raport pokaże bilans energii w kWh"));
  sprawdz("opusty: w podglądzie faktury.json tylko operator i system, bez wcześniej wpisanych pól",
    podgladTeraz.includes('"operator_dystrybucyjny": "tauron_dystrybucja",\n    "system_rozliczenia": "opusty"\n  }') &&
    !podgladTeraz.includes('"sprzedawca"') && !podgladTeraz.includes('"oplata_mocowa_zl_mies"') && !podgladTeraz.includes("2026-01-01"), podgladTeraz);
  sprawdz("opusty: bez uwagi o brakujących polach, zapis możliwy", (await js("document.querySelector('#faktura-brak').hidden")) && (await zapisMozliwy()));
  await dalej();
  // Przy opustach kreator pomija krok 3: „Dalej” z kroku 2 prowadzi do kroku 4, a „Wstecz” z kroku 4 do kroku 2.
  sprawdz("opusty: „Dalej” z kroku 2 pomija krok 3 i prowadzi do kroku 4 (napis „Krok 4 z 6”, cztery odcinki paska)",
    (await stanKreatora()).krok === 4 && (await stanKreatora()).napis === "Krok 4 z 6" && (await stanKreatora()).pasek === 4);
  await wstecz();
  sprawdz("opusty: „Wstecz” z kroku 4 prowadzi do kroku 2", (await krok()) === 2);
  await klik('input[name="system_rozliczenia"][value="net_billing_rce"]');
  podgladTeraz = await fakturyWPodgladzie();
  sprawdz("po powrocie z opustów wpisane wartości wracają na stronę i do podglądu",
    (await widoczny("#p-okres-lista")) && (await wartoscListy()) === "2026-01" &&
    podgladTeraz.includes('"okres_od": "2026-01-01"') && podgladTeraz.includes('"sprzedawca": "tauron_sprzedaz"') && podgladTeraz.includes('"oplata_mocowa_zl_mies": "12.34"'));

  await naKrok(3);
  const kilkaPrzed = await widoczny('[data-tekst="faktura_cena_kilka"]');
  await klik('input[name="rodzaj_ceny"][value="dynamiczna"]');
  sprawdz("cena dynamiczna: zdanie faktura_cena_kilka (o kilku cenach) jest przy cenie stałej, przy dynamicznej znika", kilkaPrzed && !(await widoczny('[data-tekst="faktura_cena_kilka"]')));
  const dyn = await js(`(() => ({
    tryb: document.querySelector('#cena-tryb').hidden,
    pola: document.querySelectorAll('#cena-pola input').length,
    etykieta: [...document.querySelectorAll('[data-pole="cena_energii_netto_zl_kwh"] legend span:not(.nr)')].filter(s => !s.hidden).map(s => s.textContent).join("|"),
    aria: document.querySelector('#p-cena')?.getAttribute('aria-label'),
  }))()`);
  sprawdz("cena dynamiczna: jedno pole, bez wyboru stref, własna etykieta",
    dyn.tryb && dyn.pola === 1 && dyn.etykieta === "Średnia cena energii z faktury, netto, zł/kWh" && dyn.aria === dyn.etykieta, JSON.stringify(dyn));
  await wpisz("#p-cena", "2,10", "input");
  sprawdz("cena dynamiczna 2,10: w przedziale od -2 do 3, bez uwagi o nietypowej cenie, zapis możliwy",
    !(await widoczny("#faktura-cena-nietypowa")) && (await zapisPozaBrakami()) && (await tekstEl("#podglad")).includes('"cena_energii_netto_zl_kwh": "2.10"'));
  await wpisz("#p-cena", "3,50", "input");
  sprawdz("cena dynamiczna 3,50: uwaga o nietypowej cenie, zapis możliwy",
    (await widoczny("#faktura-cena-nietypowa")) && (await zapisPozaBrakami()) && (await tekstEl("#podglad")).includes('"cena_energii_netto_zl_kwh": "3.50"'));
  await wpisz("#p-cena", "-2,5", "input");
  sprawdz("cena dynamiczna -2,5: uwaga o nietypowej cenie, zapis możliwy",
    (await widoczny("#faktura-cena-nietypowa")) && (await zapisPozaBrakami()) && (await tekstEl("#podglad")).includes('"cena_energii_netto_zl_kwh": "-2.50"'));
  await klik('input[name="rodzaj_ceny"][value="stala"]');
  sprawdz("powrót do ceny stałej: ceny w strefach wracają", JSON.stringify(await js("[...document.querySelectorAll('#cena-pola input')].map(e => e.value)")) === JSON.stringify(["0,60000", "0,70000", "0,40000"]) && !(await widoczny("#faktura-cena-nietypowa")));

  await naKrok(2);
  await klik("#p-korekta");
  sprawdz("korekta: pole wyboru, podpowiedź i „korekta” w faktury.json", (await widoczny("#korekta-podpowiedz")) && (await tekstEl("#podglad")).includes('"rodzaj_faktury": "korekta"'));
  await klik("#p-korekta");
  const bladMiesiaca = () => tekstEl('[data-pole="okres_miesiac"] > .blad');
  await wybierzMiesiac("02", "");
  await spokoj();
  sprawdz("„inny miesiąc”, sam miesiąc bez roku: instalacja_miesiac_niepelny i blokada zapisu",
    (await bladMiesiaca()) === "Wybierz miesiąc i rok albo zostaw oba pola puste." && !(await zapisMozliwy()) &&
    (await tekstEl("#zapis-powod")) === "Zanim zapiszesz plik ZIP, popraw albo wyczyść te pola: miesiąc faktury.");
  await dalej();
  sprawdz("„inny miesiąc”, sam miesiąc bez roku i „Dalej”: krok 2 zostaje, fokus na liście miesiąca z dwóch list",
    (await krok()) === 2 && (await stanKreatora()).komunikat === "Popraw zaznaczone pole, aby przejść dalej: miesiąc faktury." &&
    (await js("document.activeElement === document.querySelector('[data-miesiac=\"okres_miesiac\"] [data-czesc=\"miesiac\"]')")));
  await wybierzMiesiac("02", "2024");
  await spokoj();
  sprawdz("„inny miesiąc”, luty 2024: okres do 2024-02-29, bez błędu, uwaga o okresie spoza danych z plików",
    (await fakturyWPodgladzie()).includes('"okres_od": "2024-02-01",\n    "okres_do": "2024-02-29",') && (await bladMiesiaca()) === "" && (await widoczny("#faktura-poza-zakresem")));
  await wybierzMiesiac("01", "2026");
  await spokoj();
  await klik("#p-okres-inny");
  sprawdz("„inny okres” po styczniu 2026 z dwóch list: daty 2026-01-01 i 2026-01-31 zamiast list, okres w faktury.json ten sam",
    (await widoczny("#p-okres_od")) && (await widoczny("#p-okres_do")) && !(await widoczny('[data-pole="okres_miesiac"]')) &&
    (await js("document.querySelector('#p-okres_od').value + '/' + document.querySelector('#p-okres_do').value")) === "2026-01-01/2026-01-31" &&
    (await fakturyWPodgladzie()).includes('"okres_od": "2026-01-01",\n    "okres_do": "2026-01-31",'));
  // Pola dat przyjmują lata z zakresu narzędzia: poza nim przeglądarka zgłasza rangeUnderflow albo
  // rangeOverflow. Wartości wpisane w pola wracają po sprawdzeniu (bez zdarzeń, strona ich nie widzi).
  const zakresDat = await js(`(() => { const pola = ['#p-okres_od', '#p-okres_do'].map((s) => document.querySelector(s)); const stare = pola.map((p) => p.value);
    const ocena = (v) => pola.map((p) => { p.value = v; return [p.validity.rangeUnderflow, p.validity.rangeOverflow].map(Number).join(''); }).join('/');
    const wynik = [${JSON.stringify(`${ROK_MIN - 1}-12-31`)}, ${JSON.stringify(`${ROK_MIN}-01-01`)}, ${JSON.stringify(`${ROK_MAKS}-12-31`)}, ${JSON.stringify(`${ROK_MAKS + 1}-01-01`)}].map(ocena);
    pola.forEach((p, i) => { p.value = stare[i]; }); return wynik; })()`);
  sprawdz("pola dat okresu: rok przed zakresem i po zakresie narzędzia to błąd pola, granice zakresu przechodzą",
    JSON.stringify(zakresDat) === JSON.stringify(["10/10", "00/00", "00/00", "01/01"]), JSON.stringify(zakresDat));
  await wpisz("#p-okres_do", "2099-12-31");
  await spokoj();
  sprawdz("okres z przyszłości: błąd przy polu i blokada zapisu",
    (await tekstEl('[data-pole="okres_do"] .blad')).startsWith("Koniec okresu jest późniejszy niż dzisiejsza data.") && !(await zapisMozliwy()));
  await dalej();
  sprawdz("okres z przyszłości i „Dalej”: krok 2 zostaje, komunikat z nazwą „koniec okresu”, fokus na polu daty",
    (await krok()) === 2 && (await stanKreatora()).komunikat === "Popraw zaznaczone pole, aby przejść dalej: koniec okresu." && (await js("document.activeElement?.id")) === "p-okres_do");
  await wpisz("#p-okres_do", "2026-01-31");
  await wpisz("#p-okres_od", "2025-10-01");
  await spokoj();
  sprawdz("okres od października do stycznia: jedna uwaga o okresie, zapis możliwy", (await widoczny("#faktura-okres-inny")) !== (await widoczny("#faktura-poza-zakresem")) && (await zapisPozaBrakami()));
  await klik("#p-okres-inny");
  sprawdz("odznaczenie „inny okres” wraca do wybranego miesiąca, bez uwagi o długim okresie",
    (await widoczny('[data-pole="okres_miesiac"]')) && !(await widoczny("#okres-daty")) && (await wartoscListy()) === "inny" && (await wartosciMiesiaca()) === "01/2026" &&
    !(await widoczny("#faktura-okres-inny")));
  await klik("#p-okres-inny");
  sprawdz("ponowne zaznaczenie: wpisane daty zostały", (await js("document.querySelector('#p-okres_od').value + '/' + document.querySelector('#p-okres_do').value")) === "2025-10-01/2026-01-31");
  await klik("#p-okres-inny");

  // 6. Blokada bezpiecznika w pliku: „Dalej” w kroku 1 zatrzymane komunikatem blokady.
  await naKrok(1);
  await ustawPliki([plikZly]);
  sprawdz("plik z PPE w kolumnie strefy odrzucony", (await js("document.querySelectorAll('.plik')[2].textContent")).includes("nadal jest coś, co wygląda na numer"));
  sprawdz("blokada zapisu", !(await zapisMozliwy()) && (await tekstEl("#zapis-powod")).startsWith("Narzędzie nie utworzy pliku ZIP"));
  await dalej();
  let st = await stanKreatora();
  sprawdz("blokada pliku i „Dalej”: krok 1 zostaje z dotychczasowym komunikatem blokady", st.krok === 1 && typeof st.komunikat === "string" && st.komunikat.includes("nadal jest coś, co wygląda na numer") && st.fokus === "komunikat", JSON.stringify(st));
  await js("document.querySelectorAll('.plik')[2].querySelector('button').click()");
  await poOdczycie();
  sprawdz("po usunięciu pliku zapis znów możliwy, komunikat kreatora znika", (await zapisPozaBrakami()) && (await stanKreatora()).komunikat === false);
  await ustawPliki([plikInnyPunkt]);
  await dalej();
  st = await stanKreatora();
  sprawdz("różne punkty poboru i „Dalej”: krok 1 zostaje z komunikatem blad_rozne_ppe", st.krok === 1 && st.komunikat === "Te pliki pochodzą z różnych punktów poboru. Do jednego zgłoszenia dodaj pliki tylko z jednego punktu.", JSON.stringify(st));

  // 6b. Lista plików, duplikat, pliki bez numerów, podpowiedzi i uwagi pól.
  const plakietkiTeraz = () => js("[...document.querySelectorAll('.plakietka')].map(e => e.textContent)");
  const tekstPliku = (i) => js(`document.querySelectorAll('.plik')[${i}]?.textContent ?? ""`);
  await otworz();
  // Liczy odczyty plików przez stronę: pliki spoza pierwszych dwunastu nie mogą trafić do pamięci.
  await js("window.__odczyty = 0; const odczyt = File.prototype.arrayBuffer; File.prototype.arrayBuffer = function () { window.__odczyty++; return odczyt.call(this); };");
  await ustawPliki(plikiDni);
  const odczytanePliki = await js("window.__odczyty");
  const dwanascie = await plakietkiTeraz();
  sprawdz("14 plików: 12 przyjętych, 13. i 14. odrzucone", dwanascie.length === 14 && dwanascie.slice(0, 12).every((p) => p === "Przyjęty") && dwanascie.slice(12).every((p) => p === "Odrzucony"), dwanascie.join(", "));
  sprawdz("13. plik z komunikatem o limicie 12 plików", (await tekstPliku(12)).includes("Do jednego zgłoszenia możesz dodać najwyżej 12 plików."));
  sprawdz("14 plików: strona odczytała tylko pierwsze 12, pozostałe nie trafiły do pamięci", odczytanePliki === 12, String(odczytanePliki));
  await js("document.querySelectorAll('.plik')[0].querySelector('button').click()");
  await poOdczycie();
  const poUsunieciu = await plakietkiTeraz();
  sprawdz("po usunięciu pliku z pierwszych dwunastu następny jest czytany", poUsunieciu.length === 13 && poUsunieciu.slice(0, 12).every((p) => p === "Przyjęty") && poUsunieciu[12] === "Odrzucony", poUsunieciu.join(", "));

  // Odczyt pliku w toku. Na liście jest już 13 plików, więc ten plik jest czternasty, poza pierwszymi
  // dwunastoma: strona go nie czyta. Sprawdzany jest więc stan blokady, który strona ustawia przed
  // odczytem (w tym samym zadaniu co zmiana pola wyboru), nie sam odczyt: pole wyboru, przyciski
  // „Usuń” i „Dalej” nieaktywne, etykieta „Dodaj plik” wygląda na nieaktywną; po chwili wszystko wraca.
  const odczyt = await js(`(async () => {
    const wejscie = document.querySelector('#wybor-plikow'), dalej = document.querySelector('#kreator-dalej'), etykieta = document.querySelector('label[for="wybor-plikow"]');
    const stan = () => ({ wejscie: wejscie.disabled, dalej: dalej.disabled, usun: [...document.querySelectorAll('#lista-plikow button')].every((b) => b.disabled), kursor: getComputedStyle(etykieta).cursor });
    const przed = stan();
    const lista = new DataTransfer();
    lista.items.add(new File(['x'], 'odczyt.csv', { type: 'text/csv' }));
    wejscie.files = lista.files;
    wejscie.dispatchEvent(new Event('change', { bubbles: true }));
    const w = stan();
    await new Promise((ok) => { const koniec = performance.now() + 40000; const pytaj = () => { if (!document.querySelector('#wybor-plikow').disabled || performance.now() > koniec) ok(); else (window.__probaSetTimeout ?? setTimeout)(pytaj, 20); }; pytaj(); });
    return { przed, w, po: stan() };
  })()`);
  sprawdz("odczyt pliku w toku: pole wyboru plików nieaktywne, po odczycie znów aktywne", !odczyt.przed.wejscie && odczyt.w.wejscie && !odczyt.po.wejscie, JSON.stringify(odczyt));
  sprawdz("odczyt pliku w toku: przyciski „Usuń” nieaktywne, po odczycie znów aktywne", !odczyt.przed.usun && odczyt.w.usun && !odczyt.po.usun, JSON.stringify(odczyt));
  sprawdz("odczyt pliku w toku: „Dalej” nieaktywne, po odczycie znów aktywne", !odczyt.przed.dalej && odczyt.w.dalej && !odczyt.po.dalej, JSON.stringify(odczyt));
  sprawdz("odczyt pliku w toku: etykieta „Dodaj plik” wygląda na nieaktywną (kursor), po odczycie znów jak aktywna",
    odczyt.przed.kursor !== "not-allowed" && odczyt.w.kursor === "not-allowed" && odczyt.po.kursor !== "not-allowed", JSON.stringify(odczyt));

  await otworz();
  await ustawPliki([plikStyczen, plikKopia]);
  sprawdz("ten sam plik drugi raz: blad_duplikat", (await tekstPliku(1)).includes("Taki sam plik jest już na liście") && (await plakietkiTeraz())[0] === "Przyjęty");
  await ustawPliki([plikBezNumerow]);
  sprawdz("dwa pliki, jeden bez numerów: uwaga bez numerów", (await tekstEl("#zakres")).includes("Co najmniej jeden plik nie ma już numeru punktu poboru"));

  await otworz();
  await ustawPliki([plikMarzec]);
  sprawdz("plik z samą godziną 03:00 z doby zmiany czasu przyjęty", (await plakietkiTeraz())[0] === "Przyjęty");
  await js(`(() => { const z = document.querySelector('[data-zmiana="0"]'); z.querySelector('input[type="checkbox"]').click(); })()`);
  await wpisz('[data-zmiana="0"] [data-czesc="miesiac"]', "11");
  await wpisz('[data-zmiana="0"] [data-czesc="rok"]', "2024");
  await spokoj();
  // Plik z jedną godziną nie ma pełnego miesiąca, więc zapisu nie ma, a powodem jest zakres_brak; zmiana pola strony nie psuje.
  sprawdz("po zmianie pola strona dalej działa (zapis wstrzymany powodem zakres_brak, bo plik nie ma pełnego miesiąca)", (await tekstEl("#zapis-powod")) === TEKST.zakres_brak, await tekstEl("#zapis-powod"));

  await otworz();
  await ustawPliki([plikStyczen]);
  await js(`(() => { const z = document.querySelector('[data-zmiana="0"]'); z.querySelector('input[type="checkbox"]').click(); })()`);
  await wpisz('[data-zmiana="0"] [data-czesc="miesiac"]', "11");
  await wpisz('[data-zmiana="0"] [data-czesc="rok"]', "2024");
  await spokoj();
  const uwagaZmiany = await js(`(() => { const z = document.querySelector('[data-zmiana="0"]'); const u = z.querySelector('.uwaga'), b = z.querySelector(':scope > .blad');
    return { uwaga: !u.hidden && u.textContent, blad: !b.hidden, klasa: u.className }; })()`);
  sprawdz("miesiąc zmiany spoza zakresu: styl uwagi, bez błędu, zapis możliwy", typeof uwagaZmiany.uwaga === "string" && uwagaZmiany.uwaga.startsWith("Ten miesiąc nie mieści się") && !uwagaZmiany.blad && (await zapisPozaBrakami()), JSON.stringify(uwagaZmiany));
  await js(`document.querySelector('input[name="taryfa"][value="g12"]').click()`);
  await spokoj();
  sprawdz("G12: bez podpowiedzi o kolejności stref", await js("document.querySelector('#strefy-kolejnosc').hidden"));
  await js(`(() => { document.querySelector('input[name="taryfa"][value="inna"]').click(); document.querySelector('input[name="cena_tryb"][value="strefy"]').click(); })()`);
  await spokoj();
  sprawdz("taryfa inna, osobna cena w każdej strefie: podpowiedź o kolejności stref", !(await js("document.querySelector('#strefy-kolejnosc').hidden")));
  const podpowiedziNazw = await js(`Object.fromEntries(["sprzedawca_nazwa", "taryfa_nazwa", "oplaty_stale_inne"].map((p) => { const e = document.querySelector('[data-pole="' + p + '"] > .podpowiedz'); return [p, Boolean(e) && !e.hidden && e.textContent.startsWith("Wpisz tylko nazwę z faktury")]; }))`);
  sprawdz("podpowiedź przy każdym polu na nazwę (sprzedawca, taryfa, opłaty stałe): stale w polu, nie schowana", Object.values(podpowiedziNazw).every(Boolean), JSON.stringify(podpowiedziNazw));
  await wpisz("#p-taryfa_nazwa", "Taryfa PPE", "input");
  const POLA = "W polach wpisanych ręcznie jest coś";
  sprawdz("słowo PPE w polu: komunikat w kroku 6 przy zapisie i wysyłce, nie pod listą plików",
    (await tekstEl("#zapis-powod")).startsWith(POLA) && !(await js("document.querySelector('#zapis-powod').hidden")) &&
    !(await tekstEl("#blokady")).includes(POLA) && !(await zapisMozliwy()));
  const BLOKADA_POL = "W polach wpisanych ręcznie jest coś, co wygląda na numer albo adres e-mail. Narzędzie nie utworzy pliku ZIP. Sprawdź te pola i popraw je.";
  const doKroku6 = await naKrok(6);
  st = await stanKreatora();
  sprawdz("słowo PPE w nazwie taryfy i „Dalej”: zatrzymanie w kroku 3, blad_bezpiecznik_formularz w komunikacie kroku, fokus na polu",
    !doKroku6 && st.krok === 3 && st.komunikat === BLOKADA_POL && st.fokus === "p-taryfa_nazwa", JSON.stringify(st));
  await ustawPliki([plikInnyPunkt]);
  sprawdz("blokada z plików i z pól naraz: pliki w #blokady, pola w kroku 6",
    (await tekstEl("#blokady")).includes("różnych punktów poboru") && !(await tekstEl("#blokady")).includes(POLA) &&
    (await tekstEl("#zapis-powod")).startsWith(POLA));
  await js("document.querySelectorAll('.plik')[1].querySelector('button').click()");
  await poOdczycie();
  await wpisz("#p-taryfa_nazwa", "Taryfa X", "input");
  sprawdz("po poprawie pola blokada znika, także komunikat kroku", !(await tekstEl("#zapis-powod")).includes(POLA) && (await zapisPozaBrakami()) && (await stanKreatora()).komunikat === false);
  // Pole w zwiniętych opłatach stałych, w drugim wierszu: „Dalej” rozwija opłaty i daje fokus
  // nazwie.
  await js("document.querySelector('details.oplaty').open = false; document.querySelector('#dodaj-oplate').click();");
  await js(`(() => { const wpisz = (s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); };
    wpisz('#p-oplata-1-nazwa', 'Opłata PPE'); wpisz('#p-oplata-1-kwota', '1,00'); })()`);
  await poPrzeliczeniu();
  await dalej();
  st = await stanKreatora();
  sprawdz("słowo PPE w nazwie opłaty w drugim wierszu i „Dalej”: krok 3 zostaje, opłaty rozwinięte, fokus na nazwie opłaty",
    st.krok === 3 && st.komunikat === BLOKADA_POL && st.fokus === "p-oplata-1-nazwa" && (await js("document.querySelector('details.oplaty').open")), JSON.stringify(st));
  await js(`(() => { const wpisz = (s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); };
    wpisz('#p-oplata-1-nazwa', ''); wpisz('#p-oplata-1-kwota', ''); })()`);
  await poPrzeliczeniu();
  sprawdz("po wyczyszczeniu nazwy opłaty blokada i komunikat kroku znikają", (await zapisPozaBrakami()) && (await stanKreatora()).komunikat === false);
  await ustawPliki([plikInnyPunkt]);
  sprawdz("sama blokada z plików: ogólny powód w kroku 6", (await tekstEl("#zapis-powod")) === "Narzędzie nie utworzy pliku ZIP, dopóki nie zniknie problem opisany wyżej.");

  // 6c. Zmiany z wersji 0.1.4, na świeżo otwartej stronie z plikiem stycznia. Wywoływane w obu
  // wariantach: zwykły ekran z kursorem i telefon z ekranem dotykowym.
  const proba014 = async (wariant, px) => {
    const w = (opis) => `${wariant}: ${opis}`;
    await otworz();
    await ustawPliki([plikStyczen]);
    await naKrok(2);
    // Tryb Taurona, sprzedawca jeszcze niewybrany: rysunek, numery pól, wstęp faktury i pomoc o systemie z odsyłaczem do rysunku.
    const bezWyboru = await js(`({ wybor: document.querySelector('input[name="sprzedawca"]:checked')?.value ?? '', numery: [...document.querySelectorAll('.nr')].some((e) => !e.hidden),
      wstep: document.querySelector('#krok-faktura [data-tekst="faktura_wstep"]').textContent, system: document.querySelector('#krok-faktura [data-tekst="pomoc_system"]').textContent })`);
    sprawdz(w("tryb Taurona, bez wybranego sprzedawcy: rysunek i numery pól widoczne, faktura_wstep i pomoc_system z odsyłaczem do rysunku"),
      bezWyboru.wybor === "" && (await widoczny("#krok-faktura details.rysunek-pokaz")) && bezWyboru.numery && bezWyboru.wstep === TEKST.faktura_wstep && bezWyboru.system === TEKST.pomoc_system, JSON.stringify(bezWyboru));
    const pola2 = await js("[...document.querySelectorAll('#krok-faktura [data-pole]')].map(e => e.dataset.pole)");
    const pola3 = await js("[...document.querySelectorAll('#krok-cena [data-pole]')].map(e => e.dataset.pole)");
    sprawdz(w("kolejność pytań: krok 2 (system, sprzedawca, miesiąc, korekta), krok 3 (rodzaj ceny, rodzaj umowy, taryfa, cena, opłaty)"),
      JSON.stringify(pola2) === JSON.stringify(["system_rozliczenia", "sprzedawca", "sprzedawca_nazwa", "okres_miesiac", "okres_od", "okres_do", "rodzaj_faktury"]) &&
      JSON.stringify(pola3) === JSON.stringify(["rodzaj_ceny", "rodzaj_umowy", "taryfa", "taryfa_nazwa", "cena_energii_netto_zl_kwh", "oplata_mocowa_zl_mies", "oplata_abonamentowa_zl_mies", "oplata_stala_sieciowa_zl_mies", "oplata_przejsciowa_zl_mies", "oplaty_stale_inne"]),
      JSON.stringify([pola2, pola3]));

    // Sprzedawca z listy wpisany jako „inny” (krok 2).
    await klik('input[name="sprzedawca"][value="inny"]');
    const naLiscie = () => js(`(() => { const u = document.querySelector('#sprzedawca-na-liscie'); return !u.hidden && u.getClientRects().length > 0 && u.className === 'uwaga' && u.textContent; })()`);
    await wpisz("#p-sprzedawca_nazwa", "Tauron Sprzedaż", "input");
    sprawdz(w("„inny” + „Tauron Sprzedaż”: uwaga sprzedawca_na_liscie pod polem, zapis możliwy"),
      (await naLiscie()) === "Ten sprzedawca jest na liście powyżej. Możesz go tam wybrać albo zostawić swój wpis." && (await zapisPozaBrakami()) &&
      (await tekstEl("#podglad")).includes('"sprzedawca_nazwa": "Tauron Sprzedaż"'), String(await naLiscie()));
    await wpisz("#p-sprzedawca_nazwa", "Moja spółdzielnia", "input");
    sprawdz(w("„inny” + „Moja spółdzielnia”: bez uwagi"), (await naLiscie()) === false);
    await klik('input[name="sprzedawca"][value="tauron_sprzedaz"]');
    sprawdz(w("inny sprzedawca z listy: uwaga znika"), (await naLiscie()) === false);

    // „Inny okres” wpisuje daty z wybranego miesiąca (z listy z pliku albo z dwóch list); wpisanych
    // dat nie nadpisuje.
    await wybierzZListy("2026-01");
    await spokoj();
    await klik("#p-okres-inny");
    const daty = () => js("document.querySelector('#p-okres_od').value + '/' + document.querySelector('#p-okres_do').value");
    sprawdz(w("„inny okres” po styczniu 2026 z listy: daty 2026-01-01 i 2026-01-31"), (await daty()) === "2026-01-01/2026-01-31", await daty());
    await wpisz("#p-okres_od", "2026-01-05");
    await klik("#p-okres-inny");
    await wybierzMiesiac("03", "2025");
    await spokoj();
    await klik("#p-okres-inny");
    sprawdz(w("ponowne zaznaczenie po zmianie miesiąca: wpisane daty zostają"), (await daty()) === "2026-01-05/2026-01-31", await daty());

    // Dalsze sprawdzenia wybierają grupy G11 i G12 niezależnie od etykiet w pliku: plik bez pełnego miesiąca.
    await otworz();
    await ustawPliki([plikStyczenMieszany]);
    grupaDomyslna = "g12";
    await naKrok(2);

    // Opusty chowają pola w krokach 2 i 3. Przy jednym pełnym miesiącu „Dalej” w kroku 2 by stało (probaBezRaportu), więc
    // sprawdzenia idą na pliku z 12 miesiącami, a po nich wraca plik z jednym miesiącem.
    await klik('input[name="system_rozliczenia"][value="opusty"]');
    await zamienPliki([plikRok]);
    sprawdz(w("opusty: pola kroku 2 schowane, tekst o opustach przy systemie rozliczenia"), !(await widoczny("#faktura-pola")) && (await widoczny('[data-pole="system_rozliczenia"] .uwaga')));
    await dalej();
    sprawdz(w("opusty: krok 3 jest pomijany („Dalej” z kroku 2 prowadzi do kroku 4), zdanie o opustach tylko w kroku 2"), (await krok()) === 4 &&
      (await js("document.querySelectorAll('[data-tekst=\"faktura_opusty\"]').length")) === 1 && !(await js("Boolean(document.querySelector('#krok-cena [data-tekst=\"faktura_opusty\"]'))")), JSON.stringify(await stanKreatora()));
    await wstecz();
    await klik('input[name="system_rozliczenia"][value="net_billing_rce"]');
    await zamienPliki([plikStyczenMieszany]);
    await naKrok(3);

    // Zdanie pod grupą taryfową i nazwa pola (krok 3). Nazwa to widoczne elementy legendy poza numerem (schowany element
    // nie wchodzi do nazwy pola dla czytnika ekranu); przy cenie dynamicznej zdania pod grupą nie ma.
    const zdanieTaryfy = () => js(`[...document.querySelectorAll('[data-pole="taryfa"] .podpowiedz')].filter(p => !p.hidden && p.getClientRects().length > 0).map(p => p.textContent)`);
    const nazwaPolaTaryfy = () => js(`[...document.querySelectorAll('[data-pole="taryfa"] > legend > span:not(.nr)')].filter(e => !e.hidden && e.getClientRects().length > 0).map(e => e.textContent).join('|')`);
    const STALA = "Przy cenie stałej strefy grupy taryfowej dotyczą opłat za dystrybucję, a często też ceny energii.";
    sprawdz(w("bez rodzaju ceny bez zdania przy grupie taryfowej, nazwa pola faktura_taryfa"), (await zdanieTaryfy()).length === 0 && (await nazwaPolaTaryfy()) === TEKST.faktura_taryfa, await nazwaPolaTaryfy());
    await klik('input[name="rodzaj_ceny"][value="stala"]');
    sprawdz(w("cena stała: zdanie taryfa_przy_stalej, nazwa pola faktura_taryfa"), JSON.stringify(await zdanieTaryfy()) === JSON.stringify([STALA]) && (await nazwaPolaTaryfy()) === TEKST.faktura_taryfa, JSON.stringify(await zdanieTaryfy()));
    await klik('input[name="rodzaj_ceny"][value="dynamiczna"]');
    sprawdz(w("cena dynamiczna: nazwa pola faktura_taryfa_dynamiczna, bez zdania pod grupą"), (await nazwaPolaTaryfy()) === TEKST.faktura_taryfa_dynamiczna && (await zdanieTaryfy()).length === 0, await nazwaPolaTaryfy());
    await klik('input[name="rodzaj_ceny"][value="stala"]');
    sprawdz(w("z powrotem na cenę stałą: nazwa pola faktura_taryfa, zdanie taryfa_przy_stalej"), (await nazwaPolaTaryfy()) === TEKST.faktura_taryfa && JSON.stringify(await zdanieTaryfy()) === JSON.stringify([STALA]), await nazwaPolaTaryfy());
    await klik('input[name="rodzaj_ceny"][value="dynamiczna"]');
    await klik('input[name="rodzaj_ceny"][value="stala"]');
    sprawdz(w("cena dynamiczna i znów stała: nazwa pola faktura_taryfa"), (await nazwaPolaTaryfy()) === TEKST.faktura_taryfa, await nazwaPolaTaryfy());
    await klik('input[name="taryfa"][value="g12"]');

    // Pstryk (krok 2) przy pierwszym wyborze ustawia cenę dynamiczną; po powrocie do innego sprzedawcy wraca jego odpowiedź.
    const cenaStan = () => js(`({ rodzaj: document.querySelector('input[name="rodzaj_ceny"]:checked')?.value ?? '', pola: document.querySelectorAll('#cena-pola input').length,
      tryb: !document.querySelector('#cena-tryb').hidden })`);
    sprawdz(w("przed Pstrykiem: cena stała, G12 z dwoma polami stref, bez wyboru"), JSON.stringify(await cenaStan()) === JSON.stringify({ rodzaj: "stala", pola: 2, tryb: false }), JSON.stringify(await cenaStan()));
    await klik('input[name="sprzedawca"][value="pstryk"]');
    sprawdz(w("Pstryk: zaznaczona cena dynamiczna, jedno pole ceny bez wyboru stref, pod grupą tylko podpowiedź Pstryka, nazwa pola dla ceny dynamicznej"),
      JSON.stringify(await cenaStan()) === JSON.stringify({ rodzaj: "dynamiczna", pola: 1, tryb: false }) && JSON.stringify(await zdanieTaryfy()) === JSON.stringify([TEKST.pstryk_taryfa]) && (await nazwaPolaTaryfy()) === TEKST.faktura_taryfa_dynamiczna, JSON.stringify(await zdanieTaryfy()));
    await klik('input[name="sprzedawca"][value="tauron_sprzedaz"]');
    sprawdz(w("zmiana sprzedawcy z Pstryka: wraca poprzednia odpowiedź (cena stała z dwoma polami stref)"), (await cenaStan()).rodzaj === "stala" && (await cenaStan()).pola === 2, JSON.stringify(await cenaStan()));
    await klik('input[name="rodzaj_ceny"][value="dynamiczna"]');
    await klik('input[name="rodzaj_ceny"][value="stala"]');
    sprawdz(w("cenę dynamiczną da się zmienić na stałą"), (await cenaStan()).rodzaj === "stala" && (await cenaStan()).pola === 2);

    // Uwaga pstryk_cena_stala (pod pytaniem o rodzaj ceny): tylko przy Pstryku z ceną stałą; niczego nie zatrzymuje.
    const SEL_UWAGA_PSTRYKA = '[data-pole="rodzaj_ceny"] [data-tekst="pstryk_cena_stala"]';
    const uwagaPstryka = () => widoczny(SEL_UWAGA_PSTRYKA);
    sprawdz(w("uwaga Pstryka: schowana przy Taurona Sprzedaży z ceną stałą"), !(await uwagaPstryka()));
    await klik('input[name="sprzedawca"][value="pge_obrot"]');
    sprawdz(w("uwaga Pstryka: schowana przy PGE Obrocie z ceną stałą"), (await cenaStan()).rodzaj === "stala" && !(await uwagaPstryka()));
    await klik('input[name="sprzedawca"][value="pstryk"]');
    sprawdz(w("uwaga Pstryka: wybór Pstryka ustawia cenę dynamiczną, uwaga schowana"), (await cenaStan()).rodzaj === "dynamiczna" && !(await uwagaPstryka()));
    await klik('input[name="rodzaj_ceny"][value="stala"]');
    sprawdz(w("uwaga Pstryka: po przełączeniu na cenę stałą widoczna, z tekstem pstryk_cena_stala i klasą uwaga, pod opcjami pytania o rodzaj ceny"),
      (await uwagaPstryka()) && (await tekstEl(SEL_UWAGA_PSTRYKA)) === TEKST.pstryk_cena_stala &&
      (await js(`(() => { const u = document.querySelector(${JSON.stringify(SEL_UWAGA_PSTRYKA)}); const o = document.querySelector('[data-pole="rodzaj_ceny"] .opcje');
        return u.classList.contains("uwaga") && !u.classList.contains("blad") && Boolean(o.compareDocumentPosition(u) & Node.DOCUMENT_POSITION_FOLLOWING); })()`)));
    // Krok 3 bez braków z faktury (bez nich „Dalej” stoi niezależnie od uwagi).
    await uzupelnijBraki([3]);
    const krokPrzed = await krok();
    await dalej();
    const poDalej = await krok();
    sprawdz(w("uwaga Pstryka widoczna: „Dalej” przechodzi do następnego kroku"), krokPrzed === 3 && poDalej === 4, `${krokPrzed} -> ${poDalej}`);
    await wstecz();
    sprawdz(w("uwaga Pstryka widoczna: po powrocie do kroku 3 nadal widoczna"), (await krok()) === 3 && (await uwagaPstryka()));
    await klik('input[name="rodzaj_ceny"][value="dynamiczna"]');
    sprawdz(w("uwaga Pstryka: przy cenie dynamicznej znów schowana"), !(await uwagaPstryka()));
    await klik('input[name="rodzaj_ceny"][value="stala"]');
    await klik('input[name="sprzedawca"][value="tauron_sprzedaz"]');
    sprawdz(w("uwaga Pstryka: po zmianie sprzedawcy na Taurona Sprzedaż schowana mimo ceny stałej"), (await cenaStan()).rodzaj === "stala" && !(await uwagaPstryka()));

    // Pstryk (wersja 0.3.3): rysunek faktury Taurona i numery pól schowane, podpowiedzi Pstryka widoczne w obu krokach;
    // po powrocie do Taurona rysunek, numery pól i brzmienia z odsyłaczem do rysunku wracają.
    await js("document.querySelector('details.oplaty').open = true");
    // Podpowiedzi sprzedawców (Pstryk, PGE Obrót, Enea) w krokach 2 i 3; każda widoczna tylko przy swoim sprzedawcy.
    const PODPOWIEDZI_SPRZEDAWCOW = {
      pstryk: { 2: ["pstryk_faktura", "pstryk_system"], 3: ["pstryk_taryfa", "pstryk_cena", "pstryk_oplaty"] },
      pge_obrot: { 2: ["pge_faktura"], 3: ["pge_taryfa", "pge_cena", "pge_oplaty"] },
      enea: { 2: ["enea_faktura"], 3: ["enea_taryfa", "enea_cena", "enea_oplaty"] },
    };
    const widokKroku = async (n) => {
      await naKrok(n);
      const kluczPomocy = n === 2 ? "pomoc_okres" : "pomoc_taryfa";
      const podpowiedzi = {};
      for (const klucze of Object.values(PODPOWIEDZI_SPRZEDAWCOW)) {
        for (const k of klucze[n]) podpowiedzi[k] = { widoczna: await widoczny(`[data-tekst="${k}"]`), tekst: await tekstEl(`[data-tekst="${k}"]`) };
      }
      return {
        rysunek: await widoczny(n === 2 ? "#krok-faktura details.rysunek-pokaz" : "#krok-cena details.rysunek-pokaz"),
        numeryWidoczne: await js("[...document.querySelectorAll('.nr')].some((e) => !e.hidden)"),
        pomoc: await tekstEl(`[data-tekst="${kluczPomocy}"]`),
        // Wstęp faktury i pomoc o systemie rozliczenia stoją tylko w kroku 2.
        wstep: n === 2 ? await tekstEl('#krok-faktura [data-tekst="faktura_wstep"]') : null,
        system: n === 2 ? await tekstEl('#krok-faktura [data-tekst="pomoc_system"]') : null,
        // Pomoc o cenie dynamicznej stoi tylko w kroku 3 (tekst jest przeliczany także wtedy, gdy pole ceny pokazuje cenę stałą).
        cenaDynamiczna: n === 3 ? await tekstEl('#krok-cena [data-tekst="pomoc_cena_dynamiczna"]') : null,
        podpowiedzi,
      };
    };
    // Brzmienie wstępu i pomocy o systemie w kroku 2: ogólne, gdy rysunku nie ma; z odsyłaczem do rysunku, gdy jest (w kroku 3 bez sprawdzenia).
    const brzmienieKroku2 = (st, bezRysunku, pstryk = false) => st.wstep === null || (st.wstep === TEKST[pstryk ? "faktura_wstep_pstryk" : bezRysunku ? "faktura_wstep_ogolny" : "faktura_wstep"] &&
      st.system === TEKST[bezRysunku ? "pomoc_system_ogolny" : "pomoc_system"]);
    // Pomoc o cenie dynamicznej w kroku 3: brzmienie _ogolny, gdy rysunku nie ma (Pstryk, PGE Obrót, Enea); podstawowe, gdy jest.
    const brzmienieCeny = (st, bezRysunku) => st.cenaDynamiczna === null || st.cenaDynamiczna === TEKST[bezRysunku ? "pomoc_cena_dynamiczna_ogolny" : "pomoc_cena_dynamiczna"];
    // Widoczne są tylko podpowiedzi sprzedawcy z argumentu (Tauron i inni: żadna) i każda ma swój tekst.
    const podpowiedziSprzedawcy = (st, sprzedawca) => Object.entries(st.podpowiedzi).every(([k, p]) => {
      const swoja = (PODPOWIEDZI_SPRZEDAWCOW[sprzedawca]?.[2] ?? []).concat(PODPOWIEDZI_SPRZEDAWCOW[sprzedawca]?.[3] ?? []).includes(k);
      return p.widoczna === swoja && (!swoja || p.tekst === TEKST[k]);
    });
    await klik('input[name="sprzedawca"][value="pstryk"]');
    // Pstryk pamięta cenę stałą zaznaczoną ręcznie wyżej; te widoki sprawdzamy przy cenie dynamicznej.
    await klik('input[name="rodzaj_ceny"][value="dynamiczna"]');
    for (const n of [2, 3]) {
      const st = await widokKroku(n);
      sprawdz(w(`Pstryk, krok ${n}: rysunek faktury Taurona i numery pól schowane, pomoc, faktura_wstep, pomoc_system i pomoc_cena_dynamiczna bez odsyłacza do rysunku (brzmienie _ogolny), podpowiedzi Pstryka widoczne ze swoim tekstem`),
        !st.rysunek && !st.numeryWidoczne && st.pomoc === TEKST[n === 2 ? "pomoc_okres_ogolny" : "pomoc_taryfa_ogolny"] && brzmienieKroku2(st, true, true) && brzmienieCeny(st, true) && podpowiedziSprzedawcy(st, "pstryk"), JSON.stringify(st));
    }
    // Uwaga pstryk_rcem: tylko przy Pstryku z RCEm, pod pstryk_system; nie zatrzymuje „Dalej” i nie zmienia odpowiedzi.
    // Przy zgłoszeniu bez raportu (plik ze zmianą taryfy w styczniu) uwagi nie ma, więc sprawdzenie bierze plik roczny.
    await zamienPliki([plikRok]);
    await naKrok(2);
    const uwagaRcem = '#krok-faktura [data-tekst="pstryk_rcem"]';
    for (const odpowiedz of ["net_billing_rce", "nie_wiem", "opusty", "net_billing_rcem"]) {
      await klik(`input[name="system_rozliczenia"][value="${odpowiedz}"]`);
      const widac = await widoczny(uwagaRcem);
      sprawdz(w(`Pstryk, odpowiedź ${odpowiedz}: uwaga pstryk_rcem ${odpowiedz === "net_billing_rcem" ? "widoczna pod pstryk_system" : "schowana"}`),
        widac === (odpowiedz === "net_billing_rcem") && (!widac || ((await tekstEl(uwagaRcem)) === TEKST.pstryk_rcem && (await js(`document.querySelector('[data-tekst="pstryk_system"]').nextElementSibling.contains(document.querySelector('[data-tekst="pstryk_rcem"]'))`)))), String(widac));
    }
    sprawdz(w("Pstryk z RCEm: „Dalej” przechodzi, odpowiedź zostaje"), (await naKrok(3)) && (await js("document.querySelector('input[name=\"system_rozliczenia\"]:checked').value")) === "net_billing_rcem");
    await naKrok(2);
    await klik('input[name="sprzedawca"][value="tauron_sprzedaz"]');
    sprawdz(w("Tauron z RCEm: uwaga pstryk_rcem schowana"), !(await widoczny(uwagaRcem)));
    await zamienPliki([plikStyczenMieszany]);
    await klik('input[name="system_rozliczenia"][value="net_billing_rce"]');
    await klik('input[name="sprzedawca"][value="pstryk"]');
    await klik('input[name="sprzedawca"][value="tauron_sprzedaz"]');
    for (const n of [3, 2]) {
      const st = await widokKroku(n);
      sprawdz(w(`po powrocie do Taurona, krok ${n}: rysunek, numery pól, pomoc, faktura_wstep, pomoc_system i pomoc_cena_dynamiczna z odsyłaczem do rysunku wracają, podpowiedzi Pstryka schowane`),
        st.rysunek && st.numeryWidoczne && st.pomoc === TEKST[n === 2 ? "pomoc_okres" : "pomoc_taryfa"] && brzmienieKroku2(st, false) && brzmienieCeny(st, false) && podpowiedziSprzedawcy(st, "tauron_sprzedaz"), JSON.stringify(st));
    }
    // PGE Obrót i Enea (wersja 0.3.3): podpowiedzi z faktury tego sprzedawcy w obu krokach; rysunek faktury Taurona i numery pól
    // schowane (jak przy Pstryku: faktura innego sprzedawcy wygląda inaczej), brzmienia bez odsyłacza do rysunku, podpowiedzi
    // innych sprzedawców schowane.
    for (const sprzedawca of ["pge_obrot", "enea"]) {
      await klik(`input[name="sprzedawca"][value="${sprzedawca}"]`);
      for (const n of [2, 3]) {
        const st = await widokKroku(n);
        sprawdz(w(`${sprzedawca}, krok ${n}: podpowiedzi tego sprzedawcy widoczne ze swoim tekstem, cudzych nie ma, rysunek i numery pól schowane, brzmienia bez odsyłacza do rysunku`),
          !st.rysunek && !st.numeryWidoczne && st.pomoc === TEKST[n === 2 ? "pomoc_okres_ogolny" : "pomoc_taryfa_ogolny"] && brzmienieKroku2(st, true) && brzmienieCeny(st, true) && podpowiedziSprzedawcy(st, sprzedawca), JSON.stringify(st));
      }
    }
    // Sprawdzenia ceny przy grupie G11: plik z etykietami G11, żeby grupa była zgodna ze strefami w pliku.
    await otworz();
    await ustawPliki([plikStyczenG11]);
    grupaDomyslna = "g11";
    await klik('input[name="sprzedawca"][value="tauron_sprzedaz"]');
    await naKrok(3);
    await klik('input[name="rodzaj_ceny"][value="stala"]');

    // Cena wpisana jak przez klienta i wyjście z pola: „1” -> „1,00”, „51” -> błąd groszy (G11).
    await klik('input[name="taryfa"][value="g11"]');
    const wpiszCene = async (tekst) => {
      await js("(() => { const e = document.querySelector('#p-cena'); e.focus(); e.select(); })()");
      await strona("Input.insertText", { text: tekst });
      await js("document.querySelector('#p-cena').blur()");
      await poPrzeliczeniu();
    };
    await wpiszCene("1");
    sprawdz(w("cena „1” po wyjściu z pola: „1,00”, w faktury.json \"1.00\""),
      (await js("document.querySelector('#p-cena').value")) === "1,00" && (await tekstEl("#podglad")).includes('"cena_energii_netto_zl_kwh": "1.00"'), await js("document.querySelector('#p-cena').value"));
    await wpiszCene("51");
    const bladCeny = await tekstEl('[data-pole="cena_energii_netto_zl_kwh"] > .blad');
    sprawdz(w("cena „51”: błąd faktura_cena_grosze przy polu, wartość bez zmian, zapis zablokowany"),
      bladCeny === "Cena wygląda na podaną w groszach. Wpisz ją w złotych, na przykład 0,62." && (await js("document.querySelector('#p-cena').value")) === "51" &&
      !(await zapisMozliwy()) && (await tekstEl("#zapis-powod")).includes("cena energii"), bladCeny);
    await dalej();
    sprawdz(w("cena „51” i „Dalej”: krok 3 zostaje, fokus na polu ceny"), (await krok()) === 3 && (await js("document.activeElement?.id")) === "p-cena" &&
      (await stanKreatora()).komunikat === "Popraw zaznaczone pole, aby przejść dalej: cena energii.");
    await wpiszCene("0,62");
    sprawdz(w("cena „0,62”: bez błędu, zapis możliwy"), (await tekstEl('[data-pole="cena_energii_netto_zl_kwh"] > .blad')) === "" && (await zapisPozaBrakami()));

    // Ujemna cena (wersja 0.3.3): przy cenie stałej błąd pola, przy dynamicznej zapis z minusem ASCII.
    const bladCenyTekst = () => tekstEl('[data-pole="cena_energii_netto_zl_kwh"] > .blad');
    const wartoscPolaCeny = () => js("document.querySelector('#p-cena').value");
    // Klawiatura: przy cenie dynamicznej pole ceny ma inputmode „text” (klawiatura numeryczna iOS nie ma minusa), przy stałej „decimal”.
    const trybKlawiatury = () => js("document.querySelector('#p-cena').getAttribute('inputmode')");
    sprawdz(w("cena stała: pole ceny ma inputmode „decimal”"), (await trybKlawiatury()) === "decimal", await trybKlawiatury());
    await wpiszCene("-0,3");
    sprawdz(w("cena stała „-0,3”: błąd faktura_cena_ujemna przy polu, wartość bez zmian, zapis zablokowany"),
      (await bladCenyTekst()) === TEKST.faktura_cena_ujemna && (await wartoscPolaCeny()) === "-0,3" && !(await zapisMozliwy()), await bladCenyTekst());
    await wpiszCene("-,5");
    sprawdz(w("cena stała „-,5”: po wyjściu z pola „-0,5” (zero po minusie), błąd faktura_cena_ujemna, a nie błąd formatu"),
      (await wartoscPolaCeny()) === "-0,5" && (await bladCenyTekst()) === TEKST.faktura_cena_ujemna, await wartoscPolaCeny());
    await klik('input[name="rodzaj_ceny"][value="dynamiczna"]');
    sprawdz(w("cena dynamiczna: pole ceny ma inputmode „text” i własną wartość (cena stała do niego nie przechodzi)"), (await trybKlawiatury()) === "text" && (await wartoscPolaCeny()) === "", `${await trybKlawiatury()} ${await wartoscPolaCeny()}`);
    await klik('input[name="rodzaj_ceny"][value="stala"]');
    sprawdz(w("po powrocie do ceny stałej wraca wpisana w niej wartość „-0,5” z błędem faktura_cena_ujemna"), (await wartoscPolaCeny()) === "-0,5" && (await bladCenyTekst()) === TEKST.faktura_cena_ujemna, await wartoscPolaCeny());
    sprawdz(w("po powrocie do ceny stałej pole ceny znów ma inputmode „decimal”"), (await trybKlawiatury()) === "decimal", await trybKlawiatury());
    await klik('input[name="rodzaj_ceny"][value="dynamiczna"]');
    await wpiszCene("-0,3");
    sprawdz(w("przy cenie dynamicznej „-0,3” jest poprawne: bez błędu, w faktury.json \"-0.30\""),
      (await bladCenyTekst()) === "" && (await zapisPozaBrakami()) && (await tekstEl("#podglad")).includes('"cena_energii_netto_zl_kwh": "-0.30"'), await bladCenyTekst());
    for (const [wpis, pokazana, zapis] of [["− 0,351", "-0,351", "-0.351"], ["-0", "0,00", "0.00"], ["- 1,5", "-1,50", "-1.50"], ["-,5", "-0,50", "-0.50"], ["−,468", "-0,468", "-0.468"]]) {
      await wpiszCene(wpis);
      sprawdz(w(`cena dynamiczna „${wpis}”: po wyjściu z pola „${pokazana}”, w faktury.json "${zapis}", bez błędu`),
        (await wartoscPolaCeny()) === pokazana && (await bladCenyTekst()) === "" && (await tekstEl("#podglad")).includes(`"cena_energii_netto_zl_kwh": "${zapis}"`), await wartoscPolaCeny());
    }
    await klik('input[name="rodzaj_ceny"][value="stala"]');
    await wpiszCene("0,62");

    // Liczba wpisana od przecinka: po wyjściu z pola zero na początku, w każdym polu z liczbą.
    const wpiszJakKlient = async (wybor, tekst) => {
      await js(`(() => { const e = document.querySelector(${JSON.stringify(wybor)}); e.focus(); e.select(); })()`);
      await strona("Input.insertText", { text: tekst });
      await js(`document.querySelector(${JSON.stringify(wybor)}).blur()`);
      await poPrzeliczeniu();
    };
    const wartoscPola = (wybor) => js(`document.querySelector(${JSON.stringify(wybor)}).value`);
    await wpiszCene(",3");
    sprawdz(w("cena „,3” po wyjściu z pola: „0,30” (zero na początku i dwa miejsca), bez błędu, w faktury.json \"0.30\""),
      (await wartoscPola("#p-cena")) === "0,30" && (await tekstEl('[data-pole="cena_energii_netto_zl_kwh"] > .blad')) === "" &&
      (await tekstEl("#podglad")).includes('"cena_energii_netto_zl_kwh": "0.30"'), await wartoscPola("#p-cena"));
    await js("document.querySelector('details.oplaty').open = true");
    await wpiszJakKlient("#p-oplata_mocowa_zl_mies", ",5");
    sprawdz(w("opłata stała „,5” po wyjściu z pola: „0,5”, bez błędu, w faktury.json \"0.50\""),
      (await wartoscPola("#p-oplata_mocowa_zl_mies")) === "0,5" && (await tekstEl('[data-pole="oplata_mocowa_zl_mies"] .blad')) === "" &&
      (await tekstEl("#podglad")).includes('"oplata_mocowa_zl_mies": "0.50"'), await wartoscPola("#p-oplata_mocowa_zl_mies"));
    await wpiszJakKlient("#p-oplata_mocowa_zl_mies", ",5x");
    sprawdz(w("opłata „,5x”: wartość bez zmian, błąd formatu przy polu"),
      (await wartoscPola("#p-oplata_mocowa_zl_mies")) === ",5x" && (await tekstEl('[data-pole="oplata_mocowa_zl_mies"] .blad')).includes("na przykład 12,34"), await wartoscPola("#p-oplata_mocowa_zl_mies"));
    await wpiszJakKlient("#p-oplata_mocowa_zl_mies", "12,34");
    await naKrok(4);
    await wpiszJakKlient("#p-moc_pv_kwp", ",75");
    sprawdz(w("moc instalacji „,75” po wyjściu z pola: „0,75”, w instalacja.json \"0.75\""),
      (await wartoscPola("#p-moc_pv_kwp")) === "0,75" && (await tekstEl("#podglad")).includes('"moc_pv_kwp": "0.75"'), await wartoscPola("#p-moc_pv_kwp"));
    await klik('input[name="magazyn"][value="tak"]');
    await wpiszJakKlient("#p-magazyn_pojemnosc_kwh", ",5");
    sprawdz(w("pojemność magazynu „,5” po wyjściu z pola: „0,5”"), (await wartoscPola("#p-magazyn_pojemnosc_kwh")) === "0,5" &&
      (await tekstEl("#podglad")).includes('"magazyn_pojemnosc_kwh": "0.50"'), await wartoscPola("#p-magazyn_pojemnosc_kwh"));
    await naKrok(3);
    await wpiszCene("0,62");

    // Dwa pliki o tych samych wartościach z różnym PPE: blokada, nie duplikat.
    await ustawPliki([plikKrotkiInnyPpe]);
    const plakietki = await js("[...document.querySelectorAll('.plakietka')].map(e => e.textContent)");
    sprawdz(w("ten sam styczeń bez ostatniej doby z innym PPE: oba pliki przyjęte, blad_rozne_ppe, zapis zablokowany, bez komunikatu o duplikacie"),
      JSON.stringify(plakietki) === JSON.stringify(["Przyjęty", "Przyjęty"]) && (await tekstEl("#blokady")).includes("Te pliki pochodzą z różnych punktów poboru.") &&
      !(await tekstEl("#lista-plikow")).includes("Taki sam plik") && !(await zapisMozliwy()), `${plakietki.join(", ")} | ${await tekstEl("#blokady")}`);
    await js("document.querySelectorAll('.plik')[1].querySelector('button').click()");
    await poOdczycie();
    sprawdz(w("po usunięciu pliku z innym PPE zapis znów możliwy"), await zapisPozaBrakami());

    // Zmiana pola tuż przed zapisem (w ciągu 250 ms): bez nieaktualnego potwierdzenia.
    await naKrok(6);
    await klik("#zapasowa-pokaz");
    const przed = zapisy();
    await js("document.querySelector('#zapisz').click()");
    await czekajNa(async () => zapisy() > przed, 10000);
    const stanZapisu = () => js(`(() => { const widac = (s) => { const e = document.querySelector(s); return !e.hidden && e.getClientRects().length > 0; };
      return { gotowe: widac('#zapis-gotowe'), poZapisie: widac('#po-zapisie'), href: document.querySelector('#mailto').hasAttribute('href') }; })()`);
    sprawdz(w("zapis: potwierdzenie i aktywna wiadomość"), zapisy() === przed + 1 && JSON.stringify(await stanZapisu()) === JSON.stringify({ gotowe: true, poZapisie: true, href: true }), JSON.stringify(await stanZapisu()));
    const tuzPo = await js(`(() => { const e = document.querySelector('#p-cena'); e.value = '51'; e.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#zapisz').click();
      const widac = (s) => { const x = document.querySelector(s); return !x.hidden && x.getClientRects().length > 0; };
      return { gotowe: widac('#zapis-gotowe'), poZapisie: widac('#po-zapisie'), href: document.querySelector('#mailto').hasAttribute('href'),
        zablokowany: document.querySelector('#zapisz').disabled }; })()`);
    await poPrzeliczeniu();
    sprawdz(w("zła cena i kliknięcie zapisu przed przeliczeniem: bez potwierdzenia i komunikatu po zapisie, wiadomość bez href, bez nowego pliku"),
      !tuzPo.gotowe && !tuzPo.poZapisie && !tuzPo.href && tuzPo.zablokowany && zapisy() === przed + 1 && JSON.stringify(await stanZapisu()) === JSON.stringify({ gotowe: false, poZapisie: false, href: false }), JSON.stringify(tuzPo));
    await wpisz("#p-cena", "0,62");
    sprawdz(w(`${px} px: bez poziomego przewijania`), await bezPrzewijaniaWPoziomie(px));
  };

  // 6d. Zmiany z wersji 0.1.5 w obu wariantach.
  const proba015 = async (wariant, px) => {
    const w = (opis) => `${wariant}: ${opis}`;
    // Grupy G12, G12w i „inna” sprawdza plik ze zmianą taryfy w miesiącu (jego etykiety nie należą w całości do G11 ani G13);
    // grupa G13 i grupa G11 dostają własne pliki dalej, bo narzędzie porównuje grupę z etykietami stref w pliku.
    await otworz();
    await ustawPliki([plikStyczenMieszany]);
    grupaDomyslna = "g12";
    const naglowek = await js(`(() => { const a = document.querySelector('header.naglowek a.marka');
      const akapity = [...document.querySelectorAll('#krok-pliki p.wstep, #krok-pliki p.drobny')].filter((p) => !p.hidden && p.getClientRects().length > 0);
      return { tekst: a?.textContent, href: a?.getAttribute('href'), target: a?.getAttribute('target'), rel: a?.getAttribute('rel'), widoczny: Boolean(a) && a.getClientRects().length > 0,
        akapity: akapity.map((p) => p.dataset.tekst), operator: akapity[1]?.textContent }; })()`);
    sprawdz(w("nagłówek: „ProsumentLab”, odnośnik do / w nowej karcie, rel noopener noreferrer"),
      naglowek.tekst === "ProsumentLab" && naglowek.href === "/" && naglowek.target === "_blank" && naglowek.rel === "noopener noreferrer" && naglowek.widoczny, JSON.stringify(naglowek));
    sprawdz(w("krok 1: akapit o operatorze widoczny pod opisem"),
      JSON.stringify(naglowek.akapity) === JSON.stringify(["wstep_opis", "wstep_operator"]) &&
      naglowek.operator === TEKSTY.wstep_operator, JSON.stringify(naglowek));

    await naKrok(3);
    const stanCen = () => js(`(() => { const widac = (s) => { const e = document.querySelector(s); return Boolean(e) && !e.hidden && e.getClientRects().length > 0; };
      return { wybor: widac('#cena-tryb'), podpowiedz: widac('#cena-strefy-jedna'),
        etykiety: [...document.querySelectorAll('#cena-pola input')].map((e) => e.labels?.[0]?.textContent ?? e.getAttribute('aria-label')) }; })()`);
    const pomoc = () => js(`[...document.querySelectorAll('[data-pole="cena_energii_netto_zl_kwh"] details p')].filter((p) => !p.hidden).map((p) => p.textContent)`);
    const JEDNA = "Cena energii czynnej netto, zł/kWh";
    await klik('input[name="system_rozliczenia"][value="net_billing_rce"]');
    await klik('input[name="rodzaj_ceny"][value="stala"]');
    for (const [taryfa, oczekiwany] of [
      ["g12", { wybor: false, podpowiedz: true, etykiety: ["strefa dzienna", "strefa nocna"] }],
      ["g12w", { wybor: false, podpowiedz: true, etykiety: ["strefa szczytowa", "strefa pozaszczytowa"] }],
      ["g13", { wybor: false, podpowiedz: true, etykiety: ["szczyt przedpołudniowy", "szczyt popołudniowy", "pozostałe godziny doby"] }],
      ["g11", { wybor: false, podpowiedz: false, etykiety: [JEDNA] }],
      ["inna", { wybor: true, podpowiedz: false, etykiety: [JEDNA] }],
    ]) {
      await klik(`input[name="taryfa"][value="${taryfa}"]`);
      const stan = await stanCen();
      sprawdz(w(`cena stała, ${taryfa}: ${oczekiwany.wybor ? "wybór jednej ceny" : "bez wyboru"}, ${oczekiwany.podpowiedz ? "z podpowiedzią" : "bez podpowiedzi"}, pola ${oczekiwany.etykiety.join(" / ")}`),
        JSON.stringify(stan) === JSON.stringify(oczekiwany), JSON.stringify(stan));
    }
    await klik('input[name="cena_tryb"][value="strefy"]');
    sprawdz(w("„inna” + osobna cena w każdej strefie: pole „strefa 1”, bez podpowiedzi o jednej cenie"),
      JSON.stringify(await stanCen()) === JSON.stringify({ wybor: true, podpowiedz: false, etykiety: ["strefa 1"] }), JSON.stringify(await stanCen()));
    await klik('input[name="cena_tryb"][value="jedna"]');
    await klik('input[name="taryfa"][value="g12"]');
    sprawdz(w("G12: podpowiedź cena_strefy_jedna i pomoc do ceny stałej"),
      (await tekstEl("#cena-strefy-jedna")) === "Jeśli faktura podaje jedną cenę dla wszystkich stref, wpisz ją w każde pole." &&
      JSON.stringify(await pomoc()) === JSON.stringify(["Cena netto za 1 kWh z części faktury o sprzedaży energii (punkt 6 na rysunku)."]), JSON.stringify(await pomoc()));
    sprawdz(w("G12: pola cen w strefach mają inputmode=decimal"), JSON.stringify(await js("[...document.querySelectorAll('#cena-pola input')].map((e) => e.getAttribute('inputmode'))")) === JSON.stringify(["decimal", "decimal"]));
    const bladCeny = () => tekstEl('[data-pole="cena_energii_netto_zl_kwh"] > .blad');
    await wpisz("#p-cena-0", "0,60", "input");
    sprawdz(w("G12, cena tylko w jednym polu: błąd faktura_strefy_liczba, zapis zablokowany"),
      (await bladCeny()) === "Wpisz wartość w każdej strefie albo wyczyść te pola." && !(await zapisMozliwy()), await bladCeny());
    await wpisz("#p-cena-1", "0,60", "input");
    sprawdz(w("G12, ta sama cena w obu polach: bez błędu, zapis możliwy, dwie ceny w faktury.json"),
      (await bladCeny()) === "" && (await zapisPozaBrakami()) && /"cena_energii_netto_zl_kwh": \[\s*"0\.60",\s*"0\.60"\s*\]/.test(await tekstEl("#podglad")), await bladCeny());

    // Kolejność cen w strefach: ceny zamienione dają uwagę pod polami cen z nazwami stref i kod
    // w zgloszenie.json, bez błędu i bez zatrzymania „Dalej”. Równe ceny bez uwagi.
    const kolejnosc = () => js(`(() => { const u = document.querySelector('#faktura-ceny-kolejnosc');
      return { widac: !u.hidden && u.getClientRects().length > 0 && u.textContent, klasa: u.className,
        wZgloszeniu: (document.querySelector('#podglad details[data-plik="zgloszenie.json"] pre')?.textContent ?? '').includes('"kod": "FAKTURA_CENY_KOLEJNOSC"') }; })()`);
    const ZAMIENIONE = (drozsza, tansza) => `Te ceny wyglądają na zamienione. Sprawdź, czy każda jest we właściwym polu. Zwykle najwyższa cena jest w polu „${drozsza}”, a najniższa w polu „${tansza}”.`;
    sprawdz(w("G12, równe ceny: bez uwagi o kolejności cen"), JSON.stringify(await kolejnosc()) === JSON.stringify({ widac: false, klasa: "uwaga", wZgloszeniu: false }), JSON.stringify(await kolejnosc()));
    for (const [taryfa, ceny, drozsza, tansza] of [
      ["g12", ["0,40", "0,70"], "strefa dzienna", "strefa nocna"],
      ["g12w", ["0,40", "0,70"], "strefa szczytowa", "strefa pozaszczytowa"],
    ]) {
      await klik(`input[name="taryfa"][value="${taryfa}"]`);
      for (const [i, c] of ceny.entries()) await wpisz(`#p-cena-${i}`, c, "input");
      const k = await kolejnosc();
      sprawdz(w(`${taryfa}, ceny ${ceny.join(" / ")}: uwaga o kolejności z nazwami „${drozsza}” i „${tansza}”, kod w zgloszenie.json, zapis możliwy`),
        k.widac === ZAMIENIONE(drozsza, tansza) && k.klasa === "uwaga" && k.wZgloszeniu && (await bladCeny()) === "" && (await zapisPozaBrakami()), JSON.stringify(k));
    }
    await klik('input[name="taryfa"][value="inna"]');
    // Taryfa „inna” wymaga nazwy grupy (pole obowiązkowe z faktury); bez niej komunikat „Dalej” wymieniałby też ją.
    await wpisz("#p-taryfa_nazwa", "Inna grupa", "input");
    await klik('input[name="cena_tryb"][value="strefy"]');
    await klik("#dodaj-strefe");
    await wpisz("#p-cena-0", "0,40", "input");
    await wpisz("#p-cena-1", "0,70", "input");
    sprawdz(w("taryfa „inna”, ceny rosnące: bez sprawdzenia kolejności"), (await kolejnosc()).widac === false && !(await kolejnosc()).wZgloszeniu, JSON.stringify(await kolejnosc()));
    // Taryfa „inna”: błąd ceny zatrzymuje „Dalej”, a fokus dostaje pole ceny, nie przełącznik
    // jednej ceny i cen w strefach, który stoi w tym samym polu przed polami cen.
    const KOMUNIKAT_CENY = "Popraw zaznaczone pole, aby przejść dalej: cena energii.";
    await klik("#dodaj-strefe");
    await wpisz("#p-cena-1", "", "input");
    await wpisz("#p-cena-2", "0,80", "input");
    await dalej();
    let st = await stanKreatora();
    sprawdz(w("taryfa „inna”, puste pole w środku stref i „Dalej”: krok 3 zostaje, błąd liczby stref, fokus na pustym polu „strefa 2”"),
      st.krok === 3 && st.komunikat === KOMUNIKAT_CENY && st.fokus === "p-cena-1" && (await bladCeny()) === "Wpisz wartość w każdej strefie albo wyczyść te pola.", JSON.stringify(st));
    await wpisz("#p-cena-1", "51", "input");
    await dalej();
    st = await stanKreatora();
    sprawdz(w("taryfa „inna”, cena „51” w strefie 2 i „Dalej”: krok 3 zostaje, fokus na polu „strefa 2”"),
      st.krok === 3 && st.komunikat === KOMUNIKAT_CENY && st.fokus === "p-cena-1", JSON.stringify(st));
    await klik('input[name="cena_tryb"][value="jedna"]');
    await wpisz("#p-cena", "51", "input");
    await dalej();
    st = await stanKreatora();
    sprawdz(w("taryfa „inna”, jedna cena „51” i „Dalej”: krok 3 zostaje, fokus na polu ceny, nie na przełączniku"),
      st.krok === 3 && st.komunikat === KOMUNIKAT_CENY && st.fokus === "p-cena", JSON.stringify(st));
    await wpisz("#p-cena", "", "input");
    await klik('input[name="cena_tryb"][value="jedna"]');
    // Grupa ze stałą liczbą stref (G12 i G13), jedna strefa pusta: „Dalej” zatrzymane, a fokus dostaje
    // dokładnie puste pole ceny, w każdym miejscu listy.
    const pustaStrefa = async (lista) => {
     for (const [grupa, ceny, pusta] of lista) {
      await klik(`input[name="taryfa"][value="${grupa}"]`);
      for (const [i, c] of ceny.entries()) await wpisz(`#p-cena-${i}`, i === pusta ? "" : c, "input");
      await dalej();
      st = await stanKreatora();
      sprawdz(w(`${grupa}, pusta strefa ${pusta + 1} z ${ceny.length} i „Dalej”: krok 3 zostaje, błąd liczby stref, fokus na pustym polu ceny`),
        st.krok === 3 && st.komunikat === KOMUNIKAT_CENY && st.fokus === `p-cena-${pusta}` && (await bladCeny()) === "Wpisz wartość w każdej strefie albo wyczyść te pola.", JSON.stringify(st));
     }
    };
    await pustaStrefa([["g12", ["0,60", "0,40"], 1], ["g12", ["0,60", "0,40"], 0]]);
    await klik('input[name="taryfa"][value="g12"]');
    await js("(() => { const e = document.querySelector('#p-cena-2'); if (e) { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); } })()");
    await wpisz("#p-cena-0", "0,60", "input");
    await wpisz("#p-cena-1", "0,60", "input");
    await klik('input[name="rodzaj_ceny"][value="dynamiczna"]');
    sprawdz(w("G12 przy cenie dynamicznej: jedno pole, bez wyboru i podpowiedzi, pomoc z tabelą Taurona"),
      JSON.stringify(await stanCen()) === JSON.stringify({ wybor: false, podpowiedz: false, etykiety: ["Średnia cena energii z faktury, netto, zł/kWh"] }) &&
      (await pomoc())[0]?.startsWith("Przy cenie dynamicznej faktura podaje średnią cenę za 1 kWh"), `${JSON.stringify(await stanCen())} ${JSON.stringify(await pomoc())}`);

    // Grupa G13: plik z etykietami G13, żeby grupa była zgodna ze strefami w pliku i „Dalej” przechodziło.
    await otworz();
    await ustawPliki([plikStyczen]);
    await naKrok(3);
    await klik('input[name="rodzaj_ceny"][value="stala"]');
    await klik('input[name="taryfa"][value="g13"]');
    for (const [i, c] of ["0,60", "0,70", "0,80"].entries()) await wpisz(`#p-cena-${i}`, c, "input");
    const kG13 = await kolejnosc();
    sprawdz(w("g13, ceny 0,60 / 0,70 / 0,80: uwaga o kolejności z nazwami „szczyt popołudniowy” i „pozostałe godziny doby”, kod w zgloszenie.json, zapis możliwy"),
      kG13.widac === ZAMIENIONE("szczyt popołudniowy", "pozostałe godziny doby") && kG13.klasa === "uwaga" && kG13.wZgloszeniu && (await bladCeny()) === "" && (await zapisPozaBrakami()), JSON.stringify(kG13));
    await dalej();
    sprawdz(w("uwaga o kolejności cen nie zatrzymuje „Dalej”"), (await krok()) === 4 && (await stanKreatora()).komunikat === false);
    await wstecz();
    for (const [i, c] of ["0,60", "0,70", "0,40"].entries()) await wpisz(`#p-cena-${i}`, c, "input");
    sprawdz(w("G13, ceny w zwykłej kolejności: uwaga znika"), (await kolejnosc()).widac === false && !(await kolejnosc()).wZgloszeniu);
    await pustaStrefa([["g13", ["0,60", "0,70", "0,40"], 2], ["g13", ["0,60", "0,70", "0,40"], 1], ["g13", ["0,60", "0,70", "0,40"], 0]]);

    // Grupa G11: plik z etykietami G11.
    await otworz();
    await ustawPliki([plikStyczenG11]);
    await naKrok(3);
    await klik('input[name="rodzaj_ceny"][value="stala"]');
    await klik('input[name="taryfa"][value="g11"]');
    await wpisz("#p-cena", "1,80", "input");
    sprawdz(w("G11, cena 1,80: bez uwagi o nietypowej cenie"), !(await widoczny("#faktura-cena-nietypowa")) && (await tekstEl("#podglad")).includes('"cena_energii_netto_zl_kwh": "1.80"'));
    await wpisz("#p-cena", "2,10", "input");
    sprawdz(w("G11, cena 2,10: uwaga o nietypowej cenie, zapis możliwy"),
      (await widoczny("#faktura-cena-nietypowa")) && (await zapisPozaBrakami()) && (await tekstEl("#podglad")).includes('"cena_energii_netto_zl_kwh": "2.10"'));
    sprawdz(w(`${px} px: bez poziomego przewijania`), await bezPrzewijaniaWPoziomie(px));
  };

  // 6e. Miesiąc faktury z listy pełnych miesięcy z plików, w obu wariantach: plik bez pełnego
  // miesiąca, wybór z listy i z dwóch list w faktury.json, uwaga o okresie spoza danych, zmiana
  // listy plików po wyborze, „Wstecz” i „Dalej”, kolejność klawisza Tab i fokus przy błędzie.
  const probaMiesiacaFaktury = async (wariant, px) => {
    const w = (opis) => `${wariant}: ${opis}`;
    const okresWPliku = async (od, doDnia) => (await fakturyWPodgladzie()).includes(`"okres_od": "${od}",\n    "okres_do": "${doDnia}",`);
    const POZA = TEKSTY.faktura_r_poza_zakresem;
    const uwagaPoza = async () => (await widoczny("#faktura-poza-zakresem")) && (await tekstEl("#faktura-poza-zakresem")) === POZA;
    const usunPlik = async (i) => {
      await js(`document.querySelectorAll('.plik')[${i}].querySelector('button').click()`);
      await poOdczycie();
    };
    // Klawisz Tab z klawiatury (zdarzenie przeglądarki, nie skrypt strony); zwraca, gdzie jest fokus.
    const tab = async () => {
      await strona("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
      await strona("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
      await spokoj();
      return js("document.activeElement?.id || document.activeElement?.dataset.czesc || document.activeElement?.tagName || ''");
    };

    // Plik bez pełnego miesiąca: dwie listy jak dotąd, bez listy z pliku i bez podpowiedzi.
    await otworz();
    await ustawPliki([plikNieznanyJednaDoba]);
    await naKrok(2);
    let s = await stanMiesiaca();
    sprawdz(w("plik bez pełnego miesiąca: dwie puste listy, bez listy z pliku i bez podpowiedzi"), !s.lista && !s.pomoc && s.dwie && s.wartosciDwoch === "/", JSON.stringify(s));
    await zrzut(`${wariant}-2b-miesiac-bez-pelnych`);
    await wybierzMiesiac("05", "2025");
    await spokoj();
    sprawdz(w("bez listy z pliku: maj 2025 z dwóch list w faktury.json, uwaga o fakturze przy danych bez pełnego miesiąca"), (await okresWPliku("2025-05-01", "2025-05-31")) && (await widoczny("#faktura-poza-zakresem")) &&
      (await tekstEl("#faktura-poza-zakresem")) === TEKST.faktura_r_poza_zakresem_bez_miesiaca, await fakturyWPodgladzie());

    // Plik z pełnym miesiącem dodany po wyborze w dwóch listach: wybór zostaje jako „inny miesiąc”.
    await naKrok(1);
    await ustawPliki([plikNieznanyStyczen]);
    await naKrok(2);
    s = await stanMiesiaca();
    sprawdz(w("plik z pełnym miesiącem dodany po wyborze w dwóch listach: lista z pliku i podpowiedź, wybór zostaje jako „inny miesiąc”"),
      s.lista && s.pomoc && s.wartosc === "inny" && s.dwie && s.wartosciDwoch === "05/2025" &&
      JSON.stringify(s.pozycje) === JSON.stringify(["wybierz miesiąc", "styczeń 2026", "inny miesiąc"]) && (await okresWPliku("2025-05-01", "2025-05-31")), JSON.stringify(s));
    await zrzut(`${wariant}-2c-miesiac-inny`);

    // Kolejność klawisza Tab: z listy do miesiąca i roku przy „inny miesiąc”, a przy miesiącu
    // z listy od razu do pola wyboru „inny okres”.
    await js("document.querySelector('#p-okres-lista').focus()");
    const tabInny = [await tab(), await tab()];
    sprawdz(w("Tab przy „inny miesiąc”: lista z pliku, potem miesiąc i rok"), JSON.stringify(tabInny) === JSON.stringify(["miesiac", "rok"]), JSON.stringify(tabInny));
    await wybierzZListy("2026-01");
    await spokoj();
    s = await stanMiesiaca();
    sprawdz(w("styczeń 2026 z listy: dwie listy schowane, okres w faktury.json, bez uwagi o okresie spoza danych"),
      !s.dwie && (await okresWPliku("2026-01-01", "2026-01-31")) && !(await widoczny("#faktura-poza-zakresem")), JSON.stringify(s));
    const aria = await js(`(() => { const l = document.querySelector('#p-okres-lista');
      return [l.getAttribute('aria-label'), l.hasAttribute('aria-labelledby'), document.getElementById(l.getAttribute('aria-describedby'))?.textContent?.slice(0, 20),
        document.querySelector('[data-pole="okres_miesiac"] legend').textContent.replace(/^2/, '')]; })()`);
    sprawdz(w("lista z pliku: nazwa „wybierz miesiąc” z pustej pozycji, legenda pola jako jedyna etykieta grupy (bez powtórzenia w liście), opis z podpowiedzi"),
      JSON.stringify(aria) === JSON.stringify(["wybierz miesiąc", false, "Na liście są pełne m", "Miesiąc, za który jest faktura"]), JSON.stringify(aria));
    await js("document.querySelector('#p-okres-lista').focus()");
    const tabZListy = await tab();
    sprawdz(w("Tab przy miesiącu z listy: z listy do pola wyboru „inny okres”"), tabZListy === "p-okres-inny", tabZListy);
    await zrzut(`${wariant}-2d-miesiac-z-listy`);

    // Usunięcie pliku po wyborze z listy: listy już nie ma, ten sam miesiąc w dwóch listach.
    await naKrok(1);
    await usunPlik(1);
    await naKrok(2);
    s = await stanMiesiaca();
    sprawdz(w("usunięty plik po wyborze z listy, bez pełnych miesięcy: dwie listy ze styczniem 2026, okres w faktury.json bez zmian"),
      !s.lista && !s.pomoc && s.dwie && s.wartosciDwoch === "01/2026" && (await okresWPliku("2026-01-01", "2026-01-31")), JSON.stringify(s));

    // Rok i styczeń: miesiąc z listy, usunięcie pliku z tym miesiącem i dodanie go z powrotem.
    await otworz();
    await ustawPliki([plikRok, plikStyczen]);
    await naKrok(2);
    await wybierzZListy("2025-10");
    await spokoj();
    sprawdz(w("październik 2025 z listy: okres w faktury.json, bez uwagi o okresie spoza danych"),
      (await okresWPliku("2025-10-01", "2025-10-31")) && !(await widoczny("#faktura-poza-zakresem")));
    await naKrok(1);
    await usunPlik(0);
    await naKrok(2);
    s = await stanMiesiaca();
    sprawdz(w("usunięty plik z wybranym miesiącem: „inny miesiąc” z październikiem 2025 w dwóch listach, okres bez zmian, zostaje styczeń (1–5 miesięcy), więc bez uwagi o okresie"),
      s.lista && s.wartosc === "inny" && s.dwie && s.wartosciDwoch === "10/2025" && JSON.stringify(s.pozycje) === JSON.stringify(["wybierz miesiąc", "styczeń 2026", "inny miesiąc"]) &&
      (await okresWPliku("2025-10-01", "2025-10-31")) && !(await widoczny("#faktura-poza-zakresem")), JSON.stringify(s));
    await naKrok(1);
    await ustawPliki([plikRok]);
    await naKrok(2);
    s = await stanMiesiaca();
    sprawdz(w("plik dodany z powrotem: „inny miesiąc” zostaje z październikiem 2025, bez przenoszenia na listę, uwaga znika"),
      s.wartosc === "inny" && s.wartosciDwoch === "10/2025" && s.pozycje.length === 15 && (await okresWPliku("2025-10-01", "2025-10-31")) && !(await widoczny("#faktura-poza-zakresem")), JSON.stringify(s));
    await wybierzMiesiac("03", "2024");
    await spokoj();
    sprawdz(w("„inny miesiąc”, marzec 2024 w dwóch listach: okres w faktury.json, uwaga o okresie spoza danych"), (await okresWPliku("2024-03-01", "2024-03-31")) && (await uwagaPoza()));
    await wybierzZListy("2025-06");
    await spokoj();
    await naKrok(4);
    await naKrok(1);
    await naKrok(2);
    sprawdz(w("„Dalej” i „Wstecz” nie zmieniają wyboru z listy"), (await wartoscListy()) === "2025-06" && (await okresWPliku("2025-06-01", "2025-06-30")) && !(await stanMiesiaca()).dwie);
    // Dodanie pliku po wyborze z listy: wybrany miesiąc, który jest też na nowej liście, zostaje wybrany.
    await naKrok(1);
    await ustawPliki([plikBezNumerow]);
    await naKrok(2);
    sprawdz(w("plik dodany po wyborze z listy: wybrany miesiąc zostaje wybrany, okres bez zmian"), (await wartoscListy()) === "2025-06" && (await okresWPliku("2025-06-01", "2025-06-30")), await wartoscListy());
    await wybierzZListy("");
    await spokoj();
    sprawdz(w("pusta pozycja: bez okresu w faktury.json"), !(await fakturyWPodgladzie()).includes('"okres_od"'), await fakturyWPodgladzie());

    // Lista z pliku znika przy pustej pozycji: dwie listy też są puste, bo wartości schowane w nich
    // nie obowiązywały (klient nie wybrał miesiąca).
    await otworz();
    await ustawPliki([plikNieznanyJednaDoba, plikNieznanyStyczen]);
    await naKrok(2);
    await wybierzMiesiac("05", "2025");
    await wybierzZListy("");
    await spokoj();
    await naKrok(1);
    await usunPlik(1);
    await naKrok(2);
    s = await stanMiesiaca();
    sprawdz(w("lista z pliku znika przy pustej pozycji: dwie listy puste, bez schowanego wcześniej wyboru"), !s.lista && s.dwie && s.wartosciDwoch === "/", JSON.stringify(s));

    // Pozostałe przejścia stanu listy przy zmianie listy plików.
    // (a) Lista pojawia się po niepełnym wyborze w dwóch listach (sam miesiąc): wybór zostaje jako „inny miesiąc”,
    // a niepełny wybór dalej zatrzymuje „Dalej”.
    await otworz();
    await ustawPliki([plikNieznanyJednaDoba]);
    await naKrok(2);
    await wpisz('[data-miesiac="okres_miesiac"] [data-czesc="miesiac"]', "05");
    await spokoj();
    await naKrok(1);
    await ustawPliki([plikNieznanyStyczen]);
    await naKrok(2);
    s = await stanMiesiaca();
    sprawdz(w("lista pojawia się po niepełnym wyborze (sam miesiąc): „inny miesiąc”, dwie listy z samym miesiącem"), s.lista && s.wartosc === "inny" && s.dwie && s.wartosciDwoch === "05/", JSON.stringify(s));
    await dalej();
    sprawdz(w("niepełny wybór po pojawieniu się listy: „Dalej” zatrzymane, instalacja_miesiac_niepelny przy polu"),
      (await krok()) === 2 && (await tekstEl('[data-pole="okres_miesiac"] > .blad')) === "Wybierz miesiąc i rok albo zostaw oba pola puste.", await tekstEl('[data-pole="okres_miesiac"] > .blad'));
    // (b) Lista pojawia się przy pustych dwóch listach: pusta pozycja, dwie listy schowane.
    await otworz();
    await ustawPliki([plikNieznanyJednaDoba]);
    await naKrok(2);
    await naKrok(1);
    await ustawPliki([plikNieznanyStyczen]);
    await naKrok(2);
    s = await stanMiesiaca();
    sprawdz(w("lista pojawia się przy pustych dwóch listach: pusta pozycja, dwie listy schowane, bez okresu w faktury.json"),
      s.lista && s.wartosc === "" && !s.dwie && !(await fakturyWPodgladzie()).includes('"okres_od"'), JSON.stringify(s));
    // (c) Pusta pozycja zostaje pustą pozycją po dodaniu kolejnego pliku.
    await naKrok(1);
    await ustawPliki([plikNieznanyRok2025]);
    await naKrok(2);
    s = await stanMiesiaca();
    sprawdz(w("pusta pozycja po dodaniu kolejnego pliku: dalej pusta, dwie listy schowane"), s.lista && s.wartosc === "" && !s.dwie && s.pozycje.length > 3, JSON.stringify(s));
    // (d) „Inny miesiąc” wybrany, a lista z pliku znika: dwie listy zostają z wybranym miesiącem i rokiem.
    await otworz();
    await ustawPliki([plikNieznanyJednaDoba, plikNieznanyStyczen]);
    await naKrok(2);
    await wybierzMiesiac("05", "2025");
    await spokoj();
    await naKrok(1);
    await usunPlik(1);
    await naKrok(2);
    s = await stanMiesiaca();
    sprawdz(w("„inny miesiąc” i znikająca lista: dwie listy z majem 2025, okres w faktury.json bez zmian"),
      !s.lista && s.dwie && s.wartosciDwoch === "05/2025" && (await okresWPliku("2025-05-01", "2025-05-31")), JSON.stringify(s));

    // Lata w listach miesiąca i roku powstają od dzisiejszej daty przy każdym wejściu do kroku z listą, a nie raz
    // przy otwarciu strony: po przełomie roku (data przesunięta o rok) pojawia się nowy rok, wybrany rok zostaje.
    const rokDzis = Number(await js("new Date().getFullYear()"));
    const latListy = (wybor) => js(`[...document.querySelectorAll(${JSON.stringify(wybor)} + ' [data-czesc="rok"] option')].map((o) => o.value)`);
    const lataFakturyOczekiwane = ["", ...Array.from({ length: rokDzis + 1 - 2022 + 1 }, (_, i) => String(rokDzis + 1 - i))];
    await otworz();
    await ustawPliki([plikNieznanyJednaDoba]);
    await naKrok(2);
    await wybierzMiesiac("05", "2024");
    await spokoj();
    await js(`(() => { const D = Date; window.__probaDate = D;
      window.Date = class extends D { getFullYear() { return super.getFullYear() + 1; } }; })()`);
    await naKrok(1);
    await naKrok(2);
    const lataFaktury = await latListy('[data-miesiac="okres_miesiac"]');
    sprawdz(w("po przełomie roku lata w listach miesiąca faktury liczone od nowej daty przy wejściu do kroku 2, wybrany rok zostaje"),
      JSON.stringify(lataFaktury) === JSON.stringify(lataFakturyOczekiwane) &&
      (await wartosciMiesiaca()) === "05/2024" && (await okresWPliku("2024-05-01", "2024-05-31")), JSON.stringify(lataFaktury));
    await naKrok(4);
    const lataMagazynu = await latListy('[data-miesiac="magazyn_od"]');
    sprawdz(w("po przełomie roku lata w listach miesiąca magazynu i zmian liczone od nowej daty przy wejściu do kroku 4"),
      lataMagazynu[1] === String(rokDzis + 1) && lataMagazynu.at(-1) === String(ROK_MIN) && (await latListy('[data-zmiana] .miesiac-rok'))[1] === String(rokDzis + 1), JSON.stringify(lataMagazynu.slice(0, 3)));
    await js("window.Date = window.__probaDate");

    // Plik z danymi do końca bieżącego miesiąca: ten miesiąc jest na liście, a jego wybór to błąd
    // pola; „Dalej” zatrzymuje się z fokusem na liście z pliku.
    await otworz();
    await ustawPliki([plikBiezacy]);
    await naKrok(2);
    await wybierzZListy(MIESIAC_BIEZACY);
    await spokoj();
    // Pozostałe pola kroku 2 uzupełnione, żeby „Dalej” zatrzymał tylko błąd miesiąca (bez braków z faktury w komunikacie).
    await uzupelnijBraki([2]);
    await dalej();
    const st = await stanKreatora();
    sprawdz(w("miesiąc bieżący z listy i „Dalej”: krok 2 zostaje, faktura_miesiac_biezacy, fokus na liście z pliku"),
      st.krok === 2 && st.komunikat === "Popraw zaznaczone pole, aby przejść dalej: miesiąc faktury." && st.fokus === "p-okres-lista" &&
      (await tekstEl('[data-pole="okres_miesiac"] > .blad')) === "Faktury za ten miesiąc jeszcze nie ma. Wybierz miesiąc, który już się skończył.", JSON.stringify(st));
    sprawdz(w(`miesiąc faktury, ${px} px: bez poziomego przewijania`), await bezPrzewijaniaWPoziomie(px));
  };
  // 6f. Zgłoszenia „bez raportu”. Bez pełnego miesiąca w trybie Taurona „Dalej” w kroku 1 stoi (zakres_brak). Od 1 do 5 pełnych
  // miesięcy (Taurona albo układ z importem w silniku) wysyłka jest możliwa, a teksty „bez raportu” stoją we wstępie kroku 4,
  // w ramce i przy zgodzie w kroku 5, w pomocy pola adresu w kroku 6 i na ekranie po wysłaniu. Od 12 miesięcy teksty zwykłe, ramka schowana.
  // Brak pól obowiązkowych z faktury zatrzymuje „Dalej” w krokach 2 i 3 także w trybie ogólnym.
  const probaBezRaportu = async (wariant, px) => {
    const w = (opis) => `${wariant}, bez raportu: ${opis}`;
    const SEL = { wstep: "#krok-dodatkowe p[data-tekst-bez-raportu]", ramka: "#sprawdzenie-bez-raportu", zgoda: "#krok-sprawdzenie p[data-tekst-bez-raportu]", adres: "#adres-pomoc" };
    const BEZ = { wstep: TEKST.instalacja_wstep_bez_raportu, ramka: TEKST.sprawdzenie_bez_raportu, zgoda: TEKST.zgoda_bez_bez_raportu, adres: TEKST.wysylka_adres_pomoc_bez_raportu };
    const ZWYKLE = { wstep: TEKST.instalacja_wstep, zgoda: TEKST.zgoda_bez, adres: TEKST.wysylka_adres_pomoc };
    // Plik o nieznanym układzie: zgoda i adres bez obietnicy raportu, wstęp kroku 4 podstawowy, ramka schowana (bez względu na liczbę miesięcy).
    const NIEZNANY = { wstep: TEKST.instalacja_wstep, zgoda: TEKST.zgoda_bez_nieznany, adres: TEKST.wysylka_adres_pomoc_nieznany };
    // Teksty w DOM niezależnie od tego, który krok jest widoczny (strona ustawia je przy każdym przeliczeniu).
    const teksty = () => js(`(() => { const t = (s) => document.querySelector(s)?.textContent ?? null; const r = document.querySelector(${JSON.stringify(SEL.ramka)});
      return { wstep: t(${JSON.stringify(SEL.wstep)}), zgoda: t(${JSON.stringify(SEL.zgoda)}), adres: t(${JSON.stringify(SEL.adres)}), ramkaSchowana: r.hidden }; })()`);
    const zgodne = (t, oczekiwane, ramkaSchowana) => t.wstep === oczekiwane.wstep && t.zgoda === oczekiwane.zgoda && t.adres === oczekiwane.adres && t.ramkaSchowana === ramkaSchowana;
    const POCZATEK_BEZ = "Bez tych danych nie sprawdzimy obliczeń: ";
    const KONIEC = ". Uzupełnij je, żeby przejść dalej.";

    // Przejście przez kroki 4, 5 i 6 z kontrolą widocznych tekstów i ekran po wysłaniu (adres z atrapy: „jan” albo „bez-potwierdzenia”).
    const przezKroki = async (opis, bezRaportu, adres, kluczWyslane) => {
      const o = bezRaportu ? BEZ : ZWYKLE;
      sprawdz(w(`${opis}, krok 4: wstęp ${bezRaportu ? "instalacja_wstep_bez_raportu" : "instalacja_wstep"}`), (await naKrok(4)) && (await widoczny(SEL.wstep)) && (await tekstEl(SEL.wstep)) === o.wstep, await tekstEl(SEL.wstep));
      const pomoce = await js("['#p-moc_pv_kwp', '#p-oferta_magazyn_cena_brutto_zl'].map((s) => document.querySelector(s).getAttribute('aria-describedby'))");
      sprawdz(w(`${opis}, krok 4: podpowiedzi mocy i ceny oferty ${bezRaportu ? "schowane i bez powiązania z polem" : "widoczne i powiązane"}, zdanie o ofercie ${bezRaportu ? "krótkie" : "pełne"}`),
        (await widoczny("#moc-pomoc")) === !bezRaportu && (await widoczny("#oferta-cena-pomoc")) === !bezRaportu &&
        JSON.stringify(pomoce) === JSON.stringify(bezRaportu ? [null, null] : ["moc-pomoc", "oferta-cena-pomoc"]) &&
        (await tekstEl("#oferta-opis")) === (bezRaportu ? TEKST.instalacja_oferta_bez_raportu : TEKST.instalacja_oferta), JSON.stringify(pomoce));
      sprawdz(w(`${opis}, krok 5: ramka ${bezRaportu ? "widoczna z tekstem sprawdzenie_bez_raportu" : "schowana"}`),
        (await naKrok(5)) && (bezRaportu ? (await widoczny(SEL.ramka)) && (await tekstEl(SEL.ramka)) === BEZ.ramka : !(await widoczny(SEL.ramka))), await tekstEl(SEL.ramka));
      sprawdz(w(`${opis}, krok 5: zdanie przy zgodzie ${bezRaportu ? "zgoda_bez_bez_raportu" : "zgoda_bez"}`), (await widoczny(SEL.zgoda)) && (await tekstEl(SEL.zgoda)) === o.zgoda, await tekstEl(SEL.zgoda));
      if (bezRaportu) {
        sprawdz(w(`${opis}, krok 5: ramka stoi na górze kroku, pod komunikatem kreatora i przed podglądem`),
          await js(`(() => { const r = document.querySelector(${JSON.stringify(SEL.ramka)}); return r.classList.contains('uwaga') && r.nextElementSibling === document.querySelector('#podsumowanie') && r.nextElementSibling.nextElementSibling === document.querySelector('#krok-sprawdzenie > h2'); })()`));
      }
      sprawdz(w(`${opis}, krok 6: pomoc pola adresu ${bezRaportu ? "wysylka_adres_pomoc_bez_raportu" : "wysylka_adres_pomoc"}`),
        (await naKrok(6)) && (await widoczny(SEL.adres)) && (await tekstEl(SEL.adres)) === o.adres, await tekstEl(SEL.adres));
      const n = await wyslijZAdresem(`${adres}@${D}`);
      const wyslane = await tekstEl("#wyslane-potwierdzenie");
      sprawdz(w(`${opis}, ekran po wysłaniu (${adres}): ${kluczWyslane}`), n === 1 && wyslane === TEKST[kluczWyslane].replace("{adres}", `${adres}@${D}`), wyslane);
    };

    // 1. Tryb Taurona, plik bez pełnego miesiąca: „Dalej” w kroku 1 stoi z komunikatem zakres_brak, zapis niemożliwy.
    await otworz();
    await dodaj([plikiDni[0]], 1);
    sprawdz(w("Taurona, bez pełnego miesiąca: zakres_brak w kroku 1"), (await tekstEl("#zakres")).startsWith(TEKST.zakres_brak), await tekstEl("#zakres"));
    await dalej();
    const stoi = await stanKreatora();
    sprawdz(w("Taurona, bez pełnego miesiąca: „Dalej” stoi w kroku 1 z komunikatem zakres_brak i fokusem na komunikacie"), stoi.krok === 1 && stoi.komunikat === TEKST.zakres_brak && stoi.fokus === "komunikat", JSON.stringify(stoi));
    sprawdz(w("Taurona, bez pełnego miesiąca: zapis i wysyłka niemożliwe, powód zakres_brak"), !(await zapisMozliwy()) && (await tekstEl("#zapis-powod")) === TEKST.zakres_brak, await tekstEl("#zapis-powod"));

    // 2. Tryb Taurona, jeden pełny miesiąc: teksty „bez raportu” w obu wariantach potwierdzenia.
    await otworz();
    await dodaj([plikStyczen], 1);
    sprawdz(w("Taurona, jeden pełny miesiąc: zakres_za_krotki z ostatnim zdaniem o wysyłce razem z danymi z faktury"),
      (await tekstEl("#zakres")).startsWith(TEKST.zakres_za_krotki.jeden.replace("{n}", "1")) && (await tekstEl("#zakres")).includes("razem z danymi z faktury za ten miesiąc. Sprawdzimy na nich odczyt pliku i obliczenia."), await tekstEl("#zakres"));
    sprawdz(w("Taurona, jeden pełny miesiąc: „Dalej” w kroku 1 przechodzi"), await naKrok(2));
    await przezKroki("jeden miesiąc", true, "jan", "wyslane_potwierdzenie_bez_raportu");
    await otworz();
    await dodaj([plikStyczen], 1);
    await przezKroki("jeden miesiąc", true, "bez-potwierdzenia", "wyslane_bez_potwierdzenia_bez_raportu");

    // 3. Tryb Taurona, 12 miesięcy: teksty zwykłe, ramka schowana, ekran po wysłaniu zwykły.
    await otworz();
    await dodaj([plikRok], 1);
    await przezKroki("12 miesięcy", false, "jan", "wyslane_potwierdzenie");
    await otworz();
    await dodaj([plikRok], 1);
    await przezKroki("12 miesięcy", false, "bez-potwierdzenia", "wyslane_bez_potwierdzenia");

    // 4. Granica: pięć miesięcy to „bez raportu”, siedem dodanych do nich daje 12 miesięcy i teksty zwykłe, usunięcie pliku przywraca „bez raportu”.
    await otworz();
    await dodaj([plikPiecMiesiecy], 1);
    let t = await teksty();
    sprawdz(w("pięć pełnych miesięcy: teksty „bez raportu”, ramka widoczna w stanie strony"), zgodne(t, BEZ, false), JSON.stringify(t));
    await dodaj([plikSiedemMiesiecy], 2);
    t = await teksty();
    sprawdz(w("po dodaniu pliku, po którym jest 12 miesięcy: teksty zwykłe, ramka schowana"), zgodne(t, ZWYKLE, true) && (await tekstEl("#zakres")).startsWith(TEKST.zakres_raport.wiele.replace("{n}", "12").split("{od}")[0]), JSON.stringify(t));
    await js("document.querySelectorAll('.plik')[1].querySelector('button').click()");
    await poOdczycie();
    t = await teksty();
    sprawdz(w("po usunięciu tego pliku: znów teksty „bez raportu”, ramka widoczna w stanie strony"), zgodne(t, BEZ, false), JSON.stringify(t));
    await dodaj([plikSiedemMiesiecy], 2);
    await js("document.querySelectorAll('.plik')[0].querySelector('button').click()");
    await poOdczycie();
    t = await teksty();
    sprawdz(w("po usunięciu pliku z pięcioma miesiącami zostaje siedem: teksty zwykłe (wynik wstępny, nie „bez raportu”), w kroku 6 wysylka_adres_pomoc"),
      zgodne(t, ZWYKLE, true) && t.adres === TEKST.wysylka_adres_pomoc && (await tekstEl("#zakres")).startsWith(TEKST.zakres_wstepny.wiele.replace("{n}", "7").split("{od}")[0]), JSON.stringify(t));

    // 5. Układ z importem w silniku: plik PGE za trzy miesiące to „bez raportu” z tekstem zakresu trybu Taurona (zakres_za_krotki).
    await otworz();
    await dodaj([plikPgeTrzy], 1);
    sprawdz(w("pge_ebok, trzy miesiące: zakres_za_krotki (forma „kilka”) jak w trybie Taurona"), (await tekstEl("#zakres")).startsWith(TEKST.zakres_za_krotki.kilka.replace("{n}", "3")), await tekstEl("#zakres"));
    await przezKroki("pge_ebok, trzy miesiące", true, "jan", "wyslane_potwierdzenie_bez_raportu");
    // Arkusz Enei za jeden miesiąc: te same teksty „bez raportu” (ekran po wysłaniu sprawdza też część ogólna próby).
    await otworz();
    await dodaj([plikEnea], 1);
    await przezKroki("enea_portal, jeden miesiąc", true, "jan", "wyslane_potwierdzenie_bez_raportu");

    // 6. Układ z importem od 6 miesięcy ma teksty podstawowe (pge_ebok za 12 miesięcy, „Pobierz dane” za 6).
    await otworz();
    await dodaj([plikPge], 1);
    t = await teksty();
    sprawdz(w("pge_ebok, 12 miesięcy: teksty zwykłe, ramka schowana"), zgodne(t, ZWYKLE, true), JSON.stringify(t));
    await otworz();
    await dodaj([plikDaneSzescMiesiecy], 1);
    t = await teksty();
    sprawdz(w("pobierz dane, 6 miesięcy: teksty zwykłe, ramka schowana"), zgodne(t, ZWYKLE, true), JSON.stringify(t));

    // Pomoc pod listą miesięcy: przy 1–5 pełnych miesiącach i przy nieznanym układzie bez zdania o porównaniu z fakturą.
    const pomocMiesiaca = async (opis, bezRaportu) => {
      await naKrok(2);
      const tekst = await tekstEl("#faktura-miesiac-pomoc");
      sprawdz(w(`${opis}, krok 2: pomoc pod listą miesięcy ${bezRaportu ? "faktura_miesiac_pomoc_bez_raportu" : "faktura_miesiac_pomoc"}`),
        (await widoczny("#faktura-miesiac-pomoc")) && tekst === (bezRaportu ? TEKST.faktura_miesiac_pomoc_bez_raportu : TEKST.faktura_miesiac_pomoc), tekst);
      await naKrok(1);
    };
    await otworz();
    await dodaj([plikStyczen], 1);
    await pomocMiesiaca("jeden pełny miesiąc", true);
    await otworz();
    await dodaj([plikPiecMiesiecy], 1);
    await pomocMiesiaca("pięć pełnych miesięcy", true);
    await dodaj([plikCzerwiec], 2);
    await pomocMiesiaca("po dodaniu pliku z szóstym miesiącem", false);
    await otworz();
    await dodaj([plikDaneSzescMiesiecy], 1);
    await pomocMiesiaca("pobierz dane, 6 miesięcy", false);
    await otworz();
    await dodaj([plikNieznanyMiesiac], 1);
    await pomocMiesiaca("układ nieznany z pełnym miesiącem", true);
    // Nieznany układ bez pełnego miesiąca: uwaga o fakturze mówi o braku miesiąca, a nie o okresie spoza danych.
    await otworz();
    await dodaj([plikNieznanyDziesiecDni], 1);
    await naKrok(2);
    await klik('input[name="system_rozliczenia"][value="net_billing_rce"]');
    await klik('input[name="sprzedawca"][value="tauron_sprzedaz"]');
    await klik("#p-okres-inny");
    for (const [od, doDnia] of [["2026-10-01", "2026-10-31"], ["2026-10-02", "2026-10-09"]]) {
      await wpisz("#p-okres_od", od);
      await wpisz("#p-okres_do", doDnia);
      await spokoj();
      const uwaga = await tekstEl("#faktura-poza-zakresem");
      sprawdz(w(`układ nieznany bez pełnego miesiąca, okres ${od} do ${doDnia}: tylko uwaga faktura_r_poza_zakresem_bez_miesiaca`),
        (await widoczny("#faktura-poza-zakresem")) && uwaga === TEKST.faktura_r_poza_zakresem_bez_miesiaca && uwaga !== TEKST.faktura_r_poza_zakresem && !(await widoczny("#faktura-okres-inny")), uwaga);
    }

    // 6b. Plik o nieznanym układzie, z jednym pełnym miesiącem i bez pełnego miesiąca: zgoda i adres bez obietnicy raportu
    // (zgoda_bez_nieznany, wysylka_adres_pomoc_nieznany), wstęp kroku 4 podstawowy, ramka schowana. Zamiana pliku na plik Taurona
    // i z powrotem zmienia brzmienia w obie strony, także między „nieznany” a „bez raportu” (stany się wykluczają).
    // Plik „Pobierz dane” za jeden miesiąc ma teksty „bez raportu” jak Enea.
    await otworz();
    await dodaj([plikNieznanyMiesiac], 1);
    sprawdz(w("układ bez importu (nieznany), jeden pełny miesiąc: krok 5"), await naKrok(5));
    t = await teksty();
    sprawdz(w("układ bez importu (nieznany), jeden pełny miesiąc: teksty „nieznany”, wstęp zwykły, ramka schowana"), zgodne(t, NIEZNANY, true), JSON.stringify(t));
    sprawdz(w("nieznany, jeden pełny miesiąc, krok 5: zdanie przy zgodzie zgoda_bez_nieznany widoczne"), (await widoczny(SEL.zgoda)) && (await tekstEl(SEL.zgoda)) === TEKST.zgoda_bez_nieznany, await tekstEl(SEL.zgoda));
    // Plik o nieznanym układzie wymaga potwierdzenia podglądu, żeby przejść do kroku 6.
    await klik("#p-potwierdzenie");
    sprawdz(w("nieznany, jeden pełny miesiąc, krok 6: pomoc pola adresu wysylka_adres_pomoc_nieznany widoczna"),
      (await naKrok(6)) && (await widoczny(SEL.adres)) && (await tekstEl(SEL.adres)) === TEKST.wysylka_adres_pomoc_nieznany, await tekstEl(SEL.adres));
    await naKrok(1);
    await zamienPliki([plikRok]);
    t = await teksty();
    sprawdz(w("zamiana pliku nieznany na plik Taurona (12 miesięcy): teksty zwykłe"), zgodne(t, ZWYKLE, true), JSON.stringify(t));
    await zamienPliki([plikNieznanyMiesiac]);
    t = await teksty();
    sprawdz(w("zamiana pliku Taurona z powrotem na nieznany: teksty „nieznany”"), zgodne(t, NIEZNANY, true), JSON.stringify(t));
    await zamienPliki([plikStyczen]);
    t = await teksty();
    sprawdz(w("zamiana pliku nieznany na plik Taurona (jeden miesiąc): teksty „bez raportu”, ramka widoczna"), zgodne(t, BEZ, false), JSON.stringify(t));
    await zamienPliki([plikNieznanyMiesiac]);
    t = await teksty();
    sprawdz(w("zamiana pliku „bez raportu” na nieznany: teksty „nieznany”, ramka schowana"), zgodne(t, NIEZNANY, true), JSON.stringify(t));
    await otworz();
    await dodaj([plikNieznanyDziesiecDni], 1);
    t = await teksty();
    sprawdz(w("układ bez importu (nieznany) bez pełnego miesiąca: teksty „nieznany”, wstęp zwykły, ramka schowana"), zgodne(t, NIEZNANY, true), JSON.stringify(t));
    await otworz();
    await dodaj([plikDane], 1);
    await naKrok(5);
    t = await teksty();
    sprawdz(w("pobierz dane, jeden miesiąc: teksty „bez raportu”, ramka widoczna w stanie strony"), zgodne(t, BEZ, false), JSON.stringify(t));

    // 7. Braki z faktury w trybie ogólnym: „Dalej” stoi w krokach 2 i 3 (dotąd sprawdzone w trybie Taurona).
    await otworz();
    await dodaj([plikDane], 1);
    await dalej();
    sprawdz(w("tryb ogólny: z kroku 1 „Dalej” przechodzi do kroku 2"), (await krok()) === 2);
    await dalej();
    let st = await stanKreatora();
    sprawdz(w("tryb ogólny, krok 2 bez danych z faktury: „Dalej” stoi, komunikat z polami kroku 2"),
      st.krok === 2 && st.komunikat === `${POCZATEK_BEZ}sposób wyceny energii oddanej, sprzedawca, miesiąc faktury${KONIEC}`, JSON.stringify(st));
    await uzupelnijBraki([2]);
    await dalej();
    sprawdz(w("tryb ogólny: po uzupełnieniu kroku 2 „Dalej” przechodzi do kroku 3"), (await krok()) === 3);
    await dalej();
    st = await stanKreatora();
    sprawdz(w("tryb ogólny, krok 3 bez danych z faktury: „Dalej” stoi, komunikat z polami kroku 3"),
      st.krok === 3 && st.komunikat === `${POCZATEK_BEZ}rodzaj ceny, grupa taryfowa, cena energii${KONIEC}`, JSON.stringify(st));
    await uzupelnijBraki([3]);
    await dalej();
    sprawdz(w("tryb ogólny: po uzupełnieniu kroku 3 „Dalej” przechodzi do kroku 4"), (await krok()) === 4);

    // 8. Opusty przy 1–5 pełnych miesiącach (Taurona): „Dalej” stoi w kroku 2 z tekstem faktura_opusty_za_krotko, który stoi też pod
    // pytaniem o system rozliczenia zamiast faktura_opusty. Powrót do net-billingu przepuszcza, a dodanie pliku, po którym jest 12
    // miesięcy, przywraca faktura_opusty i przepuszcza opusty; usunięcie tego pliku znów zatrzymuje.
    const OPUSTY_TEKST = '[data-pole="system_rozliczenia"] .uwaga';
    const dalejIKrok = async () => {
      await dalej();
      return krok();
    };
    const fokusNaSystemie = () => js("document.activeElement?.name === 'system_rozliczenia'");
    const wybierzSystem = async (system) => {
      await klik(`input[name="system_rozliczenia"][value="${system}"]`);
      await poPrzeliczeniu();
    };
    const plikPierwszy = async (sciezki, ile) => {
      await otworz();
      await dodaj(sciezki, ile);
      await naKrok(2);
    };
    await plikPierwszy([plikPiecMiesiecy], 1);
    await wybierzSystem("opusty");
    sprawdz(w("opusty, pięć miesięcy Taurona: pod pytaniem o system faktura_opusty_za_krotko zamiast faktura_opusty"),
      (await widoczny(OPUSTY_TEKST)) && (await tekstEl(OPUSTY_TEKST)) === TEKST.faktura_opusty_za_krotko, await tekstEl(OPUSTY_TEKST));
    await dalej();
    st = await stanKreatora();
    sprawdz(w("opusty, pięć miesięcy Taurona: „Dalej” stoi w kroku 2 z tekstem faktura_opusty_za_krotko i fokusem na pytaniu o system"),
      st.krok === 2 && st.komunikat === TEKST.faktura_opusty_za_krotko && (await fokusNaSystemie()), JSON.stringify(st));
    sprawdz(w("opusty, pięć miesięcy Taurona: zapis i wysyłka niemożliwe, powód faktura_opusty_za_krotko"),
      !(await zapisMozliwy()) && (await tekstEl("#zapis-powod")) === TEKST.faktura_opusty_za_krotko, await tekstEl("#zapis-powod"));
    await wybierzSystem("net_billing_rce");
    // Komunikat kroku 2 zostaje widoczny, ale ma już aktualną treść: braki z faktury zamiast tekstu o opustach.
    sprawdz(w("powrót do net-billingu: tekst o opustach znika, a komunikat kroku 2 zmienia treść na braki z faktury"),
      !(await widoczny(OPUSTY_TEKST)) && (await tekstEl("#krok-faktura .kreator-komunikat")).startsWith(POCZATEK_BEZ), await tekstEl("#krok-faktura .kreator-komunikat"));
    sprawdz(w("powrót do net-billingu: „Dalej” przepuszcza (krok 3), a zapis jest możliwy po uzupełnieniu faktury"),
      (await naKrok(3)) && (await krok()) === 3);
    await naKrok(2);
    await wybierzSystem("opusty");
    await dalej();
    sprawdz(w("opusty po powrocie z net-billingu, pięć miesięcy: „Dalej” znów stoi w kroku 2"), (await krok()) === 2 && (await stanKreatora()).komunikat === TEKST.faktura_opusty_za_krotko);
    await naKrok(1);
    await dodaj([plikSiedemMiesiecy], 2);
    await naKrok(2);
    sprawdz(w("opusty, po dodaniu pliku, po którym jest 12 miesięcy: pod pytaniem o system znów faktura_opusty, komunikat kroku 2 zniknął"),
      (await widoczny(OPUSTY_TEKST)) && (await tekstEl(OPUSTY_TEKST)) === TEKST.faktura_opusty && !(await widoczny("#krok-faktura .kreator-komunikat")), await tekstEl(OPUSTY_TEKST));
    await dalej();
    sprawdz(w("opusty, 12 miesięcy: „Dalej” z kroku 2 przechodzi (krok 4, krok 3 pominięty)"), (await krok()) === 4);
    sprawdz(w("opusty, 12 miesięcy: zapis możliwy"), await zapisMozliwy());
    await naKrok(1);
    await js("[...document.querySelectorAll('.plik')].find((e) => e.textContent.includes('siedem_miesiecy.csv')).querySelector('button').click()");
    await poOdczycie();
    await naKrok(2);
    sprawdz(w("opusty, po usunięciu tego pliku: znów faktura_opusty_za_krotko i zapis niemożliwy"),
      (await tekstEl(OPUSTY_TEKST)) === TEKST.faktura_opusty_za_krotko && !(await zapisMozliwy()), await tekstEl(OPUSTY_TEKST));
    // Układy z importem: opusty przy arkuszu Enei i pliku „Pobierz dane” za jeden miesiąc też stoją w kroku 2; układ bez importu
    // (plik o nieznanym układzie) bez zmian.
    await plikPierwszy([plikEnea], 1);
    await wybierzSystem("opusty");
    await dalej();
    sprawdz(w("opusty, enea_portal, jeden miesiąc: „Dalej” stoi w kroku 2 z tekstem faktura_opusty_za_krotko"),
      (await krok()) === 2 && (await stanKreatora()).komunikat === TEKST.faktura_opusty_za_krotko);
    await plikPierwszy([plikDane], 1);
    await wybierzSystem("opusty");
    await dalej();
    sprawdz(w("opusty, układ „Pobierz dane”, jeden miesiąc: „Dalej” stoi w kroku 2 z tekstem faktura_opusty_za_krotko"),
      (await krok()) === 2 && (await stanKreatora()).komunikat === TEKST.faktura_opusty_za_krotko);
    await plikPierwszy([plikNieznanyMiesiac], 1);
    await wybierzSystem("opusty");
    await dalej();
    sprawdz(w("opusty, plik o nieznanym układzie, jeden miesiąc: „Dalej” przechodzi, tekst faktura_opusty_nieznany"), (await krok()) === 4 && (await tekstEl(OPUSTY_TEKST)) === TEKST.faktura_opusty_nieznany);

    // 9. Plik pge_ebok albo enea_portal z jednym kierunkiem energii: „Dalej” stoi w kroku 1 z tekstem ogolny_zakres_kierunek, zapisu i
    // wysyłki nie ma; po dodaniu drugiego kierunku w drugim pliku „Dalej” przechodzi.
    await otworz();
    await dodaj([plikPgePobor], 1);
    sprawdz(w("pge_ebok, jeden kierunek: w opisie zakresu ogolny_zakres_kierunek"), (await tekstEl("#zakres")).startsWith(TEKST.ogolny_zakres_kierunek), await tekstEl("#zakres"));
    await dalej();
    st = await stanKreatora();
    sprawdz(w("pge_ebok, jeden kierunek: „Dalej” stoi w kroku 1 z tekstem ogolny_zakres_kierunek i fokusem na komunikacie"),
      st.krok === 1 && st.komunikat === TEKST.ogolny_zakres_kierunek && st.fokus === "komunikat", JSON.stringify(st));
    sprawdz(w("pge_ebok, jeden kierunek: zapis i wysyłka niemożliwe, powód ogolny_zakres_kierunek"),
      !(await zapisMozliwy()) && (await tekstEl("#zapis-powod")) === TEKST.ogolny_zakres_kierunek, await tekstEl("#zapis-powod"));
    await dodaj([plikPgeOddanie], 2);
    sprawdz(w("pge_ebok, po dodaniu drugiego kierunku: komunikat kroku 1 znika, a „Dalej” przechodzi"), (await dalejIKrok()) === 2);
    await uzupelnijBraki();
    sprawdz(w("pge_ebok, po dodaniu drugiego kierunku: zapis możliwy"), await zapisMozliwy());
    await otworz();
    await dodaj([plikEneaPobor], 1);
    await dalej();
    st = await stanKreatora();
    sprawdz(w("enea_portal, jeden kierunek: „Dalej” stoi w kroku 1 z tekstem ogolny_zakres_kierunek, zapis niemożliwy"),
      st.krok === 1 && st.komunikat === TEKST.ogolny_zakres_kierunek && !(await zapisMozliwy()), JSON.stringify(st));
    sprawdz(w(`${px} px: bez poziomego przewijania`), await bezPrzewijaniaWPoziomie(px));
  };
  // 6e. Pamięć odpowiedzi o cenie energii przy zmianach sprzedawcy, rodzaju ceny i grupy, komunikat o pustej cenie
  // dynamicznej, wskazówki o nazwach stref i o opłacie handlowej. Raz, na zwykłym ekranie; nowe zdania także przy 390 px.
  const probaStanuCeny = async () => {
    const w = (opis) => `komputer, stan ceny: ${opis}`;
    const radio = (nazwa, wartosc) => klik(`input[name="${nazwa}"][value="${wartosc}"]`);
    const sprzedawca = (wartosc) => radio("sprzedawca", wartosc);
    const rodzaj = (wartosc) => radio("rodzaj_ceny", wartosc);
    const taryfa = (wartosc) => radio("taryfa", wartosc);
    // Zaznaczony rodzaj ceny, źródło ceny i grupa oraz wartości pól ceny w kolejności.
    const cena = () => js(`({ rodzaj: document.querySelector('input[name="rodzaj_ceny"]:checked')?.value ?? '', umowa: document.querySelector('input[name="rodzaj_umowy"]:checked')?.value ?? '',
      grupa: document.querySelector('input[name="taryfa"]:checked')?.value ?? '', pola: [...document.querySelectorAll('#cena-pola input')].map((e) => e.value) })`);
    const stan = (rodzajCeny, ...pola) => (c) => c.rodzaj === rodzajCeny && JSON.stringify(c.pola) === JSON.stringify(pola);
    const sprawdzCene = async (opis, warunek) => {
      const c = await cena();
      sprawdz(w(opis), warunek(c), JSON.stringify(c));
    };
    const wpiszStrefy = async (...ceny) => {
      for (const [i, c] of ceny.entries()) await wpisz(`#p-cena-${i}`, c, "input");
    };
    const G13 = ["0,71", "0,93", "0,42"];
    const G13_JSON = JSON.stringify(["0.71", "0.93", "0.42"]);
    const faktury = async () => JSON.parse((await zPodgladu("faktury.json")) || "{}").raport ?? {};
    const plikDwaMiesiace = plik("eLicznik_dwa_miesiace.csv", generuj({ od: "2026-01-01", do: "2026-02-28", ziarno: 5 }).surowy);
    biezacaSzerokosc = 1280;
    await szerokosc(1280);

    // P1: cena stała G11, po ostrzeżeniu o niezgodnej grupie G13 na tym samym ekranie, Pstryk i z powrotem Tauron.
    await otworz();
    await ustawPliki([plikDwaMiesiace]);
    await naKrok(3);
    await rodzaj("stala");
    await taryfa("g11");
    sprawdz(w("plik ze strefami G13 i grupa G11: przy liście grup faktura_taryfa_niezgodna"), (await tekstEl("#taryfa-blad")) === TEKST.faktura_taryfa_niezgodna, await tekstEl("#taryfa-blad"));
    await wpisz("#p-cena", "0,61", "input");
    await taryfa("g13");
    await sprawdzCene("zmiana G11 na G13: trzy puste pola stref, bez ceny z G11", stan("stala", "", "", ""));
    await wpiszStrefy(...G13);
    await sprzedawca("pstryk");
    await sprawdzCene("Pstryk po cenie stałej Taurona: cena dynamiczna i puste pole", stan("dynamiczna", ""));
    await sprzedawca("tauron_sprzedaz");
    await sprawdzCene("z powrotem Tauron: cena stała, G13 i trzy stawki na miejscach", (c) => stan("stala", ...G13)(c) && c.grupa === "g13");
    sprawdz(w("krok 5 osiągnięty z trzema stawkami G13"), await naKrok(5));
    let f = await faktury();
    sprawdz(w("podgląd faktury.json: cena stała i trzy stawki G13"), f.rodzaj_ceny === "stala" && f.taryfa === "g13" && JSON.stringify(f.cena_energii_netto_zl_kwh) === G13_JSON, JSON.stringify(f));
    await naKrok(6);
    const wyslano = await wyslijZAdresem(`proba@${D}`);
    const zip = await zipZadania();
    const wZipie = zip ? jsonZip(zip, "faktury.json").raport : null;
    sprawdz(w("wysłany ZIP: faktury.json z trzema stawkami G13"), wyslano === 1 && wZipie?.taryfa === "g13" && JSON.stringify(wZipie?.cena_energii_netto_zl_kwh) === G13_JSON, JSON.stringify([wyslano, wZipie]));

    // Ciąg dalszy P1 na świeżej stronie: po wysłaniu formularz nie jest już dostępny.
    await otworz();
    await ustawPliki([plikDwaMiesiace]);
    await naKrok(3);
    await rodzaj("stala");
    await taryfa("g11");
    await wpisz("#p-cena", "0,61", "input");
    await taryfa("g13");
    await wpiszStrefy(...G13);
    await sprzedawca("pstryk");
    await sprzedawca("tauron_sprzedaz");
    await taryfa("g11");
    await sprawdzCene("u Taurona znów stała i G11: w polu 0,61", stan("stala", "0,61"));
    await rodzaj("dynamiczna");
    await sprawdzCene("cena dynamiczna u Taurona: pole puste", stan("dynamiczna", ""));

    // P4: średnia dynamiczna osobno u każdego sprzedawcy.
    await otworz();
    await ustawPliki([plikDwaMiesiace]);
    await naKrok(3);
    await rodzaj("dynamiczna");
    await taryfa("g13");
    await wpisz("#p-cena", "0,37", "input");
    await sprzedawca("pge_obrot");
    await sprawdzCene("PGE po średniej Taurona: pole puste", stan("dynamiczna", ""));
    await wpisz("#p-cena", "0,48", "input");
    await sprzedawca("tauron_sprzedaz");
    await sprawdzCene("z powrotem Tauron: wraca 0,37", stan("dynamiczna", "0,37"));
    await sprzedawca("pge_obrot");
    await sprawdzCene("z powrotem PGE: wraca 0,48", stan("dynamiczna", "0,48"));

    // P5: brak odpowiedzi o rodzaju ceny wraca po Pstryku.
    await otworz();
    await ustawPliki([plikDwaMiesiace]);
    await naKrok(3);
    await sprzedawca("pstryk");
    await sprawdzCene("Pstryk bez wcześniejszej odpowiedzi: cena dynamiczna", stan("dynamiczna", ""));
    await sprzedawca("tauron_sprzedaz");
    f = await faktury();
    await sprawdzCene("z powrotem Tauron: żaden rodzaj ceny nie jest zaznaczony", (c) => c.rodzaj === "");
    sprawdz(w("z powrotem Tauron: w faktury.json jest sprzedawca, a nie ma rodzaj_ceny"), f.sprzedawca === "tauron_sprzedaz" && !("rodzaj_ceny" in f), JSON.stringify(f));

    // Pusta średnia dynamiczna zatrzymuje krok 3.
    await taryfa("g13");
    await rodzaj("dynamiczna");
    await dalej();
    sprawdz(w("pusta średnia dynamiczna: „Dalej” zostaje w kroku 3, fokus na polu ceny"), (await krok()) === 3 && (await fokusId()) === "p-cena", `${await krok()} ${await fokusId()}`);
    await wpisz("#p-cena", "0,37", "input");
    await dalej();
    sprawdz(w("po wpisaniu średniej „Dalej” przechodzi"), (await krok()) === 4, String(await krok()));

    // „Wstecz” i inny miesiąc faktury niczego nie zmieniają.
    await wstecz();
    await rodzaj("stala");
    await radio("rodzaj_umowy", "oferta");
    await wpiszStrefy(...G13);
    const przed = JSON.stringify(await cena());
    await wstecz();
    const miesiace = await js("[...document.querySelector('#p-okres-lista').options].map((o) => o.value).filter((v) => /^\\d/.test(v))");
    const wybrany = await js("document.querySelector('#p-okres-lista').value");
    const inny = miesiace.find((m) => m !== wybrany);
    await wpisz("#p-okres-lista", inny ?? "");
    const okresOd = String((await faktury()).okres_od);
    await dalej();
    sprawdz(w("„Wstecz” i zmiana miesiąca faktury: rodzaj ceny, źródło, grupa i trzy stawki bez zmian"), Boolean(inny) && okresOd === `${inny}-01` && (await krok()) === 3 && JSON.stringify(await cena()) === przed,
      JSON.stringify([miesiace, wybrany, okresOd, await cena()]));

    // faktura_oplata_handlowa: przy cenie stałej bez źródła „taryfa”, nie u Pstryka.
    const oplata = () => widoczny('[data-tekst="faktura_oplata_handlowa"]');
    for (const [opis, umowa, widac] of [["oferta", "oferta", true], ["„nie wiem”", "nie_wiem", true], ["taryfa", "taryfa_ure", false]]) {
      await radio("rodzaj_umowy", umowa);
      sprawdz(w(`opłata handlowa, źródło ceny ${opis}: zdanie ${widac ? "widoczne" : "schowane"}`), (await oplata()) === widac && (!widac || (await tekstEl('[data-tekst="faktura_oplata_handlowa"]')) === TEKST.faktura_oplata_handlowa));
    }
    await radio("rodzaj_umowy", "oferta");
    await sprzedawca("pstryk");
    await sprzedawca("tauron_sprzedaz");
    await sprawdzCene("Tauron, „oferta”, Pstryk i z powrotem Tauron: wraca „oferta”", (c) => c.rodzaj === "stala" && c.umowa === "oferta");
    await rodzaj("dynamiczna");
    sprawdz(w("opłata handlowa, cena dynamiczna: zdanie schowane"), !(await oplata()));
    await sprzedawca("pstryk");
    await rodzaj("stala");
    sprawdz(w("opłata handlowa, Pstryk z ceną stałą: zdanie schowane"), (await krok()) === 3 && !(await oplata()) && (await widoczny('[data-pole="rodzaj_umowy"]')));
    await otworz();
    await ustawPliki([plikDwaMiesiace]);
    await naKrok(3);
    await rodzaj("stala");
    sprawdz(w("opłata handlowa, brak odpowiedzi o źródle ceny: zdanie widoczne"), (await oplata()) && (await cena()).umowa === "");
    await szerokosc(390);
    sprawdz(w("390 px, zdanie o opłacie handlowej: bez poziomego przewijania"), (await oplata()) && (await bezPrzewijaniaWPoziomie(390)));
    await szerokosc(1280);

    // Zmiana operatora z Taurona na PGE przy G13: zostaje wszystko poza grupą.
    await otworz();
    await dodaj([plikNieznany], 1);
    await ustawListe("#operator-pliku", "tauron_dystrybucja");
    await naKrok(3);
    await rodzaj("stala");
    await radio("rodzaj_umowy", "oferta");
    await taryfa("g13");
    await wpiszStrefy(...G13);
    await naKrok(1);
    await ustawListe("#operator-pliku", "pge_dystrybucja");
    await naKrok(3);
    await sprawdzCene("operator PGE po G13: rodzaj ceny, źródło i trzy stawki zostają, grupa bez wyboru", (c) => stan("stala", ...G13)(c) && c.umowa === "oferta" && c.grupa === "");
    sprawdz(w("operator PGE po G13: przy liście grup faktura_taryfa_po_zmianie"), (await tekstEl("#taryfa-blad")) === TEKST.faktura_taryfa_po_zmianie, await tekstEl("#taryfa-blad"));

    // Wskazówki o nazwach stref (plik „Pobierz dane” z oznaczeniami G13).
    const wskazowki = async () => [await widoczny("#strefy-nazwy-pomoc"), await widoczny("#strefy-nazwy-pomoc-3")];
    const sprawdzWskazowki = async (opis, dwie, trzy, liczbaPol) => {
      const stanWskazowek = await wskazowki();
      const pola = (await cena()).pola.length;
      sprawdz(w(opis), JSON.stringify(stanWskazowek) === JSON.stringify([dwie, trzy]) && pola === liczbaPol, JSON.stringify([stanWskazowek, pola]));
    };
    await otworz();
    await dodaj([plikDaneT], 1);
    await naKrok(3);
    await rodzaj("stala");
    await taryfa("g13");
    await sprawdzWskazowki("G13: tylko strefy_nazwy_pomoc_3 przy trzech polach", false, true, 3);
    sprawdz(w("G13: tekst wskazówki strefy_nazwy_pomoc_3"), (await tekstEl("#strefy-nazwy-pomoc-3")) === TEKST.strefy_nazwy_pomoc_3);
    await szerokosc(390);
    sprawdz(w("390 px, wskazówka stref G13: bez poziomego przewijania"), (await widoczny("#strefy-nazwy-pomoc-3")) && (await bezPrzewijaniaWPoziomie(390)));
    await szerokosc(1280);
    for (const grupa of ["g12", "g12w"]) {
      await taryfa(grupa);
      await sprawdzWskazowki(`${grupa}: tylko strefy_nazwy_pomoc przy dwóch polach`, true, false, 2);
    }
    await taryfa("g13");
    await wpiszStrefy("0,71", "0,71", "0,71");
    sprawdz(w("równe stawki w strefach: bez uwagi o kolejności cen"), !(await widoczny("#faktura-ceny-kolejnosc")) && (await cena()).pola.join(" ") === "0,71 0,71 0,71");
    await wpiszStrefy(...G13);
    await taryfa("g12");
    await sprawdzWskazowki("G13 zmienione na G12 przy trzech cenach: żadnej z dwóch wskazówek", false, false, 3);

    // Wyjście i powrót „wstecz”: przeglądarka nie zaznacza opcji z poprzedniej wizyty. Stronę trzeba wczytać
    // od nowa (nie z kopii w pamięci przeglądarki), bo tylko wtedy przywracałaby stan formularza.
    await otworz();
    await ustawPliki([plikDwaMiesiace]);
    await naKrok(3);
    await sprzedawca("pstryk");
    await rodzaj("stala");
    await wpisz("#p-cena", "0,61", "input");
    const wybory = () => js(`({ sprzedawca: document.querySelector('input[name="sprzedawca"]:checked')?.value ?? '',
      rodzaj: document.querySelector('input[name="rodzaj_ceny"]:checked')?.value ?? '', pola: [...document.querySelectorAll('#cena-pola input')].map((e) => e.value) })`);
    const przedWyjsciem = await wybory();
    sprawdz(w("przed wyjściem ze strony: Pstryk, cena stała i wpisana cena"), JSON.stringify(przedWyjsciem) === JSON.stringify({ sprzedawca: "pstryk", rodzaj: "stala", pola: ["0,61"] }), JSON.stringify(przedWyjsciem));
    await otworz(`${ADRES}style.css`);
    const historia = await strona("Page.getNavigationHistory");
    const odPowrotu = zdarzenia.length;
    await strona("Page.navigateToHistoryEntry", { entryId: historia.entries[historia.currentIndex - 1].id });
    if (!await czekajNa(async () => zdarzenia.slice(odPowrotu).some((z) => z.method === "Page.loadEventFired"), 15000)) przekroczenia["załadowanie strony"]++;
    await spokoj(true);
    const nawigacja = await js("performance.getEntriesByType('navigation')[0].type");
    const poPowrocie = await wybory();
    sprawdz(w("powrót „wstecz” wczytuje stronę od nowa"), nawigacja === "back_forward" && (await js("location.href")) === ADRES, nawigacja);
    sprawdz(w("po powrocie „wstecz”: żaden sprzedawca ani rodzaj ceny nie jest zaznaczony, pole ceny puste"),
      poPowrocie.sprzedawca === "" && poPowrocie.rodzaj === "" && poPowrocie.pola.every((v) => v === ""), JSON.stringify(poPowrocie));

    // Zgoda, pozostałe pola do zaznaczenia, daty i listy wyboru po „wstecz” mają stan początkowy. Wartości ustawiamy
    // wprost w polach (przeglądarka zapamiętuje to, co w nich jest), a porównujemy ze stanem świeżej strony, bez plików
    // i po ich dodaniu.
    const stanPol = async () => JSON.parse(await js(`JSON.stringify([...document.querySelectorAll('input[type=checkbox], input[type=radio], input[type=date], select')]
      .map((e, i) => [i + ' ' + (e.id || e.name || e.closest('[data-miesiac]')?.dataset.miesiac || e.dataset.akcja), e.type === 'checkbox' || e.type === 'radio' ? e.checked : e.value]))`));
    const rozne = (a, b) => b.filter((p, i) => JSON.stringify(p) !== JSON.stringify(a[i])).map((p) => `${p[0]}=${p[1]}`);
    await otworz();
    const bezPlikow = await stanPol();
    await ustawPliki([plikDwaMiesiace]);
    const zPlikami = await stanPol();
    await js(`(() => { for (const e of document.querySelectorAll('input[type=checkbox]')) { e.disabled = false; e.checked = true; }
      for (const e of document.querySelectorAll('input[type=date]')) e.value = '2026-01-15';
      for (const e of document.querySelectorAll('select')) if (e.options.length > 1) e.selectedIndex = e.options.length - 1; })()`);
    const zmienione = rozne(zPlikami, await stanPol()).map((s) => s.split(" ")[1].split("=")[0]);
    sprawdz(w("przed wyjściem: zmienione zgoda, potwierdzenie, korekta, „inny okres”, obie daty, listy i zmiany w instalacji"),
      ["p-zgoda", "p-potwierdzenie", "p-korekta", "p-okres-inny", "p-okres_od", "p-okres_do", "p-okres-lista", "w-operator", "w-odcisk", "okres_miesiac", "magazyn_od", "zmiany-0", "p-zmiana-0", "p-zmiana-2"].every((n) => zmienione.includes(n)), zmienione.join(", "));
    await otworz(`${ADRES}style.css`);
    const historiaPol = await strona("Page.getNavigationHistory");
    const odPowrotuPol = zdarzenia.length;
    await strona("Page.navigateToHistoryEntry", { entryId: historiaPol.entries[historiaPol.currentIndex - 1].id });
    if (!await czekajNa(async () => zdarzenia.slice(odPowrotuPol).some((z) => z.method === "Page.loadEventFired"), 15000)) przekroczenia["załadowanie strony"]++;
    await spokoj(true);
    sprawdz(w("drugi powrót „wstecz” wczytuje stronę od nowa"), (await js("performance.getEntriesByType('navigation')[0].type")) === "back_forward");
    const poWstecz = await stanPol();
    sprawdz(w("po „wstecz”: pola do zaznaczenia, daty i listy w stanie początkowym"), poWstecz.length === bezPlikow.length && rozne(bezPlikow, poWstecz).length === 0, rozne(bezPlikow, poWstecz).join(", "));
    await ustawPliki([plikDwaMiesiace]);
    const poDodaniu = await stanPol();
    sprawdz(w("po „wstecz” i dodaniu pliku: pola jak na świeżej stronie z tym plikiem"), poDodaniu.length === zPlikami.length && rozne(zPlikami, poDodaniu).length === 0, rozne(zPlikami, poDodaniu).join(", "));
  };
  await proba014("komputer", 1280);
  await proba015("komputer", 1280);
  await probaMiesiacaFaktury("komputer", 1280);
  await probaBezRaportu("komputer", 1280);
  await probaOdpowiedzi("komputer", 1280, { nazwa: "tauron", plikDanych: plikDwanascie, operator: "Tauron Dystrybucja", grupa: "g13", strefy: TEKSTY.strefy_g13 });
  await probaOdpowiedziBraki("komputer", 1280);
  await probaUwagOkresu("komputer", 1280);
  await probaListyIPodgladu("komputer", 1280);
  await probaPoprawPoUwadze("komputer", 1280);
  await probaStanuCeny();
  if (CZESC !== "kreator") {
    await probaOgolna("komputer", 1280);
    await probaWiadomosci("komputer", 1280);
    await probaNowychPol("komputer", 1280);
    await probaSerii("komputer", 1280);
    await probaPrzedBilansem("komputer", 1280);
    await probaZmianyGrupy("komputer", 1280);
    await probaTrzechTekstow("komputer", 1280);
    await probaUwagNieznanego("komputer", 1280);
    await probaOdpowiedzi("komputer", 1280, { nazwa: "pge", plikDanych: plikPge, operator: "PGE Dystrybucja", grupa: "g12", strefy: TEKSTY.strefy_g12 });
    await probaWyscigu();
    await probaBombyZip();
  }

  // 7. Telefon: 390 px i ekran dotykowy z emulacji DevTools (pointer: coarse).
  await strona("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await szerokosc(390);
  await otworz();
  sprawdz("telefon: emulacja dotyku daje pointer: coarse", await js("matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches"));
  await probaKreatora("telefon", 390);
  await proba014("telefon", 390);
  await proba015("telefon", 390);
  await probaMiesiacaFaktury("telefon", 390);
  await probaBezRaportu("telefon", 390);
  await probaOdpowiedzi("telefon", 390, { nazwa: "tauron", plikDanych: plikDwanascie, operator: "Tauron Dystrybucja", grupa: "g13", strefy: TEKSTY.strefy_g13 });
  await probaOdpowiedziBraki("telefon", 390);
  await probaUwagOkresu("telefon", 390);
  await probaListyIPodgladu("telefon", 390);
  await probaPoprawPoUwadze("telefon", 390);
  if (CZESC !== "kreator") {
    await probaOgolna("telefon", 390);
    await probaWiadomosci("telefon", 390);
    await probaNowychPol("telefon", 390);
    await probaSerii("telefon", 390);
    await probaPrzedBilansem("telefon", 390);
    await probaZmianyGrupy("telefon", 390);
    await probaTrzechTekstow("telefon", 390);
    await probaUwagNieznanego("telefon", 390);
    await probaOdpowiedzi("telefon", 390, { nazwa: "pge", plikDanych: plikPge, operator: "PGE Dystrybucja", grupa: "g12", strefy: TEKSTY.strefy_g12 });
  }
  await strona("Emulation.setTouchEmulationEnabled", { enabled: false });
  await szerokosc(1280);
  biezacaSzerokosc = 1280;

  // 8. Czas przeliczenia po zmianie jednego pola przy czterech plikach rocznych.
  await otworz();
  await ustawPliki(plikiRoczne);
  // Zmiana pola składa zgłoszenie z gotowego odczytu plików: strona nie dekoduje plików od nowa,
  // więc największy odczyt tekstu przy zmianie pola to mały plik JSON podglądu, nie plik z licznika.
  await js("window.__najwiekszyOdczyt = 0; const dekoduj = TextDecoder.prototype.decode; TextDecoder.prototype.decode = function (b, ...r) { window.__najwiekszyOdczyt = Math.max(window.__najwiekszyOdczyt, b?.byteLength ?? 0); return dekoduj.call(this, b, ...r); };");
  const czas = await js(`(() => {
    const e = document.querySelector('#p-oplata_mocowa_zl_mies');
    const czasy = [];
    for (let i = 0; i < 7; i++) { e.value = '12,3' + i; const t0 = performance.now(); e.dispatchEvent(new Event('change', { bubbles: true })); czasy.push(performance.now() - t0); }
    czasy.sort((a, b) => a - b);
    return czasy[3];
  })()`);
  sprawdz("cztery pliki roczne przyjęte", (await js("[...document.querySelectorAll('.plakietka')].filter(e => e.textContent === 'Przyjęty').length")) === 4);
  const najwiekszyOdczyt = await js("window.__najwiekszyOdczyt");
  sprawdz("zmiana pola przy czterech plikach rocznych nie czyta plików od nowa (największy odczyt tekstu poniżej 64 KiB)", najwiekszyOdczyt > 0 && najwiekszyOdczyt < 65536, `${najwiekszyOdczyt} B`);

  await koncowe();

  return podsumowanie(`\nCzas przeliczenia po zmianie pola, 4 pliki roczne: ${czas.toFixed(0)} ms (mediana z 7)`);
}

let kodWyjscia = 3;
try {
  kodWyjscia = await proba();
} catch (blad) {
  if (wyniki.length) process.stdout.write(`${wyniki.join("\n")}\n`);
  process.stderr.write(`proba-przegladarki: próba przerwana: ${blad?.message ?? blad}\n`);
} finally {
  await sprzataj();
}
process.exit(kodWyjscia);
