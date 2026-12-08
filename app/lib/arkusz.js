// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Czytnik arkusza XLSX: z bajtów pliku daje tabelę komórek-tekstów albo kod odrzucenia. Własny,
// bez zależności; ZIP czyta odczyt-zip.js, XML xml.js, zapis liczb i dat arkusz-liczby.js.
// Arkusz jest tylko innym źródłem tabeli: po odczycie obowiązują te same reguły co dla pliku
// tekstowego (nagłówek, układ, kolumny, bezpiecznik), a to jest już poza tym modułem.
//
// Wynik: { ok: true, tabela, arkusz, nazwaDoPodgladu } albo { ok: false, kod }.
// - tabela: tablica wierszy, każdy z dokładnie W komórek-tekstów (W to szerokość tabeli). Wiersze
//   bez niepustej komórki są pominięte jak puste linie; krótszy wiersz jest dopełniony pustymi
//   komórkami; komórki w kolumnach dalszych niż W są pominięte i policzone.
// - arkusz: opis do `zgloszenie.json`: liczba przeczytanych arkuszy z tabelą (od 1 do 10), numer
//   wybranego wśród nich (od 1), czy narzędzie przeliczyło choć jedną datę z liczby i liczba
//   niepustych komórek za tabelą. Nazwy arkusza w tym opisie nie ma: to tekst z pliku klienta,
//   który może być nazwiskiem albo adresem.
// - nazwaDoPodgladu: nazwa wybranego arkusza, wyłącznie do tekstu na stronie. Nie trafia do
//   zgłoszenia ani do opisu układu.
// - kod: ARKUSZ_INNY_FORMAT (XLS, XLSB, ODS, plik z hasłem), ARKUSZ_ZIP, ARKUSZ_CZESC,
//   ARKUSZ_XML (arkusz_nie_odczytano), ARKUSZ_PRZEGLADARKA, ARKUSZ_ELICZNIK (raport godzinowy
//   z eLicznika zapisany jako arkusz), OGOLNY_ZA_DUZY (limity pliku, części, wierszy, kolumn),
//   OGOLNY_ZNAKI (znak sterujący albo formatujący w komórce), OGOLNY_NIE_ODCZYTANO (to nie
//   arkusz albo żaden arkusz nie ma tabeli). Kod zamienia na tekst dla klienta warstwa, która
//   pokazuje wynik; czytnik niczego klientowi nie mówi.
//
// Rozpoznanie po pierwszych bajtach: ZIP (50 4B 03 04) z częścią skoroszytu wskazaną przez
// _rels/.rels to XLSX; ZIP z wpisem „mimetype” albo „content.xml” to ODS, a ze skoroszytem
// o nazwie kończącej się na „.bin” to XLSB (oba: ARKUSZ_INNY_FORMAT); początek D0 CF 11 E0
// A1 B1 1A E1 to XLS albo XLSX z hasłem (ARKUSZ_INNY_FORMAT); inny ZIP, PDF i inne pliki to
// OGOLNY_NIE_ODCZYTANO.
// Części są znajdowane po relacjach, nie po stałych nazwach. Rodzaj relacji to końcówka typu
// (/officeDocument, /worksheet, /chartsheet, /sharedStrings, /styles), bo plik w wariancie
// „Strict” ma inny początek adresu typu. Cel relacji może być bezwzględny albo względny wobec
// katalogu części, także z „..”; cel wychodzący ponad katalog główny i relacja zewnętrzna są
// pomijane. Czytane są tylko: relacje pakietu, skoroszyt, jego relacje, style, teksty wspólne
// i arkusze z danymi; właściwości dokumentu, motyw, komentarze, rysunki i łącza zewnętrzne
// nie są nawet rozpakowywane, więc autor ani ścieżka pliku na dysku nie mają jak wyjść.
// Wybór arkusza: arkusze z danymi w kolejności ze skoroszytu, najwyżej 10 pierwszych, bez
// ukrytych (hidden, veryHidden) i arkuszy wykresów. Dla każdego szukana jest tabela; bierze się
// arkusz z największą liczbą niepustych wierszy tabeli (z wierszami tytułu, opisu i sumy), a przy
// remisie pierwszy. Nagłówka czytnik jeszcze nie zna, więc nie może policzyć samych wierszy
// danych; różnica ma znaczenie tylko w pliku z kilkoma arkuszami. Gdy tabelę ma więcej niż jeden
// arkusz, `arkusz.liczba` jest większe niż 1 i strona powie klientowi, który arkusz wzięto.
// Szerokość wiersza i wartość komórki: liczba z wykładnikiem może nie mieć znaku wykładnika (1E5
// to 100000); komórki za 64. kolumną nie są trzymane, tylko liczone.

import { LIMIT_BAJTOW } from "./dekodowanie.js";
import { liczbaZCyfr } from "./kwoty.js";
import { NAGLOWEK_BEZ_NUMEROW, NAGLOWEK_SUROWY } from "./tauron.js";
import { liczbaNaDate, rodzajFormatu, zapiszLiczbe } from "./arkusz-liczby.js";
import {
  BladZip, kluczCzesci, LIMIT_CZESCI, LIMIT_RAZEM, LIMIT_WPISOW, otworzZip, wczytajCzesc,
} from "./odczyt-zip.js";
import { BladXml, cyfra16, czytajXml, tekstXml, znakZJednostek } from "./xml.js";

// Limity czytnika (część wspólna z odczyt-zip.js). Szerokość tabeli i liczba wierszy to limity
// trybu ogólnego, sprawdzane tu, bo tu powstaje tabela.
export const LIMITY = {
  plik: LIMIT_BAJTOW,
  wpisy: LIMIT_WPISOW,
  czesc: LIMIT_CZESCI,
  razem: LIMIT_RAZEM,
  wiersze: 300_000,
  kolumny: 64,
  arkusze: 10,
  // Liczba elementów mergeCell w jednym arkuszu. Scalenia to formatowanie tytułów i grup, a tabela
  // z odczytami ma ich kilka; 10 000 to ponad dwa rzędy wielkości więcej niż w arkuszu
  // z danymi i tyle, ile zmieści się w pamięci bez znaczenia (po cztery liczby na scalenie).
  scalenia: 10_000,
};

const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const ZIP = [0x50, 0x4b, 0x03, 0x04];
const zaczynaSie = (bajty, poczatek) => bajty.length >= poczatek.length && poczatek.every((b, i) => bajty[i] === b);

// Czy plik wygląda na arkusz po pierwszych bajtach: ZIP albo kontener OLE (XLS, plik z hasłem).
export function czyArkusz(bajty) {
  return zaczynaSie(bajty, ZIP) || zaczynaSie(bajty, OLE);
}

const wynikBledu = (kod) => ({ ok: false, kod });

// Wyjątek z kodem odrzucenia, rzucany w głębi odczytu.
class BladArkusza extends Error {
  constructor(kod) {
    super(kod);
    this.kod = kod;
  }
}
const rzuc = (kod) => {
  throw new BladArkusza(kod);
};

// --- Sekwencje _xHHHH_ w tekście ----------------------------------------------------------------

const SEKWENCJA_X = /_x([0-9A-Fa-f]{4})_/g;

// Sekwencje _xHHHH_ (cztery cyfry szesnastkowe) zamieniane na znak o tym kodzie, w jednym
// przejściu od lewej; „_x005F_” to zwykły znak podkreślenia, więc „_x005F_x000D_” daje tekst
// „_x000D_”. Jednostki UTF-16 składane razem, więc para zastępcza zapisana dwiema sekwencjami
// daje jeden znak.
function odkodujSekwencje(tekst) {
  if (!tekst.includes("_x")) return tekst;
  const jednostki = [];
  let od = 0;
  for (const m of tekst.matchAll(SEKWENCJA_X)) {
    for (let i = od; i < m.index; i++) jednostki.push(tekst.charCodeAt(i));
    let kod = 0;
    for (const c of m[1]) kod = kod * 16 + cyfra16(c);
    jednostki.push(kod);
    od = m.index + m[0].length;
  }
  for (let i = od; i < tekst.length; i++) jednostki.push(tekst.charCodeAt(i));
  return znakZJednostek(jednostki);
}

// Koniec linii i tabulator w komórce tekstowej (LF, CR, CRLF, TAB) to jeden odstęp.
const KONIEC_LINII = /\r\n|[\r\n\t]/g;
const normalizujTekst = (tekst) => (/[\r\n\t]/.test(tekst) ? tekst.replace(KONIEC_LINII, " ") : tekst);
// Znak sterujący, formatujący albo rozdzielający linie i akapity.
const ZABRONIONE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

// --- Części skoroszytu ---------------------------------------------------------------------------

const katalogZrodla = (kluczRelacji) => {
  const m = /^(.*\/)?_rels\/[^/]*$/.exec(kluczRelacji);
  return m ? (m[1] ?? "") : "";
};

// Cel relacji jako klucz części w ZIP-ie albo null (poza katalogiem głównym).
function rozwiazCel(cel, katalog) {
  const czlony = [];
  const zwykly = cel.replaceAll("\\", "/");
  const sciezka = zwykly.startsWith("/") ? zwykly.slice(1) : katalog + zwykly;
  for (const czlon of sciezka.split("/")) {
    if (czlon === "." || czlon === "") continue;
    if (czlon === "..") {
      if (czlony.length === 0) return null;
      czlony.pop();
    } else czlony.push(czlon);
  }
  return czlony.length ? kluczCzesci(czlony.join("/")) : null;
}

async function wczytaj(zip, klucz, stan) {
  const wpis = zip.wpisy.get(klucz);
  if (!wpis) rzuc("ARKUSZ_CZESC");
  return wczytajCzesc(zip, wpis, stan, { czesc: stan.limity.czesc, razem: stan.limity.razem });
}

function czytajXmlCzesci(bajty, obsluga) {
  czytajXml(tekstXml(bajty), obsluga);
}

// Relacje części: [{ id, typ, cel }], bez zewnętrznych i bez celów poza katalogiem głównym.
// Brak części z relacjami to brak relacji.
async function czytajRelacje(zip, kluczRelacji, stan) {
  if (!zip.wpisy.has(kluczRelacji)) return [];
  const bajty = await wczytaj(zip, kluczRelacji, stan);
  const katalog = katalogZrodla(kluczRelacji);
  const relacje = [];
  czytajXmlCzesci(bajty, {
    poczatek(nazwa, atr) {
      if (nazwa !== "Relationship" || atr.TargetMode === "External" || atr.Target === undefined) return;
      const cel = rozwiazCel(atr.Target, katalog);
      if (cel !== null) relacje.push({ id: atr.Id, typ: atr.Type ?? "", cel });
    },
    koniec() {},
    tekst() {},
  });
  return relacje;
}

const rodzajRelacji = (relacja, koncowka) => relacja.typ.endsWith(`/${koncowka}`);

// Skoroszyt: lista arkuszy w kolejności i system dat.
async function czytajSkoroszyt(zip, klucz, stan) {
  const bajty = await wczytaj(zip, klucz, stan);
  const arkusze = [];
  let system1904 = false;
  const stos = [];
  czytajXmlCzesci(bajty, {
    poczatek(nazwa, atr) {
      const rodzic = stos[stos.length - 1];
      // Część wskazana jako skoroszyt, której element główny nie jest skoroszytem (dokument
      // tekstowy, prezentacja): to plik pakietu Office, ale nie arkusz.
      if (rodzic === undefined && nazwa !== "workbook") rzuc("OGOLNY_NIE_ODCZYTANO");
      if (nazwa === "workbookPr" && rodzic === "workbook") system1904 = atr.date1904 === "1" || atr.date1904 === "true";
      if (nazwa === "sheet" && rodzic === "sheets") arkusze.push({ nazwa: atr.name ?? "", stan: (atr.state ?? "visible").toLowerCase(), id: atr.id });
      stos.push(nazwa);
    },
    koniec() {
      stos.pop();
    },
    tekst() {},
  });
  return { arkusze, system1904 };
}

// Style: numery formatów liczb kolejnych stylów komórek (cellXfs) i kody formatów własnych.
async function czytajStyle(zip, klucz, stan) {
  const bajty = await wczytaj(zip, klucz, stan);
  const wlasne = new Map();
  const numery = [];
  const stos = [];
  czytajXmlCzesci(bajty, {
    poczatek(nazwa, atr) {
      const rodzic = stos[stos.length - 1];
      if (nazwa === "numFmt" && rodzic === "numFmts" && atr.numFmtId !== undefined && atr.formatCode !== undefined) {
        const numer = liczbaZCyfr(atr.numFmtId);
        if (numer !== null) wlasne.set(numer, atr.formatCode);
      }
      if (nazwa === "xf" && rodzic === "cellXfs") numery.push(atr.numFmtId === undefined ? 0 : (liczbaZCyfr(atr.numFmtId) ?? 0));
      stos.push(nazwa);
    },
    koniec() {
      stos.pop();
    },
    tekst() {},
  });
  return { wlasne, numery };
}

// Teksty wspólne: złączone fragmenty <t> każdego <si>, bez zapisu fonetycznego (<rPh>).
async function czytajTekstyWspolne(zip, klucz, stan) {
  const bajty = await wczytaj(zip, klucz, stan);
  const teksty = [];
  const stos = [];
  let biezacy = null;
  let wFonetyce = 0;
  let wTekscie = false;
  czytajXmlCzesci(bajty, {
    poczatek(nazwa) {
      const rodzic = stos[stos.length - 1];
      if (nazwa === "si" && rodzic === "sst") biezacy = "";
      else if (nazwa === "rPh" && biezacy !== null) wFonetyce++;
      else if (nazwa === "t" && biezacy !== null && wFonetyce === 0 && (rodzic === "si" || rodzic === "r")) wTekscie = true;
      stos.push(nazwa);
    },
    koniec(nazwa) {
      stos.pop();
      if (nazwa === "t") wTekscie = false;
      else if (nazwa === "rPh" && biezacy !== null) wFonetyce--;
      else if (nazwa === "si" && stos[stos.length - 1] === "sst") {
        teksty.push(odkodujSekwencje(biezacy));
        biezacy = null;
      }
    },
    tekst(t) {
      if (wTekscie) biezacy += t;
    },
  });
  return teksty;
}

// --- Arkusz --------------------------------------------------------------------------------------

const NAJWIEKSZA_KOLUMNA = 16384; // XFD
const NAJWIEKSZY_WIERSZ = 1048576;

// Numer kolumny z adresu komórki („B7” -> 2). Brak adresu (undefined) daje null: komórka stoi
// wtedy w kolumnie po poprzedniej. Adres o złej postaci (cztery litery, kolumna za XFD, brak
// cyfr) to błąd części (ARKUSZ_XML), a nie komórka bez adresu: to wartość atrybutu, której
// żaden program nie zapisuje, więc plik jest uszkodzony albo nie jest tym, czym się podaje.
function kolumnaZAdresu(adres) {
  if (adres === undefined) return null;
  const m = /^([A-Za-z]{1,3})(\d+)$/.exec(adres);
  if (!m) rzuc("ARKUSZ_XML");
  let kolumna = 0;
  for (const litera of m[1].toUpperCase()) kolumna = kolumna * 26 + (litera.charCodeAt(0) - 64);
  if (kolumna > NAJWIEKSZA_KOLUMNA) rzuc("ARKUSZ_XML");
  return kolumna;
}

// Numer wiersza z atrybutu r; zła wartość to błąd części jak przy adresie komórki.
function numerZAtrybutu(r) {
  if (r === undefined) return null;
  const numer = liczbaZCyfr(r);
  if (numer === null || numer < 1 || numer > NAJWIEKSZY_WIERSZ) rzuc("ARKUSZ_XML");
  return numer;
}

// Zakres scalenia „A1:E1” jako { k1, w1, k2, w2 }; null dla pojedynczej komórki albo złego zapisu.
function zakresScalenia(ref) {
  const m = /^([A-Za-z]{1,3})(\d+):([A-Za-z]{1,3})(\d+)$/.exec(ref ?? "");
  if (!m) return null;
  const [k1, k2] = [kolumnaZAdresu(`${m[1]}1`), kolumnaZAdresu(`${m[3]}1`)];
  const [w1, w2] = [liczbaZCyfr(m[2]), liczbaZCyfr(m[4])];
  if (w1 === null || w2 === null) return null;
  return { k1: Math.min(k1, k2), k2: Math.max(k1, k2), w1: Math.min(w1, w2), w2: Math.max(w1, w2) };
}

const pusty = (tekst) => tekst.trim() === "";

// Wartość komórki jako tekst; `data` mówi, czy powstała z liczby jako data albo godzina.
function wartoscKomorki(k, kontekst) {
  const { typ, v, tekstWKomorce } = k;
  if (typ === "s") {
    if (v === undefined) return { tekst: "", data: false };
    const numer = liczbaZCyfr(v.trim());
    if (numer === null || numer >= kontekst.wspolne.length) rzuc("ARKUSZ_CZESC");
    return { tekst: kontekst.wspolne[numer], data: false };
  }
  if (typ === "inlineStr") return { tekst: tekstWKomorce === undefined ? "" : odkodujSekwencje(tekstWKomorce), data: false };
  if (v === undefined) return { tekst: "", data: false };
  if (typ === "n" || typ === undefined) {
    const rodzaj = k.styl === undefined ? null : rodzajFormatu(kontekst.stylNumeru(k.styl), kontekst.wlasneFormaty);
    if (rodzaj) {
      const data = liczbaNaDate(v, rodzaj, kontekst.system1904);
      if (data !== null) return { tekst: data, data: true };
    }
    return { tekst: zapiszLiczbe(v), data: false };
  }
  // str, d, b, e i typ nieznany: tekst z <v> bez zmian.
  return { tekst: v, data: false };
}

// Czyta jeden arkusz z danymi: wiersze niepustych komórek, [numer kolumny, tekst, czy data z liczby].
async function czytajArkusz1(zip, klucz, stan, kontekst) {
  const bajty = await wczytaj(zip, klucz, stan);
  const wiersze = [];
  const scalenia = [];
  const stos = [];
  let wDanych = false;
  let numerWiersza = 0;
  let poprzedniaKolumna = 0;
  let wiersz = null;
  let komorka = null;
  let zbiera = null; // "v" albo "is"
  let wFonetyce = 0;
  let wTekscie = false;
  let liczbaScalen = 0;

  czytajXmlCzesci(bajty, {
    poczatek(nazwa, atr) {
      const rodzic = stos[stos.length - 1];
      if (nazwa === "sheetData" && rodzic === "worksheet") wDanych = true;
      else if (nazwa === "row" && wDanych && rodzic === "sheetData") {
        numerWiersza = numerZAtrybutu(atr.r) ?? numerWiersza + 1;
        poprzedniaKolumna = 0;
        wiersz = { numer: numerWiersza, komorki: [], dalekaMax: 0, poza: 0 };
      } else if (nazwa === "c" && wiersz !== null && rodzic === "row") {
        const kolumna = kolumnaZAdresu(atr.r) ?? poprzedniaKolumna + 1;
        poprzedniaKolumna = kolumna;
        komorka = { kolumna, typ: atr.t ?? "n", styl: atr.s === undefined ? undefined : liczbaZCyfr(atr.s) ?? undefined, v: undefined, tekstWKomorce: undefined };
      } else if (nazwa === "v" && komorka !== null && rodzic === "c") {
        zbiera = "v";
        komorka.v = "";
      } else if (nazwa === "is" && komorka !== null && rodzic === "c") {
        zbiera = "is";
        komorka.tekstWKomorce = "";
      } else if (nazwa === "rPh" && zbiera === "is") wFonetyce++;
      else if (nazwa === "t" && zbiera === "is" && wFonetyce === 0 && (rodzic === "is" || rodzic === "r")) wTekscie = true;
      else if (nazwa === "mergeCell" && rodzic === "mergeCells") {
        if (++liczbaScalen > kontekst.limity.scalenia) rzuc("OGOLNY_ZA_DUZY");
        const zakres = zakresScalenia(atr.ref);
        if (zakres) scalenia.push(zakres);
      }
      stos.push(nazwa);
    },
    koniec(nazwa) {
      stos.pop();
      const rodzic = stos[stos.length - 1];
      if (nazwa === "t") wTekscie = false;
      else if (nazwa === "rPh" && zbiera === "is") wFonetyce--;
      else if (nazwa === "v" && zbiera === "v") zbiera = null;
      else if (nazwa === "is" && zbiera === "is") zbiera = null;
      else if (nazwa === "c" && komorka !== null && rodzic === "row") {
        const { tekst, data } = wartoscKomorki(komorka, kontekst);
        if (tekst !== "") {
          // Komórki za największą dozwoloną szerokością tabeli nie są trzymane: zostaje licznik
          // niepustych i numer ostatniej z nich (szerokość wiersza i liczba pominiętych komórek).
          // Takie komórki nie biorą udziału w scaleniach (scalenia są znane dopiero po danych).
          if (komorka.kolumna > kontekst.limity.kolumny) {
            if (!pusty(tekst)) {
              wiersz.poza++;
              wiersz.dalekaMax = Math.max(wiersz.dalekaMax, komorka.kolumna);
            }
          } else wiersz.komorki.push([komorka.kolumna, normalizujTekst(tekst), data]);
        }
        komorka = null;
      } else if (nazwa === "row" && wiersz !== null && rodzic === "sheetData") {
        if (szerokoscWiersza(wiersz) > 0) {
          wiersze.push(wiersz);
          if (wiersze.length > kontekst.limity.wiersze) rzuc("OGOLNY_ZA_DUZY");
        }
        wiersz = null;
      } else if (nazwa === "sheetData" && rodzic === "worksheet") wDanych = false;
    },
    tekst(t) {
      if (zbiera === "v") komorka.v += t;
      else if (wTekscie) komorka.tekstWKomorce += t;
    },
  });
  return { wiersze, scalenia };
}

// Wiersze rosnąco według numeru wiersza z pliku (stabilnie). W poprawnym pliku tak już jest;
// kolejność w pliku nie zmienia tabeli, a scalenia i liczba wierszy liczą się po numerach.
function posortujWiersze(wiersze) {
  return wiersze.every((w, i) => i === 0 || w.numer >= wiersze[i - 1].numer) ? wiersze : [...wiersze].sort((a, b) => a.numer - b.numer);
}

// Wartość ma tylko pierwsza komórka scalenia, pozostałe są puste. Wiersze są przeglądane
// raz, rosnąco; zakresy, które obejmują bieżący wiersz („aktywne”), leżą posortowane według
// pierwszej kolumny, więc komórkę sprawdza wyszukiwanie binarne, a zakres wchodzi i wychodzi ze
// zbioru najwyżej raz. Koszt rośnie jak (wiersze + komórki + scalenia) · log(scalenia), nie jak ich
// iloczyn. Zakresy aktywne w tym samym wierszu mają się nie nakładać (tak zapisują je programy);
// przy nakładaniu się scalenie wskazane przez wyszukiwanie może nie być jedynym, które obejmuje komórkę.
function zastosujScalenia(wiersze, scalenia) {
  if (scalenia.length === 0) return;
  const poStarcie = scalenia.map((z, id) => ({ ...z, id })).sort((a, b) => a.w1 - b.w1);
  const poKoncu = [...poStarcie].sort((a, b) => a.w2 - b.w2);
  const aktywne = []; // posortowane według (k1, id)
  const miejsce = (z) => {
    let od = 0;
    let doo = aktywne.length;
    while (od < doo) {
      const srodek = (od + doo) >> 1;
      const s = aktywne[srodek];
      if (s.k1 < z.k1 || (s.k1 === z.k1 && s.id < z.id)) od = srodek + 1;
      else doo = srodek;
    }
    return od;
  };
  let nastepny = 0;
  let wygasa = 0;
  for (const w of wiersze) {
    while (nastepny < poStarcie.length && poStarcie[nastepny].w1 <= w.numer) {
      const z = poStarcie[nastepny++];
      aktywne.splice(miejsce(z), 0, z);
    }
    while (wygasa < poKoncu.length && poKoncu[wygasa].w2 < w.numer) aktywne.splice(miejsce(poKoncu[wygasa++]), 1);
    if (aktywne.length === 0) continue;
    w.komorki = w.komorki.filter(([kolumna]) => {
      // Ostatni aktywny zakres, który zaczyna się w tej kolumnie albo przed nią.
      let od = 0;
      let doo = aktywne.length;
      while (od < doo) {
        const srodek = (od + doo) >> 1;
        if (aktywne[srodek].k1 <= kolumna) od = srodek + 1;
        else doo = srodek;
      }
      const z = od > 0 ? aktywne[od - 1] : null;
      return !(z && kolumna <= z.k2 && !(kolumna === z.k1 && w.numer === z.w1));
    });
  }
}

// Szerokość wiersza to numer ostatniej kolumny z niepustą komórką (także za szerokością tabeli).
const szerokoscWiersza = (w) => w.komorki.reduce((s, [kolumna, tekst]) => (pusty(tekst) ? s : Math.max(s, kolumna)), w.dalekaMax);

// Tabela arkusza: wiersze z niepustą komórką, szerokość W to największa szerokość, którą mają co
// najmniej dwa wiersze (nagłówek i choć jeden wiersz danych sięgają ostatniej kolumny, a pojedyncza
// notatka z boku tabeli nie). null, gdy takiej szerokości nie ma albo jest mniejsza niż 2.
function wyznaczTabele(wiersze) {
  const niepuste = [];
  const liczby = new Map();
  for (const w of wiersze) {
    const szer = szerokoscWiersza(w);
    if (szer === 0) continue;
    niepuste.push(w);
    liczby.set(szer, (liczby.get(szer) ?? 0) + 1);
  }
  let szerokosc = 0;
  for (const [szer, ile] of liczby) if (ile >= 2 && szer > szerokosc) szerokosc = szer;
  return szerokosc >= 2 ? { wiersze: niepuste, szerokosc } : null;
}

// Tekst tabeli: wiersze o W komórkach, liczba pominiętych niepustych komórek za tabelą, znak
// zabroniony w komórce i to, czy któraś komórka powstała z daty w liczbie.
function zbudujTabele({ wiersze, szerokosc }) {
  const tabela = [];
  let pominiete = 0;
  let znaki = false;
  let datyZLiczb = false;
  for (const w of wiersze) {
    pominiete += w.poza;
    const wiersz = new Array(szerokosc).fill("");
    for (const [kolumna, tekst, data] of w.komorki) {
      if (kolumna <= szerokosc) {
        wiersz[kolumna - 1] = tekst;
        if (data) datyZLiczb = true;
        if (!znaki && ZABRONIONE.test(tekst)) znaki = true;
      } else if (!pusty(tekst)) pominiete++;
    }
    tabela.push(wiersz);
  }
  return { tabela, pominiete, znaki, datyZLiczb };
}

const NAGLOWKI_ELICZNIKA = [NAGLOWEK_SUROWY, NAGLOWEK_BEZ_NUMEROW].map((n) => n.split(";"));
const jestNaglowkiemElicznika = (wiersz) => NAGLOWKI_ELICZNIKA.some((n) => n.length === wiersz.length && n.every((nazwa, i) => nazwa === wiersz[i].trim()));

// --- Wejście ---------------------------------------------------------------------------------------

/**
 * Czyta arkusz XLSX z bajtów pliku. `opcje.limity` zmniejsza limity (tylko do prób granic).
 * Zwraca { ok: true, tabela, arkusz, nazwaDoPodgladu } albo { ok: false, kod }.
 */
export async function czytajArkusz(bajty, opcje = {}) {
  const limity = { ...LIMITY, ...opcje.limity };
  try {
    return await czytaj(bajty, limity);
  } catch (blad) {
    if (blad instanceof BladArkusza || blad instanceof BladZip) return wynikBledu(blad.kod);
    if (blad instanceof BladXml) return wynikBledu("ARKUSZ_XML");
    throw blad;
  }
}

async function czytaj(bajty, limity) {
  if (bajty.length > limity.plik) rzuc("OGOLNY_ZA_DUZY");
  if (zaczynaSie(bajty, OLE)) rzuc("ARKUSZ_INNY_FORMAT");
  if (!zaczynaSie(bajty, ZIP)) rzuc("OGOLNY_NIE_ODCZYTANO");
  const zip = otworzZip(bajty, limity.wpisy);
  // ODS: wpis „mimetype” albo „content.xml” w katalogu głównym.
  if (zip.wpisy.has("mimetype") || zip.wpisy.has("content.xml")) rzuc("ARKUSZ_INNY_FORMAT");
  // Inny ZIP: bez _rels/.rels nie ma skąd wziąć skoroszytu.
  if (!zip.wpisy.has("_rels/.rels")) rzuc("OGOLNY_NIE_ODCZYTANO");
  const stan = { razem: 0, limity };

  const relacjePakietu = await czytajRelacje(zip, "_rels/.rels", stan);
  const skoroszytRelacja = relacjePakietu.find((r) => rodzajRelacji(r, "officeDocument"));
  if (!skoroszytRelacja) rzuc("ARKUSZ_CZESC");
  if (skoroszytRelacja.cel.endsWith(".bin")) rzuc("ARKUSZ_INNY_FORMAT"); // XLSB
  const kluczSkoroszytu = skoroszytRelacja.cel;
  const skoroszyt = await czytajSkoroszyt(zip, kluczSkoroszytu, stan);

  const ostatniSlash = kluczSkoroszytu.lastIndexOf("/");
  const relacjeSkoroszytu = await czytajRelacje(zip, `${kluczSkoroszytu.slice(0, ostatniSlash + 1)}_rels/${kluczSkoroszytu.slice(ostatniSlash + 1)}.rels`, stan);
  const poId = new Map(relacjeSkoroszytu.map((r) => [r.id, r]));
  const sheety = skoroszyt.arkusze.map((a) => ({ ...a, relacja: poId.get(a.id) })).filter((a) => a.relacja);
  const zArkuszami = sheety.filter((a) => rodzajRelacji(a.relacja, "worksheet") || rodzajRelacji(a.relacja, "chartsheet"));
  if (zArkuszami.length === 0) rzuc("ARKUSZ_CZESC");
  const doCzytania = sheety
    .filter((a) => rodzajRelacji(a.relacja, "worksheet") && a.stan !== "hidden" && a.stan !== "veryhidden")
    .slice(0, limity.arkusze);
  if (doCzytania.length === 0) rzuc("OGOLNY_NIE_ODCZYTANO");

  const kluczStylow = relacjeSkoroszytu.find((r) => rodzajRelacji(r, "styles"))?.cel;
  const kluczTekstow = relacjeSkoroszytu.find((r) => rodzajRelacji(r, "sharedStrings"))?.cel;
  const formaty = kluczStylow && zip.wpisy.has(kluczStylow) ? await czytajStyle(zip, kluczStylow, stan) : { wlasne: new Map(), numery: [] };
  const wspolne = kluczTekstow && zip.wpisy.has(kluczTekstow) ? await czytajTekstyWspolne(zip, kluczTekstow, stan) : [];
  const kontekst = {
    wspolne,
    wlasneFormaty: formaty.wlasne,
    stylNumeru: (numer) => formaty.numery[numer] ?? 0,
    system1904: skoroszyt.system1904,
    limity,
  };

  // Arkusze po kolei. Wiersze bieżącego arkusza są trzymane tylko do wyznaczenia tabeli; z najlepszego
  // dotąd zostaje gotowa tabela tekstów (bez krotek komórek), a gdy jest za szeroka, nic.
  let najlepszy = null;
  let liczbaZTabela = 0;
  for (const a of doCzytania) {
    const { wiersze, scalenia } = await czytajArkusz1(zip, a.relacja.cel, stan, kontekst);
    const posortowane = posortujWiersze(wiersze);
    zastosujScalenia(posortowane, scalenia);
    const kandydat = wyznaczTabele(posortowane);
    if (!kandydat) continue;
    liczbaZTabela++;
    if (!najlepszy || kandydat.wiersze.length > najlepszy.liczbaWierszy) {
      const zaSzeroka = kandydat.szerokosc > limity.kolumny;
      najlepszy = { nazwa: a.nazwa, numer: liczbaZTabela, liczbaWierszy: kandydat.wiersze.length, zaSzeroka, zbudowana: zaSzeroka ? null : zbudujTabele(kandydat) };
    }
  }
  if (!najlepszy) rzuc("OGOLNY_NIE_ODCZYTANO");
  if (najlepszy.zaSzeroka) rzuc("OGOLNY_ZA_DUZY");

  const { tabela, pominiete, znaki, datyZLiczb } = najlepszy.zbudowana;
  if (jestNaglowkiemElicznika(tabela[0])) rzuc("ARKUSZ_ELICZNIK");
  if (znaki) rzuc("OGOLNY_ZNAKI");
  return {
    ok: true,
    tabela,
    arkusz: { liczba: liczbaZTabela, numer: najlepszy.numer, datyZLiczb, pominieteKomorki: pominiete },
    nazwaDoPodgladu: najlepszy.nazwa,
  };
}
