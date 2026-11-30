# Zasady pracy w repozytorium prosumentlab-przygotowanie-pliku

Repozytorium jest publiczne. Zawiera narzędzie do przygotowania pliku godzinowego z licznika przed
wysłaniem go do ProsumentLab. Specyfikacja narzędzia jest poza tym repozytorium; tutaj trafia
tylko kod, który ją realizuje, i dane syntetyczne do testów.

## Zasady twarde

1. **Tylko dane syntetyczne.** Dane testowe powstają wyłącznie w `narzedzia/generator.mjs`.
   Do repozytorium nie trafia żaden prawdziwy plik z licznika, faktura, wartość przepisana
   z faktury ani dane właściciela lub klientów: w testach, przykładach, komentarzach, opisach
   commitów i wydań. Kwoty i ceny w przykładach są zmyślone (np. „12,34”, „0,51234”).
   **Jedyny wyjątek: pliki arkuszy zapisane przez programy** (test czytnika XLSX na plikach, które
   naprawdę zapisują Excel na komputerze, Excel w przeglądarce, LibreOffice, Numbers, Arkusze Google
   i GridCraft, darmowy arkusz). Warunki, wszystkie naraz:
   - pliki `.xlsx` leżą tylko w katalogu `test/arkusze-programow/`, po jednym na program (Excel na
     komputerze i Excel w przeglądarce liczą się osobno);
   - każdy zawiera wyłącznie dane z generatora (układ `enea-portal`, opcja `--wartosci osminy`),
     zapisane w programie bez zmian w treści, poza nazwą programu w komórce A2 (wiersz przed
     nagłówkiem, którego test N83 nie porównuje);
   - żaden nie ma autora, ostatniego zmieniającego, firmy, ścieżki dysku ani komentarzy. Plik z
     takim wpisem poprawia się jednym z dwóch sposobów: czyści się wpis w samym pliku albo
     zapisuje się plik jeszcze raz po zmianie nazwy użytkownika w programie. Plik z Excela na
     komputerze jest oczyszczony pierwszym sposobem: pola autora i ostatniego zmieniającego są
     puste, a element ze ścieżką zapisu jest usunięty z `xl/workbook.xml`. Reszta pliku jest bez
     zmian (te same skompresowane dane, kolejność i nagłówki części). Przed commitem prowadzący
     sesję sprawdza metadane każdego pliku, bo test wykrywa tylko to, co opisano w następnym
     punkcie;
   - `test/repo.test.mjs` rozpakowuje każdy taki plik w całości (także `docProps/`) i sprawdza
     każdą część oraz nagłówki ZIP-a: ciągi cyfr 8–11 i 12 i więcej, adresy e-mail, ścieżki dysku
     (litera dysku, ścieżka sieciowa, katalogi domowe, `file:`). Nagłówki ZIP-a to nazwy,
     komentarze i pola dodatkowe, katalogowe i lokalne. Wpisy (nagłówek lokalny, dane, deskryptor)
     leżą w pliku bez luk, od jego początku do katalogu centralnego, a między katalogiem a rekordem
     końca nie ma bajtów; bajty przed pierwszym wpisem, osierocony wpis i inne bajty poza wpisami
     oblewają test. Dane wpisu metodą 8 zużywają strumień deflate w całości (bajty za jego końcem
     oblewają test), a dla metody 0 rozmiar danych równa się rozmiarowi po rozpakowaniu. Deskryptor
     danych (bit 3) ma sumę i rozmiary z katalogu. Nazwa w nagłówku lokalnym jest taka sama jak w
     katalogu. Ponadto pola autora, ostatniego zmieniającego, firmy i tytułu we właściwościach
     dokumentu muszą być puste, a nazwa użytkownika w `fileSharing`, komentarze, wątki, lista osób,
     historia zmian i właściwości własne są niedozwolone. Jedyny wyjątek w tej grupie to pusta
     lista osób z Arkuszy Google (każda część z listą osób, np. `xl/persons/person.xml`, także
     wskazana relacją typu `person`, której treścią jest tylko `personList` bez żadnego elementu
     osoby, z jedną znaną deklaracją przestrzeni nazw Arkuszy Google i przedrostkiem `x18tc` albo
     bez przedrostka): lista z choćby jednym elementem osoby albo z inną wartością deklaracji
     oblewa test. Oblewają test: część binarna (poza `.xml`, `.rels`, `.vml`), inny plik binarny w
     katalogu, plik `.xlsx` poza katalogiem i plik, którego nie da się rozpakować. Test nie wykrywa
     nazwiska ani nazwy użytkownika zapisanych w innym miejscu (np. w tekście komórki);
   - ciągi cyfr test pomija tylko w częściach XML i tylko w zamkniętej liście atrybutów
     technicznych (w nagłówkach ZIP-a reguły cyfr działają na surowym tekście, bez żadnego
     wyjątku): `panose`, identyfikatory w nawiasach klamrowych (GUID), liczby z kropką dziesiętną w
     atrybutach `width`, `ht`, `defaultRowHeight`, `defaultColWidth`, `baseColWidth` oraz marginesy
     strony z LibreOffice: atrybuty `left`, `right`, `top`, `bottom`, `header` i `footer` elementu
     `pageMargins`, w postaci: opcjonalny minus, jedna cyfra przed kropką, od 1 do 15 cyfr po
     kropce (te same atrybuty w innym elemencie, dwie cyfry przed kropką, 16 cyfr po kropce albo
     brak kropki oblewają test), oraz kąt gradientu z motywu Numbers: atrybut `ang` elementu `lin`
     (z przedrostkiem przestrzeni nazw albo bez), same cyfry, od 1 do 8, bez minusa i bez kropki
     (ten atrybut w innym elemencie albo z 9 cyframi oblewa test). Wartości komórek, teksty (także
     wspólne), tekst elementów i metadane są sprawdzane bez wyjątku. Nowy wpis na listę wymaga
     zgody właściciela przed commitem.
2. **Jedyne ciągi 12 i więcej cyfr** to fikcyjne numery PPE `590000000000000010`
   i `590000000000000021`. Mają celowo błędną cyfrę kontrolną GS1, więc nie należą do żadnego
   punktu poboru. Fikcyjne numery płatnika: `10000001` i `10000002`. Ciąg od 8 do 11 cyfr,
   przy którym nie stoi litera ani cyfra, może być tylko jednym z wyjątków wymienionych z osobna
   w obu strażach (dziś dwa numery płatnika i ciąg kontrolny CRC-32 `123456789`); w nowych
   testach używamy tych wartości albo ciągów budowanych w kodzie, zamiast dopisywać wyjątki.
   Pilnują tego `test/repo.test.mjs` i `.gitleaks.toml`. Z reguły 12 cyfr wyłączony jest tylko plik
   `app/SHA256SUMS`, bo skróty szesnastkowe mogą mieć w nim dowolny ciąg cyfr. Skrót w kodzie
   testu zapisujemy w częściach, żeby nie miał 12 cyfr pod rząd. Gitleaks nie sprawdza zawartości
   plików binarnych, więc wnętrze plików `.xlsx` (to ZIP-y) sprawdza tylko test repozytorium. Wyjątek z
   zasady 1 dla plików z programów obejmuje wyłącznie atrybuty z zamkniętej listy; poza nimi i
   poza tymi plikami ciągi 12 i więcej cyfr w testach (liczby z szumem, numer zapisany jako
   liczba) są budowane w kodzie testu z krótszych części i z fikcyjnego numeru PPE.
3. **Bez zależności od innych repozytoriów** i bez ich ścieżek w plikach. Komentarz w kodzie
   tłumaczy regułę wprost, zamiast odsyłać do dokumentu spoza repozytorium.
   Etykiety przypadków testowych („N36” w nazwie testu) nie są numerami sekcji dokumentu.
4. **Czysty JavaScript w modułach ES.** Bez bibliotek, bez npm, bez kroku budowania. Narzędzie
   w przeglądarce łączy się z siecią tylko w jednym miejscu: po wybraniu „Wyślij zgłoszenie” albo
   „Wyślij wiadomość” wysyła przygotowane zgłoszenie (albo wiadomość bez pliku) pod względny adres
   `/zgloszenie/` tej samej strony, tym samym jednym wywołaniem `fetch`.
5. **Liczby z tekstu.** Kwoty i ceny są tekstem, energia i grosze liczbami całkowitymi. W `app/lib/`
   nie ma `Number(`, `parseFloat` ani `parseInt`. Znaczniki czasu są rozbierane z tekstu, bez
   `new Date(tekst)` i `Date.parse`; wynik nie zależy od strefy czasowej.
6. **Narzędzie niczego nie zapisuje w przeglądarce** (`localStorage`, `sessionStorage`,
   `IndexedDB`, ciasteczka) i nie wysyła niczego poza zgłoszeniem i wiadomością z zasady 4. Test
   statyczny odrzuca zabronione wywołania w `app/`.
7. **Teksty dla klienta są tylko w `app/teksty.js`.** W tekstach dla klienta piszemy „narzędzie
   do przygotowania pliku”, nigdy „anonimizator” ani „anonimizacja”. Nowy albo zmieniony tekst
   zatwierdza właściciel przed commitem.
8. **Po każdej zmianie w `app/`** trzeba odświeżyć sumy: `node narzedzia/sumy.mjs --zapisz`.
9. **Commit dopiero po przeglądzie zmian.** Agent, który wykonuje zlecenie, commita nie robi:
   oddaje raport, a commit robi prowadzący sesję po przeczytaniu zmian i uruchomieniu testów.
   **Push, tag i wydanie tylko po wyraźnej zgodzie właściciela na tę operację**, po uruchomieniu
   gitleaks na całej historii i przeglądzie plików. Historii nie przepisujemy, tagów nie przesuwamy.

## Jak pracować

- Testy: `node --test "test/**/*.test.mjs"` (wersja Node jak w `.github/workflows/ci.yml`).
- Strona lokalnie: `node narzedzia/serwer.mjs`, bo moduły ES nie działają z `file://`.
- Moduły w `app/lib/` nie dotykają DOM, więc te same funkcje działają w przeglądarce i w Node.
- Test powstaje przed kodem, który sprawdza.
