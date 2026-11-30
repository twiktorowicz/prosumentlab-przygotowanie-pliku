// Plik o nieznanym układzie (tryb ogólny): blokada „Dalej” po usunięciu ostatniej kolumny z energią
// pobraną, oddaną albo z rodzajem energii (N115), zakres liczony z dni (N116) i ostrzeżenie o tej
// samej roli przy kilku kolumnach (N117). Moduły: ogolny.js, ogolny-uklady.js, ogolny-zestaw.js,
// zgloszenie-ogolny.js, ogolny-opis.js. Karta pliku, lista miesięcy w kroku 2 i „Dalej” są na stronie,
// więc je sprawdza próba w przeglądarce. Dane tylko z generatora.
//
// Reguły w skrócie:
// - ogolny_kierunek_usuniety: klient usunął kolumnę z rolą `pobor`, `oddanie` albo `kierunek` (rola po jego
//   zmianach, bez nich z propozycji) i w żadnym pliku zgłoszenia nie zostaje kolumna z tą rolą;
// - zakres z dni (`podstawa: "dni"`): każdy plik ma kolumnę `data` albo `data_godzina` i energię jako
//   kolumny `pobor` i `oddanie`, `wartosc` z `kierunek` albo `godziny_doby` z `kierunek`; dzień to data
//   z komórki (bez godziny i bez przeliczania czasu), liczy się, gdy ma pobór i oddanie; pierwsza i ostatnia
//   doba pliku, w której każdy wiersz ma godzinę 00:00 albo 24:00, nie liczy się; bez blad_sprzeczne;
// - ogolny_rola_powtorzona: jedno zdanie na rolę (data, godzina, data_godzina, pobor, oddanie, wartosc,
//   kierunek) wybraną w co najmniej dwóch pozostawionych kolumnach pliku.

import { test } from "node:test";
import assert from "node:assert/strict";

import { odczytajPlik, widok, zmienKolumny, zmienRole } from "../app/lib/ogolny.js";
import { przygotujZestaw, wstawkiZakresu, zlozZestaw } from "../app/lib/ogolny-zestaw.js";
import { miesiaceFaktury } from "../app/lib/zakres.js";
import { dzienZCzasu } from "../app/lib/ogolny-wzorce.js";
import { zlozZgloszenieZestawu } from "../app/lib/zgloszenie-ogolny.js";
import { tekst } from "../app/lib/odmiana.js";
import { TEKSTY } from "../app/teksty.js";
import { generujPgeEbok, generujTabele, ukladNieznany } from "../narzedzia/generator.mjs";

const NUMER = "K7M3-Q9TX";
const DATA = "2026-12-01";
const KIERUNEK = "ogolny_kierunek_usuniety";
const POWTORZONA = "ogolny_rola_powtorzona";
const tekstPliku = (bajty) => new TextDecoder("utf-8", { fatal: true }).decode(bajty);
const jsonPliku = (w, nazwa) => JSON.parse(tekstPliku(w.zawartosc.find((p) => p.nazwa === nazwa).bajty));
const stanZ = async (bajty) => {
  const w = await odczytajPlik(bajty);
  assert.equal(w.ok, true, w.kod);
  return w.stan;
};
const zestawZ = (stany, operator = "inny") => zlozZestaw(stany.map((stan) => ({ ok: true, tryb: "ogolny", stan })), { operator });
const zgloszenieZ = (zestaw, formularz = {}) => zlozZgloszenieZestawu({ zestaw, formularz, numer: NUMER, utworzono: DATA, potwierdzenie: true });
const role = (stan) => widok(stan).kolumny.map((k) => (k.zostaje ? k.rola : null));

// Tabela z generatora: kolumnowa (Data i godzina; Pobór; Oddanie), z możliwością zmiany wierszy i nagłówków.
const kolumnowa = (opcje = {}, przerob = (u) => u) => {
  const u = przerob(ukladNieznany(opcje));
  return generujTabele({ naglowki: u.naglowki, wiersze: u.wiersze });
};
// Znaczniki początku godziny zamiast końca: pierwszy wiersz to początek pierwszej doby, każdy następny to
// koniec poprzedniego (generator zapisuje znacznik końca godziny).
const poczatkiGodzin = (u) => {
  const konce = u.wiersze.map((w) => w[0]);
  const poczatek = `${konce[0].slice(0, 10)} 00:00`;
  return { ...u, wiersze: u.wiersze.map((w, i) => [i === 0 ? poczatek : konce[i - 1], ...w.slice(1)]) };
};
const KROTKI = { od: "2026-10-01", do: "2026-10-02" };
const PAZDZIERNIK = { od: "2026-10-01", do: "2026-10-31" };

// --- N115: usunięta kolumna jednej energii zatrzymuje „Dalej” ----------------------------------------------

test("N115: usunięcie Oddania zatrzymuje „Dalej” (tekst przy pliku i zatrzymanie zestawu), przywrócenie puszcza", async () => {
  const stan = await stanZ(kolumnowa(KROTKI));
  assert.deepEqual(role(stan), ["data_godzina", "pobor", "oddanie"]);
  assert.deepEqual(widok(stan).zatrzymania, []);
  assert.deepEqual(zestawZ([stan]).zatrzymania, []);

  const bez = zmienKolumny(stan, [2], { zostaje: false });
  assert.deepEqual(widok(bez).usunieteRoleEnergii, ["oddanie"]);
  const zestaw = zestawZ([bez]);
  assert.deepEqual(zestaw.zatrzymania, [KIERUNEK]);
  assert.equal(zestaw.przyjete[0].kierunekUsuniety, true, "tekst stoi przy pliku, z którego usunięto kolumnę");
  const zg = zgloszenieZ(zestaw);
  assert.deepEqual([zg.moznaZapisac, zg.powod], [false, "zatrzymanie"]);
  assert.ok(zg.zatrzymania.includes(KIERUNEK));

  const wraca = zmienKolumny(bez, [2], { zostaje: true });
  assert.deepEqual(widok(wraca).usunieteRoleEnergii, []);
  const dalej = zestawZ([wraca]);
  assert.deepEqual(dalej.zatrzymania, []);
  assert.equal(dalej.przyjete[0].kierunekUsuniety, false);
  assert.equal(zgloszenieZ(dalej).moznaZapisac, true);
  // Usunięcie Poboru działa tak samo.
  assert.deepEqual(zestawZ([zmienKolumny(stan, [1], { zostaje: false })]).zatrzymania, [KIERUNEK]);
});

test("N115: drugi plik zgłoszenia ma kolumnę z tą rolą: przechodzi; liczy się całe zgłoszenie, nie plik", async () => {
  const pazdziernik = await stanZ(kolumnowa(PAZDZIERNIK));
  const listopad = await stanZ(kolumnowa({ od: "2026-11-01", do: "2026-11-30" }));
  const bezOddania = zmienKolumny(pazdziernik, [2], { zostaje: false });
  const zestaw = zestawZ([bezOddania, listopad]);
  assert.deepEqual(zestaw.zatrzymania, []);
  assert.ok(zestaw.przyjete.every((p) => p.kierunekUsuniety === false));
  // Gdy drugi plik też straci oddanie, zatrzymanie wraca, przy obu plikach.
  const oba = zestawZ([bezOddania, zmienKolumny(listopad, [2], { zostaje: false })]);
  assert.deepEqual(oba.zatrzymania, [KIERUNEK]);
  assert.deepEqual(oba.przyjete.map((p) => p.kierunekUsuniety), [true, true]);
});

test("N115: kolumna ze zmienioną rolą (na inna) i usunięta nie zatrzymuje; plik z samym poborem od początku nie jest zatrzymany", async () => {
  const stan = await stanZ(kolumnowa(KROTKI));
  for (const kolejnosc of ["rola_potem_usuniecie", "usuniecie_potem_rola"]) {
    const bezRoli = kolejnosc === "rola_potem_usuniecie"
      ? zmienKolumny(zmienRole(stan, [2], "inna"), [2], { zostaje: false })
      : zmienRole(zmienKolumny(stan, [2], { zostaje: false }), [2], "inna");
    assert.deepEqual(widok(bezRoli).usunieteRoleEnergii, [], kolejnosc);
    const zestaw = zestawZ([bezRoli]);
    assert.deepEqual(zestaw.zatrzymania, [], kolejnosc);
    assert.equal(zestaw.zakresKlucz, "ogolny_zakres_kierunek", kolejnosc);
    assert.equal(zestaw.zakres, null, kolejnosc);
    assert.ok(zestaw.uwagi.some((u) => u.kod === "ZAKRES_BRAK_KIERUNKU" && u.gdzie === "zakres"), kolejnosc);
    assert.equal(zgloszenieZ(zestaw).moznaZapisac, true, kolejnosc);
  }
  // Rola zmieniona na oddanie (np. z „nie wiem”) i kolumna usunięta: liczy się rola klienta.
  const ukryta = ukladNieznany(KROTKI);
  const zInna = await stanZ(generujTabele({ naglowki: [ukryta.naglowki[0], ukryta.naglowki[1], "Opis wartości"], wiersze: ukryta.wiersze.map((w) => [w[0], w[1], w[2]]) }));
  assert.equal(role(zInna)[2], "nie_wiem");
  const jakOddanie = zmienKolumny(zmienRole(zInna, [2], "oddanie"), [2], { zostaje: false });
  assert.deepEqual(widok(jakOddanie).usunieteRoleEnergii, ["oddanie"]);
  assert.deepEqual(zestawZ([jakOddanie]).zatrzymania, [KIERUNEK]);

  // Plik z samym poborem od początku: bez zatrzymania, tekst o jednym kierunku.
  const tylkoPobor = await stanZ(kolumnowa(KROTKI, (u) => ({ ...u, naglowki: u.naglowki.slice(0, 2), wiersze: u.wiersze.map((w) => w.slice(0, 2)) })));
  assert.deepEqual(role(tylkoPobor), ["data_godzina", "pobor"]);
  const zestaw = zestawZ([tylkoPobor]);
  assert.deepEqual(zestaw.zatrzymania, []);
  assert.equal(zestaw.zakresKlucz, "ogolny_zakres_kierunek");
  assert.equal(zgloszenieZ(zestaw).moznaZapisac, true);
});

test("N115: postać długa: usunięcie kolumny Rodzaj (rola kierunek) zatrzymuje, przywrócenie puszcza", async () => {
  const stan = await stanZ(generujTabele(ukladNieznany({ ...KROTKI, postac: "dlugi" })));
  assert.deepEqual(role(stan), ["data_godzina", "kierunek", "wartosc"]);
  const bez = zmienKolumny(stan, [1], { zostaje: false });
  assert.deepEqual(widok(bez).usunieteRoleEnergii, ["kierunek"]);
  assert.deepEqual(zestawZ([bez]).zatrzymania, [KIERUNEK]);
  assert.deepEqual(zestawZ([zmienKolumny(bez, [1], { zostaje: true })]).zatrzymania, []);
  // Usunięcie samej Wartości nie jest usunięciem energii pobranej, oddanej ani rodzaju: zatrzymuje inna blokada.
  assert.deepEqual(widok(zmienKolumny(stan, [2], { zostaje: false })).usunieteRoleEnergii, []);
});

test("N115: przy zbiegu z innymi zatrzymaniami zestaw ma wszystkie, w tej samej kolejności co przy innych blokadach", async () => {
  const stan = await stanZ(kolumnowa(KROTKI));
  const bez = zmienKolumny(stan, [0, 2], { zostaje: false });
  assert.deepEqual(zestawZ([bez]).zatrzymania, ["ogolny_za_malo_kolumn", "ogolny_brak_danych_usuniete", KIERUNEK]);
  assert.deepEqual(zestawZ([bez], null).zatrzymania, ["ogolny_za_malo_kolumn", "ogolny_brak_danych_usuniete", KIERUNEK, "ogolny_operator_brak"]);
});

test("N115: układ rozpoznany nie ma tej blokady: decyzja klienta o jego kolumnach niczego nie zmienia, zestaw bez zatrzymań", async () => {
  const pge = await stanZ(generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" }).bajty);
  assert.equal(pge.uklad, "pge_ebok");
  // Kolumna kierunku jest w układzie PGE stała; próba jej usunięcia nie działa, a zestaw nie dostaje zatrzymania.
  const zestaw = zestawZ([zmienKolumny(pge, [2], { zostaje: false })], null);
  assert.deepEqual(zestaw.zatrzymania, []);
  assert.deepEqual(zestaw.przyjete.map((p) => p.kierunekUsuniety), [false]);
  assert.deepEqual(widok(pge).usunieteRoleEnergii, []);
});

test("N115: tekst ogolny_kierunek_usuniety jest w tekstach dla klienta, co do znaku", () => {
  assert.equal(TEKSTY[KIERUNEK], "Usunięta jest kolumna z energią pobraną, z energią oddaną albo z rodzajem energii. Do raportu potrzebujemy energii pobranej i oddanej. Przywróć tę kolumnę, żeby przejść dalej.");
});

// --- N116: zakres w pliku nieznanym liczony z dni -----------------------------------------------------------

const ZAKRES_PAZDZIERNIK = { podstawa: "dni", pelne_miesiace: 1, ciag_od: "2026-10", ciag_do: "2026-10", ciag_miesiace: 1, klasyfikacja: "za_krotki" };

async function zakresPliku(bajty) {
  const zestaw = await przygotujZestaw(Array.isArray(bajty) ? bajty : [bajty], { operator: "inny" });
  assert.equal(zestaw.uklad, "nieznany");
  assert.equal(zestaw.przyjete.length, Array.isArray(bajty) ? bajty.length : 1);
  return zestaw;
}
function sprawdzPazdziernik(zestaw, opis) {
  assert.deepEqual(zestaw.zakres, ZAKRES_PAZDZIERNIK, opis);
  assert.equal(zestaw.zakresKlucz, "ogolny_zakres_miesiace", opis);
  assert.deepEqual(zestaw.analiza.miesiacePelne, [{ rok: 2026, miesiac: 10 }], opis);
  assert.deepEqual(miesiaceFaktury(zestaw.analiza).map((m) => m.wartosc), ["2026-10"], `${opis}: lista miesięcy w kroku 2`);
  const wstawki = wstawkiZakresu(zestaw.zakres, TEKSTY.miesiace_dopelniacz);
  assert.equal(tekst(TEKSTY, "ogolny_zakres_miesiace", wstawki), "Pliki obejmują 1 pełny miesiąc z rzędu, od października 2026 r. do października 2026 r.", opis);
  assert.deepEqual(zestaw.analiza.blokady, [], opis);
}

test("N116 (a) i (b): kolumnowy RRRR-MM-DD GG:MM za październik 2026, znacznik końca albo początku godziny: 1 miesiąc, podstawa dni", async () => {
  const koniec = await zakresPliku(kolumnowa(PAZDZIERNIK));
  assert.equal(koniec.przyjete[0].stanPliku.tabela.dane.at(-1)[0], "2026-11-01 00:00", "ostatni wiersz ma znacznik końca ostatniej godziny");
  sprawdzPazdziernik(koniec, "znacznik końca godziny");
  // Wiersz z północą 1 listopada to skrajna doba z samymi godzinami 00:00: nie liczy się, więc bez zakres_niepelny.
  assert.deepEqual(koniec.uwagi, []);
  assert.deepEqual(koniec.analiza.miesiacePlikow, { od: { rok: 2026, miesiac: 10 }, do: { rok: 2026, miesiac: 10 } });
  const poczatek = await zakresPliku(kolumnowa(PAZDZIERNIK, poczatkiGodzin));
  assert.equal(poczatek.przyjete[0].stanPliku.tabela.dane.at(-1)[0], "2026-10-31 23:00");
  sprawdzPazdziernik(poczatek, "znacznik początku godziny");
  assert.deepEqual(poczatek.uwagi, []);
});

test("N116: skrajna doba: plik do 1 listopada 05:00 ma zakres_niepelny; plik dobowy z samymi północami traci tylko pierwszą i ostatnią dobę; sama data bez godziny reguły nie uruchamia", async () => {
  // Dane do 2026-11-01 05:00 (znacznik końca godziny): doba 1 listopada ma wiersze 00:00–05:00, więc się liczy.
  const doPiatej = await zakresPliku(kolumnowa({ od: "2026-10-01", do: "2026-11-01" }, (u) => ({ ...u, wiersze: u.wiersze.filter((w) => w[0] <= "2026-11-01 05:00") })));
  assert.equal(doPiatej.przyjete[0].stanPliku.tabela.dane.at(-1)[0], "2026-11-01 05:00");
  assert.equal(doPiatej.zakres.pelne_miesiace, 1);
  const niepelny = doPiatej.uwagi.find((u) => u.kod === "ZAKRES_NIEPELNY");
  assert.deepEqual([niepelny?.od, niepelny?.do], [{ rok: 2026, miesiac: 10, dzien: 1 }, { rok: 2026, miesiac: 11, dzien: 1 }]);

  // Plik dobowy z samymi północami: reguła skrajnej doby nie działa, bo żaden wiersz nie ma innej godziny. Liczy się
  // każda doba, październik jest pełny i bez uwag (data z arkusza w formacie z godziną też tak wygląda).
  const dni = Array.from({ length: 31 }, (_, i) => `2026-10-${String(i + 1).padStart(2, "0")} 00:00`);
  const dobowy = (daty) => generujTabele({ naglowki: ["Data i godzina", "Pobór [kWh]", "Oddanie [kWh]"], wiersze: daty.map((d, i) => [d, `${i + 1},5`, `${i + 3},25`]) });
  const samePolnoce = await zakresPliku(dobowy(dni));
  assert.deepEqual(samePolnoce.zakres, ZAKRES_PAZDZIERNIK);
  assert.deepEqual(samePolnoce.uwagi, []);
  assert.deepEqual((await zakresPliku(dobowy(dni.map((d) => `${d}:00`)))).zakres, ZAKRES_PAZDZIERNIK, "00:00:00");

  // Ten sam plik z jednym wierszem o innej godzinie (15.10 w południe): reguła działa, odpadają pierwsza (1.10) i ostatnia
  // (31.10) doba, zostają 2–30.10: październik niepełny, zakres_niepelny od 2.10 do 30.10, brak pełnego miesiąca.
  const zDob = await zakresPliku(dobowy([...dni, "2026-10-15 12:00"]));
  assert.equal(zDob.zakres.pelne_miesiace, 0);
  assert.equal(zDob.zakresKlucz, "ogolny_zakres_brak");
  const nz = zDob.uwagi.find((u) => u.kod === "ZAKRES_NIEPELNY");
  assert.deepEqual([nz?.od, nz?.do], [{ rok: 2026, miesiac: 10, dzien: 2 }, { rok: 2026, miesiac: 10, dzien: 30 }]);

  // Ta sama tabela z samą datą (bez godziny): reguły nie ma, liczy się każda doba, październik pełny, bez uwagi.
  const bezGodziny = await zakresPliku(dobowy(dni.map((d) => d.slice(0, 10))));
  assert.deepEqual(bezGodziny.zakres, ZAKRES_PAZDZIERNIK);
  assert.deepEqual(bezGodziny.uwagi, []);

  // Skrajna doba z wierszem o innej godzinie nie odpada (tu ostatnia; pierwsza ma same północe i odpada).
  const zInnaGodzina = dni.map((d, i) => (i === 30 ? "2026-10-31 12:00" : d));
  const zInna = (await zakresPliku(dobowy(zInnaGodzina))).uwagi.find((u) => u.kod === "ZAKRES_NIEPELNY");
  assert.deepEqual([zInna?.od.dzien, zInna?.do.dzien], [2, 31]);
  // Układ rozpoznany (plik eLicznika, znacznik końca godziny) tej reguły nie dostaje: jego zakres liczy godziny.
  const { generujElicznikDane } = await import("../narzedzia/generator.mjs");
  const dane = await przygotujZestaw([generujElicznikDane({ od: "2026-10-01", do: "2026-10-31" }).bajty]);
  assert.equal(dane.zakres.podstawa, "godziny");
  assert.equal(dane.zakres.pelne_miesiace, 1);
});

test("N116: pliki z północą w każdej komórce daty dają pełne miesiące bez uwag: doba w wierszu z datą 00:00:00, data 00:00:00 z godziną 1–24 w osobnej kolumnie, 12 plików miesięcznych dobowych", async () => {
  const dzien = (n) => `2026-10-${String(n).padStart(2, "0")}`;
  // Doba w wierszu z kolumną kierunku, data z godziną 00:00:00.
  const doba = kolumnowa({ ...PAZDZIERNIK, postac: "doba" }, (u) => ({
    naglowki: [u.naglowki[0], "Rodzaj energii", ...u.naglowki.slice(1)],
    wiersze: u.wiersze.flatMap((w) => [[`${w[0]} 00:00:00`, "Energia pobrana", ...w.slice(1)], [`${w[0]} 00:00:00`, "Energia oddana", ...w.slice(1)]]),
  }));
  const dobaZestaw = await zakresPliku(doba);
  assert.deepEqual(dobaZestaw.zakres, ZAKRES_PAZDZIERNIK, "doba w wierszu");
  assert.deepEqual(dobaZestaw.uwagi, [], "doba w wierszu");

  // Data z północą i godzina 1–24 w osobnej kolumnie: komórki daty nie mają godziny innej niż północ.
  const wiersze = [];
  for (let d = 1; d <= 31; d++) for (let g = 1; g <= 24; g++) wiersze.push([`${dzien(d)} 00:00:00`, String(g), `${(d + g) % 9},5`, `${(d * g) % 7},25`]);
  const osobna = generujTabele({ naglowki: ["Data", "Godzina", "Pobór [kWh]", "Oddanie [kWh]"], wiersze });
  assert.deepEqual(role(await stanZ(osobna)), ["data_godzina", "godzina", "pobor", "oddanie"]);
  const osobnaZestaw = await zakresPliku(osobna);
  assert.deepEqual(osobnaZestaw.zakres, ZAKRES_PAZDZIERNIK, "godzina w osobnej kolumnie");
  assert.deepEqual(osobnaZestaw.uwagi, [], "godzina w osobnej kolumnie");

  // Dwanaście plików miesięcznych, każdy z jednym wierszem na dobę o godzinie 00:00: dwanaście pełnych miesięcy z rzędu.
  const dniMiesiaca = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const pliki = dniMiesiaca.map((ile, m) => dobowyMiesiac(m + 1, ile));
  const rok = await zakresPliku(pliki);
  assert.deepEqual(rok.zakres, { podstawa: "dni", pelne_miesiace: 12, ciag_od: "2026-01", ciag_do: "2026-12", ciag_miesiace: 12, klasyfikacja: "raport" });
  assert.deepEqual(rok.uwagi, []);
  assert.equal(rok.zakresKlucz, "ogolny_zakres_miesiace");
});

function dobowyMiesiac(miesiac, dni) {
  const mm = String(miesiac).padStart(2, "0");
  const wiersze = Array.from({ length: dni }, (_, i) => [`2026-${mm}-${String(i + 1).padStart(2, "0")} 00:00`, `${(i + miesiac) % 9},5`, `${(i % 7) + (miesiac % 3)},25`]);
  return generujTabele({ naglowki: ["Data i godzina", "Pobór [kWh]", "Oddanie [kWh]"], wiersze });
}

test("N116: gdy żaden wiersz nie dał dnia z poborem albo oddaniem, zostaje ogolny_zakres bez klucza zakres i bez ZAKRES_BRAK_KIERUNKU", async () => {
  const bezDnia = (zestaw, opis) => {
    assert.equal(zestaw.zakres, null, opis);
    assert.equal(zestaw.zakresKlucz, "ogolny_zakres", opis);
    assert.deepEqual(zestaw.uwagi, [], opis);
    assert.equal("zakres" in jsonPliku(zgloszenieZ(zestaw), "zgloszenie.json"), false, opis);
  };
  // Kierunek „A+” i „A-” ustawiony przez klienta: wartości bez „pob” i „odd” nie dają ani poboru, ani oddania.
  const dlugi = await stanZ(generujTabele(ukladNieznany({ ...PAZDZIERNIK, postac: "dlugi" })));
  const dlugiAplusy = generujTabele({ naglowki: ["Data i godzina", "Rodzaj", "Wartość [kWh]"], wiersze: dlugi.tabela.dane.map((w) => [w[0], w[1] === "Energia pobrana" ? "A+" : "A-", w[2]]) });
  const aplus = await stanZ(dlugiAplusy);
  // Kolumna „Rodzaj” z wartościami „A+” i „A-” jest rodzajem „tekst” (usunięta z propozycji): klient ją przywraca.
  const reczne = zmienRole(zmienRole(zmienKolumny(aplus, [1], { zostaje: true }), [1], "kierunek"), [2], "wartosc");
  assert.deepEqual(role(reczne), ["data_godzina", "kierunek", "wartosc"]);
  bezDnia(zestawZ([reczne]), "A+ i A-");
  // Kolumna z rolą daty, w której nie ma dat (tu: kolumna liczb).
  const stan = await stanZ(kolumnowa(PAZDZIERNIK));
  bezDnia(zestawZ([zmienRole(zmienRole(stan, [0], "inna"), [1], "data")]), "rola daty bez dat");
  // Daty spoza lat 2010–2099 i nieistniejące.
  const tabela = (daty) => generujTabele({ naglowki: ["Data", "Pobór [kWh]", "Oddanie [kWh]"], wiersze: daty.map((data, i) => [data, `${i + 1},5`, `${i + 3},25`]) });
  bezDnia(await zakresPliku(tabela(["2026-02-30", "2009-12-31", "2100-01-01", "2026-02-31"])), "daty złe");
  // Jeden plik z dniem, drugi bez żadnego: zakres z dnia z pierwszego (kierunek, bo pobór i oddanie są w tym samym dniu: obie wartości).
  const razem = await zakresPliku([tabela(["2026-10-01", "2026-10-02"]), tabela(["2009-12-31", "2100-01-01"])]);
  assert.deepEqual(razem.zakres, { podstawa: "dni", pelne_miesiace: 0, ciag_miesiace: 0, klasyfikacja: "za_krotki" });
  assert.equal(razem.zakresKlucz, "ogolny_zakres_brak");
  const okres = razem.uwagi.find((u) => u.kod === "ZAKRES_NIEPELNY");
  assert.deepEqual([okres?.od, okres?.do], [{ rok: 2026, miesiac: 10, dzien: 1 }, { rok: 2026, miesiac: 10, dzien: 2 }], "okres danych tylko z pierwszego pliku");
});

test("N116: bufor zakresu nie zależy od kolumn, których zakres nie czyta: zmiana roli albo usunięcie kolumny inna daje te same dane, zmiana poboru liczy od nowa", async () => {
  const dodatkowe = [{ nazwa: "Energia bierna kvar A", wartosc: (g) => `${g.pobor % 9},5` }];
  const stan = await stanZ(generujTabele(ukladNieznany({ ...PAZDZIERNIK, dodatkowe })));
  assert.deepEqual(role(stan), ["data_godzina", "pobor", "oddanie", "inna"]);
  const dane = (s) => zestawZ([s]).przyjete[0].dane;
  const bazowe = dane(stan);
  assert.equal(bazowe.typ, "dni");
  assert.equal(dane(zmienRole(stan, [3], "strefa")), bazowe, "rola kolumny inna");
  assert.equal(dane(zmienKolumny(stan, [3], { zostaje: false })), bazowe, "kolumna inna usunięta");
  assert.equal(dane(zmienRole(stan, [0], "data")), bazowe, "data zamiast data_godzina to ta sama kolumna");
  assert.notEqual(dane(zmienRole(stan, [1], "inna")), bazowe, "pobór zmieniony: liczone od nowa");
  assert.notEqual(dane(zmienRole(stan, [2], "inna")), bazowe, "oddanie zmienione: liczone od nowa");

  // Zmiany kolumn, które zakres czyta, liczą od nowa: pierwsza kolumna daty, pierwsza kolumna kierunku, kolumna ilości.
  // Dwie kolumny daty (druga to ta sama data): rola pierwszej zmieniona na inna wskazuje drugą jako pierwszą datę.
  const wierszeDat = ukladNieznany(PAZDZIERNIK);
  const bezDodatkowej = await stanZ(generujTabele({ naglowki: ["Data i godzina", "Data i godzina UTC", ...wierszeDat.naglowki.slice(1)], wiersze: wierszeDat.wiersze.map((w) => [w[0], w[0], ...w.slice(1)]) }));
  assert.deepEqual(role(bezDodatkowej), ["data_godzina", "data_godzina", "pobor", "oddanie"]);
  assert.equal(dane(zmienRole(bezDodatkowej, [0], "inna")) === dane(bezDodatkowej), false, "pierwsza kolumna daty zamieniona na drugą");
  assert.equal(dane(zmienRole(bezDodatkowej, [1], "inna")), dane(bezDodatkowej), "druga kolumna daty nie jest czytana");

  // Plik długi z dwiema kolumnami rodzaju (druga z odwróconymi rodzajami): zmiana roli pierwszej zmienia pierwszy kierunek.
  const dlugi = ukladNieznany({ ...PAZDZIERNIK, postac: "dlugi" });
  const odwrot = (rodzaj) => (rodzaj === "Energia pobrana" ? "Energia oddana" : "Energia pobrana");
  const dwaRodzaje = await stanZ(generujTabele({ naglowki: ["Data i godzina", "Rodzaj energii", "Rodzaj energii 2", dlugi.naglowki[2]], wiersze: dlugi.wiersze.map((w) => [w[0], w[1], odwrot(w[1]), w[2]]) }));
  assert.deepEqual(role(dwaRodzaje), ["data_godzina", "kierunek", "kierunek", "wartosc"]);
  assert.notEqual(dane(zmienRole(dwaRodzaje, [1], "inna")), dane(dwaRodzaje), "pierwszy kierunek zmieniony na drugi");
  assert.equal(dane(zmienRole(dwaRodzaje, [2], "inna")), dane(dwaRodzaje), "drugi kierunek nie jest czytany");

  // Zmiana roli kolumny ilości w pliku długim: bez wartości nie ma energii, dane zakresu znikają.
  const dlugiStan = await stanZ(generujTabele({ naglowki: dlugi.naglowki, wiersze: dlugi.wiersze }));
  assert.deepEqual(role(dlugiStan), ["data_godzina", "kierunek", "wartosc"]);
  assert.equal(dane(dlugiStan).typ, "dni");
  assert.notEqual(dane(zmienRole(dlugiStan, [2], "inna")), dane(dlugiStan), "wartość zmieniona na inna");
  assert.equal(dane(zmienRole(dlugiStan, [2], "inna")), null);
});

test("N116 (c): data DD.MM.RRRR w kolumnie data i godzina w osobnej", async () => {
  const dmr = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
  const bajty = kolumnowa({ ...PAZDZIERNIK, osobnaGodzina: true }, (u) => ({ ...u, wiersze: u.wiersze.map((w) => [dmr(w[0]), ...w.slice(1)]) }));
  const stan = await stanZ(bajty);
  assert.deepEqual(role(stan), ["data", "godzina", "pobor", "oddanie"]);
  sprawdzPazdziernik(await zakresPliku(bajty), "DD.MM.RRRR");
});

test("N116 (d): postać długa z rodzajami „pobór” i „oddanie” i trzecim rodzajem, który nie liczy się do zakresu", async () => {
  const bajty = kolumnowa({ ...PAZDZIERNIK, postac: "dlugi" }, (u) => ({
    ...u,
    wiersze: u.wiersze.flatMap((w, i) => {
      const nazwa = w[1] === "Energia pobrana" ? "pobór" : "oddanie";
      // Co drugi wiersz pary dostaje towarzysza z trzecim rodzajem (nie ma pobrania ani oddania w nazwie).
      return i % 2 === 0 ? [[w[0], nazwa, w[2]], [w[0], "bilans", w[2]]] : [[w[0], nazwa, w[2]]];
    }),
  }));
  assert.deepEqual(role(await stanZ(bajty)), ["data_godzina", "kierunek", "wartosc"]);
  sprawdzPazdziernik(await zakresPliku(bajty), "postać długa");
  // Trzeci rodzaj sam nie daje oddania: plik z poborem, pustym oddaniem i „bilansem” nie ma dni z obiema wartościami.
  const bezOddania = kolumnowa({ ...PAZDZIERNIK, postac: "dlugi" }, (u) => ({
    ...u,
    // Pobór z wartościami, oddanie bez wartości i trzeci rodzaj z wartościami.
    wiersze: u.wiersze.filter((w) => w[1] === "Energia pobrana").flatMap((w) => [[w[0], "pobór", w[2]], [w[0], "oddanie", ""], [w[0], "bilans", w[2]]]),
  }));
  const zestaw = await zakresPliku(bezOddania);
  assert.equal(zestaw.zakres, null);
  assert.equal(zestaw.zakresKlucz, "ogolny_zakres_kierunek");
});

test("N116 (e): doba w wierszu z kolumną kierunku: dwa wiersze na dobę, 24 kolumny godzin", async () => {
  const bajty = kolumnowa({ ...PAZDZIERNIK, postac: "doba" }, (u) => ({
    naglowki: [u.naglowki[0], "Rodzaj energii", ...u.naglowki.slice(1)],
    wiersze: u.wiersze.flatMap((w) => [[w[0], "Energia pobrana", ...w.slice(1)], [w[0], "Energia oddana", ...w.slice(1)]]),
  }));
  const stan = await stanZ(bajty);
  const r = role(stan);
  assert.equal(r[0], "data");
  assert.equal(r[1], "kierunek");
  assert.ok(r.slice(2).every((x) => x === "godziny_doby"));
  sprawdzPazdziernik(await zakresPliku(bajty), "doba w wierszu");
  // Doba bez żadnej wartości godzinowej w wierszu oddania nie ma oddania.
  const bezOddaniaDnia = kolumnowa({ ...PAZDZIERNIK, postac: "doba" }, (u) => ({
    naglowki: [u.naglowki[0], "Rodzaj energii", ...u.naglowki.slice(1)],
    wiersze: u.wiersze.flatMap((w) => [[w[0], "Energia pobrana", ...w.slice(1)], [w[0], "Energia oddana", ...(w[0] === "2026-10-15" ? w.slice(1).map(() => "") : w.slice(1))]]),
  }));
  const zestaw = await zakresPliku(bezOddaniaDnia);
  assert.equal(zestaw.zakres.pelne_miesiace, 0);
  assert.equal(zestaw.zakresKlucz, "ogolny_zakres_brak");
});

test("N116 (f): dwa pliki, sam pobór i samo oddanie za ten sam miesiąc, dają zakres razem", async () => {
  const tylko = (indeks) => kolumnowa(PAZDZIERNIK, (u) => ({ ...u, naglowki: [u.naglowki[0], u.naglowki[indeks]], wiersze: u.wiersze.map((w) => [w[0], w[indeks]]) }));
  const pobor = tylko(1);
  const oddanie = tylko(2);
  sprawdzPazdziernik(await zakresPliku([pobor, oddanie]), "dwa pliki");
  // Każdy z nich osobno nie ma obu kierunków.
  for (const bajty of [pobor, oddanie]) {
    const sam = await zakresPliku(bajty);
    assert.equal(sam.zakres, null);
    assert.equal(sam.zakresKlucz, "ogolny_zakres_kierunek");
  }
});

test("N116 (g) i (h): bez kolumny z datą albo po zmianie jej roli na inna zostaje ogolny_zakres, bez klucza zakres w zapisie; przywrócenie roli liczy zakres od nowa", async () => {
  const bezDaty = await zakresPliku(kolumnowa(PAZDZIERNIK, (u) => ({ ...u, naglowki: u.naglowki.slice(1), wiersze: u.wiersze.map((w) => w.slice(1)) })));
  assert.equal(bezDaty.zakres, null);
  assert.equal(bezDaty.zakresKlucz, "ogolny_zakres");
  assert.equal("zakres" in jsonPliku(zgloszenieZ(bezDaty), "zgloszenie.json"), false);

  const stan = await stanZ(kolumnowa(PAZDZIERNIK));
  assert.equal(zestawZ([stan]).zakresKlucz, "ogolny_zakres_miesiace");
  const inna = zmienRole(stan, [0], "inna");
  const bez = zestawZ([inna]);
  assert.equal(bez.zakres, null);
  assert.equal(bez.zakresKlucz, "ogolny_zakres");
  assert.deepEqual(bez.uwagi, [], "bez uwagi o jednym kierunku: zakresu nie liczymy");
  const zg = jsonPliku(zgloszenieZ(bez), "zgloszenie.json");
  assert.equal("zakres" in zg, false);
  // Powrót do roli z propozycji: zakres jest liczony od nowa (bufor nie trzyma wyniku z poprzednich ról).
  const znowu = zestawZ([zmienRole(inna, [0], "data_godzina")]);
  assert.deepEqual(znowu.zakres, ZAKRES_PAZDZIERNIK);
  // Rola data zamiast data_godzina też wystarcza do zakresu.
  assert.deepEqual(zestawZ([zmienRole(stan, [0], "data")]).zakres, ZAKRES_PAZDZIERNIK);
  // Jeden plik bez daty w zgłoszeniu z dwóch wyłącza zakres całego zgłoszenia.
  const listopad = await stanZ(kolumnowa({ od: "2026-11-01", do: "2026-11-30" }));
  const dwa = zestawZ([stan, zmienRole(listopad, [0], "inna")]);
  assert.equal(dwa.przyjete.length, 2);
  assert.equal(dwa.zakres, null);
  assert.equal(dwa.zakresKlucz, "ogolny_zakres");
});

test("N116 (i): dzień bez oddania (15.10) czyni październik niepełnym", async () => {
  const bajty = kolumnowa(PAZDZIERNIK, (u) => ({ ...u, wiersze: u.wiersze.map((w) => (w[0].startsWith("2026-10-15") ? [w[0], w[1], ""] : w)) }));
  const zestaw = await zakresPliku(bajty);
  assert.equal(zestaw.zakres.podstawa, "dni");
  assert.equal(zestaw.zakres.pelne_miesiace, 0);
  assert.equal(zestaw.zakresKlucz, "ogolny_zakres_brak");
  assert.deepEqual(zestaw.analiza.miesiacePelne, []);
  assert.deepEqual(miesiaceFaktury(zestaw.analiza), []);
  assert.ok(zestaw.uwagi.some((u) => u.kod === "ZAKRES_NIEPELNY"));
});

test("N116: zakres z dni w zapisie: klucz zakres tylko gdy policzony, FAKTURA_R_POZA_ZAKRESEM, brak blad_sprzeczne, rozmiar opisu równy prawdziwemu", async () => {
  const FORMULARZ = (od, doDnia) => ({ faktura: {
    system_rozliczenia: "net_billing_rce", sprzedawca: "tauron_sprzedaz", taryfa: "g11", okres_od: od, okres_do: doDnia,
    rodzaj_ceny: "stala", cena_energii_netto_zl_kwh: "0,51234",
  } });
  const bajty = kolumnowa(PAZDZIERNIK);
  const zestaw = await zakresPliku(bajty);
  const w = zgloszenieZ(zestaw, FORMULARZ("2026-10-01", "2026-10-31"));
  assert.equal(w.moznaZapisac, true, w.powod);
  const zgloszenie = jsonPliku(w, "zgloszenie.json");
  assert.deepEqual(zgloszenie.zakres, ZAKRES_PAZDZIERNIK);
  assert.deepEqual(Object.keys(zgloszenie).filter((k) => ["zakres", "uwagi", "pliki"].includes(k)), ["pliki", "zakres", "uwagi"]);
  assert.equal(w.uwagi.some((u) => u.kod === "FAKTURA_R_POZA_ZAKRESEM"), false);
  assert.equal(zestaw.rozmiarOpisu, w.zawartosc[0].bajty.length, "oszacowanie równa się rozmiarowi prawdziwego JSON-a");
  // Okres faktury poza dobami z pliku (wrzesień): uwaga jak przy układach rozpoznanych.
  const poza = zgloszenieZ(zestaw, FORMULARZ("2026-09-01", "2026-09-30"));
  assert.ok(poza.uwagi.some((u) => u.kod === "FAKTURA_R_POZA_ZAKRESEM"));
  // Okres w dobach z pliku, ale niepełny miesiąc: bez tej uwagi.
  assert.equal(zgloszenieZ(zestaw, FORMULARZ("2026-10-05", "2026-10-20")).uwagi.some((u) => u.kod === "FAKTURA_R_POZA_ZAKRESEM"), false);

  // Dwa pliki z tą samą godziną i inną wartością: dla `nieznany` bez blad_sprzeczne, zakres informuje.
  const inny = kolumnowa(PAZDZIERNIK, (u) => ({ ...u, wiersze: u.wiersze.map((x, i) => (i === 10 ? [x[0], "9,999", x[2]] : x)) }));
  const sprzeczne = await zakresPliku([bajty, inny]);
  assert.deepEqual(sprzeczne.blokady, []);
  assert.deepEqual(sprzeczne.zakres, ZAKRES_PAZDZIERNIK);
  assert.equal(zgloszenieZ(sprzeczne).moznaZapisac, true);

  // Brak obu kierunków: brak klucza zakres, uwaga ZAKRES_BRAK_KIERUNKU w zapisie, rozmiar nadal równy.
  const sam = await zakresPliku(kolumnowa(PAZDZIERNIK, (u) => ({ ...u, naglowki: u.naglowki.slice(0, 2), wiersze: u.wiersze.map((x) => x.slice(0, 2)) })));
  const wSam = zgloszenieZ(sam, FORMULARZ("2026-10-01", "2026-10-31"));
  const zSam = jsonPliku(wSam, "zgloszenie.json");
  assert.equal("zakres" in zSam, false);
  assert.deepEqual(zSam.uwagi.filter((u) => u.gdzie === "zakres"), [{ kod: "ZAKRES_BRAK_KIERUNKU", gdzie: "zakres" }]);
  assert.equal(sam.rozmiarOpisu, wSam.zawartosc[0].bajty.length);
});

test("N116: pliki z dwiema datami albo kilkoma kolumnami energii liczą zakres z pierwszej kolumny daty i z każdej kolumny energii", async () => {
  // Oddanie w dwóch kolumnach (druga pusta): dzień ma oddanie, gdy którakolwiek kolumna ma wartość.
  const bajty = kolumnowa(PAZDZIERNIK, (u) => ({ naglowki: [...u.naglowki, "Oddanie [kWh] zapas"], wiersze: u.wiersze.map((w) => [...w, w[2]]) }));
  const stan = await stanZ(bajty);
  assert.deepEqual(role(stan), ["data_godzina", "pobor", "oddanie", "oddanie"]);
  const zestaw = zestawZ([stan]);
  assert.deepEqual(zestaw.zakres, ZAKRES_PAZDZIERNIK);
});

test("N116: dzień z komórki czasu: sześć postaci daty, data z godziną (T, Z, przesunięcie), sama godzina i tekst to null", () => {
  const dzien = { rok: 2026, miesiac: 10, dzien: 1 };
  for (const komorka of ["2026-10-01", "01.10.2026", ["2026", "1001"].join(""), "01-10-2026", "01/10/2026", "2026/10/01", "2026-10-01 01:00", "2026-10-01T01:00:00Z", "2026-10-01 01:00:00+02:00", " 2026-10-01 24:00 "]) {
    assert.deepEqual({ ...dzienZCzasu(komorka), innaGodzina: undefined }, { ...dzien, innaGodzina: undefined }, komorka);
  }
  // Godzina inna niż 00:00 i 24:00 (sama data i północ nie mają innej godziny).
  const inna = (komorka) => dzienZCzasu(komorka).innaGodzina;
  assert.deepEqual(["2026-10-01", "2026-10-01 00:00", "2026-10-01 00:00:00", "2026-10-01 24:00", "2026-10-01T00:00:00Z", "2026-10-01 24:00:00+02:00"].map(inna), Array(6).fill(false));
  assert.deepEqual(["2026-10-01 01:00", "2026-10-01 00:01", "2026-10-01 00:00:01", "2026-10-01 12:00", "2026-10-01 23:00:00"].map(inna), Array(5).fill(true));
  for (const komorka of ["01:00", "00:00-01:00", "abc", "", "  ", "2026-13-01", "2026-10-32", "2026-10-01 25:00"]) {
    assert.equal(dzienZCzasu(komorka), null, JSON.stringify(komorka));
  }
});

test("N116: wiersze z datą, która nie istnieje albo jest spoza lat 2010–2099, nie liczą się do zakresu", async () => {
  // Wartości różne w każdym wierszu (kolumna stała jest usuwana z propozycji).
  const tabela = (daty) => generujTabele({ naglowki: ["Data", "Pobór [kWh]", "Oddanie [kWh]"], wiersze: daty.map((data, i) => [data, `${i + 1},5`, `${i + 3},25`]) });
  // Same takie wiersze: żaden dzień nie ma wartości, więc ogolny_zakres, bez uwagi o braku kierunku i bez klucza zakres.
  const zle = await zakresPliku(tabela(["2026-02-30", "2009-12-31", "2100-01-01", "2026-02-31"]));
  assert.equal(zle.zakres, null);
  assert.equal(zle.zakresKlucz, "ogolny_zakres");
  // Dzień 29.02 istnieje tylko w roku przestępnym.
  const luty = await zakresPliku(tabela(["2028-02-29", "2027-02-29"]));
  assert.equal(luty.zakres.podstawa, "dni");
  assert.deepEqual(luty.uwagi.find((u) => u.kod === "ZAKRES_NIEPELNY")?.od, { rok: 2028, miesiac: 2, dzien: 29 });
});

test("N116: zakres liczony od nowa po każdej zmianie ról i kolumn (bufor zakresu trzyma kilka zestawów ról, a wynik nie zależy od jego stanu)", async () => {
  const stan = await stanZ(kolumnowa(PAZDZIERNIK));
  const bez = (indeksy) => zmienKolumny(stan, indeksy, { zostaje: false });
  const warianty = [
    [stan, "ogolny_zakres_miesiace"],
    [zmienRole(stan, [0], "inna"), "ogolny_zakres"],
    [zmienRole(stan, [0], "data"), "ogolny_zakres_miesiace"],
    [zmienRole(stan, [2], "pobor"), "ogolny_zakres_kierunek"],
    [zmienRole(stan, [1], "oddanie"), "ogolny_zakres_kierunek"],
    [bez([1]), "ogolny_zakres_kierunek"],
    [bez([0]), "ogolny_zakres"],
    [zmienRole(stan, [1], "strefa"), "ogolny_zakres_kierunek"],
    [zmienRole(stan, [2], "nie_wiem"), "ogolny_zakres_kierunek"],
    [zmienRole(stan, [0], "godzina"), "ogolny_zakres"],
  ];
  // Dwa obiegi: drugi trafia w bufor, który przez ten czas wypchnął część zestawów.
  for (let obieg = 0; obieg < 2; obieg++) {
    for (const [wariant, oczekiwany] of warianty) assert.equal(zestawZ([wariant]).zakresKlucz, oczekiwany, `obieg ${obieg}`);
  }
});

// --- N117: ta sama rola przy kilku kolumnach ---------------------------------------------------------------

const powtorzone = (stan) => widok(stan).komunikaty.filter((m) => m.klucz === POWTORZONA);

test("N117: zmiana roli Oddanie na pobór: jedno zdanie o roli pobor, ogolny_zakres_kierunek, „Dalej” przechodzi, bez nowego kodu w zgloszenie.json", async () => {
  const stan = await stanZ(kolumnowa(KROTKI));
  assert.deepEqual(powtorzone(stan), []);
  const zmieniony = zmienRole(stan, [2], "pobor");
  assert.deepEqual(powtorzone(zmieniony), [{ klucz: POWTORZONA, wstawki: { rola: "pobor" } }]);
  assert.equal(TEKSTY.opcje_rola.pobor, "energia pobrana z sieci");
  const zestaw = zestawZ([zmieniony]);
  assert.deepEqual(zestaw.zatrzymania, []);
  assert.equal(zestaw.zakresKlucz, "ogolny_zakres_kierunek");
  const zg = zgloszenieZ(zestaw);
  assert.equal(zg.moznaZapisac, true);
  const json = jsonPliku(zg, "zgloszenie.json");
  assert.deepEqual(json.uwagi.filter((u) => u.gdzie !== "raport"), [{ kod: "ZAKRES_BRAK_KIERUNKU", gdzie: "zakres" }], "żadnego nowego kodu uwagi");
  assert.deepEqual(json.pliki[0].kolumny.map((k) => k.rola), ["data_godzina", "pobor", "pobor"]);
  // Powrót do propozycji zdejmuje ostrzeżenie.
  assert.deepEqual(powtorzone(zmienRole(zmieniony, [2], "oddanie")), []);
  // Usunięcie jednej z dwóch kolumn z tą rolą też zdejmuje ostrzeżenie (liczą się pozostawione kolumny).
  assert.deepEqual(powtorzone(zmienKolumny(zmieniony, [2], { zostaje: false })), []);
});

test("N117: trzy kolumny poboru i dwie kolumny daty z godziną: po jednym zdaniu na powtórzoną rolę", async () => {
  const bajty = kolumnowa(KROTKI, (u) => ({
    naglowki: [u.naglowki[0], `${u.naglowki[0]} UTC`, "Pobór [kWh] faza 1", "Pobór [kWh] faza 2", "Pobór [kWh] faza 3"],
    wiersze: u.wiersze.map((w, i) => [w[0], w[0], w[1], `${i % 7},5`, `${i % 5},25`]),
  }));
  const stan = await stanZ(bajty);
  assert.deepEqual(role(stan), ["data_godzina", "data_godzina", "pobor", "pobor", "pobor"]);
  const zdania = powtorzone(stan);
  assert.equal(zdania.length, 2);
  assert.deepEqual(new Set(zdania.map((m) => m.wstawki.rola)), new Set(["pobor", "data_godzina"]));
  assert.deepEqual(widok(stan).uwagi, [], "ostrzeżenie nie jest kodem uwagi");
  assert.equal(tekst(TEKSTY, POWTORZONA, { rola: TEKSTY.opcje_rola.data_godzina }), "Przy kilku kolumnach jest ta sama odpowiedź: „data i godzina”. Sprawdź, czy to się zgadza.");
});

test("N117: grupa 24 kolumn godzin i dwie kolumny inna nie dają ostrzeżenia; role strefa, jednostka i nie_wiem się nie liczą", async () => {
  const doba = await stanZ(generujTabele(ukladNieznany({ od: "2026-10-01", do: "2026-10-12", postac: "doba" })));
  assert.equal(role(doba).filter((r) => r === "godziny_doby").length, 24);
  assert.deepEqual(powtorzone(doba), []);

  const dodatkowe = ["Energia bierna kvar A", "Energia bierna kvar B"].map((nazwa, j) => ({ nazwa, wartosc: (g) => `${(g.pobor + j) % 9},5` }));
  const zInna = await stanZ(generujTabele(ukladNieznany({ ...KROTKI, dodatkowe })));
  assert.deepEqual(role(zInna), ["data_godzina", "pobor", "oddanie", "inna", "inna"]);
  assert.deepEqual(powtorzone(zInna), []);

  // Dwie kolumny nie_wiem (nagłówki bez słów roli).
  const zNieWiem = await stanZ(generujTabele(ukladNieznany({ ...KROTKI, dodatkowe: ["Pole X", "Pole Y"].map((nazwa, j) => ({ nazwa, wartosc: (g) => `${(g.pobor + j) % 9},5` })) })));
  assert.deepEqual(role(zNieWiem).slice(3), ["nie_wiem", "nie_wiem"]);
  assert.deepEqual(powtorzone(zNieWiem), []);
  // Ręczny wybór strefy, jednostki albo „nie wiem” przy dwóch kolumnach także się nie liczy.
  for (const rola of ["strefa", "jednostka", "nie_wiem"]) {
    assert.deepEqual(powtorzone(zmienRole(zInna, [3, 4], rola)), [], rola);
  }
  // Ręczny wybór roli energii przy dwóch kolumnach liczy się.
  assert.deepEqual(powtorzone(zmienRole(zInna, [3, 4], "wartosc")), [{ klucz: POWTORZONA, wstawki: { rola: "wartosc" } }]);
});

test("N117: układy rozpoznane nie mają ostrzeżenia o roli (ich kolumny są stałe)", async () => {
  const stan = await stanZ(generujPgeEbok({ od: "2026-10-01", do: "2026-10-31" }).bajty);
  assert.equal(stan.uklad, "pge_ebok");
  assert.deepEqual(powtorzone(stan), []);
  // Role układów rozpoznanych nigdy się nie powtarzają (ostrzeżenie nie mogłoby się pojawić także bez warunku na układ),
  // więc strażnik jest sprawdzony na stanie z dwiema kolumnami poboru, któremu podmieniono układ na rozpoznany: te kolumny
  // dają ostrzeżenie w pliku `nieznany`, a w pliku układu rozpoznanego nie.
  const dwaPobory = await stanZ(kolumnowa(KROTKI, (u) => ({ naglowki: [...u.naglowki, "Pobór [kWh] drugi"], wiersze: u.wiersze.map((w, i) => [...w, `${i % 7},5`]) })));
  assert.deepEqual(role(dwaPobory), ["data_godzina", "pobor", "oddanie", "pobor"]);
  assert.equal(powtorzone(dwaPobory).length, 1, "w pliku nieznany jest ostrzeżenie");
  assert.deepEqual(powtorzone({ ...dwaPobory, uklad: "enea_portal" }), [], "w pliku układu rozpoznanego go nie ma");
});

test("N117: tekst ogolny_rola_powtorzona jest w tekstach dla klienta, co do znaku", () => {
  assert.equal(TEKSTY[POWTORZONA], "Przy kilku kolumnach jest ta sama odpowiedź: „{rola}”. Sprawdź, czy to się zgadza.");
});
