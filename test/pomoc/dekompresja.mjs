// Podmiana globalnego DecompressionStream na czas jednej funkcji, z przywróceniem go na końcu.
// - bezDekompresji: środowisko bez DecompressionStream albo z przeglądarką, która odrzuca format
//   "deflate-raw" (jak starsze przeglądarki);
// - zLicznikiem: zwykły strumień, który liczy, ile strumieni utworzono i ile bajtów po
//   rozpakowaniu odebrał czytnik i ile bajtów wejścia i w ilu zapisach mu podano (to dowód, że
//   czytnik przerywa rozpakowywanie przy limicie, nie zapisuje wtedy kolejnych kawałków wejścia
//   i nie rozpakowuje części, których nie potrzebuje).
// Testy w jednym pliku idą po kolei, więc podmiana nie dotyka innych testów.

export async function bezDekompresji(fn, wariant = "brak") {
  const opis = Object.getOwnPropertyDescriptor(globalThis, "DecompressionStream");
  const Oryginal = globalThis.DecompressionStream;
  try {
    if (wariant === "brak") delete globalThis.DecompressionStream;
    else if (wariant === "bez-deflate-raw") {
      globalThis.DecompressionStream = class extends Oryginal {
        constructor(format) {
          if (format === "deflate-raw") throw new TypeError("nieobsługiwany format");
          super(format);
        }
      };
    } else throw new Error(`nieznany wariant: ${wariant}`);
    return await fn();
  } finally {
    Object.defineProperty(globalThis, "DecompressionStream", opis);
  }
}

export async function zLicznikiem(fn) {
  const opis = Object.getOwnPropertyDescriptor(globalThis, "DecompressionStream");
  const Oryginal = globalThis.DecompressionStream;
  const licznik = { utworzono: 0, odebrano: 0, zapisano: 0, zapisow: 0 };
  try {
    globalThis.DecompressionStream = class {
      constructor(format) {
        const strumien = new Oryginal(format);
        licznik.utworzono++;
        const pisarz = strumien.writable.getWriter();
        this.writable = new WritableStream({
          async write(kawalek) {
            licznik.zapisano += kawalek.length;
            licznik.zapisow++;
            await pisarz.write(kawalek);
          },
          close: () => pisarz.close(),
          abort: (powod) => pisarz.abort(powod),
        });
        this.readable = strumien.readable.pipeThrough(new TransformStream({
          transform(kawalek, kontroler) {
            licznik.odebrano += kawalek.length;
            kontroler.enqueue(kawalek);
          },
        }));
      }
    };
    const wynik = await fn();
    return { wynik, ...licznik };
  } finally {
    Object.defineProperty(globalThis, "DecompressionStream", opis);
  }
}
