// Rate limiter: a long-window count from the server must not block short-window requests.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Limiter } from "../main/trade";

const headers = (rules: string, state: string) =>
  new Headers({ "x-rate-limit-ip": rules, "x-rate-limit-ip-state": state });

test("server state for the 6-hour window doesn't block the 10-second window", () => {
  const l = new Limiter([{ max: 5, periodMs: 10_000 }]);
  l.update(headers("5:10:60,15:60:300,30:300:1800,600:21600:3600", "1:10:0,1:60:0,1:300:0,40:21600:0"));
  assert.equal(l.waitMs(), 0);
});

test("waits when the short window is full", () => {
  const l = new Limiter([{ max: 5, periodMs: 10_000 }]);
  l.update(headers("5:10:60", "5:10:0"));
  assert.ok(l.waitMs() > 9000);
});

test("lockout from the server blocks", () => {
  const l = new Limiter([{ max: 5, periodMs: 10_000 }]);
  l.update(headers("5:10:60", "6:10:60"));
  assert.ok(l.waitMs() > 50_000);
});
