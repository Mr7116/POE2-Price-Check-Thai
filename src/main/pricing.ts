// Decides how to price a copied item and returns everything the overlay needs to show.
//  - currency, stackables, uniques: poe.ninja
//  - rares: read the mods, the overlay then searches the trade API with the ones the user ticks
import { getGameData } from "./gamedata";
import { readMods, type ItemMod } from "./mods";
import { getPrices, findPrice, type PriceEntry } from "./ninja";
import { parseItem, type ParsedItem } from "./parser";
import { RateLimitedError, searchTrade, type StatFilter } from "./trade";

export type PriceStatus = "ok" | "not-found" | "rare" | "trade" | "unidentified" | "error";

export interface PriceResult {
  status: PriceStatus;
  item: ParsedItem | null;
  entry?: PriceEntry;
  mods?: ItemMod[];
  /** For status "trade": what the overlay should search for (gems, uniques poe.ninja doesn't list). */
  query?: Omit<TradeSearchRequest, "league" | "stats">;
  /** English name used for the search, when the game showed it in Thai. */
  englishName?: string;
  exaltedPerDivine?: number;
  league: string;
  fetchedAt?: number;
  error?: string;
}

export async function priceItem(text: string, league: string, cacheDir: string): Promise<PriceResult> {
  const item = parseItem(text);
  if (!item) return { status: "error", item: null, league, error: "อ่านข้อความไอเทมไม่ได้" };

  if (item.rarity === "rare") {
    try {
      const data = await getGameData(cacheDir);
      const db = await getPrices(league).catch(() => null);
      return {
        status: "rare",
        item,
        mods: readMods(text, item.baseType, data),
        exaltedPerDivine: db?.exaltedPerDivine,
        league,
      };
    } catch (err) {
      return { status: "error", item, league, error: `โหลดข้อมูลม็อดไม่ได้: ${(err as Error).message}` };
    }
  }
  if (item.rarity === "unique" && item.unidentified) return { status: "unidentified", item, league };

  // Some items have Thai names in the Thai client ("สะเก็ดบรีช" = Breach Splinter).
  const names = await getGameData(cacheDir).then((d) => d.englishNames).catch(() => null);
  const english = (n: string) => names?.get(n) ?? n;

  let db;
  try {
    db = await getPrices(league);
  } catch (err) {
    return { status: "error", item, league, error: `โหลดราคาจาก poe.ninja ไม่ได้: ${(err as Error).message}` };
  }

  const name = english(item.name);
  const isGem = item.rarity === "gem" || (/Gem|เจม/.test(item.itemClass) && !name.startsWith("Uncut"));

  // Skill/support gems: poe.ninja only has uncut and lineage gems, so search the trade site.
  if (isGem) {
    const lineage = findPrice(db, name);
    if (!lineage) {
      return {
        status: "trade",
        item,
        league,
        englishName: name !== item.name ? name : undefined,
        exaltedPerDivine: db.exaltedPerDivine,
        query: { baseType: name, gemLevel: item.gemLevel, quality: item.quality, corrupted: item.corrupted },
      };
    }
  }

  const entry =
    item.rarity === "unique"
      ? findPrice(db, name, { baseType: english(item.baseType), corrupted: item.corrupted })
      : // Uncut gems are listed per level: "Uncut Skill Gem (Level 12)"
        (item.gemLevel && name.startsWith("Uncut") ? findPrice(db, `${name} (Level ${item.gemLevel})`) : null) ??
        findPrice(db, name) ??
        findPrice(db, english(item.baseType));

  // Uniques poe.ninja doesn't list: search the trade site by name.
  if (!entry && item.rarity === "unique") {
    return {
      status: "trade",
      item,
      league,
      exaltedPerDivine: db.exaltedPerDivine,
      query: { baseType: english(item.baseType), name, corrupted: item.corrupted },
    };
  }

  return {
    status: entry ? "ok" : "not-found",
    item,
    entry: entry ?? undefined,
    exaltedPerDivine: db.exaltedPerDivine,
    league,
    fetchedAt: db.fetchedAt,
  };
}

export interface TradeSearchRequest {
  league: string;
  baseType: string;
  stats: StatFilter[];
  name?: string;
  gemLevel?: number;
  quality?: number;
  corrupted?: boolean;
}

export interface TradeSearchResponse {
  total?: number;
  listings?: { amount: number; currency: string; divine: number | null; account: string; indexed: string }[];
  url?: string;
  exaltedPerDivine?: number;
  error?: string;
  waitSeconds?: number;
}

export async function tradeSearch(req: TradeSearchRequest): Promise<TradeSearchResponse> {
  try {
    const [result, db] = await Promise.all([
      searchTrade(req),
      getPrices(req.league).catch(() => null),
    ]);
    const toDiv = (amount: number, currency: string) => {
      const each = currency === "divine" ? 1 : db?.byId.get(currency);
      return each === undefined ? null : amount * each;
    };
    return {
      total: result.total,
      url: result.url,
      exaltedPerDivine: db?.exaltedPerDivine,
      listings: result.listings.map((l) => ({ ...l, divine: toDiv(l.amount, l.currency) })),
    };
  } catch (err) {
    if (err instanceof RateLimitedError) {
      return { error: "ค้นหาถี่เกินไป ต้องรอสักครู่", waitSeconds: Math.ceil(err.waitMs / 1000) };
    }
    return { error: (err as Error).message };
  }
}
