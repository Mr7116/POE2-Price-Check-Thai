// Official PoE2 trade API: search for similar items and fetch the cheapest listings.
// GGG limits requests per IP (e.g. search 5 per 10s, 15 per 60s); going over means a
// lockout of up to an hour, so every request goes through a limiter that follows the
// limits the server reports in its X-Rate-Limit-* headers.

const BASE = "https://www.pathofexile.com";
const UA = "poe2-price-check (personal overlay)";
const MAX_WAIT_MS = 8000; // don't make the user wait longer than this; report it instead

interface Rule {
  max: number;
  periodMs: number;
  /** Request times counted against this rule (each rule keeps its own list). */
  hits: number[];
}

export class RateLimitedError extends Error {
  constructor(public waitMs: number) {
    super(`rate limited, wait ${Math.ceil(waitMs / 1000)}s`);
  }
}

export class Limiter {
  rules: Rule[];
  private blockedUntil = 0;

  constructor(defaults: { max: number; periodMs: number }[]) {
    this.rules = defaults.map((r) => ({ ...r, hits: [] }));
  }

  waitMs(now = Date.now()): number {
    let wait = Math.max(0, this.blockedUntil - now);
    for (const r of this.rules) {
      const inWindow = r.hits.filter((t) => now - t < r.periodMs);
      if (inWindow.length >= r.max) {
        const oldest = inWindow[inWindow.length - r.max];
        wait = Math.max(wait, oldest + r.periodMs - now + 50);
      }
    }
    return wait;
  }

  async acquire() {
    const wait = this.waitMs();
    if (wait > MAX_WAIT_MS) throw new RateLimitedError(wait);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const now = Date.now();
    for (const r of this.rules) {
      r.hits = r.hits.filter((t) => now - t < r.periodMs);
      r.hits.push(now);
    }
  }

  /** Sync with the server: rules "5:10:60,15:60:300" (max:period:lockout), state "1:10:0,..." (count:period:locked). */
  update(headers: Headers, now = Date.now()) {
    const rulesText = headers.get("x-rate-limit-ip");
    const stateText = headers.get("x-rate-limit-ip-state");
    if (rulesText) {
      const old = this.rules;
      this.rules = rulesText.split(",").map((r) => {
        const [max, period] = r.split(":").map(Number);
        const periodMs = period * 1000;
        return { max, periodMs, hits: old.find((o) => o.periodMs === periodMs)?.hits ?? [] };
      });
    }
    if (stateText) {
      for (const s of stateText.split(",")) {
        const [count, period, locked] = s.split(":").map(Number);
        if (locked > 0) this.blockedUntil = Math.max(this.blockedUntil, now + locked * 1000);
        // The server may have counted requests we didn't (e.g. before a restart): pad only this rule.
        const rule = this.rules.find((r) => r.periodMs === period * 1000);
        if (!rule) continue;
        const known = rule.hits.filter((t) => now - t < rule.periodMs).length;
        for (let i = known; i < count; i++) rule.hits.push(now);
      }
    }
    const retry = Number(headers.get("retry-after"));
    if (retry > 0) this.blockedUntil = Math.max(this.blockedUntil, now + retry * 1000);
  }
}

const searchLimiter = new Limiter([{ max: 5, periodMs: 10_000 }, { max: 15, periodMs: 60_000 }, { max: 30, periodMs: 300_000 }]);
const fetchLimiter = new Limiter([{ max: 12, periodMs: 4_000 }, { max: 16, periodMs: 12_000 }]);

async function request(limiter: Limiter, url: string, init: RequestInit = {}): Promise<any> {
  await limiter.acquire();
  const res = await fetch(url, {
    ...init,
    headers: { "User-Agent": UA, Accept: "application/json", "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  limiter.update(res.headers);
  if (res.status === 429) throw new RateLimitedError(limiter.waitMs());
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? `trade API ${res.status}`);
  return body;
}

export interface StatFilter {
  id: string;
  min?: number;
  max?: number;
}

export interface TradeQuery {
  league: string;
  baseType: string;
  name?: string; // unique name
  stats: StatFilter[];
  gemLevel?: number; // minimum gem level
  quality?: number; // minimum quality
  corrupted?: boolean;
}

export interface Listing {
  amount: number;
  currency: string;
  account: string;
  indexed: string;
  ilvl?: number;
}

export interface TradeResult {
  total: number;
  listings: Listing[];
  url: string;
}

export async function searchTrade(q: TradeQuery, count = 10): Promise<TradeResult> {
  const league = encodeURIComponent(q.league);
  const body = {
    query: {
      status: { option: "available" },
      type: q.baseType,
      ...(q.name ? { name: q.name } : {}),
      filters: {
        ...(q.quality ? { type_filters: { filters: { quality: { min: q.quality } } } } : {}),
        ...(q.gemLevel || q.corrupted !== undefined
          ? {
              misc_filters: {
                filters: {
                  ...(q.gemLevel ? { gem_level: { min: q.gemLevel } } : {}),
                  ...(q.corrupted !== undefined ? { corrupted: { option: q.corrupted ? "true" : "false" } } : {}),
                },
              },
            }
          : {}),
      },
      stats: [
        {
          type: "and",
          filters: q.stats.map((s) => ({
            id: s.id,
            value: { ...(s.min !== undefined ? { min: s.min } : {}), ...(s.max !== undefined ? { max: s.max } : {}) },
          })),
        },
      ],
    },
    sort: { price: "asc" },
  };
  const search = await request(searchLimiter, `${BASE}/api/trade2/search/poe2/${league}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  const url = `${BASE}/trade2/search/poe2/${league}/${search.id}`;
  const ids: string[] = (search.result ?? []).slice(0, count);
  if (!ids.length) return { total: search.total ?? 0, listings: [], url };

  const fetched = await request(fetchLimiter, `${BASE}/api/trade2/fetch/${ids.join(",")}?query=${search.id}`);
  const listings: Listing[] = (fetched.result ?? [])
    .filter((r: any) => r?.listing?.price)
    .map((r: any) => ({
      amount: r.listing.price.amount,
      currency: r.listing.price.currency,
      account: r.listing.account?.name ?? "",
      indexed: r.listing.indexed,
      ilvl: r.item?.ilvl,
    }));
  return { total: search.total ?? listings.length, listings, url };
}
