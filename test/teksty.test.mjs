// N22: teksty dla klienta w app/teksty.js. Sprawdza postać pliku, klucze, formy liczby, wstawki,
// mechaniczną część zasad stylu i to, czy każdy znak mieści się w podzbiorach czcionek strony.
// Pełny test stylu (lista STYL_ZAKAZANE) działa poza tym repozytorium na kopii katalogu app/.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { TEKSTY } from "../app/teksty.js";
import { WSTAWKI } from "../app/lib/odmiana.js";
import { ADRES } from "../app/lib/zgloszenie.js";
import { JEDNOSTKI, KLUCZE_KODOW, KLUCZE_POSTACI, KLUCZE_POWODOW, KLUCZE_UKLADOW, KLUCZE_UWAG, OPERATORZY, ROLE } from "../app/lib/ogolny.js";
import { tekst, wypelnij } from "../app/lib/odmiana.js";

const APP = fileURLToPath(new URL("../app/", import.meta.url));
const ZRODLO = readFileSync(join(APP, "teksty.js"), "utf8");
const FORMY = ["jeden", "kilka", "wiele"];

// Wszystkie teksty jako płaska lista [klucz, tekst].
function wszystkie() {
  const wynik = [];
  for (const [klucz, w] of Object.entries(TEKSTY)) {
    if (typeof w === "string") wynik.push([klucz, w]);
    else if (Array.isArray(w)) w.forEach((t, i) => wynik.push([`${klucz}[${i}]`, t]));
    else for (const [k, t] of Object.entries(w)) wynik.push([`${klucz}.${k}`, t]);
  }
  return wynik;
}

const czyFormy = (w) => w && typeof w === "object" && !Array.isArray(w) && Object.keys(w).some((k) => FORMY.includes(k));

test("N22: część po „export const TEKSTY = ” to poprawny JSON równy eksportowi", () => {
  const poczatek = "export const TEKSTY = ";
  const i = ZRODLO.indexOf(poczatek);
  assert.ok(i > 0);
  assert.ok(ZRODLO.endsWith("};\n"));
  const json = ZRODLO.slice(i + poczatek.length, -2);
  assert.deepEqual(JSON.parse(json), TEKSTY);
  // Przed eksportem tylko komentarz z zasadami pisania, bez odsyłaczy do plików spoza repozytorium.
  const komentarz = ZRODLO.slice(0, i).split("\n");
  assert.equal(komentarz.pop(), "");
  assert.ok(komentarz.length > 0 && komentarz.every((l) => l.startsWith("// ")), "same linie komentarza");
  assert.doesNotMatch(ZRODLO.slice(0, i), /\.md\b|docs\/|prywatn/, "bez ścieżek do innych repozytoriów");
});

test("N22: wartości to tekst, lista tekstów, formy liczby albo mapa opcji", () => {
  for (const [klucz, w] of Object.entries(TEKSTY)) {
    if (typeof w === "string") continue;
    if (Array.isArray(w)) {
      assert.ok(w.length > 0 && w.every((t) => typeof t === "string"), klucz);
    } else if (czyFormy(w)) {
      assert.deepEqual(Object.keys(w), FORMY, `${klucz}: formy jeden, kilka, wiele`);
      for (const f of FORMY) assert.match(w[f], /\{n\}/, `${klucz}.${f} zawiera {n}`);
    } else {
      assert.ok(Object.values(w).every((t) => typeof t === "string"), klucz);
    }
  }
});

test("N22: wstawki tylko z dozwolonej listy", () => {
  for (const [klucz, t] of wszystkie()) {
    for (const m of t.matchAll(/\{([^{}]*)\}/g)) assert.ok(WSTAWKI.has(m[1]), `${klucz}: {${m[1]}}`);
    assert.doesNotMatch(t.replace(/\{[^{}]*\}/g, ""), /[{}]/, `${klucz}: nawias klamrowy poza wstawką`);
  }
});

test("N22: każdy kod, który moduły mogą pokazać klientowi, ma tekst", () => {
  // Uwaga zakresu o braku jednego kierunku nie ma własnego tekstu: strona pokazuje wtedy tekst
  // zakresu ogolny_zakres_kierunek zamiast ogolny_zakres.
  // blad_arkusz, blad_kodowanie i blad_inny_operator to kody techniczne pierwszego odczytu pliku z eLicznika
  // (wiersz poleceń wypisuje sam kod, a strona przechodzi od nich do odczytu w trybie ogólnym), więc
  // strona nie pokazuje ich tekstów. FAKTURA_OKRES_DLUGI trafia tylko do zgloszenie.json: o tym, która uwaga o okresie
  // stoi na ekranie, decyduje osobny warunek (uwagaOkresuFaktury).
  const BEZ_TEKSTU = new Set(["faktura_okres_dlugi", "nakladanie_strefa", "nakladanie_kompletnosc", "zakres_brak_kierunku", "blad_arkusz", "blad_kodowanie", "blad_inny_operator"]);
  const kody = new Set();
  for (const plik of readdirSync(join(APP, "lib"))) {
    const zrodlo = readFileSync(join(APP, "lib", plik), "utf8");
    for (const m of zrodlo.matchAll(/"((?:blad|faktura|instalacja|uwaga|komentarz|wysylka|wyslane|zgloszenie_za|ogolny)_[a-z0-9_]+|tekst_wolny_blad)"/g)) kody.add(m[1]);
    for (const m of zrodlo.matchAll(/"((?:UWAGA|ZAKRES|FAKTURA|INSTALACJA)_[A-Z0-9_]+)"/g)) kody.add(m[1].toLowerCase());
  }
  assert.ok(kody.size > 30, "znaleziono kody w modułach");
  const brak = [...kody].filter((k) => !BEZ_TEKSTU.has(k) && !(k in TEKSTY));
  assert.deepEqual(brak, []);
  for (const k of ["zakres_raport", "zakres_wstepny", "zakres_za_krotki", "zakres_brak"]) assert.ok(k in TEKSTY, k);
});

test("N22: opcje list wyboru mają tekst dla każdej wartości z formularza", async () => {
  const zrodlo = readFileSync(join(APP, "lib", "formularz.js"), "utf8");
  const listy = {
    opcje_sprzedawca: "sprzedawca", opcje_taryfa: "taryfa", opcje_system: "system_rozliczenia",
    opcje_rodzaj_ceny: "rodzaj_ceny", opcje_magazyn: "magazyn", opcje_zmiany: "rodzaj_zmiany", opcje_rodzaj_umowy: "rodzaj_umowy",
  };
  for (const [klucz, lista] of Object.entries(listy)) {
    const m = new RegExp(`\\b${lista}: \\[([^\\]]*)\\]`).exec(zrodlo);
    assert.ok(m, lista);
    const wartosci = [...m[1].matchAll(/"([a-z0-9_]+)"/g)].map((x) => x[1]);
    assert.deepEqual(Object.keys(TEKSTY[klucz]), wartosci, klucz);
  }
  assert.equal(TEKSTY.strefy_g12.length, 2);
  assert.equal(TEKSTY.strefy_g12w.length, 2);
  assert.equal(TEKSTY.strefy_g13.length, 3);
  assert.equal(TEKSTY.miesiace_mianownik.length, 12);
  assert.equal(TEKSTY.miesiace_dopelniacz.length, 12);
});

test("wysyłka i zapis w wersji 0.1.2: teksty zatwierdzone przez właściciela, słowo w słowo", () => {
  // Teksty z 0.1.2, których 0.1.3 nie zmienia; zmienione są w teście wersji 0.1.3. zapis_gdzie,
  // podglad_tytul i podglad_wstep zmienia wersja 0.2.0 (test wersji 0.2.0).
  const ZATWIERDZONE = {
    zapis_gotowe: "Zapisano plik {plik}.",
    zapis_ponownie: "To nowsza wersja pliku. Wyślij tylko ją; jeśli przeglądarka dopisała do nazwy (1) albo (2), wybierz plik z najwyższym numerem.",
  };
  for (const [klucz, tekst] of Object.entries(ZATWIERDZONE)) assert.equal(TEKSTY[klucz], tekst, klucz);
});

test("wysyłka krok po kroku, miesiąc faktury i zgoda w wersji 0.1.3: teksty zatwierdzone przez właściciela, słowo w słowo", () => {
  // Teksty z 0.1.3, których 0.1.4 nie zmienia; zmienione są w teście wersji 0.1.4. Teksty
  // udostępniania i drogi „Wolę zapisać plik i dołączyć go sam” znikają w wersji 0.2.0.
  const ZATWIERDZONE = {
    droga_zapis_krok1: "Krok 1. Zapisz plik na tym urządzeniu.",
    mailto_najpierw_zapisz: "Najpierw zapisz plik w kroku 1.",
    faktura_miesiac: "Miesiąc, za który jest faktura",
    faktura_inny_okres: "Faktura obejmuje inny okres niż jeden miesiąc",
    faktura_miesiac_biezacy: "Faktury za ten miesiąc jeszcze nie ma. Wybierz miesiąc, który już się skończył.",
    instalacja_pojemnosc_brak: "Pojemność magazynu nie jest obowiązkowa. Jeśli jej nie znasz, zostaw to pole puste.",
    zgoda_bez: "Darmowy raport przygotujemy także bez tej zgody. Pomagasz nam już samym plikiem i danymi z faktury, bo sprawdzimy na nich obliczenia. Bez zgody plik i liczby z faktury usuniemy najpóźniej 3 dni po wysłaniu raportu.",
  };
  for (const [klucz, tekst] of Object.entries(ZATWIERDZONE)) assert.equal(TEKSTY[klucz], tekst, klucz);
  assert.equal(TEKSTY.pola_nazwy.okres_miesiac, "miesiąc faktury");
  // Bez zmian w 0.1.3.
  assert.equal(TEKSTY.mailto_bez_zalacznika, "Wiadomość otworzy się bez załącznika. Zanim ją wyślesz, dołącz plik {plik} z folderu Pobrane.");
  assert.equal(TEKSTY.faktura_okres_przyszly, "Koniec okresu jest późniejszy niż dzisiejsza data. Faktura dotyczy okresu, który już się skończył, więc sprawdź datę.");
});

test("kolejność pytań o cenę i poprawki w wersji 0.1.4: teksty zatwierdzone przez właściciela, słowo w słowo", () => {
  // Teksty udostępniania (udostepnij_niedostepne, udostepnij_podpowiedz) i nagłówki grup
  // (faktura_grupa_faktura, faktura_grupa_cena) znikają w wersji 0.2.0.
  const ZATWIERDZONE = {
    mailto_przycisk: "Napisz nową wiadomość",
    droga_zapis_krok2: "Krok 2. Napisz wiadomość i dołącz zapisany plik.",
    sprzedawca_na_liscie: "Ten sprzedawca jest na liście powyżej. Możesz go tam wybrać albo zostawić swój wpis.",
    faktura_cena_grosze: "Cena wygląda na podaną w groszach. Wpisz ją w złotych, na przykład 0,62.",
    taryfa_przy_stalej: "Przy cenie stałej strefy grupy taryfowej dotyczą opłat za dystrybucję, a często też ceny energii.",
  };
  for (const [klucz, tekst] of Object.entries(ZATWIERDZONE)) assert.equal(TEKSTY[klucz], tekst, klucz);
  // Bez zmian w 0.1.4.
  assert.equal(TEKSTY.pomoc_rodzaj_ceny, "Chodzi o cenę energii kupowanej z sieci, nie o wycenę energii oddanej. Cena stała to stawka za 1 kWh z cennika, taka sama przez cały okres, czasem inna w każdej strefie. Cena dynamiczna zmienia się co godzinę razem z cenami na rynku energii.");
  assert.equal(TEKSTY.pomoc_taryfa, "Grupa taryfowa to oznaczenie w rodzaju G11, G12 albo G13. Jest na fakturze przy danych punktu poboru (punkt 4 na rysunku).");
  assert.equal(TEKSTY.faktura_cena_format, "Wpisz cenę tak, jak jest na fakturze, na przykład 0,51234.");
});

test("pola stref i drobne poprawki w wersji 0.1.5: teksty zatwierdzone przez właściciela, słowo w słowo", () => {
  const ZATWIERDZONE = {
    cena_strefy_jedna: "Jeśli faktura podaje jedną cenę dla wszystkich stref, wpisz ją w każde pole.",
    pomoc_cena_stala: "Cena netto za 1 kWh z części faktury o sprzedaży energii (punkt 6 na rysunku).",
    naglowek_marka: "ProsumentLab",
  };
  for (const [klucz, tekst] of Object.entries(ZATWIERDZONE)) assert.equal(TEKSTY[klucz], tekst, klucz);
  // Nazwy stref z taryfy TAURON Dystrybucja: G12w ma własne, G12 i G13 bez zmian.
  assert.deepEqual(TEKSTY.strefy_g12w, ["strefa szczytowa", "strefa pozaszczytowa"]);
  assert.deepEqual(TEKSTY.strefy_g12, ["strefa dzienna", "strefa nocna"]);
  assert.deepEqual(TEKSTY.strefy_g13, ["szczyt przedpołudniowy", "szczyt popołudniowy", "pozostałe godziny doby"]);
  // Bez zmian w 0.1.5: wybór jednej ceny zostaje przy taryfie „inna”.
  assert.equal(TEKSTY.faktura_cena_jedna, "jedna cena dla wszystkich stref");
  assert.equal(TEKSTY.faktura_cena_strefy, "osobna cena w każdej strefie");
  assert.equal(TEKSTY.faktura_cena_kilka, "Jeśli na fakturze jest kilka cen, wpisz ostatnią.");
  assert.equal(TEKSTY.faktura_cena_nietypowa, "Ta cena wygląda nietypowo. Sprawdź, czy to cena netto za 1 kWh.");
});

// Teksty wersji 0.2.0 (kreator, wysyłka przez stronę), zatwierdzone przez właściciela; słowo
// w słowo. Pięć z nich zmienia brzmienie w wersji 0.3.0 (TEKSTY_KREATOR_0_3_0). Lista opcji zmian w postaci mapy, jak w pliku tekstów.
const TEKSTY_0_2_0 = {
  kreator_krok: "Krok {n} z {m}",
  kreator_dalej: "Dalej",
  kreator_wstecz: "Wstecz",
  kreator_popraw: "Popraw zaznaczone pole, aby przejść dalej: {pola}.",
  kreator_gotowe: "Gotowe",
  faktura_rysunek_pokaz: "Pokaż rysunek faktury z numerami pól",
  krok_faktura: "Faktura",
  krok_cena: "Cena energii",
  krok_dodatkowe: "Dodatkowe dane",
  krok_sprawdzenie: "Sprawdzenie i zgoda",
  krok_wysylka: "Wysyłka",
  panel_pokaz: "Co zostaje u Ciebie, a co trafia do nas?",
  panel_trafia_tytul: "Trafia do nas, gdy wyślesz zgłoszenie",
  panel_trafia_lista: ["godziny i ilości energii z licznika", "liczby i nazwy przepisane z faktury", "odpowiedzi o instalacji", "numer zgłoszenia", "adres e-mail, który wpiszesz w ostatnim kroku"],
  plik_przyjety: "Narzędzie odczytało plik. Do zgłoszenia trafi jego kopia bez numeru punktu poboru i numeru płatnika. Twój oryginalny plik zostaje bez zmian i nie jest wysyłany.",
  instalacja_wstep: "Te odpowiedzi nie są obowiązkowe, ale bez nich raport pokaże mniej. Jeśli nie chcesz ich podawać, przejdź dalej.",
  instalacja_zmiany: "Czy w okresie objętym plikami coś się zmieniło? Zaznacz i podaj miesiąc.",
  opcje_zmiany: { pompa_ciepla: "doszła pompa ciepła", samochod_elektryczny: "doszedł samochód elektryczny", rozbudowa_pv: "rozbudowa instalacji fotowoltaicznej" },
  instalacja_rozbudowa_od: "Od kiedy działa większa instalacja",
  instalacja_moc_przed: "Moc przed rozbudową w kWp",
  instalacja_moc_przed_pomoc: "Wpisz, jeśli ją znasz. Musi być mniejsza niż obecna moc instalacji.",
  instalacja_moc_przed_za_duza: "Moc przed rozbudową musi być mniejsza niż obecna moc instalacji.",
  podglad_tytul: "Pliki zgłoszenia",
  podglad_rozmiar: "Rozmiar zgłoszenia: {rozmiar}.",
  wysylka_adres: "Twój adres e-mail",
  wysylka_adres_pomoc: "Na ten adres wyślemy potwierdzenie, a w ciągu 10 dni roboczych raport. Sprawdź go dokładnie, bo bez poprawnego adresu nie odpiszemy.",
  wysylka_adres_blad: "Wpisz adres e-mail w postaci nazwa@domena.pl.",
  wysylka_przycisk: "Wyślij zgłoszenie",
  wysylka_trwa: "Wysyłanie…",
  wysylka_zapasowa_pokaz: "Wolę zapisać plik i wysłać go e-mailem",
  wysylka_za_duzy: "Przygotowany plik zgłoszenia jest za duży, żeby wysłać go przez stronę. Zapisz plik i wyślij go e-mailem.",
  wysylka_czekanie: "Czekamy na odpowiedź, jeszcze najwyżej {sekundy} s.",
  zip_blad: "Nie udało się przygotować plików zgłoszenia. Wybierz „Wstecz”, a potem „Dalej”, żeby spróbować jeszcze raz.",
  sprawdzenie_dalej: "Wybranie „Dalej” jeszcze niczego nie wysyła. W następnym kroku podasz adres e-mail i wyślesz zgłoszenie.",
  faktura_ceny_kolejnosc: "Te ceny wyglądają na zamienione. Sprawdź, czy każda jest we właściwym polu. Zwykle najwyższa cena jest w polu „{najdrozsza}”, a najniższa w polu „{najtansza}”.",
  wysylka_blad_sieci: "Nie udało się wysłać zgłoszenia. Sprawdź połączenie z internetem i spróbuj jeszcze raz albo zapisz plik i wyślij go e-mailem.",
  wysylka_blad_serwera: "Nie udało się przyjąć zgłoszenia. Spróbuj za kilka minut albo zapisz plik i wyślij go e-mailem.",
  wysylka_niedostepna: "Wysyłka przez stronę działa tylko pod adresem prosumentlab.pl. Zapisz plik i wyślij go e-mailem.",
  zapasowa_tytul: "Zapisz plik i wyślij go e-mailem",
  zapasowa_wroc: "Wróć do wysyłki przez stronę",
  wyslane_tytul: "Zgłoszenie wysłane",
  wyslane_numer: "Numer zgłoszenia",
  wyslane_numer_pomoc: "Zapisz go. Przyda się, gdy zechcesz zapytać o swoje dane albo wycofać zgodę.",
  wyslane_potwierdzenie: "Potwierdzenie wysłaliśmy na adres {adres}. Na ten sam adres przyjdzie raport, w ciągu 10 dni roboczych.",
  wyslane_bez_potwierdzenia: "Zgłoszenie do nas dotarło, ale nie udało się wysłać potwierdzenia na adres {adres}. Raport spróbujemy wysłać na ten adres w ciągu 10 dni roboczych. Jeśli adres jest błędny, popraw go i wyślij zgłoszenie jeszcze raz.",
  wyslane_brak: "Nie widzisz potwierdzenia po kilku minutach? Sprawdź folder ze spamem. Jeśli go tam nie ma, adres mógł być błędny: popraw go i wyślij zgłoszenie jeszcze raz. Liczy się ostatnie.",
  wyslane_brak_odnosnik: "popraw go i wyślij zgłoszenie jeszcze raz",
  wyslane_pytanie: "Masz pytanie? Napisz na raporty@prosumentlab.pl i podaj numer zgłoszenia.",
  wyslane_strona: "Przejdź na stronę ProsumentLab",
  zapis_gdzie: "Plik zapisze się na tym urządzeniu: na komputerze zwykle w folderze Pobrane, na iPhonie w aplikacji Pliki (w Safari w folderze „Pobrane rzeczy”, w Chrome w folderze „Chrome”).",
};

test("kreator i wysyłka przez stronę w wersji 0.2.0: teksty zatwierdzone przez właściciela, słowo w słowo", () => {
  assert.equal(Object.keys(TEKSTY_0_2_0).length, 50, "wszystkie klucze tabeli (siedem zmieniło brzmienie w wersji 0.3.0)");
  for (const [klucz, tekst] of Object.entries(TEKSTY_0_2_0)) assert.deepEqual(TEKSTY[klucz], tekst, klucz);
  // Nazwa pola mocy przed rozbudową do komunikatów kreator_popraw i zapis_popraw.
  assert.equal(TEKSTY.pola_nazwy.moc_przed_kwp, "moc przed rozbudową");
});

test("miesiąc faktury z listy miesięcy z pliku w wersji 0.2.0: teksty zatwierdzone przez właściciela, słowo w słowo", () => {
  assert.equal(TEKSTY.faktura_miesiac_wybierz, "wybierz miesiąc");
  assert.equal(TEKSTY.faktura_miesiac_inny, "inny miesiąc");
  assert.equal(TEKSTY.faktura_miesiac_pomoc, "Na liście są pełne miesiące z Twojego pliku. W net-billingu raport pokaże, co powinno być na fakturze za miesiąc z tej listy, i porównasz te liczby z fakturą.");
  // Legenda pola, która jest też etykietą listy, bez zmian.
  assert.equal(TEKSTY.faktura_miesiac, "Miesiąc, za który jest faktura");
});

test("wersja 0.2.0: teksty, z których strona robi odnośniki i wyróżnienia, mają frazę albo wstawkę dokładnie raz", () => {
  assert.equal(TEKSTY.wyslane_brak.split(TEKSTY.wyslane_brak_odnosnik).length, 2, "odnośnik w wyslane_brak");
  assert.equal(TEKSTY.wysylka_co.split("{numer}").length, 2, "numer w wysylka_co");
  for (const k of ["wyslane_potwierdzenie", "wyslane_bez_potwierdzenia"]) assert.equal(TEKSTY[k].split("{adres}").length, 2, k);
  assert.equal(TEKSTY.kreator_krok.split("{n}").length, 2);
  assert.equal(TEKSTY.wyslane_pytanie.split(ADRES).length, 2, "adres zgłoszeń w wyslane_pytanie");
  // Ostrzeżenie o kolejności cen: nazwa najdroższej i najtańszej strefy, każda raz.
  for (const w of ["{najdrozsza}", "{najtansza}"]) assert.equal(TEKSTY.faktura_ceny_kolejnosc.split(w).length, 2, w);
});

test("po zapisie: strona robi odnośnik z adresu, który jest w tekście dokładnie raz", () => {
  assert.equal(TEKSTY.po_zapisie.split("raporty@prosumentlab.pl").length, 2);
});

test("instrukcja pobrania pliku: strona robi odnośnik z frazy, która jest w tekście dokładnie raz", () => {
  assert.equal(TEKSTY.plik_instrukcja.split("jak go pobrać od swojego operatora").length, 2);
});

test("N22: każdy klucz użyty na stronie istnieje", () => {
  const uzyte = new Set();
  for (const m of readFileSync(join(APP, "index.html"), "utf8").matchAll(/data-tekst(?:-ogolny|-bez-rysunku|-bez-raportu)?="([^"]+)"/g)) uzyte.add(m[1]);
  for (const m of readFileSync(join(APP, "main.js"), "utf8").matchAll(/\b(?:tekst|t)\(\s*"([a-z0-9_]+)"/g)) uzyte.add(m[1]);
  assert.ok(uzyte.size > 0, "znaleziono klucze na stronie");
  const brak = [...uzyte].filter((k) => !(k in TEKSTY));
  assert.deepEqual(brak, []);
});

test("N22: klucze tekstów w atrybutach strony i w tabelach main.js istnieją (data-tekst-ogolny, listy kluczy, dosłowne klucze w kodzie)", () => {
  const html = readFileSync(join(APP, "index.html"), "utf8");
  const main = readFileSync(join(APP, "main.js"), "utf8");
  // Teksty zastępujące brzmienie w trybie ogólnym.
  // Drugi atrybut, data-tekst-bez-rysunku, podmienia brzmienie, gdy rysunek faktury jest schowany.
  const ogolne = [...html.matchAll(/data-tekst-(?:ogolny|bez-rysunku|bez-raportu|nieznany)="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ogolne.length >= 3, "są teksty zależne od trybu");
  assert.deepEqual(ogolne.filter((k) => !(k in TEKSTY)), []);
  // Każdy tekst z data-tekst-ogolny ma w tym samym elemencie tekst podstawowy (data-tekst).
  for (const m of html.matchAll(/<[^>]*data-tekst-(?:ogolny|bez-rysunku|bez-raportu|nieznany)="[^"]+"[^>]*>/g)) assert.match(m[0], /data-tekst="[^"]+"/, m[0]);
  // Dosłowne napisy w main.js, które wyglądają na klucze tekstów (tabele kluczy, wartości w obiektach,
  // argumenty zmiennych): każdy musi istnieć, także gdy nie stoi bezpośrednio w t("…").
  const PRZEDROSTKI = /^(?:ogolny|komentarz|wyslane|wysylka|arkusz|opcje|plik|blad|zakres|kreator|faktura|instalacja|zapis|zapasowa|uwaga|podglad|opis|pomoc|po|mailto|panel|krok|strefy|strefa|zip|taryfa|cena|korekta|tekst|sprawdzenie|droga|numer|wersja|zgoda|wstep|noscript|miesiace|co_to|pliki|pola|tryb|zgloszenie)_[a-z0-9_]+$/;
  const doKodu = [...main.matchAll(/"([a-z][a-z0-9_]+)"/g)].map((m) => m[1]).filter((k) => PRZEDROSTKI.test(k));
  // Nazwy, które nie są kluczami tekstów: stan pozycji listy plików i nazwy pól formularza.
  const NIE_TEKSTY = new Set(["blad_odczytu", "cena_tryb", "taryfa_nazwa", "cena_energii_netto_zl_kwh"]);
  const brak = [...new Set(doKodu)].filter((k) => !NIE_TEKSTY.has(k) && !(k in TEKSTY));
  assert.deepEqual(brak, []);
  assert.ok(doKodu.includes("ogolny_potwierdzenie_brak") && doKodu.includes("komentarz_tylko_przycisk"), "skan znajduje klucze trybu ogólnego");
});

test("N22: main.js nie ma własnych tekstów dla klienta: tylko dwie frazy-znaczniki podziału tekstu z teksty.js", () => {
  const zrodlo = readFileSync(join(APP, "main.js"), "utf8").replace(/^[ \t]*\/\/.*\n/gm, "").replace(/[ \t]+\/\/ .*$/gm, "");
  // Napisy w cudzysłowie albo backtickach z polską literą albo z co najmniej trzema słowami.
  const napisy = [...zrodlo.matchAll(/"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map((m) => m[1] ?? m[2])
    .filter((t) => /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(t) || (/[A-Za-z]+ [A-Za-z]+ [A-Za-z]+/.test(t) && !t.startsWith("#")));
  assert.deepEqual(napisy, ["Więcej: ", "jak go pobrać od swojego operatora"]);
  // Obie frazy są w tekstach: strona szuka w nich miejsca podziału.
  assert.ok(TEKSTY.zgoda.includes("Więcej: ") && TEKSTY.plik_instrukcja.includes("jak go pobrać od swojego operatora"));
});

test("N22: klucze plakietek stanu pliku to pełne klucze w main.js i wszystkie istnieją", () => {
  const zrodlo = readFileSync(join(APP, "main.js"), "utf8");
  const uzyte = new Set([...zrodlo.matchAll(/"(plik_stan_[a-z0-9_]+)"/g)].map((m) => m[1]));
  assert.deepEqual([...uzyte].sort(), ["plik_stan_odrzucony", "plik_stan_przyjety", "plik_stan_uwaga"]);
  assert.deepEqual([...uzyte].filter((k) => !(k in TEKSTY)), []);
});

test("N22: main.js nie składa kluczy tekstów z kawałków (bez szablonu z ${ w t(...) i tekst(...))", () => {
  const zrodlo = readFileSync(join(APP, "main.js"), "utf8");
  const wywolania = [...zrodlo.matchAll(/\b(?:tekst|t)\(\s*`[^`]*`/g)].map((m) => m[0]);
  assert.deepEqual(wywolania.filter((w) => w.includes("${")), []);
});

test("N22: <title> i <noscript> w index.html równe tekstom", () => {
  const zrodlo = readFileSync(join(APP, "index.html"), "utf8");
  assert.equal(/<title>([^<]*)<\/title>/.exec(zrodlo)?.[1], TEKSTY.tytul_strony);
  assert.equal(/<noscript>([^<]*)<\/noscript>/.exec(zrodlo)?.[1].trim(), TEKSTY.noscript);
});

test("zgoda: jedno „Więcej: ” przed nazwą dokumentu, którą strona zamienia w odnośnik", () => {
  const czesci = TEKSTY.zgoda.split("Więcej: ");
  assert.equal(czesci.length, 2);
  assert.equal(czesci[1], "informacja o przetwarzaniu danych, punkt 3.");
});

test("styl, część mechaniczna: bez pauzy, wykrzyknika, nazw technicznych narzędzia i słów z naszej kuchni", () => {
  const ZAKAZANE = [
    /—/, /!/, /anonimiz/i, /anonimow/i, /weryfik/i, /posiada/i, /w oparciu o/i, /dedykowan/i, /\bw celu\b/i,
    /\bgeneruj/i, /\bimport\b/i, /\beksport\b/i, /dostawc/i, /\bOSD\b/, /\bsilnik/i, /\bimporter/i,
    /przypadek wzorcowy/i, /kluczow/i, /kompleksow/i, /innowacyjn/i, /gwarantuj/i, /warto zauważyć/i,
    /podsumowując/i, /\bkrótko:/i, /\bwkrótce\b/i,
  ];
  for (const [klucz, t] of wszystkie()) {
    for (const r of ZAKAZANE) assert.doesNotMatch(t, r, `${klucz}: ${r}`);
  }
});

test("styl, część mechaniczna: Ty i Twój wielką literą, bez podwójnych spacji", () => {
  const MALE = /(^|[^\p{L}])(twój|twoja|twoje|twojego|twojej|twoim|twoich|twoimi|twoją|ciebie|tobie|ci)(?![\p{L}])/u;
  for (const [klucz, t] of wszystkie()) {
    assert.doesNotMatch(t, MALE, klucz);
    assert.doesNotMatch(t, / {2}|^ | $/, `${klucz}: spacje`);
  }
});

// Zakresy unicode-range podzbiorów Latin1 i Latin2 czcionki IBM Plex Sans na stronie.
const ZAKRESY = [
  [0x20, 0x7e], [0xa0, 0xff], [0x131, 0x131], [0x152, 0x153], [0x2c6, 0x2c6], [0x2da, 0x2da], [0x2dc, 0x2dc],
  [0x2013, 0x2014], [0x2018, 0x201a], [0x201c, 0x201e], [0x2020, 0x2022], [0x2026, 0x2026], [0x2030, 0x2030],
  [0x2039, 0x203a], [0x2044, 0x2044], [0x20ac, 0x20ac], [0x2122, 0x2122], [0x2212, 0x2212], [0xfb01, 0xfb02],
  [0x100, 0x101], [0x104, 0x130], [0x132, 0x151], [0x154, 0x17f],
];

test("każdy znak tekstów mieści się w podzbiorach czcionki, bez twardych spacji", () => {
  for (const [klucz, t] of wszystkie()) {
    for (const z of t) {
      const kod = z.codePointAt(0);
      assert.ok(ZAKRESY.some(([od, doK]) => kod >= od && kod <= doK), `${klucz}: znak U+${kod.toString(16)}`);
      assert.notEqual(kod, 0xa0, `${klucz}: twarda spacja`);
    }
  }
});

// Teksty trybu ogólnego, których klucze zwracają moduły (odczyt pliku, kolumny, układy, zakres),
// zatwierdzone przez właściciela; słowo w słowo. Opcje list wyboru w postaci map.
const TEKSTY_TRYB_OGOLNY = {
  "tryb_mieszany": "Do jednego zgłoszenia dodaj tylko pliki tego samego rodzaju, pobrane w ten sam sposób. Ten plik przygotuj osobno, w nowym zgłoszeniu.",
  "blad_arkusz_inny": "Narzędzie nie czyta arkuszy w tym formacie ani arkuszy z hasłem. Zapisz plik w arkuszu kalkulacyjnym jako XLSX bez hasła albo pobierz dane jeszcze raz w formacie CSV.",
  "arkusz_nie_odczytano": "Narzędzie nie odczytało tego pliku. Otwórz go w arkuszu kalkulacyjnym, zapisz jeszcze raz jako XLSX albo CSV i dodaj tutaj.",
  "blad_arkusz_przegladarka": "Ta przeglądarka nie pozwala narzędziu odczytać pliku XLSX. Zapisz plik jako CSV albo otwórz narzędzie w nowszej przeglądarce.",
  "arkusz_elicznik": "To raport z eLicznika zapisany jako arkusz. Pobierz go z eLicznika jeszcze raz w formacie CSV i dodaj tutaj bez otwierania w arkuszu kalkulacyjnym.",
  "arkusz_wybrany": "W tym pliku jest kilka arkuszy. Narzędzie wzięło dane z arkusza „{nazwa}”, bo ma najdłuższą tabelę.",
  "arkusz_liczby": "Liczby mogą mieć tu inną liczbę miejsc po przecinku niż w arkuszu. Narzędzie zapisuje je z dokładnością do sześciu miejsc po przecinku.",
  "ogolny_nie_odczytano": "Narzędzie nie znalazło w tym pliku tabeli z danymi. Sprawdź, czy to plik z danymi godzinowymi z licznika.",
  "ogolny_znaki": "W tym pliku są znaki, których narzędzie nie przyjmuje. Pobierz plik jeszcze raz i dodaj go tutaj bez otwierania w arkuszu kalkulacyjnym.",
  "blad_za_duzy_ogolny": "Ten plik jest za duży albo ma za dużo wierszy lub kolumn, żeby narzędzie mogło go odczytać. Pobierz dane za krótszy okres.",
  "blad_kodowanie_ogolny": "Narzędzie nie odczytało znaków w tym pliku. Pobierz go jeszcze raz i dodaj bez otwierania w arkuszu kalkulacyjnym.",
  "plik_za_duzy": "Ten plik jest za duży, żeby dołączyć go do zgłoszenia. Pobierz dane w kilku plikach za krótsze okresy i dodaj je po kolei.",
  "ogolny_wstep": "Tego układu pliku narzędzie jeszcze nie zna. Niżej widzisz jego kolumny i pierwsze wiersze. Kolumny, które wyglądają na numery albo opisy, narzędzie zaznaczyło do usunięcia. Nazwiska ani adresu może nie rozpoznać, dlatego sprawdź, czy w pozostałych kolumnach są tylko daty, godziny i ilości energii.",
  "ogolny_uklad_pge": "To plik z eBOK PGE. Narzędzie usunie z niego kolumnę z kodem punktu poboru, a daty, kierunki i wartości godzinowe zostawi bez zmian.",
  "ogolny_uklad_elicznik_dane": "To plik z danymi godzinowymi z eLicznika. Narzędzie nie znalazło w nim numeru punktu poboru ani numeru płatnika, więc zostawia go bez zmian.",
  "ogolny_uklad_enea": "To wygląda na plik z danymi godzinowymi od Enei Operator. Narzędzie bierze z niego tylko tabelę z datami i ilościami energii. Wierszy nad tabelą, w których bywa numer punktu poboru, nie dołącza do zgłoszenia.",
  "opcje_operator": {"tauron_dystrybucja":"Tauron Dystrybucja","pge_dystrybucja":"PGE Dystrybucja","enea_operator":"Enea Operator","energa_operator":"Energa-Operator","stoen_operator":"Stoen Operator","inny":"inny albo nie wiem"},
  "ogolny_operator_brak": "Wybierz operatora, żeby przejść dalej.",
  "ogolny_rodzaj_czas": "data albo godzina",
  "ogolny_rodzaj_liczba": "liczby",
  "ogolny_rodzaj_etykieta": "krótkie nazwy",
  "ogolny_rodzaj_tekst": "inny tekst",
  "ogolny_rodzaj_stala": "ta sama wartość w każdym wierszu",
  "ogolny_rodzaj_pusta": "pusta kolumna",
  "ogolny_powod_wzorzec": "W tej kolumnie jest coś, co wygląda na numer punktu poboru, inny długi numer albo adres e-mail. Tej kolumny nie można dołączyć do zgłoszenia.",
  "ogolny_powod_punkt": "To kolumna z kodem punktu poboru. Tej kolumny nie można dołączyć do zgłoszenia.",
  "ogolny_powod_stala": "Ta kolumna ma w każdym wierszu tę samą wartość. Zwykle to numer punktu poboru, numer klienta albo nazwa taryfy.",
  "ogolny_powod_naglowek": "Nazwa tej kolumny wskazuje na numer albo dane osobowe.",
  "ogolny_powod_tekst": "W tej kolumnie jest tekst, który nie wygląda na datę, liczbę ani krótką nazwę.",
  "ogolny_powod_nazwy": "W tej kolumnie są wyrazy pisane wielką literą, które mogą być nazwiskiem albo adresem.",
  "ogolny_naglowek_zastapiony": "W nazwie tej kolumny był numer, dlatego w zgłoszeniu kolumna nazywa się „{nazwa}”.",
  "ogolny_zakres": "Zakresu tego pliku narzędzie nie sprawdza. Sprawdzimy go sami.",
  "ogolny_zakres_miesiace": {"jeden":"Pliki obejmują {n} pełny miesiąc z rzędu, od {od} do {do}.","kilka":"Pliki obejmują {n} pełne miesiące z rzędu, od {od} do {do}.","wiele":"Pliki obejmują {n} pełnych miesięcy z rzędu, od {od} do {do}."},
  "ogolny_zakres_kierunek": "W tych plikach jest tylko energia pobrana albo tylko energia oddana. Do raportu potrzebujemy obu. Jeśli masz drugi plik, dodaj go tutaj.",
  "ogolny_pominiete": "Narzędzie pominęło wiersze, które nie należą do tabeli z danymi: {przed} przed nią i {po} po niej.",
  "ogolny_za_malo_kolumn": "Zostaw w pliku co najmniej dwie kolumny, żeby przejść dalej.",
  "ogolny_brak_danych": "Wśród pozostawionych kolumn narzędzie nie widzi daty albo ilości energii. Sprawdź, czy nie zostały usunięte.",
  "ogolny_wiele_punktow": "Ten plik zawiera dane więcej niż jednego punktu poboru. Pobierz od operatora osobny plik dla jednego punktu i dodaj go tutaj.",
  "opcje_rola": {"data":"data","godzina":"godzina","data_godzina":"data i godzina","pobor":"energia pobrana z sieci","oddanie":"energia oddana do sieci","wartosc":"ilość energii, a rodzaj jest w innej kolumnie","kierunek":"rodzaj energii: pobrana albo oddana","godziny_doby":"kolejne godziny doby","strefa":"strefa taryfy","jednostka":"jednostka","inna":"coś innego","nie_wiem":"nie wiem"},
  "ogolny_postac_dlugi": "Według narzędzia każdy wiersz tego pliku to jeden odczyt jednego rodzaju energii.",
  "ogolny_postac_kolumnowy": "Według narzędzia każdy wiersz tego pliku to jeden odczyt, a energia pobrana i oddana są w osobnych kolumnach.",
  "ogolny_postac_doba": "Według narzędzia każdy wiersz tego pliku to jedna doba, a kolejne godziny są w osobnych kolumnach.",
  "opcje_jednostka": {"kWh":"kWh","Wh":"Wh","MWh":"MWh","nie_wiem":"nie wiem"},
};

test("tryb ogólny: teksty zwracane przez moduły są zatwierdzone przez właściciela, słowo w słowo", () => {
  assert.equal(Object.keys(TEKSTY_TRYB_OGOLNY).length, 43, "wszystkie klucze tabeli");
  for (const [klucz, tekst] of Object.entries(TEKSTY_TRYB_OGOLNY)) assert.deepEqual(TEKSTY[klucz], tekst, klucz);
});

test("tryb ogólny: każdy klucz, który zwracają moduły, ma tekst", () => {
  const klucze = [
    ...Object.values(KLUCZE_KODOW), ...Object.values(KLUCZE_UWAG), ...Object.values(KLUCZE_POWODOW),
    ...Object.values(KLUCZE_POSTACI), ...Object.values(KLUCZE_UKLADOW),
    ...["czas", "liczba", "etykieta", "tekst", "stala", "pusta"].map((r) => `ogolny_rodzaj_${r}`),
    "tryb_mieszany", "plik_za_duzy", "ogolny_zakres", "ogolny_zakres_miesiace", "ogolny_zakres_kierunek", "zakres_brak",
    "ogolny_za_malo_kolumn", "ogolny_operator_brak", "ogolny_wiele_punktow", "ogolny_brak_danych", "ogolny_brak_danych_usuniete", "ogolny_pominiete",
    "arkusz_wybrany", "arkusz_liczby", "blad_za_duzo_plikow", "blad_duplikat",
  ];
  assert.deepEqual(klucze.filter((k) => !(k in TEKSTY)), []);
});

test("tryb ogólny: opcje ról, jednostek i operatorów mają tekst dla każdej wartości z modułów, w tej samej kolejności", () => {
  assert.deepEqual(Object.keys(TEKSTY.opcje_rola), ROLE);
  assert.deepEqual(Object.keys(TEKSTY.opcje_jednostka), JEDNOSTKI);
  assert.deepEqual(Object.keys(TEKSTY.opcje_operator), OPERATORZY);
});

test("tryb ogólny: wstawki w tekstach występują raz, a tekst o układzie PGE nie mówi o układzie niepotwierdzonym", () => {
  for (const [klucz, wstawki] of Object.entries({ ogolny_zakres_miesiace: ["n", "od", "do"], ogolny_pominiete: ["przed", "po"], ogolny_naglowek_zastapiony: ["nazwa"], arkusz_wybrany: ["nazwa"] })) {
    const teksty = typeof TEKSTY[klucz] === "string" ? [TEKSTY[klucz]] : Object.values(TEKSTY[klucz]);
    for (const t of teksty) for (const w of wstawki) assert.equal(t.split(`{${w}}`).length, 2, `${klucz}: {${w}}`);
  }
  assert.equal(wypelnij(TEKSTY.ogolny_pominiete, { przed: 3, po: 1 }), "Narzędzie pominęło wiersze, które nie należą do tabeli z danymi: 3 przed nią i 1 po niej.");
  assert.doesNotMatch(TEKSTY.ogolny_uklad_pge, /nie sprawdziliśmy|niepotwierdzon|prawdziwym pliku/);
  assert.doesNotMatch(TEKSTY.ogolny_wstep, /zaznaczyło kolumny z nazwiskami/);
  assert.ok(!("blad_arkusz_ogolny" in TEKSTY), "tekst blad_arkusz_ogolny nie istnieje: zastępuje go blad_arkusz_inny");
});

// Teksty dopisane w wersji 0.3.0 razem z kodem komentarza, nowych pól formularza, limitu plików,
// potwierdzenia w trybie ogólnym i odpowiedzi serwera; zatwierdzone przez właściciela, słowo w słowo.
const TEKSTY_A4B = {
  "blad_za_duzo_plikow": "Do jednego zgłoszenia możesz dodać najwyżej 12 plików.",
  "komentarz_za_dlugi": "Uwagi mogą mieć najwyżej 1000 znaków.",
  "komentarz_tylko_pusty": "Napisz kilka słów, żeby wysłać wiadomość.",
  "komentarz_blad": "Nie udało się wysłać wiadomości. Spróbuj za kilka minut albo napisz na raporty@prosumentlab.pl.",
  "wyslane_komentarz": "Potwierdzenie wysłaliśmy na adres {adres}. Odpiszemy na ten sam adres.",
  "wyslane_komentarz_bez_potwierdzenia": "Wiadomość do nas dotarła, ale nie udało się wysłać potwierdzenia na adres {adres}. Jeśli adres jest błędny, popraw go i wyślij wiadomość jeszcze raz.",
  "wysylka_blad_trwaly": "Nie udało się przyjąć zgłoszenia i ponowna próba tego nie zmieni. Zapisz plik i wyślij go e-mailem.",
  "zgloszenie_za_duzy_opis": "Te pliki mają za dużo kolumn, żeby wysłać je w jednym zgłoszeniu. Usuń część plików i wyślij je osobno.",
  "ogolny_potwierdzenie_brak": "Zaznacz potwierdzenie pod podglądem, żeby przejść dalej.",
  "ogolny_kod_pocztowy": "W kolumnie „{kolumna}” jest coś, co wygląda na kod pocztowy. Jeśli to część adresu, usuń tę kolumnę.",
  "instalacja_produkcja_okres_brak": "Wybierz okres, za który podajesz produkcję, albo zostaw pole produkcji puste.",
  "instalacja_produkcja_format": "Wpisz liczbę całkowitą w kWh, na przykład 5200.",
  "instalacja_oferta_niepelna": "Wpisz pojemność i cenę z oferty albo zostaw oba pola puste.",
  "instalacja_oferta_cena_format": "Wpisz cenę w pełnych złotych, na przykład 24000.",
};

test("wersja 0.3.0 (komentarz, nowe pola, limit plików, odpowiedzi): teksty zatwierdzone przez właściciela, słowo w słowo", () => {
  assert.equal(Object.keys(TEKSTY_A4B).length, 14);
  for (const [klucz, tekst] of Object.entries(TEKSTY_A4B)) assert.equal(TEKSTY[klucz], tekst, klucz);
  assert.deepEqual(TEKSTY.pola_nazwy.produkcja_roczna_kwh, "roczna produkcja");
  assert.deepEqual(TEKSTY.pola_nazwy.produkcja_okres, "okres produkcji");
  assert.deepEqual(TEKSTY.pola_nazwy.oferta_magazyn_pojemnosc_kwh, "pojemność magazynu z oferty");
  assert.deepEqual(TEKSTY.pola_nazwy.oferta_magazyn_cena_brutto_zl, "cena magazynu z oferty");
  // Nowe wpisy pola_nazwy nie zastąpiły dotychczasowych.
  assert.equal(TEKSTY.pola_nazwy.taryfa_nazwa, "nazwa grupy taryfowej");
});

// Teksty kreatora w trybie ogólnym, ekranu wiadomości bez pliku i ich zmienione brzmienia w wersji 0.3.0,
// zatwierdzone przez właściciela; słowo w słowo. Odmiany liczby (ogolny_grupa_liczba) i mapy opcji
// sprawdzają osobne testy.
const TEKSTY_KREATOR_0_3_0 = {
  "krok_pliki": "Plik z licznika",
  "kreator_pliki_brak": "Dodaj plik z danymi z licznika, żeby przejść dalej.",
  "wstep_operator": "Narzędzie rozpoznaje pliki z eLicznika Taurona, z eBOK PGE i pliki z danymi godzinowymi od Enei Operator. Plik od innego operatora też możesz dodać: narzędzie pokaże jego kolumny i wskaże te, które trzeba usunąć przed wysłaniem.",
  "wstep_opis": "Narzędzie przygotowuje z Twojego pliku nowy plik, bez numeru punktu poboru (PPE) i numeru płatnika. Robi to w Twojej przeglądarce. Do nas trafi tylko ten nowy plik, i dopiero wtedy, gdy w ostatnim kroku wybierzesz „Wyślij zgłoszenie”. Plik pobrany od operatora zostaje u Ciebie.",
  "podglad_wstep": "Tak wyglądają pliki przygotowane przez narzędzie. Tylko one trafią do nas, a plik pobrany od operatora zostaje u Ciebie. Wybierz nazwę pliku, żeby zobaczyć, co jest w środku.",
  "wysylka_co": "Do ProsumentLab trafią pliki przygotowane przez narzędzie (zgłoszenie {numer}), bez numeru PPE i numeru płatnika, oraz Twój adres e-mail. Plik pobrany od operatora i faktura zostają u Ciebie.",
  "plik_instrukcja": "Nie masz jeszcze pliku? Zobacz, jak go pobrać od swojego operatora.",
  "po_zapisie": "Plik {plik} jest zapisany na Twoim urządzeniu. Teraz wyślij go na adres raporty@prosumentlab.pl. Nie załączaj pliku pobranego prosto od operatora ani faktury.",
  "ogolny_operator": "Kto jest Twoim operatorem sieci?",
  "ogolny_operator_pomoc": "Nazwę operatora znajdziesz na fakturze, w części o dystrybucji.",
  "ogolny_kolumna_wybor": "do zgłoszenia",
  "ogolny_grupa_pokaz": "Pokaż każdą kolumnę osobno",
  "ogolny_zakres_brak": "Pliki nie obejmują żadnego pełnego miesiąca. Jeśli masz dane za dłuższy okres, dodaj kolejny plik. Te pliki możesz wysłać i tak. Obejrzymy je i napiszemy, czy przygotujemy z nich raport.",
  "ogolny_podglad_tytul": "Początek pliku, który trafi do zgłoszenia",
  "ogolny_co_dalej": "Obsługę plików w tym układzie dopiero przygotowujemy, dlatego najpierw je obejrzymy. Potem napiszemy, czy i kiedy przygotujemy z nich raport.",
  "ogolny_potwierdzenie": "Potwierdzam, że w podglądzie nie widzę nazwiska, adresu ani numerów, na przykład numeru licznika, klienta albo umowy.",
  "ogolny_role_wstep": "Przy każdej kolumnie narzędzie napisało, co w niej rozpoznało. Popraw, jeśli coś się nie zgadza. Ten opis trafi do nas razem z plikiem, a samych danych narzędzie nie zmienia.",
  "ogolny_rola_etykieta": "Co jest w tej kolumnie?",
  "ogolny_jednostka": "W jakiej jednostce są ilości energii?",
  "faktura_wstep_ogolny": "Przepisz dane z najnowszej faktury rozliczeniowej, najlepiej za jeden miesiąc z okresu, który obejmuje plik z licznika. Faktura prognozowa się nie nadaje.",
  "pomoc_system_ogolny": "W net-billingu sprzedawca wycenia energię oddaną według rynkowej ceny energii (RCE), która zmienia się w ciągu doby, albo według miesięcznej rynkowej ceny energii (RCEm), jednej na cały miesiąc. Kto zaczął rozliczać się w net-billingu przed 1 lipca 2024 r., ma zwykle RCEm, ale mógł przejść na RCE. W systemie opustów energię oddaną rozlicza się w kWh i na fakturze nie ma depozytu prosumenckiego.",
  "wysylka_co_ogolny": "Do ProsumentLab trafią pliki przygotowane przez narzędzie (zgłoszenie {numer}), bez kolumn usuniętych w pierwszym kroku, oraz Twój adres e-mail. Plik pobrany od operatora i faktura zostają u Ciebie.",
  "wyslane_potwierdzenie_ogolny": "Potwierdzenie wysłaliśmy na adres {adres}. W ciągu 10 dni roboczych napiszemy na ten adres, czy z Twoich plików przygotujemy raport i kiedy.",
  "komentarz_etykieta": "Twoje uwagi (nieobowiązkowe)",
  "komentarz_pomoc": "Napisz, co było niejasne albo czego zabrakło. Uwagi trafią do nas razem ze zgłoszeniem.",
  "komentarz_tylko_pokaz": "Nie udało się dodać pliku? Napisz do nas",
  "komentarz_tylko_tytul": "Wiadomość do ProsumentLab",
  "komentarz_tylko_wstep": "Napisz, od jakiego operatora masz plik i co się stało. Odpiszemy na adres, który podasz.",
  "komentarz_tylko_pole": "Twoja wiadomość",
  "komentarz_odcisk": "Dołącz opis układu pliku, czyli nazwy kolumn i rodzaj danych w każdej z nich, bez żadnych wartości z pliku.",
  "komentarz_odcisk_pokaz": "Pokaż, co zostanie dołączone",
  "komentarz_tylko_co": "Do ProsumentLab trafi Twoja wiadomość i adres e-mail, a jeśli wybierzesz operatora, także jego nazwa. Sam plik zostaje u Ciebie.",
  "komentarz_tylko_przycisk": "Wyślij wiadomość",
  "komentarz_wroc": "Wróć do dodawania pliku",
  "komentarz_niedostepny": "Wiadomość z narzędzia można wysłać tylko pod adresem prosumentlab.pl. Napisz na raporty@prosumentlab.pl.",
  "wyslane_komentarz_tytul": "Wiadomość wysłana",
  // Teksty dla trybu ogólnego i ekranu wiadomości oraz zmienione brzmienia stopki i limitu.
  "ogolny_operator_nazwa": "Operator: {nazwa}",
  "opis_komentarz": "Twoje uwagi",
  "opis_pomiary_ogolny": "dane z pliku {nazwa}, bez kolumn usuniętych w kroku 1",
  "wyslane_bez_potwierdzenia_ogolny": "Zgłoszenie do nas dotarło, ale nie udało się wysłać potwierdzenia na adres {adres}. W ciągu 10 dni roboczych napiszemy na ten adres, czy z Twoich plików przygotujemy raport. Jeśli adres jest błędny, popraw go i wyślij zgłoszenie jeszcze raz.",
  "wyslane_numer_pomoc_komentarz": "Podaj go, gdy będziesz do nas pisać w tej sprawie.",
  "wysylka_blad_limit_komentarz": "Z tego urządzenia albo na ten adres wysłano w ciągu ostatnich 24 godzin kilka wiadomości. Spróbuj później.",
  "wysylka_blad_limit": "Z tego urządzenia albo na ten adres wysłano w ciągu ostatnich 24 godzin kilka zgłoszeń. Spróbuj później albo zapisz plik i wyślij go e-mailem.",
  "komentarz_tylko_za_dlugi": "Wiadomość może mieć najwyżej 1000 znaków.",
  "komentarz_licznik": "{n} / 1000",
  "wersja": "To jest wersja {wersja}. Kod tej wersji jest publiczny na GitHubie. Narzędzie wysyła dane dopiero po wybraniu „Wyślij zgłoszenie” albo „Wyślij wiadomość”. Nie wysyła niczego do usług AI.",
};

test("wersja 0.3.0 (kreator w trybie ogólnym, wiadomość bez pliku, zmienione brzmienia): teksty zatwierdzone przez właściciela, słowo w słowo", () => {
  assert.equal(Object.keys(TEKSTY_KREATOR_0_3_0).length, 46);
  for (const [klucz, tekst] of Object.entries(TEKSTY_KREATOR_0_3_0)) assert.equal(TEKSTY[klucz], tekst, klucz);
  // Liczba kolumn grupy w trzech formach (z makiety: „(24 kolumny)”); n od 4 w górę.
  assert.deepEqual(TEKSTY.ogolny_grupa_liczba, { jeden: "({n} kolumna)", kilka: "({n} kolumny)", wiele: "({n} kolumn)" });
  assert.equal(tekst(TEKSTY, "ogolny_grupa_liczba", { n: 24 }), "(24 kolumny)");
  assert.equal(tekst(TEKSTY, "ogolny_grupa_liczba", { n: 5 }), "(5 kolumn)");
  assert.equal(tekst(TEKSTY, "ogolny_grupa_liczba", { n: 22 }), "(22 kolumny)");
  // Teksty, które zniknęły (ogolny_wykryto, blad_inny_operator w kreatorze) nie wracają przez przypadek.
  assert.ok(!("ogolny_wykryto" in TEKSTY));
});

test("wersja 0.3.0: wstawki w nowych tekstach kreatora występują dokładnie raz", () => {
  assert.equal(TEKSTY.wysylka_co_ogolny.split("{numer}").length, 2);
  assert.equal(TEKSTY.wyslane_potwierdzenie_ogolny.split("{adres}").length, 2);
  assert.equal(TEKSTY.wyslane_komentarz.split("{adres}").length, 2);
  assert.equal(TEKSTY.wyslane_komentarz_bez_potwierdzenia.split("{adres}").length, 2);
  assert.equal(TEKSTY.po_zapisie.split("{plik}").length, 2);
});

test("tryb ogólny: słowo „eLicznik” w zmienionych brzmieniach tylko tam, gdzie mówi o Taurona (jedno brzmienie prawdziwe w każdym trybie)", () => {
  for (const k of ["wstep_opis", "podglad_wstep", "wysylka_co", "po_zapisie", "krok_pliki", "kreator_pliki_brak", "plik_instrukcja"]) {
    assert.doesNotMatch(TEKSTY[k], /eLicznik/, k);
  }
});

test("wersja 0.3.0: licznik uwag bez słów z kodu, 429 bez słowa „dziś”, wstawki w nowych tekstach raz", () => {
  assert.equal(tekst(TEKSTY, "komentarz_licznik", { n: 123 }), "123 / 1000");
  assert.doesNotMatch(TEKSTY.wysylka_blad_limit, /dziś/);
  assert.doesNotMatch(TEKSTY.wysylka_blad_limit_komentarz, /dziś/);
  for (const [k, w] of Object.entries({ ogolny_operator_nazwa: "{nazwa}", opis_pomiary_ogolny: "{nazwa}", wyslane_bez_potwierdzenia_ogolny: "{adres}", komentarz_licznik: "{n}", wersja: "{wersja}" })) {
    assert.equal(TEKSTY[k].split(w).length, 2, k);
  }
  // Stopka mówi o obu przyciskach wysyłki, a „zgłoszenie” i „wiadomość” wskazują na przyciski ze strony.
  assert.ok(TEKSTY.wersja.includes(`„${TEKSTY.wysylka_przycisk}”`) && TEKSTY.wersja.includes(`„${TEKSTY.komentarz_tylko_przycisk}”`));
});

// Runda 2 odbioru wersji 0.3.0: tekst przy wyborze pliku dla wszystkich operatorów, własny tekst za dużej
// liczby w kroku 4 i uwaga o cenie z oferty. Zatwierdzone przez właściciela, słowo w słowo.
const TEKSTY_RUNDA_2 = {
  "pliki_wybor": "Wybierz plik z danymi godzinowymi pobrany ze strony operatora, w formacie CSV albo XLSX. Jeśli dane za dłuższy okres są w kilku plikach, dodaj wszystkie. eLicznik Taurona daje najwyżej 12 miesięcy w jednym pliku.",
  "instalacja_liczba_za_duza": "Ta liczba jest za duża. Sprawdź, czy nie ma w niej dodatkowej cyfry.",
  "instalacja_oferta_nietypowa": "Cena nie pasuje do pojemności magazynu. Sprawdź, czy obie liczby są takie jak w ofercie.",
};

test("runda 2 odbioru 0.3.0: trzy teksty słowo w słowo, a pliki_wybor_inny nie istnieje ani w tekstach, ani na stronie", () => {
  for (const [klucz, tekst] of Object.entries(TEKSTY_RUNDA_2)) assert.equal(TEKSTY[klucz], tekst, klucz);
  assert.ok(!("pliki_wybor_inny" in TEKSTY));
  const html = readFileSync(join(APP, "index.html"), "utf8");
  assert.doesNotMatch(html, /pliki_wybor_inny/);
  assert.equal(html.split('data-tekst="pliki_wybor"').length, 2, "tekst wyboru pliku stoi na stronie raz");
  // Uwaga o cenie stoi w polu ceny z oferty, w stylu uwagi (jak uwagi kroku 3), a nie błędu.
  assert.match(html, /data-pole="oferta_magazyn_cena_brutto_zl"[\s\S]*?<p class="uwaga" id="oferta-nietypowa" data-tekst="instalacja_oferta_nietypowa" hidden><\/p>/);
});

// Teksty nowych pól formularza (roczna produkcja, oferta na magazyn, rodzaj umowy) oraz grup taryfowych
// i nazw stref według operatora; zatwierdzone przez właściciela, słowo w słowo. Mapy opcji i listy nazw
// stref są w postaci, w jakiej leżą w pliku tekstów.
const TEKSTY_POLA_0_3_0 = {
  "instalacja_produkcja": "Roczna produkcja instalacji w kWh",
  "instalacja_produkcja_pomoc": "Znajdziesz ją w aplikacji falownika. Wpisz, jeśli ją znasz. Bez niej oszacujemy produkcję z mocy instalacji.",
  "instalacja_produkcja_okres": "Za jaki okres jest ta produkcja?",
  "opcje_produkcja_okres": { ostatnie_12_miesiecy: "ostatnie 12 miesięcy", rok: "rok {rok}" },
  "instalacja_oferta": "Masz ofertę na magazyn energii? Wpisz pojemność i cenę z oferty. Raport sprawdzi, czy ten magazyn się zwróci. Bez oferty pokaże tylko, ile najwyżej może kosztować magazyn, żeby się zwrócił. Tak jest w net-billingu, gdy dane z licznika obejmują 12 pełnych miesięcy.",
  "instalacja_oferta_pojemnosc": "Pojemność magazynu z oferty w kWh",
  "instalacja_oferta_cena": "Cena z montażem w zł brutto",
  "faktura_rodzaj_umowy": "Czy cenę energii masz z taryfy sprzedawcy zatwierdzonej przez Prezesa Urzędu Regulacji Energetyki?",
  "opcje_rodzaj_umowy": { taryfa_ure: "tak, z taryfy", oferta: "nie, z oferty albo cennika sprzedawcy", nie_wiem: "nie wiem" },
  "pomoc_rodzaj_umowy": "Od grudnia 2026 r. sprzedawca dolicza opłatę abonamentową, jeśli płacisz według taryfy zatwierdzonej przez Prezesa Urzędu Regulacji Energetyki. Jeśli na fakturze albo w umowie jest nazwa oferty lub cennika, wybierz drugą odpowiedź.",
  "strefy_nazwy_pomoc": "Nazwy stref pochodzą z taryfy na 2026 r. Jeśli na Twojej fakturze strefy nazywają się inaczej, wpisz najpierw cenę w droższej strefie, a potem w tańszej.",
  "taryfa_inna_pomoc": "Jeśli Twojej grupy taryfowej nie ma na liście, wybierz „inna” i wpisz jej nazwę z faktury.",
  "taryfa_przedplata_pomoc": "Jeśli masz licznik przedpłatowy i grupę G11p albo G12p, wybierz G11 albo G12.",
  "strefy_ogolne_2": ["strefa droższa (dzienna albo szczytowa)", "strefa tańsza (nocna albo pozaszczytowa)"],
  // Komunikat po zmianie operatora.
  "faktura_taryfa_po_zmianie": "Po zmianie operatora wybierz grupę taryfową jeszcze raz. Wpisane ceny zostały w polach poniżej.",
};

test("wersja 0.3.0 (nowe pola, grupy taryfowe według operatora): teksty zatwierdzone przez właściciela, słowo w słowo", () => {
  assert.equal(Object.keys(TEKSTY_POLA_0_3_0).length, 15);
  for (const [klucz, tekst] of Object.entries(TEKSTY_POLA_0_3_0)) assert.deepEqual(TEKSTY[klucz], tekst, klucz);
  // Nowe opcje grup w kolejności z listy wartości modułu formularza, „inna” na końcu.
  assert.deepEqual(TEKSTY.opcje_taryfa, { g11: "G11", g12: "G12", g12w: "G12w", g13: "G13", g12n: "G12n", g12r: "G12r", g12as: "G12as", inna: "inna" });
  // Dotychczasowe nazwy stref bez zmian: zmienia się tylko to, która para stoi przy której grupie.
  assert.deepEqual(TEKSTY.strefy_g12, ["strefa dzienna", "strefa nocna"]);
  assert.deepEqual(TEKSTY.strefy_g12w, ["strefa szczytowa", "strefa pozaszczytowa"]);
});

test("wersja 0.3.0: „rok {rok}” składa się z wstawką roku, a „inna” w tekście o grupie jest w cudzysłowie", () => {
  assert.equal(wypelnij(TEKSTY.opcje_produkcja_okres.rok, { rok: "2025" }), "rok 2025");
  assert.equal(TEKSTY.opcje_produkcja_okres.rok.split("{rok}").length, 2);
  assert.ok(TEKSTY.taryfa_inna_pomoc.includes(`„${TEKSTY.opcje_taryfa.inna}”`));
});

// Tekst o seriach usuniętych z pliku z eLicznika, zatwierdzony przez właściciela; słowo w słowo.
// Zastępuje uwagę o energii biernej (klucz uwaga_bierna już nie istnieje).
const PLIK_SERIE_USUNIETE =
  "W pliku były też inne rodzaje energii: {serie}. Narzędzie nie dołącza ich do zgłoszenia, bo do raportu potrzebujemy tylko energii pobranej i oddanej po zbilansowaniu.";

test("wersja 0.3.0: plik_serie_usuniete słowo w słowo, z wstawką {serie} raz, a uwaga_bierna nie istnieje", () => {
  assert.equal(TEKSTY.plik_serie_usuniete, PLIK_SERIE_USUNIETE);
  assert.equal(TEKSTY.plik_serie_usuniete.split("{serie}").length, 2);
  assert.ok(WSTAWKI.has("serie"));
  assert.equal("uwaga_bierna" in TEKSTY, false);
  // Lista serii jest wstawiona tak, że po niej stoi kropka zdania (raz).
  assert.equal(
    wypelnij(TEKSTY.plik_serie_usuniete, { serie: "energia czynna oddana, energia czynna pobrana" }).split(". ")[0],
    "W pliku były też inne rodzaje energii: energia czynna oddana, energia czynna pobrana",
  );
});

// Teksty, których strona nie pokazuje: błędy pierwszego odczytu pliku z eLicznika, po których strona
// czyta plik w trybie ogólnym (kody zostają jako sygnał i jako wyjście wiersza poleceń), oraz uwaga
// o energii biernej, którą zastąpiło usuwanie serii (plik_serie_usuniete).
test("teksty bez użycia na stronie nie istnieją: uwaga_bierna, blad_arkusz, blad_kodowanie, blad_inny_operator", () => {
  for (const k of ["uwaga_bierna", "blad_arkusz", "blad_kodowanie", "blad_inny_operator"]) assert.equal(k in TEKSTY, false, k);
  // Teksty, które strona pokazuje po tych samych sygnałach, zostają.
  for (const k of ["blad_kodowanie_ogolny", "blad_arkusz_inny", "blad_za_duzy", "blad_nieznany", "blad_naglowek"]) assert.ok(k in TEKSTY, k);
});

// Teksty zatwierdzone przez właściciela po przeglądzie wydania 0.3.0; słowo w słowo. Trzy pierwsze to
// brzmienia trybu ogólnego bez odwołania do rysunku faktury (rysunek jest tam schowany), czwarte to błąd
// pliku, którego przeglądarka nie dała odczytać, piąte to błąd wyboru pozycji z listy.
const TEKSTY_PO_PRZEGLADZIE = {
  "pomoc_taryfa_ogolny": "Grupa taryfowa to oznaczenie w rodzaju G11 albo G12. Jest na fakturze przy danych punktu poboru.",
  "pomoc_okres_ogolny": "Daty, za które sprzedawca rozlicza energię na tej fakturze. Faktura obejmuje okres, który już się skończył.",
  "pomoc_cena_stala_ogolny": "Cena netto za 1 kWh z części faktury o sprzedaży energii.",
  "blad_nieznany_ogolny": "Narzędzie nie odczytało tego pliku. Pobierz go jeszcze raz ze strony operatora i dodaj ponownie.",
  "blad_wyboru": "Wybierz pozycję z listy.",
};

test("po przeglądzie 0.3.0: pięć nowych tekstów słowo w słowo", () => {
  for (const [klucz, tekst] of Object.entries(TEKSTY_PO_PRZEGLADZIE)) assert.equal(TEKSTY[klucz], tekst, klucz);
});

test("rysunek schowany: kroki 2 i 3 bez słów o rysunku i eLiczniku (każde brzmienie z „rysunku” ma wariant _ogolny)", () => {
  const html = readFileSync(join(APP, "index.html"), "utf8");
  // Słowo „rysunku” (odwołanie do numerów na rysunku faktury) mają tylko brzmienia trybu Taurona, a każde z nich
  // ma w index.html wariant data-tekst-ogolny albo data-tekst-bez-rysunku w tym samym elemencie.
  const zRysunkiem = Object.entries(TEKSTY).filter(([, w]) => typeof w === "string" && /rysunku/.test(w)).map(([k]) => k).sort();
  assert.deepEqual(zRysunkiem, ["faktura_wstep", "pomoc_cena_stala", "pomoc_okres", "pomoc_system", "pomoc_taryfa"]);
  const wariant = new Map([...html.matchAll(/<[^>]*data-tekst="([^"]+)"[^>]*data-tekst-(?:ogolny|bez-rysunku)="([^"]+)"[^>]*>/g)].map((m) => [m[1], m[2]]));
  for (const k of zRysunkiem) assert.equal(wariant.get(k), `${k}_ogolny`, k);
  // Trzy podpowiedzi zależą od widoczności rysunku (data-tekst-bez-rysunku), pozostałe dwa od trybu (data-tekst-ogolny).
  for (const k of ["pomoc_okres", "pomoc_taryfa", "pomoc_cena_stala"]) assert.match(html, new RegExp(`data-tekst="${k}" data-tekst-bez-rysunku="${k}_ogolny"`), k);
  for (const k of ["faktura_wstep", "pomoc_system", "pomoc_cena_dynamiczna"]) assert.match(html, new RegExp(`data-tekst="${k}" data-tekst-ogolny="${k}_ogolny"`), k);
  // Widoczny tekst kroków 2 i 3 w trybie ogólnym: brzmienie _ogolny tam, gdzie jest, poza zwiniętym rysunkiem.
  const kroki = [...html.matchAll(/<section class="krok" id="krok-(?:faktura|cena)"[\s\S]*?<\/section>/g)].map((m) => m[0].replace(/<details class="rysunek-pokaz"[\s\S]*?<\/details>/g, ""));
  assert.equal(kroki.length, 2);
  let sprawdzone = 0;
  for (const krok of kroki) {
    for (const m of krok.matchAll(/data-tekst="([^"]+)"(?:[^>]*data-tekst-(?:ogolny|bez-rysunku)="([^"]+)")?/g)) {
      const w = TEKSTY[m[2] ?? m[1]];
      for (const linia of Array.isArray(w) ? w : [w]) {
        assert.doesNotMatch(linia, /rysunku|eLicznik/, m[2] ?? m[1]);
        sprawdzone++;
      }
    }
  }
  assert.ok(sprawdzone > 30, "przejrzano teksty obu kroków");
});

// Wersja 0.3.1: błąd pola grupy taryfowej, gdy strefy w pliku godzinowym nie pasują do grupy z formularza
// (tryb Taurona); zatwierdzony przez właściciela, słowo w słowo. Nie nazywa grupy z pliku.
test("wersja 0.3.1: faktura_taryfa_niezgodna słowo w słowo, bez nazwy grupy z pliku", () => {
  assert.equal(
    TEKSTY.faktura_taryfa_niezgodna,
    "Strefy w pliku godzinowym nie pasują do tej grupy taryfowej. Sprawdź grupę na najnowszej fakturze. Jeśli się zgadza, napisz na adres raporty@prosumentlab.pl, bez załącznika, a ustalimy, co dalej.",
  );
  assert.doesNotMatch(TEKSTY.faktura_taryfa_niezgodna, /G1[123]/);
});

// Wersja 0.3.2: legenda faktury i pomoc o systemie rozliczenia według faktur innych osób; teksty
// zatwierdzone przez właściciela, słowo w słowo. Punkty legendy 5, 6, 10 i 11 to indeksy 4, 5, 9 i 10.
test("wersja 0.3.2: punkty 5, 6, 10 i 11 legendy faktury i pomoc o systemie słowo w słowo", () => {
  assert.equal(
    TEKSTY.faktura_legenda[4],
    "Sposób wyceny energii oddanej opisuje akapit na górze drugiej strony, który zaczyna się od słów „Depozyt prosumencki wyliczany jest”. Jeśli są w nim słowa „rynkowej miesięcznej ceny”, wybierz „net-billing, cena miesięczna (RCEm)”. Jeśli jest w nim tylko „rynkowych cen RCE”, wybierz „net-billing, cena zmienna w ciągu doby (RCE)”.",
  );
  assert.equal(
    TEKSTY.faktura_legenda[5],
    "Cenę energii znajdziesz w części „Sprzedaż energii elektrycznej”, w wierszach pod napisem „Energia czynna” albo „Energia elektryczna czynna”, w kolumnie „Cena netto (zł)”.",
  );
  assert.equal(
    TEKSTY.faktura_legenda[9],
    "Stałą przesyłową znajdziesz w tej samej części i kolumnie, w wierszu „Stała przesyłowa” albo „Składnik stały stawki sieciowej”.",
  );
  assert.equal(
    TEKSTY.faktura_legenda[10],
    "Opłatę przejściową znajdziesz w tej samej części i kolumnie, w wierszu „Opłata przejściowa” albo „Stawka opłaty przejściowej”.",
  );
  assert.equal(
    TEKSTY.pomoc_system,
    "W net-billingu sprzedawca wycenia energię oddaną według rynkowej ceny energii (RCE), która zmienia się w ciągu doby, albo według miesięcznej rynkowej ceny energii (RCEm), jednej na cały miesiąc. Na fakturze Taurona jest to w akapicie o depozycie prosumenckim (punkt 5 na rysunku): „rynkowych cen RCE” albo „rynkowej miesięcznej ceny”. Kto zaczął rozliczać się w net-billingu przed 1 lipca 2024 r., ma zwykle RCEm, ale mógł przejść na RCE. W systemie opustów energię oddaną rozlicza się w kWh i na fakturze nie ma depozytu prosumenckiego.",
  );
  assert.equal(TEKSTY.faktura_legenda.length, 12);
});

test("wersja 0.3.2: żaden tekst w teksty.js nie zawiera „ceny RCEm”", () => {
  const wszystkie = readFileSync(join(fileURLToPath(new URL("../app", import.meta.url)), "teksty.js"), "utf8");
  assert.ok(!wszystkie.includes("ceny RCEm"));
});

// Wersja 0.3.3, Pstryk i ujemna cena dynamiczna: teksty zatwierdzone przez właściciela, słowo w słowo.
const TEKSTY_PSTRYK = {
  pstryk_faktura: "Na fakturze Pstryka w polu „Sprzedawca” jest Bankilo Obrót S.A., a miesiąc znajdziesz w polu „Za okres”. Faktury Pstryka mają tytuł „Faktura prognozowana”. Mimo to przepisz dane z najnowszej z nich.",
  pstryk_system: "Pstryk wycenia energię oddaną według cen z giełdy energii, osobnych dla każdej godziny, więc wybierz „net-billing, cena zmienna w ciągu doby (RCE)”.",
  pstryk_taryfa: "Na fakturach Pstryka, które widzieliśmy, nie ma grupy taryfowej. Znajdziesz ją na fakturze od poprzedniego sprzedawcy, przy danych punktu poboru.",
  pstryk_cena: "Na fakturze Pstryka średnią cenę znajdziesz w tabeli „Pobrana energia”, w wierszu „Pobrana energia”, w kolumnie „Cena netto”. Jeśli jest ujemna, wpisz ją z minusem. Nie wpisuj „średnioważonego kosztu energii” z osobnej ramki, bo to cena brutto razem z opłatą za obsługę.",
  pstryk_oplaty: "Opłat stałych z faktury Pstryka nie przepisuj. Opłaty za dystrybucję są tam jedną kwotą, opłata za obsługę zależy od ilości pobranej energii, a opłata aktywacyjna jest jednorazowa.",
};

test("wersja 0.3.3: pięć podpowiedzi Pstryka i błąd ujemnej ceny stałej słowo w słowo", () => {
  for (const [klucz, tekst] of Object.entries(TEKSTY_PSTRYK)) assert.equal(TEKSTY[klucz], tekst, klucz);
  assert.equal(TEKSTY.faktura_cena_ujemna, "Ujemna może być tylko cena dynamiczna. Jeśli płacisz według ceny dynamicznej, zmień odpowiedź w pytaniu o rodzaj ceny.");
});

test("wersja 0.3.3: każda podpowiedź Pstryka stoi na stronie raz, jako podpowiedź z warunkiem sprzedawca=pstryk", () => {
  const html = readFileSync(join(APP, "index.html"), "utf8");
  for (const klucz of Object.keys(TEKSTY_PSTRYK)) {
    const wystapienia = html.match(new RegExp(`data-tekst="${klucz}"`, "g")) ?? [];
    assert.equal(wystapienia.length, 1, klucz);
    assert.match(html, new RegExp(`<p class="podpowiedz" data-tekst="${klucz}" data-warunek="sprzedawca=pstryk" hidden></p>`), klucz);
  }
  // Podpowiedzi Pstryka nie odsyłają do rysunku faktury Taurona, bo przy Pstryku rysunku nie ma.
  for (const tekst of Object.values(TEKSTY_PSTRYK)) assert.doesNotMatch(tekst, /rysunk/);
});

// Wersja 0.3.3, PGE Obrót i Enea: osiem podpowiedzi zatwierdzonych przez właściciela, słowo w słowo.
// Klucz, miejsce (krok i warunek sprzedawcy) i brzmienie. Podpowiedzi stoją po podpowiedziach Pstryka.
const TEKSTY_PGE_ENEA = {
  pge_faktura: "Faktura PGE często obejmuje kilka miesięcy. Jeśli w kolumnie z okresem każdy miesiąc ma osobne wiersze, wybierz niżej jeden miesiąc i przepisuj liczby tylko z jego wierszy. Jeśli cena energii ma jeden wiersz za cały okres, zaznacz „Faktura obejmuje inny okres niż jeden miesiąc” i wpisz daty z tej kolumny.",
  pge_taryfa: "Jeśli faktura PGE ma kolumnę „taryfa”, grupę taryfową znajdziesz w tej kolumnie, przy każdym wierszu opłat.",
  pge_cena: "Na fakturze PGE cenę energii znajdziesz w kolumnie „Cena jedn.”, w wierszach „Energia całodobowa”, „Energia dzienna” i „Energia nocna” albo „Energia elektryczna dzień” i „Energia elektryczna noc”.",
  pge_oplaty: "Opłaty stałe na fakturze PGE są w tej samej kolumnie „Cena jedn.”. Stała przesyłowa to wiersz „Opłata sieciowa stała” albo „Składnik stały stawki sieciowej”, a opłata abonamentowa to „Abonament” albo „Opłata abonamentowa”. Opłatę mocową znajdziesz w wierszu, który zaczyna się od słów „Opłata mocowa”. Opłatę handlową, jeśli jest, wpisz jako inną stałą opłatę.",
  enea_faktura: "Na fakturze Enei okres znajdziesz w prawym górnym rogu części „Miejsce poboru energii”, w polu „Za okres”. Faktura często obejmuje kilka miesięcy, ale ceny i opłaty podaje osobno dla każdego miesiąca. Wybierz niżej jeden miesiąc i przepisuj liczby tylko z jego wierszy.",
  enea_taryfa: "Na fakturze Enei grupę taryfową znajdziesz w prawym górnym rogu części „Miejsce poboru energii”, pod okresem, w polu „Grupa taryfowa”.",
  enea_cena: "Na fakturze Enei cenę energii znajdziesz w części „ROZLICZENIE - SPRZEDAŻ ENERGII”, w wierszach pod napisem „Energia elektryczna czynna”, w kolumnie „Cena jedn. netto (zł)”. Wiersze miesięcy idą po kolei, od pierwszego miesiąca okresu.",
  enea_oplaty: "Opłaty stałe na fakturze Enei są w części „ROZLICZENIE - USŁUGA DYSTRYBUCJI ENERGII”, w kolumnie „Cena jedn. netto (zł)”, a kolumna „Data” podaje koniec miesiąca. Stała przesyłowa to wiersz „Opłata stała sieciowa”, a opłata abonamentowa to „Opłata abonamentowa”. Opłatę mocową i przejściową znajdziesz w wierszach, które zaczynają się od tych nazw. Opłata handlowa jest w części „ROZLICZENIE - SPRZEDAŻ ENERGII”.",
};

test("wersja 0.3.3: osiem podpowiedzi PGE Obrót i Enei słowo w słowo", () => {
  for (const [klucz, tekst] of Object.entries(TEKSTY_PGE_ENEA)) assert.equal(TEKSTY[klucz], tekst, klucz);
});

test("wersja 0.3.3: ogolny_co_dalej, ogolny_uklad_pge i faktura_opusty słowo w słowo", () => {
  assert.equal(
    TEKSTY.ogolny_co_dalej,
    "Obsługę plików w tym układzie dopiero przygotowujemy, dlatego najpierw je obejrzymy. Potem napiszemy, czy i kiedy przygotujemy z nich raport.",
  );
  assert.equal(
    TEKSTY.ogolny_uklad_pge,
    "To plik z eBOK PGE. Narzędzie usunie z niego kolumnę z kodem punktu poboru, a daty, kierunki i wartości godzinowe zostawi bez zmian.",
  );
  assert.equal(
    TEKSTY.faktura_opusty,
    "W systemie opustów raport pokaże bilans energii w kWh i to, co zmieniłby magazyn, bez kwot w złotych. Dlatego pozostałych danych z faktury nie wpisuj. W kroku „Dodatkowe dane” podaj moc instalacji, bo od niej zależy, ile energii możesz odebrać z sieci.",
  );
});

// Każda podpowiedź stoi na stronie raz, z warunkiem sprzedawcy, w miejscu z tabeli tekstów: pole sprzedawcy
// w kroku 2 (faktura), grupa taryfowa, cena i opłaty stałe w kroku 3. Kolejność: po podpowiedzi Pstryka.
test("wersja 0.3.3: każda podpowiedź PGE i Enei stoi na stronie raz, z warunkiem sprzedawcy, po podpowiedzi Pstryka", () => {
  const html = readFileSync(join(APP, "index.html"), "utf8");
  for (const klucz of Object.keys(TEKSTY_PGE_ENEA)) {
    const sprzedawca = klucz.startsWith("pge_") ? "pge_obrot" : "enea";
    const wystapienia = html.match(new RegExp(`data-tekst="${klucz}"`, "g")) ?? [];
    assert.equal(wystapienia.length, 1, klucz);
    assert.match(html, new RegExp(`<p class="podpowiedz" data-tekst="${klucz}" data-warunek="sprzedawca=${sprzedawca}" hidden></p>`), klucz);
  }
  const miejsce = (klucz) => html.indexOf(`data-tekst="${klucz}"`);
  for (const rodzaj of ["faktura", "taryfa", "cena", "oplaty"]) {
    assert.ok(miejsce(`pstryk_${rodzaj}`) < miejsce(`pge_${rodzaj}`), `pge_${rodzaj} po pstryk_${rodzaj}`);
    assert.ok(miejsce(`pge_${rodzaj}`) < miejsce(`enea_${rodzaj}`), `enea_${rodzaj} po pge_${rodzaj}`);
  }
  // Krok 2 przed krokiem 3.
  assert.ok(miejsce("enea_faktura") < miejsce("pge_taryfa"));
  assert.ok(miejsce("pge_taryfa") < miejsce("pge_cena") && miejsce("pge_cena") < miejsce("pge_oplaty"));
  // Podpowiedzi opisują faktury słowami, a rysunek faktury Taurona jest schowany tylko przy Pstryku,
  // więc przy PGE i Enei podpowiedzi nie odsyłają do rysunku.
  for (const tekst of Object.values(TEKSTY_PGE_ENEA)) assert.doesNotMatch(tekst, /rysunk/);
});

// Wersja 0.3.3 po odbiorze: uwaga przy Pstryku z ceną stałą i nazwa pola grupy taryfowej przy cenie dynamicznej.
test("wersja 0.3.3: pstryk_cena_stala i faktura_taryfa_dynamiczna słowo w słowo, bez zdania taryfa_przy_dynamicznej", () => {
  assert.equal(
    TEKSTY.pstryk_cena_stala,
    "Pstryk liczy jedną cenę za całą dobę tylko wtedy, gdy licznik nie przesyła odczytów godzinowych. Skoro masz plik godzinowy z licznika, Twoja faktura ma zwykle cenę dynamiczną. Cenę stałą zaznacz tylko wtedy, gdy na fakturze jest jedna cena za całą dobę.",
  );
  assert.equal(TEKSTY.faktura_taryfa_dynamiczna, "Grupa taryfowa (tylko do opłat za dystrybucję)");
  assert.equal(TEKSTY.faktura_taryfa, "Grupa taryfowa");
  assert.ok(!("taryfa_przy_dynamicznej" in TEKSTY), "zdanie taryfa_przy_dynamicznej usunięte");
  assert.ok("taryfa_przy_stalej" in TEKSTY, "zdanie przy cenie stałej zostaje");
});

// Wersja 0.3.3, zgłoszenia bez raportu: braki z faktury i brak pełnego miesiąca zatrzymują „Dalej”, a krótkie dane z fakturą
// idą z tekstami „bez raportu” od kroku 4 do ekranu po wysłaniu. Zdanie o brakach z kroku „Faktura” znika.
test("wersja 0.3.3 (zgłoszenia bez raportu): zmienione teksty słowo w słowo, zdanie faktura_brak_w_kroku_faktura nie istnieje", () => {
  assert.equal(TEKSTY.faktura_brak_obowiazkowych, "Bez tych danych nie przygotujemy raportu: {pola}. Uzupełnij je, żeby przejść dalej.");
  assert.equal(
    TEKSTY.zakres_brak,
    "Dane nie obejmują żadnego pełnego miesiąca, więc nie przygotujemy z nich raportu ani nie sprawdzimy na nich obliczeń. Dodaj plik, który obejmuje co najmniej jeden pełny miesiąc.",
  );
  const [OSTATNIE_JEDEN, OSTATNIE] = ["ten miesiąc", "jeden z tych miesięcy"].map((m) => `Te dane możesz wysłać i tak, razem z danymi z faktury za ${m}. Sprawdzimy na nich odczyt pliku i obliczenia.`);
  assert.deepEqual(TEKSTY.zakres_za_krotki, {
    jeden: `Dane obejmują tylko {n} pełny miesiąc. Z tak krótkiego okresu nie przygotujemy raportu ani wyniku wstępnego. Jeśli masz dane za dłuższy okres, dodaj kolejny plik. ${OSTATNIE_JEDEN}`,
    kilka: `Dane obejmują tylko {n} pełne miesiące z rzędu. Z tak krótkiego okresu nie przygotujemy raportu ani wyniku wstępnego. Jeśli masz dane za dłuższy okres, dodaj kolejny plik. ${OSTATNIE}`,
    wiele: `Dane obejmują tylko {n} pełnych miesięcy z rzędu. Z tak krótkiego okresu nie przygotujemy raportu ani wyniku wstępnego. Jeśli masz dane za dłuższy okres, dodaj kolejny plik. ${OSTATNIE}`,
  });
  assert.ok(!("faktura_brak_w_kroku_faktura" in TEKSTY), "zdanie o brakach z kroku „Faktura” usunięte");
});

test("wersja 0.3.3 (zgłoszenia bez raportu): sześć nowych tekstów „bez raportu” słowo w słowo", () => {
  assert.equal(TEKSTY.instalacja_wstep_bez_raportu, "Z danych za tak krótki okres nie przygotujemy raportu, więc tych odpowiedzi nie potrzebujemy. Przejdź dalej.");
  assert.equal(
    TEKSTY.sprawdzenie_bez_raportu,
    "Z tego zgłoszenia nie przygotujemy raportu, bo dane obejmują za krótki okres. Sprawdzimy na nich odczyt pliku i obliczenia. Jeśli masz dane za dłuższy okres, wróć do kroku „Plik z licznika” i dodaj kolejny plik.",
  );
  assert.equal(
    TEKSTY.zgoda_bez_bez_raportu,
    "Bez tej zgody też nam pomagasz, bo na Twoich danych sprawdzimy odczyt pliku i obliczenia. Bez zgody plik i liczby z faktury usuniemy najpóźniej 3 miesiące po zgłoszeniu.",
  );
  assert.equal(TEKSTY.wysylka_adres_pomoc_bez_raportu, "Na ten adres wyślemy tylko potwierdzenie, bo z tego zgłoszenia nie przygotujemy raportu. Sprawdź go dokładnie.");
  assert.equal(
    TEKSTY.wyslane_potwierdzenie_bez_raportu,
    "Potwierdzenie wysłaliśmy na adres {adres}. Z tego zgłoszenia nie przygotujemy raportu, ale sprawdzimy na nim odczyt pliku i obliczenia. Dziękujemy.",
  );
  assert.equal(
    TEKSTY.wyslane_bez_potwierdzenia_bez_raportu,
    "Zgłoszenie do nas dotarło, ale nie udało się wysłać potwierdzenia na adres {adres}. Z tego zgłoszenia nie przygotujemy raportu, ale sprawdzimy na nim odczyt pliku i obliczenia. Jeśli adres jest błędny, popraw go i wyślij zgłoszenie jeszcze raz.",
  );
  // Teksty podstawowe, które „bez raportu” zastępuje, zostają bez zmian.
  assert.equal(TEKSTY.instalacja_wstep, "Te odpowiedzi nie są obowiązkowe, ale bez nich raport pokaże mniej. Jeśli nie chcesz ich podawać, przejdź dalej.");
  assert.equal(TEKSTY.wysylka_adres_pomoc, "Na ten adres wyślemy potwierdzenie, a w ciągu 10 dni roboczych raport. Sprawdź go dokładnie, bo bez poprawnego adresu nie odpiszemy.");
  // Wstawka {adres} stoi raz w obu tekstach ekranu po wysłaniu (strona dzieli tekst w tym miejscu).
  for (const k of ["wyslane_potwierdzenie_bez_raportu", "wyslane_bez_potwierdzenia_bez_raportu"]) assert.equal(TEKSTY[k].split("{adres}").length, 2, k);
});

test("wersja 0.3.3 (zgłoszenia bez raportu): każdy tekst „bez raportu” stoi na stronie w elemencie ze swoim tekstem podstawowym albo w ramce kroku 5", () => {
  const html = readFileSync(join(APP, "index.html"), "utf8");
  const main = readFileSync(join(APP, "main.js"), "utf8");
  for (const [podstawowy, bez] of [["instalacja_wstep", "instalacja_wstep_bez_raportu"], ["zgoda_bez", "zgoda_bez_bez_raportu"], ["wysylka_adres_pomoc", "wysylka_adres_pomoc_bez_raportu"]]) {
    const el = html.match(new RegExp(`<[^>]*data-tekst="${podstawowy}"[^>]*>`, "g"));
    assert.equal(el?.length, 1, podstawowy);
    assert.match(el[0], new RegExp(`data-tekst-bez-raportu="${bez}"`), podstawowy);
  }
  const ramki = html.match(/<[^>]*data-tekst="sprawdzenie_bez_raportu"[^>]*>/g);
  assert.equal(ramki?.length, 1, "ramka kroku 5 jest raz");
  assert.match(ramki[0], /class="uwaga"/);
  assert.match(ramki[0], /hidden/);
  // Strona wybiera ekran po wysłaniu z dwóch par kluczy; klucze stoją w main.js dosłownie.
  for (const k of ["wyslane_potwierdzenie_bez_raportu", "wyslane_bez_potwierdzenia_bez_raportu"]) assert.ok(main.includes(`"${k}"`), k);
});

test("wersja 0.3.3 (opusty przy krótkich danych): faktura_opusty_za_krotko słowo w słowo, stoi na stronie raz, w elemencie faktura_opusty", () => {
  assert.equal(
    TEKSTY.faktura_opusty_za_krotko,
    "W systemie opustów z danych za tak krótki okres nie przygotujemy raportu ani nie sprawdzimy obliczeń. Dodaj w kroku „Plik z licznika” plik, który obejmuje dłuższy okres.",
  );
  const html = readFileSync(join(APP, "index.html"), "utf8");
  const el = html.match(/<[^>]*data-tekst="faktura_opusty"[^>]*>/g);
  assert.equal(el?.length, 1, "faktura_opusty stoi raz");
  assert.match(el[0], /data-warunek="system_rozliczenia=opusty"/);
  assert.match(el[0], /data-tekst-bez-raportu="faktura_opusty_za_krotko"/);
  assert.equal(html.split("faktura_opusty_za_krotko").length - 1, 1, "tekst za krótki okres stoi tylko jako zamiennik tego elementu");
});

test("wersja 0.3.3: faktura_opusty nie obiecuje już raportu, którego nie ma, i nie zostaje stary tekst o braku raportu", () => {
  assert.doesNotMatch(TEKSTY.faktura_opusty, /jeszcze nie mamy/);
  assert.doesNotMatch(TEKSTY.ogolny_co_dalej, /jeszcze nie umiemy/);
});

test("plik z przycisku „Pobierz dane”: klucza ogolny_elicznik_raport nie ma w żadnym pliku app/ (podpowiedź o zakładce Raporty znika)", () => {
  const pliki = readdirSync(APP, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && /\.(js|html|css)$/.test(e.name));
  assert.ok(pliki.length > 10);
  for (const e of pliki) {
    const sciezka = join(e.parentPath ?? e.path, e.name);
    assert.equal(readFileSync(sciezka, "utf8").includes("ogolny_elicznik_raport"), false, sciezka);
  }
  assert.equal("ogolny_elicznik_raport" in TEKSTY, false);
});

// Wersja 0.3.4: plik „Pobierz dane” z jedną serią energii jest odrzucony przy odczycie.
test("wersja 0.3.4: blad_brak_serii_dane słowo w słowo, jest tekstem odrzucenia pliku i różni się od blad_brak_serii raportu godzinowego", () => {
  assert.equal(TEKSTY.blad_brak_serii_dane, "W pliku brakuje energii pobranej albo oddanej. Pobierz dane z eLicznika jeszcze raz i zaznacz „pobrana po zbilansowaniu” oraz „oddana po zbilansowaniu”.");
  assert.notEqual(TEKSTY.blad_brak_serii_dane, TEKSTY.blad_brak_serii);
});

// Wersja 0.3.6: teksty, które obiecywały raport przy pliku w nieznanym układzie albo opisywały to, co robimy, niedokładnie.
test("wersja 0.3.6: dwa nowe teksty i dwa zmienione słowo w słowo", () => {
  assert.equal(
    TEKSTY.zgoda_bez_nieznany,
    "Twój plik obejrzymy także bez tej zgody. Bez zgody plik i liczby z faktury usuniemy najpóźniej 3 dni po wysłaniu raportu albo po wiadomości, że raportu nie przygotujemy, a w każdym razie najpóźniej 3 miesiące po zgłoszeniu.",
  );
  assert.equal(
    TEKSTY.wysylka_adres_pomoc_nieznany,
    "Na ten adres wyślemy potwierdzenie, a w ciągu 10 dni roboczych napiszemy, czy i kiedy przygotujemy raport. Sprawdź adres dokładnie, bo bez poprawnego nie odpiszemy.",
  );
  assert.equal(TEKSTY.instalacja_pojemnosc_brak, "Pojemność magazynu nie jest obowiązkowa. Jeśli jej nie znasz, zostaw to pole puste.");
});

test("wersja 0.3.6: w plikach strony nie ma już „razem z fakturą” ani „opiszemy wyniki mniej dokładnie”", () => {
  for (const nazwa of ["teksty.js", "index.html", "main.js"]) {
    const tresc = readFileSync(join(APP, nazwa), "utf8");
    assert.equal(tresc.includes("razem z fakturą"), false, `${nazwa}: razem z fakturą`);
    assert.equal(tresc.includes("opiszemy wyniki mniej dokładnie"), false, `${nazwa}: opiszemy wyniki mniej dokładnie`);
  }
});

test("wersja 0.3.6: oba nowe klucze stoją na stronie raz, w elemencie ze swoim tekstem podstawowym i brzmieniem „bez raportu”", () => {
  const html = readFileSync(join(APP, "index.html"), "utf8");
  for (const [podstawowy, nieznany] of [["zgoda_bez", "zgoda_bez_nieznany"], ["wysylka_adres_pomoc", "wysylka_adres_pomoc_nieznany"]]) {
    const el = html.match(new RegExp(`<[^>]*data-tekst="${podstawowy}"[^>]*>`, "g"));
    assert.equal(el?.length, 1, podstawowy);
    assert.match(el[0], new RegExp(`data-tekst-nieznany="${nieznany}"`), podstawowy);
    assert.match(el[0], /data-tekst-bez-raportu="[a-z_]+_bez_raportu"/, `${podstawowy}: brzmienie „bez raportu” zostaje`);
    assert.equal(html.split(nieznany).length - 1, 1, `${nieznany} stoi raz`);
  }
  // Wstęp kroku 4 przy nieznanym układzie zostaje podstawowy: nie ma atrybutu data-tekst-nieznany.
  const wstep = html.match(/<[^>]*data-tekst="instalacja_wstep"[^>]*>/g);
  assert.equal(wstep?.length, 1);
  assert.doesNotMatch(wstep[0], /data-tekst-nieznany/);
  assert.equal(html.match(/data-tekst-nieznany=/g)?.length, 4, "cztery elementy z brzmieniem dla nieznanego układu");
});

test("wersja 0.3.7: nowe i zmienione teksty słowo w słowo", () => {
  assert.equal(TEKSTY.strefy_nazwy_pomoc_3, "Nazwy stref pochodzą z taryfy na 2026 r. Wpisz każdą cenę w polu strefy o tej samej nazwie. Jeśli na Twojej fakturze strefy nazywają się inaczej, dopasuj je po godzinach. W dni robocze szczyt przedpołudniowy trwa od 7 do 13, a popołudniowy od 19 do 22 (od października do marca od 16 do 21).");
  assert.equal(TEKSTY.pomoc_cena_dynamiczna, "Przy cenie dynamicznej faktura podaje średnią cenę za 1 kWh w okresie rozliczeniowym. Wpisz ją netto, a jeśli jest ujemna, z minusem. Na fakturze Taurona znajdziesz ją w tabeli „Szczegóły kalkulacji ceny energii ważonej zużyciem”, w kolumnie „Cena netto”. Bez tej ceny nie przygotujemy raportu. Jeśli jej nie znajdziesz, napisz na adres raporty@prosumentlab.pl, bez załącznika, a podpowiemy, gdzie jej szukać.");
  assert.equal(TEKSTY.pomoc_cena_dynamiczna_ogolny, "Przy cenie dynamicznej faktura podaje średnią cenę za 1 kWh w okresie rozliczeniowym. Szukaj jej w części faktury o sprzedaży energii. Wpisz ją netto, a jeśli jest ujemna, z minusem. Bez tej ceny nie przygotujemy raportu. Jeśli jej nie znajdziesz, napisz na adres raporty@prosumentlab.pl, bez załącznika, a podpowiemy, gdzie jej szukać.");
  assert.equal(TEKSTY.faktura_oplata_handlowa, "Jeśli na fakturze jest opłata handlowa, wpisz ją niżej, w opłatach stałych. Bez tej kwoty raport nie doliczy jej do kosztów obecnej umowy.");
  assert.equal(TEKSTY.faktura_oplaty_wstep, "Jeśli je przepiszesz, szybciej sprawdzimy obliczenia. Jeśli nie, weźmiemy z taryf operatora i sprzedawcy te, których stawki znamy.");
  for (const [forma, poczatek] of [["jeden", "{n} pełny miesiąc z rzędu"], ["kilka", "{n} pełne miesiące z rzędu"], ["wiele", "{n} pełnych miesięcy z rzędu"]]) {
    assert.equal(TEKSTY.zakres_raport[forma], `Dane obejmują ${poczatek}, od {od} do {do}. Do pełnego raportu potrzeba 12, więc okres jest wystarczająco długi.`, forma);
    assert.equal(TEKSTY.zakres_wstepny[forma], `Dane obejmują ${poczatek}, od {od} do {do}. Do pełnego raportu potrzeba 12. Z takich danych przygotujemy raport z wynikiem wstępnym, bez oceny magazynu i zmian w umowie. Jeśli masz dane za brakujące miesiące, dodaj kolejny plik.`, forma);
  }
});

test("wersja 0.3.7: w plikach strony nie ma rady zostawienia pustej ceny ani zdania „wystarczy do pełnego raportu”", () => {
  for (const nazwa of ["teksty.js", "index.html", "main.js"]) {
    const tresc = readFileSync(join(APP, nazwa), "utf8");
    assert.equal(tresc.includes("zostaw pole puste"), false, `${nazwa}: zostaw pole puste`);
    assert.equal(tresc.includes("wystarczy do pełnego raportu"), false, `${nazwa}: wystarczy do pełnego raportu`);
  }
});

test("wersja 0.3.7: miejsce i warunki zdania o opłacie handlowej i wskazówek stref", () => {
  const html = readFileSync(join(APP, "index.html"), "utf8");
  assert.match(html, /<div data-warunek="rodzaj_ceny=stala" hidden>\s*<div data-warunek="rodzaj_umowy!=taryfa_ure" hidden>\s*<p class="podpowiedz" data-tekst="faktura_oplata_handlowa" data-warunek="sprzedawca!=pstryk" hidden><\/p>\s*<\/div>\s*<\/div>\s*<details class="oplaty">/);
  assert.equal(html.split('data-tekst="faktura_oplata_handlowa"').length - 1, 1);
  assert.match(html, /<p class="podpowiedz" id="strefy-nazwy-pomoc" data-tekst="strefy_nazwy_pomoc" hidden><\/p>\s*<p class="podpowiedz" id="strefy-nazwy-pomoc-3" data-tekst="strefy_nazwy_pomoc_3" hidden><\/p>/);
});

// Wersja 0.3.8: brzmienia po audycie, słowo w słowo.
const TEKSTY_0_3_8 = {
  faktura_wstep_pstryk: "Przepisz dane z najnowszej faktury, najlepiej za jeden miesiąc z okresu, który obejmuje plik z licznika.",
  pstryk_system: "Pstryk wycenia energię oddaną według cen z giełdy energii, osobnych dla każdej godziny, więc wybierz „net-billing, cena zmienna w ciągu doby (RCE)”.",
  pstryk_rcem: "Wybrana odpowiedź to „net-billing, cena miesięczna (RCEm)”, a Pstryk rozlicza energię oddaną po cenach z każdej godziny. Jeśli to pomyłka, popraw odpowiedź. Jeśli ją zostawisz, raport i tak policzymy z cen z każdej godziny.",
  instalacja_wstep: "Te odpowiedzi nie są obowiązkowe, ale bez nich raport pokaże mniej. Jeśli nie chcesz ich podawać, przejdź dalej.",
  instalacja_moc_pomoc: "Od mocy instalacji zależy, jak duży musi być magazyn, żeby dostać dotację. Jeśli jej nie podasz, raport nie wskaże tej pojemności.",
  instalacja_oferta: "Masz ofertę na magazyn energii? Wpisz pojemność i cenę z oferty. Raport sprawdzi, czy ten magazyn się zwróci. Bez oferty pokaże tylko, ile najwyżej może kosztować magazyn, żeby się zwrócił. Tak jest w net-billingu, gdy dane z licznika obejmują 12 pełnych miesięcy.",
  instalacja_oferta_cena_pomoc: "Wpisz cenę całej oferty z montażem. Jeśli do sprawdzenia limitu dotacji będzie potrzebna cena samego magazynu, napiszemy o tym w raporcie.",
  ogolny_potwierdzenie: "Potwierdzam, że w podglądzie nie widzę nazwiska, adresu ani numerów, na przykład numeru licznika, klienta albo umowy.",
  wysylka_adres_pomoc: "Na ten adres wyślemy potwierdzenie, a w ciągu 10 dni roboczych raport. Sprawdź go dokładnie, bo bez poprawnego adresu nie odpiszemy.",
  wysylka_adres_pomoc_nieznany: "Na ten adres wyślemy potwierdzenie, a w ciągu 10 dni roboczych napiszemy, czy i kiedy przygotujemy raport. Sprawdź adres dokładnie, bo bez poprawnego nie odpiszemy.",
  wysylka_adres_pomoc_bez_raportu: "Na ten adres wyślemy tylko potwierdzenie, bo z tego zgłoszenia nie przygotujemy raportu. Sprawdź go dokładnie.",
  wysylka_ai: "Narzędzie działa w przeglądarce i wysyła zgłoszenie tylko do ProsumentLab, nie do usług AI. Gdy przygotowujemy raport i sprawdzamy obliczenia, możemy używać narzędzia programistycznego AI. Trafiają do niego dane z licznika, z faktury i o instalacji, ale nie Twój adres e-mail ani uwagi. Więcej: informacja o przetwarzaniu danych, punkt 2.",
  wysylka_zapasowa_pokaz: "Wolę zapisać plik i wysłać go e-mailem",
  zapasowa_tytul: "Zapisz plik i wyślij go e-mailem",
  komentarz_tylko_co: "Do ProsumentLab trafi Twoja wiadomość i adres e-mail, a jeśli wybierzesz operatora, także jego nazwa. Sam plik zostaje u Ciebie.",
  komentarz_tylko_co_opis: "Do ProsumentLab trafi Twoja wiadomość i adres e-mail, a jeśli wybierzesz operatora, także jego nazwa. Jeśli zaznaczysz pole wyżej, narzędzie dołączy też opis układu pliku. Sam plik zostaje u Ciebie.",
};

test("wersja 0.3.8: nowe i zmienione teksty słowo w słowo", () => {
  for (const [klucz, tekst] of Object.entries(TEKSTY_0_3_8)) assert.equal(TEKSTY[klucz], tekst, klucz);
  assert.equal(TEKSTY.opcje_system.net_billing_rce, "net-billing, cena zmienna w ciągu doby (RCE)");
  assert.ok(TEKSTY.faktura_legenda[4].endsWith("wybierz „net-billing, cena zmienna w ciągu doby (RCE)”."));
  const PIERWSZE = "W net-billingu sprzedawca wycenia energię oddaną według rynkowej ceny energii (RCE), która zmienia się w ciągu doby, albo według miesięcznej rynkowej ceny energii (RCEm), jednej na cały miesiąc. ";
  assert.equal(TEKSTY.pomoc_system, PIERWSZE + "Na fakturze Taurona jest to w akapicie o depozycie prosumenckim (punkt 5 na rysunku): „rynkowych cen RCE” albo „rynkowej miesięcznej ceny”. Kto zaczął rozliczać się w net-billingu przed 1 lipca 2024 r., ma zwykle RCEm, ale mógł przejść na RCE. W systemie opustów energię oddaną rozlicza się w kWh i na fakturze nie ma depozytu prosumenckiego.");
  assert.equal(TEKSTY.pomoc_system_ogolny, PIERWSZE + "Kto zaczął rozliczać się w net-billingu przed 1 lipca 2024 r., ma zwykle RCEm, ale mógł przejść na RCE. W systemie opustów energię oddaną rozlicza się w kWh i na fakturze nie ma depozytu prosumenckiego.");
});

test("wersja 0.3.8: droga zapasowa mówi o e-mailu, a przy RCE nie ma „godzinowej”", () => {
  for (const klucz of ["wysylka_za_duzy", "wysylka_blad_sieci", "wysylka_blad_limit", "wysylka_blad_serwera", "wysylka_niedostepna", "wysylka_blad_trwaly"]) {
    assert.ok(TEKSTY[klucz].endsWith("wyślij go e-mailem."), klucz);
  }
  for (const [klucz, t] of wszystkie()) {
    assert.doesNotMatch(t, /go sam\b(?!i)/, klucz);
    if (t.includes("RCE")) assert.doesNotMatch(t, /godzinow[^.]*\bRCE\b/, klucz);
  }
  assert.doesNotMatch(ZRODLO, /go sam[.”" ]/);
  assert.doesNotMatch(ZRODLO, /cena godzinowa|godzinowej \(RCE\)/);
});

// Poprawki po recenzji 0.3.8: uwagi kroku 2, droga zapasowa, krok 4 bez raportu i wstęp podsumowania przy opustach.
const TEKSTY_PO_RECENZJI = {
  faktura_r_poza_zakresem: "Ta faktura dotyczy okresu spoza miesięcy z listy, więc raport nie pokaże, co powinno być na fakturze. Jeśli masz fakturę za jeden z miesięcy z listy, przepisz ją zamiast tej.",
  faktura_okres_inny: "Ta faktura nie obejmuje dokładnie jednego pełnego miesiąca, więc raport nie pokaże, co powinno być na fakturze. Jeśli masz fakturę za jeden miesiąc, przepisz ją zamiast tej.",
  faktura_system_nie_wiem: "Dopóki nie wiemy, która to cena, raport nie pokaże kwot, oceny magazynu ani porównania umów. Napiszemy do Ciebie z pytaniem. Jak to sprawdzić na fakturze, przeczytasz wyżej, w „Co to znaczy?”.",
  wysylka_ai_zapasowa: "Gdy przygotowujemy raport i sprawdzamy obliczenia, możemy używać narzędzia programistycznego AI. Trafiają do niego dane z licznika, z faktury i o instalacji, ale nie Twój adres e-mail ani uwagi. Więcej: informacja o przetwarzaniu danych, punkt 2.",
  instalacja_oferta_bez_raportu: "Masz ofertę na magazyn energii? Wpisz pojemność i cenę z oferty.",
  podsumowanie_wstep_opusty: "Sprawdź swoje odpowiedzi. Jeśli coś się nie zgadza, wybierz „Popraw” przy tej części.",
};

test("poprawki po recenzji 0.3.8: nowe i zmienione teksty słowo w słowo, stary klucz okresu znika", () => {
  for (const [klucz, tekst] of Object.entries(TEKSTY_PO_RECENZJI)) assert.equal(TEKSTY[klucz], tekst, klucz);
  assert.ok(!("faktura_okres_dlugi" in TEKSTY));
});

// Wersja 0.3.9: dane za krótkie na raport nie obiecują porównania z fakturą. Dwa nowe klucze, słowo w słowo.
test("wersja 0.3.9: pomoc pod listą miesięcy bez raportu i uwaga o fakturze bez pełnego miesiąca słowo w słowo", () => {
  assert.equal(TEKSTY.faktura_miesiac_pomoc_bez_raportu, "Na liście są pełne miesiące z Twojego pliku.");
  assert.equal(TEKSTY.faktura_r_poza_zakresem_bez_listy, "Ta faktura obejmuje okres spoza pełnych miesięcy, które narzędzie liczy z Twoich plików, więc raport nie pokaże, co powinno być na fakturze. Jeśli masz fakturę za jeden z tych miesięcy, przepisz ją zamiast tej.");
  assert.equal(TEKSTY.faktura_r_poza_zakresem_bez_miesiaca, "W danych z licznika nie ma żadnego pełnego miesiąca, więc nie policzymy z nich miesiąca z tej faktury. Jeśli masz dane za dłuższy okres, dodaj w kroku „Plik z licznika” kolejny plik.");
});

test("wersja 0.3.9: w żadnym tekście nie ma słowa „porównamy”", () => {
  const teksty = (w, sciezka) => (typeof w === "string" ? [[sciezka, w]] : Object.entries(w).flatMap(([k, v]) => teksty(v, `${sciezka}.${k}`)));
  const wszystkie = teksty(TEKSTY, "TEKSTY");
  assert.ok(wszystkie.length > 300, String(wszystkie.length));
  assert.deepEqual(wszystkie.filter(([, t]) => /porównamy/i.test(t)).map(([k]) => k), []);
});

// Wersja 0.3.10: raport godzinowy z energią przed zbilansowaniem, słowo w słowo.
const TEKSTY_PRZED_BILANSEM = {
  plik_przed_bilansem: "W tym pliku jest energia przed zbilansowaniem: w każdej godzinie osobno cała energia pobrana i cała oddana. Nie musisz go zamieniać, bo różnicę dla każdej godziny policzymy sami.",
  plik_serie_usuniete_przed: "W pliku były też inne rodzaje energii: {serie}. Narzędzie nie dołącza ich do zgłoszenia, bo do raportu potrzebujemy tylko energii pobranej i oddanej.",
  podglad_miesiace_przed: "W tabeli jest energia po zbilansowaniu, czyli sama różnica z każdej godziny. Suma energii pobranej albo oddanej w Twoim pliku może być większa.",
  blad_brak_serii: "W pliku brakuje energii pobranej albo oddanej. Zleć raport jeszcze raz i zaznacz „Energia pobrana po zbilansowaniu” oraz „Energia oddana po zbilansowaniu”.",
  blad_serie_mieszane: "W tym pliku tylko jedna energia, pobrana albo oddana, jest po zbilansowaniu. Zleć raport jeszcze raz i zaznacz „Energia pobrana po zbilansowaniu” oraz „Energia oddana po zbilansowaniu”.",
};
test("wersja 0.3.10: teksty o energii przed zbilansowaniem słowo w słowo", () => {
  for (const [klucz, tekst] of Object.entries(TEKSTY_PRZED_BILANSEM)) assert.equal(TEKSTY[klucz], tekst, klucz);
});
