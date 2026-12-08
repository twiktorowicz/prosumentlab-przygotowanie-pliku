// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Liczby i daty z komórek arkusza XLSX. Wszystko na tekście i na liczbach całkowitych, bez liczb
// zmiennoprzecinkowych (zasada 5 w AGENTS.md): arkusz trzyma liczbę jako wartość
// zmiennoprzecinkową, często z szumem ostatnich cyfr (0,003 jako „3”, czternaście zer, „1E-3”;
// wynik formuły 0,3 jako „0,3”, czternaście zer, „4”). Taki ciąg cyfr trafiłby we wzorzec
// długiego numeru i kolumna energii byłaby usuwana bez możliwości przywrócenia, więc liczba jest
// zapisywana według reguły:
// 1. tekst z <v> ma postać: opcjonalny minus, cyfry, opcjonalnie kropka i cyfry, opcjonalnie
//    E albo e z opcjonalnym znakiem i wykładnikiem. Inny tekst, a także wykładnik poza zakresem
//    od −30 do 30, zostaje bez zmian;
// 2. mantysa jest zaokrąglana do 15 cyfr znaczących (połówka w górę co do wartości
//    bezwzględnej), a przecinek przesuwany o wykładnik, na samym tekście;
// 3. wynik jest zaokrąglany tak samo do najwyżej 6 miejsc po przecinku;
// 4. końcowe zera po przecinku i sam przecinek na końcu są usuwane, przed przecinkiem stoi co
//    najmniej jedna cyfra, ujemne zero to „0”, znak dziesiętny to przecinek.
// Narzędzie nie stosuje formatu komórki, więc liczba może mieć inną liczbę miejsc po przecinku,
// niż pokazuje arkusz.

import { dobaZNumeru } from "./kalendarz.js";
import { liczbaZCyfr } from "./kwoty.js";

const LICZBA = /^(-?)(\d+)(?:\.(\d+))?(?:[Ee]([+-]?)(\d+))?$/;
const CYFR_ZNACZACYCH = 15;
const MIEJSC_PO_PRZECINKU = 6;
const MAKS_WYKLADNIK = 30;

// Rozbiór tekstu liczby na cyfry (bez kropki), skalę (ile cyfr stoi po przecinku; po
// przesunięciu o wykładnik może być ujemna) i znak. null, gdy tekst nie ma postaci z reguły 1.
function rozbierz(tekst) {
  const m = LICZBA.exec(tekst);
  if (!m) return null;
  let wykladnik = 0;
  if (m[5] !== undefined) {
    const cyfry = m[5].replace(/^0+(?=\d)/, "");
    if (cyfry.length > 2) return null;
    wykladnik = liczbaZCyfr(cyfry);
    if (wykladnik > MAKS_WYKLADNIK) return null;
    if (m[4] === "-") wykladnik = -wykladnik;
  }
  const ulamek = m[3] ?? "";
  return { ujemna: m[1] === "-", cyfry: m[2] + ulamek, skala: ulamek.length - wykladnik };
}

// Zwiększenie liczby zapisanej cyframi o 1 (z przeniesieniem).
function zwieksz(cyfry) {
  let i = cyfry.length - 1;
  while (i >= 0 && cyfry[i] === "9") i--;
  if (i < 0) return `1${"0".repeat(cyfry.length)}`;
  // Kod cyfry minus 47 to cyfra o jeden większa (kod „0” to 48).
  return `${cyfry.slice(0, i)}${String(cyfry.charCodeAt(i) - 47)}${"0".repeat(cyfry.length - i - 1)}`;
}

// Odcięcie `ile` ostatnich cyfr z zaokrągleniem połówki w górę (decyduje pierwsza odcięta cyfra).
function obetnij(cyfry, ile) {
  if (ile <= 0) return cyfry;
  const pelne = cyfry.padStart(ile + 1, "0");
  const zostaje = pelne.slice(0, pelne.length - ile);
  return pelne[pelne.length - ile] >= "5" ? zwieksz(zostaje) : zostaje;
}

// Cyfry bez zer wiodących i skala po zaokrągleniu do 15 cyfr znaczących, potem po przesunięciu
// o wykładnik do najwyżej 6 miejsc po przecinku. Zero daje { cyfry: "", skala: 0 }.
function zaokraglij(r) {
  let cyfry = r.cyfry.replace(/^0+/, "");
  let skala = r.skala;
  if (cyfry === "") return { cyfry: "", skala: 0 };
  if (cyfry.length > CYFR_ZNACZACYCH) {
    const ile = cyfry.length - CYFR_ZNACZACYCH;
    cyfry = obetnij(cyfry, ile);
    skala -= ile;
  }
  return { cyfry, skala };
}

// Zapis liczby z komórki arkusza według reguły z początku pliku (cztery punkty); tekst bez postaci
// liczby wraca bez zmian.
export function zapiszLiczbe(tekst) {
  const r = rozbierz(tekst);
  if (!r) return tekst;
  // Mantysa jest zaokrąglana przed przesunięciem o wykładnik: skala z rozbierz() już go zawiera,
  // a zaokrąglenie do 15 cyfr znaczących od niego nie zależy.
  let { cyfry, skala } = zaokraglij(r);
  if (cyfry === "") return "0";
  if (skala < 0) {
    cyfry += "0".repeat(-skala);
    skala = 0;
  }
  if (skala > MIEJSC_PO_PRZECINKU) {
    cyfry = obetnij(cyfry, skala - MIEJSC_PO_PRZECINKU);
    skala = MIEJSC_PO_PRZECINKU;
  }
  cyfry = cyfry.padStart(skala + 1, "0");
  const calkowite = cyfry.slice(0, cyfry.length - skala).replace(/^0+(?=\d)/, "");
  const ulamek = cyfry.slice(cyfry.length - skala).replace(/0+$/, "");
  const wynik = ulamek === "" ? calkowite : `${calkowite},${ulamek}`;
  return wynik === "0" ? "0" : `${r.ujemna ? "-" : ""}${wynik}`;
}

// --- Formaty liczb: czy komórka liczbowa jest datą albo godziną -----------------------------------

// Formaty wbudowane: daty 14–17, godziny 18–21 i 45–47, data z godziną 22. Pozostałe numery
// (także 27–36 i 50–58, zapisy wschodnioazjatyckie) nie są datami.
const DATA = { data: true, godzina: false };
const GODZINA = { data: false, godzina: true };
const WBUDOWANE = new Map([
  [14, DATA], [15, DATA], [16, DATA], [17, DATA],
  [18, GODZINA], [19, GODZINA], [20, GODZINA], [21, GODZINA], [45, GODZINA], [46, GODZINA], [47, GODZINA],
  [22, { data: true, godzina: true }],
]);

// Co zawiera format własny, po usunięciu fragmentów w cudzysłowach, znaku po odwróconym
// ukośniku, znaku po „_” i po „*” oraz części w nawiasach kwadratowych, bez względu na wielkość
// liter: „y” albo „d” to data, „h” albo „s” to godzina, samo „m” to data. Format bez żadnej
// z tych liter („0.000”, „General”, „@”) nie jest datą. null, gdy nie jest.
export function rodzajFormatuWlasnego(kod) {
  let zostaje = "";
  for (let i = 0; i < kod.length; i++) {
    const znak = kod[i];
    if (znak === '"') {
      const koniec = kod.indexOf('"', i + 1);
      i = koniec < 0 ? kod.length : koniec;
    } else if (znak === "\\" || znak === "_" || znak === "*") {
      i++;
    } else if (znak === "[") {
      const koniec = kod.indexOf("]", i + 1);
      i = koniec < 0 ? kod.length : koniec;
    } else {
      zostaje += znak.toLowerCase();
    }
  }
  const godzina = zostaje.includes("h") || zostaje.includes("s");
  const data = zostaje.includes("y") || zostaje.includes("d") || (zostaje.includes("m") && !godzina);
  return data || godzina ? { data, godzina } : null;
}

// Rodzaj formatu o danym numerze: { data, godzina } albo null. Format własny z tabeli `wlasne`
// (numer -> kod) ma pierwszeństwo przed wbudowanym o tym samym numerze.
export function rodzajFormatu(numer, wlasne) {
  const kod = wlasne.get(numer);
  if (kod !== undefined) return rodzajFormatuWlasnego(kod);
  return WBUDOWANE.get(numer) ?? null;
}

// --- Daty z liczb -------------------------------------------------------------------------------

const SEKUND_W_DOBIE = 86400;
const OSTATNI_DZIEN = 2958465; // 31.12.9999 w systemie 1900
// Numer dnia od 1.01.1970 to numer z arkusza minus: 25569 (system 1900, dzień 61 to 1.03.1900,
// zero to 30.12.1899) albo 24107 (system 1904, zero to 1.01.1904).
const PRZESUNIECIE_1900 = 25569;
const PRZESUNIECIE_1904 = 24107;

// Pełne sekundy z ułamka doby zapisanego cyframi po przecinku, zaokrąglone do najbliższej
// (połówka w górę), na liczbach całkowitych: 15 cyfr ułamka dzielone na część wyższą i niższą,
// żeby iloczyn przez 86 400 mieścił się dokładnie w liczbie całkowitej.
function sekundyZUlamka(cyfry) {
  const ulamek = cyfry.slice(0, 15).padEnd(15, "0");
  const wyzsza = liczbaZCyfr(ulamek.slice(0, 7)) * SEKUND_W_DOBIE;
  const nizsza = liczbaZCyfr(ulamek.slice(7)) * SEKUND_W_DOBIE;
  const reszta = Math.floor((nizsza + 5e14) / 1e8);
  return Math.floor((wyzsza + reszta) / 1e7);
}

const dwie = (n) => String(n).padStart(2, "0");

// Liczba z arkusza jako data albo godzina, gdy styl komórki ma format daty (`rodzaj`), albo null
// (wartość zostaje liczbą). Reguły:
// - mniejsza niż 1 i nieujemna: „GG:MM:SS” bez względu na format;
// - od 61 (system 1900) albo od 1 (system 1904) do 2 958 465: „RRRR-MM-DD GG:MM:SS”, gdy format
//   ma godzinę albo sekundy są różne od zera, inaczej „RRRR-MM-DD”;
// - każda inna (ujemna, od 1 do 60 w systemie 1900, większa) zostaje liczbą.
// Sekundy są zaokrąglane do pełnej; 86 400 sekund przechodzi na następny dzień.
export function liczbaNaDate(tekst, rodzaj, system1904) {
  const r = rozbierz(tekst);
  if (!r || r.ujemna) return null;
  // Cyfry po przesunięciu przecinka o wykładnik: część całkowita i ułamek.
  const cyfry = r.skala < 0 ? r.cyfry + "0".repeat(-r.skala) : r.cyfry;
  const skala = Math.max(r.skala, 0);
  const pelne = cyfry.padStart(skala + 1, "0");
  const calkowite = pelne.slice(0, pelne.length - skala).replace(/^0+(?=\d)/, "");
  if (calkowite.length > 7) return null;
  const dni = liczbaZCyfr(calkowite);
  let sekundy = sekundyZUlamka(pelne.slice(pelne.length - skala));
  if (dni === 0) return `${dwie(Math.floor((sekundy % SEKUND_W_DOBIE) / 3600))}:${dwie(Math.floor((sekundy % 3600) / 60))}:${dwie(sekundy % 60)}`;
  if (dni < (system1904 ? 1 : 61)) return null;
  let dzien = dni;
  if (sekundy === SEKUND_W_DOBIE) {
    dzien += 1;
    sekundy = 0;
  }
  if (dzien > OSTATNI_DZIEN) return null;
  const { rok, miesiac, dzien: dzienMiesiaca } = dobaZNumeru(dzien - (system1904 ? PRZESUNIECIE_1904 : PRZESUNIECIE_1900));
  // Data, która dałaby rok większy niż 9999 (zdarza się tylko w systemie 1904, gdzie ten sam numer
  // dnia daje datę o 1462 dni późniejszą), zostaje liczbą.
  if (rok > 9999) return null;
  const data = `${String(rok).padStart(4, "0")}-${dwie(miesiac)}-${dwie(dzienMiesiaca)}`;
  if (!rodzaj.godzina && sekundy === 0) return data;
  return `${data} ${dwie(Math.floor(sekundy / 3600))}:${dwie(Math.floor((sekundy % 3600) / 60))}:${dwie(sekundy % 60)}`;
}
