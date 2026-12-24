import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeDocuments, pagesToDocument, styleFor, toParagraphs, type TextItem, type TextPage } from "../src/pdf-text.js";
import type { Paragraph } from "../src/udf/model.js";
import { parseContentXml } from "../src/udf/parse.js";
import { writeContentXml } from "../src/udf/udf-write.js";

const item = (text: string, x: number, y: number, width: number, fontName = "Times", size = 12): TextItem => ({ text, x, y, width, size, fontName });
const page = (...items: TextItem[]): TextPage => ({ width: 595, height: 842, items });
const textOf = (p: Paragraph) => p.inlines.map((i) => (i.type === "text" ? i.text : i.type === "tab" ? "\t" : "")).join("");

test("wrapped lines become one justified paragraph and a short line ends it", () => {
  const paragraphs = toParagraphs(
    page(
      item("Davacı vekili olarak sunduğumuz dilekçede", 70, 200, 455),
      item("belirtilen hususlar aşağıdaki gibidir ve", 70, 214, 455),
      item("eklidir.", 70, 228, 50),
      item("Yeni paragraf burada başlar.", 70, 242, 200),
    ),
  );
  assert.deepEqual(paragraphs.map(textOf), [
    "Davacı vekili olarak sunduğumuz dilekçede belirtilen hususlar aşağıdaki gibidir ve eklidir.",
    "Yeni paragraf burada başlar.",
  ]);
  assert.equal(paragraphs[0].align, "justify");
  assert.equal(paragraphs[1].align, "left");
});

test("centred headings, right aligned signatures and bold keep their look", () => {
  const paragraphs = toParagraphs(
    page(
      item("ANKARA NÖBETÇİ ASLİYE HUKUK MAHKEMESİNE", 170, 100, 255, "ABCDEF+TimesNewRomanPS-BoldMT"),
      item("Uzun bir gövde satırı sayfanın iki kenarına da dayanır", 70, 140, 455),
      item("Davacı Vekili", 450, 200, 75),
    ),
  );
  assert.deepEqual(paragraphs.map((p) => p.align), ["center", "left", "right"]);
  const run = paragraphs[0].inlines[0];
  assert.ok(run.type === "text" && run.style.bold && run.style.font === "Times New Roman");
});

test("pieces of a word join, gaps become spaces and wide gaps become tabs", () => {
  const [p] = toParagraphs(page(item("Da", 70, 100, 12), item("valı", 82, 100, 20), item("adı", 106, 100, 15), item("Ahmet", 300, 100, 30)));
  assert.equal(textOf(p), "Davalı adı\tAhmet");
});

test("numbered items stay apart and a hyphenated word is put back together", () => {
  const paragraphs = toParagraphs(
    page(item("1. Birinci madde uzun bir satır olup devam eden mah-", 70, 100, 455), item("keme kararıdır", 70, 114, 100), item("2. İkinci madde", 70, 128, 455)),
  );
  assert.deepEqual(paragraphs.map(textOf), ["1. Birinci madde uzun bir satır olup devam eden mahkeme kararıdır", "2. İkinci madde"]);
});

test("page numbers go, sentences continue over the page break and scanned pages are reported", () => {
  const result = pagesToDocument([
    page(item("Cümle birinci sayfanın sonunda bitmeden", 70, 700, 455), item("1 / 3", 280, 810, 30)),
    page(),
    page(item("ikinci sayfada devam eder.", 70, 80, 200), item("3", 290, 810, 6)),
  ])!;
  assert.deepEqual(result.emptyPages, [2]);
  assert.deepEqual((result.doc.body as Paragraph[]).map(textOf), ["Cümle birinci sayfanın sonunda bitmeden ikinci sayfada devam eder."]);
  assert.equal(pagesToDocument([page(), page()]), null);
});

test("the document survives the UDF writer, and merging starts each file on a new page", () => {
  const one = pagesToDocument([page(item("Şikâyet dilekçesi ğüşıöç", 70, 100, 200))])!.doc;
  const back = parseContentXml(writeContentXml(mergeDocuments([one, one])));
  assert.deepEqual(back.body.map((b) => b.type), ["paragraph", "pageBreak", "paragraph"]);
  assert.equal(textOf(back.body[0] as Paragraph).trim(), "Şikâyet dilekçesi ğüşıöç");
});

test("font names map to the fonts UYAP has", () => {
  assert.equal(styleFor("ABCDEF+ArialMT", 11.04).font, "Arial");
  assert.equal(styleFor("ABCDEF+ArialMT", 11.04).size, 11);
  assert.equal(styleFor("CourierNewPSMT", 10).font, "Courier New");
  assert.equal(styleFor("TimesNewRomanPS-BoldItalicMT", 12).italic, true);
});
