// Game data needed to read rare items: every modifier (RePoE, extracted from the game files),
// base item tags, and the Trade API's stat list. Downloaded once, cached on disk for a day.
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const SOURCES = {
  mods: "https://repoe-fork.github.io/poe2/mods.min.json",
  bases: "https://repoe-fork.github.io/poe2/base_items.min.json",
  tradeStats: "https://www.pathofexile.com/api/trade2/data/stats",
  // Item names per language (currency, fragments, ...): used to turn Thai names into English.
  staticEn: "https://www.pathofexile.com/api/trade2/data/static",
  staticTh: "https://th.pathofexile.com/api/trade2/data/static",
  // Item type lists per language: skill gem names (Thai client shows them in Thai).
  itemsEn: "https://www.pathofexile.com/api/trade2/data/items",
  itemsTh: "https://th.pathofexile.com/api/trade2/data/items",
};
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const UA = "poe2-price-check (personal overlay)";

export interface ModStatDef {
  id: string;
  min: number;
  max: number;
}

export interface ModDef {
  id: string;
  name: string;
  /** prefix, suffix, unique, implicit-ish types... as RePoE names them */
  gen: string;
  stats: ModStatDef[];
  spawn: { tag: string; weight: number }[];
}

export interface BaseDef {
  name: string;
  tags: Set<string>;
  implicits: string[];
  itemClass: string;
}

export interface GameData {
  modsByName: Map<string, ModDef[]>;
  modsById: Map<string, ModDef>;
  basesByName: Map<string, BaseDef>;
  /** trade stat id (e.g. "explicit.stat_123") -> English text with # placeholders */
  tradeStats: Map<string, string>;
  /** Localised item name (e.g. Thai "สะเก็ดบรีช") -> English name ("Breach Splinter"). */
  englishNames: Map<string, string>;
}

async function cachedJson(dir: string, file: string, url: string): Promise<any> {
  const target = path.join(dir, file);
  let stale: string | null = null;
  try {
    const info = await stat(target);
    const text = await readFile(target, "utf8");
    if (Date.now() - info.mtimeMs < MAX_AGE_MS) return JSON.parse(text);
    stale = text;
  } catch {}
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    const text = await res.text();
    JSON.parse(text); // don't cache something broken
    await mkdir(dir, { recursive: true });
    await writeFile(target, text, "utf8");
    return JSON.parse(text);
  } catch (err) {
    if (stale) return JSON.parse(stale); // offline: use yesterday's data
    throw err;
  }
}

async function load(dir: string): Promise<GameData> {
  const [mods, bases, trade, staticEn, staticTh, itemsEn, itemsTh] = await Promise.all([
    cachedJson(dir, "mods.json", SOURCES.mods),
    cachedJson(dir, "base_items.json", SOURCES.bases),
    cachedJson(dir, "trade-stats.json", SOURCES.tradeStats),
    cachedJson(dir, "static-en.json", SOURCES.staticEn).catch(() => null),
    cachedJson(dir, "static-th.json", SOURCES.staticTh).catch(() => null),
    cachedJson(dir, "items-en.json", SOURCES.itemsEn).catch(() => null),
    cachedJson(dir, "items-th.json", SOURCES.itemsTh).catch(() => null),
  ]);

  const modsByName = new Map<string, ModDef[]>();
  const modsById = new Map<string, ModDef>();
  for (const [id, m] of Object.entries<any>(mods)) {
    if (m.domain !== "item") continue;
    const def: ModDef = {
      id,
      name: m.name ?? "",
      gen: m.generation_type,
      stats: (m.stats ?? []).map((s: any) => ({ id: s.id, min: s.min, max: s.max })),
      spawn: (m.spawn_weights ?? []).map((w: any) => ({ tag: w.tag, weight: w.weight })),
    };
    modsById.set(id, def);
    if (def.name) {
      const list = modsByName.get(def.name) ?? [];
      list.push(def);
      modsByName.set(def.name, list);
    }
  }

  const basesByName = new Map<string, BaseDef>();
  for (const b of Object.values<any>(bases)) {
    if (!b.name) continue;
    const existing = basesByName.get(b.name);
    // Prefer released bases when a name appears more than once.
    if (existing && b.release_state === "unreleased") continue;
    basesByName.set(b.name, { name: b.name, tags: new Set(b.tags ?? []), implicits: b.implicits ?? [], itemClass: b.item_class });
  }

  const tradeStats = new Map<string, string>();
  for (const group of trade.result ?? []) for (const e of group.entries ?? []) tradeStats.set(e.id, e.text);

  const englishNames = new Map<string, string>();
  if (staticEn && staticTh) {
    const byId = new Map<string, string>();
    for (const g of staticEn.result ?? []) for (const e of g.entries ?? []) if (e.text) byId.set(e.id, e.text);
    for (const g of staticTh.result ?? []) for (const e of g.entries ?? []) {
      const en = byId.get(e.id);
      if (en && e.text && e.text !== en) englishNames.set(e.text, en);
    }
  }

  if (itemsEn && itemsTh) for (const [th, en] of gemNames(itemsEn, itemsTh)) englishNames.set(th, en);

  return { modsByName, modsById, basesByName, tradeStats, englishNames };
}

let current: Promise<GameData> | null = null;

export function getGameData(cacheDir: string): Promise<GameData> {
  if (!current) {
    current = load(cacheDir).catch((err) => {
      current = null; // try again next time
      throw err;
    });
  }
  return current;
}

const THAI = /[\u0E00-\u0E7F]/;
const unmark = (s: string) => s.replace(/<[^>]+>\{([^}]*)\}/g, "$1"); // "<size:37>{ชื่อ}" -> "ชื่อ"

/**
 * Thai -> English gem names. The two lists come in the same (English) order, so after removing
 * the gems whose name isn't translated (supports keep English names) the rest pair up by position.
 * Checked with the uncut gem levels; if anything doesn't line up, no gem names are mapped.
 */
export function gemNames(itemsEn: any, itemsTh: any): Map<string, string> {
  const out = new Map<string, string>();
  const list = (data: any) => (data.result ?? []).find((g: any) => g.id === "gem")?.entries?.map((e: any) => unmark(e.type)) ?? [];
  const en: string[] = list(itemsEn);
  const th: string[] = list(itemsTh);
  const untranslated = new Set(th.filter((s) => !THAI.test(s)).map((s) => s.toLowerCase()));
  const firstOnly = (a: string[]) => a.filter((s, i) => a.indexOf(s) === i);
  const enLocal = firstOnly(en.filter((s) => !untranslated.has(s.toLowerCase())));
  const thLocal = firstOnly(th.filter((s) => THAI.test(s)));
  if (!enLocal.length || enLocal.length !== thLocal.length) return out;
  const level = (s: string) => s.match(/(?:Level|เลเวล) (\d+)/)?.[1] ?? null;
  if (enLocal.some((s, i) => level(s) !== level(thLocal[i]))) return out;
  enLocal.forEach((s, i) => out.set(thLocal[i], s));
  return out;
}
