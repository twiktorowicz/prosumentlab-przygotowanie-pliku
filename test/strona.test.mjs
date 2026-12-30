// Sprawdzenia bezpieczeństwa strony w kodzie (app/main.js, app/index.html): co i kiedy z niej
// wychodzi i co otwiera się w nowej karcie. Zostały tu, bo są szybkie i pilnują granicy strony.
// Zachowanie i strukturę strony sprawdza narzedzia/proba-przegladarki.mjs w prawdziwej przeglądarce:
// poza node --test, ale w CI jako osobne zadanie `proba-przegladarki`. Zostały tu też straże przed
// nieaktualnym ZIP-em: każdy z dwóch warunków osobno jest zbędny, ale usunięcie obu naraz próba
// przepuszcza (wyścig kompresji ze zmianą pola na kroku 5 albo 6).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const MAIN = readFileSync(fileURLToPath(new URL("../app/main.js", import.meta.url)), "utf8");
const HTML = readFileSync(fileURLToPath(new URL("../app/index.html", import.meta.url)), "utf8");
const CSS = readFileSync(fileURLToPath(new URL("../app/style.css", import.meta.url)), "utf8");

// main.js bez komentarzy: linie zaczynające się od „//” i komentarze na końcu linii po odstępie.
// Adresy w tekstach („https://…”) mają przed „//” dwukropek, więc zostają.
const KOD = MAIN.replace(/^[ \t]*\/\/.*\n/gm, "").replace(/[ \t]+\/\/ .*$/gm, "");

// Ciało funkcji o danej nazwie z main.js: od linii nagłówka „function nazwa(” do pierwszej linii
// „}” na początku linii. Bez wyrażenia na parametry, więc domyślne wartości z nawiasami nie
// psują wycinania; dwie definicje o tej samej nazwie to błąd testu.
function funkcja(nazwa) {
  const naglowki = [...MAIN.matchAll(new RegExp(`\\n(?:async )?function ${nazwa}\\(`, "g"))];
  assert.equal(naglowki.length, 1, `jedna definicja: ${nazwa}`);
  const koniecNaglowka = MAIN.indexOf("\n", naglowki[0].index + 1);
  assert.ok(MAIN.slice(naglowki[0].index, koniecNaglowka).endsWith("{"), `${nazwa}: nagłówek kończy się „{”`);
  const koniec = MAIN.indexOf("\n}\n", koniecNaglowka);
  assert.ok(koniec > 0, nazwa);
  return MAIN.slice(koniecNaglowka + 1, koniec);
}

// Atrybuty każdego wywołania el("a", { … }) z main.js, z liczeniem zagnieżdżonych nawiasów
// klamrowych (wstawki ${…} w szablonach); nawiasy w tekstach w cudzysłowie się nie liczą.
function atrybutyOdnosnikow() {
  const wynik = [];
  for (const m of MAIN.matchAll(/el\("a",\s*\{/g)) {
    let glebokosc = 1;
    let cudzyslow = null;
    let i = m.index + m[0].length;
    for (; i < MAIN.length && glebokosc > 0; i++) {
      const z = MAIN[i];
      if (cudzyslow) {
        if (z === "\\") i++;
        else if (z === cudzyslow) cudzyslow = null;
      } else if (z === '"' || z === "'") cudzyslow = z;
      else if (z === "{") glebokosc++;
      else if (z === "}") glebokosc--;
    }
    assert.equal(glebokosc, 0, "domknięte atrybuty el(\"a\", …)");
    wynik.push(MAIN.slice(m.index + m[0].length, i - 1));
  }
  return wynik;
}

test("pomocnicze testu: wycinanie funkcji i atrybutów odnośników działa na trudnych przypadkach", () => {
  assert.match(funkcja("wartoscMiesiaca"), /const m = /, "parametr z domyślnym obiektem");
  assert.match(funkcja("przelicz"), /zlozZgloszenie/, "parametr z domyślną wartością");
  assert.match(funkcja("wyslij"), /fetch\(/, "funkcja async");
  const repo = atrybutyOdnosnikow().find((a) => a.includes("ADRES_REPOZYTORIUM"));
  assert.match(repo, /rel: "noopener noreferrer"/, "atrybuty po wstawce ze zmienną");
  assert.doesNotMatch(KOD, /^\s*\/\//m, "bez linii komentarza");
  assert.match(KOD, /https:\/\/github\.com\//, "adres w tekście zostaje");
});

// Wyjątki: odnośnik do pobrania ZIP-a (download) i odnośnik mailto: na adresie po zapisie, który
// otwiera program poczty, a nie kartę (tak jak „Napisz nową wiadomość” w index.html).
test("odnośniki otwierają się w nowej karcie, żeby nie skasować danych z pamięci strony", () => {
  const odnosniki = atrybutyOdnosnikow().filter((a) => /href:/.test(a) && !/download/.test(a) && !/href: mailto\b/.test(a));
  assert.equal(odnosniki.length, 4, "odnośniki zgody, narzędzia AI, instrukcji pobrania i repozytorium");
  for (const a of odnosniki) {
    assert.match(a, /target:\s*"_blank"/, a);
    assert.match(a, /rel:\s*"noopener noreferrer"/, a);
  }
  assert.doesNotMatch(HTML, /<a\b(?![^>]*target="_blank")[^>]*href="(?:https?:|\/)/, "odnośniki w index.html");
});

test("krok 6: żądanie dokładnie w ustalonej postaci, z limitem czasu CZAS_WYSYLKI_MS (60 s, test wysylka.test.mjs)", () => {
  const wysylka = funkcja("wyslij");
  assert.match(wysylka, /fetch\("\/zgloszenie\/", \{\n\s*method: "POST",\n\s*body: gotowy\.bajty,\n\s*headers: \{ "Content-Type": "application\/zip", "X-Numer": numerZgloszenia\(\), "X-Adres": adres\.adres \},\n\s*credentials: "omit",\n\s*cache: "no-store",\n\s*redirect: "error",\n\s*signal: kontroler\.signal,\n\s*\}\)/);
  assert.match(wysylka, /const kontroler = new AbortController\(\);/);
  assert.match(wysylka, /setTimeout\(\(\) => kontroler\.abort\(\), CZAS_WYSYLKI_MS\)/);
  assert.match(wysylka, /clearTimeout\(limit\);/);
  // Adres sprawdzony przed żądaniem; zły adres: tekst przy polu, bez żądania.
  const sprawdzenie = wysylka.indexOf("sprawdzAdres(");
  assert.ok(sprawdzenie > 0 && sprawdzenie < wysylka.indexOf("fetch("));
  assert.match(wysylka, /if \(!adres\.ok\) \{\n\s*pokazBladAdresu\(true\);/);
  // Odpowiedź zamienia na tekst moduł wysylka.js (testy jednostkowe): dla zgłoszenia z plikami
  // i dla wiadomości bez pliku; wysyła je to samo wywołanie fetch, z numerem zgłoszenia albo wiadomości.
  assert.match(wysylka, /wynikWysylki\(odpowiedz\)/);
  assert.match(wysylka, /wynikWysylkiKomentarza\(odpowiedz\)/);
  assert.equal((MAIN.match(/\bfetch\b/g) ?? []).length, 1, "jedno wywołanie fetch w main.js");
  assert.match(MAIN, /\nconst numerZgloszenia = \(\) => \(ekran === "wiadomosc" \? numerWiadomosci : NUMER\);/);
  assert.match(KOD, /import \{[^}]*\bwynikWysylki\b[^}]*\} from "\.\/lib\/wysylka\.js"/);
  // W trakcie: przycisk nieaktywny z napisem wysylka_trwa.
  assert.match(funkcja("pokazWysylke"), /przycisk\.textContent = t\(wysylkaTrwa \? "wysylka_trwa" : "wysylka_przycisk"\);/);
  assert.match(funkcja("pokazWysylke"), /przycisk\.disabled = !gotowy \|\| zaDuzy \|\| wysylkaTrwa;/);
});

test("krok 6: wysyłka tylko pod https: i pod http: na 127.0.0.1 i localhost; inaczej droga zapasowa", () => {
  assert.match(MAIN, /\nconst WYSYLKA_DOSTEPNA = wysylkaDostepna\(location\.protocol, location\.hostname\);/);
  const pokaz6 = funkcja("pokazWysylke");
  assert.match(pokaz6, /pokaz\(\$\("#wysylka-formularz"\), WYSYLKA_DOSTEPNA\);/);
  assert.match(pokaz6, /pokaz\(\$\("#wysylka-niedostepna"\), !WYSYLKA_DOSTEPNA\);/);
  assert.match(pokaz6, /pokaz\(\$\("#widok-zapasowa"\), widok6 === "zapasowa" \|\| \(widok6 === "wysylka" && !WYSYLKA_DOSTEPNA\)\);/);
  assert.match(pokaz6, /pokaz\(\$\("#zapasowa-wroc"\), WYSYLKA_DOSTEPNA\);/);
});

test("bez kopiowania adresu, schowka i udostępniania przez okno systemowe", () => {
  for (const [nazwa, tresc] of [["main.js", MAIN], ["index.html", HTML], ["style.css", CSS]]) {
    assert.doesNotMatch(tresc, /kopiuj/i, nazwa);
    assert.doesNotMatch(tresc, /udostepn|droga-zapis-pokaz|canShare|clipboard/i, `${nazwa}: droga z udostępnianiem znika`);
  }
});

test("adres e-mail: Enter w polu niczego nie wysyła, wysyłkę zaczyna tylko przycisk", () => {
  assert.doesNotMatch(KOD, /keydown|keyup|keypress/, "bez obsługi klawiszy");
  assert.doesNotMatch(KOD, /"Enter"/);
  // Pole adresu nie leży w formularzu HTML, więc Enter nie wysyła go też sam.
  assert.doesNotMatch(HTML, /<form\b/);
  assert.equal((KOD.match(/\bwyslij\)/g) ?? []).length, 1, "wyslij podpięte tylko pod kliknięcie przycisków");
  assert.match(KOD, /for \(const przycisk of \[\$\("#wyslij"\), \$\("#w-wyslij"\)\]\) przycisk\.addEventListener\("click", wyslij\);/);
});

test("wysyłka: funkcja sama sprawdza, czy wysyłka jest dostępna, zanim cokolwiek zrobi", () => {
  const wysylka = funkcja("wyslij");
  const pierwsza = wysylka.trim().split("\n")[0];
  assert.equal(pierwsza, "if (!wysylkaDostepna(location.protocol, location.hostname)) return;");
  assert.ok(wysylka.indexOf("wysylkaDostepna(") < wysylka.indexOf("fetch("));
});

// Straże przed nieaktualnym ZIP-em. Wynik starszej budowy nie trafia do pamięci, a zapis i wysyłka
// biorą plik tylko z aktualnyZip(), który nie oddaje ZIP-a po zmianie danych. Każda z dwóch
// straży osobno jest zbędna; razem chronią przed wyścigiem kompresji ze zmianą pola.
test("nieaktualny ZIP: zbudujZip odrzuca wynik starszej budowy, aktualnyZip go nie oddaje, zapis i wysyłka biorą plik z aktualnyZip()", () => {
  assert.match(funkcja("zbudujZip"), /if \(wynik !== budowany \|\| czekaPrzeliczenie\) return;\n\s*zip = \{ wynik: budowany, bajty \};/);
  assert.match(funkcja("aktualnyZip"), /return zip && zip\.wynik === wynik && !czekaPrzeliczenie \? zip : null;/);
  assert.match(funkcja("zapisz"), /const gotowy = aktualnyZip\(\);/);
  assert.match(funkcja("wyslij"), /let gotowy = aktualnyZip\(\);/);
  assert.match(funkcja("wyslij"), /body: gotowy\.bajty,/);
  assert.doesNotMatch(MAIN, /\bzip\.bajty\b/, "nikt nie czyta pamięci ZIP-a z pominięciem aktualnyZip()");
});

// Tryb ogólny bez odwołań do rysunku faktury i błąd wyboru z listy (zachowanie w przeglądarce sprawdza próba).
test("rysunek faktury: jeden warunek widoczności rysunku steruje rysunkiem, numerami pól (.nr) i podpowiedziami", () => {
  // Warunek (tryb albo operator, sprzedawca niewybrany albo Tauron Sprzedaż) jest w jednej funkcji z app/lib (test formularz.test.mjs);
  // strona tylko podaje jej tryb, operatora i wybór sprzedawcy.
  assert.match(funkcja("rysunekWidoczny"), /return rysunekFakturyWidoczny\(\{ tryb: zestaw\.tryb, operator: zestaw\.operator, sprzedawca: wybrane\("sprzedawca"\) \}\);/);
  // Widok jest przeliczany po każdej zmianie pola (także sprzedawcy): zmianaPola kończy się przelicz, a ten wywołuje ustawTrybStrony.
  assert.match(funkcja("przelicz"), /ustawTrybStrony\(\);/);
  assert.match(funkcja("zmianaPola"), /\n  przelicz\(\);$/);
  const tryb = funkcja("ustawTrybStrony");
  assert.match(tryb, /const bezRysunku = !rysunekWidoczny\(\);/);
  assert.match(tryb, /for \(const r of \$\$\("details\.rysunek-pokaz"\)\) pokaz\(r, !bezRysunku\);/);
  assert.match(tryb, /for \(const n of \$\$\("\.nr"\)\) pokaz\(n, !bezRysunku\);/);
  // Brzmienia: jedna pętla po elementach z którymkolwiek z dwóch atrybutów i jeden wybór klucza (kluczBrzmienia),
  // bez osobnych pętli po data-tekst-ogolny i data-tekst-bez-rysunku, z których druga nadpisałaby pierwszą.
  assert.match(tryb, /for \(const e of \$\$\("\[data-tekst-ogolny\], \[data-tekst-bez-rysunku\]"\)\) e\.textContent = TEKSTY\[kluczBrzmienia\(e\.dataset, \{ ogolny, bezRysunku, pstryk, opusty \}\)\];/);
  assert.equal(tryb.split("tekstBezRysunku").length - 1, 0, "atrybuty czyta tylko kluczBrzmienia");
  assert.equal(tryb.split("tekstOgolny").length - 1, 0, "atrybuty czyta tylko kluczBrzmienia");
  // Wstęp faktury i pomoc o systemie rozliczenia mają oba atrybuty z tym samym brzmieniem _ogolny.
  for (const klucz of ["faktura_wstep", "pomoc_system"]) {
    assert.match(HTML, new RegExp(`<p data-tekst="${klucz}" data-tekst-ogolny="${klucz}_ogolny" data-tekst-bez-rysunku="${klucz}_ogolny"(?: data-tekst-pstryk="${klucz}_pstryk" data-tekst-opusty="${klucz}_opusty")?></p>`), klucz);
  }
  // Pomoc o cenie dynamicznej: oba atrybuty z tym samym brzmieniem _ogolny, obok warunku rodzaju ceny (przy innym
  // sprzedawcy niż Tauron Sprzedaż zdanie o fakturze Taurona stałoby obok podpowiedzi o fakturze tego sprzedawcy).
  assert.match(HTML, /<p data-tekst="pomoc_cena_dynamiczna" data-tekst-ogolny="pomoc_cena_dynamiczna_ogolny" data-tekst-bez-rysunku="pomoc_cena_dynamiczna_ogolny" data-warunek="rodzaj_ceny=dynamiczna" hidden><\/p>/);
  // Warunek jest tylko w rysunekFakturyWidoczny: w main.js zostaje tylko lista operatorów z „tauron_dystrybucja”.
  assert.equal(MAIN.split('"tauron_dystrybucja"').length - 1, 1, "operator Tauron Dystrybucja tylko na liście operatorów");
  // Wszystkie numery pól są w krokach 2 i 3, więc ten jeden przebieg obejmuje każdy z nich.
  const poza = HTML.replace(/<section class="krok" id="krok-(?:faktura|cena)"[\s\S]*?<\/section>/g, "");
  assert.notEqual(poza, HTML);
  assert.doesNotMatch(poza, /class="nr"/);
});

// Zgłoszenie z układem, który silnik czyta sam (pge_ebok, enea_portal), nie dostaje ani bloku „co dalej” z potwierdzeniem
// w kroku 5, ani ekranu po wysłaniu z obietnicą raportu „później”: oba miejsca pytają tę samą funkcję (zachowanie w próbie).
test("tryb ogólny z układem z importem w silniku: krok 5 i ekran po wysłaniu pytają zestawNieznanegoUkladu", () => {
  // Funkcja wymaga trybu ogólnego, więc w trybie Taurona zwraca false i blok „co dalej” z potwierdzeniem jest schowany.
  assert.match(funkcja("ustawTrybStrony"), /pokaz\(\$\("#ogolny-potwierdzenie-blok"\), zestawNieznanegoUkladu\(zestaw\)\);/);
  assert.match(funkcja("ustawTrybStrony"), /const ogolny = zestaw\.tryb === "ogolny";/);
  assert.match(funkcja("pokazWyslane"), /const ogolny = zestawNieznanegoUkladu\(zestaw\);/);
});

test("blad_nieznany: jedna funkcja wybiera tekst (poza trybem Taurona, także w trybie nieznanym, tekst ogólny) dla pliku, kroku 1 i błędu logiki", () => {
  assert.match(funkcja("kluczBleduNieznanego"), /return zestaw\?\.tryb === "tauron" \? "blad_nieznany" : "blad_nieznany_ogolny";/);
  assert.match(funkcja("kluczOdrzucenia"), /klucz === "blad_nieznany" \? kluczBleduNieznanego\(\) : klucz/);
  assert.match(funkcja("pokazPliki"), /tekstKodu\(kluczOdrzucenia\(w\), /);
  assert.match(funkcja("tekstKodu"), /: t\(kluczBleduNieznanego\(\)\)/);
  assert.match(funkcja("bladKroku"), /if \(!wynik\) return \{ tekst: t\(kluczBleduNieznanego\(\)\), fokus: komunikat \};/);
  assert.match(funkcja("pokazBladLogiki"), /komunikat\("blad", t\(kluczBleduNieznanego\(\)\)\)/);
  // Tekst blad_nieznany (o eLiczniku) jest wybierany tylko w kluczBleduNieznanego i w stałej odczytu pliku.
  const wywolania = [...KOD.matchAll(/\bt\("blad_nieznany"\)/g)];
  assert.equal(wywolania.length, 0, "nigdzie t(\"blad_nieznany\") wprost");
  assert.equal([...KOD.matchAll(/"blad_nieznany"/g)].length, 4, "stała odczytu (dwa razy), kluczOdrzucenia i kluczBleduNieznanego");
});

test("błąd wyboru okresu produkcji: lista okresów liczona od nowa w przelicz, zanim błędy pól trafią na stronę", () => {
  const przelicz = funkcja("przelicz");
  assert.match(przelicz, /if \(bladWyboruOkresuProdukcji\(wynik\)\) zbudujListeOkresuProdukcji\(\);/);
  assert.ok(przelicz.indexOf("zbudujListeOkresuProdukcji()") < przelicz.indexOf("pokazPola()"));
});

test("wersja 0.3.5: podpowiedź okresu produkcji stoi pod pomocą pola, pole wskazuje oba opisy, zdanie liczy się w przelicz i przy wejściu do kroku 4", () => {
  // Element jest ukryty i pusty, dopóki nie ma podpowiedzi; pole produkcji jest opisane pomocą i podpowiedzią.
  assert.match(HTML, /<input type="text" id="p-produkcja_roczna_kwh" inputmode="numeric" autocomplete="off" aria-describedby="produkcja-pomoc produkcja-podpowiedz">/);
  assert.match(HTML, /<p class="podpowiedz" id="produkcja-pomoc" data-tekst="instalacja_produkcja_pomoc"><\/p>\n\s*<p class="podpowiedz" id="produkcja-podpowiedz" hidden><\/p>/);
  assert.equal(HTML.split('id="produkcja-podpowiedz"').length - 1, 1, "jeden element podpowiedzi");
  // Tekst nie jest wpisany w stronę (data-tekst) ani ustawiany przez wstawTeksty: zdanie powstaje w kodzie z wstawkami.
  assert.doesNotMatch(HTML, /data-tekst="instalacja_produkcja_podpowiedz/);
  // Zdanie: warunek układu i okna jest w module (podpowiedzOkresuZestawu), strona tylko wybiera tekst i wstawia miesiące.
  const pokaz = funkcja("pokazPodpowiedzOkresu");
  assert.match(pokaz, /wynik \? podpowiedzOkresuZestawu\(zestaw, wynik\.zakres, dzisiaj\(\)\) : null/);
  assert.match(pokaz, /instalacja_produkcja_podpowiedz_rok/);
  assert.match(pokaz, /instalacja_produkcja_podpowiedz_12/);
  assert.match(pokaz, /miesiacTekst\(p\.od\)/);
  assert.match(pokaz, /miesiacTekst\(p\.do\)/);
  assert.match(pokaz, /textContent = ""/, "bez podpowiedzi element jest pusty");
  assert.match(pokaz, /pokaz\(element, p !== null\)/, "i ukryty");
  // Przeliczenie zgłoszenia (zmiana plików i pól) liczy zdanie od nowa, także po błędzie logiki (wtedy bez wyniku, więc bez zdania).
  const przelicz = funkcja("przelicz");
  assert.match(przelicz, /\n  pokazPodpowiedzOkresu\(\);/);
  assert.ok(przelicz.indexOf("pokazPodpowiedzOkresu()") > przelicz.indexOf("} catch (blad) {"), "po try/catch, więc także bez wyniku");
  // Wejście do kroku 4: zawsze, także gdy lista okresów się nie zmieniła (zmiana daty w otwartej karcie bez zmiany wyboru).
  const krok = funkcja("pokazKrok");
  assert.match(krok, /\n  if \(n === 4\) pokazPodpowiedzOkresu\(\);/);
  assert.ok(krok.indexOf("pokazPodpowiedzOkresu()") > krok.indexOf("zbudujListeOkresuProdukcji()"), "po liście okresów");
});

test("wersja 0.3.3 po odbiorze: nazwa pola grupy taryfowej idzie za rodzajem ceny, a uwaga Pstryka z ceną stałą ma dwa warunki w dwóch elementach", () => {
  // Legenda grupy taryfowej: dwa elementy z warunkami rodzaju ceny (jak legenda ceny), więc czytnik ekranu
  // dostaje tylko widoczną, aktualną nazwę; schowany element nie wchodzi do nazwy pola.
  assert.match(HTML, /<legend><span class="nr" aria-hidden="true">4<\/span><span data-tekst="faktura_taryfa" data-warunek="rodzaj_ceny!=dynamiczna"><\/span><span data-tekst="faktura_taryfa_dynamiczna" data-warunek="rodzaj_ceny=dynamiczna" hidden><\/span><\/legend>/);
  assert.equal(HTML.split("taryfa_przy_dynamicznej").length - 1, 0, "zdanie przy cenie dynamicznej usunięte ze strony");
  // Uwaga Pstryka: obwoluta z warunkiem sprzedawcy, w niej uwaga z warunkiem rodzaju ceny, pod pytaniem o rodzaj ceny.
  const pytanie = HTML.match(/<fieldset class="pole" data-pole="rodzaj_ceny"[\s\S]*?<\/fieldset>/)[0];
  assert.match(pytanie, /<div class="opcje"><\/div>\s*<div data-warunek="sprzedawca=pstryk" hidden>\s*<p class="uwaga" data-tekst="pstryk_cena_stala" data-warunek="rodzaj_ceny=stala" hidden><\/p>\s*<\/div>\s*<p class="blad" hidden><\/p>/);
  assert.equal(HTML.split('data-tekst="pstryk_cena_stala"').length - 1, 1, "uwaga stoi na stronie raz");
  // Uwaga niczego nie zatrzymuje: ma klasę uwaga (nie blad), a kod strony jej nie zna, więc nie trafia do plików zgłoszenia.
  assert.equal(KOD.includes("pstryk_cena_stala"), false, "kod strony nie zna tej uwagi: steruje nią tylko data-warunek");
});

test("wersja 0.3.3, zgłoszenia bez raportu: krok 3 ma jedno ostrzeżenie o brakach (tylko pola kroku 3), krok 2 jedno (pola kroku 2), zdania o kroku „Faktura” nie ma", () => {
  const krok3 = HTML.match(/<section class="krok" id="krok-cena"[\s\S]*?<\/section>/)[0];
  assert.match(krok3, /<\/div>\s*<p class="uwaga" id="faktura-brak" hidden><\/p>\s*<\/section>$/);
  const krok2 = HTML.match(/<section class="krok" id="krok-faktura"[\s\S]*?<\/section>/)[0];
  assert.equal(krok2.split("faktura-brak").length - 1, 1, "krok 2 ma tylko ostrzeżenie faktura-brak-krok2");
  assert.match(krok2, /id="faktura-brak-krok2"/);
  assert.equal(HTML.includes("faktura-brak-w-kroku-faktura"), false, "element zdania o kroku „Faktura” usunięty");
  assert.equal(MAIN.includes("faktura_brak_w_kroku_faktura") || MAIN.includes("brakWKrokuFaktura"), false, "logika zdania usunięta");
  // Każde ostrzeżenie dostaje tylko pola swojego kroku (brakiKroku), nazwy pól z pola_nazwy.
  assert.match(KOD, /const nazwyBrakow = \(pola\) => brakiDoKomunikatu\(pola, \$\("#p-okres-inny"\)\.checked\)\.map\(\(p\) => TEKSTY\.pola_nazwy\[p\] \?\? p\)/);
  assert.match(KOD, /\[\[2, "#faktura-brak-krok2"\], \[3, "#faktura-brak"\]\]/);
  assert.match(KOD, /brakiKroku\(brak\.pola, krok\)/);
});

test("wersja 0.3.3, zgłoszenia bez raportu: „Dalej” w krokach 1, 2 i 3 sprawdza braki i brak pełnego miesiąca, a strona składa zgłoszenie funkcją z blokadami danych", () => {
  const blad = funkcja("bladKroku");
  assert.match(blad, /bezPelnegoMiesiaca\(zestaw, wynik\.zakres\)\) return \{ tekst: t\("zakres_brak"\), fokus: komunikat \}/);
  assert.match(blad, /brakiKroku\(wynik\?\.brakujace \?\? \[\], n\)/);
  assert.match(blad, /tekstBrakow\(brakujace\)/);
  // Zapis i wysyłka: zgłoszenie składa funkcja z blokadami zakresu i braków, nie sama funkcja formatu.
  assert.match(funkcja("przelicz"), /wynik = zlozZgloszenieDoWyslania\(\{/);
  assert.equal(KOD.includes("zlozZgloszenieZestawu"), false);
  // Przyczyny blokad mają tekst przy zapisie i wysyłce w kroku 6.
  const wysylka = funkcja("pokazWysylke");
  assert.match(wysylka, /wynik\.powod === "brak_zakresu"\) tresc = t\("zakres_brak"\)/);
  assert.match(wysylka, /wynik\.powod === "brak_danych"\) tresc = tekstBrakow\(wynik\.brakujace\)/);
});

test("wersja 0.3.3, zgłoszenia bez raportu: stan „bez raportu” liczy tylko wynik zgłoszenia, a ekran po wysłaniu i teksty kroków 4–6 idą za nim", () => {
  assert.match(funkcja("ustawTekstyBezRaportu"), /Boolean\(wynik\?\.bezRaportu\)/);
  // Brzmienie elementu wybiera ta jedna pętla: „bez raportu”, dla nieznanego układu albo podstawowe (stany się wykluczają).
  assert.match(funkcja("ustawTekstyBezRaportu"), /for \(const e of \$\$\("\[data-tekst-bez-raportu\], \[data-tekst-nieznany\]"\)\)/);
  assert.match(funkcja("ustawTekstyBezRaportu"), /TEKSTY\[\(bezRaportu && e\.dataset\.tekstBezRaportu\) \|\| \(nieznany && e\.dataset\.tekstNieznany\) \|\| \(systemNieWiem && e\.dataset\.tekstSystemNieWiem\) \|\| e\.dataset\.tekst\]/);
  assert.match(funkcja("ustawTekstyBezRaportu"), /const systemNieWiem = wybrane\("system_rozliczenia"\) === "nie_wiem";/);
  assert.match(funkcja("ustawTekstyBezRaportu"), /const nieznany = zestawNieznanegoUkladu\(zestaw\);/);
  assert.match(funkcja("przelicz"), /ustawTekstyBezRaportu\(\);/);
  // Ekran po wysłaniu bierze stan z wyniku, z którego powstał wysłany ZIP (argument), a nie z bieżącego `wynik`: klient
  // mógł zmienić dane, gdy żądanie trwało.
  assert.ok(MAIN.includes("\nfunction pokazWyslane(wyslane) {"));
  assert.match(funkcja("pokazWyslane"), /wyslane\.bezRaportu/);
  assert.equal(funkcja("pokazWyslane").includes("wynik"), false, "ekran po wysłaniu nie czyta bieżącego wyniku");
  assert.match(funkcja("wyslij"), /pokazWyslane\(gotowy\.wynik\)/);
  // Warunek stanu nie jest powtórzony w kodzie strony (jedna funkcja w lib).
  assert.equal(KOD.includes("bezRaportu("), false);
  assert.equal(KOD.includes("stanZakresu"), false);
  // Ramka kroku 5 stoi na górze kroku, tuż pod komunikatem kreatora, i ma wygląd uwagi.
  const krok5 = HTML.match(/<section class="krok" id="krok-sprawdzenie"[\s\S]*?<\/section>/)[0];
  assert.match(krok5, /<h1[^>]*><\/h1>\s*<p class="blad kreator-komunikat"[^>]*><\/p>\s*<p class="uwaga" id="sprawdzenie-bez-raportu" data-tekst="sprawdzenie_bez_raportu" hidden><\/p>/);
});

test("wersja 0.3.3, opusty przy krótkich danych i jeden kierunek: „Dalej” stoi w kroku 2 i w kroku 1, a powody mają tekst w kroku 6", () => {
  const blad = funkcja("bladKroku");
  // Krok 1: jeden kierunek energii w pliku układu z importem, tekst jak przy zakresie.
  assert.match(blad, /jedenKierunekEnergii\(zestaw\)\) return \{ tekst: t\("ogolny_zakres_kierunek"\), fokus: komunikat \}/);
  // Krok 2: opusty przy 1–5 pełnych miesiącach, tekst faktura_opusty_za_krotko (po zmianie grupy wersja o okresie od
  // zmiany stref), fokus na pytaniu o system rozliczenia.
  assert.match(blad, /wynik\?\.opustyZaKrotko\) return \{ tekst: tekstOpustowZaKrotko\(\), fokus: poleDoFokusu\(/);
  assert.match(funkcja("tekstOpustowZaKrotko"), /zmiana \? t\(zmiana\.klucz, wstawkiZmianyGrupy\(zmiana\.wstawki\)\) : t\("faktura_opusty_za_krotko"\)/);
  // Krok 6: te same teksty przy zapisie i wysyłce.
  const wysylka = funkcja("pokazWysylke");
  assert.match(wysylka, /wynik\.powod === "brak_kierunku"\) tresc = t\("ogolny_zakres_kierunek"\)/);
  assert.match(wysylka, /wynik\.powod === "opusty_za_krotko"\) tresc = tekstOpustowZaKrotko\(\)/);
  // Warunków nie powtarza strona: stan i powód liczy zlozZgloszenieDoWyslania.
  assert.equal(KOD.includes("stanZakresu"), false);
  assert.equal(KOD.includes("opusty() &&"), false);
});

test("wersja 0.3.6: jeden warunek „nieznany układ” dla kroków 5 i 6 oraz ekranu po wysłaniu, bez powielonego wyrażenia", () => {
  assert.equal(KOD.includes("!zestawZImportemWSilniku"), false, "warunek stoi tylko w ogolny-zestaw.js");
  assert.equal(KOD.split("zestawNieznanegoUkladu(zestaw)").length - 1, 3, "ustawTrybStrony, pokazWyslane i ustawTekstyBezRaportu");
  // Nikt inny nie czyta atrybutu: elementy z data-tekst-nieznany ustawia tylko ustawTekstyBezRaportu.
  assert.equal(KOD.split("tekstNieznany").length - 1, 1, "klucz czytany w jednym miejscu");
});

test("stan ceny: przy zmianie sprzedawcy albo rodzaju ceny przejście w module, potem rysowanie pól i przeliczenie", () => {
  const zmiana = funkcja("zmianaPola");
  assert.match(zmiana, /\["rodzaj_ceny", "sprzedawca"\]\.includes\(pole\.name\)\) zmienStanCeny\(\);[\s\S]*zbudujPolaCen\(\);\s*przelicz\(\);/);
  const przejscieStrony = funkcja("zmienStanCeny");
  assert.match(przejscieStrony, /przejscie\(stanCeny, /);
  assert.ok(przejscieStrony.indexOf('zaznacz("rodzaj_ceny"') < przejscieStrony.indexOf('zaznacz("rodzaj_umowy"'));
  assert.match(funkcja("zbudujPolaCen"), /zapamietajCeny\(\);[\s\S]*narysujPole\(stanCeny\)/);
});

// Po „wstecz” przeglądarka przywraca stan pól już po starcie strony, a formularz o tym nie wie, więc każde pole
// do zaznaczenia, data i lista wyboru ma autocomplete="off" (także te tworzone w main.js).
test("pola do zaznaczenia, daty i listy wyboru mają autocomplete=off, w HTML i w kodzie", () => {
  const wHtml = HTML.match(/<input\b[^>]*type="(?:radio|checkbox|date)"[^>]*>|<select\b[^>]*>/g) ?? [];
  assert.equal(wHtml.length, 12, "dwa radia, cztery pola do zaznaczenia i potwierdzenie/zgoda, dwie daty, trzy listy");
  for (const pole of wHtml) assert.match(pole, / autocomplete="off"/, pole);
  // Wywołania el("input", { … }) i el("select", { … }) z main.js, z całym obiektem atrybutów.
  const wKodzie = [...KOD.matchAll(/el\("(input|select)",\s*\{[\s\S]*?\}(?=[,)])/g)].map((m) => ({ znacznik: m[1], atrybuty: m[0] }));
  assert.equal(wKodzie.length, KOD.match(/el\("(?:input|select)"/g).length);
  const wrazliwe = wKodzie.filter((p) => p.znacznik === "select" || /type: "(?:radio|checkbox|date)"/.test(p.atrybuty));
  assert.equal(wrazliwe.length, 9);
  for (const p of wrazliwe) assert.match(p.atrybuty, /autocomplete: "off"/, p.atrybuty);
  for (const rodzaj of ["radio", "checkbox"]) {
    assert.equal(KOD.match(new RegExp(`type: "${rodzaj}"`, "g")).length, wrazliwe.filter((p) => p.atrybuty.includes(`type: "${rodzaj}"`)).length, rodzaj);
  }
  // Wyjątek: oba pola adresu e-mail zostają przy podpowiadaniu adresu.
  for (const id of ["p-adres", "w-adres"]) assert.match(HTML, new RegExp(`<input type="email" id="${id}" autocomplete="email"`));
});

test("wersja 0.3.8: wstęp kroku 2 przy Pstryku wybiera kluczBrzmienia, a uwaga pstryk_rcem stoi pod pstryk_system z dwoma warunkami", () => {
  assert.match(HTML, /<p data-tekst="faktura_wstep" data-tekst-ogolny="faktura_wstep_ogolny" data-tekst-bez-rysunku="faktura_wstep_ogolny" data-tekst-pstryk="faktura_wstep_pstryk" data-tekst-opusty="faktura_wstep_opusty"><\/p>/);
  assert.match(funkcja("ustawTrybStrony"), /const pstryk = wybrane\("sprzedawca"\) === "pstryk";/);
  assert.equal(funkcja("ustawTrybStrony").split("tekstPstryk").length - 1, 0, "atrybuty czyta tylko kluczBrzmienia");
  assert.match(HTML, /<p class="podpowiedz" data-tekst="pstryk_system" data-warunek="sprzedawca=pstryk" hidden><\/p>\s*<div data-z-raportem>\s*<div data-warunek="sprzedawca=pstryk" hidden>\s*<p class="uwaga" data-tekst="pstryk_rcem" data-warunek="system_rozliczenia=net_billing_rcem" hidden><\/p>\s*<\/div>\s*<p class="uwaga" data-tekst="faktura_system_nie_wiem" data-warunek="system_rozliczenia=nie_wiem" hidden><\/p>\s*<\/div>/);
});

test("wersja 0.3.8: podpowiedzi mocy i ceny oferty są podpięte do pól, a wysylka_ai stoi pod ramką wysylka-co", () => {
  for (const [pole, id, klucz] of [["p-moc_pv_kwp", "moc-pomoc", "instalacja_moc_pomoc"], ["p-oferta_magazyn_cena_brutto_zl", "oferta-cena-pomoc", "instalacja_oferta_cena_pomoc"]]) {
    assert.match(HTML, new RegExp(`<input type="text" id="${pole}"[^>]* aria-describedby="${id}">\\s*<p class="podpowiedz" id="${id}" data-tekst="${klucz}"></p>`), klucz);
  }
  assert.match(HTML, /<p class="ramka" id="wysylka-co"><\/p>\s*<p class="podpowiedz" id="wysylka-ai"><\/p>/);
});

test("poprawki po recenzji 0.3.8: uwagi o okresie, droga zapasowa i krok 4 bez raportu", () => {
  assert.match(HTML, /<p class="uwaga" id="faktura-okres-inny" data-tekst="faktura_okres_inny" hidden><\/p>\s*<p class="uwaga" id="faktura-poza-zakresem" data-tekst="faktura_r_poza_zakresem" hidden><\/p>/);
  assert.match(HTML, /id="zapasowa-wroc" data-tekst="zapasowa_wroc"><\/button>\s*<p class="podpowiedz" id="wysylka-ai-zapasowa"><\/p>\s*<\/div>/);
  assert.match(HTML, /<p id="oferta-opis" data-tekst="instalacja_oferta" data-tekst-bez-raportu="instalacja_oferta_bez_raportu"><\/p>/);
  assert.match(funkcja("pokazPola"), /uwagaOkresuFaktury\(/);
  // Ekran nie czyta kodów uwag o okresie: ich warunki (pełne doby, 62 dni) są inne niż warunki uwag na stronie.
  assert.doesNotMatch(funkcja("pokazPola"), /FAKTURA_R_POZA_ZAKRESEM|FAKTURA_OKRES_DLUGI/);
  assert.match(funkcja("pokazBladLogiki"), /narysowanePodsumowanie = null;/);
});

test("wersja 0.3.9: pomoc pod listą miesięcy ma brzmienie bez raportu także dla nieznanego układu", () => {
  assert.match(HTML, /<p class="podpowiedz" id="faktura-miesiac-pomoc" data-tekst="faktura_miesiac_pomoc" data-tekst-bez-raportu="faktura_miesiac_pomoc_bez_raportu" data-tekst-nieznany="faktura_miesiac_pomoc_bez_raportu" data-tekst-system-nie-wiem="faktura_miesiac_pomoc_bez_raportu" hidden><\/p>/);
});

test("wersja 0.3.9: błąd logiki czyści też podgląd plików, a uwaga o okresie dostaje stan listy miesięcy", () => {
  assert.match(funkcja("pokazBladLogiki"), /\$\("#podglad"\)\.replaceChildren\(\);/);
  assert.match(funkcja("pokazPola"), /const listaWidoczna = miesiaceZPliku\.length > 0 && !\$\("#p-okres-inny"\)\.checked/);
});
