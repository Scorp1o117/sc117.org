import assert from "node:assert/strict";
import test from "node:test";

import { cleanText, MESSAGE_MAX, NAME_MAX } from "../src/supporters/text.mjs";

test("HTML is stripped, so nothing a supporter types can become markup", () => {
  assert.equal(cleanText("<script>alert(1)</script>Bob", NAME_MAX), "alert(1)Bob");
  assert.equal(cleanText('<img src=x onerror="alert(1)">', NAME_MAX), "");
  assert.equal(cleanText("<b>bold</b> and <i>italic</i>", MESSAGE_MAX), "bold and italic");
  assert.equal(cleanText("</style><svg onload=alert(1)>", NAME_MAX), "");
  for (const input of ["<script>x</script>", "<img src=x>", "a<b", "<a href='x'>y</a>"]) {
    const cleaned = cleanText(input, MESSAGE_MAX);
    assert.ok(!cleaned.includes("<") && !cleaned.includes(">"), `still has a tag: ${cleaned}`);
  }
});

test("whitespace is collapsed, control and zero-width characters are dropped", () => {
  assert.equal(cleanText("  Ada \n\t Lovelace  ", NAME_MAX), "Ada Lovelace");
  assert.equal(cleanText("Ada\u0000\u200bLovelace", NAME_MAX), "AdaLovelace");
  assert.equal(cleanText("line\u2028break", MESSAGE_MAX), "linebreak");
});

test("length is capped by code points, so an emoji is never cut in half", () => {
  assert.equal(cleanText("😀😀😀", 3), "😀😀😀");
  assert.equal(cleanText("😀😀😀😀", 3), "😀😀…");
  assert.equal(cleanText("x".repeat(500), NAME_MAX).length, NAME_MAX);
  assert.equal(cleanText("y".repeat(5000), MESSAGE_MAX).length, MESSAGE_MAX);
  assert.equal(Array.from(cleanText("汉".repeat(100), 40)).length, 40);
});

test("anything that is not a string becomes an empty string", () => {
  for (const value of [undefined, null, 42, {}, [], true]) {
    assert.equal(cleanText(value, NAME_MAX), "");
  }
});

test("a long message is kept, and one that has to be cut shows it", () => {
  // the message that was stored cut off at 200 and with its dash garbled (SUPPORT-PAGE.md)
  const long = `I hope this is passed—though ${"it goes on ".repeat(40)}end`;
  assert.equal(cleanText(long, MESSAGE_MAX), long);
  assert.ok(cleanText("word ".repeat(400), MESSAGE_MAX).endsWith("word…"));
});
