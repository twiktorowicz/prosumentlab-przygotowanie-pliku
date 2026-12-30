// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// „Twoje odpowiedzi” w kroku 5. Powstaje z obiektów odczytanych z gotowych plików zgłoszenia (zgloszenie.json,
// faktury.json, instalacja.json), a nie z pól formularza, więc klient widzi to, co naprawdę wysyła.
// Wiersz stały pokazuje „brak odpowiedzi”, gdy klucza nie ma w pliku; wiersz zależny stoi tylko przy wartości.
// „Brak odpowiedzi”, „nie” i „nie wiem” to trzy różne wartości. Liczby z plików są formatowane na tekstach.

import { dwie } from "./kalendarz.js";
import { liczbaZCyfr } from "./kwoty.js";
import { okresMiesiaca } from "./formularz.js";
import { wypelnij } from "./odmiana.js";
import { wstawkiZakresu } from "./ogolny-zestaw.js";
import { kluczNazwStref } from "./taryfy.js";

// Liczba z pliku („7.30”, „-0.12”) w polskim zapisie: przecinek, bez zbędnych zer, co najmniej `miejsc` po przecinku.
function liczbaPolska(zapis, miejsc = 0) {
  const [calkowite, ulamek = ""] = String(zapis).split(".");
  const reszta = ulamek.replace(/0+$/, "").padEnd(miejsc, "0");
  return reszta ? `${calkowite},${reszta}` : calkowite;
}

// Liczba całkowita (cena z oferty w zł, roczna produkcja w kWh) z twardym odstępem co trzy cyfry.
const zTysiacami = (liczba) => String(liczba).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");

// Zdanie pod nagłówkiem podsumowania: w systemie opustów nie ma w nim cen ani opłat, więc wstęp o nich nie mówi.
export const kluczWstepu = (faktury) => (faktury?.raport?.system_rozliczenia === "opusty" ? "podsumowanie_wstep_opusty" : "podsumowanie_wstep");

export function podsumowanie(TEKSTY, { zgloszenie, faktury, instalacja, bezRaportu }) {
  if (!zgloszenie) return [];
  const raport = faktury?.raport ?? {};
  const dane = instalacja ?? {};
  const P = TEKSTY.podsumowanie_pola;
  const W = TEKSTY.podsumowanie_wartosci;
  const opusty = raport.system_rozliczenia === "opusty";

  // Wiersz z wartością; bez wartości (undefined) „brak odpowiedzi”.
  const staly = (etykieta, wartosc) => ({ etykieta, wartosc: wartosc ?? TEKSTY.podsumowanie_brak, brak: wartosc === undefined });
  const gdyJest = (etykieta, wartosc) => (wartosc === undefined ? [] : [staly(etykieta, wartosc)]);
  const zListy = (lista, klucz) => (klucz === undefined ? undefined : TEKSTY[lista][klucz]);
  // „inny” i „inna” zastępuje nazwa wpisana ręcznie, gdy jest.
  const nazwana = (lista, klucz, inny, nazwa) => (klucz === inny && nazwa !== undefined ? nazwa : zListy(lista, klucz));
  const miesiac = (rokMiesiac) => {
    const [rok, m] = rokMiesiac.split("-");
    return `${TEKSTY.miesiace_mianownik[liczbaZCyfr(m) - 1]} ${rok}`;
  };
  const data = (doba) => {
    const [rok, m, d] = doba.split("-").map(liczbaZCyfr);
    return `${d}.${dwie(m)}.${rok}`;
  };

  function okresFaktury() {
    const { okres_od: od, okres_do: doDnia } = raport;
    if (od === undefined && doDnia === undefined) return staly(P.miesiac_faktury);
    const pelny = od === undefined ? null : okresMiesiaca(od.slice(0, 7));
    if (pelny && pelny.od === od && pelny.do === doDnia) return staly(P.miesiac_faktury, miesiac(od.slice(0, 7)));
    return staly(P.okres_faktury, od === undefined || doDnia === undefined ? undefined : wypelnij(W.okres_faktury, { od: data(od), do: data(doDnia) }));
  }

  function plik() {
    const zakres = zgloszenie.zakres;
    const okres = zakres?.ciag_od && zakres?.ciag_do ? wypelnij(W.okres_danych, wstawkiZakresu(zakres, TEKSTY.miesiace_dopelniacz)) : undefined;
    return [staly(P.operator, zListy("opcje_operator", raport.operator_dystrybucyjny ?? zgloszenie.operator)), ...gdyJest(P.okres_danych, okres)];
  }

  function faktura() {
    const system = staly(P.system, zListy("opcje_system", raport.system_rozliczenia));
    if (opusty) return [system];
    return [
      staly(P.sprzedawca, nazwana("opcje_sprzedawca", raport.sprzedawca, "inny", raport.sprzedawca_nazwa)),
      okresFaktury(),
      ...gdyJest(P.rodzaj_faktury, raport.rodzaj_faktury === "korekta" ? W.korekta : undefined),
      system,
    ];
  }

  function ceny() {
    const cena = raport.cena_energii_netto_zl_kwh;
    const zapis = (c) => wypelnij(W.cena, { kwota: liczbaPolska(c, 2) });
    if (Array.isArray(cena)) {
      const klucz = kluczNazwStref(raport.operator_dystrybucyjny ?? zgloszenie.operator, raport.taryfa);
      const nazwy = klucz ? TEKSTY[klucz] : [];
      return cena.map((c, i) => staly(wypelnij(P.cena_strefy, { strefa: nazwy[i] ?? wypelnij(TEKSTY.strefa_inna, { n: i + 1 }) }), zapis(c)));
    }
    return [staly(raport.rodzaj_ceny === "dynamiczna" ? P.cena_srednia : P.cena, cena === undefined ? undefined : zapis(cena))];
  }

  function cenaEnergii() {
    if (opusty) return [];
    const stala = raport.rodzaj_ceny === "stala" && raport.sprzedawca !== "pstryk";
    const oplata = (kwota) => (kwota === undefined ? undefined : wypelnij(W.oplata, { kwota: liczbaPolska(kwota, 2) }));
    const inne = (raport.oplaty_stale_inne ?? []).map((o) => staly(P.oplaty_sprzedawcy, wypelnij(W.oplata_nazwana, { nazwa: o.nazwa, kwota: liczbaPolska(o.kwota_zl_mies, 2) })));
    return [
      staly(P.rodzaj_ceny, zListy("opcje_rodzaj_ceny", raport.rodzaj_ceny)),
      // U Pstryka źródło ceny stałej nie jest stałym wierszem: stoi tylko, gdy jest w pliku.
      ...(stala ? [staly(P.rodzaj_umowy, zListy("opcje_rodzaj_umowy", raport.rodzaj_umowy))]
        : raport.rodzaj_ceny === "stala" ? gdyJest(P.rodzaj_umowy, zListy("opcje_rodzaj_umowy", raport.rodzaj_umowy)) : []),
      staly(P.taryfa, nazwana("opcje_taryfa", raport.taryfa, "inna", raport.taryfa_nazwa)),
      ...ceny(),
      ...(inne.length === 0 && stala && raport.rodzaj_umowy !== "taryfa_ure" ? [staly(P.oplaty_sprzedawcy)] : inne),
      ...gdyJest(P.oplata_mocowa, oplata(raport.oplata_mocowa_zl_mies)),
      ...gdyJest(P.oplata_abonamentowa, oplata(raport.oplata_abonamentowa_zl_mies)),
      ...gdyJest(P.oplata_przesylowa, oplata(raport.oplata_stala_sieciowa_zl_mies)),
      ...gdyJest(P.oplata_przejsciowa, oplata(raport.oplata_przejsciowa_zl_mies)),
    ];
  }

  const pojemnosc = (kwh) => (kwh === undefined ? undefined : wypelnij(W.pojemnosc, { pojemnosc: liczbaPolska(kwh) }));

  function dodatkowe() {
    const { moc_pv_kwp: moc, produkcja_roczna_kwh: produkcja, produkcja_okres: okres, magazyn } = dane;
    const okresProdukcji = okres === undefined ? undefined
      : okres === "ostatnie_12_miesiecy" ? TEKSTY.opcje_produkcja_okres[okres] : wypelnij(TEKSTY.opcje_produkcja_okres.rok, { rok: okres });
    const oferta = dane.oferta_magazyn_pojemnosc_kwh === undefined || dane.oferta_magazyn_cena_brutto_zl === undefined ? undefined
      : wypelnij(W.oferta, { pojemnosc: liczbaPolska(dane.oferta_magazyn_pojemnosc_kwh), cena: zTysiacami(dane.oferta_magazyn_cena_brutto_zl) });
    const wiersze = [
      staly(P.moc, moc === undefined ? undefined : wypelnij(W.moc, { moc: liczbaPolska(moc) })),
      ...gdyJest(P.produkcja, produkcja === undefined ? undefined : wypelnij(W.produkcja, { produkcja: zTysiacami(produkcja), okres: okresProdukcji })),
      staly(P.magazyn, zListy("opcje_magazyn", magazyn)),
      ...(magazyn === "tak"
        ? [staly(P.magazyn_pojemnosc, pojemnosc(dane.magazyn_pojemnosc_kwh)), staly(P.magazyn_od, dane.magazyn_od === undefined ? undefined : miesiac(dane.magazyn_od))]
        : [staly(P.oferta, oferta)]),
      ...(dane.zmiany ?? []).map((z) => staly(P.zmiany, wypelnij(z.moc_przed_kwp === undefined ? W.zmiana : W.rozbudowa, {
        zmiana: TEKSTY.opcje_zmiany[z.rodzaj], miesiac: miesiac(z.miesiac),
        ...(z.moc_przed_kwp !== undefined && { moc: liczbaPolska(z.moc_przed_kwp) }),
      }))),
    ];
    // Przy zgłoszeniu bez raportu krok 4 mówi, że tych odpowiedzi nie potrzebujemy.
    return bezRaportu ? wiersze.filter((w) => !w.brak) : wiersze;
  }

  return [
    { krok: 1, tytul: TEKSTY.krok_pliki, wiersze: plik() },
    { krok: 2, tytul: TEKSTY.krok_faktura, wiersze: faktura() },
    { krok: 3, tytul: TEKSTY.krok_cena, wiersze: cenaEnergii() },
    { krok: 4, tytul: TEKSTY.krok_dodatkowe, wiersze: dodatkowe() },
  ].filter((c) => c.wiersze.length > 0);
}
