// ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0
// Wynik po zmianie grupy taryfowej: co z analizy zakresu (pole `zmianaGrupy`, zakres.js) i odpowiedzi klienta trafia do
// zgłoszenia i na ekran. Jedno miejsce tej reguły dla obu funkcji składających zgłoszenie i dla strony.
//
// Raport po zmianie grupy liczy też miesiące sprzed niej, jeśli zna strefy obecnej grupy. Trzy stany:
// - "nieustalony": nie ma odpowiedzi o systemie rozliczenia albo, poza opustami, o grupie (albo grupa nie pasuje do
//   stref w pliku, co zatrzymuje krok z grupą osobnym błędem); zakres zostaje od zmiany, a tekstu o wyniku nie ma;
// - "z_miesiacami": grupa G11 albo G12, G12w, G13 przy co najmniej 2 miesiącach od zmiany; zakres sięga wstecz;
// - "od_zmiany": opusty, inna grupa albo G12, G12w, G13 przy 1 miesiącu od zmiany; zakres zostaje od zmiany.
//
// Moduł nie dotyka DOM i nie zawiera tekstów dla klienta: zwraca klucze tekstów z app/teksty.js i wstawki, w których
// miesiące są w postaci „RRRR-MM”, a grupa to jej wartość z formularza.

import { dwie } from "./kalendarz.js";
import { taryfaNiezgodnaZEtykietami } from "./taryfy.js";

const WIELOSTREFOWE = new Set(["g12", "g12w", "g13"]);

/**
 * Zapowiedź w kroku 1, zanim znamy grupę: { klucz, wstawki } albo null, gdy zmiany grupy nie ma.
 * @param {object|null} analiza analiza zakresu zestawu
 */
export function zapowiedzKroku1(analiza) {
  if (!analiza?.zmianaGrupy) return null;
  const { miesiac, zakres } = analiza.zmianaGrupy;
  return {
    klucz: zakres.ciag_miesiace >= 12 ? "zakres_zmiana_grupy" : "zakres_zmiana_grupy_wstepny",
    wstawki: { n: zakres.ciag_miesiace, od: zakres.ciag_od, do: zakres.ciag_do, zmiana: miesiac },
  };
}

/**
 * @param {object|null} analiza analiza zakresu zestawu
 * @param {object} raport odczytane pola faktury (czytajFormularz)
 * @returns {null | { stan: string, zakres: object, klucz: string|null, wstawki: object, miesiac: string, odDanych: string, bezCen: boolean }}
 *   null bez zmiany grupy. `zakres`: zakres zgłoszenia. `klucz` i `wstawki`: tekst o wyniku (w opustach pod pytaniem
 *   o system, inaczej pod pytaniem o grupę). `miesiac`: miesiąc zmiany, od którego są miesiące faktury. `bezCen`:
 *   teksty o fakturze bez zdań o cenach, bo nie dotyczą Pstryka ani ceny dynamicznej. `odDanych`: pierwszy miesiąc z danymi
 *   w plikach; o strefach sprzed niego pliki nic nie mówią.
 */
export function stanZmianyGrupy(analiza, raport) {
  if (!analiza?.zmianaGrupy) return null;
  const { miesiac, zakres: wydluzony } = analiza.zmianaGrupy;
  const odZmiany = analiza.zakres;
  const n = odZmiany.ciag_miesiace;
  const { system_rozliczenia: system, taryfa: grupa, rodzaj_ceny: cena, sprzedawca, okres_od: okresOd } = raport;
  const bezCen = sprzedawca === "pstryk" || cena === "dynamiczna";
  const { rok, miesiac: pierwszy } = analiza.miesiacePlikow.od;
  const odDanych = `${rok}-${dwie(pierwszy)}`;
  const wynik = (stan, zakres, klucz, wstawki = {}) => ({ stan, zakres, klucz, wstawki, miesiac, odDanych, bezCen });

  if (system === "opusty") {
    const klucz = n >= 6 ? "faktura_opusty_zmiana_grupy" : "faktura_opusty_za_krotko_zmiana_grupy";
    return wynik("od_zmiany", odZmiany, klucz, { zmiana: odZmiany.ciag_od });
  }
  if (!system || !grupa || taryfaNiezgodnaZEtykietami(grupa, analiza.etykietyCiagu)) return wynik("nieustalony", odZmiany, null);
  if (grupa !== "g11" && !WIELOSTREFOWE.has(grupa)) {
    const klucz = n >= 6 ? "zmiana_grupy_inna_wstepny" : "zmiana_grupy_inna_za_krotki";
    return wynik("od_zmiany", odZmiany, klucz, { zmiana: odZmiany.ciag_od });
  }
  if (WIELOSTREFOWE.has(grupa) && n === 1) return wynik("od_zmiany", odZmiany, "zmiana_grupy_jeden_miesiac", { grupa });

  const zakres = { ...odZmiany, ...wydluzony };
  const wstawki = { n: wydluzony.ciag_miesiace, zmiana: miesiac, grupa };
  // Faktura sprzed zmiany przy cenie stałej może mieć ceny poprzedniej grupy. Bez odpowiedzi o rodzaju ceny nie
  // wiemy, który tekst jest prawdziwy.
  if (sprzedawca !== "pstryk" && cena !== "dynamiczna" && okresOd && okresOd.slice(0, 7) < miesiac) {
    const stara = wydluzony.ciag_miesiace >= 12 ? "zmiana_grupy_stara_cena" : "zmiana_grupy_stara_cena_wstepny";
    return wynik("z_miesiacami", zakres, cena === "stala" ? stara : null, wstawki);
  }
  return wynik("z_miesiacami", zakres, wydluzony.ciag_miesiace >= 12 ? "zmiana_grupy_raport" : "zmiana_grupy_wstepny", wstawki);
}

/**
 * Klucz pomocy pod listą miesięcy faktury po zmianie grupy. Zdania o cenach dla raportu nie stoją przy Pstryku,
 * przy cenie dynamicznej ani przy zgłoszeniu bez raportu (`bezRaportu`), bo raportu wtedy nie będzie.
 * @param {{ bezCen: boolean }} zmiana wynik stanZmianyGrupy
 * @param {boolean} bezRaportu
 */
export function kluczPomocyMiesiecy(zmiana, bezRaportu) {
  return zmiana.bezCen || bezRaportu ? "faktura_miesiac_pomoc_zmiana_grupy_bez_cen" : "faktura_miesiac_pomoc_zmiana_grupy";
}
