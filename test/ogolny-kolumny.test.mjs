// Kolumny trybu ogólnego (app/lib/ogolny-kolumny.js, app/lib/ogolny.js): rodzaje, wzorce
// numerów i adresów, propozycja zostawienia albo usunięcia z możliwością przywrócenia lub bez,
// grupy kolejnych kolumn, role, postać pliku, jednostka i zmiany klienta jako czyste funkcje
// stanu. Dane tylko z generatora. Ciągi 8 i więcej cyfr budujemy w kodzie z krótszych części
// albo bierzemy z generatora (fikcyjne numery PPE).
//
// Testy: N40a (grupy), N52 (rodzaje), N53 (nagłówki wskazujące na identyfikator), N54 (numer
// w nazwie nagłówka), N55 (za mało kolumn, brak czasu), N69 (nagłówki „Nr PPE” i „Kod PPE”),
// N72 (daty bez trafienia wzorca), N76 (nazwy własne), N86 i N92 (numer w arkuszu), N99–N101
// (role, jednostka, zmiany klienta), wzorce w komórkach.

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  odczytajPlik,
  opisPliku,
  plikWyjsciowy,
  ROLE,
  widok,
  zmienJednostke,
  zmienKolumny,
  zmienRole,
} from "../app/lib/ogolny.js";
import {
  generujPgeEbok,
  generujTabele,
  PPE_FIKCYJNE,
  PRZYKLADY_CZASU,
  PRZYKLADY_LICZB,
  ukladNieznany,
  zapiszXlsx,
} from "../narzedzia/generator.mjs";

const odczyt = async (bajty) => {
  const w = await odczytajPlik(bajty);
  assert.equal(w.ok, true, `odrzucone: ${w.kod}`);
  assert.equal(w.tryb, "ogolny");
  return w.stan;
};

// Tabela z kolumn podanych jako listy komórek (powtarzane cyklicznie do `wierszy` wierszy).
const zKolumn = (naglowki, kolumny, wierszy = 20, opcje = {}) =>
  generujTabele({ naglowki, wiersze: Array.from({ length: wierszy }, (_, i) => kolumny.map((k) => k[i % k.length])), ...opcje });
// Kolumna zmiennych liczb jako „wypełniacz” obok badanej kolumny.
const WYPELNIACZ = Array.from({ length: 20 }, (_, i) => `${i + 1},5`);
const kolumna = async (naglowek, komorki, wierszy = 20) => {
  const stan = await odczyt(zKolumn([naglowek, "Pobór"], [komorki, WYPELNIACZ], wierszy));
  return { stan, k: widok(stan).kolumny[0] };
};
const ROLE_PLIKU = (w) => w.kolumny.map((k) => k.rola);

test("N52: każda postać daty i godziny z listy to rodzaj czas, bez trafienia wzorca, kolumna zostaje", async () => {
  for (const [nazwa, komorki] of Object.entries(PRZYKLADY_CZASU)) {
    const { k } = await kolumna("Kolumna", komorki);
    assert.equal(k.rodzaj, "czas", nazwa);
    assert.equal(k.zostaje, true, nazwa);
    assert.equal(k.powod, undefined, nazwa);
  }
});

test("N52: liczby z przecinkiem, z kropką, bez zera wiodącego i ujemne to rodzaj liczba", async () => {
  for (const [nazwa, komorki] of Object.entries(PRZYKLADY_LICZB)) {
    const { k } = await kolumna("Kolumna", komorki);
    assert.equal(k.rodzaj, "liczba", nazwa);
    assert.equal(k.zostaje, true, nazwa);
  }
  // Dziesięć cyfr przed separatorem albo siedem po nim to już nie liczba.
  const { k } = await kolumna("Kolumna", ["0,3190000", "12,5"]);
  assert.notEqual(k.rodzaj, "liczba");
});

test("N52: 12 różnych nazw to etykieta, 13 to tekst z możliwością przywrócenia; kolumna zdań to tekst", async () => {
  const nazwy = (n) => Array.from({ length: n }, (_, i) => `Rodzaj ${"abcdefghijklmn"[i]}`);
  const dwanascie = await kolumna("Rodzaj", nazwy(12), 24);
  assert.equal(dwanascie.k.rodzaj, "etykieta");
  assert.equal(dwanascie.k.zostaje, true);
  const trzynascie = await kolumna("Rodzaj", nazwy(13), 26);
  assert.equal(trzynascie.k.rodzaj, "tekst");
  assert.equal(trzynascie.k.zostaje, false);
  assert.equal(trzynascie.k.powod, "tekst");
  assert.equal(trzynascie.k.mozeWrocic, true);
  const zdania = ["Odczyt wykonano po południu w obecności klienta", "Licznik działał bez zakłóceń przez całą dobę"];
  const k = (await kolumna("Opis", zdania)).k;
  assert.equal(k.rodzaj, "tekst");
  assert.deepEqual([k.zostaje, k.powod, k.mozeWrocic], [false, "tekst", true]);
  // Etykieta o więcej niż 4 cyfrach albo dłuższa niż 40 znaków nie jest etykietą.
  assert.equal((await kolumna("Kod", ["A12345", "B12345"])).k.rodzaj, "tekst");
  assert.equal((await kolumna("Opis", ["x".repeat(41), "y".repeat(41)])).k.rodzaj, "tekst");
});

test("N52: kolumna pusta i kolumna stała: usunięte z możliwością przywrócenia", async () => {
  const pusta = (await kolumna("Pusta", ["", "  "])).k;
  assert.deepEqual([pusta.rodzaj, pusta.zostaje, pusta.powod, pusta.mozeWrocic], ["pusta", false, "pusta", true]);
  const stala = (await kolumna("Stała", ["taryfa"])).k;
  assert.deepEqual([stala.rodzaj, stala.zostaje, stala.powod, stala.mozeWrocic], ["stala", false, "stala", true]);
  const stan = (await kolumna("Stała", ["taryfa"])).stan;
  assert.equal(widok(zmienKolumny(stan, [0], { zostaje: true })).kolumny[0].zostaje, true);
});

test("N53: nagłówki wskazujące na identyfikator usuwają kolumnę z powodem naglowek, każdą można przywrócić", async () => {
  const numery = (od) => Array.from({ length: 20 }, (_, i) => String(od + i * 7)); // 6 cyfr, zmienne
  const naglowki = ["Nr licznika", "Numer klienta", "Adres", "Nr strefy"];
  const stan = await odczyt(zKolumn([...naglowki, "Pobór"], [numery(123000), numery(456000), numery(789000), numery(111000), WYPELNIACZ]));
  const w = widok(stan);
  for (let i = 0; i < naglowki.length; i++) {
    const k = w.kolumny[i];
    assert.deepEqual([k.zostaje, k.powod, k.mozeWrocic], [false, "naglowek", true], naglowki[i]);
    assert.equal(widok(zmienKolumny(stan, [i], { zostaje: true })).kolumny[i].zostaje, true, `${naglowki[i]} da się przywrócić`);
  }
  assert.equal(w.kolumny[4].zostaje, true);
});

test("N54: 18 cyfr od 590 w nagłówku kolumny liczb: kolumna zostaje jako kolumna_<n>, uwaga, w pliku brak trafień", async () => {
  const stan = await odczyt(zKolumn(["Data", `Energia ${PPE_FIKCYJNE[0]}`, "Pobór"], [PRZYKLADY_CZASU.data_godzina, WYPELNIACZ, WYPELNIACZ]));
  const w = widok(stan);
  assert.equal(w.kolumny[1].zostaje, true);
  assert.equal(w.kolumny[1].nazwaWyjscie, "kolumna_2");
  assert.equal(w.kolumny[1].nazwaZapis, "(nazwa usunięta)");
  assert.deepEqual(w.uwagi.map((u) => u.kod), ["OGOLNY_NAGLOWEK_ZASTAPIONY"]);
  const wyjscie = plikWyjsciowy(stan);
  assert.equal(wyjscie.ok, true);
  assert.equal(wyjscie.tekst.split("\n")[0], "Data;kolumna_2;Pobór");
  assert.ok(!wyjscie.tekst.includes(PPE_FIKCYJNE[0]));
  assert.ok(!JSON.stringify(opisPliku(stan)).includes(PPE_FIKCYJNE[0]));
});

test("N69: nagłówki „Nr PPE” i „Kod PPE” w kolumnie usuniętej i pozostawionej: plik wyjściowy powstaje", async () => {
  const ppe = Array.from({ length: 20 }, (_, i) => `${i + 100},5`);
  const stan = await odczyt(zKolumn(["Data", "Nr PPE", "Kod PPE", "Pobór"], [PRZYKLADY_CZASU.data_godzina, ppe, WYPELNIACZ, WYPELNIACZ]));
  const w = widok(stan);
  // „Nr PPE” wskazuje na identyfikator i jest proponowane do usunięcia; „Kod PPE” także.
  assert.equal(w.kolumny[1].zostaje, false);
  const zostawione = zmienKolumny(stan, [1, 2], { zostaje: true });
  const wz = widok(zostawione);
  assert.deepEqual(wz.kolumny.slice(1, 3).map((k) => k.nazwaWyjscie), ["kolumna_2", "kolumna_3"]);
  assert.ok(wz.kolumny.slice(1, 3).every((k) => k.nazwaZapis === "(nazwa usunięta)"));
  const wyjscie = plikWyjsciowy(zostawione);
  assert.equal(wyjscie.ok, true);
  assert.ok(!/PPE/.test(wyjscie.tekst));
  // Kolumna usunięta też ma w zapisie nazwę zastąpioną.
  assert.equal(widok(stan).kolumny[1].nazwaZapis, "(nazwa usunięta)");
  assert.ok(!/PPE/.test(JSON.stringify(opisPliku(stan))));
  assert.ok(!/PPE/.test(JSON.stringify(opisPliku(zostawione))));
});

test("N55: po decyzjach klienta zostaje jedna kolumna: ogolny_za_malo_kolumn; usunięte wszystkie kolumny czas albo liczba, które narzędzie zostawiało: ogolny_brak_danych_usuniete", async () => {
  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-01" });
  const stan = await odczyt(generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze }));
  assert.deepEqual(widok(stan).zatrzymania, []);
  const bezCzasu = zmienKolumny(stan, [0], { zostaje: false });
  const w1 = widok(bezCzasu);
  assert.deepEqual(w1.uwagi.map((u) => u.kod), ["OGOLNY_BRAK_CZASU"]);
  assert.deepEqual(w1.zatrzymania, ["ogolny_brak_danych_usuniete"], "dwie kolumny zostają, ale klient usunął całą datę, którą narzędzie zostawiało");
  const jedna = zmienKolumny(bezCzasu, [1], { zostaje: false });
  const w2 = widok(jedna);
  assert.deepEqual(w2.zatrzymania, ["ogolny_za_malo_kolumn", "ogolny_brak_danych_usuniete"]);
  assert.deepEqual(w2.uwagi.map((u) => u.kod), ["OGOLNY_BRAK_CZASU"]);
  // Bez żadnych liczb.
  const bezLiczb = zmienKolumny(stan, [1, 2], { zostaje: false });
  assert.deepEqual(widok(bezLiczb).uwagi.map((u) => u.kod), ["OGOLNY_BRAK_LICZB"]);
  assert.deepEqual(widok(bezLiczb).zatrzymania, ["ogolny_za_malo_kolumn", "ogolny_brak_danych_usuniete"]);
  // Stan wejściowy się nie zmienił.
  assert.deepEqual(widok(stan).uwagi, []);
});

test("N72: daty 2026-10-01 24:00, 01-01-2026 01:00, 2026/10/01 i 00:00-01:00 dają czas bez trafienia wzorca", async () => {
  for (const komorki of [["2026-10-01 24:00", "2026-10-02 24:00"], ["01-01-2026 01:00", "02-01-2026 01:00"], ["2026/10/01", "2026/10/02"], ["00:00-01:00", "01:00-02:00"]]) {
    const { k } = await kolumna("Czas", komorki);
    assert.equal(k.rodzaj, "czas", komorki[0]);
    assert.equal(k.zostaje, true, komorki[0]);
    assert.equal(k.mozeWrocic, true);
  }
});

test("wzorce w komórkach: numer GS1 (także ze spacjami), adres e-mail, długi numer i zapis wykładniczy usuwają kolumnę bez możliwości przywrócenia", async () => {
  const ppe = PPE_FIKCYJNE[0];
  const zeSpacjami = [ppe.slice(0, 3), ppe.slice(3, 6), ppe.slice(6, 9), ppe.slice(9, 12), ppe.slice(12, 15), ppe.slice(15)].join(" ");
  const dlugi = ["123", "456", "789", "012"].join("");
  const przypadki = {
    "GS1": [ppe, ppe],
    "GS1 ze spacjami": [zeSpacjami, zeSpacjami],
    "e-mail": ["jan@example.invalid", "ewa@example.invalid"],
    "długi numer": [dlugi, `${dlugi}1`],
    "dziesięć cyfr": [["12345", "67890"].join(""), ["12345", "67891"].join("")],
    "zapis wykładniczy": ["5,9E+17", "6,1E+17"],
    "stara postać": ["PLTESTOWY001", "PLTESTOWY001"],
  };
  for (const [nazwa, komorki] of Object.entries(przypadki)) {
    const { stan, k } = await kolumna("Kolumna", komorki);
    assert.equal(k.zostaje, false, nazwa);
    assert.equal(k.mozeWrocic, false, nazwa);
    assert.ok(["wzorzec", "punkt_poboru"].includes(k.powod), `${nazwa}: ${k.powod}`);
    assert.deepEqual(k.probka, [], `${nazwa}: wartości takiej kolumny nie są pokazywane`);
    assert.equal(widok(zmienKolumny(stan, [0], { zostaje: true })).kolumny[0].zostaje, false, `${nazwa}: nie da się przywrócić`);
  }
  // Kod pocztowy nie jest trafieniem; numer krótszy niż 10 cyfr też nie.
  const pocztowy = (await kolumna("Kolumna", ["00-950", "31-001"])).k;
  assert.notEqual(pocztowy.powod, "wzorzec");
  const osiem = (await kolumna("Kolumna", [["1234", "5678"].join(""), ["1234", "5679"].join("")])).k;
  assert.notEqual(osiem.powod, "wzorzec");
});

test("kolumna punktu poboru (GS1 w każdej niepustej komórce) ma powód punkt_poboru, a kolumna z innym trafieniem powód wzorzec", async () => {
  const { k } = await kolumna("Kolumna", [PPE_FIKCYJNE[0], "", PPE_FIKCYJNE[0]]);
  assert.equal(k.powod, "punkt_poboru");
  const mieszana = (await kolumna("Kolumna", [PPE_FIKCYJNE[0], "jan@example.invalid"])).k;
  assert.equal(mieszana.powod, "wzorzec");
});

test("N76: kolumna „Jan Kowalski” w dwunastu wierszach jest proponowana do usunięcia z powodem nazwy", async () => {
  const imiona = ["Jan Kowalski", "Ewa Nowak", "Jan Kowalski"];
  const { stan, k } = await kolumna("Osoba", imiona, 12);
  assert.equal(k.rodzaj, "etykieta");
  assert.deepEqual([k.zostaje, k.powod, k.mozeWrocic], [false, "nazwy", true]);
  assert.equal(widok(zmienKolumny(stan, [0], { zostaje: true })).kolumny[0].zostaje, true);
  // Jedno słowo wielką literą to nie nazwa własna.
  assert.equal((await kolumna("Strefa", ["Reszta dnia", "Szczyt popołudniowy", "Reszta dnia"], 12)).k.zostaje, true);
});

test("N92 i N86: numer punktu poboru w arkuszu (także jako liczba z wykładnikiem) to kolumna usunięta bez możliwości przywrócenia, kolumna energii zostaje", async () => {
  const wiersze = [
    { komorki: [{ tekst: "Energia" }, { tekst: "Numer" }, { tekst: "Opis" }] },
    ...Array.from({ length: 5 }, (_, i) => ({
      komorki: [{ liczba: `0.${i + 1}${["19", "0000", "0000", "0001"].join("")}` }, { liczba: "5.9E+17" }, { tekst: `Odczyt ${"abcde"[i]}` }],
    })),
  ];
  const stan = await odczyt(await zapiszXlsx({ arkusze: [{ nazwa: "Dane", wiersze }] }));
  const w = widok(stan);
  const [energia, numer] = w.kolumny;
  assert.equal(energia.rodzaj, "liczba", "liczba z szumem zapisu jest liczbą");
  assert.equal(energia.zostaje, true);
  assert.deepEqual([numer.zostaje, numer.mozeWrocic], [false, false]);
  assert.ok(["wzorzec", "punkt_poboru"].includes(numer.powod));
});

test("N40a: 24 kolumny godzin to jedna grupa; trzy kolumny osobno; kolumna z inną propozycją dzieli grupę", async () => {
  const pge = await odczyt(generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" }).bajty);
  const grupy = widok(pge).grupy;
  assert.equal(grupy.length, 1);
  assert.equal(grupy[0].liczba, 24);
  assert.deepEqual(grupy[0].indeksy, Array.from({ length: 24 }, (_, i) => 3 + i));
  // Układ rozpoznany ma kolumny stałe: decyzja klienta dla całej grupy niczego nie zmienia.
  const bez = zmienKolumny(pge, grupy[0].indeksy, { zostaje: false });
  assert.equal(widok(bez).kolumny.filter((k) => k.indeks >= 3 && k.zostaje).length, 24);
  // Zmiana jednej decyzji dla całej grupy w pliku nieznanym: jedno polecenie na wszystkie indeksy grupy.
  const doba0 = ukladNieznany({ od: "2026-10-01", do: "2026-10-12", postac: "doba" });
  const nieznana = await odczyt(generujTabele({ naglowki: doba0.naglowki, wiersze: doba0.wiersze }));
  const grupaNieznanej = widok(nieznana).grupy[0];
  const bezGrupy = zmienKolumny(nieznana, grupaNieznanej.indeksy, { zostaje: false });
  assert.equal(widok(bezGrupy).kolumny.filter((k) => grupaNieznanej.indeksy.includes(k.indeks) && k.zostaje).length, 0);

  const trzy = await odczyt(zKolumn(["Data", "H01", "H02", "H03"], [PRZYKLADY_CZASU.data_iso, WYPELNIACZ, WYPELNIACZ.slice().reverse(), WYPELNIACZ.map((x) => `${x}1`)]));
  assert.deepEqual(widok(trzy).grupy, []);

  const doba = ukladNieznany({ od: "2026-10-01", do: "2026-10-12", postac: "doba" });
  const wiersze = doba.wiersze.map((w) => w.map((c, j) => (j === 12 ? "5,5" : c)));
  const podzielona = await odczyt(generujTabele({ naglowki: doba.naglowki, wiersze }));
  const wp = widok(podzielona);
  assert.equal(wp.kolumny[12].zostaje, false, "kolumna H12 ma w każdym wierszu tę samą wartość");
  assert.deepEqual(wp.grupy.map((g) => g.liczba), [11, 12]);
});

test("N99: role: Data, Godzina, Pobór, Oddanie, Strefa; postać kolumnowy; jednostka kWh z nagłówka", async () => {
  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-02", osobnaGodzina: true, strefa: true });
  const w = widok(await odczyt(generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze })));
  assert.deepEqual(ROLE_PLIKU(w), ["data", "godzina", "pobor", "oddanie", "strefa"]);
  assert.ok(w.kolumny.every((x) => x.rolaZrodlo === "narzedzie"));
  assert.equal(w.postac, "kolumnowy");
  assert.deepEqual(w.jednostka, { wartosc: "kWh", zrodlo: "naglowek" });
});

test("N100: role: kolumna rodzaju energii, 24 kolumny godzin, A+ i A-, 1.8.0 i 2.8.0, kvar, różne jednostki", async () => {
  const otworz = async (opcje) => {
    const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-02", ...opcje });
    return widok(await odczyt(generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze })));
  };
  const dlugi = await otworz({ postac: "dlugi" });
  assert.deepEqual(ROLE_PLIKU(dlugi), ["data_godzina", "kierunek", "wartosc"]);
  assert.equal(dlugi.postac, "dlugi");

  const doba = await otworz({ postac: "doba" });
  assert.deepEqual(ROLE_PLIKU(doba), ["data", ...Array(24).fill("godziny_doby")]);
  assert.equal(doba.postac, "doba_w_wierszu");

  for (const [pobor, oddanie] of [["A+", "A-"], ["1.8.0", "2.8.0"], ["Zużycie", "Wprowadzenie do sieci"]]) {
    const w = await otworz({ naglowki: { pobor, oddanie } });
    assert.deepEqual(ROLE_PLIKU(w), ["data_godzina", "pobor", "oddanie"], `${pobor} / ${oddanie}`);
  }

  const kvar = await otworz({ dodatkowe: [{ nazwa: "Moc bierna [kvar]", wartosc: (g) => String((g.pobor % 90) + 1) }] });
  assert.deepEqual(ROLE_PLIKU(kvar), ["data_godzina", "pobor", "oddanie", "inna"]);

  const rozne = await otworz({ naglowki: { oddanie: "Oddanie [Wh]" } });
  assert.deepEqual(rozne.jednostka, { wartosc: "nie_wiem", zrodlo: null });
  // Jednostka bez nawiasu, po odstępie.
  const poOdstepie = await otworz({ naglowki: { pobor: "Pobór kWh", oddanie: "Oddanie kWh" } });
  assert.deepEqual(poOdstepie.jednostka, { wartosc: "kWh", zrodlo: "naglowek" });
  const wh = await otworz({ jednostka: "Wh" });
  assert.deepEqual(wh.jednostka, { wartosc: "Wh", zrodlo: "naglowek" });
  const bez = await otworz({ naglowki: { pobor: "Pobór", oddanie: "Oddanie" } });
  assert.deepEqual(bez.jednostka, { wartosc: "nie_wiem", zrodlo: null });
});

test("role: kolumna z liczbami od 0 do 24 i nagłówkiem godz to godzina; osobny wyraz a+ nie dopasuje „Strefa-1”", async () => {
  const godziny = Array.from({ length: 20 }, (_, i) => String(i % 24));
  const g = widok(await odczyt(zKolumn(["Godz.", "Pobór"], [godziny, WYPELNIACZ]))).kolumny[0];
  assert.equal(g.rola, "godzina");
  const strefa = widok(await odczyt(zKolumn(["Strefa-1", "Pobór"], [["Szczyt", "Reszta"], WYPELNIACZ]))).kolumny[0];
  assert.equal(strefa.rola, "strefa");
  const nie = widok(await odczyt(zKolumn(["Coś", "Pobór"], [["Szczyt", "Reszta"], WYPELNIACZ]))).kolumny[0];
  assert.equal(nie.rola, "nie_wiem");
  const jednostka = widok(await odczyt(zKolumn(["Jednostka", "Pobór", "Oddanie"], [["kWh", "Wh"], WYPELNIACZ, WYPELNIACZ]))).kolumny[0];
  assert.equal(jednostka.rola, "jednostka");
});

test("N101: klient zmienia rolę i jednostkę, wybiera z powrotem propozycje, usuwa kolumnę z rolą pobor", async () => {
  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  const stan = await odczyt(generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze }));
  const zmieniony = zmienJednostke(zmienRole(stan, [1], "inna"), "Wh");
  const w = widok(zmieniony);
  assert.deepEqual([w.kolumny[1].rola, w.kolumny[1].rolaZrodlo], ["inna", "klient"]);
  assert.deepEqual(w.jednostka, { wartosc: "Wh", zrodlo: "klient" });
  assert.equal(w.postac, "kolumnowy", "oddanie zostaje, więc postać ta sama");

  const z_powrotem = widok(zmienJednostke(zmienRole(zmieniony, [1], "pobor"), "kWh"));
  assert.deepEqual([z_powrotem.kolumny[1].rola, z_powrotem.kolumny[1].rolaZrodlo], ["pobor", "narzedzie"]);
  assert.deepEqual(z_powrotem.jednostka, { wartosc: "kWh", zrodlo: "naglowek" });

  // Stan wejściowy się nie zmienił.
  assert.deepEqual(widok(stan).jednostka, { wartosc: "kWh", zrodlo: "naglowek" });
  assert.equal(widok(stan).kolumny[1].rolaZrodlo, "narzedzie");

  // Usunięcie kolumn z rolą pobor i oddanie: kolumny bez roli, postać policzona od nowa.
  const bez = widok(zmienKolumny(stan, [1], { zostaje: false }));
  assert.equal(bez.kolumny[1].rola, null);
  assert.equal(bez.postac, "kolumnowy");
  const bezObu = widok(zmienKolumny(stan, [1, 2], { zostaje: false }));
  assert.equal(bezObu.postac, "nieustalona");
  // Jednostka z nagłówków policzona od nowa: bez kolumn z ilością nie ma z czego jej brać.
  assert.deepEqual(bezObu.jednostka, { wartosc: "nie_wiem", zrodlo: null });
  // Rola spoza listy nie jest przyjmowana.
  assert.throws(() => zmienRole(stan, [1], "wymyslona"));
  assert.ok(ROLE.includes("nie_wiem"));
  assert.equal(ROLE.length, 12);
});

test("kolumna pusta i kolumna usunięta przez klienta nie mają tekstu powodu (kluczPowodu null), pozostałe powody mają", async () => {
  const pusta = (await kolumna("Pusta", ["", "  "])).k;
  assert.deepEqual([pusta.powod, pusta.kluczPowodu, pusta.kluczRodzaju], ["pusta", null, "ogolny_rodzaj_pusta"]);
  // Kolumna, którą narzędzie proponowało zostawić, a klient ją usunął: powód `klient` bez tekstu.
  const { stan } = await kolumna("Pobór", WYPELNIACZ);
  const usunieta = widok(zmienKolumny(stan, [0], { zostaje: false })).kolumny[0];
  assert.deepEqual([usunieta.zostaje, usunieta.powod, usunieta.kluczPowodu], [false, "klient", null]);
  // Kolumna usunięta przez narzędzie z powodem: tekst powodu jest.
  const stala = (await kolumna("Stała", ["taryfa"])).k;
  assert.deepEqual([stala.powod, stala.kluczPowodu], ["stala", "ogolny_powod_stala"]);
  // Kolumna, która zostaje, nie ma ani powodu, ani klucza.
  const zostaje = widok(stan).kolumny[0];
  assert.deepEqual([zostaje.zostaje, "powod" in zostaje, "kluczPowodu" in zostaje], [true, false, false]);
});

test("N101 (zapis): zmiany klienta w zgloszenie.json: rola i jednostka ze źródłem klient, kolumna usunięta bez kluczy roli, powrót do propozycji", async () => {
  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  const stan = await odczyt(generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze }));
  const zmieniony = zmienKolumny(zmienJednostke(zmienRole(stan, [1], "inna"), "Wh"), [2], { zostaje: false });
  const opis = opisPliku(zmieniony);
  assert.deepEqual(opis.kolumny[1], { nazwa: "Pobór [kWh]", rodzaj: "liczba", zostaje: true, rola: "inna", rola_zrodlo: "klient" });
  assert.deepEqual(opis.kolumny[2], { nazwa: "Oddanie [kWh]", rodzaj: "liczba", zostaje: false, powod: "klient" });
  assert.deepEqual(opis.opis_ukladu, { postac: "nieustalona", jednostka: "Wh", jednostka_zrodlo: "klient" });
  // Z powrotem do propozycji: zapis jak bez zmian (źródła sprzed zmiany).
  const z_powrotem = opisPliku(zmienKolumny(zmienJednostke(zmienRole(zmieniony, [1], "pobor"), "kWh"), [2], { zostaje: true }));
  assert.deepEqual(z_powrotem, opisPliku(stan));
  assert.deepEqual(z_powrotem.opis_ukladu, { postac: "kolumnowy", jednostka: "kWh", jednostka_zrodlo: "naglowek" });
});

test("opis pliku: kolumny z rodzajem, decyzją, powodem, rolą i jej źródłem; kolumna usunięta bez kluczy roli", async () => {
  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  const tabela = k.wiersze.map((w) => [...w, "stała"]);
  const stan = await odczyt(generujTabele({ naglowki: [...k.naglowki, "Typ"], wiersze: tabela }));
  const opis = opisPliku(stan);
  assert.deepEqual(opis.kolumny[0], { nazwa: "Data i godzina", rodzaj: "czas", zostaje: true, rola: "data_godzina", rola_zrodlo: "narzedzie" });
  assert.deepEqual(opis.kolumny[3], { nazwa: "Typ", rodzaj: "stala", zostaje: false, powod: "stala" });
  assert.deepEqual(opis.opis_ukladu, { postac: "kolumnowy", jednostka: "kWh", jednostka_zrodlo: "naglowek" });
  const klient = opisPliku(zmienKolumny(zmienRole(stan, [1], "inna"), [3], { zostaje: true }));
  assert.deepEqual(klient.kolumny[1], { nazwa: "Pobór [kWh]", rodzaj: "liczba", zostaje: true, rola: "inna", rola_zrodlo: "klient" });
  assert.deepEqual(klient.kolumny[3], { nazwa: "Typ", rodzaj: "stala", zostaje: true, rola: "nie_wiem", rola_zrodlo: "narzedzie" });
});

test("N70: plik bez nagłówka: kolumny kolumna_<n>, w pliku wyjściowym i w opisie nie ma wartości pierwszego wiersza, nagłówek false", async () => {
  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  const pierwszy = k.wiersze[0];
  const stan = await odczyt(generujTabele({ naglowki: null, wiersze: k.wiersze }));
  const w = widok(stan);
  assert.equal(w.naglowek, false);
  assert.deepEqual(w.kolumny.map((c) => c.nazwa), ["kolumna_1", "kolumna_2", "kolumna_3"]);
  assert.deepEqual(w.grupy, [], "kolumny bez nagłówka nie tworzą grup");
  const opis = opisPliku(stan);
  assert.equal(opis.naglowek, false);
  assert.deepEqual(opis.kolumny.map((c) => c.nazwa), ["kolumna_1", "kolumna_2", "kolumna_3"]);
  assert.ok(pierwszy.every((p) => !JSON.stringify(opis).includes(p) || p.length < 3), "w opisie nie ma wartości z pierwszego wiersza");
  const wyjscie = plikWyjsciowy(stan);
  const linie = wyjscie.tekst.split("\n");
  assert.equal(linie[0], "kolumna_1;kolumna_2;kolumna_3");
  assert.equal(linie[1], pierwszy.join(";"), "pierwszy wiersz zostaje danymi");
  assert.equal(linie.length, 1 + k.wiersze.length + 1);
});

test("N78: wiersze odrzucone przed tabelą i po niej dają komunikat z ich liczbami, plik bez nich nie", async () => {
  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  const z = widok(await odczyt(generujTabele({ opis: [["Raport"], ["Operator", "Przykład"]], naglowki: k.naglowki, wiersze: k.wiersze, suma: ["Suma", "1"] })));
  assert.deepEqual(z.komunikaty.find((m) => m.klucz === "ogolny_pominiete"), { klucz: "ogolny_pominiete", wstawki: { przed: 2, po: 1 } });
  const bez = widok(await odczyt(generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze })));
  assert.ok(!bez.komunikaty.some((m) => m.klucz === "ogolny_pominiete"));
  assert.deepEqual(bez.komunikaty.map((m) => m.klucz), ["ogolny_wstep", "ogolny_postac_kolumnowy"]);
});

test("N91: nagłówek z końcem linii w komórce arkusza jest czytany z odstępem zamiast końca linii", async () => {
  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-02" });
  const wiersze = [
    { komorki: [{ tekst: "Data i godzina" }, { tekst: "Pobór\n[kWh]" }, { tekst: "Oddanie [kWh]" }] },
    ...k.wiersze.map((w) => ({ komorki: [{ tekst: w[0] }, { tekst: w[1] }, { tekst: w[2] }] })),
  ];
  const stan = await odczyt(await zapiszXlsx({ arkusze: [{ nazwa: "Dane", wiersze }] }));
  assert.equal(widok(stan).kolumny[1].nazwa, "Pobór [kWh]");
  assert.deepEqual(widok(stan).kolumny.map((c) => c.rola), ["data_godzina", "pobor", "oddanie"]);
});

test("jednostka z kolumny z rolą jednostka, próbka wartości kolumny i kolumny stałe po przywróceniu", async () => {
  const wartosci = Array.from({ length: 20 }, (_, i) => `${i + 1},5`);
  const stan = await odczyt(zKolumn(["Data", "Jednostka", "Pobór"], [PRZYKLADY_CZASU.data_godzina, ["kWh"], wartosci]));
  const przywrocony = zmienKolumny(stan, [1], { zostaje: true });
  const w = widok(przywrocony);
  assert.equal(w.kolumny[1].rola, "jednostka");
  assert.deepEqual(w.jednostka, { wartosc: "kWh", zrodlo: "kolumna" });
  assert.deepEqual(widok(stan).jednostka, { wartosc: "nie_wiem", zrodlo: null }, "kolumna usunięta nie podaje jednostki");
  assert.deepEqual(w.kolumny[2].probka, ["1,5", "2,5", "3,5"]);
  const dluga = await kolumna("Opis", ["a".repeat(35), "b".repeat(35)]);
  assert.deepEqual(dluga.k.probka.map((p) => p.length), [30, 30, 30], "trzy pierwsze wartości, każda skrócona do 30 znaków");
});

test("układ rozpoznany: decyzja klienta o kolumnie potrzebnej do zakresu niczego nie zmienia, zakres zostaje policzony", async () => {
  const { zlozZestaw } = await import("../app/lib/ogolny-zestaw.js");
  const w = await odczytajPlik(generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" }).bajty);
  assert.equal(zlozZestaw([w]).zakres.pelne_miesiace, 1);
  const bezKierunku = zlozZestaw([{ ...w, stan: zmienKolumny(w.stan, [2], { zostaje: false }) }]);
  assert.equal(bezKierunku.uklad, "pge_ebok");
  assert.equal(bezKierunku.zakres.pelne_miesiace, 1);
  assert.equal(bezKierunku.zakresKlucz, "zakres_za_krotki", "jeden pełny miesiąc w pliku PGE: tekst zakresu jak w trybie Taurona");
  assert.deepEqual(bezKierunku.zatrzymania, []);
  // Plik nieznany ma zakres z dni, gdy ma kolumnę z datą i energię; bez kolumny z datą zakresu nie ma.
  const k = ukladNieznany({ od: "2026-10-01", do: "2026-10-31" });
  const nieznany = await odczytajPlik(generujTabele({ naglowki: k.naglowki, wiersze: k.wiersze }));
  const z = zlozZestaw([nieznany], { operator: "inny" });
  assert.equal(z.zakres.podstawa, "dni");
  assert.equal(z.zakresKlucz, "ogolny_zakres_miesiace");
  const bezDaty = zlozZestaw([{ ...nieznany, stan: zmienKolumny(nieznany.stan, [0], { zostaje: false }) }], { operator: "inny" });
  assert.equal(bezDaty.zakres, null);
  assert.equal(bezDaty.zakresKlucz, "ogolny_zakres");
});
