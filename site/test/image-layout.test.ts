import assert from "node:assert/strict";
import { test } from "node:test";
import { A4_HEIGHT_PX, A4_WIDTH_PX, PAGE_BORDER_PX, placeOnA4 } from "../src/image-layout.js";

test("a phone photo is scaled into the A4 border and centered", () => {
  const p = placeOnA4(3024, 4032);
  assert.equal(p.width, A4_WIDTH_PX - 2 * PAGE_BORDER_PX);
  assert.ok(Math.abs(p.width / p.height - 3024 / 4032) < 0.001);
  assert.equal(p.x, PAGE_BORDER_PX);
  assert.ok(Math.abs(p.y * 2 + p.height - A4_HEIGHT_PX) <= 1);
});

test("a very tall image is limited by the page height", () => {
  const p = placeOnA4(500, 9000);
  assert.equal(p.height, A4_HEIGHT_PX - 2 * PAGE_BORDER_PX);
  assert.ok(p.width < 500);
});

test("a small image keeps its size", () => {
  const p = placeOnA4(300, 200);
  assert.equal(p.width, 300);
  assert.equal(p.height, 200);
});
