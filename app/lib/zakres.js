// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Kilka plików jednego zgłoszenia: ten sam punkt poboru, nakładanie się plików, pełne miesiące,
// ciąg i klasyfikacja. Zakres tylko informuje; blokują wyłącznie różne punkty poboru
// i sprzeczne wartości tej samej godziny.
//
// Zasady:
// - pliki surowe muszą mieć ten sam numer płatnika i PPE; porównanie tylko w pamięci;
// - godzina obecna w kilku plikach (albo dwa razy w jednym) jest porównywana osobno w każdej
//   serii czynnej: inna wartość Wh to blokada, inna strefa albo kompletność przy tej samej
//   wartości to tylko uwaga;
// - dwa wiersze 03:00 doby zmiany czasu na zimowy porównujemy jako parę bez kolejności, bo
//   kolejność wierszy w pliku nie mówi, która godzina była pierwsza; pojedynczy wiersz musi
//   być równy jednej z wartości pary z innego pliku;
// - miesiąc jest pełny, gdy każda jego godzina jest w obu seriach, w którymkolwiek pliku;
//   kompletność poniżej 100 nie odbiera pełności;
// - ciąg to najdłuższy ciąg kolejnych pełnych miesięcy kończący się na ostatnim pełnym
//   miesiącu; zmiana zbioru etykiet stref między miesiącami (zmiana taryfy) przerywa ciąg;
// - klasyfikacja: 12 i więcej miesięcy raport, 6–11 wynik wstępny, mniej za krótki.

import { liczbaZCyfr } from "./kwoty.js";
import {
  dobaZmianyNaZimowy,
  godzinyDoby,
  numerDnia,
  dobaZNumeru,
  porzadek,
  zPorzadku,
  dniMiesiaca,
  numerMiesiaca,
  miesiacZNumeru,
  istniejeGodzina,
  dwie,
} from "./kalendarz.js";

const AKTYWNE = ["oddanie", "pobor"];

const tekstMiesiaca = ({ rok, miesiac }) => `${rok}-${dwie(miesiac)}`;

// Jednostki zakresu w miesiącu: godziny (kluczem jest porządek godziny) albo, w analizie z dni,
// doby (kluczem jest porządek północy doby, godzina 0 i pierwsze wystąpienie).
function godzinyMiesiaca(nrMiesiaca, dzienne = false) {
  const { rok, miesiac } = miesiacZNumeru(nrMiesiaca);
  const wynik = [];
  for (let dzien = 1; dzien <= dniMiesiaca(rok, miesiac); dzien++) {
    const doba = { rok, miesiac, dzien };
    if (dzienne) wynik.push(porzadek(doba, 0, 1));
    else for (const { godzina, wystapienie } of godzinyDoby(doba)) wynik.push(porzadek(doba, godzina, wystapienie));
  }
  return wynik;
}

function klasyfikacja(n) {
  if (n >= 12) return "raport";
  if (n >= 6) return "wynik_wstepny";
  return "za_krotki";
}

function porownajPunkty(pliki) {
  const surowe = pliki.filter((p) => p.identyfikatory);
  const [pierwszy, ...reszta] = surowe;
  const rozne = reszta.some(
    (p) => p.identyfikatory.ppe !== pierwszy.identyfikatory.ppe || p.identyfikatory.platnik !== pierwszy.identyfikatory.platnik,
  );
  return { rozne, porownane: pliki.length > 0 && surowe.length === pliki.length };
}

// Łączy godziny wszystkich plików w mapę porządek -> wiersz dla każdej serii czynnej.
function polacz(pliki) {
  const godziny = { oddanie: new Map(), pobor: new Map() };
  const konflikty = [];
  const nakladanie = { strefa: false, kompletnosc: false };
  // Wiersze godziny powtórzonej: seria -> numer dnia -> lista wierszy każdego pliku.
  const powtorzone = { oddanie: new Map(), pobor: new Map() };

  const porownaj = (a, b) => {
    if (a.wh !== b.wh) konflikty.push(b);
    else {
      if (a.strefa !== b.strefa) nakladanie.strefa = true;
      if (a.kompletnosc !== b.kompletnosc) nakladanie.kompletnosc = true;
    }
  };

  pliki.forEach((plik, nrPliku) => {
    for (const w of plik.wiersze) {
      if (!AKTYWNE.includes(w.seria)) continue;
      if (w.godzina === 2 && dobaZmianyNaZimowy(w.doba)) {
        const dni = powtorzone[w.seria];
        const dzien = numerDnia(w.doba);
        if (!dni.has(dzien)) dni.set(dzien, []);
        const listy = dni.get(dzien);
        (listy[nrPliku] ??= []).push(w);
        continue;
      }
      if (!istniejeGodzina(w.doba, w.godzina, w.wystapienie)) continue;
      const mapa = godziny[w.seria];
      const istniejacy = mapa.get(w.porzadek);
      if (istniejacy) porownaj(istniejacy, w);
      else mapa.set(w.porzadek, w);
    }
  });

  for (const seria of AKTYWNE) {
    for (const [dzien, listyPlikow] of powtorzone[seria]) {
      const listy = listyPlikow.filter(Boolean);
      const mapa = godziny[seria];
      const doba = dobaZNumeru(dzien);
      const pary = listy.filter((l) => l.length >= 2);
      if (pary.length > 0) {
        const wzor = [pary[0][0].wh, pary[0][1].wh].sort((a, b) => a - b);
        for (const lista of listy) {
          if (lista.length >= 2) {
            const para = [lista[0].wh, lista[1].wh].sort((a, b) => a - b);
            if (para[0] !== wzor[0] || para[1] !== wzor[1]) konflikty.push(lista[0]);
          }
          for (const w of lista.length >= 2 ? lista.slice(2) : lista) {
            if (!wzor.includes(w.wh)) konflikty.push(w);
          }
        }
        mapa.set(porzadek(doba, 2, 1), pary[0][0]);
        mapa.set(porzadek(doba, 2, 2), pary[0][1]);
      } else {
        for (const w of listy.flat()) {
          const istniejacy = mapa.get(w.porzadek);
          if (istniejacy) porownaj(istniejacy, w);
          else mapa.set(w.porzadek, w);
        }
      }
    }
  }
  return { godziny, konflikty, nakladanie };
}

// `zmianaGrupy`: pliki pochodzą z Taurona (raport godzinowy albo „Pobierz dane” z eLicznika), więc po zmianie
// stref analiza liczy też ciąg wydłużony (pole `zmianaGrupy` wyniku, tylko w pamięci).
export function analizujZakres(pliki, { zmianaGrupy = false } = {}) {
  return analizujPolaczone(pliki, polacz(pliki), false, zmianaGrupy);
}

/**
 * Zakres liczony z dób, nie z godzin (plik z jednym wierszem na dobę i kierunek). Wywołujący
 * podaje już połączone doby: `godziny.pobor` i `godziny.oddanie` to mapy porządku północy doby
 * (porzadek(doba, 0, 1)) na wiersz { porzadek, znacznik }, a doba liczy się do zakresu, gdy jest
 * w obu mapach. `konflikty` to wiersze tej samej doby i kierunku z różnymi wartościami
 * ({ porzadek, znacznik }). Reszta jak w analizujZakres; sum miesięcznych w tej analizie nie ma.
 */
export function analizujZakresDni(pliki, polaczone) {
  return analizujPolaczone(pliki, polaczone, true);
}

// Zakres dat, dla których raport zna strefy Tauron Dystrybucji: od stycznia 2022 r. do grudnia 2027 r. Gdy raport
// dostanie strefy na dalszy rok, trzeba przesunąć te stałe razem z nimi.
const PIERWSZY_MIESIAC_STREF = numerMiesiaca(2022, 1);
const OSTATNI_MIESIAC_STREF = numerMiesiaca(2027, 12);

// Miesiąc mieszany: jakaś doba ma w obu seriach tylko „T1”, a inna ma „T2”. Tak wygląda zmiana grupy jednostrefowej
// na dwustrefową w środku miesiąca w pliku „Pobierz dane” (w grupie dwustrefowej każda doba ma „T2”).
function miesiacMieszany(godziny, nrMiesiaca) {
  const doby = new Map();
  for (const p of godzinyMiesiaca(nrMiesiaca)) {
    const { dzien } = zPorzadku(p).doba;
    for (const s of AKTYWNE) {
      const w = godziny[s].get(p);
      if (!w) continue;
      if (!doby.has(dzien)) doby.set(dzien, new Set());
      doby.get(dzien).add(w.strefa);
    }
  }
  const zbiory = [...doby.values()];
  return zbiory.some((z) => z.size === 1 && z.has("T1")) && zbiory.some((z) => z.has("T2"));
}

function analizujPolaczone(pliki, { godziny, konflikty, nakladanie }, dzienne, liczZmianeGrupy = false) {
  const blokady = [];
  const punkty = porownajPunkty(pliki);
  if (punkty.rozne) blokady.push({ kod: "blad_rozne_ppe" });

  if (konflikty.length > 0) {
    const pierwszy = konflikty.reduce((a, b) => (b.porzadek < a.porzadek ? b : a));
    blokady.push({ kod: "blad_sprzeczne", znacznik: pierwszy.znacznik });
  }

  const uwagi = [];
  if (nakladanie.strefa) uwagi.push({ kod: "NAKLADANIE_STREFA" });
  if (nakladanie.kompletnosc) uwagi.push({ kod: "NAKLADANIE_KOMPLETNOSC" });

  const obecna = (p) => godziny.oddanie.has(p) && godziny.pobor.has(p);
  let minP = Infinity;
  let maxP = -Infinity;
  for (const s of AKTYWNE) {
    for (const p of godziny[s].keys()) {
      if (p < minP) minP = p;
      if (p > maxP) maxP = p;
    }
  }
  if (minP === Infinity) {
    return { blokady, ppePorownane: punkty.porownane, uwagi, zakres: { pelne_miesiace: 0, ciag_miesiace: 0, klasyfikacja: "za_krotki" }, pelneDoby: new Set(), miesiace: [], miesiacePlikow: null, etykietyCiagu: null };
  }
  const doMiesiaca = (p) => {
    const { doba } = zPorzadku(p);
    return numerMiesiaca(doba.rok, doba.miesiac);
  };
  const pierwszyMiesiac = doMiesiaca(minP);
  const ostatniMiesiac = doMiesiaca(maxP);

  // Pełność i etykiety stref w każdym miesiącu zakresu.
  const pelny = new Map();
  const etykiety = new Map();
  for (let m = pierwszyMiesiac; m <= ostatniMiesiac; m++) {
    const zbior = new Set();
    let wszystkie = true;
    for (const p of godzinyMiesiaca(m, dzienne)) {
      if (!obecna(p)) wszystkie = false;
      for (const s of AKTYWNE) {
        const w = godziny[s].get(p);
        if (w) zbior.add(w.strefa);
      }
    }
    pelny.set(m, wszystkie);
    etykiety.set(m, [...zbior].sort());
  }
  const pelneMiesiace = [...pelny].filter(([, p]) => p).map(([m]) => m);

  // Luka albo przerwa tuż przed ciągiem, który zaczyna się w miesiącu `poczatek`: najpóźniejsza brakująca godzina
  // przed nim; jeśli jest przed początkiem danych, ciąg zaczyna się po prostu tam, gdzie dane (wynik null).
  const uwagaLuki = (poczatek) => {
    const przed = poczatek - 1 >= pierwszyMiesiac ? godzinyMiesiaca(poczatek - 1, dzienne) : [];
    const koniecLuki = [...przed].reverse().find((p) => !obecna(p));
    if (koniecLuki === undefined || koniecLuki <= minP) return null;
    let poczatekLuki = koniecLuki;
    let m = poczatek - 1;
    let godzinyM = godzinyMiesiaca(m, dzienne);
    let i = godzinyM.indexOf(koniecLuki);
    for (;;) {
      i -= 1;
      if (i < 0) {
        m -= 1;
        if (m < pierwszyMiesiac) break;
        godzinyM = godzinyMiesiaca(m, dzienne);
        i = godzinyM.length - 1;
      }
      const p = godzinyM[i];
      if (obecna(p) || p < minP) break;
      poczatekLuki = p;
    }
    const wPliku = pliki.some((pl) => pl.pierwszyPorzadek < poczatekLuki && pl.ostatniPorzadek > koniecLuki);
    return { kod: wPliku ? "ZAKRES_LUKA" : "ZAKRES_PRZERWA", od: zPorzadku(poczatekLuki).doba, do: zPorzadku(koniecLuki).doba };
  };

  // Ciąg kończący się na ostatnim pełnym miesiącu.
  let ciag = null;
  let zmianaGrupy = null;
  if (pelneMiesiace.length > 0) {
    const koniec = Math.max(...pelneMiesiace);
    let poczatek = koniec;
    let powod;
    for (;;) {
      const poprzedni = poczatek - 1;
      if (!pelny.get(poprzedni)) {
        powod = "niepelny";
        break;
      }
      if (etykiety.get(poprzedni).join("\n") !== etykiety.get(poczatek).join("\n")) {
        powod = "taryfa";
        break;
      }
      poczatek = poprzedni;
    }
    ciag = { poczatek, koniec, n: koniec - poczatek + 1 };

    if (powod === "taryfa") {
      uwagi.push({ kod: "ZAKRES_TARYFA", od: miesiacZNumeru(poczatek) });
    } else {
      const luka = uwagaLuki(poczatek);
      if (luka) uwagi.push(luka);
    }

    // Zmiana grupy: ciąg przerwała zmiana stref, a pełnych miesięcy z rzędu bez względu na strefy jest co najmniej 6
    // i więcej niż od zmiany (przy danych sprzed pierwszego miesiąca stref bywa ich mniej; zostaje wtedy ciąg od zmiany).
    // Raport liczy je wtedy wstecz, jeśli zna strefy obecnej grupy, a o tym decyduje odpowiedź klienta o grupie.
    if (liczZmianeGrupy && powod === "taryfa" && ciag.n < 12 && koniec <= OSTATNI_MIESIAC_STREF) {
      let od = koniec;
      while (od - 1 >= PIERWSZY_MIESIAC_STREF && pelny.get(od - 1)) od -= 1;
      const r = koniec - od + 1;
      if (r >= 6 && r > ciag.n) {
        const mieszany = ciag.n > 1 && miesiacMieszany(godziny, poczatek);
        zmianaGrupy = {
          miesiac: tekstMiesiaca(miesiacZNumeru(mieszany ? poczatek + 1 : poczatek)),
          zakres: {
            pelne_miesiace: pelneMiesiace.length,
            ciag_od: tekstMiesiaca(miesiacZNumeru(od)),
            ciag_do: tekstMiesiaca(miesiacZNumeru(koniec)),
            ciag_miesiace: r,
            klasyfikacja: klasyfikacja(r),
          },
        };
        const luka = od > PIERWSZY_MIESIAC_STREF ? uwagaLuki(od) : null;
        if (luka) uwagi.push(luka);
      }
    }
  }

  if (!pelny.get(pierwszyMiesiac) || !pelny.get(ostatniMiesiac)) {
    // Ma być przed uwagami o przerwie i taryfie: najpierw okres danych, potem ciąg.
    const pozycja = uwagi.findIndex((u) => u.kod.startsWith("ZAKRES_"));
    const niepelny = { kod: "ZAKRES_NIEPELNY", od: zPorzadku(minP).doba, do: zPorzadku(maxP).doba };
    if (pozycja < 0) uwagi.push(niepelny);
    else uwagi.splice(pozycja, 0, niepelny);
  }

  // Pełne doby (do sprawdzenia okresu faktury).
  const pelneDoby = new Set();
  for (let d = numerDnia(zPorzadku(minP).doba); d <= numerDnia(zPorzadku(maxP).doba); d++) {
    const doba = dobaZNumeru(d);
    const pelna = dzienne ? obecna(porzadek(doba, 0, 1)) : godzinyDoby(doba).every(({ godzina, wystapienie }) => obecna(porzadek(doba, godzina, wystapienie)));
    if (pelna) pelneDoby.add(d);
  }

  // Sumy miesięczne energii do podglądu, każda godzina policzona raz (w analizie z dni ich nie ma).
  const sumy = new Map();
  for (const seria of dzienne ? [] : AKTYWNE) {
    for (const [p, w] of godziny[seria]) {
      const m = doMiesiaca(p);
      if (!sumy.has(m)) sumy.set(m, { poborWh: 0, oddanieWh: 0 });
      sumy.get(m)[seria === "pobor" ? "poborWh" : "oddanieWh"] += w.wh;
    }
  }
  const miesiace = [...sumy.keys()].sort((a, b) => a - b).map((m) => ({ ...miesiacZNumeru(m), ...sumy.get(m) }));

  const zakres = ciag
    ? {
        pelne_miesiace: pelneMiesiace.length,
        ciag_od: tekstMiesiaca(miesiacZNumeru(ciag.poczatek)),
        ciag_do: tekstMiesiaca(miesiacZNumeru(ciag.koniec)),
        ciag_miesiace: ciag.n,
        klasyfikacja: klasyfikacja(ciag.n),
      }
    : { pelne_miesiace: 0, ciag_miesiace: 0, klasyfikacja: "za_krotki" };

  return {
    blokady,
    ppePorownane: punkty.porownane,
    uwagi,
    zakres,
    pelneDoby,
    miesiace,
    miesiacePlikow: { od: miesiacZNumeru(pierwszyMiesiac), do: miesiacZNumeru(ostatniMiesiac) },
    // Etykiety stref (obie serie) ostatniego miesiąca ciągu, posortowane; null bez ciągu. Tylko do sprawdzenia
    // grupy taryfowej z formularza, nie trafiają do plików zgłoszenia.
    etykietyCiagu: ciag ? etykiety.get(ciag.koniec) : null,
    ...(zmianaGrupy && { zmianaGrupy }),
  };
}

// Miesiące do wyboru miesiąca faktury: ciąg pełnych miesięcy, który liczy analiza zakresu (`zakres.ciag_od`–
// `zakres.ciag_do`), od najnowszego. To ostatnie pełne miesiące z rzędu, bez przerwy w danych i bez zmiany taryfy między
// nimi. Pozostałych pełnych miesięcy narzędzie nie liczy, więc na liście ich nie ma. `odRoku` i `doRoku` ograniczają listę do lat, które strona pozwala wybrać także
// w listach miesiąca i roku, żeby wybór z tej listy dało się zawsze tam przenieść. Bez analizy, zakresu albo pełnego
// miesiąca lista jest pusta.
export function miesiaceFaktury(analiza, { odRoku = -Infinity, doRoku = Infinity } = {}) {
  const { ciag_od, ciag_do: doMiesiaca } = analiza?.zakres ?? {};
  // Po zmianie grupy lista zaczyna się od miesiąca zmiany, także gdy zakres zgłoszenia sięga dalej wstecz.
  const od = analiza?.zmianaGrupy?.miesiac ?? ciag_od;
  if (!od) return [];
  const numer = (tekst) => numerMiesiaca(liczbaZCyfr(tekst.slice(0, 4)), liczbaZCyfr(tekst.slice(5)));
  const wynik = [];
  for (let n = numer(doMiesiaca); n >= numer(od); n--) {
    const { rok, miesiac } = miesiacZNumeru(n);
    if (rok >= odRoku && rok <= doRoku) wynik.push({ rok, miesiac, wartosc: tekstMiesiaca({ rok, miesiac }) });
  }
  return wynik;
}

// Czy okres od `od` do `do` (doby) mieści się w całości w pełnych dobach plików.
export function okresWPelnychDobach(analiza, od, doDnia) {
  for (let d = numerDnia(od); d <= numerDnia(doDnia); d++) if (!analiza.pelneDoby.has(d)) return false;
  return true;
}
