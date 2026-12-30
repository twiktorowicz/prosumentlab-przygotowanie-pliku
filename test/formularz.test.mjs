// Formularz: pola grupy R z faktury i odpowiedzi o instalacji. Wartości zmyślone.

import { test } from "node:test";
import assert from "node:assert/strict";
import { czytajFormularz as czytajFormularzZOpcjami, OBOWIAZKOWE_R, POLA_KROKU_2, brakujaceKroku2, brakujaceKroku3, STREFY_KOLEJNOSC, bladBudowyFormularza, okresMiesiaca, okresyProdukcji, sprzedawcaZListy, rysunekFakturyWidoczny, kluczBrzmienia, brakiDoKomunikatu, uwagaOkresuFaktury } from "../app/lib/formularz.js";

// Strona i wiersz poleceń podają operatora z trybu (Tauron) i dzień z zegara urządzenia.
const OPCJE = { operator: "tauron_dystrybucja", dzisiaj: "2026-11-20" };
const czytajFormularz = (dane, opcje = {}) => czytajFormularzZOpcjami(dane, { ...OPCJE, ...opcje });

const FAKTURA = {
  sprzedawca: "tauron_sprzedaz",
  taryfa: "g13",
  okres_od: "2025-04-01",
  okres_do: "2025-04-30",
  rodzaj_faktury: "rozliczeniowa",
  system_rozliczenia: "net_billing_rce",
  rodzaj_ceny: "stala",
  cena_energii_netto_zl_kwh: "0,51234",
  oplata_mocowa_zl_mies: "12,34",
  oplata_abonamentowa_zl_mies: "5,67",
  oplata_stala_sieciowa_zl_mies: "8,9",
};

test("pełna grupa R: wartości odczytane, klucze w kolejności tabeli pól", () => {
  const w = czytajFormularz({ faktura: { ...FAKTURA, oplata_przejsciowa_zl_mies: "0,00", oplaty_stale_inne: [{ nazwa: "Opłata handlowa", kwota_zl_mies: "9,99" }] } });
  assert.deepEqual(w.bledy, []);
  assert.deepEqual(w.brakujace, []);
  assert.deepEqual(Object.entries(w.raport), [
    ["sprzedawca", "tauron_sprzedaz"],
    ["operator_dystrybucyjny", "tauron_dystrybucja"],
    ["taryfa", "g13"],
    ["okres_od", "2025-04-01"],
    ["okres_do", "2025-04-30"],
    ["rodzaj_faktury", "rozliczeniowa"],
    ["system_rozliczenia", "net_billing_rce"],
    ["rodzaj_ceny", "stala"],
    ["cena_energii_netto_zl_kwh", "0.51234"],
    ["oplata_mocowa_zl_mies", "12.34"],
    ["oplata_abonamentowa_zl_mies", "5.67"],
    ["oplata_stala_sieciowa_zl_mies", "8.90"],
    ["oplata_przejsciowa_zl_mies", "0.00"],
    ["oplaty_stale_inne", [{ nazwa: "Opłata handlowa", kwota_zl_mies: "9.99" }]],
  ]);
});

test("pusty formularz: puste obiekty, lista brakujących pól obowiązkowych, bez błędów", () => {
  const w = czytajFormularz({});
  assert.deepEqual(w.raport, {});
  assert.deepEqual(w.instalacja, {});
  assert.deepEqual(w.bledy, []);
  assert.deepEqual(w.brakujace, OBOWIAZKOWE_R);
  assert.deepEqual(OBOWIAZKOWE_R, [
    "system_rozliczenia", "sprzedawca", "okres_od", "okres_do", "rodzaj_ceny", "taryfa", "cena_energii_netto_zl_kwh",
  ], "w kolejności pytań na ekranie");
  assert.deepEqual(w.uwagi, []);
  assert.equal(w.zgoda, false);
});

test("pola puste i same spacje nie trafiają do danych", () => {
  const w = czytajFormularz({ faktura: { ...FAKTURA, oplata_mocowa_zl_mies: "  ", oplata_przejsciowa_zl_mies: "" } });
  assert.equal("oplata_mocowa_zl_mies" in w.raport, false);
  assert.equal("oplata_przejsciowa_zl_mies" in w.raport, false);
  assert.deepEqual(w.brakujace, [], "opłaty stałe są nieobowiązkowe");
});

test("pole w złym formacie: błąd przy polu, pole nie trafia do danych i nie jest liczone jako brakujące", () => {
  const w = czytajFormularz({ faktura: { ...FAKTURA, oplata_mocowa_zl_mies: "12,345", cena_energii_netto_zl_kwh: "0,1234567" } });
  assert.deepEqual(w.bledy, [
    { pole: "cena_energii_netto_zl_kwh", kod: "faktura_cena_format" },
    { pole: "oplata_mocowa_zl_mies", kod: "faktura_kwota_format" },
  ]);
  assert.equal("oplata_mocowa_zl_mies" in w.raport, false);
  assert.deepEqual(w.brakujace, []);
});

test("okres: koniec przed początkiem to błąd, zła data to błąd", () => {
  const w = czytajFormularz({ faktura: { ...FAKTURA, okres_od: "2025-04-30", okres_do: "2025-04-01" } });
  assert.deepEqual(w.bledy, [{ pole: "okres_do", kod: "faktura_okres" }]);
  assert.equal("okres_do" in w.raport, false);
  const z = czytajFormularz({ faktura: { ...FAKTURA, okres_od: "2025-02-30" } });
  assert.deepEqual(z.bledy, [{ pole: "okres_od", kod: "faktura_data_format" }]);
});

test("cena w strefach: liczba wartości równa liczbie stref taryfy", () => {
  const ok = czytajFormularz({ faktura: { ...FAKTURA, cena_energii_netto_zl_kwh: ["0,60", "0,70", "0,40"] } });
  assert.deepEqual(ok.raport.cena_energii_netto_zl_kwh, ["0.60", "0.70", "0.40"]);
  const za_malo = czytajFormularz({ faktura: { ...FAKTURA, cena_energii_netto_zl_kwh: ["0,60", "0,70"] } });
  assert.deepEqual(za_malo.bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_strefy_liczba" }]);
  const luka = czytajFormularz({ faktura: { ...FAKTURA, cena_energii_netto_zl_kwh: ["0,60", "", "0,40"] } });
  assert.deepEqual(luka.bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_strefy_liczba" }]);
  const zla = czytajFormularz({ faktura: { ...FAKTURA, cena_energii_netto_zl_kwh: ["0,60", "0,7x", "0,40"] } });
  assert.deepEqual(zla.bledy, [{ pole: "cena_energii_netto_zl_kwh[1]", kod: "faktura_cena_format" }]);
  const puste = czytajFormularz({ faktura: { ...FAKTURA, cena_energii_netto_zl_kwh: ["", "", ""] } });
  assert.deepEqual(puste.bledy, []);
  assert.deepEqual(puste.brakujace, ["cena_energii_netto_zl_kwh"]);
  const g12 = czytajFormularz({ faktura: { ...FAKTURA, taryfa: "g12w", cena_energii_netto_zl_kwh: ["0,60", "0,40"] } });
  assert.deepEqual(g12.bledy, []);
  const inna = czytajFormularz({ faktura: { ...FAKTURA, taryfa: "inna", taryfa_nazwa: "Taryfa X", cena_energii_netto_zl_kwh: ["0,1", "0,2", "0,3", "0,4", "0,5"].map((c) => `${c}0`) } });
  assert.deepEqual(inna.bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_strefy_liczba" }], "taryfa inna: najwyżej 4 strefy");
  // Ceny w strefach bez wybranej grupy (grupa wróciła do pustego wyboru po zmianie operatora): błąd przy liście
  // grup, nie przy cenach; ceny nie są ani błędne, ani brakujące.
  const bezTaryfy = czytajFormularz({ faktura: { ...FAKTURA, taryfa: "", cena_energii_netto_zl_kwh: ["0,60", "0,40"] } });
  assert.deepEqual(bezTaryfy.bledy, [{ pole: "taryfa", kod: "faktura_taryfa_po_zmianie" }]);
  assert.equal("cena_energii_netto_zl_kwh" in bezTaryfy.raport, false);
  assert.equal(bezTaryfy.brakujace.includes("cena_energii_netto_zl_kwh") || bezTaryfy.brakujace.includes("taryfa"), false, "pola z błędem nie są brakujące");
  // Puste pola stref bez grupy to nie dane: bez błędu, ceny i grupa brakujące.
  const puste2 = czytajFormularz({ faktura: { ...FAKTURA, taryfa: "", cena_energii_netto_zl_kwh: ["", " "] } });
  assert.deepEqual(puste2.bledy, []);
  assert.ok(puste2.brakujace.includes("taryfa") && puste2.brakujace.includes("cena_energii_netto_zl_kwh"));
});

test("grupa z kilkoma strefami: puste pola ponad liczbę stref nie są błędem, wypełnione tak (G13 zmienione na G12)", () => {
  const g12 = (ceny) => czytajFormularz({ faktura: { ...FAKTURA, taryfa: "g12", cena_energii_netto_zl_kwh: ceny } });
  const puste = g12(["0,60", "0,40", "", " "]);
  assert.deepEqual(puste.bledy, []);
  assert.deepEqual(puste.raport.cena_energii_netto_zl_kwh, ["0.60", "0.40"]);
  const wypelnione = g12(["0,60", "0,40", "0,30"]);
  assert.deepEqual(wypelnione.bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_strefy_liczba" }]);
  assert.equal("cena_energii_netto_zl_kwh" in wypelnione.raport, false);
  // Puste pole w środku i za mało pól dalej są błędem.
  assert.deepEqual(g12(["0,60", "", "0,30"]).bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_strefy_liczba" }]);
  assert.deepEqual(g12(["0,60", ""]).bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_strefy_liczba" }]);
});

test("G12, G12w i G13 z jedną ceną jako tekstem: przyjęte bez błędu (starsze pliki formularza)", () => {
  for (const taryfa of ["g12", "g12w", "g13"]) {
    const w = czytajFormularz({ faktura: { ...FAKTURA, taryfa, cena_energii_netto_zl_kwh: "0,60" } });
    assert.deepEqual(w.bledy, [], taryfa);
    assert.equal(w.raport.cena_energii_netto_zl_kwh, "0.60", taryfa);
  }
});

test("taryfa „inna”: puste pola stref na końcu się nie liczą, puste w środku to błąd", () => {
  const inna = (cena) => czytajFormularz({ faktura: { ...FAKTURA, taryfa: "inna", taryfa_nazwa: "Taryfa X", cena_energii_netto_zl_kwh: cena } });
  const dwie = inna(["0,10", "0,20", "", " "]);
  assert.deepEqual(dwie.bledy, []);
  assert.deepEqual(dwie.raport.cena_energii_netto_zl_kwh, ["0.10", "0.20"]);
  assert.deepEqual(inna(["0,10", "", "0,30"]).bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_strefy_liczba" }]);
  assert.deepEqual(inna(["", "0,20"]).bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_strefy_liczba" }]);
  // Przy taryfie o stałej liczbie stref puste pole na końcu dalej jest błędem.
  const g13 = czytajFormularz({ faktura: { ...FAKTURA, taryfa: "g13", cena_energii_netto_zl_kwh: ["0,60", "0,70", ""] } });
  assert.deepEqual(g13.bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_strefy_liczba" }]);
});

test("kwota najwyżej 4 cyfry; cena od 10 zł/kWh to cena w groszach", () => {
  const w = czytajFormularz({ faktura: { ...FAKTURA, oplata_mocowa_zl_mies: "10000", cena_energii_netto_zl_kwh: "100,50" } });
  assert.deepEqual(w.bledy, [
    { pole: "cena_energii_netto_zl_kwh", kod: "faktura_cena_grosze" },
    { pole: "oplata_mocowa_zl_mies", kod: "faktura_kwota_format" },
  ]);
});

test("cena bez dopisywania groszy: zapis z co najmniej dwoma miejscami, od 10 zł błąd faktura_cena_grosze", () => {
  const cena = (c, faktura = {}) => czytajFormularz({ faktura: { ...FAKTURA, ...faktura, cena_energii_netto_zl_kwh: c } });
  assert.equal(cena("1").raport.cena_energii_netto_zl_kwh, "1.00");
  assert.equal(cena("0,6").raport.cena_energii_netto_zl_kwh, "0.60");
  assert.equal(cena("0,51234").raport.cena_energii_netto_zl_kwh, "0.51234");
  assert.deepEqual(cena(["0,6", "1", "0,4"]).raport.cena_energii_netto_zl_kwh, ["0.60", "1.00", "0.40"]);
  assert.equal(cena("0,6", { rodzaj_ceny: "dynamiczna" }).raport.cena_energii_netto_zl_kwh, "0.60");
  const grosze = cena("51");
  assert.deepEqual(grosze.bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_cena_grosze" }]);
  assert.equal("cena_energii_netto_zl_kwh" in grosze.raport, false);
  assert.deepEqual(grosze.brakujace, [], "pole z błędem nie jest brakujące");
  assert.deepEqual(grosze.uwagi, [], "błąd zamiast uwagi o nietypowej cenie");
  assert.deepEqual(cena(["0,60", "51", "0,40"]).bledy, [{ pole: "cena_energii_netto_zl_kwh[1]", kod: "faktura_cena_grosze" }]);
  assert.deepEqual(cena("51", { rodzaj_ceny: "dynamiczna" }).bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_cena_grosze" }]);
  assert.deepEqual(cena("9,99").bledy, []);
});

test("jeden zakres lat 2010–2099: okres faktury i miesiące w odpowiedziach o instalacji", () => {
  for (const zla of ["2009-12-31", "2100-01-01"]) {
    assert.deepEqual(czytajFormularz({ faktura: { ...FAKTURA, okres_od: zla, okres_do: "" } }).bledy, [{ pole: "okres_od", kod: "faktura_data_format" }], zla);
  }
  // Dzień z zegara na końcu zakresu, żeby koniec okresu nie był datą z przyszłości.
  assert.deepEqual(czytajFormularz({ faktura: { ...FAKTURA, okres_od: "2010-01-01", okres_do: "2099-12-31" } }, { dzisiaj: "2099-12-31" }).bledy, []);
  for (const zly of ["2009-12", "2100-01"]) {
    const w = czytajFormularz({ instalacja: { magazyn: "tak", magazyn_od: zly, zmiany: [{ rodzaj: "pompa_ciepla", miesiac: zly }] } });
    assert.deepEqual(w.bledy, [{ pole: "magazyn_od", kod: "instalacja_miesiac_format" }, { pole: "zmiany[0]", kod: "instalacja_miesiac_format" }], zly);
  }
  const dobre = czytajFormularz({ instalacja: { magazyn: "tak", magazyn_od: "2010-01", zmiany: [{ rodzaj: "pompa_ciepla", miesiac: "2099-12" }] } });
  assert.deepEqual(dobre.bledy, []);
});

test("pola tekstowe tylko przy „inny” i „inna”, obowiązkowe przy nich", () => {
  const inny = czytajFormularz({ faktura: { ...FAKTURA, sprzedawca: "inny", sprzedawca_nazwa: "Sprzedawca Prądu 2025" } });
  assert.deepEqual(Object.keys(inny.raport).slice(0, 3), ["sprzedawca", "sprzedawca_nazwa", "operator_dystrybucyjny"]);
  const bezNazwy = czytajFormularz({ faktura: { ...FAKTURA, sprzedawca: "inny" } });
  assert.deepEqual(bezNazwy.brakujace, ["sprzedawca_nazwa"]);
  const zbedna = czytajFormularz({ faktura: { ...FAKTURA, sprzedawca_nazwa: "Coś", taryfa_nazwa: "Coś" } });
  assert.equal("sprzedawca_nazwa" in zbedna.raport, false);
  assert.equal("taryfa_nazwa" in zbedna.raport, false);
  const zlyTekst = czytajFormularz({ faktura: { ...FAKTURA, taryfa: "inna", taryfa_nazwa: "Taryfa 12345", cena_energii_netto_zl_kwh: "0,50" } });
  assert.deepEqual(zlyTekst.bledy, [{ pole: "taryfa_nazwa", kod: "tekst_wolny_blad" }]);
});

test("opłaty stałe inne: obie części albo żadna", () => {
  const w = czytajFormularz({
    faktura: {
      ...FAKTURA,
      oplaty_stale_inne: [
        { nazwa: "Opłata handlowa", kwota_zl_mies: "9,99" },
        { nazwa: "", kwota_zl_mies: "" },
        { nazwa: "Opłata X", kwota_zl_mies: "" },
        { nazwa: "Nr 123456", kwota_zl_mies: "1,00" },
        { nazwa: "Opłata Y", kwota_zl_mies: "1,001" },
      ],
    },
  });
  assert.deepEqual(w.raport.oplaty_stale_inne, [{ nazwa: "Opłata handlowa", kwota_zl_mies: "9.99" }]);
  assert.deepEqual(w.bledy, [
    { pole: "oplaty_stale_inne[2]", kod: "faktura_oplata_niepelna" },
    { pole: "oplaty_stale_inne[3].nazwa", kod: "tekst_wolny_blad" },
    { pole: "oplaty_stale_inne[4].kwota_zl_mies", kod: "faktura_kwota_format" },
  ]);
  const puste = czytajFormularz({ faktura: { ...FAKTURA, oplaty_stale_inne: [{ nazwa: " ", kwota_zl_mies: "" }] } });
  assert.equal("oplaty_stale_inne" in puste.raport, false);
});

test("wartość spoza listy to błąd wyboru", () => {
  const w = czytajFormularz({ faktura: { ...FAKTURA, taryfa: "g14", rodzaj_faktury: "prognozowa" } });
  assert.deepEqual(w.bledy, [
    { pole: "taryfa", kod: "blad_wyboru" },
    { pole: "rodzaj_faktury", kod: "blad_wyboru" },
  ]);
});

test("instalacja: wszystkie pola, kolejność kluczy, normalizacja liczb", () => {
  const w = czytajFormularz({
    instalacja: {
      moc_pv_kwp: "7,2",
      magazyn: "tak",
      magazyn_pojemnosc_kwh: "10",
      magazyn_od: "2022-04",
      zmiany: [{ rodzaj: "pompa_ciepla", miesiac: "2024-11" }],
    },
  });
  assert.deepEqual(w.bledy, []);
  assert.deepEqual(Object.entries(w.instalacja), [
    ["moc_pv_kwp", "7.20"],
    ["magazyn", "tak"],
    ["magazyn_pojemnosc_kwh", "10.00"],
    ["magazyn_od", "2022-04"],
    ["zmiany", [{ rodzaj: "pompa_ciepla", miesiac: "2024-11" }]],
  ]);
});

test("instalacja: niepełny wybór miesiąca i roku magazynu to błąd instalacja_miesiac_niepelny", () => {
  for (const niepelny of ["2022-", "-04"]) {
    const w = czytajFormularz({ instalacja: { magazyn: "tak", magazyn_od: niepelny } });
    assert.deepEqual(w.bledy, [{ pole: "magazyn_od", kod: "instalacja_miesiac_niepelny" }], niepelny);
    assert.equal("magazyn_od" in w.instalacja, false);
  }
});

test("instalacja: dane magazynu tylko przy „tak”", () => {
  const w = czytajFormularz({ instalacja: { magazyn: "nie", magazyn_pojemnosc_kwh: "10", magazyn_od: "2022-04" } });
  assert.deepEqual(w.instalacja, { magazyn: "nie" });
});

test("instalacja: błędy liczb, miesięcy i zmian", () => {
  const w = czytajFormularz({
    instalacja: {
      moc_pv_kwp: "0",
      magazyn: "tak",
      magazyn_pojemnosc_kwh: "10,555",
      magazyn_od: "2022-13",
      zmiany: [
        { rodzaj: "samochod_elektryczny", miesiac: "" },
        { rodzaj: "pompa_ciepla", miesiac: "2025-1" },
        { rodzaj: "pompa_ciepla", miesiac: "2025-02" },
        { rodzaj: "pompa_ciepla", miesiac: "2025-03" },
      ],
    },
  });
  assert.deepEqual(w.bledy, [
    { pole: "moc_pv_kwp", kod: "instalacja_liczba_format" },
    { pole: "magazyn_pojemnosc_kwh", kod: "instalacja_liczba_format" },
    { pole: "magazyn_od", kod: "instalacja_miesiac_format" },
    { pole: "zmiany[0]", kod: "instalacja_miesiac_brak" },
    { pole: "zmiany[1]", kod: "instalacja_miesiac_format" },
    { pole: "zmiany[3]", kod: "blad_wyboru" },
  ]);
  assert.deepEqual(w.instalacja, { magazyn: "tak", zmiany: [{ rodzaj: "pompa_ciepla", miesiac: "2025-02" }] });
});

test("instalacja: moc przed rozbudową tylko przy rozbudowie instalacji, format jak moc instalacji", () => {
  const zmiany = (z) => czytajFormularz({ instalacja: { zmiany: z } });
  const z = zmiany([{ rodzaj: "rozbudowa_pv", miesiac: "2025-05", moc_przed_kwp: "3,1" }]);
  assert.deepEqual(z.bledy, []);
  assert.deepEqual(Object.entries(z.instalacja.zmiany[0]), [["rodzaj", "rozbudowa_pv"], ["miesiac", "2025-05"], ["moc_przed_kwp", "3.10"]]);
  // Bez mocy przed (puste pole albo brak klucza) wpis jak dotąd.
  for (const moc of [undefined, "", "  "]) {
    assert.deepEqual(zmiany([{ rodzaj: "rozbudowa_pv", miesiac: "2025-05", moc_przed_kwp: moc }]).instalacja.zmiany, [{ rodzaj: "rozbudowa_pv", miesiac: "2025-05" }], String(moc));
  }
  // Przy innej zmianie moc przed nie ma znaczenia i nie trafia do pliku (pole jest tylko przy
  // rozbudowie).
  const inna = zmiany([{ rodzaj: "pompa_ciepla", miesiac: "2025-05", moc_przed_kwp: "3,1" }]);
  assert.deepEqual(inna.bledy, []);
  assert.deepEqual(inna.instalacja.zmiany, [{ rodzaj: "pompa_ciepla", miesiac: "2025-05" }]);
  // Zły format: błąd pola, wartość nie trafia do danych.
  for (const zla of ["0", "-1", "abc", "3,123"]) {
    const w = zmiany([{ rodzaj: "rozbudowa_pv", miesiac: "2025-05", moc_przed_kwp: zla }]);
    assert.deepEqual(w.bledy, [{ pole: "moc_przed_kwp", kod: "instalacja_liczba_format" }], zla);
    assert.deepEqual(w.instalacja.zmiany, [{ rodzaj: "rozbudowa_pv", miesiac: "2025-05" }], zla);
  }
  // Plik formularza: klucz moc_przed_kwp jest tekstem.
  assert.equal(bladBudowyFormularza({ instalacja: { zmiany: [{ rodzaj: "rozbudowa_pv", miesiac: "2025-05", moc_przed_kwp: "3,1" }] } }), null);
  assert.equal(bladBudowyFormularza({ instalacja: { zmiany: [{ rodzaj: "rozbudowa_pv", miesiac: "2025-05", moc_przed_kwp: 3.1 }] } }), "instalacja.zmiany[0].moc_przed_kwp");
});

test("instalacja: moc przed rozbudową mniejsza niż obecna moc, gdy obie są podane", () => {
  const czytaj = (moc, przed) => czytajFormularz({ instalacja: { moc_pv_kwp: moc, zmiany: [{ rodzaj: "rozbudowa_pv", miesiac: "2025-05", moc_przed_kwp: przed }] } });
  // Mniejsza: przyjęta.
  for (const [moc, przed] of [["8,4", "3,7"], ["8,4", "8,39"], ["10", "9,99"], ["100", "99"]]) {
    const w = czytaj(moc, przed);
    assert.deepEqual(w.bledy, [], `${moc} / ${przed}`);
    assert.ok("moc_przed_kwp" in w.instalacja.zmiany[0], `${moc} / ${przed}`);
  }
  // Równa albo większa: błąd pola, wartość nie trafia do pliku, wpis zmiany i obecna moc zostają.
  for (const [moc, przed] of [["8,4", "8,4"], ["8,4", "8,40"], ["8,4", "9"], ["9,99", "10"], ["1", "100"]]) {
    const w = czytaj(moc, przed);
    assert.deepEqual(w.bledy, [{ pole: "moc_przed_kwp", kod: "instalacja_moc_przed_za_duza" }], `${moc} / ${przed}`);
    assert.deepEqual(w.instalacja.zmiany, [{ rodzaj: "rozbudowa_pv", miesiac: "2025-05" }], `${moc} / ${przed}`);
    assert.ok("moc_pv_kwp" in w.instalacja, `${moc} / ${przed}`);
  }
  // Bez obecnej mocy albo z obecną mocą w złym formacie nie ma z czym porównać.
  assert.deepEqual(czytaj("", "7").bledy, []);
  assert.deepEqual(czytaj("abc", "7").bledy, [{ pole: "moc_pv_kwp", kod: "instalacja_liczba_format" }]);
  // Zły format mocy przed: tylko błąd formatu, bez porównania.
  assert.deepEqual(czytaj("8,4", "abc").bledy, [{ pole: "moc_przed_kwp", kod: "instalacja_liczba_format" }]);
});

// Wartości z pól wpisanych ręcznie w postaci, w jakiej trafiają do plików, z nazwą pola jak
// w błędach pól: na nich strona szuka pola, które wywołało blokadę bezpiecznika plików JSON.
test("wpisane: wartości z pól wpisanych ręcznie, które trafiają do pliku, z nazwą pola jak w błędach", () => {
  const w = czytajFormularz({
    faktura: {
      ...FAKTURA, sprzedawca: "inny", sprzedawca_nazwa: " Moja spółdzielnia ", taryfa: "g12", cena_energii_netto_zl_kwh: ["0,6", "0,4"],
      oplaty_stale_inne: [{ nazwa: "", kwota_zl_mies: "" }, { nazwa: "Opłata handlowa", kwota_zl_mies: "9,99" }, { nazwa: "Zła", kwota_zl_mies: "1,234" }],
    },
    instalacja: { moc_pv_kwp: "8,4", magazyn: "tak", magazyn_pojemnosc_kwh: "10", zmiany: [{ rodzaj: "rozbudowa_pv", miesiac: "2025-05", moc_przed_kwp: "3,7" }] },
  });
  assert.deepEqual(w.wpisane, [
    { pole: "sprzedawca_nazwa", wartosc: "Moja spółdzielnia" },
    { pole: "okres_od", wartosc: "2025-04-01" },
    { pole: "okres_do", wartosc: "2025-04-30" },
    { pole: "cena_energii_netto_zl_kwh[0]", wartosc: "0.60" },
    { pole: "cena_energii_netto_zl_kwh[1]", wartosc: "0.40" },
    { pole: "oplata_mocowa_zl_mies", wartosc: "12.34" },
    { pole: "oplata_abonamentowa_zl_mies", wartosc: "5.67" },
    { pole: "oplata_stala_sieciowa_zl_mies", wartosc: "8.90" },
    { pole: "oplaty_stale_inne[1].nazwa", wartosc: "Opłata handlowa" },
    { pole: "oplaty_stale_inne[1].kwota_zl_mies", wartosc: "9.99" },
    { pole: "moc_pv_kwp", wartosc: "8.40" },
    { pole: "magazyn_pojemnosc_kwh", wartosc: "10.00" },
    { pole: "moc_przed_kwp", wartosc: "3.70" },
  ]);
  // Wartość, która nie trafia do pliku (błąd albo okres odrzucony po porównaniu dat), nie jest
  // wpisana; przy systemie opustów żadne pole faktury.
  assert.deepEqual(czytajFormularz({ faktura: { ...FAKTURA, okres_od: "2025-04-30", okres_do: "2025-04-01" } }).wpisane.filter((p) => p.pole.startsWith("okres")),
    [{ pole: "okres_od", wartosc: "2025-04-30" }]);
  assert.deepEqual(czytajFormularz({ faktura: { ...FAKTURA, system_rozliczenia: "opusty", sprzedawca: "inny", sprzedawca_nazwa: "X" } }).wpisane, []);
  assert.deepEqual(czytajFormularz({ faktura: { okres_miesiac: "2025-04" } }).wpisane, [], "okres z list miesiąca nie jest wpisany ręcznie");
  assert.deepEqual(czytajFormularz({}).wpisane, []);
});

test("zgoda tylko jako wartość logiczna true", () => {
  assert.equal(czytajFormularz({ zgoda: true }).zgoda, true);
  assert.equal(czytajFormularz({ zgoda: "true" }).zgoda, false);
});

test("operator: narzędzie wpisuje operatora z trybu, wartość z wejścia nie ma znaczenia", () => {
  const w = czytajFormularz({ faktura: { ...FAKTURA, operator_dystrybucyjny: "inny" } });
  assert.equal(w.raport.operator_dystrybucyjny, "tauron_dystrybucja");
  assert.deepEqual(Object.keys(w.raport).slice(0, 3), ["sprzedawca", "operator_dystrybucyjny", "taryfa"]);
  assert.deepEqual(czytajFormularz({ faktura: { taryfa: "g11" } }).raport, { operator_dystrybucyjny: "tauron_dystrybucja", taryfa: "g11" });
  // Niezaznaczona korekta to domyślne „rozliczeniowa”, nie odpowiedź klienta: bez innych pól
  // faktury nie ma, więc nie ma też faktury.json.
  assert.deepEqual(czytajFormularz({ faktura: { rodzaj_faktury: "rozliczeniowa" } }).raport, {});
  assert.deepEqual(czytajFormularz({ faktura: { rodzaj_faktury: "korekta" } }).raport, { operator_dystrybucyjny: "tauron_dystrybucja", rodzaj_faktury: "korekta" });
  assert.deepEqual(czytajFormularz({ faktura: { taryfa: "g11" } }, { operator: undefined }).raport, { taryfa: "g11" }, "bez trybu bez operatora");
});

test("system opustów: tylko system rozliczenia i operator, reszta pól pominięta razem z błędami", () => {
  const w = czytajFormularz({
    faktura: { ...FAKTURA, system_rozliczenia: "opusty", oplata_mocowa_zl_mies: "12,345", okres_do: "2099-01-01", cena_energii_netto_zl_kwh: "0,05" },
  });
  assert.deepEqual(w.raport, { operator_dystrybucyjny: "tauron_dystrybucja", system_rozliczenia: "opusty" });
  assert.deepEqual(Object.keys(w.raport), ["operator_dystrybucyjny", "system_rozliczenia"]);
  assert.deepEqual(w.bledy, []);
  assert.deepEqual(w.brakujace, []);
  assert.deepEqual(w.uwagi, []);
});

test("sprzedawca Pstryk", () => {
  const w = czytajFormularz({ faktura: { ...FAKTURA, sprzedawca: "pstryk" } });
  assert.equal(w.raport.sprzedawca, "pstryk");
  assert.deepEqual(w.bledy, []);
});

test("cena dynamiczna: jedna wartość; lista cen w strefach to błąd formatu", () => {
  const ok = czytajFormularz({ faktura: { ...FAKTURA, rodzaj_ceny: "dynamiczna", cena_energii_netto_zl_kwh: "0,51234" } });
  assert.equal(ok.raport.cena_energii_netto_zl_kwh, "0.51234");
  assert.deepEqual(ok.bledy, []);
  const lista = czytajFormularz({ faktura: { ...FAKTURA, rodzaj_ceny: "dynamiczna", cena_energii_netto_zl_kwh: ["0,60", "0,70", "0,40"] } });
  assert.deepEqual(lista.bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_cena_format" }]);
  assert.equal("cena_energii_netto_zl_kwh" in lista.raport, false);
});

test("okres z przyszłości: koniec po dniu z zegara urządzenia to błąd pola", () => {
  const w = czytajFormularz({ faktura: { ...FAKTURA, okres_od: "2026-11-01", okres_do: "2026-11-21" } });
  assert.deepEqual(w.bledy, [{ pole: "okres_do", kod: "faktura_okres_przyszly" }]);
  assert.equal("okres_do" in w.raport, false);
  assert.deepEqual(w.brakujace, []);
  assert.deepEqual(czytajFormularz({ faktura: { ...FAKTURA, okres_od: "2026-11-01", okres_do: "2026-11-20" } }).bledy, [], "dzisiaj");
  assert.deepEqual(czytajFormularz({ faktura: { ...FAKTURA, okres_od: "2026-11-01", okres_do: "2026-11-21" } }, { dzisiaj: undefined }).bledy, [], "bez daty");
});

test("uwaga o nietypowej cenie: każda cena poniżej 0,20 albo powyżej 2,00 zł/kWh, bez błędu", () => {
  const uwagi = (cena, faktura = {}) => czytajFormularz({ faktura: { ...FAKTURA, ...faktura, cena_energii_netto_zl_kwh: cena } }).uwagi;
  const NIETYPOWA = [{ kod: "FAKTURA_CENA_NIETYPOWA" }];
  for (const cena of ["0,19999", "2,00001", "2,10", "0,05", "9,99", "0"]) assert.deepEqual(uwagi(cena), NIETYPOWA, cena);
  for (const cena of ["0,20", "0,200000", "1,50", "1,80", "2", "2,00", "0,51234", "1,99999"]) assert.deepEqual(uwagi(cena), [], cena);
  assert.deepEqual(uwagi(["0,60", "0,70", "0,15"]), NIETYPOWA, "jedna ze stref");
  assert.deepEqual(uwagi(["0,60", "0,70", "0,40"]), []);
  assert.deepEqual(uwagi("2,10", { rodzaj_ceny: "dynamiczna" }), [], "cena dynamiczna 2,1 mieści się w przedziale od -2 do 3");
  assert.deepEqual(uwagi("0,19", { rodzaj_ceny: "stala" }), NIETYPOWA, "cena stała 0,19: przedział bez zmian");
  const w = czytajFormularz({ faktura: { ...FAKTURA, rodzaj_ceny: "dynamiczna", cena_energii_netto_zl_kwh: "2,10" } });
  assert.deepEqual(w.bledy, []);
  assert.equal(w.raport.cena_energii_netto_zl_kwh, "2.10");
  assert.deepEqual(uwagi("0,1234567"), [], "cena w złym formacie: błąd pola, bez uwagi");
});

test("uwaga o długim okresie: więcej niż 62 dni, licząc oba końce", () => {
  const uwagi = (od, doD) => czytajFormularz({ faktura: { ...FAKTURA, okres_od: od, okres_do: doD } }).uwagi;
  assert.deepEqual(uwagi("2025-07-01", "2025-08-31"), [], "62 dni");
  assert.deepEqual(uwagi("2025-07-01", "2025-09-01"), [{ kod: "FAKTURA_OKRES_DLUGI" }], "63 dni");
  assert.deepEqual(uwagi("2025-01-01", "2025-12-31"), [{ kod: "FAKTURA_OKRES_DLUGI" }], "rok");
  const obie = czytajFormularz({ faktura: { ...FAKTURA, okres_od: "2025-01-01", okres_do: "2025-12-31", cena_energii_netto_zl_kwh: "0,10" } });
  assert.deepEqual(obie.uwagi, [{ kod: "FAKTURA_OKRES_DLUGI" }, { kod: "FAKTURA_CENA_NIETYPOWA" }]);
  assert.deepEqual(obie.bledy, []);
});

// Kolejność cen w strefach przy cenie stałej. G12 i G12w: pierwsza strefa (dzienna, szczytowa)
// droższa niż druga. G13 (szczyt przedpołudniowy, szczyt popołudniowy, pozostałe godziny doby):
// popołudniowy nie tańszy niż przedpołudniowy, pozostałe godziny nie droższe niż którykolwiek
// szczyt. Równe ceny bez uwagi. Ceny zmyślone.
const KOLEJNOSC = { kod: "FAKTURA_CENY_KOLEJNOSC" };
const uwagiCen = (taryfa, cena, faktura = {}) => czytajFormularz({ faktura: { ...FAKTURA, taryfa, cena_energii_netto_zl_kwh: cena, ...faktura } }).uwagi;

test("kolejność cen G13: popołudniowy tańszy niż przedpołudniowy albo pozostałe godziny droższe niż szczyt dają uwagę", () => {
  for (const [ceny, opis] of [
    [["0,70", "0,60", "0,40"], "popołudniowy tańszy niż przedpołudniowy"],
    [["0,60", "0,70", "0,65"], "pozostałe droższe niż przedpołudniowy"],
    [["0,60", "0,70", "0,75"], "pozostałe droższe niż oba szczyty"],
    [["0,60", "0,70", "0,70"], "pozostałe równe popołudniowemu, ale droższe niż przedpołudniowy"],
    [["0,40", "0,60", "0,70"], "kolejność odwrócona"],
    [["0,600000", "0,599999", "0,40"], "różnica na szóstym miejscu po przecinku"],
    [["1", "0,99", "0,5"], "cena bez przecinka i ceny z różną liczbą miejsc"],
  ]) assert.deepEqual(uwagiCen("g13", ceny), [KOLEJNOSC], opis);
  for (const [ceny, opis] of [
    [["0,60", "0,70", "0,40"], "typowa kolejność"],
    [["0,60", "0,60", "0,60"], "jedna cena we wszystkich strefach"],
    [["0,60", "0,60", "0,40"], "oba szczyty równe"],
    [["0,60", "0,70", "0,60"], "pozostałe równe przedpołudniowemu"],
    [["0,6", "0,600000", "0,4"], "te same ceny zapisane z różną liczbą miejsc"],
    [["0,60", "1", "0,599999"], "różnica na szóstym miejscu po przecinku, kolejność dobra"],
  ]) assert.deepEqual(uwagiCen("g13", ceny), [], opis);
});

test("kolejność cen G12 i G12w: pierwsza strefa tańsza niż druga daje uwagę, równe ceny nie", () => {
  for (const taryfa of ["g12", "g12w"]) {
    assert.deepEqual(uwagiCen(taryfa, ["0,40", "0,70"]), [KOLEJNOSC], `${taryfa}: zamienione`);
    assert.deepEqual(uwagiCen(taryfa, ["0,5", "0,500001"]), [KOLEJNOSC], `${taryfa}: różnica na szóstym miejscu`);
    assert.deepEqual(uwagiCen(taryfa, ["0,70", "0,40"]), [], `${taryfa}: typowa kolejność`);
    assert.deepEqual(uwagiCen(taryfa, ["0,50", "0,5"]), [], `${taryfa}: równe`);
    assert.deepEqual(uwagiCen(taryfa, ["0,500001", "0,5"]), [], `${taryfa}: pierwsza droższa na szóstym miejscu`);
  }
});

test("kolejność cen: uwaga bez błędu pola, ceny w danych bez zmian, obok uwagi o nietypowej cenie", () => {
  const w = czytajFormularz({ faktura: { ...FAKTURA, taryfa: "g12", cena_energii_netto_zl_kwh: ["0,40", "0,70"] } });
  assert.deepEqual(w.bledy, []);
  assert.deepEqual(w.raport.cena_energii_netto_zl_kwh, ["0.40", "0.70"]);
  assert.deepEqual(w.uwagi, [KOLEJNOSC]);
  assert.deepEqual(uwagiCen("g12", ["0,10", "0,70"]), [{ kod: "FAKTURA_CENA_NIETYPOWA" }, KOLEJNOSC], "obie uwagi, kolejność stała");
  const dlugi = uwagiCen("g12", ["0,40", "0,70"], { okres_od: "2025-01-01", okres_do: "2025-12-31" });
  assert.deepEqual(dlugi, [{ kod: "FAKTURA_OKRES_DLUGI" }, KOLEJNOSC]);
});

test("kolejność cen: bez sprawdzenia przy taryfie „inna”, cenie dynamicznej, jednej cenie, błędnej cenie i opustach", () => {
  assert.deepEqual(uwagiCen("inna", ["0,40", "0,70"], { taryfa_nazwa: "Taryfa X" }), [], "taryfa inna");
  assert.deepEqual(uwagiCen("inna", ["0,40", "0,60", "0,70"], { taryfa_nazwa: "Taryfa X" }), [], "taryfa inna, trzy strefy");
  assert.deepEqual(uwagiCen("g12", "0,40", { rodzaj_ceny: "dynamiczna" }), [], "cena dynamiczna");
  assert.deepEqual(uwagiCen("g12", "0,40"), [], "jedna cena przy G12 (starszy plik formularza)");
  assert.deepEqual(uwagiCen("g11", "0,40"), [], "G11");
  // Nie wszystkie ceny poprawne: błąd pola, bez uwagi o kolejności.
  const zla = czytajFormularz({ faktura: { ...FAKTURA, taryfa: "g12", cena_energii_netto_zl_kwh: ["0,40", "0,7x"] } });
  assert.deepEqual(zla.bledy, [{ pole: "cena_energii_netto_zl_kwh[1]", kod: "faktura_cena_format" }]);
  assert.deepEqual(zla.uwagi, []);
  assert.deepEqual(uwagiCen("g12", ["0,40", "70"]), [], "druga cena w groszach: błąd, bez uwagi");
  assert.deepEqual(uwagiCen("g13", ["0,40", "0,70"]), [], "zła liczba stref: błąd, bez uwagi");
  assert.deepEqual(uwagiCen("g12", ["0,40", "0,70"], { system_rozliczenia: "opusty" }), [], "opusty: pola faktury pomijane");
});

test("kolejność cen: przy cenach w strefach bez wybranego rodzaju ceny sprawdzenie działa (ceny w strefach są tylko przy cenie stałej)", () => {
  assert.deepEqual(uwagiCen("g12", ["0,40", "0,70"], { rodzaj_ceny: "" }), [KOLEJNOSC]);
});

test("kolejność cen: indeksy najdroższej i najtańszej strefy do tekstu na stronie", () => {
  assert.deepEqual(STREFY_KOLEJNOSC, {
    g12: { najdrozsza: 0, najtansza: 1 }, g12w: { najdrozsza: 0, najtansza: 1 }, g13: { najdrozsza: 1, najtansza: 2 },
    g12n: { najdrozsza: 0, najtansza: 1 }, g12r: { najdrozsza: 0, najtansza: 1 }, g12as: { najdrozsza: 0, najtansza: 1 },
  });
});

// N66: nowe grupy dwustrefowe (G12n w PGE, G12r w Enerdze, G12as w Stoenie) mają dokładnie dwie ceny,
// tak jak G12 i G12w; ostrzeżenie o kolejności cen działa tak samo.
test("N66: G12n, G12r i G12as: dwie ceny w danych, inna liczba pól to błąd liczby stref", () => {
  for (const taryfa of ["g12n", "g12r", "g12as"]) {
    const dwie = czytajFormularz({ faktura: { ...FAKTURA, taryfa, cena_energii_netto_zl_kwh: ["0,60", "0,40"] } });
    assert.deepEqual(dwie.bledy, [], taryfa);
    assert.equal(dwie.raport.taryfa, taryfa);
    assert.deepEqual(dwie.raport.cena_energii_netto_zl_kwh, ["0.60", "0.40"], `${taryfa}: dokładnie dwie ceny`);
    for (const ceny of [["0,60"], ["0,60", "0,50", "0,40"], ["0,60", ""]]) {
      const zle = czytajFormularz({ faktura: { ...FAKTURA, taryfa, cena_energii_netto_zl_kwh: ceny } });
      assert.deepEqual(zle.bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_strefy_liczba" }], `${taryfa}: ${ceny.length} pola`);
      assert.equal("cena_energii_netto_zl_kwh" in zle.raport, false, `${taryfa}: błędne ceny nie trafiają do danych`);
    }
    assert.deepEqual(uwagiCen(taryfa, ["0,40", "0,70"]), [KOLEJNOSC], `${taryfa}: zamienione`);
    assert.deepEqual(uwagiCen(taryfa, ["0,70", "0,40"]), [], `${taryfa}: typowa kolejność`);
    assert.deepEqual(uwagiCen(taryfa, ["0,50", "0,5"]), [], `${taryfa}: równe`);
    // Jedna cena jako tekst (stary plik formularza albo Pstryk z ceną stałą): przyjęta bez błędu.
    const jedna = czytajFormularz({ faktura: { ...FAKTURA, taryfa, cena_energii_netto_zl_kwh: "0,60" } });
    assert.deepEqual(jedna.bledy, [], `${taryfa}: jedna cena`);
    assert.equal(jedna.raport.cena_energii_netto_zl_kwh, "0.60");
  }
});

test("plik formularza: klucze operatora i pierwszego oddania już nie istnieją", () => {
  assert.equal(bladBudowyFormularza({ faktura: { operator_dystrybucyjny: "tauron_dystrybucja" } }), "faktura.operator_dystrybucyjny");
  assert.equal(bladBudowyFormularza({ instalacja: { pierwsze_oddanie: "nie_wiem" } }), "instalacja.pierwsze_oddanie");
  assert.equal(bladBudowyFormularza({ faktura: { sprzedawca: "pstryk", rodzaj_faktury: "korekta" } }), null);
});

// Miesiąc faktury (dwie listy na stronie): okres od pierwszego do ostatniego dnia miesiąca.
const BEZ_DAT = { ...FAKTURA, okres_od: "", okres_do: "" };
const zMiesiacem = (miesiac, opcje = {}) => czytajFormularz({ faktura: { ...BEZ_DAT, okres_miesiac: miesiac } }, opcje);

test("miesiąc faktury: okres od pierwszego do ostatniego dnia, format faktury bez zmian", () => {
  const w = zMiesiacem("2025-04");
  assert.deepEqual(w.bledy, []);
  assert.deepEqual(w.brakujace, []);
  assert.deepEqual(Object.entries(w.raport), Object.entries(czytajFormularz({ faktura: FAKTURA }).raport), "jak przy datach 2025-04-01 i 2025-04-30");
  assert.equal("okres_miesiac" in w.raport, false);
});

test("miesiąc faktury: długość miesiąca z kalendarza, luty w latach przestępnych", () => {
  // Dzień z zegara na końcu zakresu lat, żeby żaden miesiąc nie był bieżący ani późniejszy.
  const koniec = (m) => zMiesiacem(m, { dzisiaj: "2099-12-31" }).raport.okres_do;
  assert.equal(koniec("2024-02"), "2024-02-29");
  assert.equal(koniec("2025-02"), "2025-02-28");
  assert.equal(koniec("2028-02"), "2028-02-29");
  assert.equal(koniec("2025-12"), "2025-12-31");
  assert.equal(koniec("2025-01"), "2025-01-31");
  for (const m of ["2025-04", "2025-06", "2025-09", "2025-11"]) assert.equal(koniec(m), `${m}-30`, m);
  assert.equal(zMiesiacem("2025-02").raport.okres_od, "2025-02-01");
});

test("miesiąc faktury: miesiąc bieżący i późniejsze to błąd faktura_miesiac_biezacy", () => {
  const BLAD = [{ pole: "okres_miesiac", kod: "faktura_miesiac_biezacy" }];
  for (const m of ["2026-11", "2026-12", "2027-01"]) {
    const w = zMiesiacem(m);
    assert.deepEqual(w.bledy, BLAD, m);
    assert.equal("okres_od" in w.raport || "okres_do" in w.raport, false, m);
    assert.deepEqual(w.brakujace, [], `${m}: pole z błędem nie jest brakujące`);
  }
  assert.deepEqual(zMiesiacem("2026-10").bledy, [], "poprzedni miesiąc");
  assert.deepEqual(zMiesiacem("2026-11", { dzisiaj: "2026-11-30" }).bledy, BLAD, "ostatni dzień miesiąca");
  assert.deepEqual(zMiesiacem("2026-11", { dzisiaj: "2026-12-01" }).bledy, [], "miesiąc już się skończył");
  assert.deepEqual(zMiesiacem("2026-12", { dzisiaj: undefined }).bledy, [], "bez daty bez kontroli");
});

test("miesiąc faktury: niepełny wybór i zły format to błąd pola, puste listy to brak okresu", () => {
  for (const m of ["2026-", "-04"]) assert.deepEqual(zMiesiacem(m).bledy, [{ pole: "okres_miesiac", kod: "instalacja_miesiac_niepelny" }], m);
  for (const m of ["2026-13", "2009-12", "2025-4"]) assert.deepEqual(zMiesiacem(m).bledy, [{ pole: "okres_miesiac", kod: "instalacja_miesiac_format" }], m);
  for (const m of ["2026-", "2026-13"]) assert.deepEqual(zMiesiacem(m).brakujace, [], `${m}: pole z błędem nie jest brakujące`);
  const puste = zMiesiacem("");
  assert.deepEqual(puste.bledy, []);
  assert.deepEqual(puste.brakujace, ["okres_od", "okres_do"]);
});

test("miesiąc faktury razem z datami to błąd wyboru (plik formularza)", () => {
  const w = czytajFormularz({ faktura: { ...FAKTURA, okres_miesiac: "2025-04" } });
  assert.deepEqual(w.bledy, [{ pole: "okres_miesiac", kod: "blad_wyboru" }]);
  assert.equal("okres_od" in w.raport || "okres_do" in w.raport, false);
  assert.deepEqual(w.brakujace, []);
});

test("miesiąc faktury przy systemie opustów jest pomijany razem z błędem", () => {
  const w = czytajFormularz({ faktura: { ...BEZ_DAT, system_rozliczenia: "opusty", okres_miesiac: "2099-12" } });
  assert.deepEqual(w.raport, { operator_dystrybucyjny: "tauron_dystrybucja", system_rozliczenia: "opusty" });
  assert.deepEqual(w.bledy, []);
});

test("plik formularza: okres_miesiac jako tekst", () => {
  assert.equal(bladBudowyFormularza({ faktura: { okres_miesiac: "2025-04" } }), null);
  assert.equal(bladBudowyFormularza({ faktura: { okres_miesiac: 202504 } }), "faktura.okres_miesiac");
});

test("okresMiesiaca: pierwszy i ostatni dzień miesiąca, ten sam co w faktury.json", () => {
  assert.deepEqual(okresMiesiaca("2024-02"), { od: "2024-02-01", do: "2024-02-29" });
  assert.deepEqual(okresMiesiaca("2025-02"), { od: "2025-02-01", do: "2025-02-28" });
  assert.deepEqual(okresMiesiaca("2025-12"), { od: "2025-12-01", do: "2025-12-31" });
  assert.deepEqual(okresMiesiaca("2025-04"), { od: "2025-04-01", do: "2025-04-30" });
  for (const zly of ["", "2025-13", "2025-4", "2009-12", "2025-", null]) assert.equal(okresMiesiaca(zly), null, String(zly));
  const w = zMiesiacem("2024-02", { dzisiaj: "2026-11-20" });
  assert.deepEqual([w.raport.okres_od, w.raport.okres_do], ["2024-02-01", "2024-02-29"]);
});

test("sprzedawca z listy wpisany jako „inny”: nazwa jako osobne słowo albo fraza", () => {
  for (const tak of ["Tauron Sprzedaż", "TAURON", "tauron sprzedaż gze", "E.ON Polska", "e-on", "EON", "E ON", "PGE Obrót", "pge",
    "Pstryk", "Enea S.A.", "Energa-Obrót", "Energa", "Sprzedawca (Tauron)", "Bankilo Obrót S.A.", "BANKILO", "bankilo-obrot"]) {
    assert.equal(sprzedawcaZListy(tak), true, tak);
  }
  for (const nie of ["", "   ", "Energetyka Lokalna", "Peonia", "Taurus", "Eneasz", "Pstrykacz", "Moja spółdzielnia", "Leon", "GEO N", "Tauron2", "Bankilowo", "Bankiloo"]) {
    assert.equal(sprzedawcaZListy(nie), false, nie);
  }
  assert.equal(sprzedawcaZListy(42), false);
  // Tylko podpowiedź na stronie: nazwa trafia do faktury bez zmian, bez błędu i bez uwagi.
  const w = czytajFormularz({ faktura: { ...FAKTURA, sprzedawca: "inny", sprzedawca_nazwa: "Tauron Sprzedaż" } });
  assert.equal(w.raport.sprzedawca_nazwa, "Tauron Sprzedaż");
  assert.deepEqual(w.bledy, []);
  assert.deepEqual(w.uwagi, []);
});

// --- Nowe pola wersji 0.3.0: roczna produkcja, oferta na magazyn, rodzaj umowy -------------------------

const instalacja = (pola) => czytajFormularz({ instalacja: pola });
const bledy = (pola) => instalacja(pola).bledy;

test("N104: produkcja bez okresu zatrzymuje (okres_brak), okres bez produkcji nie jest zapisywany", () => {
  const bez_okresu = instalacja({ produkcja_roczna_kwh: "6100" });
  assert.deepEqual(bez_okresu.bledy, [{ pole: "produkcja_okres", kod: "instalacja_produkcja_okres_brak" }]);
  assert.equal("produkcja_roczna_kwh" in bez_okresu.instalacja, false, "produkcja bez okresu nie trafia do danych");
  const bez_produkcji = instalacja({ produkcja_okres: "2025" });
  assert.deepEqual(bez_produkcji.bledy, []);
  assert.deepEqual(bez_produkcji.instalacja, {});
  assert.deepEqual(instalacja({ produkcja_roczna_kwh: "  ", produkcja_okres: "" }).bledy, [], "same spacje to puste pole");
});

test("N104: produkcja: odstęp w liczbie usunięty, zero, część dziesiętna i inny znak to instalacja_produkcja_format, 8 cyfr to instalacja_liczba_za_duza", () => {
  const w = instalacja({ produkcja_roczna_kwh: "6 100", produkcja_okres: "2025" });
  assert.deepEqual(w.bledy, []);
  assert.deepEqual(w.instalacja, { produkcja_roczna_kwh: 6100, produkcja_okres: "2025" });
  assert.equal(typeof w.instalacja.produkcja_roczna_kwh, "number", "w pliku liczba całkowita");
  const osiem = ["1234", "5678"].join("");
  for (const zle of ["0", "00", "12 34", "6100,5", "6100.5", "6100 kWh", "-5", "abc", "6 10", "1e3"]) {
    assert.deepEqual(bledy({ produkcja_roczna_kwh: zle, produkcja_okres: "2025" }), [{ pole: "produkcja_roczna_kwh", kod: "instalacja_produkcja_format" }], zle);
  }
  // Osiem cyfr (z odstępami albo bez) ma własny tekst: liczba za duża.
  for (const duza of [osiem, "12 345 678"]) {
    assert.deepEqual(bledy({ produkcja_roczna_kwh: duza, produkcja_okres: "2025" }), [{ pole: "produkcja_roczna_kwh", kod: "instalacja_liczba_za_duza" }], duza);
  }
  // Granice: 1 i 9 999 999.
  assert.equal(instalacja({ produkcja_roczna_kwh: "1", produkcja_okres: "2025" }).instalacja.produkcja_roczna_kwh, 1);
  assert.equal(instalacja({ produkcja_roczna_kwh: "9999999", produkcja_okres: "2025" }).instalacja.produkcja_roczna_kwh, 9999999);
  assert.equal(instalacja({ produkcja_roczna_kwh: "9 999 999", produkcja_okres: "2025" }).instalacja.produkcja_roczna_kwh, 9999999);
});

test("produkcja: okres to ostatnie 12 miesięcy albo jeden z trzech ostatnich zakończonych lat, inne wartości to błąd wyboru", () => {
  assert.deepEqual(okresyProdukcji("2026-11-20"), ["ostatnie_12_miesiecy", "2025", "2024", "2023"]);
  assert.deepEqual(okresyProdukcji("2027-01-01"), ["ostatnie_12_miesiecy", "2026", "2025", "2024"]);
  for (const okres of okresyProdukcji("2026-11-20")) {
    const w = instalacja({ produkcja_roczna_kwh: "5200", produkcja_okres: okres });
    assert.deepEqual([w.bledy, w.instalacja.produkcja_okres], [[], okres], okres);
  }
  for (const zly of ["2026", "2022", "rok", "ostatnie_12_miesiecy ", "25"]) {
    assert.deepEqual(bledy({ produkcja_roczna_kwh: "5200", produkcja_okres: zly }), [{ pole: "produkcja_okres", kod: "blad_wyboru" }], zly);
  }
  // Bez dnia z zegara (wiersz poleceń bez daty) lat nie porównujemy z dzisiejszą datą.
  assert.deepEqual(czytajFormularzZOpcjami({ instalacja: { produkcja_roczna_kwh: "5200", produkcja_okres: "2022" } }).bledy, []);
  assert.equal(okresyProdukcji(undefined), null);
});

test("N104: oferta na magazyn: sama cena albo sama pojemność to instalacja_oferta_niepelna, obie pola zapisane", () => {
  assert.deepEqual(bledy({ oferta_magazyn_cena_brutto_zl: "24000" }), [{ pole: "oferta_magazyn_pojemnosc_kwh", kod: "instalacja_oferta_niepelna" }]);
  assert.deepEqual(bledy({ oferta_magazyn_pojemnosc_kwh: "10" }), [{ pole: "oferta_magazyn_cena_brutto_zl", kod: "instalacja_oferta_niepelna" }]);
  const w = instalacja({ oferta_magazyn_pojemnosc_kwh: "10", oferta_magazyn_cena_brutto_zl: "24 000" });
  assert.deepEqual(w.bledy, []);
  assert.deepEqual(w.instalacja, { oferta_magazyn_pojemnosc_kwh: "10.00", oferta_magazyn_cena_brutto_zl: 24000 });
  // Niepełna oferta nie zostawia w danych połowy oferty.
  assert.deepEqual(instalacja({ oferta_magazyn_cena_brutto_zl: "24000" }).instalacja, {});
  // Sama pojemność w złym formacie: tylko błąd formatu, bez drugiego błędu o niepełnej ofercie.
  assert.deepEqual(bledy({ oferta_magazyn_pojemnosc_kwh: "abc" }), [{ pole: "oferta_magazyn_pojemnosc_kwh", kod: "instalacja_liczba_format" }]);
});

test("N104: cena oferty: „24 000 zł”, zero i część dziesiętna to instalacja_oferta_cena_format, 8 cyfr to instalacja_liczba_za_duza", () => {
  const osiem = ["1234", "5678"].join("");
  for (const zla of ["24 000 zł", "24000 zł", "0", "24000,50", "24 00", "-1"]) {
    assert.deepEqual(bledy({ oferta_magazyn_pojemnosc_kwh: "10", oferta_magazyn_cena_brutto_zl: zla }), [{ pole: "oferta_magazyn_cena_brutto_zl", kod: "instalacja_oferta_cena_format" }], zla);
  }
  assert.deepEqual(bledy({ oferta_magazyn_pojemnosc_kwh: "10", oferta_magazyn_cena_brutto_zl: osiem }), [{ pole: "oferta_magazyn_cena_brutto_zl", kod: "instalacja_liczba_za_duza" }]);
  assert.equal(instalacja({ oferta_magazyn_pojemnosc_kwh: "10", oferta_magazyn_cena_brutto_zl: "9999999" }).instalacja.oferta_magazyn_cena_brutto_zl, 9999999);
  // Cena w złym formacie bez pojemności: tylko błąd formatu ceny.
  assert.deepEqual(bledy({ oferta_magazyn_cena_brutto_zl: "24 000 zł" }), [{ pole: "oferta_magazyn_cena_brutto_zl", kod: "instalacja_oferta_cena_format" }]);
});

test("N104: oferta widoczna, gdy magazyn jest inny niż „tak”; po zmianie na „tak” niezapisana i bez błędów", () => {
  const oferta = { oferta_magazyn_pojemnosc_kwh: "10", oferta_magazyn_cena_brutto_zl: "24 000" };
  for (const magazyn of [undefined, "", "nie", "nie_wiem"]) {
    const w = instalacja({ ...(magazyn !== undefined && { magazyn }), ...oferta });
    assert.equal(w.instalacja.oferta_magazyn_cena_brutto_zl, 24000, String(magazyn));
  }
  const tak = instalacja({ magazyn: "tak", ...oferta });
  assert.deepEqual(tak.bledy, []);
  assert.deepEqual(tak.instalacja, { magazyn: "tak" });
  // Ukryta wartość nie blokuje zapisu, także błędna albo niepełna.
  assert.deepEqual(instalacja({ magazyn: "tak", oferta_magazyn_cena_brutto_zl: "24 000 zł" }).bledy, []);
  assert.deepEqual(instalacja({ magazyn: "tak", oferta_magazyn_pojemnosc_kwh: "10" }).bledy, []);
});

test("instalacja wersji 3: klucze w kolejności z opisu formatu, wszystkie nowe pola obok dotychczasowych", () => {
  const w = instalacja({
    moc_pv_kwp: "6,5", produkcja_roczna_kwh: "6 100", produkcja_okres: "2025", magazyn: "nie",
    oferta_magazyn_pojemnosc_kwh: "10", oferta_magazyn_cena_brutto_zl: "24 000",
    zmiany: [{ rodzaj: "pompa_ciepla", miesiac: "2025-04" }],
  });
  assert.deepEqual(w.bledy, []);
  assert.deepEqual(Object.keys(w.instalacja), ["moc_pv_kwp", "produkcja_roczna_kwh", "produkcja_okres", "magazyn", "oferta_magazyn_pojemnosc_kwh", "oferta_magazyn_cena_brutto_zl", "zmiany"]);
  const z_magazynem = instalacja({
    magazyn: "tak", magazyn_pojemnosc_kwh: "10", magazyn_od: "2024-03", produkcja_roczna_kwh: "6100", produkcja_okres: "ostatnie_12_miesiecy", moc_pv_kwp: "6,5",
  });
  assert.deepEqual(Object.keys(z_magazynem.instalacja), ["moc_pv_kwp", "produkcja_roczna_kwh", "produkcja_okres", "magazyn", "magazyn_pojemnosc_kwh", "magazyn_od"]);
});

test("wpisane: produkcja, cena i pojemność z oferty to pola wpisane ręcznie, okres produkcji z listy nie", () => {
  const w = instalacja({ produkcja_roczna_kwh: "6 100", produkcja_okres: "2025", oferta_magazyn_pojemnosc_kwh: "10", oferta_magazyn_cena_brutto_zl: "24 000" });
  assert.deepEqual(w.wpisane, [
    { pole: "produkcja_roczna_kwh", wartosc: "6100" },
    { pole: "oferta_magazyn_pojemnosc_kwh", wartosc: "10.00" },
    { pole: "oferta_magazyn_cena_brutto_zl", wartosc: "24000" },
  ]);
  assert.deepEqual(instalacja({ produkcja_roczna_kwh: "6100" }).wpisane, [], "produkcja bez okresu nie trafia do danych");
});

test("N105 (faktury): rodzaj_umowy tylko przy cenie stałej, po rodzaj_ceny; bez odpowiedzi i przy cenie dynamicznej klucza nie ma", () => {
  const stala = czytajFormularz({ faktura: { ...FAKTURA, rodzaj_umowy: "taryfa_ure" } });
  assert.deepEqual(stala.bledy, []);
  const klucze = Object.keys(stala.raport);
  assert.equal(stala.raport.rodzaj_umowy, "taryfa_ure");
  assert.equal(klucze[klucze.indexOf("rodzaj_ceny") + 1], "rodzaj_umowy", "klucz stoi po rodzaj_ceny");
  for (const odpowiedz of ["taryfa_ure", "oferta", "nie_wiem"]) {
    assert.equal(czytajFormularz({ faktura: { ...FAKTURA, rodzaj_umowy: odpowiedz } }).raport.rodzaj_umowy, odpowiedz);
  }
  assert.equal("rodzaj_umowy" in czytajFormularz({ faktura: FAKTURA }).raport, false, "bez odpowiedzi");
  assert.equal("rodzaj_umowy" in czytajFormularz({ faktura: { ...FAKTURA, rodzaj_umowy: "" } }).raport, false);
  const dynamiczna = czytajFormularz({ faktura: { ...FAKTURA, rodzaj_ceny: "dynamiczna", cena_energii_netto_zl_kwh: "0,51234", rodzaj_umowy: "taryfa_ure" } });
  assert.equal("rodzaj_umowy" in dynamiczna.raport, false, "cena dynamiczna nie jest taryfą zatwierdzoną przez Prezesa URE");
  assert.deepEqual(dynamiczna.bledy, [], "ukryta odpowiedź nie blokuje zapisu");
  const bez_ceny = czytajFormularz({ faktura: { ...FAKTURA, rodzaj_ceny: undefined, rodzaj_umowy: "oferta" } });
  assert.equal("rodzaj_umowy" in bez_ceny.raport, false);
});

test("N105 (faktury): rodzaj_umowy spoza listy to błąd wyboru, pytanie nie należy do danych obowiązkowych", () => {
  assert.deepEqual(czytajFormularz({ faktura: { ...FAKTURA, rodzaj_umowy: "inna" } }).bledy, [{ pole: "rodzaj_umowy", kod: "blad_wyboru" }]);
  assert.deepEqual(czytajFormularz({ faktura: FAKTURA }).brakujace, []);
  assert.equal(OBOWIAZKOWE_R.includes("rodzaj_umowy"), false);
  // Przy systemie opustów faktura ma tylko system i operatora.
  assert.equal("rodzaj_umowy" in czytajFormularz({ faktura: { system_rozliczenia: "opusty", rodzaj_ceny: "stala", rodzaj_umowy: "oferta" } }).raport, false);
});

test("plik formularza: nowe klucze (rodzaj_umowy, produkcja, oferta) są znane, literówka w nich nie", () => {
  assert.equal(bladBudowyFormularza({ faktura: { rodzaj_umowy: "oferta" }, instalacja: { produkcja_roczna_kwh: "6100", produkcja_okres: "2025", oferta_magazyn_pojemnosc_kwh: "10", oferta_magazyn_cena_brutto_zl: "24000" } }), null);
  assert.equal(bladBudowyFormularza({ instalacja: { produkcja_roczna_kwh: 6100 } }), "instalacja.produkcja_roczna_kwh");
  assert.equal(bladBudowyFormularza({ instalacja: { oferta_magazyn_cena: "1" } }), "instalacja.oferta_magazyn_cena");
});

test("zera na początku liczą się do długości: 6100 z siedmioma zerami z przodu (11 cyfr) to liczba za duża w produkcji i w cenie oferty", () => {
  const zera = ["0000000", "6100"].join("");
  assert.equal(zera.length, 11);
  assert.deepEqual(bledy({ produkcja_roczna_kwh: zera, produkcja_okres: "2025" }), [{ pole: "produkcja_roczna_kwh", kod: "instalacja_liczba_za_duza" }]);
  assert.deepEqual(bledy({ oferta_magazyn_pojemnosc_kwh: "10", oferta_magazyn_cena_brutto_zl: zera }), [{ pole: "oferta_magazyn_cena_brutto_zl", kod: "instalacja_liczba_za_duza" }]);
  // Siedem cyfr z zerami wiodącymi jest jeszcze poprawne.
  assert.equal(instalacja({ produkcja_roczna_kwh: "0006100", produkcja_okres: "2025" }).instalacja.produkcja_roczna_kwh, 6100);
});

// --- Krok 4: za długa liczba ma własny tekst; cena z oferty niepasująca do pojemności to uwaga -----------

test("N118: za dużo cyfr przed przecinkiem w polach liczbowych kroku 4 to instalacja_liczba_za_duza", () => {
  const osiem = ["1234", "5678"].join("");
  const duza = (pole) => [{ pole, kod: "instalacja_liczba_za_duza" }];
  // Pojemność z oferty: najwyżej 4 cyfry przed przecinkiem.
  for (const p of ["1000000", "10000", "10 000", "0010000"]) {
    assert.deepEqual(bledy({ oferta_magazyn_pojemnosc_kwh: p, oferta_magazyn_cena_brutto_zl: "24000" }), duza("oferta_magazyn_pojemnosc_kwh"), p);
  }
  assert.deepEqual(bledy({ oferta_magazyn_pojemnosc_kwh: "9999,99", oferta_magazyn_cena_brutto_zl: "24000" }), []);
  // Za dużo miejsc po przecinku to nadal błąd formatu.
  assert.deepEqual(bledy({ oferta_magazyn_pojemnosc_kwh: "10,555", oferta_magazyn_cena_brutto_zl: "24000" }), [{ pole: "oferta_magazyn_pojemnosc_kwh", kod: "instalacja_liczba_format" }]);
  // Za duża liczba i zły zapis naraz (jednostka, część dziesiętna ponad limit): dotychczasowy tekst formatu.
  assert.deepEqual(bledy({ oferta_magazyn_pojemnosc_kwh: "10000 kWh", oferta_magazyn_cena_brutto_zl: "24000" }), [{ pole: "oferta_magazyn_pojemnosc_kwh", kod: "instalacja_liczba_format" }]);
  assert.deepEqual(bledy({ oferta_magazyn_pojemnosc_kwh: "10000,555", oferta_magazyn_cena_brutto_zl: "24000" }), [{ pole: "oferta_magazyn_pojemnosc_kwh", kod: "instalacja_liczba_format" }]);
  // Obecny magazyn: te same granice.
  assert.deepEqual(bledy({ magazyn: "tak", magazyn_pojemnosc_kwh: "12345" }), duza("magazyn_pojemnosc_kwh"));
  assert.deepEqual(bledy({ magazyn: "tak", magazyn_pojemnosc_kwh: "9999,99" }), []);
  assert.deepEqual(bledy({ magazyn: "tak", magazyn_pojemnosc_kwh: "10,555" }), [{ pole: "magazyn_pojemnosc_kwh", kod: "instalacja_liczba_format" }]);
  // Moc instalacji i moc przed rozbudową: najwyżej 3 cyfry.
  assert.deepEqual(bledy({ moc_pv_kwp: "1000" }), duza("moc_pv_kwp"));
  assert.deepEqual(bledy({ moc_pv_kwp: "999,99" }), []);
  assert.deepEqual(bledy({ moc_pv_kwp: "6,555" }), [{ pole: "moc_pv_kwp", kod: "instalacja_liczba_format" }]);
  assert.deepEqual(bledy({ moc_pv_kwp: "0" }), [{ pole: "moc_pv_kwp", kod: "instalacja_liczba_format" }]);
  const przed = (moc) => czytajFormularz({ instalacja: { zmiany: [{ rodzaj: "rozbudowa_pv", miesiac: "2025-05", moc_przed_kwp: moc }] } });
  assert.deepEqual(przed("1000").bledy, duza("moc_przed_kwp"));
  assert.deepEqual(przed("6,555").bledy, [{ pole: "moc_przed_kwp", kod: "instalacja_liczba_format" }]);
  assert.deepEqual(przed("1000").instalacja.zmiany, [{ rodzaj: "rozbudowa_pv", miesiac: "2025-05" }], "wartość nie trafia do danych");
  // Roczna produkcja i cena z oferty: najwyżej 7 cyfr, odstępy usunięte, zera wiodące się liczą.
  for (const p of ["12 345 678", osiem]) {
    assert.deepEqual(bledy({ produkcja_roczna_kwh: p, produkcja_okres: "2025" }), duza("produkcja_roczna_kwh"), p);
    assert.deepEqual(bledy({ oferta_magazyn_pojemnosc_kwh: "10", oferta_magazyn_cena_brutto_zl: p }), duza("oferta_magazyn_cena_brutto_zl"), p);
  }
  assert.deepEqual(bledy({ oferta_magazyn_pojemnosc_kwh: "10", oferta_magazyn_cena_brutto_zl: "0012345" }), []);
  // Cena: „zł”, zero i część dziesiętna zostają przy dotychczasowych tekstach, także przy ośmiu cyfrach.
  for (const zla of ["24 000 zł", "0", `${osiem} zł`, `${osiem},5`]) {
    assert.deepEqual(bledy({ oferta_magazyn_pojemnosc_kwh: "10", oferta_magazyn_cena_brutto_zl: zla }), [{ pole: "oferta_magazyn_cena_brutto_zl", kod: "instalacja_oferta_cena_format" }], zla);
  }
  for (const zla of [`${osiem} kWh`, "0", "6100,5"]) {
    assert.deepEqual(bledy({ produkcja_roczna_kwh: zla, produkcja_okres: "2025" }), [{ pole: "produkcja_roczna_kwh", kod: "instalacja_produkcja_format" }], zla);
  }
  // Za duża liczba nie trafia do danych ani do pól wpisanych.
  const w = instalacja({ produkcja_roczna_kwh: osiem, produkcja_okres: "2025" });
  assert.deepEqual([w.instalacja, w.wpisane], [{}, []]);
});

test("N119: cena z oferty poza 500–10 000 zł za 1 kWh pojemności to ostrzeżenie, bez blokady i bez uwagi w zgłoszeniu", () => {
  const oferta = (pojemnosc, cena, reszta = {}) => czytajFormularz({ instalacja: { oferta_magazyn_pojemnosc_kwh: pojemnosc, oferta_magazyn_cena_brutto_zl: cena, ...reszta } });
  const nietypowa = [{ pole: "oferta_magazyn_cena_brutto_zl", kod: "instalacja_oferta_nietypowa" }];
  // Poniżej progu dolnego i powyżej górnego: ostrzeżenie. Progi równe przechodzą bez uwagi.
  // Kolumny: pojemność wpisana, cena wpisana, czy jest ostrzeżenie, pojemność i cena w danych.
  const przypadki = [
    ["10", "1", true, "10.00", 1], ["10", "4999", true, "10.00", 4999], ["10", "5000", false, "10.00", 5000],
    ["10", "24 000", false, "10.00", 24000], ["10", "100 000", false, "10.00", 100000], ["10", "100 001", true, "10.00", 100001],
    ["10,5", "5250", false, "10.50", 5250], ["10,5", "5249", true, "10.50", 5249],
    ["0,01", "4", true, "0.01", 4], ["0,01", "5", false, "0.01", 5], ["0,01", "100", false, "0.01", 100], ["0,01", "101", true, "0.01", 101],
    ["9999,99", "9999999", false, "9999.99", 9999999], ["9999,99", "4999995", false, "9999.99", 4999995], ["9999,99", "4999994", true, "9999.99", 4999994],
  ];
  for (const [pojemnosc, cena, ostrzega, pojemnoscWDanych, cenaWDanych] of przypadki) {
    const w = oferta(pojemnosc, cena);
    assert.deepEqual(w.bledy, [], `${pojemnosc} / ${cena}`);
    assert.deepEqual(w.ostrzezenia, ostrzega ? nietypowa : [], `${pojemnosc} / ${cena}`);
    // Oferta zapisana bez zmian, bez kodu w uwagach zgłoszenia.
    assert.deepEqual(w.instalacja, { oferta_magazyn_pojemnosc_kwh: pojemnoscWDanych, oferta_magazyn_cena_brutto_zl: cenaWDanych }, `${pojemnosc} / ${cena}`);
    assert.deepEqual(w.uwagi, [], `${pojemnosc} / ${cena}`);
  }
  // Sama cena bez pojemności: tylko niepełna oferta, bez ostrzeżenia.
  const sama = oferta("", "1");
  assert.deepEqual(sama.bledy, [{ pole: "oferta_magazyn_pojemnosc_kwh", kod: "instalacja_oferta_niepelna" }]);
  assert.deepEqual(sama.ostrzezenia, []);
  // Błąd w jednej z wartości: bez ostrzeżenia (jest już błąd pola).
  assert.deepEqual(oferta("10", "1 zł").ostrzezenia, []);
  assert.deepEqual(oferta("10000", "1").ostrzezenia, []);
  // Odpowiedź „magazyn: tak” chowa pola oferty: ani oferty, ani ostrzeżenia.
  const tak = oferta("10", "1", { magazyn: "tak" });
  assert.deepEqual([tak.bledy, tak.ostrzezenia, tak.instalacja], [[], [], { magazyn: "tak" }]);
  // Bez ostrzeżeń i bez instalacji lista jest pusta.
  assert.deepEqual(czytajFormularz({}).ostrzezenia, []);
});

// Ostrzeżenie o brakujących polach stoi także pod ostatnim polem kroku 2, z polami obowiązkowymi tylko
// z tego kroku. Lista pól pochodzi z tej samej reguły obowiązkowości co w kroku 3 (OBOWIAZKOWE_R),
// podzielonej na kroki w module, a nie w kodzie strony.
test("podział pól obowiązkowych na kroki 2 i 3: każde pole z reguły w dokładnie jednym kroku, krok 2 w kolejności ekranu", () => {
  assert.deepEqual(POLA_KROKU_2, ["system_rozliczenia", "sprzedawca", "sprzedawca_nazwa", "okres_od", "okres_do"]);
  const wszystkie = [...OBOWIAZKOWE_R, "sprzedawca_nazwa", "taryfa_nazwa"].sort();
  // Krok 3 to reszta pól z reguły: każde pole z reguły jest w dokładnie jednym kroku, a krok 2 nie ma pól spoza reguły.
  assert.equal(new Set(POLA_KROKU_2).size, POLA_KROKU_2.length, "bez powtórzeń w kroku 2");
  assert.ok(POLA_KROKU_2.every((p) => wszystkie.includes(p)), "bez pól spoza reguły");
  assert.deepEqual(wszystkie.filter((p) => !POLA_KROKU_2.includes(p)), ["cena_energii_netto_zl_kwh", "rodzaj_ceny", "taryfa", "taryfa_nazwa"], "pola kroku 3");
});

test("brakujaceKroku2: tylko pola kroku 2, w kolejności z formularza; krok 3 dostaje pełną listę z formularza", () => {
  const puste = czytajFormularz({});
  assert.deepEqual(brakujaceKroku2(puste.brakujace), ["system_rozliczenia", "sprzedawca", "okres_od", "okres_do"]);
  assert.deepEqual(puste.brakujace, OBOWIAZKOWE_R, "pełna lista bez zmian");
  // Bez sprzedawcy, reszta kroku 2 jest.
  const { sprzedawca, ...bezSprzedawcy } = FAKTURA;
  const w1 = czytajFormularz({ faktura: bezSprzedawcy });
  assert.deepEqual(brakujaceKroku2(w1.brakujace), ["sprzedawca"]);
  // Sprzedawca „inny” bez nazwy: nazwa sprzedawcy.
  const w2 = czytajFormularz({ faktura: { ...FAKTURA, sprzedawca: "inny" } });
  assert.deepEqual(brakujaceKroku2(w2.brakujace), ["sprzedawca_nazwa"]);
  // Bez sposobu wyceny energii oddanej.
  const { system_rozliczenia, ...bezSystemu } = FAKTURA;
  assert.deepEqual(brakujaceKroku2(czytajFormularz({ faktura: bezSystemu }).brakujace), ["system_rozliczenia"]);
  // Komplet pól kroku 2, braki tylko w kroku 3: krok 2 bez ostrzeżenia, krok 3 z pełną listą.
  const w3 = czytajFormularz({ faktura: { sprzedawca: "tauron_sprzedaz", system_rozliczenia: "net_billing_rce", okres_od: "2025-04-01", okres_do: "2025-04-30" } });
  assert.deepEqual(w3.brakujace, ["rodzaj_ceny", "taryfa", "cena_energii_netto_zl_kwh"]);
  assert.deepEqual(brakujaceKroku2(w3.brakujace), []);
  // Taryfa „inna” bez nazwy to pole kroku 3.
  const w4 = czytajFormularz({ faktura: { ...FAKTURA, taryfa: "inna" } });
  assert.deepEqual(w4.brakujace, ["taryfa_nazwa"]);
  assert.deepEqual(brakujaceKroku2(w4.brakujace), []);
  // Komplet pól.
  assert.deepEqual(brakujaceKroku2(czytajFormularz({ faktura: FAKTURA }).brakujace), []);
});

test("brakujaceKroku3: pola spoza kroku 2, w kolejności z formularza; razem z brakujaceKroku2 dają pełną listę", () => {
  const puste = czytajFormularz({});
  assert.deepEqual(brakujaceKroku3(puste.brakujace), ["rodzaj_ceny", "taryfa", "cena_energii_netto_zl_kwh"]);
  // Braki tylko w kroku 2: krok 3 nie ma własnych.
  const { sprzedawca, ...bezSprzedawcy } = FAKTURA;
  assert.deepEqual(brakujaceKroku3(czytajFormularz({ faktura: bezSprzedawcy }).brakujace), []);
  // Braki tylko w kroku 3.
  const w3 = czytajFormularz({ faktura: { sprzedawca: "tauron_sprzedaz", system_rozliczenia: "net_billing_rce", okres_od: "2025-04-01", okres_do: "2025-04-30" } });
  assert.deepEqual(brakujaceKroku3(w3.brakujace), ["rodzaj_ceny", "taryfa", "cena_energii_netto_zl_kwh"]);
  // Taryfa „inna” bez nazwy to pole kroku 3.
  assert.deepEqual(brakujaceKroku3(czytajFormularz({ faktura: { ...FAKTURA, taryfa: "inna" } }).brakujace), ["taryfa_nazwa"]);
  // Komplet pól.
  assert.deepEqual(brakujaceKroku3(czytajFormularz({ faktura: FAKTURA }).brakujace), []);
  // Oba kroki razem: każde brakujące pole jest w dokładnie jednej z list.
  for (const b of [puste.brakujace, w3.brakujace]) {
    assert.deepEqual([...brakujaceKroku2(b), ...brakujaceKroku3(b)].sort(), [...b].sort());
  }
});

test("opusty bez sprzedawcy: żadnych brakujących pól, więc krok 2 bez ostrzeżenia", () => {
  const w = czytajFormularz({ faktura: { system_rozliczenia: "opusty" } });
  assert.deepEqual(w.brakujace, []);
  assert.deepEqual(brakujaceKroku2(w.brakujace), []);
});

// Wersja 0.3.3: ujemna cena dynamiczna. Minus ASCII albo „−” (U+2212), także z odstępem; w danych minus
// ASCII, zero bez znaku. Przy cenie stałej minus to błąd pola faktura_cena_ujemna.
test("ujemna cena dynamiczna: zapis z minusem ASCII, zero bez minusa, bez błędu pola", () => {
  const dyn = (c) => czytajFormularz({ faktura: { ...FAKTURA, rodzaj_ceny: "dynamiczna", cena_energii_netto_zl_kwh: c } });
  for (const wpis of ["-0,351", "−0,351", "- 0,351", "− 0,351"]) {
    const w = dyn(wpis);
    assert.deepEqual(w.bledy, [], wpis);
    assert.deepEqual(w.brakujace, [], wpis);
    assert.equal(w.raport.cena_energii_netto_zl_kwh, "-0.351", wpis);
    assert.deepEqual(w.uwagi, [], `${wpis}: cena z przedziału bez uwagi`);
  }
  for (const zero of ["-0", "−0", "-0,00"]) assert.equal(dyn(zero).raport.cena_energii_netto_zl_kwh, "0.00", zero);
  assert.deepEqual(dyn("-51").bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_cena_grosze" }]);
  assert.deepEqual(dyn("-0,1234567").bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_cena_format" }]);
});

test("ujemna cena dynamiczna: uwaga o nietypowej cenie poza przedziałem od -2 do 3 zł/kWh włącznie", () => {
  const uwagi = (c, faktura = {}) => czytajFormularz({ faktura: { ...FAKTURA, rodzaj_ceny: "dynamiczna", ...faktura, cena_energii_netto_zl_kwh: c } }).uwagi;
  const NIETYPOWA = [{ kod: "FAKTURA_CENA_NIETYPOWA" }];
  for (const c of ["-2,000001", "−2,000001", "3,000001", "-3", "-9,5", "3,5"]) assert.deepEqual(uwagi(c), NIETYPOWA, c);
  for (const c of ["-2", "-2,000000", "−2", "3", "3,000000", "0", "-0,01", "0,05", "2,5", "-1,999999"]) assert.deepEqual(uwagi(c), [], c);
  // Przy cenie stałej przedział zostaje od 0,20 do 2,00.
  assert.deepEqual(uwagi("0,19", { rodzaj_ceny: "stala" }), NIETYPOWA);
  assert.deepEqual(uwagi("2,5", { rodzaj_ceny: "stala" }), NIETYPOWA);
  assert.deepEqual(uwagi("0,20", { rodzaj_ceny: "stala" }), []);
});

test("minus przy cenie stałej to błąd pola faktura_cena_ujemna, także bez wybranego rodzaju ceny i w strefach", () => {
  const stala = (c, faktura = {}) => czytajFormularz({ faktura: { ...FAKTURA, rodzaj_ceny: "stala", ...faktura, cena_energii_netto_zl_kwh: c } });
  for (const wpis of ["-0,351", "−0,351", "- 0,351", "-0"]) {
    const w = stala(wpis);
    assert.deepEqual(w.bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_cena_ujemna" }], wpis);
    assert.equal("cena_energii_netto_zl_kwh" in w.raport, false, wpis);
    assert.deepEqual(w.brakujace, [], wpis);
    assert.deepEqual(w.uwagi, [], wpis);
  }
  const bezRodzaju = czytajFormularz({ faktura: { ...FAKTURA, rodzaj_ceny: undefined, cena_energii_netto_zl_kwh: "-0,351" } });
  assert.deepEqual(bezRodzaju.bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_cena_ujemna" }]);
  assert.deepEqual(
    stala(["0,60", "-0,70"], { taryfa: "g12" }).bledy,
    [{ pole: "cena_energii_netto_zl_kwh[1]", kod: "faktura_cena_ujemna" }],
    "ceny w strefach tylko stałe, bez minusa",
  );
  // Zły format przy minusie to dalej błąd formatu, nie błąd ujemnej ceny.
  assert.deepEqual(stala("-abc").bledy, [{ pole: "cena_energii_netto_zl_kwh", kod: "faktura_cena_format" }]);
});

test("ujemna cena dynamiczna nie wywołuje uwagi o kolejności cen ani nie zmienia ostrzeżenia o groszach", () => {
  const w = czytajFormularz({ faktura: { ...FAKTURA, taryfa: "g12", rodzaj_ceny: "dynamiczna", cena_energii_netto_zl_kwh: "-0,351" } });
  assert.deepEqual(w.uwagi, []);
  assert.equal(w.raport.cena_energii_netto_zl_kwh, "-0.351");
  // Ceny stałe w strefach: porównanie kolejności dalej na liczbach dodatnich.
  assert.deepEqual(uwagiCen("g12", ["0,40", "0,70"]), [KOLEJNOSC]);
});

// Rysunek faktury Tauron Sprzedaż: widoczny tylko przy trybie Taurona albo operatorze Tauron Dystrybucja
// i gdy sprzedawca nie jest wybrany albo jest nim Tauron Sprzedaż. Każdy inny sprzedawca ma inną fakturę.
test("rysunekFakturyWidoczny: tryb albo operator oraz sprzedawca niewybrany albo Tauron Sprzedaż", () => {
  const TRYBY = [
    { tryb: "tauron" },
    { tryb: "ogolny", operator: "tauron_dystrybucja" },
  ];
  for (const uklad of TRYBY) {
    for (const sprzedawca of ["", "tauron_sprzedaz"]) assert.equal(rysunekFakturyWidoczny({ ...uklad, sprzedawca }), true, JSON.stringify({ ...uklad, sprzedawca }));
    for (const sprzedawca of ["pstryk", "pge_obrot", "enea", "energa_obrot", "eon", "inny"]) {
      assert.equal(rysunekFakturyWidoczny({ ...uklad, sprzedawca }), false, JSON.stringify({ ...uklad, sprzedawca }));
    }
  }
  // Tryb ogólny przy innym operatorze albo bez operatora: schowany bez względu na sprzedawcę.
  for (const operator of ["enea_operator", "inny", null, undefined]) {
    for (const sprzedawca of ["", "tauron_sprzedaz", "pstryk"]) assert.equal(rysunekFakturyWidoczny({ tryb: "ogolny", operator, sprzedawca }), false, `${operator} ${sprzedawca}`);
  }
});

// Brzmienie elementu strony z atrybutami data-tekst, data-tekst-ogolny i data-tekst-bez-rysunku: jeden wybór z dwóch warunków.
test("kluczBrzmienia: _ogolny dla trybu ogólnego albo schowanego rysunku, bez nadpisywania jednego warunku drugim", () => {
  const OBA = { tekst: "a", tekstOgolny: "a_ogolny", tekstBezRysunku: "a_ogolny" };
  // faktura_wstep i pomoc_system: oba atrybuty, brzmienie _ogolny przy każdym z dwóch warunków, zwykłe tylko gdy żadnego.
  assert.equal(kluczBrzmienia(OBA, { ogolny: false, bezRysunku: false }), "a");
  assert.equal(kluczBrzmienia(OBA, { ogolny: false, bezRysunku: true }), "a_ogolny", "Pstryk w trybie Taurona");
  assert.equal(kluczBrzmienia(OBA, { ogolny: true, bezRysunku: false }), "a_ogolny", "tryb ogólny, rysunek widoczny");
  assert.equal(kluczBrzmienia(OBA, { ogolny: true, bezRysunku: true }), "a_ogolny");
  // Tylko data-tekst-ogolny: rysunek nie ma znaczenia.
  const OGOLNY = { tekst: "b", tekstOgolny: "b_ogolny" };
  assert.equal(kluczBrzmienia(OGOLNY, { ogolny: false, bezRysunku: true }), "b");
  assert.equal(kluczBrzmienia(OGOLNY, { ogolny: true, bezRysunku: false }), "b_ogolny");
  // Tylko data-tekst-bez-rysunku: tryb nie ma znaczenia.
  const BEZ = { tekst: "c", tekstBezRysunku: "c_ogolny" };
  assert.equal(kluczBrzmienia(BEZ, { ogolny: true, bezRysunku: false }), "c");
  assert.equal(kluczBrzmienia(BEZ, { ogolny: false, bezRysunku: true }), "c_ogolny");
  // Różne brzmienia w obu atrybutach: tryb ogólny wygrywa, gdy oba warunki są spełnione.
  assert.equal(kluczBrzmienia({ tekst: "d", tekstOgolny: "d_o", tekstBezRysunku: "d_b" }, { ogolny: true, bezRysunku: true }), "d_o");
  assert.equal(kluczBrzmienia({ tekst: "d" }, { ogolny: true, bezRysunku: true }), "d");
});

test("kluczBrzmienia: przy Pstryku brzmienie _pstryk ma pierwszeństwo przed trybem ogólnym i rysunkiem", () => {
  const dataset = { tekst: "a", tekstOgolny: "a_ogolny", tekstBezRysunku: "a_ogolny", tekstPstryk: "a_pstryk" };
  for (const ogolny of [false, true]) {
    for (const bezRysunku of [false, true]) assert.equal(kluczBrzmienia(dataset, { ogolny, bezRysunku, pstryk: true }), "a_pstryk");
  }
  assert.equal(kluczBrzmienia(dataset, { ogolny: false, bezRysunku: false, pstryk: false }), "a");
  assert.equal(kluczBrzmienia(dataset, { ogolny: false, bezRysunku: true, pstryk: false }), "a_ogolny");
  // Element bez brzmienia dla Pstryka wybiera jak dotąd.
  assert.equal(kluczBrzmienia({ tekst: "b", tekstOgolny: "b_ogolny" }, { ogolny: true, bezRysunku: true, pstryk: true }), "b_ogolny");
});

test("braki okresu w komunikacie: przy miesiącu z listy jedna nazwa „miesiąc faktury”, przy datach te, których brakuje", () => {
  const BRAKI = ["sprzedawca", "okres_od", "okres_do", "rodzaj_ceny"];
  assert.deepEqual(brakiDoKomunikatu(BRAKI, false), ["sprzedawca", "okres_miesiac", "rodzaj_ceny"]);
  assert.deepEqual(brakiDoKomunikatu(BRAKI, true), BRAKI);
  assert.deepEqual(brakiDoKomunikatu(["okres_do"], true), ["okres_do"]);
  assert.deepEqual(brakiDoKomunikatu(["taryfa"], false), ["taryfa"]);
});

// Która uwaga o okresie faktury stoi na ekranie (osobno od kodów w zgloszenie.json). Ciąg pełnych miesięcy: maj–sierpień 2025.
const CIAG = { pelne_miesiace: 6, ciag_od: "2025-05", ciag_do: "2025-08", ciag_miesiace: 4 };
const uwagaOkresu = (od, doDnia, dane = {}) => uwagaOkresuFaktury({ od, doDnia, zakres: CIAG, bezRaportu: false, listaWidoczna: true, ...dane });
const POZA = "faktura_r_poza_zakresem";
const INNY = "faktura_okres_inny";
const BEZ_MIESIACA = "faktura_r_poza_zakresem_bez_miesiaca";
const BEZ_LISTY = "faktura_r_poza_zakresem_bez_listy";

test("uwaga o okresie spoza danych: brzmienie zależy od tego, czy lista miesięcy z pliku jest na ekranie", () => {
  assert.equal(uwagaOkresu("2025-04-01", "2025-04-30", { listaWidoczna: true }), POZA);
  assert.equal(uwagaOkresu("2025-04-01", "2025-04-30", { listaWidoczna: false }), BEZ_LISTY);
  // Pozostałe uwagi od listy nie zależą.
  assert.equal(uwagaOkresu("2025-06-01", "2025-06-30", { listaWidoczna: false }), null);
  assert.equal(uwagaOkresu("2025-06-02", "2025-06-30", { listaWidoczna: false }), INNY);
  assert.equal(uwagaOkresu("2025-04-01", "2025-04-30", { listaWidoczna: false, zakres: { pelne_miesiace: 0, ciag_miesiace: 0 } }), BEZ_MIESIACA);
});

test("uwaga o okresie faktury: jeden pełny miesiąc z ciągu bez uwagi, inny kształt albo miesiąc spoza ciągu z właściwą uwagą", () => {
  for (const [od, doDnia] of [["2025-05-01", "2025-05-31"], ["2025-06-01", "2025-06-30"], ["2025-08-01", "2025-08-31"]]) assert.equal(uwagaOkresu(od, doDnia), null, od);
  assert.equal(uwagaOkresu("2025-06-01", "2025-06-29"), INNY, "część miesiąca");
  assert.equal(uwagaOkresu("2025-06-02", "2025-06-30"), INNY, "bez pierwszego dnia");
  assert.equal(uwagaOkresu("2025-06-15", "2025-07-14"), INNY, "przełom miesięcy");
  assert.equal(uwagaOkresu("2025-06-01", "2025-07-31"), INNY, "dwa miesiące");
  assert.equal(uwagaOkresu("2025-04-01", "2025-04-30"), POZA, "miesiąc przed ciągiem (też pełny, sprzed przerwy w danych)");
  assert.equal(uwagaOkresu("2025-09-01", "2025-09-30"), POZA, "miesiąc po ciągu");
  assert.equal(uwagaOkresu("2025-04-15", "2025-05-14"), POZA, "okres spoza danych ma tylko tę uwagę");
  assert.equal(uwagaOkresu("2025-08-15", "2025-09-14"), POZA);
});

test("uwaga o okresie faktury: bez zakresu tylko według kształtu; bez dat, przy 1–5 miesiącach żadnej; bez pełnego miesiąca poza danymi", () => {
  // Plik o nieznanym układzie: z zakresem (liczonym z dni) ciąg obowiązuje jak w każdym trybie, bez zakresu tylko kształt.
  const zDni = { ...CIAG, podstawa: "dni" };
  assert.equal(uwagaOkresu("2024-01-01", "2024-01-31", { zakres: zDni }), POZA);
  assert.equal(uwagaOkresu("2025-06-01", "2025-06-30", { zakres: zDni }), null);
  assert.equal(uwagaOkresu("2024-01-01", "2024-01-31", { zakres: undefined }), null);
  assert.equal(uwagaOkresu("2024-01-02", "2024-01-31", { zakres: undefined }), INNY);
  // Zakres znany, ale bez pełnego miesiąca (brak `ciag_od`): osobna uwaga, także dla okresu innego kształtu.
  const bezMiesiaca = { pelne_miesiace: 0, ciag_miesiace: 0 };
  assert.equal(uwagaOkresu("2025-06-01", "2025-06-30", { zakres: bezMiesiaca }), BEZ_MIESIACA);
  assert.equal(uwagaOkresu("2025-06-02", "2025-07-14", { zakres: bezMiesiaca }), BEZ_MIESIACA);
  assert.equal(uwagaOkresu("2025-06-01", "2025-06-30", { zakres: bezMiesiaca, bezRaportu: true }), null);
  assert.equal(uwagaOkresu("2025-06-02", "2025-06-30", { zakres: null }), INNY);
  assert.equal(uwagaOkresu(undefined, "2025-06-30"), null);
  assert.equal(uwagaOkresu("2025-06-01", undefined), null);
  assert.equal(uwagaOkresu("2025-07-01", "2025-06-30"), null, "odwrócone daty to błąd pola, nie uwaga");
  assert.equal(uwagaOkresu("2024-01-01", "2024-03-15", { bezRaportu: true }), null);
});
