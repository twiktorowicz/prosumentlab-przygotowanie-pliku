# Arkusze zapisane przez programy

Jedyne miejsce w repozytorium, w którym mogą leżeć pliki `.xlsx`. To wyjątek z zasady 1 w
`AGENTS.md`: czytnik arkuszy jest sprawdzany na plikach, które naprawdę zapisują Excel na
komputerze, Excel w przeglądarce, LibreOffice, Numbers, Arkusze Google i GridCraft (darmowy
arkusz), a nie tylko na plikach z generatora. Robi to test `test/arkusze-programow.test.mjs`:
każdy plik ma dać te same wiersze danych co plik z generatora.

Warunki (wszystkie naraz):

- po jednym pliku na program (Excel na komputerze i Excel w przeglądarce liczą się osobno), z
  jednego arkusza z danymi z generatora (układ `enea-portal`, opcja `--wartosci osminy`),
  zapisanego w programie bez zmian w treści, poza nazwą programu w komórce A2 (wiersz przed
  nagłówkiem, którego test N83 nie porównuje);
- w żadnym pliku nie ma autora, ostatniego zmieniającego, firmy, ścieżki dysku ani komentarzy do
  komórek. Plik z takim wpisem poprawia się jednym z dwóch sposobów: czyści się wpis w samym
  pliku albo zapisuje się plik jeszcze raz po zmianie nazwy użytkownika w programie. Plik z Excela
  na komputerze (`excel-komputer.xlsx`) jest oczyszczony pierwszym sposobem: pola autora i
  ostatniego zmieniającego są puste, element ze ścieżką zapisu jest usunięty z `xl/workbook.xml`,
  a reszta pliku jest bez zmian;
- `test/repo.test.mjs` rozpakowuje każdy plik w całości (także `docProps/`) i sprawdza każdą część
  oraz nagłówki ZIP-a (katalogowe i lokalne): ciągi cyfr, adresy e-mail, ścieżki dysku, pola
  osobowe we właściwościach dokumentu, `fileSharing`, komentarze, listę osób i historię zmian,
  części binarne. Wpisy mają leżeć w pliku bez luk, od jego początku do katalogu centralnego, a
  nazwa w nagłówku lokalnym ma być taka sama jak w katalogu. Dane wpisu mają zużywać strumień
  deflate w całości (bajty za jego końcem oblewają test), a deskryptor danych ma się zgadzać z
  katalogiem. Ciągi cyfr pomija tylko w częściach XML i tylko w zamkniętej liście atrybutów
  technicznych (`panose`, identyfikatory w nawiasach klamrowych, wymiary z kropką dziesiętną,
  marginesy strony w elemencie `pageMargins` i kąt gradientu z motywu Numbers: atrybut `ang`
  elementu `lin`, same cyfry, od 1 do 8). Lista osób przechodzi tylko wtedy, gdy nie ma w niej
  żadnej osoby (pusta lista z Arkuszy Google, w części z listą osób, np. `xl/persons/person.xml`).
  Test nie wykrywa nazwiska zapisanego w innym miejscu, np. w tekście komórki, więc pliki ogląda
  prowadzący sesję;
- inny plik binarny w tym katalogu, plik, którego nie da się rozpakować, i plik `.xlsx` poza tym
  katalogiem oblewają test.

W tym katalogu mogą leżeć też zwykłe pliki `.md` (taki jak ten).
