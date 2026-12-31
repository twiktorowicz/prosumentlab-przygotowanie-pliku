# prosumentlab-przygotowanie-pliku

Narzędzie do przygotowania pliku godzinowego z licznika przed wysłaniem go do ProsumentLab.
Działa w przeglądarce. Wysyła tylko przygotowane zgłoszenie albo wiadomość i dopiero wtedy, gdy
wybierzesz „Wyślij zgłoszenie” albo „Wyślij wiadomość”.

## Co robi

- Przyjmuje jeden albo kilka plików godzinowych, najwyżej 12 w jednym zgłoszeniu: raport
  godzinowy z eLicznika Taurona (CSV) albo pliki innych operatorów (CSV i XLSX, patrz „Pliki
  innych operatorów”). Jedno zgłoszenie ma jeden rodzaj plików.
- Z raportu z eLicznika usuwa numer punktu poboru (PPE) i numer płatnika. Wartości tych numerów nie
  są nigdzie pokazywane ani zapisywane, także jako skrót.
- Z raportu z eLicznika zostawia tylko dwie serie: energię pobraną i oddaną. O tym, które to serie,
  decyduje cały plik:
  - gdy są w nim serie „netto” (energia po zbilansowaniu), zostają tylko one. Muszą być obie: plik,
    w którym jedna energia jest po zbilansowaniu, a druga tylko przed, narzędzie odrzuca;
  - gdy serii „netto” nie ma, a są „energia czynna pobrana” i „energia czynna oddana” (przed
    zbilansowaniem), zostają te dwie, bez zmiany wartości. Zakres danych, porównanie plików i sumy
    miesięczne narzędzie liczy wtedy z różnicy między nimi w każdej godzinie. Godzina, która jest
    tylko w jednej z tych serii, nie wchodzi do tych obliczeń, ale jej wiersz zostaje w pliku.

  Wiersze pozostałych serii, które eLicznik dopisuje, gdy zaznaczysz więcej pól, usuwa z pliku. Nazwy
  usuniętych serii pokazuje w podglądzie i zapisuje w `zgloszenie.json` (`usuniete_serie` przy pliku,
  tylko gdy coś usunięto, oraz uwaga `SERIE_USUNIETE` z numerem pliku). To samo dotyczy pliku,
  z którego numery usunięto wcześniej.
- Sprawdza, czy w wyniku nie zostało nic, co wygląda na numer PPE, długi numer albo adres e-mail.
  Jeśli zostało, nie tworzy pliku ZIP.
- Liczy, ile pełnych miesięcy obejmują dane, i porównuje pliki, które na siebie zachodzą.
- Zbiera liczby i nazwy przepisane z faktury (sprzedawca, sposób rozliczenia, rodzaj ceny, grupa
  taryfowa według operatora, ceny, rodzaj umowy, opłaty stałe), nieobowiązkowe odpowiedzi
  o instalacji (także roczna produkcja z okresem i oferta na magazyn energii) i nieobowiązkowe
  uwagi, najwyżej 1000 znaków.
- Pokazuje podgląd plików zgłoszenia: pliki JSON i uwagi w całości, pliki pomiarów w skrócie (liczba
  wierszy, pierwsza i ostatnia godzina, początek pliku, sumy miesięczne). Wysyła ZIP razem
  z Twoim adresem e-mail przez stronę. Zamiast tego możesz zapisać ZIP na urządzeniu i wysłać go
  sam, mailem.
- Gdy plik się nie dodaje albo nie masz pliku, pozwala wysłać samą wiadomość (patrz „Wiadomość bez
  pliku”).

Usunięcie dwóch numerów nie czyni danych anonimowymi. W pliku ZIP zostaje godzinowy profil
poboru i oddania energii, a zgłoszenie łączy go z Twoim adresem e-mail. Dlatego o tym, co dzieje
się z plikiem po wysłaniu, mówi informacja o przetwarzaniu danych.

Pliki z licznika narzędzie czyta i przetwarza w pamięci przeglądarki; plik pobrany od operatora
zostaje na urządzeniu bez zmian i nie jest wysyłany. Narzędzie niczego nie zapisuje w pamięci
przeglądarki ani w ciasteczkach. Test statyczny odrzuca w kodzie strony użycie `localStorage`,
`sessionStorage` i `IndexedDB`. Polityka treści strony pozwala na żądania tylko do tej samej
strony (`connect-src 'self'`).

## Pliki innych operatorów

Plik, który nie jest raportem godzinowym z eLicznika, narzędzie czyta jako tabelę i niczego w nim
nie przelicza (to tryb ogólny). Do zgłoszenia trafia jako CSV (średnik, UTF-8, LF). Gdy narzędzie
nie zna układu pliku, o tym, co z niego zostaje, decydujesz w kroku 1.

- **Formaty:** CSV i XLSX. Kodowanie pliku CSV (UTF-8 z BOM albo bez, ISO-8859-2, Windows-1250)
  narzędzie rozpoznaje z bajtów, a separator (średnik, tabulator albo przecinek) z treści.
  Arkusz czyta własny czytnik z `app/lib/`, bez bibliotek. Bierze z niego tylko wartości komórek,
  a gdy tabel jest kilka, tę najdłuższą. Autora, ścieżki dysku, komentarzy i nazwy arkusza nie
  dołącza do zgłoszenia. Starsze arkusze (XLS, XLSB, ODS), arkusze z hasłem i raport z eLicznika
  zapisany jako arkusz dostają komunikat z prośbą o XLSX albo CSV. Plik w UTF-16, plik binarny
  i plik bez tabeli narzędzie odrzuca.
- **Tabela:** wiersze opisu nad nagłówkiem i wiersze sum pod danymi odpadają. Do zgłoszenia
  trafiają tylko liczby takich wierszy, bez ich treści.
- **Układy rozpoznane** (kolumny, role i zakres ustalone z góry, bez Twoich decyzji): plik z eBOK
  PGE, plik z przycisku „Pobierz dane” w eLiczniku i arkusz z portalu Enei Operator. Plik ma
  w kroku 1 kartę jak raport z eLicznika (tekst o układzie i nazwa operatora), bez listy kolumn.
  Układ jest rozpoznany tylko wtedy, gdy pasuje nagłówek, kolumny czasu i rodzaju energii oraz
  każda niepusta komórka z ilością energii jest liczbą (w pliku z eLicznika także kolumny „Strefa”
  i „Status” mają krótkie nazwy); inaczej to plik o nieznanym układzie. W takim pliku narzędzie
  samo proponuje rolę każdej kolumny (data, godzina, pobór, oddanie, rodzaj energii, godziny
  doby, strefa, jednostka) i jednostkę, a Ty możesz je poprawić. Wybierasz też operatora sieci.
- **Lista kolumn** (plik o nieznanym układzie): każda kolumna ma rodzaj (data albo godzina,
  liczby, krótkie nazwy, inny tekst, ta sama wartość w każdym wierszu, pusta), pole „do
  zgłoszenia” i rolę. Kolejne kolumny tego samego rodzaju, na przykład 24 kolumny godzin, tworzą
  jedną pozycję, którą można rozwinąć. Gdy usuniesz wszystkie kolumny z datą albo wszystkie
  kolumny z liczbami, które narzędzie zostawiało, „Dalej” się zatrzymuje, dopóki ich nie
  przywrócisz. To samo dzieje się, gdy usuniesz kolumnę z energią pobraną, z energią oddaną
  albo z rodzajem energii i w żadnym pliku zgłoszenia nie zostaje kolumna z tą rolą (kolumna,
  której rolę zmieniłeś, na przykład na „coś innego”, a potem usunąłeś, nie zatrzymuje). Gdy
  kilka kolumn jednego pliku ma tę samą rolę, na przykład dwie kolumny z energią pobraną,
  przy pliku stoi ostrzeżenie, które niczego nie zatrzymuje.
- **Co narzędzie usuwa samo:** kolumny, w których jest coś, co wygląda na numer punktu poboru,
  długi numer albo adres e-mail, oraz kolumnę z kodem punktu poboru w układzie rozpoznanym.
  Tych kolumn nie da się przywrócić. W pliku o nieznanym układzie kolumny z tą samą wartością
  w każdym wierszu, z nagłówkiem wskazującym na numer albo dane osobowe, z tekstem, z nazwami
  własnymi i puste narzędzie tylko zaznacza do usunięcia, a Ty możesz je przywrócić. Numer w samej
  nazwie nagłówka narzędzie zastępuje nazwą `kolumna_<n>`. Plik z danymi więcej niż jednego punktu
  poboru odrzuca z prośbą o osobne pliki.
- **Bezpiecznik** (sprawdzenie, czy w pliku wyjściowym nie ma numeru ani adresu e-mail) działa
  po Twoich decyzjach. Gdy coś takiego zostanie, narzędzie nie utworzy ZIP-a. W pliku o nieznanym
  układzie trwa to, dopóki nie usuniesz tej kolumny (w układzie rozpoznanym kolumn nie zmieniasz).
- **Zakres danych** narzędzie liczy dla układów rozpoznanych z dni albo z godzin, a dla pliku
  o nieznanym układzie z dni, gdy każdy plik zgłoszenia ma kolumnę z datą (rola „data” albo
  „data i godzina”) i energię w jednej z postaci: kolumna poboru, kolumna oddania albo obie;
  kolumna z ilością i kolumna z rodzajem energii; kolejne godziny doby i kolumna z rodzajem
  energii. Dzień liczy się, gdy ma wartość poboru i wartość oddania (w jednym pliku albo
  w dwóch); data to data z komórki, bez przeliczania czasu. Gdy w pliku są też wiersze z inną
  godziną niż 00:00 i 24:00, pierwsza i ostatnia doba danych pliku, w której każdy wiersz ma
  godzinę 00:00 albo 24:00 (na przykład północ po ostatniej godzinie miesiąca), nie liczy się
  do zakresu ani do okresu danych. Gdy data i godzina są w osobnych kolumnach, ta reguła nie
  działa, więc przy poprawnej liczbie pełnych miesięcy narzędzie może dopisać uwagę
  o niepełnym okresie danych. W pliku o nieznanym układzie narzędzie nie sprawdza, czy
  wartości z różnych plików się zgadzają. Bez tych kolumn zakresu nie sprawdza, a my
  sprawdzimy go sami.
- **Potwierdzenie** (tylko plik o nieznanym układzie): w kroku 5 zaznaczasz, że w podglądzie nie
  ma Twoich danych osobowych. Każda zmiana plików, kolumn, ról, jednostki albo operatora odznacza
  to potwierdzenie. Zgłoszenie z samymi plikami układów rozpoznanych go nie ma, bo ich kolumn nie
  zmieniasz, i w `zgloszenie.json` nie ma wtedy klucza `sprawdzone_przez_uzytkownika`.

### Czego narzędzie nie wykrywa

- Nazwisk i adresów zapisanych słowami w kolumnie, którą przywrócisz, ani numerów krótszych niż
  10 cyfr w kolumnie liczb. Dlatego zostają podgląd, potwierdzenie i przegląd po naszej stronie.
- Rodzaj „liczby” nie odróżnia ilości energii od numeru porządkowego ani od stanu licznika.
  Znaczenie kolumn ustalamy sami.
- Kodowanie plików jednobajtowych narzędzie zgaduje z bajtów. Pomyłka psuje polskie litery
  w nagłówkach i nazwach, ale nie wartości.
- Narzędzie nie ocenia wartości w pliku: pusta seria zbilansowana albo doby bez pomiaru
  godzinowego przechodzą jak każde inne dane. Zakres liczony z dni nie widzi brakujących godzin
  w dobie.
- Daty zapisanej w arkuszu jako liczba bez formatu daty narzędzie nie rozpozna, więc kolumna
  ma rodzaj „liczby”. Liczba z arkusza ma w pliku wyjściowym najwyżej 6 miejsc po przecinku
  i może wyglądać inaczej niż na ekranie arkusza.
- Czytnik arkuszy nie obsługuje ZIP64, szyfrowania ani formatów XLS, XLSB i ODS. Sprawdzamy go
  na plikach z generatora w wielu wariantach zapisu, ale nie na pliku pobranym prosto z serwisu
  operatora, który zapisuje arkusz po swojemu. Gdy narzędzie takiego pliku nie odczyta, prosi
  o zapisanie go jeszcze raz w arkuszu kalkulacyjnym.
- Opis układu pliku (patrz niżej) zawiera nazwy nagłówków. Wzorce usuwają z nich numery, ale nie
  słowa.

## Wiadomość bez pliku

Wiadomość możesz wysłać, gdy plik nie chce się dodać albo nie masz jeszcze pliku. Prowadzi do niej
odnośnik „Nie udało się dodać pliku? Napisz do nas” w kroku 1 i taki sam pod tekstem każdego
odrzuconego pliku. Zamiast sześciu kroków jest jeden ekran:

- operator sieci (nieobowiązkowy), wiadomość (obowiązkowa, najwyżej 1000 znaków) i Twój adres
  e-mail;
- pole zgody na dołączenie opisu układu pliku. Jest tylko wtedy, gdy w tej sesji próbowano dodać
  plik. Jest aktywne dopiero, gdy opis jest gotowy do pokazania, i przy każdym wejściu na ekran
  jest odznaczone. Możesz rozwinąć dokładną treść opisu;
- opis układu obejmuje każdy plik, który próbowano dodać (najwyżej 12 ostatnich). To wynik
  odczytu bez żadnej wartości z komórek: kod wyniku, kodowanie, separator, liczba wierszy,
  liczby odrzuconych wierszy oraz lista kolumn z nazwą nagłówka i rodzajem albo rolą. Nagłówek
  z numerem zastępuje napis „(nazwa usunięta)”, a nagłówek dłuższy niż 60 znaków jest ucinany.
  Dla arkusza, którego nie udało się odczytać, i dla pliku binarnego opis ma tylko rodzaj pliku,
  rozmiar i kod wyniku. Nazwa pliku i nazwa arkusza nie trafiają do opisu ani do zgłoszenia. Gdy
  opis przekroczy 64 KiB, narzędzie pomija w nim najstarsze pliki, bez komunikatu;
- do ZIP-a trafiają dwa pliki: `zgloszenie.json` (z `tryb: "komentarz"`) i `komentarz.txt`. Nie ma
  `faktury.json`, `instalacja.json` ani plików pomiarów. Wysyła je ten sam jedyny `fetch`, który
  wysyła zgłoszenie. Drogi zapasowej z plikiem nie ma, a przy błędzie wysyłki tekst wskazuje adres
  raporty@prosumentlab.pl;
- wiadomość, tak jak uwagi przy zgłoszeniu, nie jest sprawdzana bezpiecznikiem, bo to Twój tekst,
  a nie dane z pliku. Numer albo adres wpisany w niej zostaje bez zmian.

## Kreator

Narzędzie prowadzi przez sześć kroków na jednej stronie. Widoczny jest zawsze jeden krok, a nad
nim napis „Krok 2 z 6” i pasek postępu.

1. **Plik z licznika:** wybór plików, wynik ich odczytu i zakres danych. W trybie ogólnym przy
   pliku o nieznanym układzie także lista kolumn z rolami, jednostką i operatorem (plik układu
   rozpoznanego ma kartę bez listy kolumn), a pod odrzuconym plikiem odnośnik do wiadomości bez
   pliku.
2. **Faktura:** sposób rozliczenia energii oddanej, sprzedawca, miesiąc faktury i korekta,
   z rysunkiem faktury z numerami pól. Przy systemie opustów wstęp kroku mówi tylko o pytaniu o rozliczenie. Po wyborze Pstryka wstęp kroku nie mówi o rysunku ani
   o fakturze rozliczeniowej, a przy odpowiedzi z miesięczną ceną (RCEm) pod pytaniem o rozliczenie
   stoi uwaga. Lista miesięcy faktury z pliku ma tylko miesiące, które narzędzie liczy, czyli ostatnie pełne miesiące z rzędu,
   bez przerwy w danych i bez zmiany taryfy między nimi; inny miesiąc podaje się przez „inny miesiąc”. Wyjątkiem jest
   zmiana grupy taryfowej w plikach Taurona (patrz niżej). Pod okresem
   faktury stoi najwyżej jedna uwaga: gdy w danych z licznika nie ma żadnego pełnego miesiąca, gdy okres nie mieści
   się w liczonych miesiącach (brzmienie zależy od tego, czy lista jest na ekranie), albo gdy nie jest jednym pełnym
   miesiącem kalendarzowym (gdy narzędzie nie ma zakresu danych, liczy się tylko to ostatnie). Przy odpowiedzi „nie wiem, która cena” pod pytaniem o rozliczenie stoi
   uwaga, czego nie będzie w raporcie. Żadna z tych uwag nie zatrzymuje „Dalej”, a przy zgłoszeniu bez raportu
   nie ma żadnej z nich. Kody uwag w `zgloszenie.json` mają własne warunki, niezależne od ekranu.
3. **Cena energii:** rodzaj ceny, rodzaj umowy (przy cenie stałej), grupa taryfowa z listą zależną
   od operatora, ceny z nazwami stref z taryfy i nieobowiązkowe opłaty stałe. Kwota wpisana jako
   cena stała, średnia cena dynamiczna albo cena stała Pstryka nie przechodzi do pola o innym
   znaczeniu, a po powrocie od Pstryka wraca poprzednia odpowiedź o rodzaju ceny. System opustów
   pomija ten krok. W trybie Taurona i przy pliku z przycisku „Pobierz dane” w eLiczniku narzędzie
   porównuje wybraną grupę z etykietami stref w pliku godzinowym (ostatni miesiąc ciągu pełnych
   miesięcy; w pliku „Pobierz dane” po zamianie oznaczeń T1–T3 na nazwy stref, a sam plik w zgłoszeniu
   zostaje bez zmian). Gdy nie pasują (np. etykiety G13 przy
   grupie G11), przy liście grup stoi błąd, „Dalej” zostaje w tym kroku, a zapis i wysyłka są
   wstrzymane. Narzędzie nie zaznacza grupy samo i nie nazywa grupy z pliku. Przy pozostałych
   plikach trybu ogólnego tego nie sprawdza, bo etykiet innych operatorów nie zna.

   **Po zmianie grupy taryfowej** (raport z eLicznika albo „Pobierz dane”, od miesiąca zmiany mniej niż 12 pełnych
   miesięcy, a razem z wcześniejszymi co najmniej 6 z rzędu, od stycznia 2022 r. do grudnia 2027 r.) krok 1 nie podaje
   jeszcze wyniku. Lista miesięcy faktury zaczyna się od miesiąca zmiany, a o tym, czy `zakres` w `zgloszenie.json`
   obejmuje też miesiące sprzed niej, decydują odpowiedzi o systemie rozliczenia i grupie (`app/lib/zmiana-grupy.js`).
   Pod pytaniem o grupę, a w opustach pod pytaniem o system, stoi tekst, co z tego wyniknie.
4. **Dodatkowe dane:** nieobowiązkowe odpowiedzi o instalacji, w tym roczna produkcja z okresem
   i oferta na magazyn energii. Gdy ostatnie 12 pełnych miesięcy z rzędu w plikach to rok kalendarzowy
   z listy okresów albo 12 miesięcy zakończonych w poprzednim miesiącu, pod polem rocznej produkcji
   stoi zdanie, za jaki okres najlepiej ją wpisać. Przy pliku o nieznanym układzie tego zdania nie
   ma. Okresu na liście narzędzie nie wybiera za klienta. Gdy liczba ma za dużo cyfr przed przecinkiem, pod polem stoi
   osobny tekst błędu. Gdy cena z oferty wynosi mniej niż 500 zł albo więcej niż 10 000 zł za 1 kWh
   pojemności, pod polem ceny pojawia się uwaga. Uwaga nie zatrzymuje przejścia do kroku 5, oferta
   trafia do `instalacja.json` bez zmian, a samej uwagi nie ma w plikach zgłoszenia.

   Podpowiedzi w tym kroku zależą od tego, jaki raport powstanie. Przy zgłoszeniu bez raportu i przy wyniku wstępnym
   zdanie pod roczną produkcją mówi, że raport używa jej tylko wtedy, gdy jest liczony z 12 pełnych miesięcy. Przy
   pliku o nieznanym układzie to zdanie nie obiecuje szacunku produkcji. Podpowiedź o cenie oferty jest schowana przy
   zgłoszeniu bez raportu, przy wyniku wstępnym i w systemie opustów. Przy zgłoszeniu bez raportu podpowiedź o mocy
   jest schowana, a zdanie o ofercie krótsze. Poza tym w systemie opustów pod mocą stoi zdanie o energii, którą można
   odebrać z sieci. W net-billingu przy wyniku wstępnym podpowiedź o mocy jest schowana.
5. **Sprawdzenie i zgoda:** „Twoje odpowiedzi” (podsumowanie z plików zgłoszenia, z przyciskiem
   „Popraw” przy każdej części), podgląd plików zgłoszenia z rozmiarem ZIP-a, potwierdzenie
   podglądu (tryb ogólny, tylko plik o nieznanym układzie), nieobowiązkowe uwagi, zgoda na
   przypadek testowy i numer zgłoszenia.

   „Twoje odpowiedzi” powstają z `zgloszenie.json`, `faktury.json` i `instalacja.json` odczytanych
   z gotowych bajtów ZIP-a, a nie z pól formularza. „brak odpowiedzi”, „nie” i „nie wiem” to trzy
   różne wartości. Przy systemie opustów nie ma części „Cena energii”, a przy zgłoszeniu bez raportu
   część „Dodatkowe dane” ma tylko podane wartości. „Popraw” otwiera właściwy krok i niczego nie
   kasuje; do kroku 5 wraca się przyciskiem „Dalej”.
6. **Wysyłka:** adres e-mail i przycisk „Wyślij zgłoszenie” albo droga zapasowa. Pod ramką z tym,
   co trafi do nas, stoi informacja o narzędziu programistycznym AI z odnośnikiem do punktu 2
   informacji o przetwarzaniu danych. Droga zapasowa ma na końcu taką samą informację.

Przy sprzedawcach Pstryk, PGE Obrót i Enea narzędzie pokazuje przy polach, gdzie szukać danych na
fakturze tego sprzedawcy. Rysunek faktury Taurona pokazuje tylko wtedy, gdy sprzedawca nie jest
jeszcze wybrany albo jest nim Tauron Sprzedaż. Przy innym sprzedawcy rysunku nie ma, a teksty pomocy
nie odsyłają do jego numerów. Przy cenie dynamicznej przyjmuje cenę ujemną.

„Dalej” sprawdza tylko bieżący krok: zatrzymuje się przy błędzie w polu, przy blokadzie i przy
braku danych z faktury, bez których nie przygotujemy raportu. „Wstecz” niczego nie sprawdza
i niczego nie kasuje. Przycisk „wstecz” przeglądarki nie zmienia kroku. Dopóki są wczytane pliki,
a zgłoszenie z aktualnymi danymi nie zostało wysłane ani zapisane, przeglądarka pyta przed
opuszczeniem strony. Gdy po powrocie przyciskiem „wstecz” przeglądarka wczytuje stronę od nowa, pola do
zaznaczenia (także zgoda), daty i listy wyboru mają stan początkowy (`autocomplete="off"`), więc zgodę
zaznaczasz przy każdym zgłoszeniu. Gdy przeglądarka przywróci całą stronę z pamięci, wracają razem pliki
i odpowiedzi. Pola adresu e-mail przeglądarka może podpowiadać.

## Wysyłka zgłoszenia

- **Co jest wysyłane:** plik ZIP z plikami, które pokazuje podgląd w kroku 5 (`zgloszenie.json`,
  `faktury.json` i `instalacja.json`, gdy są dane, `pomiary_1.csv` … `pomiary_12.csv` bez numeru
  PPE i numeru płatnika oraz `komentarz.txt`, gdy wpisano uwagi), i adres e-mail wpisany w kroku
  6. Adres nie trafia do ZIP-a ani do podglądu. Plik pobrany od operatora i faktura nie są
  wysyłane. Wiadomość bez pliku to ZIP z dwoma plikami (patrz wyżej).
- **Kiedy:** tylko po wybraniu przycisku „Wyślij zgłoszenie” albo, na ekranie wiadomości,
  „Wyślij wiadomość”. Klawisz Enter w polu adresu nie zaczyna wysyłki, a jedno kliknięcie to
  jedno żądanie.
- **Pod jaki adres:** `POST` pod względny adres `/zgloszenie/` tej samej strony, z ZIP-em w treści
  i nagłówkami `Content-Type: application/zip`, `X-Numer` (numer zgłoszenia) i `X-Adres` (adres
  e-mail), bez ciasteczek i bez przekierowań. Poza tym żądaniem strona pobiera tylko własne pliki
  (skrypty, arkusz stylów, rysunki faktury, czcionki). Test statyczny (`test/statyczny.test.mjs`)
  pilnuje, żeby w `app/` było dokładnie jedno wywołanie `fetch`, z tym adresem, i odrzuca znane
  inne sposoby wysyłania danych. Zgłoszenie z plikami i wiadomość bez pliku wysyła ta sama
  funkcja. To straż przed przypadkowym dopisaniem wysyłki, nie dowód, że innej drogi nie da się
  napisać: test czyta tekst plików, nie rozbiera kodu.
- Przed wysłaniem narzędzie sprawdza adres e-mail (postać `nazwa@domena`, tylko znaki ASCII,
  najwyżej 254 znaki) i rozmiar ZIP-a: większego niż 5 MiB nie wysyła przez stronę.
- Limit czasu żądania to 60 s. Gdy odpowiedzi nie ma po 5 s, pod przyciskiem widać, ile sekund
  zostało do końca limitu.
- Odpowiedź serwera zamienia na komunikat `app/lib/wysylka.js`. Po przyjęciu strona pokazuje numer
  zgłoszenia, podany adres e-mail i informację, czy potwierdzenie zostało wysłane. Po nieudanej
  próbie przycisk jest znów aktywny, a droga zapasowa zostaje pod ręką. Odrzucenia, których
  ponowienie niczego nie zmieni (zły ZIP, zakaz, zły typ treści), mają osobny komunikat, który
  mówi o tym wprost i odsyła do zapisu pliku.
- Wysyłka przez stronę działa pod adresem `https:` oraz na serwerze próbnym pod
  `http://127.0.0.1` i `http://localhost`. Gdzie indziej (plik otwarty z dysku, serwer próbny
  w sieci domowej, inna strona po HTTP) narzędzie pokazuje od razu drogę zapasową, a funkcja
  wysyłki sama odmawia wysłania żądania.

## Droga zapasowa: zapis pliku i wiadomość

Pod przyciskiem wysyłki jest „Wolę zapisać plik i wysłać go e-mailem”. Droga ma dwa kroki: zapis ZIP-a
na urządzeniu pod nazwą `prosumentlab_<numer>.zip` i „Napisz nową wiadomość”, czyli odnośnik
`mailto:` do raporty@prosumentlab.pl z numerem zgłoszenia w temacie. Plik dołączasz sam:
wiadomość otwiera się bez załącznika i jest aktywna dopiero po zapisie. Po zmianie danych
potwierdzenie zapisu znika, bo zapisany plik już im nie odpowiada. Zapis, wiadomość i wysyłka
przez stronę używają tego samego ZIP-a.

## Kompresja ZIP-a

ZIP powstaje po wejściu na krok 5 (podgląd pokazuje wtedy rozmiar zgłoszenia) i czeka w pamięci
do zmiany danych, więc wysyłka i zapis nie czekają na kompresję. Pliki w ZIP-ie są kompresowane
metodą deflate (metoda 8) przez `CompressionStream("deflate-raw")` przeglądarki; sumy CRC-32 są
liczone z danych przed kompresją. Przeglądarka bez tej funkcji albo nieudana kompresja dają ZIP
bez kompresji (metoda 0), który da się zapisać, a wysłać przez stronę, jeśli mieści się w 5 MiB.
Gdy ZIP nie powstanie żadną metodą, krok 6 prosi o powrót i ponowną próbę.

Budowa ZIP-a jest stała: ta sama data plików, bez pól dodatkowych, komentarzy i deskryptora
danych, pliki zawsze w tej samej kolejności. Ta sama implementacja kompresji daje ten sam ZIP co
do bajtu; różne przeglądarki mogą dać różne bajty po kompresji przy tej samej zawartości. Z danymi
z generatora zgłoszenie za 12 miesięcy ma po kompresji około 90 KB, a największe (12 plików po
12 miesięcy) około 1 MB. Plik pomiarów w ZIP-ie ma najwyżej 4 MiB (większy narzędzie odrzuca
z prośbą o dane w kilku plikach za krótsze okresy), a plik wejściowy najwyżej 10 MiB. Raport
z eLicznika może mieć najwyżej 60 000 wierszy danych, razem z wierszami usuwanych serii (rok
z sześcioma seriami ma niecałe 53 000 wierszy).

## Narzędzie a AI

- Kod tego narzędzia powstaje z pomocą asystenta AI (Claude). Autor przegląda zmiany przed ich
  przyjęciem, a działanie sprawdzają testy z tego repozytorium.
- Narzędzie działa w Twojej przeglądarce. Wysyła tylko zgłoszenie albo wiadomość, do nas, i dopiero
  po wybraniu „Wyślij zgłoszenie” albo „Wyślij wiadomość”. Nie wysyła niczego do żadnej usługi AI.
  Możesz to sprawdzić w kodzie albo w karcie sieci w narzędziach przeglądarki.
- Gdy przygotowujemy raport i sprawdzamy obliczenia, możemy używać narzędzia programistycznego AI.
  Narzędzie mówi o tym pod ramką w kroku 6, przed przyciskiem wysyłki.
- Co dzieje się z plikiem ZIP, który wyślesz przez stronę albo mailem, opisuje informacja
  o przetwarzaniu danych: https://prosumentlab.pl/prywatnosc/ (punkt 2).

## Jak uruchomić lokalnie

Potrzebny jest Node (wersja z `.github/workflows/ci.yml`). Bez npm i bez instalowania czegokolwiek.

```sh
node narzedzia/serwer.mjs                # strona pod http://127.0.0.1:8000/
node narzedzia/serwer.mjs --zgloszenie   # to samo z atrapą przyjmowania zgłoszeń
node --test "test/**/*.test.mjs"         # testy
```

Moduły ES nie działają z `file://`, dlatego potrzebny jest lokalny serwer plików. Serwer słucha
tylko na `127.0.0.1` i serwuje wyłącznie katalog `app/`. Czcionek strony w repozytorium nie ma,
więc lokalnie strona używa czcionki systemowej.

Dane do prób tworzy generator danych syntetycznych:

```sh
mkdir -p proby                   # katalog wykluczony z repozytorium
node narzedzia/generator.mjs --od 2025-01-01 --do 2025-12-31 --wyjscie proby/rok_2025.csv
node narzedzia/generator.mjs --help
```

Opcja `--dodatkowe` dodaje do raportu z eLicznika dodatkowe serie (energię czynną bez
zbilansowania i energię bierną). Podaje się listę skrótów `pobrana`, `oddana`,
`bierna-indukcyjna`, `bierna-pojemnosciowa` albo słowo `wszystkie`; `--bierna` dodaje obie serie
energii biernej:

```sh
node narzedzia/generator.mjs --od 2025-01-01 --do 2025-12-31 --dodatkowe wszystkie \
  --wyjscie proby/rok_2025_szesc_serii.csv
```

Opcja `--bez-netto` zostawia w pliku tylko serie z `--dodatkowe`, bez serii „netto” (raport z energią
przed zbilansowaniem). Na liście muszą być wtedy `pobrana` i `oddana`:

```sh
node narzedzia/generator.mjs --od 2025-01-01 --do 2025-12-31 --dodatkowe pobrana,oddana --bez-netto \
  --wyjscie proby/rok_2025_przed_zbilansowaniem.csv
```

Generator tworzy też układy trybu ogólnego (`--uklad pge-ebok`, `elicznik-dane`, `nieznany`)
i zestawienie godzinowe w układzie portalu operatora (`--uklad enea-portal`: arkusz XLSX albo ten
sam układ jako CSV). Pełny opis opcji jest w `--help`. Wartości dokładne w zapisie dwójkowym
(bez szumu zapisu liczb w arkuszu) daje opcja `--wartosci osminy`:

```sh
node narzedzia/generator.mjs --uklad enea-portal --wartosci osminy --wyjscie proby/zrodlo.xlsx
```

Ten sam ZIP co strona (te same moduły z `app/lib/`) buduje z wiersza poleceń
`narzedzia/przygotuj.mjs`; opis opcji: `node narzedzia/przygotuj.mjs --help`.

## Atrapa przyjmowania zgłoszeń

Bez opcji `--zgloszenie` serwer odpowiada na `/zgloszenie/` kodem 404, a strona pokazuje
komunikat o błędzie serwera. Z opcją serwer udaje skrypt przyjmujący zgłoszenia: na
`POST /zgloszenie/` odpowiada JSON-em w tej samej postaci co strona. Najpierw sprawdza metodę
(405), typ treści (415), rozmiar do 5 MiB (413) i postać numeru zgłoszenia (400), potem wybiera
odpowiedź według części adresu e-mail przed „@”:

| Część adresu przed „@” | Odpowiedź |
|---|---|
| `przyjete` albo każda inna | 200, zgłoszenie przyjęte, potwierdzenie wysłane |
| `bez-potwierdzenia` | 200, zgłoszenie przyjęte, potwierdzenie niewysłane |
| `zly-adres` | 400 `zly_adres` |
| `za-duze` | 413 `za_duze` |
| `limit` | 429 `limit` |
| `niedostepne` | 503 `niedostepne` |
| `zly-zip` | 400 `zly_zip` (strona: błąd, którego ponowienie nie zmieni) |
| `zabronione` | 403 `zabronione` (jak wyżej) |
| `zly-typ` | 415 `zly_typ` (jak wyżej) |
| `brak-odpowiedzi` | brak odpowiedzi; połączenie zamykane po 150 s, dłużej niż limit czasu narzędzia |

Dzięki temu każdą odpowiedź da się sprawdzić bez restartu serwera, wpisując inny adres, na
przykład `limit@example.invalid`. Te same odpowiedzi dostaje wiadomość bez pliku. Atrapa niczego
nie zapisuje na dysku, nie wypisuje treści żądania ani adresu i nie wysyła żadnych wiadomości.
Nie sprawdza nagłówka `Origin`, limitów dziennych, liczby plików ani budowy ZIP-a.

## Nagłówki serwera

Katalog `app/` może podawać dowolny serwer plików, ale przy każdej odpowiedzi musi wysyłać cztery
nagłówki. Polityka treści w znaczniku `<meta>` strony nie obejmuje `frame-ancestors`, dlatego
nagłówek `Content-Security-Policy` ma tę samą politykę co `index.html` i dodatkowo
`frame-ancestors 'none'`:

```
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'
Cross-Origin-Opener-Policy: same-origin
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
```

Lokalny serwer (`narzedzia/serwer.mjs`) wysyła te same nagłówki; `test/serwer.test.mjs` pilnuje,
żeby lista tutaj zgadzała się z serwerem.

## Próba w przeglądarce na komputerze

`narzedzia/proba-przegladarki.mjs` uruchamia Chrome albo Chromium bez okna i własny serwer
z atrapą przyjmowania zgłoszeń, a potem przechodzi narzędzie na plikach z generatora, na szerokości
1280 px i 390 px (z ekranem dotykowym):

- kreator: sześć kroków, „Dalej” zatrzymane błędem, blokadą i brakiem danych z faktury, „Wstecz”
  bez utraty danych, rozmiar ZIP-a po kompresji, wysyłka z każdą odpowiedzią atrapy (także
  odliczanie przy braku odpowiedzi), droga zapasowa z zapisem ZIP-a, pytanie przed opuszczeniem
  strony, blokady, pola formularza i kolejność pól, zdań i uwag na stronie;
- tryb ogólny: pliki PGE, Enei (XLSX, także z kilkoma arkuszami) i „Pobierz dane” z eLicznika
  (karta bez listy kolumn, krok 5 bez potwierdzenia) oraz plik o nieznanym układzie (także
  z 24 kolumnami godzin i bez kolumny z datą): lista kolumn, usuwanie i przywracanie kolumn,
  zatrzymanie „Dalej” po usunięciu wszystkich kolumn z datą albo z liczbami albo ostatniej
  kolumny poboru, oddania lub rodzaju energii, zakres z dni z listą miesięcy, ostrzeżenie o tej
  samej roli przy kilku kolumnach, role i jednostka,
  potwierdzenie podglądu, uwagi, zgłoszenie z komentarzem, limit 12 plików, arkusz z częścią
  40 MiB po rozpakowaniu przy małym rozmiarze w nagłówku, kroki 2 i 3 z rysunkiem faktury
  (numery pól i podpowiedzi z odwołaniem do rysunku) albo bez niego (bez numerów i bez
  odwołań), plik, którego przeglądarka nie dała odczytać;
- pamięć odpowiedzi o cenie energii (kwoty, rodzaj ceny i rodzaj umowy po zmianie sprzedawcy,
  taryfy i operatora) i powrót na stronę przyciskiem „wstecz” bez odpowiedzi z poprzedniej wizyty,
  także bez zgody, zaznaczeń, dat i wyborów z list;
- wiadomość bez pliku: pusta i za długa wiadomość, opis układu za zgodą, nowy numer przy każdej
  próbie, ZIP z dwoma plikami;
- nowe pola kroków 3 i 4 (rodzaj umowy, produkcja z okresem i zdanie o okresie z plików, które
  znika przy krótszym zakresie i po zmianie daty, oferta na magazyn, tekst o za długiej liczbie
  i uwaga o cenie z oferty) i lista grup taryfowych według operatora;
- „Twoje odpowiedzi” w kroku 5 (tryb Taurona i plik PGE): wiersze z plików zgłoszenia, „Popraw”
  przy każdej części z fokusem na nagłówku kroku, nowa cena w podsumowaniu, w `faktury.json`
  i w wysłanym ZIP-ie, zgoda zostaje, brak przewijania w poziomie przy 320 i 390 px, braki
  odpowiedzi i system opustów;
- raport z eLicznika z sześcioma seriami: tekst o usuniętych seriach w kroku 1 i w podglądzie,
  `usuniete_serie` i uwaga `SERIE_USUNIETE` w `zgloszenie.json`, pomiary w wysłanym ZIP-ie takie
  same jak dla pliku z samymi seriami „netto”;
- raport z eLicznika tylko z energią przed zbilansowaniem: plakietka „Przyjęty” i informacja w kroku 1
  i w podglądzie, sumy miesięczne jak dla pliku „netto” z dopiskiem pod tabelą, wiersze bez zmian
  w wysłanym ZIP-ie, energia bierna usunięta z uwagą, ten sam miesiąc w obu postaciach bez blokady,
  plik z mieszanymi seriami odrzucony, brak przewijania w poziomie przy 320 px.

Sprawdza też, że strona nie wysyła żadnego zapytania poza własne pliki i `POST` pod
`/zgloszenie/`, nie pisze błędów w konsoli i niczego nie zostawia w przeglądarce. Nie należy do
`node --test`, bo wymaga zainstalowanej przeglądarki.

Próba czeka na stan strony, a nie na stałe przerwy. Przy obu częściach uruchomionych równolegle na
komputerze część `kreator` trwała około 95 s, a `ogolna` około 65 s; pełna próba bez `--czesc` biegnie
po kolei, więc trwa dłużej. Część tego czasu próba zostawia celowo: odliczanie przy braku odpowiedzi
na dwóch szerokościach, odpowiedzi „brak-odpowiedzi” z limitem skróconym do 2 s i przygotowanie
plików na starcie. W CI nadal biegną dwa zadania `proba-przegladarki`, po jednym na część (`--czesc kreator`
i `--czesc ogolna`). Każde ma własne końcowe sprawdzenie sieci, konsoli i pamięci przeglądarki
i używa Chrome z obrazu runnera, bez `--no-sandbox`. Na końcu skrypt wypisuje liczbę sprawdzeń
i czas próby.

```sh
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  node narzedzia/proba-przegladarki.mjs                  # pełna próba, obie części po kolei
node narzedzia/proba-przegladarki.mjs --chrome /usr/bin/chromium --czesc ogolna
node narzedzia/proba-przegladarki.mjs --chrome /usr/bin/chromium --zostaw   # zostawia zrzuty
```

Opcje:

- `--chrome` ścieżka przeglądarki (albo zmienna `CHROME`);
- `--czesc kreator` albo `--czesc ogolna` uruchamia jedną z dwóch części próby (tak biegnie CI);
- `--tylko-ogolna` uruchamia tylko tryb ogólny i wiadomość bez pliku, `--tylko-nowe` tylko nowe
  pola, grupy taryfowe i serie dodatkowe (do pracy nad tymi ekranami; bez końcowego sprawdzenia
  sieci);
- `--zrzuty-do katalog` kopiuje przed sprzątaniem zrzuty ekranów nowych miejsc (nowe pola, serie
  dodatkowe, energia przed zbilansowaniem, stopka) do podanego katalogu;
- `--zostaw` zostawia katalog tymczasowy z zrzutami i plikami do obejrzenia.

## Odbiór na telefonie

Telefon nie sięgnie do `127.0.0.1` komputera, więc do odbioru serwer trzeba wystawić w sieci
domowej. Używaj wyłącznie plików z generatora. Strona podana w sieci domowej działa bez HTTPS,
więc wysyłka przez stronę jest tam niedostępna, a krok 6 pokazuje od razu drogę zapasową.

1. Przygotuj pliki z generatora, na przykład cały rok, drugi plik z dwoma punktami poboru do
   sprawdzenia blokady, trzeci z sześcioma seriami do sprawdzenia usuwania serii i czwarty z samą
   energią przed zbilansowaniem:

   ```sh
   mkdir -p proby
   node narzedzia/generator.mjs --od 2025-01-01 --do 2025-12-31 --wyjscie proby/rok_2025.csv
   node narzedzia/generator.mjs --od 2026-01-01 --do 2026-01-31 --drugi-ppe \
     --wyjscie proby/dwa_punkty.csv
   node narzedzia/generator.mjs --od 2026-01-01 --do 2026-01-31 --dodatkowe wszystkie \
     --wyjscie proby/szesc_serii.csv
   node narzedzia/generator.mjs --od 2026-01-01 --do 2026-01-31 --dodatkowe pobrana,oddana --bez-netto \
     --wyjscie proby/przed_zbilansowaniem.csv
   ```

2. Przenieś pliki na telefon (AirDrop, wiadomość do siebie, dysk w chmurze). Na iPhonie zapisz
   je w aplikacji Pliki, na Androidzie w Pobranych.
3. Połącz komputer i telefon z tą samą siecią Wi-Fi. Sprawdź adres komputera w tej sieci:
   macOS `ipconfig getifaddr en0`, Linux `hostname -I`, Windows `ipconfig` (adres IPv4).
4. Uruchom serwer na wszystkich adresach komputera. Serwer wypisze ostrzeżenie, że strona jest
   widoczna w sieci lokalnej. Zapora systemu może zapytać o zgodę dla Node.

   ```sh
   node narzedzia/serwer.mjs --host 0.0.0.0
   ```

5. Na telefonie otwórz `http://<adres komputera>:8000/` w Safari (iOS) albo Chrome (Android).
6. Przejdź kreator:
   - krok 1: przed dodaniem pliku sekcja zakresu mówi, że zakres pojawi się po dodaniu pliku,
     a „Dalej” prosi o plik; dodaj `rok_2025.csv`: plakietka „Przyjęty”, zakres „12 pełnych
     miesięcy”;
   - dodaj `szesc_serii.csv`: plakietka „Przyjęty z uwagą” i tekst o innych rodzajach energii,
     które narzędzie usunęło z pliku, z ich czterema nazwami. Usuń ten plik, zanim przejdziesz
     dalej;
   - dodaj `przed_zbilansowaniem.csv`: plakietka „Przyjęty” i informacja, że w pliku jest energia przed
     zbilansowaniem, a zakres to „13 pełnych miesięcy”. W kroku 5 ta sama informacja stoi w podglądzie
     tego pliku, a pod tabelą miesięcy jest dopisek, że sumy są po zbilansowaniu;
   - kroki 2 i 3: zostaw pole obowiązkowe puste: „Dalej” zostaje w tym kroku i ustawia kursor
     w pierwszym brakującym polu, a w kroku stoi tekst z nazwami braków; wypełnij pola
     dowolnymi zmyślonymi liczbami; liczba wpisana od przecinka („,3”)
     po wyjściu z pola dostaje zero na początku; cena „1” zmienia się na „1,00”, a cena „51” daje
     komunikat o cenie w groszach i zatrzymuje „Dalej”; przy G13 cena w pozostałych godzinach
     wyższa niż w szczytach daje uwagę o zamienionych cenach, która niczego nie zatrzymuje;
     rozwiń „Co to znaczy?” przy kilku polach;
   - krok 4: odpowiedzi o instalacji są nieobowiązkowe, „Dalej” działa bez nich;
   - krok 5: pliki z ZIP-a i tabela miesięcy są zwinięte, pod podglądem jest rozmiar zgłoszenia,
     a na końcu kroku zdanie, że wybranie „Dalej” jeszcze nie wysyła zgłoszenia;
   - „Wstecz” wraca do wcześniejszych kroków z wpisanymi wartościami;
   - krok 6: zamiast pola adresu jest komunikat, że wysyłka przez stronę działa tylko pod adresem
     strony, i od razu droga zapasowa. „Napisz nową wiadomość” jest nieaktywne, dopóki plik nie
     jest zapisany. Dotknij „Zapisz plik ZIP”; plik ma nazwę `prosumentlab_<numer>.zip` z numerem
     ze strony (iOS: aplikacja Pliki, Pobrane; Android: Pobrane). Chrome może przy zapisie
     ostrzegać o pobieraniu pliku bez HTTPS; wtedy wybierz „Zachowaj”;
   - dotknij „Napisz nową wiadomość”: aplikacja poczty otwiera się z adresem
     raporty@prosumentlab.pl, tematem z numerem zgłoszenia i treścią z przypomnieniem
     o załączniku; plik nie jest dołączony. **Nie wysyłaj tej wiadomości**, zamknij ją bez
     wysyłania;
   - wróć do kroku 1 i dodaj `dwa_punkty.csv`: plik dostaje komunikat o kilku punktach poboru,
     a „Dalej” jest zatrzymane; po usunięciu pliku kreator znów działa;
   - otwórz odnośnik w zgodzie (`/prywatnosc/#punkt-3`) i odnośnik „jak go pobrać od swojego operatora” w kroku 1
     (`/jak-pobrac-dane-z-licznika/`): każdy otwiera się w nowej karcie (na serwerze lokalnym
     ze stroną błędu 404), a dane na stronie narzędzia zostają.
7. Zatrzymaj serwer (Ctrl+C) i usuń pliki próbne z telefonu.

Układ kroku 6 z polem adresu i ekranu po wysłaniu na wąskim ekranie da się obejrzeć na komputerze:
serwer z opcją `--zgloszenie`, strona pod `http://127.0.0.1:8000/` w trybie urządzenia narzędzi
przeglądarki. Prawdziwą wysyłkę z telefonu sprawdza się na stronie z HTTPS.

## Jak sprawdzić kopię na stronie

Katalog `app/` trafia na stronę bez zmian. Plik `app/SHA256SUMS` zawiera skrót SHA-256 każdego
pliku z `app/` w formacie programu `sha256sum` (linie posortowane po bajtach ścieżki w UTF-8).

```sh
cd app
sha256sum -c SHA256SUMS          # każdy plik: OK
sha256sum SHA256SUMS             # suma kontrolna kopii
```

To samo bez `sha256sum` (na przykład na macOS):

```sh
node narzedzia/sumy.mjs --sprawdz   # sprawdza listę i podaje sumę kontrolną kopii
```

Suma kontrolna kopii to skrót samego pliku `SHA256SUMS`. Opis każdego wydania na GitHubie podaje
tę sumę; ta sama suma musi wyjść z plików pobranych ze strony. Po każdej zmianie w `app/` listę
trzeba odświeżyć poleceniem `node narzedzia/sumy.mjs --zapisz`; CI sprawdza, że jest aktualna.

## Zgłaszanie luk w zabezpieczeniach

Jak zgłosić lukę i którą wersję wspieramy, opisuje `SECURITY.md`.

## Licencja

Od wersji 0.3.4 kod jest na licencji PolyForm Strict 1.0.0 (plik `LICENSE`). Możesz go czytać
i uruchamiać w celach niekomercyjnych. Nie możesz go rozpowszechniać, zmieniać ani tworzyć na jego
podstawie innych programów. Wersje od 0.1.0 do 0.3.3 zostają na licencji MIT. Z narzędzia na
prosumentlab.pl może korzystać każdy, także firma, która przygotowuje swój plik. To streszczenie
nie zastępuje tekstu licencji.
