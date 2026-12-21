// Parser tests against item texts copied from the real game (fixtures/th-*) and English samples.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseItem } from "../main/parser";
import { isItemText } from "../main/capture-text";

const fixture = (name: string) =>
  readFileSync(path.join(__dirname, "..", "..", "fixtures", name + ".txt"), "utf8");

test("Thai currency with stack size", () => {
  const item = parseItem(fixture("th-currency-transmutation"))!;
  assert.equal(item.rarity, "currency");
  assert.equal(item.name, "Orb of Transmutation");
  assert.deepEqual(item.stackSize, { current: 2, max: 40 });
});

test("English currency with thousands separator", () => {
  const item = parseItem(fixture("en-currency-divine"))!;
  assert.equal(item.rarity, "currency");
  assert.equal(item.name, "Divine Orb");
  assert.deepEqual(item.stackSize, { current: 1234, max: 2000 });
});

test("Thai magic, unidentified", () => {
  const item = parseItem(fixture("th-magic-boots-unid"))!;
  assert.equal(item.rarity, "magic");
  assert.equal(item.baseType, "Bulwark Greaves");
  assert.equal(item.itemLevel, 69);
  assert.equal(item.unidentified, true);
});

test("Thai rare, fractured", () => {
  const item = parseItem(fixture("th-rare-trap-fractured"))!;
  assert.equal(item.rarity, "rare");
  assert.equal(item.name, "Carrion Gear");
  assert.equal(item.baseType, "Refined Trap");
  assert.equal(item.itemLevel, 62);
  assert.equal(item.fractured, true);
  assert.equal(item.unidentified, false);
});

test("Thai unique", () => {
  const item = parseItem(fixture("th-unique-charm"))!;
  assert.equal(item.rarity, "unique");
  assert.equal(item.name, "Arakaali's Gift");
  assert.equal(item.baseType, "Antidote Charm");
  assert.equal(item.itemLevel, 70);
});

test("English unique, corrupted", () => {
  const item = parseItem(fixture("en-unique-corrupted"))!;
  assert.equal(item.rarity, "unique");
  assert.equal(item.name, "Temporalis");
  assert.equal(item.baseType, "Silk Robe");
  assert.equal(item.corrupted, true);
});

test("every fixture is recognised as item text", () => {
  for (const f of ["th-currency-transmutation", "th-rare-amulet", "th-rare-gloves", "en-currency-divine"]) {
    assert.ok(isItemText(fixture(f)), f);
  }
  assert.equal(isItemText("hello world"), false);
});

test("gem level and quality (English sample, not from the game)", () => {
  const item = parseItem(fixture("en-gem-skewer"))!;
  assert.equal(item.rarity, "gem");
  assert.equal(item.name, "Skewer");
  assert.equal(item.gemLevel, 15);
  assert.equal(item.quality, 12);
});

test("Thai rare: quality read, no gem level", () => {
  const item = parseItem(fixture("th-rare-trap-fractured"))!;
  assert.equal(item.quality, 6);
  assert.equal(item.gemLevel, undefined);
});
