// Przy systemie opustów kreator pomija krok 3 (cena energii). Numeracja nie zmienia się:
// po kroku 2 napis mówi „Krok 4 z 6”, a liczba kroków jest stała.

import { test } from "node:test";
import assert from "node:assert/strict";

import { nastepnyKrok, poprzedniKrok } from "../app/lib/kroki.js";

test("bez opustów kroki idą po kolei", () => {
  for (let n = 1; n <= 5; n++) assert.equal(nastepnyKrok(n, false), n + 1, `po ${n}`);
  for (let n = 2; n <= 6; n++) assert.equal(poprzedniKrok(n, false), n - 1, `przed ${n}`);
});

test("przy opustach z kroku 2 do 4 i z kroku 4 do 2, reszta po kolei", () => {
  assert.equal(nastepnyKrok(2, true), 4);
  assert.equal(poprzedniKrok(4, true), 2);
  for (const n of [1, 4, 5]) assert.equal(nastepnyKrok(n, true), n + 1, `po ${n}`);
  for (const n of [2, 3, 5, 6]) assert.equal(poprzedniKrok(n, true), n - 1, `przed ${n}`);
});

test("warunek liczony przy każdym wywołaniu, po zmianie na net-billing krok 3 wraca", () => {
  assert.equal(nastepnyKrok(2, true), 4);
  assert.equal(nastepnyKrok(2, false), 3);
  assert.equal(poprzedniKrok(4, false), 3);
});

test("kroki spoza zakresu zostają w zakresie", () => {
  assert.equal(nastepnyKrok(6, false), 6);
  assert.equal(poprzedniKrok(1, false), 1);
});
