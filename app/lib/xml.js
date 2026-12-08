// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Wąski czytnik XML dla części skoroszytu XLSX. Własny, bez zależności i bez rozbioru dokumentu
// przez przeglądarkę: ten sam kod działa w przeglądarce i w Node, a zachowanie przy dziwnych
// plikach jest opisane tutaj, nie zależy od parsera systemu.
// - Kodowanie UTF-8, z BOM albo bez. Deklaracja innego kodowania, BOM UTF-16 albo bajty, które
//   nie są poprawnym UTF-8, to błąd (BladXml).
// - `<!DOCTYPE` w dowolnej części to błąd: arkusz z programu go nie ma, a bez niego nie ma
//   własnych encji ani odwołań na zewnątrz. Każde inne `<!` poza komentarzem i CDATA też.
// - Encje: `&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;` i liczbowe (`&#10;`, `&#x2019;`) z kodem
//   dozwolonego znaku XML. Inna encja to błąd.
// - Elementy i atrybuty są rozpoznawane po nazwie lokalnej, bez względu na przedrostek
//   przestrzeni nazw (`<c>` i `<x:c>` to to samo). Atrybuty w cudzysłowach albo w apostrofach.
//   Deklaracje przestrzeni nazw (xmlns) są pomijane. Sekcje CDATA są tekstem, komentarze
//   i instrukcje przetwarzania są pomijane.
// - Błąd składni (niezamknięty element, zły znak w nazwie, drugi element główny, tekst poza
//   elementem głównym) to błąd.
// Czytnik działa na zdarzeniach (poczatek, koniec, tekst), bez budowania drzewa, bo część może
// mieć 32 MiB. Elementów, których wywołujący nie zna, czytnik nie interpretuje.

// Wyjątek składni albo kodowania; łapie go czytnik arkusza (kod ARKUSZ_XML).
export class BladXml extends Error {}

const blad = (powod) => new BladXml(powod);

// Znak z kodu jednostek UTF-16 (para zastępcza daje jeden znak). Przez dekoder, bo moduły
// w app/lib nie składają znaków z kodów funkcjami z tej rodziny.
const DEKODER_UTF16 = new TextDecoder("utf-16le", { ignoreBOM: true });
export function znakZJednostek(jednostki) {
  // Bajty w kolejności od najmłodszego, niezależnie od kolejności bajtów procesora.
  const bajty = new Uint8Array(jednostki.length * 2);
  jednostki.forEach((jednostka, i) => {
    bajty[2 * i] = jednostka & 0xff;
    bajty[2 * i + 1] = jednostka >> 8;
  });
  return DEKODER_UTF16.decode(bajty);
}

function znakZKodu(kod) {
  if (kod <= 0xffff) return znakZJednostek([kod]);
  const reszta = kod - 0x10000;
  return znakZJednostek([0xd800 + (reszta >> 10), 0xdc00 + (reszta & 0x3ff)]);
}

// Bajty części jako tekst: UTF-8 z BOM albo bez, bez znaku zerowego.
export function tekstXml(bajty) {
  if (bajty.length >= 2 && ((bajty[0] === 0xff && bajty[1] === 0xfe) || (bajty[0] === 0xfe && bajty[1] === 0xff))) {
    throw blad("UTF-16");
  }
  const od = bajty.length >= 3 && bajty[0] === 0xef && bajty[1] === 0xbb && bajty[2] === 0xbf ? 3 : 0;
  let tekst;
  try {
    tekst = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(od ? bajty.subarray(od) : bajty);
  } catch {
    throw blad("kodowanie");
  }
  if (tekst.includes("\u0000")) throw blad("znak zerowy");
  return tekst;
}

const ENCJE = new Map([["amp", "&"], ["lt", "<"], ["gt", ">"], ["quot", '"'], ["apos", "'"]]);
const CYFRY_DZIESIETNE = /^\d{1,7}$/;
const CYFRY_SZESNASTKOWE = /^[0-9a-fA-F]{1,6}$/;

// Wartość cyfry szesnastkowej, liczona z położenia w napisie.
export const cyfra16 = (znak) => "0123456789abcdef".indexOf(znak.toLowerCase());

function kodZnaku(opis) {
  let kod = 0;
  if (opis[0] === "x") {
    const cyfry = opis.slice(1);
    if (!CYFRY_SZESNASTKOWE.test(cyfry)) return -1;
    for (const c of cyfry) kod = kod * 16 + cyfra16(c);
  } else {
    if (!CYFRY_DZIESIETNE.test(opis)) return -1;
    for (let i = 0; i < opis.length; i++) kod = kod * 10 + (opis.charCodeAt(i) - 48);
  }
  return kod;
}

// Dozwolony znak XML 1.0: tabulator, LF, CR, od spacji do końca poza parami zastępczymi
// i znakami nieznakowymi U+FFFE i U+FFFF.
const dozwolonyZnak = (k) => k === 9 || k === 10 || k === 13 || (k >= 0x20 && k <= 0xd7ff) || (k >= 0xe000 && k <= 0xfffd) || (k >= 0x10000 && k <= 0x10ffff);

export function dekodujEncje(tekst) {
  let i = tekst.indexOf("&");
  if (i < 0) return tekst;
  let wynik = "";
  let od = 0;
  while (i >= 0) {
    const srednik = tekst.indexOf(";", i + 1);
    if (srednik < 0 || srednik - i > 10) throw blad("encja");
    const opis = tekst.slice(i + 1, srednik);
    let znak;
    if (opis[0] === "#") {
      const kod = kodZnaku(opis.slice(1));
      if (kod < 0 || !dozwolonyZnak(kod)) throw blad("encja liczbowa");
      znak = znakZKodu(kod);
    } else {
      znak = ENCJE.get(opis);
      if (znak === undefined) throw blad("encja");
    }
    wynik += tekst.slice(od, i) + znak;
    od = srednik + 1;
    i = tekst.indexOf("&", od);
  }
  return wynik + tekst.slice(od);
}

const NAZWA = /^[A-Za-z_:\u0080-￿][A-Za-z0-9_:.\-\u0080-￿]*$/;
const BIALE = /^[ \t\r\n]*$/;
const ODSTEP = (kod) => kod === 32 || kod === 9 || kod === 10 || kod === 13;
const nazwaLokalna = (nazwa) => nazwa.slice(nazwa.lastIndexOf(":") + 1);

// Czyta `tekst` (już po dekodowaniu UTF-8) i woła:
//   obsluga.poczatek(nazwaLokalna, atrybuty)  atrybuty to obiekt nazwa lokalna -> wartość,
//   obsluga.koniec(nazwaLokalna),
//   obsluga.tekst(tekst)                      tekst z encjami rozwiniętymi albo z CDATA.
// Element pusty (`<a/>`) daje poczatek i zaraz koniec.
export function czytajXml(tekst, obsluga) {
  const n = tekst.length;
  const deklaracja = /^<\?xml[ \t\r\n][^?]*\?>/.exec(tekst);
  if (deklaracja) {
    const kodowanie = /[ \t\r\n]encoding[ \t\r\n]*=[ \t\r\n]*(?:"([^"]*)"|'([^']*)')/.exec(deklaracja[0]);
    if (kodowanie && (kodowanie[1] ?? kodowanie[2]).toLowerCase() !== "utf-8") throw blad("kodowanie");
  }
  const stos = [];
  let widzianyKorzen = false;
  let zamknietyKorzen = false;
  let i = 0;
  while (i < n) {
    const mniejsze = tekst.indexOf("<", i);
    if (mniejsze < 0) {
      const reszta = tekst.slice(i);
      if (!BIALE.test(reszta)) throw blad("tekst poza elementem głównym");
      break;
    }
    if (mniejsze > i) {
      const kawalek = tekst.slice(i, mniejsze);
      if (stos.length === 0) {
        if (!BIALE.test(kawalek)) throw blad("tekst poza elementem głównym");
      } else {
        obsluga.tekst(kawalek.includes("&") ? dekodujEncje(kawalek) : kawalek);
      }
    }
    i = mniejsze;
    const c = tekst.charCodeAt(i + 1);
    if (c === 33) {
      // „<!”: komentarz albo CDATA, nic więcej (w tym DOCTYPE).
      if (tekst.startsWith("<!--", i)) {
        const koniec = tekst.indexOf("-->", i + 4);
        if (koniec < 0) throw blad("komentarz");
        i = koniec + 3;
      } else if (tekst.startsWith("<![CDATA[", i)) {
        if (stos.length === 0) throw blad("CDATA poza elementem głównym");
        const koniec = tekst.indexOf("]]>", i + 9);
        if (koniec < 0) throw blad("CDATA");
        obsluga.tekst(tekst.slice(i + 9, koniec));
        i = koniec + 3;
      } else {
        throw blad("deklaracja");
      }
    } else if (c === 63) {
      const koniec = tekst.indexOf("?>", i + 2);
      if (koniec < 0) throw blad("instrukcja przetwarzania");
      i = koniec + 2;
    } else if (c === 47) {
      const koniec = tekst.indexOf(">", i + 2);
      if (koniec < 0) throw blad("znacznik zamykający");
      // Odstępy przed „>” obcinane pętlą od końca: wyrażenie z „+$” szukałoby ich od każdego
      // odstępu z osobna, a znacznik z milionem odstępów w środku liczyłby się godzinami.
      let koniecNazwy = koniec;
      while (koniecNazwy > i + 2 && ODSTEP(tekst.charCodeAt(koniecNazwy - 1))) koniecNazwy--;
      const nazwa = tekst.slice(i + 2, koniecNazwy);
      if (stos.length === 0 || stos.pop() !== nazwa) throw blad("element zamykający");
      obsluga.koniec(nazwaLokalna(nazwa));
      if (stos.length === 0) zamknietyKorzen = true;
      i = koniec + 1;
    } else {
      // Początek elementu: nazwa, atrybuty, „>” albo „/>”.
      let p = i + 1;
      while (p < n && !ODSTEP(tekst.charCodeAt(p)) && tekst[p] !== "/" && tekst[p] !== ">") p++;
      const nazwa = tekst.slice(i + 1, p);
      if (!NAZWA.test(nazwa)) throw blad("nazwa elementu");
      if (zamknietyKorzen) throw blad("drugi element główny");
      const atrybuty = {};
      let pusty = false;
      for (;;) {
        const odPoczatku = p;
        while (p < n && ODSTEP(tekst.charCodeAt(p))) p++;
        if (p >= n) throw blad("niezamknięty znacznik");
        if (tekst[p] === ">") {
          p++;
          break;
        }
        if (tekst[p] === "/") {
          if (tekst[p + 1] !== ">") throw blad("znacznik");
          p += 2;
          pusty = true;
          break;
        }
        if (p === odPoczatku) throw blad("brak odstępu przed atrybutem");
        let q = p;
        while (q < n && !ODSTEP(tekst.charCodeAt(q)) && tekst[q] !== "=" && tekst[q] !== ">" && tekst[q] !== "/") q++;
        const nazwaAtrybutu = tekst.slice(p, q);
        if (!NAZWA.test(nazwaAtrybutu)) throw blad("nazwa atrybutu");
        while (q < n && ODSTEP(tekst.charCodeAt(q))) q++;
        if (tekst[q] !== "=") throw blad("atrybut bez wartości");
        q++;
        while (q < n && ODSTEP(tekst.charCodeAt(q))) q++;
        const cudzyslow = tekst[q];
        if (cudzyslow !== '"' && cudzyslow !== "'") throw blad("wartość atrybutu bez cudzysłowu");
        const koniecWartosci = tekst.indexOf(cudzyslow, q + 1);
        if (koniecWartosci < 0) throw blad("niezamknięta wartość atrybutu");
        const wartosc = tekst.slice(q + 1, koniecWartosci);
        if (wartosc.includes("<")) throw blad("znak < w wartości atrybutu");
        if (nazwaAtrybutu !== "xmlns" && !nazwaAtrybutu.startsWith("xmlns:")) {
          atrybuty[nazwaLokalna(nazwaAtrybutu)] = wartosc.includes("&") ? dekodujEncje(wartosc) : wartosc;
        }
        p = koniecWartosci + 1;
      }
      widzianyKorzen = true;
      obsluga.poczatek(nazwaLokalna(nazwa), atrybuty);
      if (pusty) {
        obsluga.koniec(nazwaLokalna(nazwa));
        if (stos.length === 0) zamknietyKorzen = true;
      } else {
        stos.push(nazwa);
      }
      i = p;
    }
  }
  if (stos.length > 0 || !widzianyKorzen) throw blad("niezamknięty element");
}
