// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Odczyt ZIP-a arkusza, bez zależności. Zapisem ZIP-ów zajmuje się zip.js; ten moduł tylko czyta
// plik, który zapisał jakiś program, więc przyjmuje to, co programy zapisują, i odrzuca
// to, czego czytnik nie obsługuje.
// - Narzędzie czyta katalog centralny (rekord końca w ostatnich 65 557 bajtach pliku). Rozmiary,
//   sumę CRC i położenie części bierze z katalogu centralnego, a nagłówek lokalny służy tylko do
//   znalezienia początku danych. Dzięki temu wpis z deskryptorem danych (bit 3 flagi), z polami
//   dodatkowymi i w dowolnej kolejności jest czytany poprawnie.
// - Rekord końca jest szukany od końca pliku; przyjmowany jest pierwszy, którego długość
//   komentarza zgadza się z końcem pliku (komentarz ZIP-a może zawierać podobny ciąg bajtów).
// - Metody 0 (bez kompresji) i 8 (deflate). Odrzucane (kod ARKUSZ_ZIP): ZIP wielodyskowy, ucięty
//   plik, więcej niż 1000 wpisów, dwa wpisy o tej samej nazwie (bez względu na wielkość liter),
//   a w czytanej części: szyfrowanie (bit 0 flagi), inna metoda, zła suma CRC albo rozmiar inny
//   niż w katalogu. ZIP64 jest odrzucany tylko wtedy, gdy rekord końca albo wpis czytanej części
//   naprawdę ma pola 0xFFFF albo 0xFFFFFFFF; samo pole dodatkowe ZIP64 przy zwykłych rozmiarach
//   jest pomijane.
// - Rozpakowanie przez DecompressionStream("deflate-raw"). Przeglądarka bez niego: ARKUSZ_PRZEGLADARKA.
// - Limity: każda czytana część najwyżej 32 MiB po rozpakowaniu, wszystkie części jednego pliku
//   razem najwyżej 64 MiB. Bajty są liczone podczas rozpakowywania i rozpakowywanie jest
//   przerywane (strumień anulowany) po przekroczeniu, bez względu na rozmiar zapisany
//   w nagłówku; nagłówek z rozmiarem większym niż limit jest odrzucany od razu. Przekroczenie:
//   OGOLNY_ZA_DUZY.
// - CRC-32 każdej przeczytanej części musi się zgadzać z katalogiem centralnym.
// - Części, których czytnik nie otwiera, nie są rozpakowywane: ich uszkodzenie niczego nie psuje.
// Nazwy części porównujemy bez względu na wielkość liter, z „\” jak „/” i bez początkowego „/”.

import { crc32 } from "./crc32.js";

export const LIMIT_WPISOW = 1000;
export const LIMIT_CZESCI = 32 * 1024 * 1024;
export const LIMIT_RAZEM = 64 * 1024 * 1024;

const DLUGOSC_KONCA = 22;
const MAKS_KOMENTARZ = 0xffff;

// Wyjątek z kodem odrzucenia; łapie go czytnik arkusza, który zamienia go na wynik.
export class BladZip extends Error {
  constructor(kod) {
    super(kod);
    this.kod = kod;
  }
}

// Część z ukośnikami odwrotnymi w nazwie (tak zapisują ją niektóre starsze programy) jest tą samą
// częścią co z ukośnikami zwykłymi: czytnik niczego nie zapisuje na dysku, więc nazwa służy tylko
// do porównania.
export const kluczCzesci = (nazwa) => nazwa.toLowerCase().replaceAll("\\", "/").replace(/^\/+/, "");

// Katalog centralny: Map klucz -> wpis. Wyjątek BladZip z kodem ARKUSZ_ZIP.
export function otworzZip(bajty, limitWpisow = LIMIT_WPISOW) {
  const dv = new DataView(bajty.buffer, bajty.byteOffset, bajty.byteLength);
  const u16 = (o) => dv.getUint16(o, true);
  const u32 = (o) => dv.getUint32(o, true);
  let koniec = -1;
  for (let o = bajty.length - DLUGOSC_KONCA; o >= Math.max(0, bajty.length - DLUGOSC_KONCA - MAKS_KOMENTARZ); o--) {
    if (u32(o) === 0x06054b50 && o + DLUGOSC_KONCA + u16(o + 20) === bajty.length) {
      koniec = o;
      break;
    }
  }
  if (koniec < 0) throw new BladZip("ARKUSZ_ZIP");
  if (u16(koniec + 4) !== 0 || u16(koniec + 6) !== 0) throw new BladZip("ARKUSZ_ZIP"); // wielodyskowy
  const liczba = u16(koniec + 10);
  const rozmiarKatalogu = u32(koniec + 12);
  const poczatekKatalogu = u32(koniec + 16);
  if (liczba === 0xffff || rozmiarKatalogu === 0xffffffff || poczatekKatalogu === 0xffffffff) throw new BladZip("ARKUSZ_ZIP"); // ZIP64
  if (u16(koniec + 8) !== liczba || liczba > limitWpisow) throw new BladZip("ARKUSZ_ZIP");
  if (poczatekKatalogu + rozmiarKatalogu > koniec) throw new BladZip("ARKUSZ_ZIP");

  const nazwy = new TextDecoder("utf-8");
  const wpisy = new Map();
  let o = poczatekKatalogu;
  for (let i = 0; i < liczba; i++) {
    if (o + 46 > koniec || u32(o) !== 0x02014b50) throw new BladZip("ARKUSZ_ZIP");
    const dlugoscNazwy = u16(o + 28);
    const dlugoscDodatkowych = u16(o + 30);
    const dlugoscKomentarza = u16(o + 32);
    const nastepny = o + 46 + dlugoscNazwy + dlugoscDodatkowych + dlugoscKomentarza;
    if (nastepny > koniec) throw new BladZip("ARKUSZ_ZIP");
    if (u16(o + 34) !== 0) throw new BladZip("ARKUSZ_ZIP"); // wpis na innym dysku
    const nazwa = nazwy.decode(bajty.subarray(o + 46, o + 46 + dlugoscNazwy));
    const klucz = kluczCzesci(nazwa);
    if (wpisy.has(klucz)) throw new BladZip("ARKUSZ_ZIP");
    wpisy.set(klucz, {
      nazwa,
      flagi: u16(o + 8),
      metoda: u16(o + 10),
      crc: u32(o + 16),
      skompresowany: u32(o + 20),
      rozmiar: u32(o + 24),
      przesuniecie: u32(o + 42),
    });
    o = nastepny;
  }
  return { bajty, wpisy };
}

// Wejście dla strumienia rozpakowującego idzie kawałkami tej wielkości, a nie jednym zapisem:
// przeglądarka może rozpakować jeden kawałek wejścia w całości, zanim odbiorca dostanie pierwszy
// bajt wyniku, więc przy jednym zapisie limit nie chroniłby pamięci przed bombą.
export const KAWALEK_WEJSCIA = 32 * 1024;

// Rozpakowanie surowego deflate z przerwaniem po przekroczeniu `budzet` bajtów. Zwraca bajty albo
// null przy przekroczeniu (strumień jest wtedy anulowany, a kolejne kawałki wejścia nie są
// zapisywane); uszkodzone dane to wyjątek BladZip. Zapis i odczyt idą równolegle, bo strumień
// nie przyjmie kolejnego kawałka, dopóki nikt nie odbiera wyniku. Przeglądarka bez formatu
// „deflate-raw” (brak strumienia albo konstruktor odrzuca format) to ARKUSZ_PRZEGLADARKA.
async function rozpakujDeflate(dane, budzet) {
  let strumien;
  try {
    strumien = new globalThis.DecompressionStream("deflate-raw");
  } catch {
    throw new BladZip("ARKUSZ_PRZEGLADARKA");
  }
  const pisarz = strumien.writable.getWriter();
  const czytnik = strumien.readable.getReader();
  let przerwano = false;
  const zapis = (async () => {
    for (let o = 0; o < dane.length && !przerwano; o += KAWALEK_WEJSCIA) await pisarz.write(dane.subarray(o, o + KAWALEK_WEJSCIA));
    if (!przerwano) await pisarz.close();
  })().catch(() => {});
  const kawalki = [];
  let dlugosc = 0;
  try {
    for (;;) {
      const { done, value } = await czytnik.read();
      if (done) break;
      dlugosc += value.length;
      if (dlugosc > budzet) {
        przerwano = true;
        await czytnik.cancel().catch(() => {});
        await pisarz.abort().catch(() => {});
        await zapis;
        return null;
      }
      kawalki.push(value);
    }
  } catch {
    przerwano = true;
    await zapis;
    throw new BladZip("ARKUSZ_ZIP");
  }
  await zapis;
  const wynik = new Uint8Array(dlugosc);
  let przesuniecie = 0;
  for (const k of kawalki) {
    wynik.set(k, przesuniecie);
    przesuniecie += k.length;
  }
  return wynik;
}

// Treść jednej części. `stan.razem` to liczba bajtów rozpakowanych dotąd w tym pliku.
// Wyjątki BladZip: ARKUSZ_ZIP, ARKUSZ_PRZEGLADARKA, OGOLNY_ZA_DUZY.
export async function wczytajCzesc(zip, wpis, stan, { czesc = LIMIT_CZESCI, razem = LIMIT_RAZEM } = {}) {
  const { bajty } = zip;
  const dv = new DataView(bajty.buffer, bajty.byteOffset, bajty.byteLength);
  const { flagi, metoda, skompresowany, rozmiar, przesuniecie } = wpis;
  if (flagi & 0x41) throw new BladZip("ARKUSZ_ZIP"); // szyfrowanie
  if (metoda !== 0 && metoda !== 8) throw new BladZip("ARKUSZ_ZIP");
  if (skompresowany === 0xffffffff || rozmiar === 0xffffffff || przesuniecie === 0xffffffff) throw new BladZip("ARKUSZ_ZIP"); // ZIP64
  if (rozmiar > czesc) throw new BladZip("OGOLNY_ZA_DUZY");
  if (przesuniecie + 30 > bajty.length || dv.getUint32(przesuniecie, true) !== 0x04034b50) throw new BladZip("ARKUSZ_ZIP");
  const poczatek = przesuniecie + 30 + dv.getUint16(przesuniecie + 26, true) + dv.getUint16(przesuniecie + 28, true);
  if (poczatek + skompresowany > bajty.length) throw new BladZip("ARKUSZ_ZIP");
  const dane = bajty.subarray(poczatek, poczatek + skompresowany);
  const budzet = Math.min(czesc, razem - stan.razem);

  let tresc;
  if (metoda === 0) {
    if (skompresowany !== rozmiar) throw new BladZip("ARKUSZ_ZIP");
    if (rozmiar > budzet) throw new BladZip("OGOLNY_ZA_DUZY");
    tresc = new Uint8Array(dane);
  } else {
    tresc = await rozpakujDeflate(dane, budzet);
    if (tresc === null) throw new BladZip("OGOLNY_ZA_DUZY");
  }
  if (tresc.length !== rozmiar || crc32(tresc) !== wpis.crc) throw new BladZip("ARKUSZ_ZIP");
  stan.razem += tresc.length;
  return tresc;
}
