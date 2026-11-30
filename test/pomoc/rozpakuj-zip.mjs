// Rozpakowanie ZIP-a w całości do skanu repozytorium (test/repo.test.mjs). W odróżnieniu od
// czytnik-zip.mjs (który sprawdza ścisłą budowę ZIP-a z zip.js) przyjmuje pliki zapisane przez
// programy: deskryptor danych, pola dodatkowe, komentarze, dowolną kolejność wpisów. Zwraca
// wszystkie wpisy z nazwami, polami dodatkowymi i komentarzami (centralnymi i lokalnymi) oraz
// położeniem każdego wpisu w pliku (ukladZip sprawdza, że nic nie leży poza wpisami), a każdy plik,
// którego nie da się rozpakować (zły rekord końca, ZIP64, szyfrowanie, inna metoda niż 0 i 8, zła
// suma CRC, rozmiar, przekroczony limit rozpakowania), kończy się wyjątkiem. To osobna implementacja, niezależna
// od czytnika w app/lib, żeby sprawdzenie plików nie zależało od kodu, który nimi testujemy.

import { inflateRawSync } from "node:zlib";
import { crcBitowo } from "./czytnik-zip.mjs";

const LIMIT_WPISU = 64 * 1024 * 1024;

export function rozpakujZip(zip) {
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const u16 = (o) => dv.getUint16(o, true);
  const u32 = (o) => dv.getUint32(o, true);
  let koniec = -1;
  for (let o = zip.length - 22; o >= Math.max(0, zip.length - 22 - 0xffff); o--) {
    if (u32(o) === 0x06054b50 && o + 22 + u16(o + 20) === zip.length) {
      koniec = o;
      break;
    }
  }
  if (koniec < 0) throw new Error("brak rekordu końca ZIP-a");
  if (u16(koniec + 4) !== 0 || u16(koniec + 6) !== 0) throw new Error("ZIP wielodyskowy");
  const liczba = u16(koniec + 10);
  if (liczba === 0xffff || u32(koniec + 12) === 0xffffffff || u32(koniec + 16) === 0xffffffff) throw new Error("ZIP64 nie jest obsługiwany");
  if (u16(koniec + 8) !== liczba) throw new Error("różna liczba wpisów w rekordzie końca");
  const poczatekKatalogu = u32(koniec + 16);
  if (poczatekKatalogu + u32(koniec + 12) > koniec) throw new Error("katalog centralny poza plikiem");

  const dekoduj = (bajty) => new TextDecoder("utf-8").decode(bajty);
  const wpisy = [];
  let o = poczatekKatalogu;
  for (let i = 0; i < liczba; i++) {
    if (o + 46 > koniec || u32(o) !== 0x02014b50) throw new Error(`zły wpis katalogu centralnego (${i + 1})`);
    const flagi = u16(o + 8);
    const metoda = u16(o + 10);
    const crc = u32(o + 16);
    const skompresowany = u32(o + 20);
    const rozmiar = u32(o + 24);
    const dlugoscNazwy = u16(o + 28);
    const dlugoscDodatkowych = u16(o + 30);
    const dlugoscKomentarza = u16(o + 32);
    const przesuniecie = u32(o + 42);
    if (skompresowany === 0xffffffff || rozmiar === 0xffffffff || przesuniecie === 0xffffffff) throw new Error(`wpis ${i + 1}: ZIP64 nie jest obsługiwany`);
    if (u16(o + 34) !== 0) throw new Error(`wpis ${i + 1}: ZIP wielodyskowy`);
    const nazwaBajty = new Uint8Array(zip.subarray(o + 46, o + 46 + dlugoscNazwy));
    const nazwa = dekoduj(nazwaBajty);
    const dodatkowe = zip.subarray(o + 46 + dlugoscNazwy, o + 46 + dlugoscNazwy + dlugoscDodatkowych);
    const komentarz = zip.subarray(o + 46 + dlugoscNazwy + dlugoscDodatkowych, o + 46 + dlugoscNazwy + dlugoscDodatkowych + dlugoscKomentarza);
    o += 46 + dlugoscNazwy + dlugoscDodatkowych + dlugoscKomentarza;

    if (flagi & 1) throw new Error(`wpis ${i + 1}: zaszyfrowany`);
    if (przesuniecie + 30 > poczatekKatalogu || u32(przesuniecie) !== 0x04034b50) throw new Error(`wpis ${i + 1}: zły nagłówek lokalny`);
    const dlugoscNazwyLokalnej = u16(przesuniecie + 26);
    const dlugoscDodatkowychLokalnych = u16(przesuniecie + 28);
    const start = przesuniecie + 30 + dlugoscNazwyLokalnej + dlugoscDodatkowychLokalnych;
    if (start + skompresowany > poczatekKatalogu) throw new Error(`wpis ${i + 1}: dane poza plikiem`);
    const nazwaLokalna = zip.subarray(przesuniecie + 30, przesuniecie + 30 + dlugoscNazwyLokalnej);
    const dodatkoweLokalne = zip.subarray(przesuniecie + 30 + dlugoscNazwyLokalnej, start);
    // Koniec wpisu: po danych, a przy deskryptorze danych (bit 3) po nim. Deskryptor ma sygnaturę albo nie,
    // a rozmiary po 4 bajty albo po 8 (pole ZIP64); musi się zgadzać z katalogiem. Inne bajty po danych
    // nie są deskryptorem i wychodzą w ukladZip jako bajty poza wpisami.
    let koniecWpisu = start + skompresowany;
    if (flagi & 8) {
      let q = koniecWpisu;
      if (q + 4 <= poczatekKatalogu && u32(q) === 0x08074b50) q += 4;
      if (q + 12 <= poczatekKatalogu && u32(q) === crc) {
        if (u32(q + 4) === skompresowany && u32(q + 8) === rozmiar) koniecWpisu = q + 12;
        else if (q + 20 <= poczatekKatalogu && dv.getBigUint64(q + 4, true) === BigInt(skompresowany) && dv.getBigUint64(q + 12, true) === BigInt(rozmiar)) koniecWpisu = q + 20;
      }
    }
    const spakowane = zip.subarray(start, start + skompresowany);
    let bajty;
    if (metoda === 0) {
      bajty = new Uint8Array(spakowane);
    } else if (metoda === 8) {
      let wynik;
      try {
        wynik = inflateRawSync(spakowane, { info: true, maxOutputLength: LIMIT_WPISU });
      } catch {
        throw new Error(`wpis ${i + 1}: nie da się rozpakować`);
      }
      // Strumień ma zużyć wszystkie bajty danych wpisu: tekst doklejony za jego końcem czyta program
      // rozpakowujący po cichu pomijając, a w pliku zostaje.
      if (wynik.engine.bytesWritten !== spakowane.length) throw new Error(`wpis ${i + 1}: bajty za końcem strumienia deflate`);
      bajty = new Uint8Array(wynik.buffer);
    } else {
      throw new Error(`wpis ${i + 1}: metoda ${metoda}`);
    }
    if (metoda === 0 && skompresowany !== rozmiar) throw new Error(`wpis ${i + 1}: rozmiar danych inny niż po rozpakowaniu`);
    if (bajty.length !== rozmiar) throw new Error(`wpis ${i + 1}: rozmiar po rozpakowaniu inny niż w katalogu`);
    if (crcBitowo(bajty) !== crc) throw new Error(`wpis ${i + 1}: zła suma CRC`);
    wpisy.push({
      nazwa, nazwaBajty, bajty, dodatkowe: new Uint8Array(dodatkowe), komentarz: new Uint8Array(komentarz),
      nazwaLokalna: new Uint8Array(nazwaLokalna), dodatkoweLokalne: new Uint8Array(dodatkoweLokalne),
      poczatek: przesuniecie, koniec: koniecWpisu,
    });
  }
  if (o > koniec) throw new Error("katalog centralny wychodzi poza rekord końca");
  return { wpisy, komentarzZip: new Uint8Array(zip.subarray(koniec + 22)), poczatekKatalogu, koniecKatalogu: o, poczatekRekorduKonca: koniec };
}

// Układ wpisów w pliku: wpisy (nagłówek lokalny, dane, deskryptor) mają leżeć bez luk od przesunięcia 0
// do początku katalogu centralnego, a katalog centralny ma się kończyć na rekordzie końca. Bajty poza
// wpisami (przed pierwszym, między wpisami, między ostatnim wpisem a katalogiem, między katalogiem
// a rekordem końca) i wpisy nakładające się na siebie to ukryta treść, której nie widzi odczyt
// przez katalog. Zwraca opisy bez nazw i bez treści; pusta lista, gdy układ jest zwarty.
export function ukladZip({ wpisy, poczatekKatalogu, koniecKatalogu, poczatekRekorduKonca }) {
  const problemy = [];
  let pozycja = 0;
  [...wpisy].sort((a, b) => a.poczatek - b.poczatek).forEach((w, i) => {
    if (w.poczatek > pozycja) problemy.push(i === 0 ? "bajty przed pierwszym wpisem" : "bajty między wpisami");
    else if (w.poczatek < pozycja) problemy.push("wpisy nakładają się na siebie");
    pozycja = Math.max(pozycja, w.koniec);
  });
  if (pozycja < poczatekKatalogu) problemy.push(wpisy.length === 0 ? "bajty przed katalogiem centralnym" : "bajty między ostatnim wpisem a katalogiem centralnym");
  if (koniecKatalogu < poczatekRekorduKonca) problemy.push("bajty między katalogiem centralnym a rekordem końca");
  return [...new Set(problemy)];
}
