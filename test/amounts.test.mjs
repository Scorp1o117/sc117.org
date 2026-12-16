import assert from "node:assert/strict";
import test from "node:test";

import { formatUnits, trimDecimals } from "../src/supporters/amounts.mjs";

test("formatUnits keeps the exact decimal, without a float in the way", () => {
  assert.equal(formatUnits("1000000", 6), "1");
  assert.equal(formatUnits("1234500", 6), "1.2345");
  assert.equal(formatUnits("127225", 8), "0.00127225");
  assert.equal(formatUnits("0x16a575d58a46000", 18), "0.10199");
  assert.equal(formatUnits("1", 18), "0.000000000000000001");
  assert.equal(formatUnits("0", 18), "0");
  assert.equal(formatUnits("1000000000000000000000", 18), "1000");
});

test("formatUnits handles an amount with no decimals and a negative one", () => {
  assert.equal(formatUnits("42", 0), "42");
  assert.equal(formatUnits("-1500000", 6), "-1.5");
});

test("trimDecimals drops trailing zeros for the fiat amounts Ko-fi and Afdian send", () => {
  assert.equal(trimDecimals("5.00"), "5");
  assert.equal(trimDecimals("8.88"), "8.88");
  assert.equal(trimDecimals("0.50"), "0.5");
  assert.equal(trimDecimals("20"), "20");
});
