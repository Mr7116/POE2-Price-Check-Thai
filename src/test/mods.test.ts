// Mod matching tests against rare items copied from the Thai game client.
// Downloads RePoE + trade stat data into .cache/ on first run.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getGameData } from "../main/gamedata";
import { statHash } from "../main/hash";
import { readMods } from "../main/mods";
import { parseItem } from "../main/parser";

const ROOT = path.join(__dirname, "..", "..");
const fixture = (name: string) => readFileSync(path.join(ROOT, "fixtures", name + ".txt"), "utf8");
const data = () => getGameData(path.join(ROOT, ".cache"));

function modsOf(name: string, gd: Awaited<ReturnType<typeof data>>) {
  const text = fixture(name);
  const item = parseItem(text)!;
  return readMods(text, item.baseType, gd);
}

test("stat hash matches known trade ids", () => {
  assert.equal(statHash(["base_maximum_mana"]), 1050105434);
  assert.equal(statHash(["local_minimum_added_physical_damage", "local_maximum_added_physical_damage"]), 1940865751);
});

test("rare trap: every explicit mod is identified", async () => {
  const gd = await data();
  const mods = modsOf("th-rare-trap-fractured", gd).filter((m) => m.kind === "explicit");
  assert.equal(mods.length, 6);
  for (const m of mods) assert.ok(m.modId, `no match for ${m.name}`);

  const phys = mods.find((m) => m.name === "Razor-sharp")!;
  assert.equal(phys.modId, "LocalAddedPhysicalDamageTwoHand7");
  assert.deepEqual(phys.stats.map((s) => s.tradeId), ["explicit.stat_1940865751"]);
  assert.equal(phys.stats[0].value, (24 + 51) / 2);

  const leech = mods.find((m) => m.name === "of the Parched")!;
  assert.equal(leech.stats[0].value, 5.03);

  const apt = mods.find((m) => m.name === "of the Apt")!; // "20% reduced Attribute Requirements"
  assert.equal(apt.stats[0].value, -20);
  assert.equal(mods.find((m) => m.name === "Overpowering")!.fractured, true);
});

test("rare amulet and gloves: all mods identified, hybrid mods give two stats", async () => {
  const gd = await data();
  const amulet = modsOf("th-rare-amulet", gd).filter((m) => m.kind === "explicit");
  assert.equal(amulet.length, 6);
  for (const m of amulet) assert.ok(m.modId, `no match for ${m.name}`);
  assert.equal(amulet.find((m) => m.name === "of Rage")!.modId, "CriticalMultiplier3");

  const gloves = modsOf("th-rare-gloves", gd).filter((m) => m.kind === "explicit");
  assert.equal(gloves.length, 6);
  for (const m of gloves) assert.ok(m.modId, `no match for ${m.name}`);
  const poet = gloves.find((m) => m.name === "Poet's")!;
  assert.deepEqual(poet.stats.map((s) => s.value), [7, 9]);
  assert.equal(gloves.find((m) => m.name === "of the Maelstrom")!.stats[0].value, 32);
});

test("amulet implicit maps to an implicit trade stat", async () => {
  const gd = await data();
  const imp = modsOf("th-rare-amulet", gd).find((m) => m.kind === "implicit")!;
  assert.equal(imp.stats.length, 1);
  assert.match(imp.stats[0].tradeId, /^implicit\.stat_/);
  assert.equal(imp.stats[0].value, 16);
});

test("Thai gem and item names map to English", async () => {
  const gd = await data();
  assert.equal(gd.englishNames.get("เสียบร่าง"), "Skewer");
  assert.equal(gd.englishNames.get("หินสกิลหยาบ"), "Uncut Skill Gem");
  assert.equal(gd.englishNames.get("สะเก็ดบรีช"), "Breach Splinter");
});
