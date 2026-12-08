// Higiena repozytorium: w plikach nie może być danych, które wyglądają na prawdziwe numery
// albo adresy e-mail. Jedyne dozwolone ciągi 12 i więcej cyfr to dwa fikcyjne numery PPE.
// Ciąg od 8 do 11 cyfr, przy którym nie stoi litera ani cyfra (numer klienta, PESEL, telefon),
// jest dozwolony tylko z listy wyjątków.
// Test przegląda wszystkie pliki w katalogu repozytorium poza .git, node_modules i proby/ (wyniki
// prób lokalnych, wykluczone z repozytorium), także nieśledzone, żeby złapać plik, zanim ktoś go
// doda do commita. Pliki tekstowe są czytane jako UTF-8, pliki binarne pomijane.
// Jedyny wyjątek od pomijania to arkusze XLSX zapisane przez programy w test/arkusze-programow/
// (wyjątek z zasady 1 w AGENTS.md): każdy taki plik jest rozpakowany w całości, także docProps/,
// a każda część i nagłówek ZIP-a (katalogowy i lokalny) przechodzą te same reguły co plik tekstowy
// (ciągi cyfr, adresy e-mail) oraz reguły opisane przy trafieniaXlsx (ścieżki dysku, pola osobowe w
// właściwościach dokumentu, nazwa użytkownika w fileSharing, komentarze, lista osób i historia zmian,
// części binarne, układ ZIP-a bez bajtów poza wpisami, nazwy lokalne równe katalogowym). Ciągi cyfr w
// danych technicznych programów są pomijane tylko w częściach XML i tylko w zamkniętej liście
// atrybutów (panose, identyfikatory w nawiasach klamrowych, wymiary z kropką dziesiętną, marginesy
// strony w elemencie pageMargins i kąt gradientu ang w elemencie lin); w nagłówkach ZIP-a tych
// wyjątków nie ma. Lista osób przechodzi tylko wtedy, gdy nie ma żadnej osoby (pusty element
// personList z Arkuszy Google). Plik .xlsx poza tym katalogiem, inny plik binarny w nim i plik,
// którego nie da się rozpakować, oblewają test.
// Trafienia podają tylko numer wpisu w ZIP-ie i rodzaj reguły, nigdy nazwę części ani treść.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { deflateRawSync } from "node:zlib";

import { generujEneaPortal, zapiszXlsx, PPE_FIKCYJNE } from "../narzedzia/generator.mjs";
import { rozpakujZip, ukladZip } from "./pomoc/rozpakuj-zip.mjs";
import { czesciZip, zbudujZip } from "./pomoc/zip-warianty.mjs";

const KORZEN = fileURLToPath(new URL("..", import.meta.url));
export const POMIJANE = new Set([".git", "node_modules", "proby"]);
const POMIJANE_PLIKI = new Set([".DS_Store"]);
const BINARNE = /\.(zip|woff2|png|ico)$/;
// Arkusz XLSX to ZIP: jego wnętrze sprawdza osobny skan niżej, nie odczyt jako tekst.
const XLSX = /\.xlsx$/i;
const czyBinarny = (sciezka) => BINARNE.test(sciezka) || XLSX.test(sciezka);

export const DOZWOLONE_PPE = new Set(["590000000000000010", "590000000000000021"]);
// nazwa@domena.pl: wzór adresu w tekście błędu przy polu adresu (app/teksty.js), nie adres.
// security@prosumentlab.pl: adres do zgłaszania luk, podany w SECURITY.md.
const DOZWOLONE_ADRESY = [/^raporty@prosumentlab\.pl$/, /^security@prosumentlab\.pl$/, /^nazwa@domena\.pl$/, /@example\.invalid$/];

// Wyjątki reguły 8–11 cyfr, każdy z osobna; ta sama lista jest w .gitleaks.toml.
export const DOZWOLONE_8_11 = new Map([
  ["10000001", "fikcyjny numer płatnika z generatora"],
  ["10000002", "drugi fikcyjny numer płatnika z generatora"],
  ["123456789", "standardowy ciąg kontrolny sumy CRC-32 w teście zip"],
]);
// Litera ani cyfra nie może stać tuż przed ciągiem ani tuż po nim, więc fragmenty skrótów
// szesnastkowych (cyfry między literami a–f) nie pasują.
export const CIAG_8_11 = /(?<![\p{L}\p{N}])\d{8,11}(?![\p{L}\p{N}])/gu;

function plikiRepo(katalog = KORZEN) {
  const wynik = [];
  for (const wpis of readdirSync(katalog, { withFileTypes: true })) {
    const sciezka = join(katalog, wpis.name);
    if (wpis.isDirectory()) {
      if (!POMIJANE.has(wpis.name)) wynik.push(...plikiRepo(sciezka));
    } else if (wpis.isFile() && !POMIJANE_PLIKI.has(wpis.name)) {
      wynik.push(sciezka);
    }
  }
  return wynik;
}

function wzgledna(sciezka) {
  return relative(KORZEN, sciezka).split(sep).join("/");
}

// Treść pliku do szukania numerów: null dla pliku binarnego, w pozostałych tekst z UTF-8
// (odczyt jako latin1 zamieniał bajty znaków typograficznych w litery, więc numer przed „””
// albo „–” przechodził). Skróty szesnastkowe zostają w treści, tak jak w skanie gitleaks:
// skrót z 12 cyframi pod rząd zapisuje się w częściach, a reguła 8–11 cyfr i tak nie trafia
// w cyfry skrótu, bo w skrócie przy każdym ciągu cyfr stoi litera a–f.
export function trescDoSkanu(sciezka, bajty) {
  if (czyBinarny(sciezka)) return null;
  return new TextDecoder("utf-8").decode(bajty);
}

// Ciąg 12 i więcej cyfr: ta sama reguła co ciag-12-cyfr w .gitleaks.toml, także wewnątrz skrótu
// szesnastkowego. Poza dwoma PPE pomijany jest tylko plik sum kontrolnych `app/SHA256SUMS`, i tylko
// ten jeden (plik o tej nazwie w innym katalogu jest skanowany): skróty SHA-256 plików z app/
// zmieniają się z każdą zmianą i mogą mieć dowolny ciąg cyfr. Gitleaks pomija go w tej regule tak
// samo (wyjątek paths); pozostałe reguły obejmują go w obu strażach.
export const POMIJANE_12 = /^app\/SHA256SUMS$/;

export function trafienia12(sciezka, tresc) {
  if (POMIJANE_12.test(sciezka)) return [];
  return [...tresc.matchAll(/\d{12,}/g)].map((m) => m[0]).filter((c) => !DOZWOLONE_PPE.has(c));
}

// --- Skan arkuszy XLSX zapisanych przez programy -------------------------------------------------

export const KATALOG_ARKUSZY = join(KORZEN, "test", "arkusze-programow");
const KATALOG_ARKUSZY_WZGLEDNY = "test/arkusze-programow";

// Co test sprawdza w każdym pliku .xlsx z programu (po rozpakowaniu w całości):
// - każda część to tekst UTF-8 bez znaku zerowego o rozszerzeniu .xml, .rels albo .vml (część
//   binarna, np. ustawienia drukarki, miniatura, obraz, oblewa test);
// - w każdej części i w nagłówkach ZIP-a (nazwy, komentarze, pola dodatkowe, także lokalne): ciągi
//   12 i więcej cyfr, ciągi 8–11 cyfr, numer PPE ze spacjami, adres e-mail, ścieżka dysku (litera
//   dysku, ścieżka sieciowa, katalogi domowe /Users, /home, /Volumes i podobne, adres file:) i
//   element absPath ze ścieżką pliku;
// - pola osobowe w częściach właściwości dokumentu (wskazanych relacją core-properties,
//   extended-properties albo custom-properties z _rels/.rels oraz w docProps/): creator,
//   lastModifiedBy, title, subject, description, keywords, category, contentStatus, Company,
//   Manager, HyperlinkBase muszą być puste (po odkodowaniu CDATA i encji), a właściwości własne
//   (element property) w ogóle nie mogą wystąpić;
// - nazwa użytkownika w atrybucie userName elementu fileSharing skoroszytu;
// - układ pliku: nagłówki lokalne, dane i deskryptory leżą bez luk od początku pliku do katalogu
//   centralnego (bajty przed pierwszym wpisem, osierocony wpis, bajty między wpisami i między
//   danymi a katalogiem oblewają test), a nazwa w nagłówku lokalnym jest taka sama jak w katalogu;
// - części z komentarzami do komórek, wątkami komentarzy, listą osób i historią zmian (według
//   typu relacji albo nazwy); jedyny wyjątek to lista osób bez żadnego elementu osoby (pusty
//   element personList, jaki zapisują Arkusze Google): lista z choćby jednym elementem osoby
//   i każda inna treść w tej części oblewają test.
// Test NIE wykrywa nazwy użytkownika ani nazwiska zapisanych w innym miejscu (np. w tekście
// komórki albo w nieznanym elemencie rozszerzenia): to zostaje przeglądowi pliku przed commitem.
// Ciągi cyfr w danych technicznych programów pomija tylko w częściach XML, w zamkniętej liście
// atrybutów (bezAtrybutowTechnicznych niżej), w sześciu atrybutach marginesów elementu pageMargins
// i w atrybucie ang elementu lin (kąt gradientu z motywu Numbers: same cyfry, od 1 do 8);
// wartości komórek, teksty wspólne, tekst elementów, metadane i nagłówki ZIP-a są sprawdzane bez
// wyjątku.
// Trafienia podają numer wpisu w katalogu ZIP-a i rodzaj reguły, nigdy nazwy części ani treści:
// nazwy części pochodzą z pliku, a wyniki testów są w publicznych logach.
export const DOZWOLONE_POLA_AUTORA = new Set();
const POLA_OSOBOWE = ["creator", "lastModifiedBy", "title", "subject", "description", "keywords", "category", "contentStatus", "Company", "Manager", "HyperlinkBase"];
const ROZSZERZENIA_CZESCI = /\.(?:xml|rels|vml)$/i;
// Części z komentarzami, wątkami komentarzy, listą osób i historią zmian, według nazwy (bez względu
// na katalog i wielkość liter); drugi sposób to typ relacji.
const CZESCI_Z_KOMENTARZAMI = /(?:^|\/)(?:comments\d*\.xml|comments\/|threadedcomments\/|revisions\/)/;
const TYPY_Z_KOMENTARZAMI = /\/(?:comments|threadedcomment|usernames|revisionheaders|revisionlog)$/;
// Lista osób to osobna kategoria, bo jedna jej postać przechodzi: Arkusze Google zapisują pustą listę
// (element personList bez żadnej osoby). Lista z choćby jednym elementem osoby, a także każda inna
// treść w tej części (komentarz XML, tekst, atrybut inny niż deklaracja przestrzeni nazw, inny
// element) nadal oblewa test. Pusta lista nie ratuje części, która jest też komentarzami, wątkami
// albo historią zmian.
const CZESCI_Z_OSOBAMI = /(?:^|\/)persons\//;
const TYPY_Z_OSOBAMI = /\/person$/;
// Deklaracja przestrzeni nazw może mieć tylko jedną wartość: adres, który zapisują Arkusze Google
// (inna wartość, np. tekst z nazwiskiem, oblewa test), a przedrostek elementu i deklaracji to tylko
// x18tc albo żaden. Deklaracja XML ma tylko pola version="1.0", encoding="UTF-8" (wielkość liter
// bez znaczenia) i standalone="yes" albo "no", w tej kolejności.
const ADRES_PRZESTRZENI_OSOB = "http://schemas.microsoft.com/office/spreadsheetml/2018/threadedcomments"
  .replaceAll(".", "\\.");
const DEKLARACJA_XML = String.raw`<\?xml(?:\s+version\s*=\s*(?:"1\.0"|'1\.0'))?(?:\s+encoding\s*=\s*(?:"[Uu][Tt][Ff]-8"|'[Uu][Tt][Ff]-8'))?(?:\s+standalone\s*=\s*(?:"(?:yes|no)"|'(?:yes|no)'))?\s*\?>`;
const PUSTA_LISTA_OSOB = new RegExp(
  String.raw`^\uFEFF?\s*(?:${DEKLARACJA_XML}\s*)?<(?:(x18tc):)?personList(?:\s+xmlns(?::x18tc)?\s*=\s*(?:"${ADRES_PRZESTRZENI_OSOB}"|'${ADRES_PRZESTRZENI_OSOB}'))*\s*(?:\/>|>\s*<\/(?:\1:)?personList\s*>)\s*$`,
);
const TYPY_WLASCIWOSCI = /\/(?:core-properties|extended-properties|custom-properties)$/;

// Zamknięta lista atrybutów technicznych, w których programy zapisują ciągi cyfr, każda o możliwie
// wąskiej postaci, żeby nie dało się w niej ukryć numeru: wartość panose czcionki w motywie (zawsze
// 20 znaków szesnastkowych), identyfikatory w nawiasach klamrowych (GUID: 8-4-4-4-12 cyfr
// szesnastkowych, np. xr:uid) i liczby z kropką dziesiętną w atrybutach wymiarów (do 5 cyfr
// całkowitych i do 11 po kropce). Do listy dochodzą osobne wyjątki: marginesy strony i kąt gradientu
// w motywie (niżej). Każdy nowy wpis pokazuje się właścicielowi przed commitem. Wartości w treści
// elementów, sekcje CDATA, komentarze i metadane nie są wyłączone, a w nagłówkach ZIP-a (nazwy,
// komentarze, pola dodatkowe) nie działa żaden wyjątek z listy.
export const ATRYBUTY_WYMIAROW = ["width", "ht", "defaultRowHeight", "defaultColWidth", "baseColWidth"];
const GUID_W_NAWIASACH = /\{[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}\}/g;
const ATRYBUT_TECHNICZNY = new RegExp(String.raw`\s(?:panose=(["'])[0-9A-Fa-f]{20}\1|(?:${ATRYBUTY_WYMIAROW.join("|")})=(["'])-?\d{1,5}\.\d{1,11}\2)`, "g");

// Drugi wyjątek: marginesy strony. LibreOffice zapisuje je z 15 cyframi po kropce (np. left="0.74…").
// Pomijane są tylko sześć atrybutów elementu pageMargins (z przedrostkiem przestrzeni nazw albo bez)
// i tylko w postaci: opcjonalny minus, jedna cyfra przed kropką, od 1 do 15 cyfr po kropce. Te same
// atrybuty w innym elemencie, inna liczba cyfr albo brak kropki zostają w regule cyfr.
const ATRYBUTY_MARGINESOW = ["left", "right", "top", "bottom", "header", "footer"];
const ELEMENT_MARGINESOW = /^<(?:[\w-]+:)?pageMargins(?=[\s/>])/;
const ATRYBUT_MARGINESU = new RegExp(String.raw`\s(?:${ATRYBUTY_MARGINESOW.join("|")})=(["'])-?\d\.\d{1,15}\1`, "g");

// Trzeci wyjątek: kąt gradientu w motywie. Numbers zapisuje go w atrybucie ang elementu lin
// (270 stopni w jednostkach 1/60000). Pomijany jest tylko ten atrybut tego elementu (z przedrostkiem
// przestrzeni nazw albo bez) i tylko w postaci od 1 do 8 cyfr, bez minusa i bez kropki.
const ELEMENT_KATA = /^<(?:[\w-]+:)?lin(?=[\s/>])/;
const ATRYBUT_KATA = /\sang=(["'])\d{1,8}\1/g;

// XML bez atrybutów z listy. Wyjątek działa tylko w prawdziwych znacznikach: komentarze i sekcje
// CDATA (też te, w których stoi coś podobnego do znacznika) zostają bez zmian, tak samo tekst
// elementów. Usunięty fragment zastępuje odstęp, żeby cyfry sąsiadujące z nim nie zlały się z literą
// stojącą przed nim (atrybut „x”, GUID i osiem cyfr zostawia ciąg 8 cyfr do sprawdzenia).
export function bezAtrybutowTechnicznych(xml) {
  return xml.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[^<>]*>/g, (kawalek) =>
    kawalek.startsWith("<!")
      ? kawalek
      : (ELEMENT_MARGINESOW.test(kawalek) ? kawalek.replace(ATRYBUT_MARGINESU, " ")
        : ELEMENT_KATA.test(kawalek) ? kawalek.replace(ATRYBUT_KATA, " ") : kawalek)
          .replace(ATRYBUT_TECHNICZNY, " ")
          .replace(GUID_W_NAWIASACH, " "));
}

// Ścieżka dysku: litera dysku z ukośnikiem (adres WWW „http://” nie pasuje, bo za dwukropkiem
// stoją dwa ukośniki), ścieżka sieciowa, katalogi domowe systemów i adres file:.
const SCIEZKI_DYSKU = [
  /(?<![A-Za-z0-9])[A-Za-z]:(?:\\|\/(?!\/))/,
  /\\\\[\w.$-]+\\/,
  /(?<![\w.])\/(?:Users|home|Volumes|private|mnt|root|tmp|var)\//,
  /\bfile:\/\//i,
  /\bMacintosh HD\b/,
];

export function trafieniaPpeRozdzielone(tresc) {
  return [...tresc.matchAll(/590(?:[ -]?\d){15}/g)].filter((m) => !DOZWOLONE_PPE.has(m[0].replace(/[ -]/g, "")));
}

export function trafieniaAdresow(tresc) {
  const wzorzec = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
  return [...tresc.matchAll(wzorzec)].filter((m) => !DOZWOLONE_ADRESY.some((d) => d.test(m[0])));
}

// Reguły wspólne dla tekstu każdej części i dla tekstu z nagłówków ZIP-a. Opisy bez treści.
// W częściach XML (`xml: true`) reguły cyfr działają na tekście bez atrybutów technicznych z zamkniętej
// listy. W nagłówkach ZIP-a (nazwy, komentarze, pola dodatkowe) tych wyjątków nie ma: reguły cyfr działają
// na surowym tekście, bo atrybuty XML nie mają tam znaczenia i mogłyby posłużyć do ukrycia numeru.
function reguly(sciezka, tresc, { xml }) {
  const opisy = [];
  const bezTechnicznych = xml ? bezAtrybutowTechnicznych(tresc) : tresc;
  for (const ciag of trafienia12(sciezka, bezTechnicznych)) opisy.push(`ciąg ${ciag.length} cyfr`);
  for (const ciag of trafienia8do11(bezTechnicznych)) opisy.push(`ciąg ${ciag.length} cyfr`);
  if (trafieniaPpeRozdzielone(bezTechnicznych).length) opisy.push("możliwy PPE");
  if (trafieniaAdresow(tresc).length) opisy.push("adres e-mail");
  if (SCIEZKI_DYSKU.some((w) => w.test(tresc))) opisy.push("ścieżka dysku");
  return opisy;
}

// Treść pola XML tak, jak widzi ją program: bez komentarzy i znaczników, sekcje CDATA dosłownie,
// reszta po odkodowaniu encji (nazwanych i liczbowych).
function trescPola(tresc) {
  const encje = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  const odkoduj = (t) =>
    t.replace(/&(?:#x([0-9A-Fa-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/g, (_, szesnastkowo, dziesietnie, nazwa) =>
      nazwa ? encje[nazwa] : String.fromCodePoint(szesnastkowo ? parseInt(szesnastkowo, 16) : parseInt(dziesietnie, 10)));
  return tresc
    .replace(/<!--[\s\S]*?-->/g, "")
    .split(/(<!\[CDATA\[[\s\S]*?\]\]>)/)
    .map((kawalek) => (kawalek.startsWith("<![CDATA[") ? kawalek.slice(9, -3) : odkoduj(kawalek.replace(/<[^>]*>/g, ""))))
    .join("");
}

function wartosciPola(xml, pole) {
  const wzorzec = new RegExp(`<(?:[\\w-]+:)?${pole}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${pole}\\s*>`, "g");
  return [...xml.matchAll(wzorzec)].map((m) => trescPola(m[1]));
}

// Cele relacji z jednej części .rels: [{ typ (małymi literami), klucz celu (małymi literami) }].
function celeRelacji(nazwaRels, xml) {
  const m = /^(.*\/)?_rels\/[^/]*$/.exec(nazwaRels);
  const katalog = m ? (m[1] ?? "") : "";
  const wynik = [];
  for (const znacznik of xml.matchAll(/<(?:[\w-]+:)?Relationship\b([^>]*)>/g)) {
    const atrybut = (nazwa) => new RegExp(`\\b${nazwa}\\s*=\\s*(["'])(.*?)\\1`).exec(znacznik[1])?.[2];
    const typ = atrybut("Type");
    const cel = atrybut("Target");
    if (typ === undefined || cel === undefined || atrybut("TargetMode") === "External") continue;
    const zwykly = cel.replaceAll("\\", "/");
    const czlony = [];
    let poza = false;
    for (const czlon of (zwykly.startsWith("/") ? zwykly.slice(1) : katalog + zwykly).split("/")) {
      if (czlon === "." || czlon === "") continue;
      if (czlon === "..") {
        if (czlony.length === 0) poza = true;
        else czlony.pop();
      } else czlony.push(czlon);
    }
    if (!poza) wynik.push({ typ: typ.toLowerCase(), klucz: czlony.join("/").toLowerCase() });
  }
  return wynik;
}

// Trafienia w jednym pliku .xlsx (bajty), jako lista opisów „etykieta!wpis N: reguła”.
export function trafieniaXlsx(etykieta, bajty) {
  let rozpakowany;
  try {
    rozpakowany = rozpakujZip(bajty);
  } catch (blad) {
    return [`${etykieta}: nie da się rozpakować (${blad.message})`];
  }
  const { wpisy } = rozpakowany;
  const dekoduj = (b) => new TextDecoder("utf-8").decode(b);
  const wynik = [];
  const dodaj = (gdzie, opis) => {
    const linia = `${etykieta}!${gdzie}: ${opis}`;
    if (!wynik.includes(linia)) wynik.push(linia);
  };
  const klucze = wpisy.map((w) => w.nazwa.toLowerCase().replaceAll("\\", "/").replace(/^\/+/, ""));
  const gdzie = (i) => `wpis ${i + 1}`;

  // Tekst każdej części; null dla katalogu, części binarnej i części, która nie jest tekstem UTF-8.
  const teksty = wpisy.map((w, i) => {
    if (w.nazwa.endsWith("/") && w.bajty.length === 0) return null;
    if (!ROZSZERZENIA_CZESCI.test(w.nazwa)) {
      dodaj(gdzie(i), "część spoza .xml, .rels i .vml");
      return null;
    }
    try {
      const tekst = new TextDecoder("utf-8", { fatal: true }).decode(w.bajty);
      if (tekst.includes("\u0000")) throw new Error("znak zerowy");
      return tekst;
    } catch {
      dodaj(gdzie(i), "część nie jest tekstem UTF-8 bez znaku zerowego");
      return null;
    }
  });

  // Typy relacji, którymi wskazano każdą część (ze wszystkich części .rels).
  const typyCelow = new Map();
  wpisy.forEach((w, i) => {
    if (teksty[i] === null || !klucze[i].endsWith(".rels")) return;
    for (const { typ, klucz } of celeRelacji(klucze[i], teksty[i])) typyCelow.set(klucz, [...(typyCelow.get(klucz) ?? []), typ]);
  });

  wpisy.forEach((w, i) => {
    const tekst = teksty[i];
    if (tekst === null) return;
    const typy = typyCelow.get(klucze[i]) ?? [];
    for (const opis of reguly(`${etykieta}!${gdzie(i)}`, tekst, { xml: true })) dodaj(gdzie(i), opis);
    if (/absPath/.test(tekst)) dodaj(gdzie(i), "rozszerzenie ze ścieżką pliku");
    const komentarze = CZESCI_Z_KOMENTARZAMI.test(klucze[i]) || typy.some((t) => TYPY_Z_KOMENTARZAMI.test(t));
    const osoby = CZESCI_Z_OSOBAMI.test(klucze[i]) || typy.some((t) => TYPY_Z_OSOBAMI.test(t));
    if (komentarze || (osoby && !PUSTA_LISTA_OSOB.test(tekst))) dodaj(gdzie(i), "komentarze, historia zmian albo lista osób");
    for (const m of tekst.matchAll(/<(?:[\w-]+:)?fileSharing\b[^>]*?\buserName\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      if (trescPola(m[1] ?? m[2]).trim() !== "") dodaj(gdzie(i), "nazwa użytkownika w fileSharing");
    }
    const wlasciwosci = klucze[i].startsWith("docprops/") || typy.some((t) => TYPY_WLASCIWOSCI.test(t));
    if (wlasciwosci) {
      if (klucze[i] === "docprops/custom.xml" || typy.some((t) => t.endsWith("/custom-properties"))) {
        if (/<(?:[\w-]+:)?property\b/.test(tekst)) dodaj(gdzie(i), "własne właściwości dokumentu");
      }
      for (const pole of POLA_OSOBOWE) {
        for (const wartosc of wartosciPola(tekst, pole)) {
          if (wartosc.trim() !== "" && !DOZWOLONE_POLA_AUTORA.has(wartosc.trim())) dodaj(gdzie(i), `niepuste pole ${pole}`);
        }
      }
    }
  });
  // Układ pliku: wpisy leżą bez luk od początku pliku do katalogu centralnego (bajty poza wpisami
  // nie są widoczne przy odczycie przez katalog), a nazwa w każdym nagłówku lokalnym to nazwa z katalogu.
  for (const opis of ukladZip(rozpakowany)) dodaj("układ ZIP-a", opis);
  wpisy.forEach((w, i) => {
    if (Buffer.compare(Buffer.from(w.nazwaLokalna), Buffer.from(w.nazwaBajty)) !== 0) dodaj(gdzie(i), "nazwa w nagłówku lokalnym inna niż w katalogu");
  });
  // Nazwy części, komentarze wpisów, pola dodatkowe (z katalogu i z nagłówków lokalnych), nazwy z nagłówków
  // lokalnych i komentarz ZIP-a to też tekst z pliku.
  const naglowki = [
    ...wpisy.flatMap((w) => [w.nazwa, dekoduj(w.komentarz), dekoduj(w.dodatkowe), dekoduj(w.nazwaLokalna), dekoduj(w.dodatkoweLokalne)]),
    dekoduj(rozpakowany.komentarzZip),
  ].join("\n");
  for (const opis of reguly(`${etykieta}!nagłówki`, naglowki, { xml: false })) dodaj("nazwy części, komentarze i pola dodatkowe", opis);
  return wynik;
}

const KOMUNIKAT_PLIKU = "niedozwolony plik w katalogu arkuszy z programów";

// Trafienia w katalogu z plikami z programów: plik .xlsx jest rozpakowany i sprawdzony, plik .md
// to zwykły tekst (sprawdzany razem z resztą repozytorium), .DS_Store jest pomijany (jak w całym
// repozytorium), wszystko inne oblewa. Brak katalogu albo pusty katalog to brak trafień (pliki
// dochodzą później).
export function trafieniaKataloguArkuszy(katalog = KATALOG_ARKUSZY) {
  if (!existsSync(katalog)) return [];
  const wynik = [];
  for (const wpis of readdirSync(katalog, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (POMIJANE_PLIKI.has(wpis.name)) continue;
    if (wpis.isDirectory()) wynik.push(`${wpis.name}: niedozwolony podkatalog w katalogu arkuszy z programów`);
    else if (XLSX.test(wpis.name)) wynik.push(...trafieniaXlsx(wpis.name, new Uint8Array(readFileSync(join(katalog, wpis.name)))));
    else if (!/\.md$/.test(wpis.name)) wynik.push(`${wpis.name}: ${KOMUNIKAT_PLIKU}`);
  }
  return wynik;
}

// Ścieżki (względne, z „/”) plików .xlsx spoza katalogu wyjątku.
export function xlsxPozaKatalogiem(sciezki) {
  return sciezki.filter((p) => XLSX.test(p) && !p.startsWith(`${KATALOG_ARKUSZY_WZGLEDNY}/`)).map((p) => `${p}: plik .xlsx poza katalogiem arkuszy z programów`);
}

// Pliki do skanu: [ścieżka względna, treść], bez plików binarnych.
function plikiDoSkanu() {
  return plikiRepo()
    .map((sciezka) => [wzgledna(sciezka), trescDoSkanu(sciezka, readFileSync(sciezka))])
    .filter(([, tresc]) => tresc !== null);
}

export function trafienia8do11(tresc) {
  return [...tresc.matchAll(CIAG_8_11)].map((m) => m[0]).filter((c) => !DOZWOLONE_8_11.has(c));
}

test("w repozytorium nie ma ciągów 12 i więcej cyfr poza dwoma fikcyjnymi PPE", () => {
  const trafienia = [];
  for (const [sciezka, tresc] of plikiDoSkanu()) {
    for (const ciag of trafienia12(sciezka, tresc)) trafienia.push(`${sciezka}: ciąg ${ciag.length} cyfr`);
  }
  assert.deepEqual(trafienia, []);
});

test("reguła 12 i więcej cyfr trafia też w skrót szesnastkowy, poza plikiem sum kontrolnych", () => {
  // Przykłady budowane w kodzie, żeby sam test nie zawierał ciągów, które reguła łapie.
  const dwanascie = "7".repeat(12);
  const sha = `ab${dwanascie}cd${"e".repeat(48)}`;
  assert.equal(sha.length, 64);
  assert.deepEqual(trafienia12("test/x.test.mjs", `const SKROT = "${sha}";`), [dwanascie], "skrót SHA-256 w teście");
  assert.deepEqual(trafienia12("x.md", `commit f${dwanascie}${"a".repeat(27)}`), [dwanascie], "skrót commitu");
  assert.deepEqual(trafienia12("x.md", `"${"7".repeat(11)}" + "${"7".repeat(11)}"`), [], "skrót zapisany w dwóch częściach");
  assert.deepEqual(trafienia12("x.md", "590000000000000010"), [], "fikcyjny PPE");
  assert.deepEqual(trafienia12("app/SHA256SUMS", `${sha}  main.js\n`), [], "plik sum kontrolnych");
  assert.deepEqual(trafienia12("app/SHA256SUMS.txt", sha), [dwanascie], "tylko plik o dokładnie tej nazwie");
  assert.deepEqual(trafienia12("test/SHA256SUMS", sha), [dwanascie], "tylko w katalogu app/");
  assert.deepEqual(trafienia12("x/app/SHA256SUMS", sha), [dwanascie], "tylko app/ w katalogu głównym");
});

// Bloki wyjątków reguły z .gitleaks.toml (`[[rules.allowlists]]`): każdy blok osobno, żeby test nie
// czytał tylko pierwszego. Wyjątek globalny (`[allowlist]` albo `[[allowlists]]` poza regułą) zdjąłby
// regułę z całych plików albo ze wszystkich reguł, więc jego brak pilnuje osobny test.
function bloki(toml, id) {
  const regula = new RegExp(`\\[\\[rules\\]\\]\\nid = "${id}"\\n[\\s\\S]*?(?=\\n\\[\\[rules\\]\\]|$)`).exec(toml)?.[0];
  assert.ok(regula, `reguła ${id}`);
  const czesci = regula.split(/^ *\[\[rules\.allowlists\]\]$/m);
  return { regula: czesci[0], wyjatki: czesci.slice(1) };
}

test(".gitleaks.toml: brak wyjątku globalnego, każda reguła ma dokładnie znaną liczbę bloków wyjątków", () => {
  const toml = readFileSync(join(KORZEN, ".gitleaks.toml"), "utf8");
  assert.doesNotMatch(toml, /^\s*\[allowlist\]/m, "sekcja [allowlist]");
  assert.doesNotMatch(toml, /^\s*\[\[allowlists\]\]/m, "sekcja [[allowlists]]");
  assert.deepEqual(
    ["ciag-12-cyfr", "ciag-8-11-cyfr", "ppe-gs1-rozdzielony", "adres-e-mail"].map((id) => [id, bloki(toml, id).wyjatki.length]),
    [["ciag-12-cyfr", 2], ["ciag-8-11-cyfr", 1], ["ppe-gs1-rozdzielony", 1], ["adres-e-mail", 1]],
  );
  // Wszystkie bloki wyjątków w pliku należą do reguł z tej listy.
  assert.equal((toml.match(/\[\[rules\.allowlists\]\]/g) ?? []).length, 5);
});

test(".gitleaks.toml ma regułę 12 i więcej cyfr z tymi samymi wyjątkami (oba bloki)", () => {
  const toml = readFileSync(join(KORZEN, ".gitleaks.toml"), "utf8");
  const { regula, wyjatki: bloki12 } = bloki(toml, "ciag-12-cyfr");
  assert.match(regula, /^regex = '{3}\\d\{12,\}'{3}$/m);
  const [blokPpe, blokSciezek] = bloki12;
  const wyjatki = /regexes = \['{3}\^\(([0-9|]+)\)\$'{3}\]/.exec(blokPpe)?.[1].split("|");
  assert.deepEqual(wyjatki, [...DOZWOLONE_PPE]);
  assert.doesNotMatch(blokPpe, /paths/);
  const sciezki = [...(/paths = \[(.*)\]/.exec(blokSciezek)?.[1] ?? "").matchAll(/'{3}(.*?)'{3}/g)].map((m) => m[1]);
  assert.deepEqual(sciezki, [POMIJANE_12.source.replaceAll("\\/", "/")]);
  assert.doesNotMatch(blokSciezek, /regexes/);
});

test("reguła 8–11 cyfr trafia w numery i nie trafia w skróty szesnastkowe ani dłuższe ciągi", () => {
  // Przykłady budowane w kodzie, żeby sam test nie zawierał ciągów, które reguła łapie.
  const trafienia = (tekst) => [...tekst.matchAll(CIAG_8_11)].map((m) => m[0]);
  const [osiem, dziewiec, jedenascie] = ["1".repeat(8), "2".repeat(9), "3".repeat(11)];
  assert.deepEqual(trafienia(`nr ${osiem}, pesel ${jedenascie};tel:${dziewiec}`), [osiem, jedenascie, dziewiec]);
  assert.deepEqual(trafienia(`${"5".repeat(8)};${"6".repeat(8)}`), ["5".repeat(8), "6".repeat(8)], "dwa ciągi rozdzielone jednym znakiem");
  assert.deepEqual(trafienia(`68fd${"2".repeat(8)}d42e${"7".repeat(10)}cfa`), [], "cyfry skrótu szesnastkowego między literami");
  assert.deepEqual(trafienia(`abc${osiem} ${osiem}x ${"1".repeat(7)} ${"1".repeat(12)}`), [], "litera obok, 7 cyfr, 12 cyfr");
  assert.deepEqual(trafienia(`0x${osiem}`), [], "zapis szesnastkowy z literą x");
});

test("w repozytorium nie ma ciągów 8–11 cyfr poza listą wyjątków", () => {
  const trafienia = [];
  for (const [sciezka, tresc] of plikiDoSkanu()) {
    for (const ciag of trafienia8do11(tresc)) trafienia.push(`${sciezka}: ciąg ${ciag.length} cyfr`);
  }
  assert.deepEqual(trafienia, []);
});

test(".gitleaks.toml ma regułę 8–11 cyfr z tą samą listą wyjątków", () => {
  const toml = readFileSync(join(KORZEN, ".gitleaks.toml"), "utf8");
  const regula = /\[\[rules\]\]\nid = "ciag-8-11-cyfr"\n[\s\S]*?(?=\n\[\[rules\]\]|$)/.exec(toml)?.[0];
  assert.ok(regula, "reguła ciag-8-11-cyfr");
  assert.match(regula, /secretGroup = 1/);
  const wyjatki = /regexes = \['{3}\^\(([0-9|]+)\)\$'{3}\]/.exec(regula)?.[1].split("|");
  assert.deepEqual(wyjatki, [...DOZWOLONE_8_11.keys()]);
});

test("w repozytorium nie ma numeru PPE rozdzielonego spacjami ani myślnikami", () => {
  const trafienia = [];
  for (const [sciezka, tresc] of plikiDoSkanu()) {
    for (let i = 0; i < trafieniaPpeRozdzielone(tresc).length; i++) trafienia.push(`${sciezka}: możliwy PPE`);
  }
  assert.deepEqual(trafienia, []);
});

test("w repozytorium nie ma adresów e-mail poza adresem zgłoszeń, adresem do zgłaszania luk, wzorem nazwa@domena.pl i domeną example.invalid", () => {
  const trafienia = [];
  for (const [sciezka, tresc] of plikiDoSkanu()) {
    for (let i = 0; i < trafieniaAdresow(tresc).length; i++) trafienia.push(`${sciezka}: adres e-mail`);
  }
  assert.deepEqual(trafienia, []);
});

test(".gitleaks.toml ma regułę adresów e-mail z tymi samymi wyjątkami", () => {
  const toml = readFileSync(join(KORZEN, ".gitleaks.toml"), "utf8");
  const regula = /\[\[rules\]\]\nid = "adres-e-mail"\n[\s\S]*?(?=\n\[\[rules\]\]|$)/.exec(toml)?.[0];
  assert.ok(regula, "reguła adres-e-mail");
  const wyjatki = [...(/regexes = \[(.*)\]/.exec(regula)?.[1] ?? "").matchAll(/'{3}(.*?)'{3}/g)].map((m) => m[1]);
  assert.deepEqual(wyjatki, DOZWOLONE_ADRESY.map((r) => r.source));
});

// Znaki niewidoczne w źródłach utrudniają przegląd: twarda spacja wygląda jak zwykła, znak
// sterujący może zmienić znaczenie tekstu. W kodzie piszemy je jako sekwencje \u.
test("w plikach tekstowych nie ma znaków niewidocznych ani sterujących (poza tabulatorem i końcem linii)", () => {
  const ZAKAZANE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00a0\u00ad\u2000-\u200f\u2028-\u202f\u205f-\u206f\ufeff]/u;
  const trafienia = [];
  for (const sciezka of plikiRepo()) {
    if (czyBinarny(sciezka)) continue;
    const tresc = readFileSync(sciezka, "utf8");
    tresc.split("\n").forEach((linia, i) => {
      const bezCr = linia.endsWith("\r") ? linia.slice(0, -1) : linia;
      if (ZAKAZANE.test(bezCr)) trafienia.push(`${wzgledna(sciezka)}:${i + 1}`);
    });
  }
  assert.deepEqual(trafienia, []);
});

test("skan numerów: UTF-8, znaki typograficzne obok numeru, skróty szesnastkowe, pliki binarne i proby/", () => {
  // Przykłady budowane w kodzie, żeby sam test nie zawierał ciągów, które reguła łapie.
  const osiem = "4".repeat(8);
  const skan = (tekst, sciezka = "x.md") => trafienia8do11(trescDoSkanu(sciezka, new TextEncoder().encode(tekst)));
  for (const [opis, tekst] of [
    ["cudzysłów zamykający", `„${osiem}”`], ["półpauza", `${osiem}–${"1".repeat(3)}`], ["wielokropek", `${osiem}…`],
    ["twarda spacja", `${osiem}\u00a0zł`], ["pauza przed", `—${osiem}`],
  ]) assert.deepEqual(skan(tekst), [osiem], opis);
  // Skróty: SHA-256 i skrót commitu z cyframi w środku, także w zwykłym pliku i na początku linii.
  const sha = `ab${osiem}cd${"0".repeat(52)}`;
  const commit = `f${osiem}${"9".repeat(30)}e`;
  assert.equal(sha.length, 64);
  assert.equal(commit.length, 40);
  assert.deepEqual(skan(`${sha}  index.html\n`), [], "SHA-256");
  assert.deepEqual(skan(`commit ${commit}.`), [], "skrót commitu");
  assert.deepEqual(skan(`${osiem}${"0".repeat(56)}`), [], "64 cyfry to nie 8–11 cyfr");
  assert.match(trescDoSkanu("x.md", new TextEncoder().encode("1".repeat(40))), /\d{40}/, "40 samych cyfr zostaje do sprawdzenia");
  assert.deepEqual(skan(`${sha}x ${osiem}`), [osiem], "65 znaków to nie skrót");
  assert.equal(trescDoSkanu("x.md", new TextEncoder().encode(`${sha}  index.html\n`)), `${sha}  index.html\n`, "skrót zostaje w treści");
  // Pliki binarne pomijane w każdym skanie, katalog proby/ poza skanem.
  assert.equal(trescDoSkanu("test/wzorce/n20.zip", new TextEncoder().encode(osiem)), null);
  assert.ok(POMIJANE.has("proby"));
});

// --- Pliki arkuszy zapisane przez programy (wyjątek z zasady 1 w AGENTS.md) ---------------------

test("arkusze z programów: katalog test/arkusze-programow/ zawiera tylko rozpakowane i sprawdzone pliki .xlsx (może być pusty)", () => {
  assert.deepEqual(trafieniaKataloguArkuszy(KATALOG_ARKUSZY), []);
});

test("pliki .xlsx są tylko w katalogu wyjątku", () => {
  assert.deepEqual(xlsxPozaKatalogiem(plikiRepo().map(wzgledna)), []);
  assert.deepEqual(xlsxPozaKatalogiem(["test/arkusze-programow/a.xlsx", "test/arkusze-programow/b.XLSX"]), []);
  assert.deepEqual(xlsxPozaKatalogiem(["test/inny/a.xlsx", "dane.XLSX", "test/arkusze-programow-2/a.xlsx"]).length, 3);
});

// Pliki próbne budowane w pamięci z danych generatora; zapisywane tylko do katalogu tymczasowego.
const OSMINY = await generujEneaPortal({ wartosci: "osminy" });
const CZESCI = czesciZip(OSMINY.xlsx);
const AUTOR = "Jan Probny";
const SCIEZKA_PROBNA = ["", "Users", "probny", "Dokumenty", "zestawienie.xlsx"].join("/");
const z = (...czesci) => czesci.join("");
// Ciągi cyfr budowane w kodzie, żeby w źródle testu nie było ciągów, które łapie reguła.
const DWANASCIE = "7".repeat(12);
const DZIEWIEC = "6".repeat(9);
const ADRES = ["ktos", "przyklad.pl"].join("@");

function wKatalogu(pliki, sprawdz) {
  const katalog = mkdtempSync(join(tmpdir(), "arkusze-"));
  try {
    for (const [nazwa, bajty] of Object.entries(pliki)) {
      mkdirSync(dirname(join(katalog, nazwa)), { recursive: true });
      writeFileSync(join(katalog, nazwa), bajty);
    }
    return sprawdz(katalog);
  } finally {
    rmSync(katalog, { recursive: true, force: true });
  }
}

// Trafienia w pliku „a.xlsx” bez etykiety pliku: „wpis N: reguła”.
const trafienia = (zip) => trafieniaXlsx("a.xlsx", zip).map((t) => t.replace(/^a\.xlsx!/, ""));
// Numer wpisu (od 1) części o danej nazwie na liście części.
const numer = (czesci, nazwa) => czesci.findIndex((c) => c.nazwa === nazwa) + 1;

// Skoroszyt z jednym arkuszem i opcjami (metadane, ścieżka, komentarze).
const maly = (dodatki = {}, arkusz = {}) =>
  zapiszXlsx({ arkusze: [{ nazwa: "Dane", wiersze: [{ komorki: [{ tekst: "a" }] }], ...arkusz }], ...dodatki });

test("arkusze z programów: plik z generatora bez metadanych przechodzi (numer PPE z generatora jest dozwolony)", () => {
  assert.deepEqual(wKatalogu({ "a.xlsx": OSMINY.xlsx }, trafieniaKataloguArkuszy), []);
  assert.deepEqual(wKatalogu({}, trafieniaKataloguArkuszy), [], "pusty katalog");
  assert.deepEqual(trafieniaKataloguArkuszy(join(tmpdir(), "nie-ma-takiego-katalogu-arkuszy")), [], "brak katalogu");
  assert.deepEqual(wKatalogu({ ".DS_Store": new Uint8Array([0, 1, 2]), "a.xlsx": OSMINY.xlsx, "opis.md": "tekst" }, trafieniaKataloguArkuszy), [], ".DS_Store jest pomijany");
});

test("arkusze z programów: autor, ostatni zmieniający, firma, ścieżka dysku i komentarz w pliku oblewają test", async () => {
  const bezAutora = await maly({ metadane: {} });
  assert.deepEqual(trafienia(bezAutora), [], "metadane bez pól osobowych");

  const autor = await maly({ metadane: { autor: AUTOR } });
  assert.deepEqual(trafienia(autor), [`wpis ${numer(czesciZip(autor), "docProps/core.xml")}: niepuste pole creator`]);

  const zmieniajacy = await maly({ metadane: { ostatniModyfikowal: AUTOR, firma: "Firma Probna" } });
  const cz = czesciZip(zmieniajacy);
  assert.deepEqual(trafienia(zmieniajacy).sort(), [`wpis ${numer(cz, "docProps/app.xml")}: niepuste pole Company`, `wpis ${numer(cz, "docProps/core.xml")}: niepuste pole lastModifiedBy`].sort());

  const sciezka = await maly({ sciezkaDysku: SCIEZKA_PROBNA });
  const wpis = numer(czesciZip(sciezka), "xl/workbook.xml");
  assert.deepEqual(trafienia(sciezka), [`wpis ${wpis}: ścieżka dysku`, `wpis ${wpis}: rozszerzenie ze ścieżką pliku`]);

  const komentarz = await maly({}, { komentarze: [{ adres: "A1", autor: "x", tekst: "uwaga" }] });
  assert.deepEqual(trafienia(komentarz), [`wpis ${numer(czesciZip(komentarz), "xl/comments1.xml")}: komentarze, historia zmian albo lista osób`]);

  // To samo przez katalog: plik z autorem i ścieżką dysku oblewa test, plik bez nich przechodzi.
  const oba = await maly({ metadane: { autor: AUTOR }, sciezkaDysku: SCIEZKA_PROBNA });
  assert.equal(wKatalogu({ "dobry.xlsx": OSMINY.xlsx, "zly.xlsx": oba }, trafieniaKataloguArkuszy).length, 3);
  assert.ok(wKatalogu({ "zly.xlsx": oba }, trafieniaKataloguArkuszy).every((t) => t.startsWith("zly.xlsx!wpis ")), "nazwa pliku z katalogu i numer wpisu w opisie trafienia");
});

// --- Wyjątek w regule cyfr: zamknięta lista atrybutów technicznych -------------------------------

const GUID = z("{", "0".repeat(8), "-0001-0000-0000-", "0".repeat(12), "}");
const PANOSE = z("020F", "0502", "0202", "0403", "0204");
const SZEROKOSC = z("10.", "8320", "3125");

// Plik z generatora z danymi technicznymi, jakie zapisuje Excel: motyw z panose, identyfikator
// xr:uid w nawiasach klamrowych, szerokości i wysokości z kropką dziesiętną.
function zDanymiTechnicznymi() {
  const czesci = CZESCI.map((c) => (c.nazwa === "xl/worksheets/sheet1.xml"
    ? {
        ...c,
        bajty: new TextDecoder().decode(c.bajty)
          .replace("<worksheet ", `<worksheet xr:uid="${GUID}" `)
          .replace(/<sheetFormatPr [^>]*\/>/, `<sheetFormatPr baseColWidth="10" defaultRowHeight="15.75" defaultColWidth="${SZEROKOSC}"/>`)
          .replace("<sheetData>", `<cols><col min="1" max="1" width="${SZEROKOSC}" customWidth="1"/></cols><sheetData>`)
          .replace('<row r="8"', '<row r="8" ht="15.75"'),
      }
    : c));
  const motyw = `<a:theme xmlns:a="x"><a:latin typeface="Calibri" panose="${PANOSE}"/></a:theme>`;
  return [...czesci, { nazwa: "xl/theme/theme1.xml", bajty: motyw }];
}
const wTekscie = (x) => (typeof x === "string" ? x : new TextDecoder().decode(x));
function zWstawka(czesci, nazwa, przeksztalc) {
  return czesci.map((c) => (c.nazwa === nazwa ? { ...c, bajty: przeksztalc(wTekscie(c.bajty)) } : c));
}

test("wyjątek w regule cyfr: panose, GUID w nawiasach klamrowych i wymiary z kropką w atrybutach z listy przechodzą", () => {
  const czesci = zDanymiTechnicznymi();
  const tekstArkusza = wTekscie(czesci.find((c) => c.nazwa === "xl/worksheets/sheet1.xml").bajty);
  assert.ok(tekstArkusza.includes(GUID) && tekstArkusza.includes(SZEROKOSC), "wstawki są w pliku");
  // Bez wyjątku te same dane byłyby trafieniem: sprawdzamy to na tekście bez przycinania listy.
  assert.ok(trafienia12("x.xml", PANOSE).length > 0 && trafienia8do11(tekstArkusza).length > 0, "bez wyjątku same wstawki łapią reguły 12+ i 8–11 cyfr");
  assert.deepEqual(trafienia(zbudujZip(czesci)), []);
  // Lista jest zamknięta i opisana wprost.
  assert.deepEqual(ATRYBUTY_WYMIAROW, ["width", "ht", "defaultRowHeight", "defaultColWidth", "baseColWidth"]);
});

test("wyjątek w regule cyfr: ciągi cyfr w <v>, w <t>, w tekście elementu, w innym atrybucie i w metadanych oblewają test", () => {
  const przypadki = {
    "wartość komórki <v>": (czesci) => zWstawka(czesci, "xl/worksheets/sheet1.xml", (x) => x.replace(/<v>[^<]*<\/v>/, `<v>${DWANASCIE}</v>`)),
    "wartość komórki <v> z kropką": (czesci) => zWstawka(czesci, "xl/worksheets/sheet1.xml", (x) => x.replace(/<v>[^<]*<\/v>/, `<v>${SZEROKOSC}</v>`)),
    "tekst wspólny <t>": (czesci) => zWstawka(czesci, "xl/sharedStrings.xml", (x) => x.replace("<t>", `<t>${DWANASCIE}`)),
    "tekst wspólny z GUID w nawiasach": (czesci) => zWstawka(czesci, "xl/sharedStrings.xml", (x) => x.replace("<t>", `<t>${GUID}`)),
    "panose w tekście elementu": (czesci) => zWstawka(czesci, "xl/sharedStrings.xml", (x) => x.replace("<t>", `<t>${PANOSE}`)),
    "atrybut r": (czesci) => zWstawka(czesci, "xl/worksheets/sheet1.xml", (x) => x.replace('<row r="8"', `<row r="${DWANASCIE}"`)),
    "atrybut spoza listy": (czesci) => zWstawka(czesci, "xl/worksheets/sheet1.xml", (x) => x.replace("<dimension ", `<dimension nieznany="${DWANASCIE}" `)),
    "atrybut spoza listy z kropką": (czesci) => zWstawka(czesci, "xl/worksheets/sheet1.xml", (x) => x.replace("<dimension ", `<dimension maxWidth="${SZEROKOSC}" `)),
    "atrybut z listy bez kropki": (czesci) => zWstawka(czesci, "xl/worksheets/sheet1.xml", (x) => x.replace("<dimension ", `<dimension width="${DWANASCIE}" `)),
    "GUID bez nawiasów w atrybucie": (czesci) => zWstawka(czesci, "xl/worksheets/sheet1.xml", (x) => x.replace("<dimension ", `<dimension id="${GUID.slice(1, -1)}" `)),
    "atrybut panose z literami i cyframi w innym atrybucie": (czesci) => zWstawka(czesci, "xl/theme/theme1.xml", (x) => x.replace("<a:latin ", `<a:latin nazwa="${PANOSE}" `)),
    "metadane": (czesci) => [...czesci, { nazwa: "docProps/core.xml", bajty: `<cp:coreProperties xmlns:cp="x"><dc:subject>${DWANASCIE}</dc:subject></cp:coreProperties>` }],
  };
  for (const [opis, zmien] of Object.entries(przypadki)) {
    const t = trafienia(zbudujZip(zmien(zDanymiTechnicznymi())));
    assert.ok(t.length > 0, opis);
    assert.ok(t.some((x) => /ciąg \d+ cyfr$/.test(x)), `${opis}: ${t.join(" | ")}`);
  }
  // Funkcja przycinania: usuwa tylko atrybuty z listy, tylko w znacznikach, i zostawia odstęp.
  assert.equal(bezAtrybutowTechnicznych(`<a panose="${PANOSE}" x="1"/>`), '<a  x="1"/>');
  assert.equal(bezAtrybutowTechnicznych(`<col width="${SZEROKOSC}"/>`), "<col />");
  assert.equal(bezAtrybutowTechnicznych(`<a xr:uid="${GUID}"/>`), '<a xr:uid=" "/>');
  assert.equal(bezAtrybutowTechnicznych(`<t>${GUID}</t>`), `<t>${GUID}</t>`);
  assert.equal(bezAtrybutowTechnicznych(`<col maxWidth="${SZEROKOSC}"/>`), `<col maxWidth="${SZEROKOSC}"/>`);
});

test("wyjątek w regule cyfr jest wąski: numer PPE, CDATA, komentarz i sklejenie z literą nie przechodzą", () => {
  const osiemnascie = "7".repeat(18);
  const osiem = "5".repeat(8);
  const sheet = (przeksztalc) => trafienia(zbudujZip(zWstawka(CZESCI, "xl/worksheets/sheet1.xml", przeksztalc)));
  const wTagu = (atrybut) => sheet((x) => x.replace("<dimension ", `<dimension ${atrybut} `));
  const cyfry = (t) => t.length > 0 && t.every((x) => /ciąg \d+ cyfr$|możliwy PPE$/.test(x));
  const przypadki = {
    "width: 18 cyfr całkowitych i ułamek": wTagu(`width="${osiemnascie}.5"`),
    "width: ułamek z 18 cyframi": wTagu(`width="1.${osiemnascie}"`),
    "ht: ułamek z 12 cyframi": wTagu(`ht="1.${"9".repeat(12)}"`),
    "panose z 18 cyframi": wTagu(`panose="${osiemnascie}"`),
    "panose z 19 znakami szesnastkowymi": wTagu(`panose="${"1".repeat(19)}"`),
    "panose z 21 znakami szesnastkowymi": wTagu(`panose="${"1".repeat(21)}"`),
    "GUID sklejony z literą i cyframi": wTagu(`a="x${GUID}${osiem}"`),
    "atrybut z listy w CDATA w tekście wspólnym": trafienia(zbudujZip(zWstawka(CZESCI, "xl/sharedStrings.xml", (x) => x.replace("<t>", `<t><![CDATA[<b width="1.${osiemnascie}">]]>`)))),
    "znacznik w komentarzu XML": sheet((x) => x.replace("?>", `?><!-- <b width="1.${osiemnascie}"> -->`)),
    "GUID w nawiasach w komentarzu XML": sheet((x) => x.replace("?>", `?><!-- ${GUID} -->`)),
  };
  for (const [opis, t] of Object.entries(przypadki)) assert.ok(cyfry(t), `${opis}: ${t.join(" | ")}`);
  // Prawdziwe wartości z listy przechodzą także z największą dozwoloną liczbą cyfr.
  assert.deepEqual(wTagu(`width="${"9".repeat(5)}.${"9".repeat(11)}"`), []);
  assert.deepEqual(wTagu(`panose="${"A".repeat(20)}"`), []);
  // Funkcja: CDATA i komentarze zostają, odstęp zamiast usuniętego fragmentu.
  assert.equal(bezAtrybutowTechnicznych(`<![CDATA[<b width="1.5">]]>`), `<![CDATA[<b width="1.5">]]>`);
  assert.equal(bezAtrybutowTechnicznych(`<!-- <b width="1.5"> --><b width="1.5"/>`), `<!-- <b width="1.5"> --><b />`);
  assert.equal(bezAtrybutowTechnicznych(`<a a="x${GUID}1"/>`), '<a a="x 1"/>');
});

// --- Wyjątek w regule cyfr: marginesy strony ------------------------------------------------------

// LibreOffice zapisuje marginesy strony z 15 cyframi po kropce. Wyjątek dotyczy tylko sześciu
// atrybutów elementu pageMargins i tylko postaci: opcjonalny minus, jedna cyfra, kropka, od 1 do 15 cyfr.
const MARGINES = z("0.", "7".repeat(15));
const MARGINESY = (wartosc) => ["left", "right", "top", "bottom", "header", "footer"].map((a) => `${a}="${wartosc}"`).join(" ");

test("wyjątek w regule cyfr: marginesy strony w pageMargins (jedna cyfra, kropka, do 15 cyfr) przechodzą", () => {
  const arkusz = (znacznik) => trafienia(zbudujZip(zWstawka(CZESCI, "xl/worksheets/sheet1.xml", (x) => x.replace("</worksheet>", `${znacznik}</worksheet>`))));
  assert.ok(trafienia12("x.xml", MARGINES).length > 0, "bez wyjątku sam margines łapie regułę 12+ cyfr");
  assert.deepEqual(arkusz(`<pageMargins ${MARGINESY(MARGINES)}/>`), [], "wszystkie sześć atrybutów, 15 cyfr po kropce");
  assert.deepEqual(arkusz(`<pageMargins ${MARGINESY(`-${MARGINES}`)}/>`), [], "z minusem");
  assert.deepEqual(arkusz(`<pageMargins ${MARGINESY("0.5")}/>`), [], "jedna cyfra po kropce");
  assert.deepEqual(arkusz(`<pageMargins ${MARGINESY("9.".concat("9".repeat(15)))}/>`), [], "największa dozwolona liczba cyfr");
  assert.deepEqual(arkusz(`<x:pageMargins ${MARGINESY(MARGINES)}/>`), [], "z przedrostkiem przestrzeni nazw");
  assert.deepEqual(arkusz(`<pageMargins left='${MARGINES}' top='${MARGINES}'/>`), [], "w apostrofach");
  assert.deepEqual(arkusz(`<pageMargins ${MARGINESY(MARGINES)}></pageMargins>`), [], "para znaczników");
  assert.equal(bezAtrybutowTechnicznych(`<pageMargins left="${MARGINES}" nieznany="1"/>`), '<pageMargins  nieznany="1"/>', "usuwa tylko atrybut z listy, zostawia odstęp");
});

test("wyjątek w regule cyfr: marginesy strony w innym elemencie, w innej postaci albo w innym atrybucie oblewają test", () => {
  const arkusz = (znacznik) => trafienia(zbudujZip(zWstawka(CZESCI, "xl/worksheets/sheet1.xml", (x) => x.replace("</worksheet>", `${znacznik}</worksheet>`))));
  const cyfry = (t) => t.length > 0 && t.every((x) => /ciąg \d+ cyfr$/.test(x));
  const przypadki = {
    "te same atrybuty w innym elemencie": arkusz(`<pageSetup ${MARGINESY(MARGINES)}/>`),
    "nazwa elementu bez wielkiej litery": arkusz(`<pagemargins left="${MARGINES}"/>`),
    "nazwa elementu przedłużona": arkusz(`<pageMarginsX left="${MARGINES}"/>`),
    "dwie cyfry przed kropką": arkusz(`<pageMargins left="1${MARGINES}"/>`),
    "16 cyfr po kropce": arkusz(`<pageMargins left="${MARGINES}7"/>`),
    "brak kropki": arkusz(`<pageMargins left="${"7".repeat(15)}"/>`),
    "kropka bez cyfr przed nią": arkusz(`<pageMargins left=".${"7".repeat(15)}"/>`),
    "dwa minusy": arkusz(`<pageMargins left="--${MARGINES}"/>`),
    "inny atrybut elementu": arkusz(`<pageMargins gora="${MARGINES}"/>`),
    "przedrostek w nazwie atrybutu": arkusz(`<pageMargins x:left="${MARGINES}"/>`),
    "atrybut doklejony do innego": arkusz(`<pageMargins xleft="${MARGINES}"/>`),
    "wartość z tekstem": arkusz(`<pageMargins left="${MARGINES}x"/>`),
    "wartość z literą przed cyframi": arkusz(`<pageMargins left="a${MARGINES}"/>`),
    "tekst elementu": arkusz(`<pageMargins>${MARGINES}</pageMargins>`),
    "w CDATA": arkusz(`<t><![CDATA[<pageMargins left="${MARGINES}"/>]]></t>`),
    "w komentarzu XML": arkusz(`<!-- <pageMargins left="${MARGINES}"/> -->`),
  };
  for (const [opis, t] of Object.entries(przypadki)) assert.ok(cyfry(t), `${opis}: ${t.join(" | ")}`);
  assert.equal(bezAtrybutowTechnicznych(`<pageSetup left="${MARGINES}"/>`), `<pageSetup left="${MARGINES}"/>`);
  assert.equal(bezAtrybutowTechnicznych(`<pageMargins left="1${MARGINES}"/>`), `<pageMargins left="1${MARGINES}"/>`);
});

// --- Wyjątek w regule cyfr: kąt gradientu w motywie ------------------------------------------------

// Numbers zapisuje w motywie kąt gradientu jako liczbę 8-cyfrową (kąt 270 stopni w jednostkach 1/60000, atrybut ang elementu a:lin).
// Wyjątek dotyczy tylko atrybutu ang elementu lin i tylko wartości z samych cyfr, od 1 do 8.
const KAT = z("1620", "0000");
const wMotywie = (znacznik) => trafienia(zbudujZip(zWstawka(zDanymiTechnicznymi(), "xl/theme/theme1.xml", (x) => x.replace("</a:theme>", `${znacznik}</a:theme>`))));

test("wyjątek w regule cyfr: kąt gradientu ang w elemencie lin (same cyfry, od 1 do 8) przechodzi", () => {
  assert.ok(trafienia8do11(KAT).length > 0, "bez wyjątku sam kąt łapie regułę 8–11 cyfr");
  assert.deepEqual(wMotywie(`<a:lin ang="${KAT}" scaled="1"/>`), [], "z przedrostkiem");
  assert.deepEqual(wMotywie(`<lin ang="${KAT}"/>`), [], "bez przedrostka");
  assert.deepEqual(wMotywie(`<a:lin scaled="0" ang='${KAT}'></a:lin>`), [], "w apostrofach, para znaczników");
  assert.deepEqual(wMotywie(`<a:lin ang="${"9".repeat(8)}"/>`), [], "największa dozwolona liczba cyfr");
  assert.deepEqual(wMotywie(`<a:lin ang="5"/>`), [], "jedna cyfra");
  assert.equal(bezAtrybutowTechnicznych(`<a:lin ang="${KAT}" scaled="1"/>`), '<a:lin  scaled="1"/>');
});

test("wyjątek w regule cyfr: ang w innym elemencie, 9 cyfr, kropka, minus i inny atrybut elementu lin oblewają test", () => {
  const cyfry = (t) => t.length > 0 && t.every((x) => /ciąg \d+ cyfr$/.test(x));
  const przypadki = {
    "9 cyfr": wMotywie(`<a:lin ang="${"1".repeat(9)}"/>`),
    "ang w innym elemencie": wMotywie(`<a:gs ang="${KAT}"/>`),
    "ang w elemencie o dłuższej nazwie": wMotywie(`<a:linX ang="${KAT}"/>`),
    "ang w elemencie lin z wielką literą": wMotywie(`<a:Lin ang="${KAT}"/>`),
    "inny atrybut z 8 cyframi w lin": wMotywie(`<a:lin inny="${KAT}"/>`),
    "atrybut doklejony do ang": wMotywie(`<a:lin xang="${KAT}"/>`),
    "ang z przedrostkiem": wMotywie(`<a:lin a:ang="${KAT}"/>`),
    "ang z kropką": wMotywie(`<a:lin ang="${KAT}.5"/>`),
    "ang z kropką przed cyframi": wMotywie(`<a:lin ang="1.${KAT}"/>`),
    "ang z minusem": wMotywie(`<a:lin ang="-${KAT}"/>`),
    "ang z tekstem": wMotywie(`<a:lin ang="${KAT} x"/>`),
    "cyfry w tekście elementu": wMotywie(`<a:lin ang="1">${KAT}</a:lin>`),
    "w CDATA": wMotywie(`<t><![CDATA[<a:lin ang="${KAT}"/>]]></t>`),
    "w komentarzu XML": wMotywie(`<!-- <a:lin ang="${KAT}"/> -->`),
  };
  for (const [opis, t] of Object.entries(przypadki)) assert.ok(cyfry(t), `${opis}: ${t.join(" | ")}`);
  assert.equal(bezAtrybutowTechnicznych(`<a:gs ang="${KAT}"/>`), `<a:gs ang="${KAT}"/>`);
  assert.equal(bezAtrybutowTechnicznych(`<a:lin ang="${"1".repeat(9)}"/>`), `<a:lin ang="${"1".repeat(9)}"/>`);
});

// --- Wyjątek: pusta lista osób z Arkuszy Google ---------------------------------------------------

const ADRES_PRZESTRZENI = "http://schemas.microsoft.com/office/spreadsheetml/2018/threadedcomments";
const NS_OSOB = `xmlns:x18tc="${ADRES_PRZESTRZENI}"`;
const OSOBA = `<x18tc:person displayName="x" id="{${"0".repeat(8)}-0000-0000-0000-${"0".repeat(12)}}" userId="y" providerId="None"/>`;
const TYP_OSOBY = "http://schemas.microsoft.com/office/2017/10/relationships/person";
const naglowekXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

// Skoroszyt z częścią osób pod daną nazwą; relacja typu „person” do niej tylko na życzenie.
function zOsobami(tresc, { nazwa = "xl/persons/person.xml", typ = TYP_OSOBY } = {}) {
  const czesci = typ
    ? zWstawka(CZESCI, "xl/_rels/workbook.xml.rels", (x) => x.replace("</Relationships>", `<Relationship Id="rId9" Type="${typ}" Target="${nazwa.replace(/^xl\//, "")}"/></Relationships>`))
    : CZESCI;
  return trafienia(zbudujZip([...czesci, { nazwa, bajty: tresc }]));
}

test("wyjątek: lista osób bez żadnej osoby (Arkusze Google) przechodzi, także z relacją typu person", () => {
  const brak = [];
  assert.deepEqual(zOsobami(`${naglowekXml}<x18tc:personList ${NS_OSOB}/>`), brak, "element pusty z relacją i deklaracją");
  assert.deepEqual(zOsobami(`<x18tc:personList ${NS_OSOB}/>`, { typ: null }), brak, "bez relacji, bez deklaracji XML");
  assert.deepEqual(zOsobami(`<x18tc:personList ${NS_OSOB}></x18tc:personList>`), brak, "pusta para znaczników");
  assert.deepEqual(zOsobami(`${naglowekXml}\n<x18tc:personList ${NS_OSOB}>\n  </x18tc:personList>\n`), brak, "odstępy w środku i na końcu");
  assert.deepEqual(zOsobami(`<personList xmlns="${ADRES_PRZESTRZENI}"/>`), brak, "bez przedrostka");
  assert.deepEqual(zOsobami(`\uFEFF${naglowekXml}<x18tc:personList ${NS_OSOB}/>`), brak, "z BOM");
  assert.deepEqual(zOsobami(`<x18tc:personList ${NS_OSOB}/>`, { nazwa: "xl/ukryte/a.xml" }), brak, "relacja person do części o innej nazwie");
});

test("wyjątek: lista osób z choćby jednym elementem osoby albo inną treścią oblewa test", () => {
  const oczekiwany = [`wpis ${CZESCI.length + 1}: komentarze, historia zmian albo lista osób`];
  assert.deepEqual(zOsobami(`<x18tc:personList ${NS_OSOB}>${OSOBA}</x18tc:personList>`), oczekiwany, "jedna osoba w parze znaczników");
  assert.deepEqual(zOsobami(`<x18tc:personList ${NS_OSOB}>\n ${OSOBA}\n ${OSOBA}</x18tc:personList>`), oczekiwany, "dwie osoby");
  assert.deepEqual(zOsobami(`<x18tc:personList ${NS_OSOB}><x18tc:person/></x18tc:personList>`), oczekiwany, "pusty element osoby");
  assert.deepEqual(zOsobami(`<x18tc:personList ${NS_OSOB}><x18tc:person></x18tc:person></x18tc:personList>`), oczekiwany, "para znaczników osoby");
  assert.deepEqual(zOsobami(`<x18tc:personList ${NS_OSOB}><x18tc:extLst/></x18tc:personList>`), oczekiwany, "inny element wewnątrz listy");
  assert.deepEqual(zOsobami(`<x18tc:personList ${NS_OSOB}>tekst</x18tc:personList>`), oczekiwany, "tekst w liście");
  assert.deepEqual(zOsobami(`<x18tc:personList ${NS_OSOB}><!-- x --></x18tc:personList>`), oczekiwany, "komentarz XML w liście");
  assert.deepEqual(zOsobami(`<x18tc:personList ${NS_OSOB}><![CDATA[]]></x18tc:personList>`), oczekiwany, "CDATA w liście");
  assert.deepEqual(zOsobami(`<x18tc:personList ${NS_OSOB} nazwa="x"/>`), oczekiwany, "atrybut inny niż deklaracja przestrzeni nazw");
  assert.deepEqual(zOsobami(`<x/>`), oczekiwany, "inny element główny");
  assert.deepEqual(zOsobami(`<x18tc:personList ${NS_OSOB}/><x18tc:personList ${NS_OSOB}/>`), oczekiwany, "dwa elementy główne");
  assert.deepEqual(zOsobami(`<x18tc:personList ${NS_OSOB}/>${OSOBA}`), oczekiwany, "osoba po liście");
  assert.deepEqual(zOsobami(`<!-- x --><x18tc:personList ${NS_OSOB}/>`), oczekiwany, "komentarz przed listą");
  // Pusta lista nie ratuje części, która jest też komentarzami, wątkami albo historią zmian.
  for (const nazwa of ["xl/comments1.xml", "xl/threadedComments/threadedComment1.xml", "xl/revisions/userNames.xml"]) {
    assert.deepEqual(zOsobami(`<x18tc:personList ${NS_OSOB}/>`, { nazwa, typ: null }), oczekiwany, nazwa);
  }
  for (const typ of ["relationships/comments", "relationships/threadedComment", "relationships/usernames"]) {
    assert.deepEqual(zOsobami(`<x18tc:personList ${NS_OSOB}/>`, { nazwa: "xl/ukryte/a.xml", typ: `http://x/${typ}` }), oczekiwany, typ);
  }
  // Lista osób pod nazwą z katalogu persons/ bez relacji i pusta przechodzi tak samo jak z relacją.
  assert.deepEqual(zOsobami(`<x18tc:personList ${NS_OSOB}/>`, { typ: null }), []);
  // Wyjątek obejmuje tylko listę osób: pole osobowe w innej części nadal oblewa.
  assert.equal(trafienia(zbudujZip([...CZESCI, { nazwa: "docProps/core.xml", bajty: rdzen("<dc:creator>ktos</dc:creator>") }])).length, 1);
});

// --- Dalsze luki w sprawdzaniu: części właściwości, CDATA i encje, osoby, części binarne --------------

const rdzen = (tresc) => `<?xml version="1.0"?><cp:coreProperties xmlns:cp="x" xmlns:dc="y">${tresc}</cp:coreProperties>`;
const relacjaPakietu = (typ, cel) => `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${typ}" Target="${cel}"/></Relationships>`;
const TYP_RDZENIA = "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties";

test("arkusze z programów: pola osobowe w części wskazanej relacją, także poza docProps/", () => {
  const dodane = (nazwaCzesci, typ, tresc) => [
    ...CZESCI.map((c) => (c.nazwa === "_rels/.rels" ? { ...c, bajty: wTekscie(c.bajty).replace("</Relationships>", `<Relationship Id="rId9" Type="${typ}" Target="${nazwaCzesci}"/></Relationships>`) } : c)),
    { nazwa: nazwaCzesci, bajty: tresc },
  ];
  const poza = dodane("meta/wlasciwosci.xml", TYP_RDZENIA, rdzen("<dc:creator>ktos</dc:creator>"));
  assert.deepEqual(trafienia(zbudujZip(poza)), [`wpis ${CZESCI.length + 1}: niepuste pole creator`]);
  const absolutny = dodane("meta/wlasciwosci.xml", TYP_RDZENIA, rdzen("<dc:creator>ktos</dc:creator>")).map((c) => (c.nazwa === "_rels/.rels" ? { ...c, bajty: wTekscie(c.bajty).replace('Target="meta/', 'Target="/META/') } : c));
  assert.deepEqual(trafienia(zbudujZip(absolutny)), [`wpis ${CZESCI.length + 1}: niepuste pole creator`], "cel bezwzględny i inna wielkość liter");
  const rozszerzone = dodane("meta/aplikacja.xml", "http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties", "<Properties><Company>Firma</Company></Properties>");
  assert.deepEqual(trafienia(zbudujZip(rozszerzone)), [`wpis ${CZESCI.length + 1}: niepuste pole Company`]);
  // Ta sama część bez relacji do właściwości i poza docProps/ nie jest sprawdzana jako właściwości.
  const bezRelacji = [...CZESCI, { nazwa: "meta/wlasciwosci.xml", bajty: rdzen("<dc:creator>ktos</dc:creator>") }];
  assert.deepEqual(trafienia(zbudujZip(bezRelacji)), []);
});

test("arkusze z programów: pole z CDATA, encjami i komentarzem jest odczytane po odkodowaniu", () => {
  const pole = (tresc) => trafienia(zbudujZip([...CZESCI, { nazwa: "docProps/core.xml", bajty: rdzen(tresc) }]));
  const wpis = CZESCI.length + 1;
  assert.deepEqual(pole("<dc:creator><![CDATA[ktos]]></dc:creator>"), [`wpis ${wpis}: niepuste pole creator`]);
  assert.deepEqual(pole("<dc:creator>&#107;tos</dc:creator>"), [`wpis ${wpis}: niepuste pole creator`]);
  assert.deepEqual(pole("<dc:creator>&#x6b;tos</dc:creator>"), [`wpis ${wpis}: niepuste pole creator`]);
  assert.deepEqual(pole("<dc:creator>k<!-- - -->tos</dc:creator>"), [`wpis ${wpis}: niepuste pole creator`]);
  assert.deepEqual(pole('<dc:creator xsi:type="x">ktos</dc:creator>'), [`wpis ${wpis}: niepuste pole creator`]);
  assert.deepEqual(pole("<dc:creator><b>ktos</b></dc:creator>"), [`wpis ${wpis}: niepuste pole creator`]);
  assert.deepEqual(pole("<dc:creator><![CDATA[&amp;]]></dc:creator>"), [`wpis ${wpis}: niepuste pole creator`]);
  // Pole puste w każdym zapisie przechodzi.
  for (const puste of ["<dc:creator></dc:creator>", "<dc:creator/>", "<dc:creator> </dc:creator>", "<dc:creator><![CDATA[]]></dc:creator>", "<dc:creator>&#32;&#x20;</dc:creator>", "<dc:creator><!--x--></dc:creator>"]) {
    assert.deepEqual(pole(puste), [], puste);
  }
  // Z dozwoloną wartością (lista pusta w repozytorium) przechodzi tylko wpisana na listę.
  DOZWOLONE_POLA_AUTORA.add("autor");
  try {
    assert.deepEqual(pole("<dc:creator>autor</dc:creator>"), []);
    assert.deepEqual(pole("<dc:creator><![CDATA[autor]]></dc:creator>"), []);
    assert.equal(pole("<dc:creator>inny</dc:creator>").length, 1);
  } finally {
    DOZWOLONE_POLA_AUTORA.delete("autor");
  }
  assert.equal(DOZWOLONE_POLA_AUTORA.size, 0, "wyjątki dopisuje prowadzący sesję po sprawdzeniu pliku, z osobną decyzją");
});

test("arkusze z programów: nazwa użytkownika w fileSharing, historia zmian, osoby, wątki i komentarze pod dowolną ścieżką", () => {
  const dodaj = (nazwa, tresc) => trafienia(zbudujZip([...CZESCI, { nazwa, bajty: tresc }]));
  const wpis = CZESCI.length + 1;
  const komentarze = "komentarze, historia zmian albo lista osób";
  // fileSharing w skoroszycie (część istniejąca), z odstępami, w apostrofach i z przedrostkiem.
  for (const znacznik of ['<fileSharing userName="ktos"/>', "<fileSharing  readOnlyRecommended=\"1\" userName='ktos'/>", '<x:fileSharing userName="&#107;tos"/>']) {
    const czesci = zWstawka(CZESCI, "xl/workbook.xml", (x) => x.replace("<sheets>", `${znacznik}<sheets>`));
    assert.deepEqual(trafienia(zbudujZip(czesci)), [`wpis ${numer(CZESCI, "xl/workbook.xml")}: nazwa użytkownika w fileSharing`], znacznik);
  }
  for (const pusty of ['<fileSharing userName=""/>', '<fileSharing readOnlyRecommended="1"/>']) {
    assert.deepEqual(trafienia(zbudujZip(zWstawka(CZESCI, "xl/workbook.xml", (x) => x.replace("<sheets>", `${pusty}<sheets>`)))), [], pusty);
  }
  // Części według nazwy: komentarze w dowolnym katalogu, wątki, osoby, historia zmian.
  for (const nazwa of ["xl/comments1.xml", "xl/comments/comment1.xml", "xl/Comments12.xml", "xl/threadedComments/threadedComment1.xml", "xl/persons/person.xml", "xl/revisions/userNames.xml", "xl/revisions/revisionHeaders.xml", "inny/comments.xml"]) {
    assert.deepEqual(dodaj(nazwa, "<x/>"), [`wpis ${wpis}: ${komentarze}`], nazwa);
  }
  // Część o niewinnej nazwie wskazana relacją o typie komentarzy, wątków, osób albo historii zmian.
  for (const typ of ["relationships/comments", "relationships/usernames", "relationships/revisionHeaders", "relationships/revisionLog", "relationships/threadedComment", "relationships/person"]) {
    const czesci = [
      ...CZESCI.map((c) => (c.nazwa === "xl/_rels/workbook.xml.rels" ? { ...c, bajty: wTekscie(c.bajty).replace("</Relationships>", `<Relationship Id="rId9" Type="http://x/${typ}" Target="ukryte/a.xml"/></Relationships>`) } : c)),
      { nazwa: "xl/ukryte/a.xml", bajty: "<x/>" },
    ];
    assert.deepEqual(trafienia(zbudujZip(czesci)), [`wpis ${CZESCI.length + 1}: ${komentarze}`], typ);
  }
  assert.deepEqual(dodaj("xl/ukryte/a.xml", "<x/>"), [], "ta sama część bez relacji i bez nazwy komentarzy");
});

test("arkusze z programów: właściwości własne: bez żadnej właściwości przechodzą, z właściwością oblewają", () => {
  const wpis = CZESCI.length + 1;
  const wlasne = (tresc, nazwa = "docProps/custom.xml") => trafienia(zbudujZip([...CZESCI, { nazwa, bajty: tresc }]));
  assert.deepEqual(wlasne('<?xml version="1.0"?><Properties xmlns="x"/>'), []);
  assert.deepEqual(wlasne('<?xml version="1.0"?><Properties xmlns="x"></Properties>'), []);
  assert.deepEqual(wlasne('<Properties xmlns="x"><property fmtid="a" pid="2" name="Autor"><vt:lpwstr>ktos</vt:lpwstr></property></Properties>'), [`wpis ${wpis}: własne właściwości dokumentu`]);
  assert.deepEqual(wlasne('<Properties xmlns="x"><op:property name="a"/></Properties>'), [`wpis ${wpis}: własne właściwości dokumentu`]);
  // Część wskazana relacją custom-properties spoza docProps/.
  const poRelacji = [
    ...CZESCI.map((c) => (c.nazwa === "_rels/.rels" ? { ...c, bajty: wTekscie(c.bajty).replace("</Relationships>", '<Relationship Id="rId9" Type="http://x/relationships/custom-properties" Target="meta/w.xml"/></Relationships>') } : c)),
    { nazwa: "meta/w.xml", bajty: '<Properties xmlns="x"><property name="a"/></Properties>' },
  ];
  assert.deepEqual(trafienia(zbudujZip(poRelacji)), [`wpis ${CZESCI.length + 1}: własne właściwości dokumentu`]);
});

test("arkusze z programów: część binarna, część spoza .xml, .rels i .vml oraz część, która nie jest tekstem UTF-8, oblewają test", () => {
  const wpis = CZESCI.length + 1;
  const dodaj = (nazwa, bajty) => trafienia(zbudujZip([...CZESCI, { nazwa, bajty }]));
  const binarna = "część spoza .xml, .rels i .vml";
  for (const nazwa of ["xl/printerSettings/printerSettings1.bin", "docProps/thumbnail.jpeg", "xl/media/image1.png", "xl/embeddings/a.xlsx", "xl/theme/theme1.XML.bak"]) {
    assert.deepEqual(dodaj(nazwa, new Uint8Array([0x00, 0x01, 0x02])), [`wpis ${wpis}: ${binarna}`], nazwa);
  }
  // Dozwolone rozszerzenia (także wielkimi literami), w tym .vml.
  for (const nazwa of ["xl/drawings/vmlDrawing1.vml", "xl/theme/theme1.xml", "xl/_rels/a.xml.RELS", "xl/x.XML"]) assert.deepEqual(dodaj(nazwa, "<x/>"), [], nazwa);
  // Część .xml, która nie jest poprawnym UTF-8, albo ma znak zerowy (UTF-16 bez BOM).
  const nieTekst = "część nie jest tekstem UTF-8 bez znaku zerowego";
  assert.deepEqual(dodaj("xl/a.xml", new Uint8Array([0x3c, 0xff, 0xfe, 0x3e])), [`wpis ${wpis}: ${nieTekst}`]);
  assert.deepEqual(dodaj("xl/a.xml", new Uint8Array(Buffer.from("<x/>", "utf16le"))), [`wpis ${wpis}: ${nieTekst}`]);
  assert.deepEqual(dodaj("xl/a.xml", new Uint8Array([0xef, 0xbb, 0xbf, 0x3c, 0x78, 0x2f, 0x3e])), [], "UTF-8 z BOM");
  // Wpis katalogu bez zawartości nie jest częścią.
  assert.deepEqual(dodaj("xl/pusty/", new Uint8Array(0)), []);
});

test("arkusze z programów: komunikat o trafieniu nie zawiera nazwy części ani treści z pliku", () => {
  const znacznik = "UNIKAT-NAZWY";
  const czesci = [
    ...CZESCI,
    { nazwa: `docProps/${znacznik}.bin`, bajty: new Uint8Array([1]) },
    { nazwa: `xl/${znacznik}/comments/a.xml`, bajty: "<x/>" },
    { nazwa: `docProps/${znacznik}.xml`, bajty: rdzen(`<dc:creator>${znacznik}</dc:creator><dc:subject>${DWANASCIE}</dc:subject><dc:title>${ADRES}</dc:title>`) },
    { nazwa: `xl/${znacznik}.xml`, bajty: `<x a="${SCIEZKA_PROBNA}"/>` },
  ];
  const t = trafieniaXlsx("a.xlsx", zbudujZip(czesci));
  assert.ok(t.length >= 6, t.join("\n"));
  for (const linia of t) {
    assert.doesNotMatch(linia, new RegExp(znacznik), "nazwa części");
    assert.ok(!linia.includes(AUTOR) && !linia.includes(ADRES) && !linia.includes(DWANASCIE) && !linia.includes(SCIEZKA_PROBNA), "treść pola");
    assert.match(linia.replace(/^a\.xlsx!/, ""), /^(?:wpis \d+|nazwy części, komentarze i pola dodatkowe): /);
  }
  // Nazwa części jest tekstem z pliku: ciąg cyfr w samej nazwie to trafienie w nagłówkach ZIP-a, bez nazwy.
  const wNazwie = trafienia(zbudujZip([...CZESCI, { nazwa: `docProps/${DWANASCIE}.xml`, bajty: "<x/>" }]));
  assert.deepEqual(wNazwie, ["nazwy części, komentarze i pola dodatkowe: ciąg 12 cyfr"]);
});

test("arkusze z programów: wszystkie części i nagłówki są sprawdzane (ciągi cyfr, adresy e-mail, ścieżki dysku)", () => {
  const dodane = (tresc, nazwa = "docProps/core.xml") => trafienia(zbudujZip([...CZESCI, { nazwa, bajty: rdzen(tresc) }]));
  const wpis = `wpis ${CZESCI.length + 1}`;
  assert.deepEqual(dodane("<dcterms:created>2026-11-27T10:00:00Z</dcterms:created>"), [], "zwykła data");
  assert.deepEqual(dodane(`<x>${DWANASCIE}</x>`), [`${wpis}: ciąg 12 cyfr`]);
  assert.deepEqual(dodane(`<x>${DZIEWIEC}</x>`), [`${wpis}: ciąg 9 cyfr`]);
  assert.deepEqual(dodane(`<x>${ADRES}</x>`), [`${wpis}: adres e-mail`]);
  assert.deepEqual(dodane(`<x>${["590", "000", "000", "000", "000", "099"].join(" ")}</x>`), [`${wpis}: możliwy PPE`]);
  assert.deepEqual(dodane(`<x>${["C:", "Users", "ktos"].join("\\")}</x>`), [`${wpis}: ścieżka dysku`]);
  assert.deepEqual(dodane(`<x>${["", "", "serwer", "udzial"].join("\\")}</x>`), [`${wpis}: ścieżka dysku`], "ścieżka sieciowa");
  assert.deepEqual(dodane("<x>file:///dane/a.xlsx</x>"), [`${wpis}: ścieżka dysku`]);
  assert.deepEqual(dodane('<x xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">http://x/y</x>'), [], "adres WWW to nie ścieżka dysku");
  // Fikcyjny PPE z generatora jest dozwolony w każdej części; inny numer w takiej samej postaci nie.
  assert.deepEqual(dodane(`<x>${PPE_FIKCYJNE[0]}</x>`), []);
  assert.deepEqual(dodane(`<x>${PPE_FIKCYJNE[0].slice(0, -2)}99</x>`), [`${wpis}: ciąg 18 cyfr`, `${wpis}: możliwy PPE`]);
  // Komentarz wpisu, pole dodatkowe i komentarz ZIP-a to też tekst do sprawdzenia.
  const naglowki = "nazwy części, komentarze i pola dodatkowe";
  assert.deepEqual(trafienia(zbudujZip([...CZESCI, { nazwa: "docProps/a.xml", bajty: "<x/>", komentarz: ADRES }])), [`${naglowki}: adres e-mail`]);
  assert.deepEqual(trafienia(zbudujZip([...CZESCI, { nazwa: "docProps/a.xml", bajty: "<x/>", dodatkowe: DWANASCIE }])), [`${naglowki}: ciąg 12 cyfr`]);
  assert.deepEqual(trafienia(zbudujZip(CZESCI, { komentarzZip: ADRES })), [`${naglowki}: adres e-mail`], "komentarz ZIP-a");
});

test("arkusze z programów: pola autora puste albo z samymi odstępami przechodzą, tytuł jest polem osobowym", () => {
  const jakoCore = (tresc) => zbudujZip([...CZESCI, { nazwa: "docProps/core.xml", bajty: `<cp:coreProperties xmlns:cp="x" xmlns:dc="y">${tresc}</cp:coreProperties>` }]);
  assert.deepEqual(trafienia(jakoCore("<dc:creator></dc:creator><cp:lastModifiedBy>  </cp:lastModifiedBy><dc:title/>")), []);
  assert.equal(trafienia(jakoCore("<dc:title>Zestawienie</dc:title>")).length, 1);
});

test("arkusze z programów: inny plik binarny, plik nie do rozpakowania i podkatalog oblewają test", () => {
  const obraz = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]);
  const wynik = wKatalogu({ "dobry.xlsx": OSMINY.xlsx, "obraz.png": obraz, "wzorzec.zip": OSMINY.xlsx, "notatki.md": "opis" }, trafieniaKataloguArkuszy);
  assert.deepEqual(wynik.sort(), ["obraz.png: niedozwolony plik w katalogu arkuszy z programów", "wzorzec.zip: niedozwolony plik w katalogu arkuszy z programów"]);

  const ucieta = OSMINY.xlsx.slice(0, OSMINY.xlsx.length - 40);
  const zepsute = wKatalogu({ "ucieta.xlsx": ucieta, "losowe.xlsx": new Uint8Array([1, 2, 3, 4, 5]), "pusty.xlsx": new Uint8Array(0) }, trafieniaKataloguArkuszy);
  assert.equal(zepsute.length, 3);
  for (const t of zepsute) assert.match(t, /^[a-z]+\.xlsx: nie da się rozpakować \(/);

  assert.deepEqual(wKatalogu({ "podkatalog/a.xlsx": OSMINY.xlsx }, trafieniaKataloguArkuszy), ["podkatalog: niedozwolony podkatalog w katalogu arkuszy z programów"]);
  // Komunikat o błędzie nie zawiera treści pliku ani nazw jego części.
  assert.ok(zepsute.every((t) => !/docProps|xl\//.test(t)));
});

test("rozpakowanie plików z programów: deskryptor danych, pola dodatkowe, komentarze i dowolna kolejność wpisów", () => {
  const czesci = CZESCI;
  const nazwy = czesci.map((c) => c.nazwa).sort();
  const wynik = (zip) => rozpakujZip(zip).wpisy.map((w) => w.nazwa).sort();
  assert.deepEqual(wynik(zbudujZip(czesci)), nazwy);
  assert.deepEqual(wynik(zbudujZip(czesci.map((c) => ({ ...c, deskryptor: true })))), nazwy, "deskryptor danych");
  assert.deepEqual(wynik(zbudujZip(czesci.map((c) => ({ ...c, metoda: 0 })))), nazwy, "bez kompresji");
  assert.deepEqual(wynik(zbudujZip(czesci.map((c) => ({ ...c, dodatkowe: new Uint8Array([0x55, 0x54, 0x01, 0x00, 0x03]) })))), nazwy, "pole dodatkowe");
  assert.deepEqual(wynik(zbudujZip(czesci, { odwroc: true, komentarzZip: "komentarz" })), nazwy, "odwrócona kolejność i komentarz");
  const calosc = rozpakujZip(zbudujZip(czesci.map((c) => ({ ...c, komentarz: "k" })), { komentarzZip: "komentarz" }));
  assert.equal(new TextDecoder().decode(calosc.komentarzZip), "komentarz");
  assert.deepEqual(calosc.wpisy.map((w) => [w.nazwa, [...w.bajty]]), czesci.map((c) => [c.nazwa, [...c.bajty]]), "zawartość bez zmian");
  // Strict: każde naruszenie to wyjątek, nie ciche pominięcie.
  for (const [opis, zip] of [
    ["szyfrowanie", zbudujZip(czesci.map((c, i) => (i === 0 ? { ...c, flagi: 1 } : c)))],
    ["metoda 9", zbudujZip(czesci.map((c, i) => (i === 0 ? { ...c, metoda: 9, spakowane: c.bajty } : c)))],
    ["zła suma CRC", zbudujZip(czesci.map((c, i) => (i === 0 ? { ...c, crc: 1 } : c)))],
    ["zły rozmiar", zbudujZip(czesci.map((c, i) => (i === 0 ? { ...c, rozmiar: c.bajty.length + 1 } : c)))],
    ["ZIP64 w wpisie", zbudujZip(czesci.map((c, i) => (i === 0 ? { ...c, zip64Wpis: true } : c)))],
    ["ZIP64 w rekordzie końca", zbudujZip(czesci, { zip64Koniec: true })],
    ["wiele dysków", zbudujZip(czesci, { wielodyskowy: true })],
    ["ucięty plik", zbudujZip(czesci, { obetnij: 10 })],
  ]) assert.throws(() => rozpakujZip(zip), Error, opis);
});

// --- Układ ZIP-a, nagłówki lokalne, wyjątki atrybutów tylko w częściach XML --------------------------------

// Pola dodatkowe nagłówka lokalnego takie jak w plikach z programów: pole Excela (identyfikator, rozmiar i
// dane, w tym zera jako wypełnienie) i zerowe pole ZIP64 z Numbers.
const poleExcela = () => {
  const dane = new Uint8Array(516);
  dane.set([40, 160, 0, 2]);
  return Uint8Array.from([0x20, 0xa2, 0x04, 0x02, ...dane]);
};
const poleZip64Zerowe = () => Uint8Array.from([1, 0, 16, 0, ...new Uint8Array(16)]);
const UKLAD = "układ ZIP-a";
const NAGLOWKI = "nazwy części, komentarze i pola dodatkowe";

test("układ ZIP-a: wpisy bez luk, pola dodatkowe nagłówków lokalnych z Excela i Numbers i deskryptor danych przechodzą", () => {
  assert.deepEqual(trafienia(zbudujZip(CZESCI)), []);
  assert.deepEqual(trafienia(zbudujZip(CZESCI.map((c) => ({ ...c, deskryptor: true })))), [], "deskryptor danych");
  assert.deepEqual(trafienia(zbudujZip(CZESCI.map((c) => ({ ...c, metoda: 0 })))), [], "bez kompresji");
  assert.deepEqual(trafienia(zbudujZip(CZESCI.map((c) => ({ ...c, dodatkoweLokalne: poleExcela() })))), [], "pole Excela z zerami jako wypełnieniem");
  assert.deepEqual(trafienia(zbudujZip(CZESCI.map((c) => ({ ...c, dodatkoweLokalne: poleZip64Zerowe() })))), [], "zerowe pole ZIP64 z Numbers");
  assert.deepEqual(trafienia(zbudujZip(CZESCI.map((c) => ({ ...c, dodatkoweLokalne: poleExcela(), deskryptor: true })))), []);
  assert.deepEqual(trafienia(zbudujZip(CZESCI, { odwroc: true })), [], "wpisy w odwrotnej kolejności w katalogu, ale zwarte w pliku");
  assert.deepEqual(trafienia(zbudujZip(CZESCI.map((c) => ({ ...c, zip64Wpis: false, dodatkowe: poleZip64Zerowe() })))), [], "to samo pole w katalogu i w nagłówku lokalnym");
});

test("układ ZIP-a: bajty przed pierwszym wpisem, osierocony wpis, bajty między danymi a katalogiem i bajty przed rekordem końca oblewają test", () => {
  assert.deepEqual(trafienia(zbudujZip(CZESCI, { przed: new Uint8Array([1, 2, 3]) })), [`${UKLAD}: bajty przed pierwszym wpisem`]);
  // Osierocony wpis (stara kopia części bez odnośnika w katalogu centralnym) w trzech miejscach pliku.
  const kopia = { ...CZESCI[0], bezKatalogu: true };
  assert.deepEqual(trafienia(zbudujZip([CZESCI[0], CZESCI[1], kopia, ...CZESCI.slice(2)])), [`${UKLAD}: bajty między wpisami`], "między wpisami");
  assert.deepEqual(trafienia(zbudujZip([kopia, ...CZESCI])), [`${UKLAD}: bajty przed pierwszym wpisem`], "przed pierwszym wpisem");
  assert.deepEqual(trafienia(zbudujZip([...CZESCI, kopia])), [`${UKLAD}: bajty między ostatnim wpisem a katalogiem centralnym`], "przed katalogiem");
  assert.deepEqual(trafienia(zbudujZip([CZESCI[0], { ...CZESCI[1], bezKatalogu: true, deskryptor: true }, ...CZESCI.slice(2)])), [`${UKLAD}: bajty między wpisami`], "osierocony wpis z deskryptorem");
  assert.deepEqual(trafienia(zbudujZip(CZESCI, { poDanych: new Uint8Array([9]) })), [`${UKLAD}: bajty między ostatnim wpisem a katalogiem centralnym`]);
  // Jeden bajt w dowolnym miejscu to trafienie, niezależnie od liczby bajtów i od tego, że katalog się zgadza.
  assert.deepEqual(trafienia(zbudujZip(CZESCI.map((c) => ({ ...c, deskryptor: true })), { przed: new Uint8Array(1) })), [`${UKLAD}: bajty przed pierwszym wpisem`]);
  // Bajty między katalogiem centralnym a rekordem końca: wstawione do gotowego pliku bez komentarza.
  const zip = zbudujZip(CZESCI);
  const poczatekRekordu = zip.length - 22;
  const zWstawka = new Uint8Array([...zip.subarray(0, poczatekRekordu), 7, 7, ...zip.subarray(poczatekRekordu)]);
  assert.deepEqual(trafienia(zWstawka), [`${UKLAD}: bajty między katalogiem centralnym a rekordem końca`]);
  // Opis trafienia nie zawiera nazw części ani treści.
  assert.ok(trafieniaXlsx("a.xlsx", zbudujZip(CZESCI, { przed: new Uint8Array([1]) })).every((t) => /^a\.xlsx!układ ZIP-a: bajty przed pierwszym wpisem$/.test(t)));
});

test("nagłówek lokalny: nazwa inna niż w katalogu centralnym oblewa test, pole dodatkowe jest sprawdzane tak samo jak pole w katalogu", () => {
  assert.deepEqual(trafienia(zbudujZip(CZESCI.map((c, i) => (i === 0 ? { ...c, nazwaLokalna: "xl/inna.xml" } : c)))), ["wpis 1: nazwa w nagłówku lokalnym inna niż w katalogu"]);
  // Ta sama długość, inne bajty.
  const rowna = CZESCI[1].nazwa.replace(/.$/, "x");
  assert.notEqual(rowna, CZESCI[1].nazwa);
  assert.deepEqual(trafienia(zbudujZip(CZESCI.map((c, i) => (i === 1 ? { ...c, nazwaLokalna: rowna } : c)))), ["wpis 2: nazwa w nagłówku lokalnym inna niż w katalogu"]);
  // Reguły nagłówków obejmują nazwę lokalną i lokalne pole dodatkowe (login jako adres, ciąg cyfr, ścieżka dysku).
  const lokalne = (dodatkowe) => trafienia(zbudujZip(CZESCI.map((c, i) => (i === 0 ? { ...c, dodatkoweLokalne: dodatkowe } : c))));
  assert.deepEqual(lokalne(ADRES), [`${NAGLOWKI}: adres e-mail`], "adres e-mail w lokalnym polu dodatkowym");
  assert.deepEqual(lokalne(DWANASCIE), [`${NAGLOWKI}: ciąg 12 cyfr`]);
  assert.deepEqual(lokalne(DZIEWIEC), [`${NAGLOWKI}: ciąg 9 cyfr`]);
  assert.deepEqual(lokalne(SCIEZKA_PROBNA), [`${NAGLOWKI}: ścieżka dysku`]);
  assert.deepEqual(lokalne(Uint8Array.from([...poleExcela(), ...new TextEncoder().encode(ADRES)])), [`${NAGLOWKI}: adres e-mail`], "adres po polu Excela");
  assert.deepEqual(trafienia(zbudujZip(CZESCI.map((c, i) => (i === 0 ? { ...c, nazwaLokalna: `docProps/${DWANASCIE}.xml` } : c)))).sort(), [`${NAGLOWKI}: ciąg 12 cyfr`, "wpis 1: nazwa w nagłówku lokalnym inna niż w katalogu"].sort(), "ciąg cyfr w nazwie lokalnej");
});

const OSIEM = "7".repeat(8);
const KROPKA_15 = z("0.", "7".repeat(15));

test("wyjątki atrybutów technicznych nie działają na nagłówkach ZIP-a: ang, pageMargins i GUID w nazwie, komentarzu i polu dodatkowym oblewają test", () => {
  const kat = `<a:lin ang="${OSIEM}"/>`;
  assert.deepEqual(trafienia(zbudujZip(CZESCI, { komentarzZip: kat })), [`${NAGLOWKI}: ciąg 8 cyfr`], "kąt gradientu w komentarzu ZIP-a");
  assert.deepEqual(trafienia(zbudujZip([...CZESCI, { nazwa: "docProps/a.xml", bajty: "<x/>", komentarz: kat }])), [`${NAGLOWKI}: ciąg 8 cyfr`], "w komentarzu wpisu");
  assert.deepEqual(trafienia(zbudujZip([...CZESCI, { nazwa: "docProps/a.xml", bajty: "<x/>", dodatkowe: kat }])), [`${NAGLOWKI}: ciąg 8 cyfr`], "w polu dodatkowym");
  assert.deepEqual(trafienia(zbudujZip([...CZESCI, { nazwa: "docProps/a.xml", bajty: "<x/>", dodatkoweLokalne: kat }])), [`${NAGLOWKI}: ciąg 8 cyfr`], "w lokalnym polu dodatkowym");
  const margines = `<pageMargins left="${KROPKA_15}"/>`;
  assert.deepEqual(trafienia(zbudujZip([...CZESCI, { nazwa: `${margines}.xml`, bajty: "<x/>" }])), [`${NAGLOWKI}: ciąg 15 cyfr`], "marginesy w nazwie części");
  assert.deepEqual(trafienia(zbudujZip(CZESCI, { komentarzZip: margines })), [`${NAGLOWKI}: ciąg 15 cyfr`], "marginesy w komentarzu");
  assert.deepEqual(trafienia(zbudujZip([...CZESCI, { nazwa: `docProps/${GUID}.xml`, bajty: "<x/>" }])), [`${NAGLOWKI}: ciąg 12 cyfr`, `${NAGLOWKI}: ciąg 8 cyfr`], "GUID w nazwie części");
  assert.deepEqual(trafienia(zbudujZip(CZESCI, { komentarzZip: `x ${PANOSE}` })).length, 1, "panose w komentarzu");
  assert.deepEqual(trafienia(zbudujZip(CZESCI, { komentarzZip: `<x width="${SZEROKOSC}"/>` })).length, 1, "wymiar w komentarzu");
  // W częściach XML te same atrybuty nadal przechodzą (wyjątki są tylko tam).
  assert.deepEqual(trafienia(zbudujZip(zWstawka(zDanymiTechnicznymi(), "xl/theme/theme1.xml", (x) => x.replace("</a:theme>", `${kat}</a:theme>`)))), []);
  assert.deepEqual(trafienia(zbudujZip(zWstawka(zDanymiTechnicznymi(), "xl/worksheets/sheet1.xml", (x) => `${x}${margines}`))), []);
});

test("lista osób: deklaracja xmlns tylko z jednym znanym adresem, deklaracja XML tylko z version, encoding i standalone", () => {
  const oczekiwany = [`wpis ${CZESCI.length + 1}: komentarze, historia zmian albo lista osób`];
  assert.deepEqual(zOsobami(`<x18tc:personList xmlns:x18tc="${ADRES_PRZESTRZENI}"/>`), []);
  assert.deepEqual(zOsobami(`<personList xmlns='${ADRES_PRZESTRZENI}'/>`), [], "bez przedrostka, apostrofy");
  assert.deepEqual(zOsobami(`<personList xmlns="${ADRES_PRZESTRZENI}" xmlns:x18tc="${ADRES_PRZESTRZENI}"/>`), [], "dwie dozwolone deklaracje");
  assert.deepEqual(zOsobami('<x18tc:personList xmlns:x18tc="Jan Kowalski"/>'), oczekiwany, "imię i nazwisko zamiast adresu");
  assert.deepEqual(zOsobami('<personList xmlns="Jan Kowalski"/>'), oczekiwany, "domyślna przestrzeń nazw z nazwiskiem");
  assert.deepEqual(zOsobami(`<x18tc:personList xmlns:x18tc="${ADRES_PRZESTRZENI}2"/>`), oczekiwany, "adres z dopiskiem");
  assert.deepEqual(zOsobami(`<x18tc:personList xmlns:x18tc="${ADRES_PRZESTRZENI}" xmlns:b="Jan Kowalski"/>`), oczekiwany, "druga deklaracja z nazwiskiem");
  assert.deepEqual(zOsobami(`<x18tc:personList xmlns:x18tc="http://x/${ADRES_PRZESTRZENI}"/>`), oczekiwany, "adres z przedrostkiem");
  assert.deepEqual(zOsobami(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><x18tc:personList xmlns:x18tc="${ADRES_PRZESTRZENI}"/>`), []);
  assert.deepEqual(zOsobami(`<?xml version="1.0" nazwa="Jan Kowalski"?><x18tc:personList xmlns:x18tc="${ADRES_PRZESTRZENI}"/>`), oczekiwany, "obce pole w deklaracji XML");
  assert.deepEqual(zOsobami(`<?xml Jan Kowalski?><x18tc:personList xmlns:x18tc="${ADRES_PRZESTRZENI}"/>`), oczekiwany, "tekst w deklaracji XML");
  // Przedrostek tylko x18tc albo żaden, także w nazwie deklaracji; wartości deklaracji XML z zamkniętej listy.
  assert.deepEqual(zOsobami(`<jan-kowalski:personList xmlns:jan-kowalski="${ADRES_PRZESTRZENI}"/>`), oczekiwany, "przedrostek elementu");
  assert.deepEqual(zOsobami(`<x18tc:personList xmlns:Jan_Kowalski="${ADRES_PRZESTRZENI}" xmlns:x18tc="${ADRES_PRZESTRZENI}"/>`), oczekiwany, "nazwa deklaracji");
  assert.deepEqual(zOsobami(`<x18tc:personList xmlns:b="${ADRES_PRZESTRZENI}"/>`), oczekiwany, "inny przedrostek z dobrym adresem");
  const xml = (deklaracja) => zOsobami(`<?xml ${deklaracja}?><x18tc:personList xmlns:x18tc="${ADRES_PRZESTRZENI}"/>`);
  for (const dobra of ['version="1.0"', 'version="1.0" encoding="UTF-8"', 'version="1.0" encoding="utf-8"', 'version="1.0" encoding="Utf-8" standalone="no"', "version='1.0' standalone='yes'"]) {
    assert.deepEqual(xml(dobra), [], dobra);
  }
  for (const zla of ['version="Jan-Kowalski"', 'version="1.0" encoding="Jan-Kowalski"', 'version="1.0" standalone="Jan"', 'version="2.0"', 'version="1.0" encoding="UTF-16"', 'version="1.0" standalone="yes" encoding="UTF-8"']) {
    assert.deepEqual(xml(zla), oczekiwany, zla);
  }
});

test("deskryptor danych: cztery postacie przechodzą, deskryptor z inną sumą albo rozmiarami niż w katalogu oblewa test", () => {
  for (const postac of [true, "sygnatura", "bez_sygnatury", "zip64", "zip64_bez_sygnatury"]) {
    assert.deepEqual(trafienia(zbudujZip(CZESCI.map((c) => ({ ...c, deskryptor: postac })))), [], String(postac));
  }
  // Wpis z deskryptorem, który nie zgadza się z katalogiem, nie jest rozpoznany: jego bajty zostają poza wpisami.
  const zly = (zmiana, postac = true) => trafienia(zbudujZip(CZESCI.map((c, i) => (i === 2 ? { ...c, deskryptor: postac, ...zmiana } : c))));
  for (const postac of [true, "bez_sygnatury", "zip64", "zip64_bez_sygnatury"]) {
    assert.deepEqual(zly({ deskryptorRozmiary: { rozmiar: CZESCI[2].bajty.length + 1 } }, postac), [`${UKLAD}: bajty między wpisami`], `rozmiar po rozpakowaniu, ${postac}`);
    assert.deepEqual(zly({ deskryptorRozmiary: { skompresowany: 1 } }, postac), [`${UKLAD}: bajty między wpisami`], `rozmiar spakowany, ${postac}`);
    assert.deepEqual(zly({ deskryptorCrc: 1 }, postac), [`${UKLAD}: bajty między wpisami`], `suma, ${postac}`);
  }
});

test("dane wpisu: bajty za końcem strumienia deflate oblewają test, dla metody 0 rozmiar danych musi równać się rozmiarowi po rozpakowaniu", () => {
  const doklejka = new TextEncoder().encode(`${ADRES} ${DWANASCIE}`);
  const zDoklejka = (c) => ({ ...c, spakowane: Buffer.concat([deflateRawSync(c.bajty), doklejka]) });
  const wynik = trafienia(zbudujZip(CZESCI.map((c, i) => (i === 1 ? zDoklejka(c) : c))));
  assert.equal(wynik.length, 1);
  assert.match(wynik[0], /nie da się rozpakować \(wpis 2: bajty za końcem strumienia deflate\)/);
  assert.ok(!wynik[0].includes(ADRES) && !wynik[0].includes(DWANASCIE), "bez treści doklejki");
  // To samo z deskryptorem danych.
  assert.match(trafienia(zbudujZip(CZESCI.map((c, i) => (i === 1 ? { ...zDoklejka(c), deskryptor: true } : c))))[0], /bajty za końcem strumienia deflate/);
  // Metoda 0: dane dłuższe niż rozmiar po rozpakowaniu (doklejony tekst) to błąd.
  const bezKompresji = trafienia(zbudujZip(CZESCI.map((c, i) => (i === 1 ? { ...c, metoda: 0, spakowane: Buffer.concat([Buffer.from(c.bajty), doklejka]) } : c))));
  assert.match(bezKompresji[0], /nie da się rozpakować|rozmiar danych inny niż po rozpakowaniu/);
  assert.equal(bezKompresji.length, 1);
  // Poprawny strumień bez doklejki i bez kompresji przechodzi.
  assert.deepEqual(trafienia(zbudujZip(CZESCI)), []);
  assert.deepEqual(trafienia(zbudujZip(CZESCI.map((c) => ({ ...c, metoda: 0 })))), []);
});

// Próba w przeglądarce czeka na stan strony i trwa około minuty. W CI biegnie jako dwa zadania (macierz):
// każda część próby osobno, z własnym końcowym sprawdzeniem sieci i konsoli; czy zostawić podział, rozstrzyga
// przebieg w CI. Obie części muszą być w macierzy i znać je musi skrypt próby.
test("CI: próba w przeglądarce w dwóch częściach (macierz), każda część znana skryptowi próby", () => {
  const ci = readFileSync(join(KORZEN, ".github", "workflows", "ci.yml"), "utf8");
  const proba = readFileSync(join(KORZEN, "narzedzia", "proba-przegladarki.mjs"), "utf8");
  const zadanie = /^ {2}proba-przegladarki:\n((?: {4}.*\n|\n)*)/m.exec(ci)?.[1] ?? "";
  const czesci = /^ {8}czesc: \[([^\]]*)\]$/m.exec(zadanie)?.[1].split(",").map((c) => c.trim());
  assert.deepEqual(czesci, ["kreator", "ogolna"]);
  assert.match(zadanie, /^ {10}CZESC: \$\{\{ matrix\.czesc \}\}$/m, "część przekazana przez zmienną środowiska, nie wklejona w polecenie");
  assert.match(zadanie, /--czesc "\$CZESC"/);
  assert.ok(proba.includes('["kreator", "ogolna"].includes(CZESC)'), "skrypt próby zna dokładnie te dwie części");
  for (const c of czesci) assert.ok(proba.includes(`CZESC === "${c}"`) || proba.includes(`CZESC !== "${c}"`), c);
  const timeout = /^ {4}timeout-minutes: (\d+)$/m.exec(zadanie)?.[1];
  assert.ok(timeout && Number(timeout) <= 15, "limit czasu jednej części");
});

test("CI: limit czasu w każdym zadaniu", () => {
  const ci = readFileSync(join(KORZEN, ".github", "workflows", "ci.yml"), "utf8");
  const zadania = [...ci.slice(ci.indexOf("\njobs:\n")).matchAll(/^ {2}([a-z-]+):\n((?: {4}.*\n|\n)*)/gm)];
  assert.deepEqual(zadania.map((m) => m[1]), ["testy", "proba-przegladarki", "gitleaks"]);
  for (const [, nazwa, tresc] of zadania) assert.match(tresc, /^ {4}timeout-minutes: \d+$/m, nazwa);
});

// Zadania CI nie zostawiają tokena w repozytorium po pobraniu kodu, a przeglądarka próby działa
// z piaskownicą: ani workflow, ani skrypt próby nie dają Chrome flagi --no-sandbox.
test("CI: każde actions/checkout z persist-credentials: false, bez --no-sandbox w CI i w próbie", () => {
  const ci = readFileSync(join(KORZEN, ".github", "workflows", "ci.yml"), "utf8");
  const proba = readFileSync(join(KORZEN, "narzedzia", "proba-przegladarki.mjs"), "utf8");
  const pobrania = [...ci.matchAll(/^( *)- uses: actions\/checkout@.*\n((?:\1 {2}.*\n)*)/gm)];
  assert.ok(pobrania.length >= 3, "każde zadanie pobiera kod");
  for (const [, , ciag] of pobrania) assert.match(ciag, /^ *persist-credentials: false$/m);
  assert.equal(pobrania.length, (ci.match(/actions\/checkout@/g) ?? []).length, "wszystkie pobrania rozpoznane");
  assert.doesNotMatch(ci, /--no-sandbox/);
  assert.doesNotMatch(proba.replace(/^[ \t]*\/\/.*\n/gm, ""), /--no-sandbox/, "w kodzie próby");
});

// README jest publiczny i opisuje narzędzie w wersji 0.3.0: wysyłka przez stronę, tryb ogólny dla
// plików innych operatorów, wiadomość bez pliku. Lista nagłówków
// pilnuje, żeby żadna część nie zniknęła po cichu; dawne zdania o tym, że narzędzie niczego nie
// wysyła, nie mogą wrócić.
test("README: nagłówki w ustalonej kolejności, bez zdań o narzędziu, które niczego nie wysyła", () => {
  const readme = readFileSync(join(KORZEN, "README.md"), "utf8");
  const naglowki = readme.split("\n").filter((l) => /^#{1,2} /.test(l));
  assert.deepEqual(naglowki, [
    "# prosumentlab-przygotowanie-pliku",
    "## Co robi",
    "## Pliki innych operatorów",
    "## Wiadomość bez pliku",
    "## Kreator",
    "## Wysyłka zgłoszenia",
    "## Droga zapasowa: zapis pliku i wiadomość",
    "## Kompresja ZIP-a",
    "## Narzędzie a AI",
    "## Jak uruchomić lokalnie",
    "## Atrapa przyjmowania zgłoszeń",
    "## Nagłówki serwera",
    "## Próba w przeglądarce na komputerze",
    "## Odbiór na telefonie",
    "## Jak sprawdzić kopię na stronie",
    "## Zgłaszanie luk w zabezpieczeniach",
    "## Licencja",
  ]);
  assert.doesNotMatch(readme, /niczego nie wysyła/);
  assert.doesNotMatch(readme, /nie używa `fetch`/);
  assert.doesNotMatch(readme, /connect-src 'none'/);
  for (const fraza of ["/zgloszenie/", "--zgloszenie", "deflate", "Wyślij zgłoszenie"]) assert.ok(readme.includes(fraza), fraza);
});

// README opisuje stan 0.3.0: limit 12 plików (nie 10), tryb ogólny i jego granice, wiadomość bez
// pliku, usuwanie serii z raportu z eLicznika, nowe opcje próby w przeglądarce i generatora.
test("README: stan 0.3.4 (12 plików, tryb ogólny, wiadomość, usuwane serie, opcje próby i generatora, podpowiedzi sprzedawców, ujemna cena)", () => {
  const readme = readFileSync(join(KORZEN, "README.md"), "utf8").replace(/\s*\n\s*/g, " ");
  assert.doesNotMatch(readme, /pomiary_10/);
  assert.doesNotMatch(readme, /10 plików/);
  assert.match(readme, /pomiary_1\.csv` … `pomiary_12\.csv/);
  assert.match(readme, /najwyżej 12 w jednym zgłoszeniu/);
  for (const fraza of [
    "Wyślij wiadomość", "CSV i XLSX", "Czego narzędzie nie wykrywa", "usuniete_serie", "Wiadomość bez pliku", "opisu układu pliku",
    "--tylko-ogolna", "--tylko-nowe", "--zrzuty-do", "--dodatkowe", "`zly-zip`", "`zabronione`", "`zly-typ`", "`przyjete`",
    "SECURITY.md", "etykietami stref w pliku godzinowym", "nie nazywa grupy z pliku", "w pliku „Pobierz dane” po zamianie oznaczeń T1–T3 na nazwy stref",
    // Akapit o sprzedawcach i cenie ujemnej w opisie kroków 2 i 3, słowo w słowo.
    "Przy sprzedawcach Pstryk, PGE Obrót i Enea narzędzie pokazuje przy polach, gdzie szukać danych na fakturze tego sprzedawcy. Rysunek faktury Taurona pokazuje tylko wtedy, gdy sprzedawca nie jest jeszcze wybrany albo jest nim Tauron Sprzedaż. Przy innym sprzedawcy rysunku nie ma, a teksty pomocy nie odsyłają do jego numerów. Przy cenie dynamicznej przyjmuje cenę ujemną.",
  ]) assert.ok(readme.includes(fraza), fraza);
  // Akapit stoi w sekcji Kreator, po opisie kroków, a nie w innym miejscu pliku.
  const kreator = readme.slice(readme.indexOf("## Kreator"), readme.indexOf("## Wysyłka zgłoszenia"));
  assert.ok(kreator.includes("Przy sprzedawcach Pstryk, PGE Obrót i Enea"), "akapit w sekcji Kreator");
  assert.equal(readme.split("Przy sprzedawcach Pstryk, PGE Obrót i Enea").length, 2, "akapit raz");
});

// SECURITY.md: adres do zgłoszeń, wspierana wersja i to, czego się spodziewać; bez ścieżek ani nazw
// spoza repozytorium.
test("SECURITY.md: adres do zgłoszeń, ostatnie wydanie, czego się spodziewać, bez danych spoza repozytorium", () => {
  const tekst = readFileSync(join(KORZEN, "SECURITY.md"), "utf8");
  assert.ok(tekst.includes("security@prosumentlab.pl"));
  assert.deepEqual([...tekst.matchAll(/^## (.+)$/gm)].map((m) => m[1]), ["Jak zgłosić", "Którą wersję wspieramy", "Czego się spodziewać"]);
  assert.match(tekst, /Poprawki wydajemy tylko dla ostatniego wydania na GitHubie\./);
  assert.match(tekst, /^Napisz na adres security@prosumentlab\.pl\./m);
  assert.doesNotMatch(tekst, /docs\/|prywatn|anonimizator|anonimizacj/i);
  assert.doesNotMatch(tekst, /\d{3,}/, "bez liczb: żadnych terminów ani numerów");
});

// README mówi tyle, ile daje mechanizm: podgląd pokazuje pliki pomiarów w skrócie, test statyczny
// jest strażą przed przypadkowym dopisaniem wysyłki (nie dowodem), strona pobiera też własne
// pliki, a ekran po przyjęciu mówi, czy potwierdzenie zostało wysłane.
test("README: podgląd, test statyczny i ekran po przyjęciu opisane tak, jak działają", () => {
  const readme = readFileSync(join(KORZEN, "README.md"), "utf8").replace(/\s*\n\s*/g, " ");
  assert.doesNotMatch(readme, /podgląd wszystkiego/);
  assert.doesNotMatch(readme, /na który przyjdzie potwierdzenie/);
  assert.doesNotMatch(readme, /To jedyne miejsce, w którym narzędzie łączy się z siecią/);
  for (const fraza of [
    "pliki pomiarów w skrócie", "własne pliki", "dokładnie jedno wywołanie `fetch`", "odrzuca znane inne sposoby wysyłania",
    "nie dowód", "czy potwierdzenie zostało wysłane",
  ]) assert.ok(readme.includes(fraza), fraza);
});
