// Komentarz klienta (app/lib/komentarz.js): normalizacja, limit 1000 znaków, plik komentarz.txt.
// Komentarz w ZIP-ie, zgłoszenie z samym komentarzem i opis układu pliku sprawdzają
// test/zgloszenie-ogolny.test.mjs i test/odcisk.test.mjs.
//
// Test: N59 (1000 i 1001 znaków; CRLF, tabulator, U+200B, pięć pustych linii; sam odstęp).

import { test } from "node:test";
import assert from "node:assert/strict";

import { LIMIT_KOMENTARZA, LIMIT_PLIKU_KOMENTARZA, przygotujKomentarz } from "../app/lib/komentarz.js";

// Znaki sterujące i formatujące zapisane jako kody, żeby nie stały w źródle testu.
const ZNAK = (kod) => String.fromCharCode(kod);
const ZWSP = ZNAK(0x200b); // spacja o zerowej szerokości (Cf)
const RLO = ZNAK(0x202e); // zmiana kierunku pisma (Cf)
const LS = ZNAK(0x2028); // separator linii (Zl)
const PS = ZNAK(0x2029); // separator akapitu (Zp)
const BOM = ZNAK(0xfeff);
const tekstZBajtow = (bajty) => new TextDecoder("utf-8", { fatal: true }).decode(bajty);

test("N59: 1000 znaków jest przyjęte, 1001 to komentarz_za_dlugi i brak pliku", () => {
  const ok = przygotujKomentarz("a".repeat(1000));
  assert.deepEqual([ok.blad, ok.dlugosc, ok.tekst.length], [null, 1000, 1000]);
  assert.equal(ok.bajty.length, 1001, "1000 znaków i LF na końcu");
  const za_dlugi = przygotujKomentarz("a".repeat(1001));
  assert.deepEqual([za_dlugi.blad, za_dlugi.bajty, za_dlugi.dlugosc], ["komentarz_za_dlugi", null, 1001]);
  assert.equal(LIMIT_KOMENTARZA, 1000);
});

test("N59: limit liczy punkty kodowe po normalizacji, nie jednostki UTF-16 ani bajty", () => {
  const emoji = String.fromCodePoint(0x1f600);
  const ok = przygotujKomentarz(emoji.repeat(1000));
  assert.equal(ok.blad, null, "1000 znaków czteroznakowych w UTF-8 i dwuznakowych w UTF-16");
  assert.equal(ok.bajty.length, 4001);
  assert.ok(ok.bajty.length <= LIMIT_PLIKU_KOMENTARZA, "plik mieści się w 4096 bajtach także przy samych znakach czterobajtowych");
  assert.equal(przygotujKomentarz(emoji.repeat(1001)).blad, "komentarz_za_dlugi");
  // Znaki usuwane przy normalizacji nie liczą się do limitu: 1000 liter i tysiąc U+200B to 1000 znaków.
  assert.equal(przygotujKomentarz(`${"a".repeat(1000)}${ZWSP.repeat(1000)}`).blad, null);
  // Odstępy na końcach też nie: 1000 liter z odstępami wokół.
  assert.equal(przygotujKomentarz(`   ${"a".repeat(1000)}   `).blad, null);
});

test("N59: CRLF i CR na LF, tabulator na spację, U+200B i inne formatujące usunięte, U+2028 i U+2029 na LF", () => {
  assert.equal(przygotujKomentarz("a\r\nb\rc\nd").tekst, "a\nb\nc\nd");
  assert.equal(przygotujKomentarz("a\tb").tekst, "a b");
  assert.equal(przygotujKomentarz(`a${ZWSP}b${RLO}c${BOM}d`).tekst, "abcd");
  assert.equal(przygotujKomentarz(`a${LS}b${PS}c`).tekst, "a\nb\nc");
  assert.equal(przygotujKomentarz(`a${ZNAK(0)}b${ZNAK(7)}c${ZNAK(0x7f)}d${ZNAK(0x85)}e`).tekst, "abcde", "pozostałe znaki sterujące usunięte");
  assert.equal(przygotujKomentarz("Zażółć gęślą jaźń").tekst, "Zażółć gęślą jaźń", "polskie litery bez zmian");
});

test("N59: pięć pustych linii daje najwyżej dwa LF z rzędu; odstępy na początku i końcu przycięte", () => {
  assert.equal(przygotujKomentarz("a\n\n\n\n\n\nb").tekst, "a\n\nb");
  assert.equal(przygotujKomentarz("a\r\n\r\n\r\n\r\n\r\n\r\nb").tekst, "a\n\nb");
  assert.equal(przygotujKomentarz("a\n\nb").tekst, "a\n\nb", "dwa LF zostają");
  assert.equal(przygotujKomentarz("  \n\n  Witam  \n\n  ").tekst, "Witam");
  assert.equal(przygotujKomentarz(`${ZWSP}\n${ZWSP}x\n\n\n`).tekst, "x", "po usunięciu znaków formatujących");
});

test("N59: sam odstęp albo pusty tekst to brak pliku, bez błędu", () => {
  for (const wejscie of ["", "   ", "\n\n\t \r\n", `${ZWSP}${LS}`, undefined, null]) {
    const w = przygotujKomentarz(wejscie);
    assert.deepEqual([w.bajty, w.blad, w.tekst, w.dlugosc], [null, null, "", 0], JSON.stringify(wejscie));
  }
});

test("komentarz.txt: UTF-8 bez BOM, LF na końcu, treść znormalizowana, odczyt w całości odtwarza tekst", () => {
  const w = przygotujKomentarz("  Zażółć\r\ngęślą jaźń  ");
  assert.equal(tekstZBajtow(w.bajty), "Zażółć\ngęślą jaźń\n");
  assert.notDeepEqual([...w.bajty.slice(0, 3)], [0xef, 0xbb, 0xbf], "bez BOM");
  assert.equal(w.bajty.at(-1), 0x0a);
  assert.doesNotMatch(tekstZBajtow(w.bajty), /\n\n$/);
  // Pozostały tylko LF jako znak sterujący i żadnych znaków formatujących.
  assert.doesNotMatch(tekstZBajtow(w.bajty), /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}](?<!\n)/u);
});

test("komentarz nie jest sprawdzany bezpiecznikiem: numer i adres e-mail w treści zostają bez zmian", () => {
  // Komentarz to wiadomość klienta, a nie dane do obliczeń (żadnej wartości z pliku, numeru czy adresu
  // nie usuwa ani nie blokuje).
  const tresc = ["Mój adres to jan", "@", "przyklad.pl, numer ", "123", "456", "7890"].join("");
  assert.equal(przygotujKomentarz(tresc).tekst, tresc);
  assert.equal(przygotujKomentarz(tresc).blad, null);
});
