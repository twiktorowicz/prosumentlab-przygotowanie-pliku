// Testy generatora (narzedzia/generator.mjs) dla układów trybu ogólnego: `pge-ebok`,
// `elicznik-dane`, plik „nieznanego operatora” (tabela z wierszami opisu i sumą) oraz nowe opcje
// układu `enea-portal`. Generator jest jedynym źródłem danych testowych, więc tu sprawdzamy
// postać plików, którą potem czytają testy trybu ogólnego: nagłówki, separatory, kodowania,
// zapis wartości i doby zmiany czasu. Oczekiwania liczone niezależnie od kodu narzędzia.
// Ciągi 8 i więcej cyfr nie stoją w tym pliku: powstają w generatorze albo z krótszych części.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  generujElicznikDane,
  generujPgeEbok,
  generujTabele,
  kodujTekst,
  nazwaPlikuPge,
  PPE_FIKCYJNE,
  tekstTabeli,
  ukladEneaPortal,
  ukladNieznany,
} from "../narzedzia/generator.mjs";

const KORZEN = fileURLToPath(new URL("..", import.meta.url));
const utf8 = (bajty) => new TextDecoder("utf-8", { fatal: true }).decode(bajty);
// Dzień w zapisie RRRRMMDD, budowany z postaci RRRR-MM-DD (ciągi 8 cyfr nie stoją w źródle).
const zwarta = (dzien) => dzien.replaceAll("-", "");
const linie = (tekst, koniec = "\r\n") => tekst.split(koniec).slice(0, -1);

test("pge-ebok: nagłówek, CRLF, bez średnika po H24, trzy kierunki na dobę, 24 kolumny także 25.10.2026", () => {
  const p = generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" });
  const l = linie(p.tekst);
  const h = Array.from({ length: 24 }, (_, i) => `H${String(i + 1).padStart(2, "0")}`);
  assert.equal(l[0], ["KodPP", "DataOdczytu", "Kierunek", ...h].join(";"));
  assert.equal(l.length, 1 + 31 * 3, "31 dób po trzy wiersze");
  assert.ok(p.tekst.endsWith("\r\n"));
  assert.ok(l.every((x) => !x.endsWith(";")), "bez średnika na końcu wiersza");
  const dzien = l.filter((x) => x.split(";")[1] === zwarta("2026-10-25"));
  assert.equal(dzien.length, 3);
  assert.ok(dzien.every((x) => x.split(";").length === 27), "doba 25-godzinna też ma 24 kolumny godzin");
  assert.deepEqual(dzien.map((x) => x.split(";")[2]), ["En. czynna pobrana", "En. czynna oddana", "En. czynna zbilansowana"]);
});

test("pge-ebok: seria zbilansowana ma same zera, wartości bez zera wiodącego, kod punktu to fikcyjne PPE", () => {
  const p = generujPgeEbok({ od: "2026-10-01", do: "2026-10-05" });
  const wiersze = linie(p.tekst).slice(1).map((x) => x.split(";"));
  const zbil = wiersze.filter((w) => w[2].endsWith("zbilansowana"));
  assert.ok(zbil.every((w) => w.slice(3).every((v) => v === "0")));
  const pozostale = wiersze.filter((w) => !w[2].endsWith("zbilansowana")).flatMap((w) => w.slice(3)).filter((v) => v !== "0");
  assert.ok(pozostale.length > 0);
  assert.ok(pozostale.every((v) => /^(?:\d+)?,\d{3}$/.test(v) && !v.startsWith("0,")), "bez zera wiodącego");
  assert.ok(wiersze.every((w) => w[0] === PPE_FIKCYJNE[0]));
});

test("pge-ebok: średnik na końcu każdego wiersza, kody punktu, zapis wykładniczy i stara postać", () => {
  const z = generujPgeEbok({ od: "2026-10-01", do: "2026-10-04", srednikNaKoncu: true });
  assert.ok(linie(z.tekst).every((x) => x.endsWith(";") && x.split(";").length === 28));

  const dwa = generujPgeEbok({ od: "2026-10-01", do: "2026-10-10", kody: PPE_FIKCYJNE });
  const kody = new Set(linie(dwa.tekst).slice(1).map((x) => x.split(";")[0]));
  assert.deepEqual([...kody].sort(), [...PPE_FIKCYJNE].sort());

  const wykl = generujPgeEbok({ od: "2026-10-01", do: "2026-10-02", kodZapis: "wykladniczy" });
  assert.ok(linie(wykl.tekst).slice(1).every((x) => /^5,9E\+17;/.test(x)));

  const stary = generujPgeEbok({ od: "2026-10-01", do: "2026-10-02", kodZapis: "stary" });
  assert.ok(linie(stary.tekst).slice(1).every((x) => /^PL[A-Z0-9]{8,};/.test(x)));
});

test("pge-ebok: zera, wybór kierunków, brak dnia, powtórzony dzień, dodatkowa kolumna, nieznany kierunek", () => {
  const zera = generujPgeEbok({ od: "2026-10-01", do: "2026-10-03", wartosci: "zera" });
  assert.ok(linie(zera.tekst).slice(1).every((x) => x.split(";").slice(3).every((v) => v === "0")));

  const dwaKierunki = generujPgeEbok({ od: "2026-10-01", do: "2026-10-03", kierunki: ["pobrana", "oddana"] });
  assert.equal(linie(dwaKierunki.tekst).length, 1 + 3 * 2);
  const tylkoZbil = generujPgeEbok({ od: "2026-10-01", do: "2026-10-03", kierunki: ["zbilansowana"] });
  assert.ok(linie(tylkoZbil.tekst).slice(1).every((x) => x.split(";")[2] === "En. czynna zbilansowana"));

  const bez = generujPgeEbok({ od: "2026-10-01", do: "2026-10-03", bezWierszy: [{ dzien: "2026-10-02", kierunek: "oddana" }] });
  assert.equal(linie(bez.tekst).length, 1 + 3 * 3 - 1);
  assert.ok(!linie(bez.tekst).some((x) => x.includes(`;${zwarta("2026-10-02")};En. czynna oddana;`)));

  const powt = generujPgeEbok({ od: "2026-10-01", do: "2026-10-02", powtorz: [{ dzien: "2026-10-01", kierunek: "pobrana", podmien: { H05: "9,5" } }] });
  const wp = linie(powt.tekst).filter((x) => x.includes(`;${zwarta("2026-10-01")};En. czynna pobrana;`));
  assert.equal(wp.length, 2);
  assert.equal(wp[1].split(";")[3 + 4], "9,5");
  assert.notEqual(wp[0].split(";")[3 + 4], "9,5");

  const h25 = generujPgeEbok({ od: "2026-10-01", do: "2026-10-02", dodatkowaKolumna: "H25" });
  assert.ok(linie(h25.tekst).every((x) => x.split(";").length === 28));
  assert.ok(linie(h25.tekst)[0].endsWith(";H24;H25"));

  const kier = generujPgeEbok({ od: "2026-10-01", do: "2026-10-02", kierunekNieznany: true });
  assert.ok(linie(kier.tekst).slice(1).some((x) => x.split(";")[2] === "En. bierna"));
});

test("pge-ebok: nazwa pliku z numerem punktu poboru (numeru nie ma w danych narzędzia)", () => {
  const nazwa = nazwaPlikuPge();
  assert.ok(nazwa.includes(PPE_FIKCYJNE[0]));
  assert.match(nazwa, /\.csv$/);
});

test("elicznik-dane: nagłówek, kolumna techniczna, godziny 1–24, doba 25-godzinna, 745 godzin na serię", () => {
  const p = generujElicznikDane({ od: "2026-10-01", do: "2026-10-31" });
  const l = linie(p.tekst, "\n");
  assert.equal(l[0], "Data;Strefa;Wartość;Rodzaj;Status;");
  assert.equal(l.length, 1 + 2 * 745);
  assert.ok(l.every((x) => x.endsWith(";")), "średnik na końcu każdego wiersza");
  const pobrane = l.slice(1).filter((x) => x.split(";")[3] === "pobrana po zbilansowaniu [kWh]");
  const oddane = l.slice(1).filter((x) => x.split(";")[3] === "oddana po zbilansowaniu [kWh]");
  assert.equal(pobrane.length, 745);
  assert.equal(oddane.length, 745);
  const doba = pobrane.map((x) => x.split(";")[0]).filter((d) => d.startsWith("2026-10-25 "));
  assert.deepEqual(doba.slice(0, 5), ["2026-10-25 1:00", "2026-10-25 2:00", "2026-10-25 3:00", "2026-10-25 3:00", "2026-10-25 4:00"]);
  assert.equal(doba.length, 25);
  assert.equal(doba.at(-1), "2026-10-25 24:00", "24:00 kończy ostatnią godzinę tej samej doby");
  assert.ok(pobrane[0].startsWith("2026-10-01 1:00;"));
});

test("elicznik-dane: G11 daje stałą strefę, wariant GG:MM, godziny w kolejności czasu, UTF-8 z BOM", () => {
  const p = generujElicznikDane({ od: "2026-10-01", do: "2026-10-01", taryfa: "G11", godzinaDwie: true, kolejnosc: "czas", kodowanie: "utf-8-bom", koniecLinii: "\r\n" });
  assert.deepEqual([...p.bajty.slice(0, 3)], [0xef, 0xbb, 0xbf]);
  const l = linie(utf8(p.bajty.slice(3)));
  assert.equal(l.length, 1 + 2 * 24);
  assert.ok(l.slice(1).every((x) => x.split(";")[1] === "Cała doba"));
  assert.ok(l[1].startsWith("2026-10-01 01:00;") && l[2].startsWith("2026-10-01 01:00;"), "pobrana i oddana tej samej godziny obok siebie");
});

test("elicznik-dane z oznaczeniami T: G11 samo T1, G13 trzy oznaczenia, G12 dwa; domyślnie nazwy stref bez zmian", () => {
  const strefy = (opcje) => new Set(generujElicznikDane({ od: "2026-11-02", do: "2026-11-08", ...opcje }).tekst.split("\n").slice(1, -1).map((l) => l.split(";")[1]));
  assert.deepEqual([...strefy({ taryfa: "G11", oznaczenia: "T" })], ["T1"]);
  assert.deepEqual([...strefy({ taryfa: "G13", oznaczenia: "T" })].sort(), ["T1", "T2", "T3"]);
  assert.deepEqual([...strefy({ taryfa: "G12", oznaczenia: "T" })].sort(), ["T1", "T2"]);
  assert.deepEqual([...strefy({ taryfa: "G13" })].sort(), ["Reszta dnia", "Szczyt popołudniowy", "Szczyt przedpołudniowy"]);
  const nazwy = generujElicznikDane({ od: "2026-11-02", do: "2026-11-08" });
  const t = generujElicznikDane({ od: "2026-11-02", do: "2026-11-08", oznaczenia: "T" });
  assert.equal(t.tekst.replace(/;T[123];/g, ";x;"), nazwy.tekst.replace(/;(Reszta dnia|Szczyt przedpołudniowy|Szczyt popołudniowy);/g, ";x;"), "poza strefą plik jest ten sam");
  assert.throws(() => generujElicznikDane({ taryfa: "G12" }), /G12 tylko z oznaczeniami T/);
  assert.throws(() => generujElicznikDane({ oznaczenia: "inne" }), /oznaczenia/);
});

test("elicznik-dane w postaci surowej: nagłówek ze spacjami, status ` licznik`, średnik i spacja na końcu wiersza, LF, bez BOM, ostatnia linia to sama spacja", () => {
  const p = generujElicznikDane({ od: "2025-12-01", do: "2025-12-01", taryfa: "G13", oznaczenia: "T", postac: "surowa" });
  assert.equal(p.bajty[0] === 0xef && p.bajty[1] === 0xbb, false, "bez BOM");
  assert.equal(p.tekst.includes("\r"), false, "końce linii LF");
  const l = p.tekst.split("\n");
  assert.equal(l.length, 1 + 2 * 24 + 1);
  assert.equal(l[0], "Data; Strefa; Wartość ;Rodzaj;Status;");
  assert.equal(l.at(-1), " ", "ostatnia linia pliku to sama spacja, bez końca linii po niej");
  const wiersze = l.slice(1, -1);
  for (const w of wiersze) assert.match(w, /^2025-12-01 \d{1,2}:00;T[123];\d,\d{3};(pobrana|oddana) po zbilansowaniu \[kWh\]; licznik; $/);
  assert.match(wiersze[0], /^2025-12-01 1:00;T3;\d,\d{3};pobrana po zbilansowaniu \[kWh\]; licznik; $/);
  // Domyślna postać uproszczona bez zmian.
  assert.equal(generujElicznikDane({ od: "2025-12-01", do: "2025-12-01" }).tekst.split("\n")[0], "Data;Strefa;Wartość;Rodzaj;Status;");
  assert.throws(() => generujElicznikDane({ postac: "inna" }), /postac/);
});

test("tabela: wiersze opisu nad tabelą, suma pod nią, separator, cudzysłowy tylko tam, gdzie trzeba", () => {
  const t = tekstTabeli({
    opis: [["Raport", "godzinowy"], ["Okres"]],
    naglowki: ["Data", "Wartość"],
    wiersze: [["2026-10-01", "1,5"], ["2026-10-02", "2"]],
    suma: ["Suma", "3,5"],
    separator: ",",
    koniecLinii: "\n",
  });
  assert.equal(t, 'Raport,godzinowy\nOkres\nData,Wartość\n2026-10-01,"1,5"\n2026-10-02,2\nSuma,"3,5"\n');
  const tab = tekstTabeli({ naglowki: ["a", "b"], wiersze: [["1", "2"]], separator: "\t", koniecLinii: "\n" });
  assert.equal(tab, "a\tb\n1\t2\n");
  const koncowy = tekstTabeli({ naglowki: ["a", "b"], wiersze: [["1", "2"]], koncowySeparator: "dane", koniecLinii: "\n" });
  assert.equal(koncowy, "a;b\n1;2;\n");
  const cudz = tekstTabeli({ naglowki: ["a"], wiersze: [['x;"y']], koniecLinii: "\n" });
  assert.equal(cudz, 'a\n"x;""y"\n');
});

test("kodowania: Windows-1250 (ś to 9C), ISO-8859-2 (ś to B6), UTF-16 z BOM", () => {
  assert.deepEqual([...kodujTekst("ś", "windows-1250")], [0x9c]);
  assert.deepEqual([...kodujTekst("ś", "iso-8859-2")], [0xb6]);
  assert.deepEqual([...kodujTekst("Ś", "windows-1250")], [0x8c]);
  assert.deepEqual([...kodujTekst("ab", "utf-16")], [0xff, 0xfe, 0x61, 0, 0x62, 0]);
  const wszystkie = "ąćęłńóśźżĄĆĘŁŃÓŚŹŻ";
  assert.equal(new TextDecoder("windows-1250").decode(kodujTekst(wszystkie, "windows-1250")), wszystkie);
  assert.equal(new TextDecoder("iso-8859-2").decode(kodujTekst(wszystkie, "iso-8859-2")), wszystkie);
});

test("plik nieznanego operatora: kolumnowy, osobna godzina i strefa, długi, doba w wierszu", () => {
  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  assert.deepEqual(k.naglowki, ["Data i godzina", "Pobór [kWh]", "Oddanie [kWh]"]);
  assert.equal(k.wiersze.length, 48);
  assert.match(k.wiersze[0][0], /^2026-10-01 01:00$/);
  assert.match(k.wiersze[0][1], /^\d+,\d{3}$/);

  const osobno = ukladNieznany({ od: "2026-10-01", do: "2026-10-01", osobnaGodzina: true, strefa: true });
  assert.deepEqual(osobno.naglowki, ["Data", "Godzina", "Pobór [kWh]", "Oddanie [kWh]", "Strefa"]);
  assert.deepEqual(osobno.wiersze[0].slice(0, 2), ["2026-10-01", "01:00"]);

  const dlugi = ukladNieznany({ od: "2026-10-01", do: "2026-10-01", postac: "dlugi" });
  assert.deepEqual(dlugi.naglowki, ["Data i godzina", "Rodzaj energii", "Wartość [kWh]"]);
  assert.equal(dlugi.wiersze.length, 48);
  assert.deepEqual([...new Set(dlugi.wiersze.map((w) => w[1]))].sort(), ["Energia oddana", "Energia pobrana"]);

  const doba = ukladNieznany({ od: "2026-10-01", do: "2026-10-03", postac: "doba" });
  assert.equal(doba.naglowki.length, 25);
  assert.equal(doba.naglowki[1], "H01");
  assert.equal(doba.wiersze.length, 3);
  assert.ok(doba.wiersze.every((w) => w.length === 25));

  const nazwy = ukladNieznany({ od: "2026-10-01", do: "2026-10-01", naglowki: { pobor: "A+", oddanie: "A-" }, dodatkowe: [{ nazwa: "Moc bierna [kvar]", wartosc: () => "1,5" }] });
  assert.deepEqual(nazwy.naglowki, ["Data i godzina", "A+", "A-", "Moc bierna [kvar]"]);
});

test("generujTabele: bajty w wybranym kodowaniu i z wybranym końcem linii", () => {
  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-01", naglowki: { pobor: "Pobór" } });
  const bajty = generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze, kodowanie: "windows-1250", koniecLinii: "\r\n" });
  const tekst = new TextDecoder("windows-1250").decode(bajty);
  assert.ok(tekst.startsWith("Data i godzina;Pobór;Oddanie [kWh]\r\n"));
  assert.ok(bajty.includes(0xf3), "ó w Windows-1250 to F3");
});

test("enea-portal: dwa wiersze opisu z różnymi numerami, dane co 15 minut, limit godzin, brak oddania w części godzin", () => {
  const u = ukladEneaPortal({ od: "2026-10-01", do: "2026-10-01", ppe: PPE_FIKCYJNE[0], ppe2: PPE_FIKCYJNE[1] });
  assert.ok(u.csv.some((w) => w[2] === PPE_FIKCYJNE[0]));
  assert.ok(u.csv.some((w) => w[2] === PPE_FIKCYJNE[1]));

  const kwadranse = ukladEneaPortal({ od: "2026-10-01", do: "2026-10-01", krokMinut: 15 });
  const dane = kwadranse.csv.filter((w) => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:00$/.test(w[0]));
  assert.equal(dane.length, 96);
  assert.equal(dane[0][0], "2026-10-01 00:15:00");
  assert.equal(dane[3][0], "2026-10-01 01:00:00");

  const dziesiec = ukladEneaPortal({ od: "2026-10-01", do: "2026-10-31", godzin: 10 });
  assert.equal(dziesiec.csv.filter((w) => /^\d{4}-/.test(w[0])).length, 10);

  const bez = ukladEneaPortal({ od: "2026-10-01", do: "2026-10-01", bezOddania: (i) => i % 2 === 1 });
  const wiersze = bez.csv.filter((w) => /^\d{4}-/.test(w[0]));
  assert.equal(wiersze[1][2], "");
  assert.notEqual(wiersze[0][2], "");
  const arkusz = bez.skoroszyt.arkusze[0].wiersze.filter((w) => w.komorki[0]?.tekst?.startsWith("2026-"));
  assert.equal(arkusz[1].komorki.length, 2, "w arkuszu komórki bez wartości nie istnieją");
});

test("wiersz poleceń: --uklad pge-ebok, elicznik-dane i nieznany zapisują ten sam plik co funkcja", () => {
  const katalog = mkdtempSync(join(tmpdir(), "generator-uklady-"));
  const generator = join(KORZEN, "narzedzia", "generator.mjs");
  const uruchom = (argumenty) => {
    const plik = join(katalog, "wynik.csv");
    execFileSync(process.execPath, [generator, ...argumenty, "--wyjscie", plik]);
    return readFileSync(plik);
  };
  try {
    const pge = uruchom(["--uklad", "pge-ebok", "--od", "2026-10-01", "--do", "2026-10-05", "--kody", "2", "--wartosci", "zera"]);
    assert.deepEqual(pge, Buffer.from(generujPgeEbok({ od: "2026-10-01", do: "2026-10-05", kody: PPE_FIKCYJNE, wartosci: "zera" }).bajty));
    const dane = uruchom(["--uklad", "elicznik-dane", "--od", "2026-10-01", "--do", "2026-10-02", "--taryfa", "G11"]);
    assert.deepEqual(dane, Buffer.from(generujElicznikDane({ od: "2026-10-01", do: "2026-10-02", taryfa: "G11" }).bajty));
    const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-02", postac: "dlugi" });
    const nieznany = uruchom(["--uklad", "nieznany", "--postac", "dlugi", "--od", "2026-10-01", "--do", "2026-10-02"]);
    assert.deepEqual(nieznany, Buffer.from(generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze })));
    const pomoc = execFileSync(process.execPath, [generator, "--help"], { encoding: "utf8" });
    assert.match(pomoc, /pge-ebok/);
    assert.match(pomoc, /elicznik-dane/);
    assert.throws(() => execFileSync(process.execPath, [generator, "--uklad", "pge-ebok", "--kody", "3"], { stdio: "pipe" }), /status 2|Command failed/);
    assert.throws(() => execFileSync(process.execPath, [generator, "--uklad", "nieznany", "--postac", "wymyslona"], { stdio: "pipe" }), /status 2|Command failed/);
  } finally {
    rmSync(katalog, { recursive: true, force: true });
  }
});
