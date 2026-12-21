// Reads the modifier blocks of a copied item and works out which game modifier each one is,
// without reading the (possibly Thai) mod text:
//   { ม็อดพรีฟิกซ์ "Razor-sharp" (อันดับ: 3) — ... }      <- English mod name + prefix/suffix
//   เสริมความเสียหาย กายภาพ 24(21-32) ถึง 51(36-54)       <- value(min-max) ranges
// The name gives a few candidates; the item's base tags and the roll ranges pick the right one.
// Each modifier's stats are then turned into Trade API stat ids (see hash.ts).
import type { GameData, ModDef } from "./gamedata";
import { statHash } from "./hash";

export type ModKind = "explicit" | "implicit";

export interface ModStat {
  /** Trade API id, e.g. "explicit.stat_1940865751" */
  tradeId: string;
  /** English trade text with # placeholders */
  text: string;
  /** Value as shown on the item (average for "# to #" stats). */
  value: number | null;
}

export interface ItemMod {
  kind: ModKind;
  name?: string;
  tier?: number;
  gen?: "prefix" | "suffix";
  fractured: boolean;
  crafted: boolean;
  /** The mod lines as the game shows them (any language). */
  lines: string[];
  modId?: string;
  stats: ModStat[];
}

interface Block {
  header: string;
  lines: string[];
}

const HEADER_NAME = /"([^"]+)"/;
const HEADER_TIER = /\((?:[^():]+):\s*(\d+)\)/;
const RANGE = /(-?\d+(?:\.\d+)?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g;
// Stats stored as per-mille/per-cent/per-minute are shown divided on the item.
const SCALES = [1, 10, 100, 1000, 60];

function splitBlocks(text: string): Block[] {
  const out: Block[] = [];
  let cur: Block | null = null;
  for (const line of text.replace(/\r/g, "").split("\n")) {
    if (line.startsWith("{") && line.trimEnd().endsWith("}")) {
      cur = { header: line, lines: [] };
      out.push(cur);
    } else if (line.startsWith("--------")) {
      cur = null;
    } else if (cur && line.trim()) {
      cur.lines.push(line.trim());
    }
  }
  return out;
}

const has = (s: string, words: string[]) => words.some((w) => s.includes(w));

function headerInfo(header: string) {
  const gen = has(header, ["พรีฟิกซ์", "Prefix"]) ? "prefix" : has(header, ["ซัฟฟิกซ์", "Suffix"]) ? "suffix" : undefined;
  const implicit = has(header, ["แฝง", "Implicit"]);
  const unique = has(header, ["ยูนิค", "Unique"]);
  return {
    gen: gen as "prefix" | "suffix" | undefined,
    implicit,
    unique,
    name: header.match(HEADER_NAME)?.[1],
    tier: header.match(HEADER_TIER) ? Number(header.match(HEADER_TIER)![1]) : undefined,
    fractured: has(header, ["แตกร้าว", "Fractured"]),
    crafted: has(header, ["คราฟท์", "Crafted", "Desecrated"]),
  };
}

interface Roll {
  value: number;
  min: number;
  max: number;
}

function readRolls(lines: string[]): Roll[] {
  return [...lines.join("\n").matchAll(RANGE)].map((m) => ({ value: Number(m[1]), min: Number(m[2]), max: Number(m[3]) }));
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));

/** Finds the scale k so that the mod's ranged stats, divided by k, equal the shown ranges. */
function rangeScale(mod: ModDef, rolls: Roll[]): number | null {
  const ranged = mod.stats.filter((s) => s.min !== s.max);
  if (ranged.length !== rolls.length) return null;
  for (const k of SCALES) {
    const ok = ranged.every((s, i) => {
      const lo = Math.min(Math.abs(s.min), Math.abs(s.max)) / k;
      const hi = Math.max(Math.abs(s.min), Math.abs(s.max)) / k;
      const rlo = Math.min(Math.abs(rolls[i].min), Math.abs(rolls[i].max));
      const rhi = Math.max(Math.abs(rolls[i].min), Math.abs(rolls[i].max));
      return near(lo, rlo) && near(hi, rhi);
    });
    if (ok) return k;
  }
  return null;
}

/** PoE rule: the first spawn tag the base has decides whether the mod can roll on it. */
function canSpawn(mod: ModDef, tags: Set<string> | undefined): boolean {
  if (!tags) return true;
  for (const w of mod.spawn) if (tags.has(w.tag)) return w.weight > 0;
  return false;
}

/** Per-stat displayed values: ranged stats take the rolled value, fixed stats their fixed value. */
function statValues(mod: ModDef, rolls: Roll[], k: number): (number | null)[] {
  let r = 0;
  return mod.stats.map((s) => {
    const sign = s.min < 0 || s.max < 0 ? -1 : 1;
    if (s.min !== s.max) {
      const roll = rolls[r++];
      return roll ? sign * Math.abs(roll.value) : null;
    }
    return s.min / k;
  });
}

/** Groups the mod's stats into Trade API stats ("# to #" stats are one trade stat for two game stats). */
function toTradeStats(mod: ModDef, values: (number | null)[], kind: ModKind, data: GameData): ModStat[] {
  const out: ModStat[] = [];
  const st = mod.stats;
  for (let i = 0; i < st.length; ) {
    if (i + 1 < st.length) {
      const pairId = `${kind}.stat_${statHash([st[i].id, st[i + 1].id])}`;
      const text = data.tradeStats.get(pairId);
      if (text) {
        const a = values[i], b = values[i + 1];
        out.push({ tradeId: pairId, text, value: a !== null && b !== null ? (a + b) / 2 : null });
        i += 2;
        continue;
      }
    }
    const id = `${kind}.stat_${statHash([st[i].id])}`;
    const text = data.tradeStats.get(id);
    if (text) out.push({ tradeId: id, text, value: values[i] });
    i += 1; // stats without a trade entry are hidden helper stats
  }
  return out;
}

export function readMods(text: string, baseType: string, data: GameData): ItemMod[] {
  const base = data.basesByName.get(baseType);
  const result: ItemMod[] = [];

  for (const block of splitBlocks(text)) {
    const h = headerInfo(block.header);
    if (h.unique) continue; // uniques are priced by name
    const rolls = readRolls(block.lines);
    const common = { name: h.name, tier: h.tier, gen: h.gen, fractured: h.fractured, crafted: h.crafted, lines: block.lines };

    if (h.implicit) {
      // Implicits have no name: try the base's implicit mods in order.
      const mods = (base?.implicits ?? []).map((id) => data.modsById.get(id)).filter(Boolean) as ModDef[];
      const stats: ModStat[] = [];
      let used = 0;
      for (const mod of mods) {
        const need = mod.stats.filter((s) => s.min !== s.max).length;
        const mine = rolls.slice(used, used + need);
        used += need;
        stats.push(...toTradeStats(mod, statValues(mod, mine, 1), "implicit", data));
      }
      result.push({ kind: "implicit", ...common, stats });
      continue;
    }

    if (!h.name || !h.gen) {
      result.push({ kind: "explicit", ...common, stats: [] });
      continue;
    }

    const candidates = (data.modsByName.get(h.name) ?? []).filter((m) => m.gen === h.gen && canSpawn(m, base?.tags));
    let match: { mod: ModDef; k: number } | null = null;
    for (const mod of candidates) {
      const k = rangeScale(mod, rolls);
      if (k !== null) {
        match = { mod, k };
        break;
      }
    }
    if (!match) {
      result.push({ kind: "explicit", ...common, stats: [] });
      continue;
    }
    // Fractured/crafted mods are searched with their explicit stat id for now
    // (assumption: the trade site counts them as explicit too; not verified yet).
    const stats = toTradeStats(match.mod, statValues(match.mod, rolls, match.k), "explicit", data);
    result.push({ kind: "explicit", ...common, modId: match.mod.id, stats });
  }
  return result;
}
