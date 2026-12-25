import assert from "node:assert/strict";
import { test } from "node:test";
import { readUdf } from "../src/udf/parse.js";
import { plainText } from "../src/udf/plain-text.js";
import { listsFixture, tablesFixture, zipUdf } from "./udf-fixtures.js";

test("a list keeps its markers and its line order", async () => {
  const text = plainText(await readUdf(await zipUdf(listsFixture())));
  assert.match(text, /LİSTE VE BİÇİM/);
  assert.match(text, /^\S+ Birinci madde\.$/m);
  assert.ok(text.indexOf("Birinci madde.") < text.indexOf("İkinci madde."));
});

test("table rows become lines with tabs between the cells", async () => {
  const text = plainText(await readUdf(await zipUdf(tablesFixture())));
  assert.match(text, /TABLO ÖRNEĞİ/);
  assert.match(text, /\S\t\S/);
  assert.doesNotMatch(text, /\n{3,}/);
});
