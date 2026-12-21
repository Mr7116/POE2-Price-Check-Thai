// Price lookup from poe.ninja (PoE2). Downloads every category for the league,
// keeps it in memory for 30 minutes, and answers "what is this item worth" by name.
// All prices are stored in Divine Orbs and converted for display.

const API = "https://poe.ninja/poe2/api";
const SITE = "https://poe.ninja/poe2/economy";
const UA = "poe2-price-check (personal overlay)";
const CACHE_MS = 30 * 60 * 1000;

// type = poe.ninja API type, url = path segment on the poe.ninja site
const EXCHANGE_TYPES = [
  { type: "Currency", url: "currency" },
  { type: "Fragments", url: "fragments" },
  { type: "Abyss", url: "abyssal-bones" },
  { type: "UncutGems", url: "uncut-gems" },
  { type: "LineageSupportGems", url: "lineage-support-gems" },
  { type: "Essences", url: "essences" },
  { type: "SoulCores", url: "soul-cores" },
  { type: "Idols", url: "idols" },
  { type: "Runes", url: "runes" },
  { type: "Ritual", url: "omens" },
  { type: "Expedition", url: "expedition" },
  { type: "Delirium", url: "distilled-emotions" },
  { type: "Breach", url: "breach-catalyst" },
  { type: "Verisium", url: "verisium" },
  { type: "Forgemarks", url: "forgemarks-and-bloodmarks" },
];
const STASH_TYPES = [
  { type: "UniqueWeapons", url: "unique-weapons" },
  { type: "UniqueArmours", url: "unique-armours" },
  { type: "UniqueAccessories", url: "unique-accessories" },
  { type: "UniqueFlasks", url: "unique-flasks" },
  { type: "UniqueCharms", url: "unique-charms" },
  { type: "UniqueJewels", url: "unique-jewels" },
  { type: "UniqueTablets", url: "unique-tablets" },
  { type: "UniqueSanctumRelics", url: "unique-relics" },
  { type: "PrecursorTablets", url: "precursor-tablets" },
];

export interface PriceEntry {
  name: string;
  baseType?: string;
  /** Price of one item in Divine Orbs. */
  divine: number;
  change7d: number | null;
  image?: string;
  category: string;
  url: string;
  /** Trade volume (exchange) or number of listings (uniques). */
  volume?: number;
  listings?: number;
  corrupted?: boolean;
}

export interface PriceDb {
  league: string;
  fetchedAt: number;
  /** 1 Divine = this many Exalted / Chaos. */
  exaltedPerDivine: number;
  chaosPerDivine: number;
  byName: Map<string, PriceEntry[]>;
  /** Exchange item id (as the trade site names currencies, e.g. "exalted") -> price in Divine. */
  byId: Map<string, number>;
}

type Rates = { primary: string; rates: Record<string, number> };

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!res.ok) throw new Error(`poe.ninja ${res.status} for ${url}`);
  return res.json();
}

function toDivine(value: number, core: Rates): number {
  if (core.primary === "divine") return value;
  const perDivine = core.rates.divine; // 1 primary = rates.divine divine
  return perDivine ? value * perDivine : NaN;
}

export interface League {
  name: string;
  hardcore: boolean;
}

/** Leagues poe.ninja has prices for (current challenge league first). */
export async function listLeagues(): Promise<League[]> {
  const state = await getJson(`${API}/data/index-state`);
  return (state.economyLeagues ?? [])
    .filter((l: any) => !l.isPrivate)
    .map((l: any) => ({ name: l.name, hardcore: !!l.hardcore }));
}

async function leagueSlug(league: string): Promise<string> {
  try {
    const state = await getJson(`${API}/data/index-state`);
    const hit = state.economyLeagues?.find((l: any) => l.name === league);
    if (hit?.url) return hit.url;
  } catch {}
  return league.toLowerCase().replace(/\s+/g, "");
}

function add(db: PriceDb, entry: PriceEntry) {
  const key = entry.name.toLowerCase();
  const list = db.byName.get(key) ?? [];
  list.push(entry);
  db.byName.set(key, list);
}

export async function loadPrices(league: string): Promise<PriceDb> {
  const slug = await leagueSlug(league);
  const q = `league=${encodeURIComponent(league)}`;
  const db: PriceDb = { league, fetchedAt: Date.now(), exaltedPerDivine: NaN, chaosPerDivine: NaN, byName: new Map(), byId: new Map() };

  const exchange = await Promise.allSettled(
    EXCHANGE_TYPES.map(async (t) => ({ t, data: await getJson(`${API}/economy/exchange/current/overview?${q}&type=${t.type}`) })),
  );
  for (const r of exchange) {
    if (r.status !== "fulfilled") continue;
    const { t, data } = r.value;
    const core: Rates = data.core;
    if (t.type === "Currency") {
      // 1 Divine expressed in exalted/chaos (rates = how many of X for 1 primary)
      const divInPrimary = core.primary === "divine" ? 1 : 1 / core.rates.divine;
      db.exaltedPerDivine = core.primary === "exalted" ? divInPrimary : divInPrimary * core.rates.exalted;
      db.chaosPerDivine = core.primary === "chaos" ? divInPrimary : divInPrimary * core.rates.chaos;
    }
    const info = new Map<string, any>(data.items.map((i: any) => [i.id, i]));
    for (const line of data.lines) {
      const item = info.get(line.id);
      if (!item) continue;
      db.byId.set(line.id, toDivine(line.primaryValue, core));
      add(db, {
        name: item.name,
        divine: toDivine(line.primaryValue, core),
        change7d: line.sparkline?.totalChange ?? null,
        image: item.image,
        category: t.type,
        url: `${SITE}/${slug}/${t.url}/${item.detailsId}`,
        volume: line.volumePrimaryValue,
      });
    }
  }

  const stash = await Promise.allSettled(
    STASH_TYPES.map(async (t) => ({ t, data: await getJson(`${API}/economy/stash/current/item/overview?${q}&type=${t.type}`) })),
  );
  for (const r of stash) {
    if (r.status !== "fulfilled") continue;
    const { t, data } = r.value;
    const core: Rates = data.core;
    for (const line of data.lines) {
      add(db, {
        name: line.name,
        baseType: line.baseType,
        divine: toDivine(line.primaryValue, core),
        change7d: line.sparkLine?.totalChange ?? null,
        image: line.icon,
        category: t.type,
        url: `${SITE}/${slug}/${t.url}/${line.detailsId}`,
        listings: line.listingCount,
        corrupted: line.corrupted,
      });
    }
  }

  const failed = [...exchange, ...stash].filter((r) => r.status === "rejected").length;
  if (db.byName.size === 0) throw new Error("poe.ninja returned no prices");
  if (failed) console.warn(`[ninja] ${failed} categories failed to load`);
  return db;
}

// ---- cache ----
let current: PriceDb | null = null;
let loading: Promise<PriceDb> | null = null;

export function getPrices(league: string): Promise<PriceDb> {
  const fresh = current && current.league === league && Date.now() - current.fetchedAt < CACHE_MS;
  if (fresh) return Promise.resolve(current!);
  if (!loading) {
    loading = loadPrices(league)
      .then((db) => (current = db))
      .catch((err) => {
        if (current && current.league === league) return current; // keep stale prices if poe.ninja fails
        throw err;
      })
      .finally(() => (loading = null));
  }
  // If we have stale prices for this league, answer now and refresh in the background.
  if (current && current.league === league) return Promise.resolve(current);
  return loading;
}

/**
 * Finds the price for an item name. For uniques pass baseType/corrupted to pick the right line;
 * when several lines remain, the one with the most listings wins.
 */
export function findPrice(db: PriceDb, name: string, opts: { baseType?: string; corrupted?: boolean } = {}): PriceEntry | null {
  let list = db.byName.get(name.toLowerCase());
  if (!list?.length) return null;
  if (opts.baseType) {
    const same = list.filter((e) => !e.baseType || e.baseType === opts.baseType);
    if (same.length) list = same;
  }
  if (opts.corrupted !== undefined) {
    const same = list.filter((e) => e.corrupted === undefined || e.corrupted === opts.corrupted);
    if (same.length) list = same;
  }
  return [...list].sort((a, b) => (b.listings ?? b.volume ?? 0) - (a.listings ?? a.volume ?? 0))[0];
}
