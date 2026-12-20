// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Zestaw plików jednego zgłoszenia w trybie ogólnym: tryb i układ zgłoszenia, odrzucenie plików
// niepasujących (`tryb_mieszany`), duplikaty, plik wyjściowy każdego pliku, punkt poboru,
// zakres, blokady i to, co zatrzymuje „Dalej”.
//
// Jedno zgłoszenie ma jeden tryb: wszystkie pliki Taurona albo wszystkie w trybie ogólnym,
// a w trybie ogólnym wszystkie z tym samym układem. Tryb ustala pierwszy przyjęty plik
// w kolejności wyboru (plik odrzucony z innego powodu go nie ustala); każdy plik innego rodzaju
// albo innego układu dostaje `tryb_mieszany`. W jednym zgłoszeniu jest najwyżej 12 plików (MAKS_PLIKOW); plik
// od numeru 13 dostaje `blad_za_duzo_plikow` i nie jest czytany.
//
// Wynik zlozZestaw / przygotujZestaw:
// - tryb ("tauron", "ogolny" albo null), uklad (w trybie ogólnym), operator (z układu albo
//   wybrany przez klienta dla pliku `nieznany`);
// - pliki[]: po jednym wpisie na plik wejściowy: { indeks, stan ("przyjety", "uwaga", "odrzucony",
//   "blokada"), kod, klucz (klucz tekstu odrzucenia), wiersz, tryb };
// - przyjete[]: wpisy przyjęte w kolejności z ZIP-a (układ rozpoznany po pierwszej godzinie pliku,
//   plik `nieznany` w kolejności wyboru): { indeks, nazwa (pomiary_N.csv), stanPliku, wyjscie };
// - blokady: [{ kod, plik?, wiersz?, znacznik? }]: kilka punktów poboru, błąd bezpiecznika,
//   różne punkty poboru w plikach, sprzeczne wartości tej samej godziny albo doby;
// - analiza: { blokady, ppePorownane, uwagi, zakres, miesiacePelne, miesiacePlikow } (null
//   w trybie Taurona), zakres, zakresKlucz (klucz tekstu o zakresie), uwagi (z `gdzie: "zakres"`),
//   ppePorownane;
// - zatrzymania: klucze tekstów, które zatrzymują „Dalej” (za mało kolumn, usunięte kolumny z datą
//   albo z liczbami, usunięta ostatnia kolumna z energią pobraną, oddaną albo z rodzajem energii
//   (przyjete[].kierunekUsuniety wskazuje plik, przy którym stoi tekst), brak operatora,
//   zgloszenie_za_duzy_opis).
// W trybie Taurona wynik niesie też `tauron`: wynik przygotujPliki dla przyjętych plików Taurona.

import { LIMIT_PLIKU_JSON, MAKS_PLIKOW, przygotujPliki } from "./zgloszenie.js";
import { OPERATORZY, odczytajPlik, plikWyjsciowy, widok } from "./ogolny.js";
import { rozmiarOpisuZestawu } from "./ogolny-opis.js";
import { analizujZestaw, daneZakresu, daneZakresuNieznany, kolumnyZakresuNieznany, OPERATOR_UKLADU } from "./ogolny-uklady.js";
import { liczbaZCyfr } from "./kwoty.js";
import { podpowiedzOkresuProdukcji } from "./formularz.js";
import { miesiacZRokiem } from "./odmiana.js";

export { MAKS_PLIKOW };

const przyjety = (w) => w.ok === true;
// Dane do zakresu układu rozpoznanego zależą tylko od tabeli (jego kolumny są stałe), a pliku `nieznany` także
// od ról pozostawionych kolumn, które klient zmienia. Dla `nieznany` bufor trzyma przy tabeli kilka ostatnich
// zestawów kolumn czytanych przez zakres (klucz z kolumnyZakresuNieznany).
const BUFOR_ZAKRESU = new WeakMap();
const BUFOR_ZAKRESU_NIEZNANY = new WeakMap();
const MAKS_ZESTAWOW_ROL = 6;

function daneNieznany(stan, widokPliku) {
  const kolumny = widokPliku.kolumny.filter((k) => k.zostaje).map((k) => ({ indeks: k.indeks, rola: k.rola }));
  // Klucz tylko z kolumn, które czyta zakres (pierwsza data, pobór, oddanie, pierwszy kierunek, ilości): zmiana kolumny
  // o innej roli nie liczy zakresu od nowa.
  const klucz = kolumnyZakresuNieznany(kolumny).klucz;
  let wyniki = BUFOR_ZAKRESU_NIEZNANY.get(stan.tabela);
  if (wyniki === undefined) {
    wyniki = new Map();
    BUFOR_ZAKRESU_NIEZNANY.set(stan.tabela, wyniki);
  }
  if (!wyniki.has(klucz)) {
    if (wyniki.size >= MAKS_ZESTAWOW_ROL) wyniki.delete(wyniki.keys().next().value);
    wyniki.set(klucz, daneZakresuNieznany(stan.tabela, kolumny));
  }
  return wyniki.get(klucz);
}

function wpisOdrzucony(indeks, w) {
  return {
    indeks,
    stan: w.blokada ? "blokada" : "odrzucony",
    kod: w.kod,
    klucz: w.klucz ?? w.kod,
    ...(w.wiersz !== undefined && { wiersz: w.wiersz }),
    ...(w.tryb && { tryb: w.tryb }),
  };
}

/**
 * Wstawki {n}, {od} i {do} tekstu zakresu (`zakresKlucz` zestawu) z zakresu zestawu: liczba pełnych
 * miesięcy z rzędu i miesiące w dopełniaczu („grudnia 2025 r.”; `nazwyMiesiecy` to miesiace_dopelniacz
 * z tekstów). Bez pełnego miesiąca (zakres bez `ciag_od` i `ciag_do`) i bez zakresu (plik o nieznanym
 * układzie, który nie spełnia warunków zakresu z dni, jeden kierunek energii) wstawek nie ma: te teksty ich nie mają.
 */
export function wstawkiZakresu(zakres, nazwyMiesiecy) {
  if (!zakres || !zakres.ciag_od || !zakres.ciag_do) return {};
  const miesiac = (rokMiesiac) => {
    const [rok, m] = rokMiesiac.split("-").map(liczbaZCyfr);
    return miesiacZRokiem(rok, m, nazwyMiesiecy);
  };
  return { n: zakres.ciag_miesiace, od: miesiac(zakres.ciag_od), do: miesiac(zakres.ciag_do) };
}

// Układy plików trybu ogólnego, które program po stronie ProsumentLab czyta sam i liczy z nich raport:
// plik z eBOK PGE, plik z przycisku „Pobierz dane” w eLiczniku i arkusz z portalu Enei. Plik o układzie
// `nieznany` ktoś najpierw ogląda i dopiero wtedy mówi klientowi, czy raport powstanie.
const UKLADY_Z_IMPORTEM = new Set(["pge_ebok", "elicznik_dane", "enea_portal"]);

/**
 * Czy zestaw ma układ, którego import jest w silniku raportu. Prawda tylko dla zestawu trybu ogólnego,
 * w którym układ to `pge_ebok`, `elicznik_dane` albo `enea_portal`. Wszystkie przyjęte pliki zestawu mają ten sam układ
 * (plik innego układu jest odrzucony jako `tryb_mieszany`), więc wystarczy układ zestawu. Zestaw w trybie
 * Taurona, pusty zestaw i brak zestawu to fałsz. Od tej odpowiedzi zależy, czy klient dostaje teksty trybu
 * ogólnego, które nie obiecują raportu (zestawNieznanegoUkladu), czy te same co w trybie Taurona.
 */
export function zestawZImportemWSilniku(zestaw) {
  return zestaw?.tryb === "ogolny" && UKLADY_Z_IMPORTEM.has(zestaw.uklad);
}

/**
 * Czy zestaw to plik trybu ogólnego, którego układu silnik raportu nie czyta (układ `nieznany`): ktoś najpierw
 * ogląda plik i dopiero potem mówi klientowi, czy raport powstanie. Dla takiego zestawu krok 5 pokazuje blok „co
 * dalej” z potwierdzeniem, a teksty kroków 5 i 6 i ekranu po wysłaniu nie obiecują raportu. Warunek nie zależy
 * od liczby pełnych miesięcy: przy tym układzie stanZakresu zawsze daje null, więc „bez raportu” (od 1 do 5
 * pełnych miesięcy) i ten warunek nie są prawdziwe naraz. Tryb Taurona, układy z importem w silniku, pusty
 * zestaw (bez żadnego przyjętego pliku) i brak zestawu to fałsz.
 */
export function zestawNieznanegoUkladu(zestaw) {
  return zestaw?.tryb === "ogolny" && !zestawZImportemWSilniku(zestaw);
}

/**
 * Stan zakresu zgłoszenia, który zależy od liczby pełnych miesięcy. Obliczenia sprawdzamy, porównując wynik
 * silnika z fakturą za miesiąc z pliku, więc dane bez pełnego miesiąca nic nie dają, a dane za 1–5 pełnych
 * miesięcy dają tylko takie porównanie, bez raportu. Zakres liczy silnik tylko w trybie Taurona i przy
 * układach z importem w silniku (zestawZImportemWSilniku). `zakres` to zakres zgłoszenia (`zakres` wyniku
 * zlozZgloszenieZestawu albo zestawu). Zwraca:
 * - "brak": żaden pełny miesiąc, „Dalej” w kroku 1 stoi, a zapisu i wysyłki nie ma;
 * - "bez_raportu": od 1 do 5 pełnych miesięcy z rzędu (klasyfikacja `za_krotki`), wysyłka jest możliwa,
 *   ale raportu z takich danych nie przygotujemy;
 * - "raport": 6 i więcej pełnych miesięcy z rzędu (wynik wstępny albo raport);
 * - null: zakresu nie liczy silnik albo go nie ma (układ `nieznany`, brak plików, jeden
 *   kierunek energii), więc ta funkcja nic nie zmienia. Jeden kierunek energii w układzie z importem blokuje
 *   osobna funkcja `jedenKierunekEnergii`.
 */
export function stanZakresu(zestaw, zakres) {
  const liczony = zestaw?.tryb === "tauron" || zestawZImportemWSilniku(zestaw);
  if (!liczony || !zakres) return null;
  if (zakres.pelne_miesiace === 0) return "brak";
  return zakres.klasyfikacja === "za_krotki" ? "bez_raportu" : "raport";
}

/**
 * Okres rocznej produkcji do podpowiedzi w kroku 4 (formularz.js, podpowiedzOkresuProdukcji): `{ okres, od, do }` albo
 * null. Podpowiedź jest tylko wtedy, gdy zakres liczy silnik raportu (stanZakresu różne od null: tryb Taurona i układy
 * z importem w silniku); przy układzie `nieznany` zakres z dni nie jest oknem obliczeń raportu, więc podpowiedzi nie ma.
 * `zakres` to zakres zgłoszenia, `dzisiaj` to dzień z zegara „RRRR-MM-DD”.
 */
export function podpowiedzOkresuZestawu(zestaw, zakres, dzisiaj) {
  return stanZakresu(zestaw, zakres) === null ? null : podpowiedzOkresuProdukcji(zakres, dzisiaj);
}

/** Prawda, gdy żaden pełny miesiąc nie wchodzi do zakresu, a zakres liczy silnik (stanZakresu: "brak"). */
export function bezPelnegoMiesiaca(zestaw, zakres) {
  return stanZakresu(zestaw, zakres) === "brak";
}

/**
 * Stan „bez raportu”: od 1 do 5 pełnych miesięcy z rzędu w trybie Taurona albo przy układzie z importem
 * w silniku (stanZakresu: "bez_raportu"). Od niego zależą teksty od kroku 4 do ekranu po wysłaniu. Wywołuje ją
 * zlozZgloszenieDoWyslania i kładzie wynik w polu `bezRaportu` zgłoszenia; strona czyta to pole, więc stanu nie liczy
 * drugi raz, a teksty idą za zmianą plików w obie strony (każda zmiana składa zgłoszenie od nowa).
 */
export function bezRaportu(zestaw, zakres) {
  return stanZakresu(zestaw, zakres) === "bez_raportu";
}

/**
 * Prawda, gdy zestaw ma układ z importem w silniku (pge_ebok, elicznik_dane, enea_portal), a zakresu nie da się policzyć, bo nie
 * ma doby z energią pobraną i oddaną naraz (jeden kierunek energii; uwaga ZAKRES_BRAK_KIERUNKU). Plik „Pobierz dane” z jedną
 * serią jest odrzucony już przy odczycie (blad_brak_serii_dane), więc przy tym układzie zostaje droga, w której obie serie są
 * w pliku, ale w rozłącznych dobach. Raportu z takich plików nie przygotujemy, a obliczeń nie ma z czym porównać, więc krok 1 się zatrzymuje, a zapisu i wysyłki nie ma.
 * Zakres bez wyniku ma przy tych układach tylko jeszcze jedną przyczynę, brak przyjętego pliku (wtedy zestaw nie ma
 * uwag i zatrzymanie jest dużo wcześniej). Plik o układzie `nieznany` tej blokady nie ma: jego zakres i kierunki
 * ocenia ktoś po wysłaniu.
 */
export function jedenKierunekEnergii(zestaw) {
  return zestawZImportemWSilniku(zestaw) && !zestaw.zakres && zestaw.uwagi.some((u) => u.kod === "ZAKRES_BRAK_KIERUNKU");
}

// Klucz tekstu zakresu w kroku 1 dla układu z importem w silniku: te same teksty co w trybie Taurona (zakres_*),
// z tymi samymi wstawkami {n}, {od} i {do}.
function kluczZakresuSilnika(zakres) {
  if (zakres.pelne_miesiace === 0) return "zakres_brak";
  return { raport: "zakres_raport", wynik_wstepny: "zakres_wstepny", za_krotki: "zakres_za_krotki" }[zakres.klasyfikacja];
}

/**
 * Składa zestaw z odczytanych plików (wyniki odczytajPlik w kolejności wyboru). Opcja `operator`:
 * operator wybrany przez klienta dla pliku `nieznany`.
 */
export function zlozZestaw(odczytane, { operator = null } = {}) {
  const pliki = odczytane.map((w, indeks) => {
    if (indeks >= MAKS_PLIKOW) return { indeks, stan: "odrzucony", kod: "blad_za_duzo_plikow", klucz: "blad_za_duzo_plikow" };
    return przyjety(w) ? { indeks, stan: "przyjety", tryb: w.tryb } : wpisOdrzucony(indeks, w);
  });

  // Tryb i układ zgłoszenia ustala pierwszy przyjęty plik.
  const pierwszy = pliki.find((p) => p.stan === "przyjety");
  // Blokady z samego odczytu: kilka punktów poboru w pliku, blokada pliku Taurona. Taki plik jest
  // odrzucony, ale blokuje też zgłoszenie.
  const blokady = pliki
    .filter((p) => p.stan === "blokada")
    .map((p) => ({ kod: p.kod, plik: p.indeks, ...(p.wiersz !== undefined && { wiersz: p.wiersz }) }));
  const tryb = pierwszy ? pierwszy.tryb : null;
  const uklad = tryb === "ogolny" ? odczytane[pierwszy.indeks].stan.uklad : null;
  for (const p of pliki) {
    if (p.stan !== "przyjety") continue;
    const w = odczytane[p.indeks];
    if (w.tryb !== tryb || (tryb === "ogolny" && w.stan.uklad !== uklad)) {
      Object.assign(p, { stan: "odrzucony", kod: "tryb_mieszany", klucz: "tryb_mieszany" });
    }
  }

  if (tryb === "tauron") {
    for (const p of pliki) if (p.stan === "przyjety" && odczytane[p.indeks].odczyt.uwagi.length > 0) p.stan = "uwaga";
    return { tryb, uklad: null, operator: OPERATOR_UKLADU.elicznik_dane, pliki, przyjete: [], blokady, analiza: null, zakres: null, zakresKlucz: null, uwagi: [], ppePorownane: false, zatrzymania: [] };
  }
  if (tryb === null) {
    return { tryb, uklad: null, operator: null, pliki, przyjete: [], blokady, analiza: null, zakres: null, zakresKlucz: null, uwagi: [], ppePorownane: false, zatrzymania: [] };
  }

  // Tryb ogólny: plik wyjściowy każdego przyjętego pliku, potem duplikaty.
  const widoczne = [];
  const teksty = [];
  for (const p of pliki) {
    if (p.stan !== "przyjety") continue;
    const stan = odczytane[p.indeks].stan;
    const w = plikWyjsciowy(stan);
    if (!w.ok) {
      p.kod = w.kod;
      p.klucz = w.kod;
      if (w.kod === "blad_bezpiecznik") {
        p.stan = "blokada";
        p.wiersz = w.wiersz;
        blokady.push({ kod: w.kod, plik: p.indeks, wiersz: w.wiersz });
      } else {
        p.stan = "odrzucony";
      }
      continue;
    }
    // Duplikat: ten sam plik wyjściowy co wcześniej przyjęty i ten sam numer punktu poboru albo
    // brak numeru. Taki plik nie wnosi danych ani sprzeczności.
    const duplikat = teksty.some((t) => t.tekst === w.tekst && (stan.ppe === null || t.ppe === stan.ppe));
    if (duplikat) {
      Object.assign(p, { stan: "odrzucony", kod: "blad_duplikat", klucz: "blad_duplikat" });
      continue;
    }
    teksty.push({ tekst: w.tekst, ppe: stan.ppe });
    const v = widok(stan);
    if (v.uwagi.length > 0) p.stan = "uwaga";
    widoczne.push({ indeks: p.indeks, stanPliku: stan, wyjscie: w, widok: v });
  }

  // Zakres, punkt poboru i sprzeczności.
  const dane = (w) => {
    // Plik o nieznanym układzie ma dane do zakresu z dni po decyzjach klienta (role pozostawionych kolumn),
    // a gdy nie spełnia warunków zakresu, null; kolumny układu rozpoznanego są stałe, więc są zawsze wszystkie.
    if (w.stanPliku.uklad === "nieznany") return daneNieznany(w.stanPliku, w.widok);
    // Dane do zakresu zależą tylko od tabeli, a tabela jest wspólna dla wszystkich stanów pliku.
    if (!BUFOR_ZAKRESU.has(w.stanPliku.tabela)) BUFOR_ZAKRESU.set(w.stanPliku.tabela, daneZakresu(w.stanPliku.uklad, w.stanPliku.tabela));
    return BUFOR_ZAKRESU.get(w.stanPliku.tabela);
  };
  for (const w of widoczne) w.dane = dane(w);
  const analiza = analizujZestaw(uklad, widoczne.map((w) => ({ ppe: w.stanPliku.ppe, dane: w.dane })));
  blokady.push(...analiza.blokady.map((b) => ({ ...b })));

  // Kolejność w ZIP-ie: w układzie rozpoznanym po pierwszej godzinie (PGE: dobie) pliku; w pliku `nieznany` jak wybrane
  // (jego zakres z dni nie ustala kolejności).
  const poCzasie = widoczne.length > 0 && uklad !== "nieznany";
  const przyjete = [...widoczne].sort((a, b) => (poCzasie ? a.dane.pierwszyPorzadek - b.dane.pierwszyPorzadek : 0) || a.indeks - b.indeks);
  przyjete.forEach((w, i) => {
    w.nazwa = `pomiary_${i + 1}.csv`;
  });

  const uwagi = analiza.uwagi.map((u) => ({ ...u, gdzie: "zakres" }));
  let zakresKlucz = "ogolny_zakres";
  // Układ z importem w silniku (pge_ebok, elicznik_dane, enea_portal) ma w kroku 1 te same teksty zakresu co tryb Taurona (zakres_raport,
  // zakres_wstepny, zakres_za_krotki, zakres_brak): zakres ma tę samą klasyfikację (zakres.js), a bez pełnego miesiąca
  // zakres_brak mówi, że raportu z takich danych nie będzie, i krok 1 się zatrzymuje. Plik o układzie `nieznany` zostaje przy
  // tekstach trybu ogólnego, które nie obiecują wyniku: ogolny_zakres_brak (bez pełnego miesiąca, pliki można wysłać i tak) i
  // ogolny_zakres_miesiace (pełne miesiące bez obietnicy raportu).
  if (analiza.zakres) {
    if (UKLADY_Z_IMPORTEM.has(uklad)) zakresKlucz = kluczZakresuSilnika(analiza.zakres);
    else zakresKlucz = analiza.zakres.pelne_miesiace === 0 ? "ogolny_zakres_brak" : "ogolny_zakres_miesiace";
  } else if (uwagi.some((u) => u.kod === "ZAKRES_BRAK_KIERUNKU")) zakresKlucz = "ogolny_zakres_kierunek";

  const operatorZgloszenia = uklad === "nieznany" ? (OPERATORZY.includes(operator) ? operator : null) : OPERATOR_UKLADU[uklad];
  const zatrzymania = [];
  for (const klucz of ["ogolny_za_malo_kolumn", "ogolny_brak_danych_usuniete"]) {
    if (przyjete.some((w) => w.widok.zatrzymania.includes(klucz))) zatrzymania.push(klucz);
  }
  // Usunięta kolumna energii pobranej, oddanej albo rodzaju energii: zatrzymuje „Dalej”, gdy w żadnym pliku
  // zgłoszenia nie zostaje kolumna z tą rolą (pobór i oddanie bywają w osobnych plikach). Tekst stoi przy pliku,
  // z którego usunięto kolumnę.
  const zostajaRole = new Set(przyjete.flatMap((w) => w.widok.kolumny.filter((k) => k.zostaje).map((k) => k.rola)));
  for (const w of przyjete) w.kierunekUsuniety = w.widok.usunieteRoleEnergii.some((rola) => !zostajaRole.has(rola));
  if (przyjete.some((w) => w.kierunekUsuniety)) zatrzymania.push("ogolny_kierunek_usuniety");
  if (przyjete.length > 0 && operatorZgloszenia === null) zatrzymania.push("ogolny_operator_brak");
  // zgloszenie.json ponad 65 536 bajtów (przy plikach z wieloma kolumnami o różnych nazwach) zatrzymuje „Dalej”
  // już w kroku z plikami. Rozmiar liczony bez uwag z formularza; ostateczne sprawdzenie jest przy składaniu zgłoszenia.
  // Układ jest w oszacowaniu, bo przy pliku `nieznany` zgloszenie.json ma klucz sprawdzone_przez_uzytkownika.
  const rozmiarOpisu = przyjete.length > 0
    ? rozmiarOpisuZestawu({ przyjete, uwagi, operator: operatorZgloszenia, ppePorownane: analiza.ppePorownane, zakres: analiza.zakres, uklad })
    : null;
  if (rozmiarOpisu !== null && rozmiarOpisu > LIMIT_PLIKU_JSON) zatrzymania.push("zgloszenie_za_duzy_opis");

  return {
    tryb,
    uklad,
    operator: operatorZgloszenia,
    pliki,
    przyjete,
    blokady,
    analiza,
    zakres: analiza.zakres,
    zakresKlucz,
    uwagi,
    ppePorownane: analiza.ppePorownane,
    rozmiarOpisu,
    zatrzymania,
  };
}

/**
 * Odczytuje pliki (bajty w kolejności wyboru): wyniki odczytajPlik w tej samej kolejności. Pliki od
 * numeru MAKS_PLIKOW + 1 nie są czytane. Odczyt jest osobno od składania zestawu, bo strona zmienia
 * decyzje klienta (kolumny, role, jednostka) w odczytanych plikach i składa zestaw od nowa bez
 * ponownego czytania plików.
 */
export async function odczytajPliki(bajtyPlikow) {
  const odczytane = [];
  for (let i = 0; i < bajtyPlikow.length; i++) {
    odczytane.push(i >= MAKS_PLIKOW ? { ok: false, kod: "blad_za_duzo_plikow" } : await odczytajPlik(bajtyPlikow[i]));
  }
  return odczytane;
}

/**
 * Składa zestaw z odczytanych plików (odczytajPliki, ewentualnie po zmianach klienta) i bajtów
 * tych samych plików. W trybie Taurona dołącza wynik przygotujPliki dla przyjętych plików Taurona.
 */
export function zlozZestawPlikow(odczytane, bajtyPlikow, opcje = {}) {
  const z = zlozZestaw(odczytane, opcje);
  if (z.tryb === "tauron") {
    const indeksy = z.pliki.filter((p) => p.tryb === "tauron" && (p.stan === "przyjety" || p.stan === "uwaga")).map((p) => p.indeks);
    z.tauron = { indeksy, wynik: przygotujPliki(indeksy.map((i) => bajtyPlikow[i]), indeksy.map((i) => odczytane[i])) };
  }
  return z;
}

/**
 * Odczytuje pliki (bajty w kolejności wyboru) i składa zestaw. Pliki od numeru MAKS_PLIKOW + 1
 * nie są czytane. W trybie Taurona dołącza wynik przygotujPliki dla przyjętych plików Taurona.
 */
export async function przygotujZestaw(bajtyPlikow, opcje = {}) {
  return zlozZestawPlikow(await odczytajPliki(bajtyPlikow), bajtyPlikow, opcje);
}

