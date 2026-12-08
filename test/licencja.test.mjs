// Licencja repozytorium (PolyForm Strict 1.0.0) i komentarz o autorze i licencji w plikach katalogu app/.
// Katalog app/ trafia na stronę sam, bez pliku LICENSE, więc informacja o licencji stoi w każdym pliku kodu.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const KORZEN = fileURLToPath(new URL("../", import.meta.url));
const APP = join(KORZEN, "app");

// Skrót SHA-256 oficjalnego tekstu PolyForm Strict 1.0.0 (3593 bajty), zapisany w częściach (zasada o ciągach cyfr).
const SKROT_LICENCJI = ["e2361f52ad5be22b", "937a6e983c824a53", "4c5cffa454b6c34a", "f2f8ce0c2cdf7c1a"].join("");
const NAGLOWEK_LICENCJI = "Copyright 2026 Tomasz Wiktorowicz\n\n";

test("LICENSE: linia z prawem autorskim, pusta linia i oficjalny tekst PolyForm Strict 1.0.0 bajt w bajt", () => {
  const bajty = readFileSync(join(KORZEN, "LICENSE"));
  const naglowek = Buffer.from(NAGLOWEK_LICENCJI, "utf8");
  assert.deepEqual(bajty.subarray(0, naglowek.length), naglowek);
  const tekst = bajty.subarray(naglowek.length);
  assert.equal(tekst.length, 3593);
  assert.equal(createHash("sha256").update(tekst).digest("hex"), SKROT_LICENCJI);
  assert.ok(tekst.toString("utf8").startsWith("# PolyForm Strict License 1.0.0\n"));
});

const KOMENTARZ = "ProsumentLab, narzędzie do przygotowania pliku. © 2026 Tomasz Wiktorowicz. Licencja PolyForm Strict 1.0.0: https://polyformproject.org/licenses/strict/1.0.0";

function pliki(katalog) {
  return readdirSync(katalog, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? pliki(join(katalog, e.name)) : [join(katalog, e.name)]));
}

test("każdy plik .js, .html i .css w app/ ma komentarz o autorze i licencji (w HTML zaraz po <!doctype html>)", () => {
  const kod = pliki(APP).filter((p) => /\.(js|html|css)$/.test(p));
  assert.ok(kod.length > 30, "znaleziono pliki kodu");
  for (const sciezka of kod) {
    const linie = readFileSync(sciezka, "utf8").split("\n");
    const oczekiwany = sciezka.endsWith(".html") ? [linie[0], `<!-- ${KOMENTARZ} -->`] : sciezka.endsWith(".css") ? [`/* ${KOMENTARZ} */`] : [`// ${KOMENTARZ}`];
    if (sciezka.endsWith(".html")) assert.equal(linie[0].toLowerCase(), "<!doctype html>", sciezka);
    assert.deepEqual(linie.slice(0, oczekiwany.length), oczekiwany, sciezka);
  }
});

test("README: sekcja „Licencja” ma zatwierdzone brzmienie co do znaku (poza zawinięciem linii)", () => {
  const readme = readFileSync(join(KORZEN, "README.md"), "utf8");
  const sekcja = readme.slice(readme.indexOf("## Licencja\n") + "## Licencja\n".length).replace(/\s*\n\s*/g, " ").trim();
  assert.equal(sekcja, "Od wersji 0.3.4 kod jest na licencji PolyForm Strict 1.0.0 (plik `LICENSE`). Możesz go czytać i uruchamiać w celach niekomercyjnych. Nie możesz go rozpowszechniać, zmieniać ani tworzyć na jego podstawie innych programów. Wersje od 0.1.0 do 0.3.3 zostają na licencji MIT. Z narzędzia na prosumentlab.pl może korzystać każdy, także firma, która przygotowuje swój plik. To streszczenie nie zastępuje tekstu licencji.");
});
