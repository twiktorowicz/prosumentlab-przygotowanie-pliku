// Składanie ZIP-ów z wariantami, jakie zapisują różne programy i jakich nie zapisuje zip.js:
// metoda 0 i 8, deskryptor danych, pola dodatkowe (także pole ZIP64 przy zwykłych rozmiarach),
// dowolna kolejność wpisów, komentarze, wpis zaszyfrowany, nieznana metoda, zła suma CRC,
// rozmiar w nagłówku inny niż prawdziwy, ucięty plik, pola ZIP64 w rekordzie końca i w wpisie,
// ZIP wielodyskowy. Dane wejściowe to bajty części (w testach pochodzą z generatora), a deflate
// liczy zlib z Node, niezależny od CompressionStream i od czytnika w app/lib.

import { deflateRawSync } from "node:zlib";
import { czytajZip, crcBitowo } from "./czytnik-zip.mjs";

const utf8 = (tekst) => new TextEncoder().encode(tekst);
const bajtyZ = (x) => (typeof x === "string" ? utf8(x) : x);

/**
 * Części skoroszytu z ZIP-a zapisanego przez zip.js (generator): [{ nazwa, bajty }].
 */
export function czesciZip(zip) {
  return czytajZip(zip).map((p) => ({ nazwa: p.nazwa, bajty: p.bajty }));
}

/**
 * Wpis: { nazwa, bajty, metoda = 8, deskryptor = false, flagi = 0, dodatkowe, dodatkoweCentralne,
 *   komentarz, crc, rozmiar, skompresowany, spakowane, zip64Wpis = false, dysk = 0 }.
 * - `crc`, `rozmiar` i `skompresowany` nadpisują wartości w katalogu centralnym i w nagłówku
 *   lokalnym (kłamstwo w nagłówku); `spakowane` to gotowe bajty danych w pliku zamiast liczonych;
 * - `dodatkowe` to pole dodatkowe w nagłówku lokalnym i centralnym (pole centralne można
 *   podać osobno jako `dodatkoweCentralne`, lokalne jako `dodatkoweLokalne`);
 * - `nazwaLokalna` to nazwa w nagłówku lokalnym, gdy ma być inna niż w katalogu centralnym;
 * - `bezKatalogu` zapisuje wpis (nagłówek lokalny, dane, deskryptor), ale nie dodaje go do katalogu
 *   centralnego ani do liczby wpisów (osierocona kopia części);
 * - `deskryptor` (bit 3) to `true`, "sygnatura", "bez_sygnatury", "zip64" albo "zip64_bez_sygnatury"
 *   (rozmiary po 4 albo po 8 bajtów); `deskryptorCrc` i `deskryptorRozmiary` zmieniają wartości tylko
 *   w deskryptorze;
 * - `zip64Wpis` zapisuje w katalogu rozmiary i położenie jako 0xFFFFFFFF z polem ZIP64.
 * Opcje: { odwroc, komentarzZip, zip64Koniec, wielodyskowy, obetnij, przed, poDanych }; `przed` to
 * bajty przed pierwszym nagłówkiem lokalnym, `poDanych` to bajty między ostatnim wpisem a katalogiem
 * centralnym.
 */
export function zbudujZip(wpisy, opcje = {}) {
  const kolejnosc = opcje.odwroc ? [...wpisy].reverse() : wpisy;
  const czesci = [];
  let dlugosc = 0;
  const dodaj = (bajty) => {
    czesci.push(bajty);
    dlugosc += bajty.length;
  };
  const rekord = (rozmiar, zapisz) => {
    const bajty = new Uint8Array(rozmiar);
    zapisz(new DataView(bajty.buffer), bajty);
    return bajty;
  };

  if (opcje.przed) dodaj(bajtyZ(opcje.przed));
  const opisy = kolejnosc.map((w) => {
    const bajty = bajtyZ(w.bajty);
    const metoda = w.metoda ?? 8;
    const dane = w.spakowane ?? (metoda === 8 ? new Uint8Array(deflateRawSync(bajty)) : bajty);
    const nazwa = utf8(w.nazwa);
    const nazwaLokalna = w.nazwaLokalna === undefined ? nazwa : utf8(w.nazwaLokalna);
    const crc = w.crc ?? crcBitowo(bajty);
    const rozmiar = w.rozmiar ?? bajty.length;
    const skompresowany = w.skompresowany ?? dane.length;
    const flagi = (w.flagi ?? 0) | (w.deskryptor ? 8 : 0);
    const dodatkowe = bajtyZ(w.dodatkoweLokalne ?? w.dodatkowe ?? new Uint8Array(0));
    const dodatkoweCentralne = bajtyZ(w.dodatkoweCentralne ?? w.dodatkowe ?? new Uint8Array(0));
    const komentarz = utf8(w.komentarz ?? "");
    const przesuniecie = dlugosc;
    dodaj(rekord(30, (dv) => {
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, flagi, true);
      dv.setUint16(8, metoda, true);
      dv.setUint16(12, 0x21, true);
      if (!w.deskryptor) {
        dv.setUint32(14, crc, true);
        dv.setUint32(18, skompresowany, true);
        dv.setUint32(22, rozmiar, true);
      }
      dv.setUint16(26, nazwaLokalna.length, true);
      dv.setUint16(28, dodatkowe.length, true);
    }));
    dodaj(nazwaLokalna);
    dodaj(dodatkowe);
    dodaj(dane);
    if (w.deskryptor) {
      // Postacie deskryptora: `true` albo "sygnatura" (sygnatura i rozmiary po 4 bajty), "bez_sygnatury",
      // "zip64" (sygnatura i rozmiary po 8 bajtów) i "zip64_bez_sygnatury". Suma i rozmiary w deskryptorze
      // można zmienić osobno od katalogu (`deskryptorCrc`, `deskryptorRozmiary`).
      const postac = w.deskryptor === true ? "sygnatura" : w.deskryptor;
      const sygnatura = !postac.endsWith("bez_sygnatury");
      const szeroki = postac.startsWith("zip64");
      const dCrc = w.deskryptorCrc ?? crc;
      const dSkompresowany = w.deskryptorRozmiary?.skompresowany ?? skompresowany;
      const dRozmiar = w.deskryptorRozmiary?.rozmiar ?? rozmiar;
      dodaj(rekord((sygnatura ? 4 : 0) + 4 + (szeroki ? 16 : 8), (dv) => {
        let o = 0;
        if (sygnatura) {
          dv.setUint32(0, 0x08074b50, true);
          o = 4;
        }
        dv.setUint32(o, dCrc, true);
        if (szeroki) {
          dv.setBigUint64(o + 4, BigInt(dSkompresowany), true);
          dv.setBigUint64(o + 12, BigInt(dRozmiar), true);
        } else {
          dv.setUint32(o + 4, dSkompresowany, true);
          dv.setUint32(o + 8, dRozmiar, true);
        }
      }));
    }
    return { w, nazwa, metoda, crc, rozmiar, skompresowany, flagi, dodatkoweCentralne, komentarz, przesuniecie };
  });

  if (opcje.poDanych) dodaj(bajtyZ(opcje.poDanych));
  const poczatekKatalogu = dlugosc;
  const wKatalogu = opisy.filter((o) => !o.w.bezKatalogu);
  for (const o of wKatalogu) {
    // Pole ZIP64 (0x0001) z prawdziwymi wartościami, gdy wpis ma w katalogu same jedynki.
    const zip64 = o.w.zip64Wpis
      ? rekord(28, (dv) => {
          dv.setUint16(0, 1, true);
          dv.setUint16(2, 24, true);
          dv.setBigUint64(4, BigInt(o.rozmiar), true);
          dv.setBigUint64(12, BigInt(o.skompresowany), true);
          dv.setBigUint64(20, BigInt(o.przesuniecie), true);
        })
      : new Uint8Array(0);
    const dodatkowe = new Uint8Array(zip64.length + o.dodatkoweCentralne.length);
    dodatkowe.set(zip64);
    dodatkowe.set(o.dodatkoweCentralne, zip64.length);
    dodaj(rekord(46, (dv) => {
      dv.setUint32(0, 0x02014b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 20, true);
      dv.setUint16(8, o.flagi, true);
      dv.setUint16(10, o.metoda, true);
      dv.setUint16(14, 0x21, true);
      dv.setUint32(16, o.crc, true);
      dv.setUint32(20, o.w.zip64Wpis ? 0xffffffff : o.skompresowany, true);
      dv.setUint32(24, o.w.zip64Wpis ? 0xffffffff : o.rozmiar, true);
      dv.setUint16(28, o.nazwa.length, true);
      dv.setUint16(30, dodatkowe.length, true);
      dv.setUint16(32, o.komentarz.length, true);
      dv.setUint16(34, o.w.dysk ?? 0, true);
      dv.setUint32(42, o.w.zip64Wpis ? 0xffffffff : o.przesuniecie, true);
    }));
    dodaj(o.nazwa);
    dodaj(dodatkowe);
    dodaj(o.komentarz);
  }
  const rozmiarKatalogu = dlugosc - poczatekKatalogu;
  const komentarzZip = bajtyZ(opcje.komentarzZip ?? new Uint8Array(0));
  dodaj(rekord(22, (dv) => {
    dv.setUint32(0, 0x06054b50, true);
    const dysk = opcje.wielodyskowy ? 1 : 0;
    dv.setUint16(4, dysk, true);
    dv.setUint16(6, dysk, true);
    dv.setUint16(8, opcje.zip64Koniec ? 0xffff : wKatalogu.length, true);
    dv.setUint16(10, opcje.zip64Koniec ? 0xffff : wKatalogu.length, true);
    dv.setUint32(12, opcje.zip64Koniec ? 0xffffffff : rozmiarKatalogu, true);
    dv.setUint32(16, opcje.zip64Koniec ? 0xffffffff : poczatekKatalogu, true);
    dv.setUint16(20, komentarzZip.length, true);
  }));
  dodaj(komentarzZip);

  const wynik = new Uint8Array(dlugosc);
  let o = 0;
  for (const c of czesci) {
    wynik.set(c, o);
    o += c.length;
  }
  return opcje.obetnij ? wynik.slice(0, wynik.length - opcje.obetnij) : wynik;
}
