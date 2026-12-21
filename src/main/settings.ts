// User settings, saved as JSON in the app's data folder (%APPDATA%/poe2-price/settings.json).
import { app } from "electron";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

export interface Settings {
  league: string;
  /** Electron accelerator for the price check, one of HOTKEYS. */
  hotkey: string;
  openAtLogin: boolean;
}

export const HOTKEYS = ["CommandOrControl+D", "CommandOrControl+Shift+D", "Alt+D", "CommandOrControl+Q", "F5"];

const DEFAULTS: Settings = {
  league: process.env.POE2PC_LEAGUE || "Conquerors of Wraeclast",
  hotkey: HOTKEYS[0],
  openAtLogin: false,
};

const file = () => path.join(app.getPath("userData"), "settings.json");
let current: Settings | null = null;
const listeners: ((s: Settings, old: Settings) => void)[] = [];

/** True the first time the app runs (no settings file yet). */
export let firstRun = false;

export function getSettings(): Settings {
  if (!current) {
    try {
      current = { ...DEFAULTS, ...JSON.parse(readFileSync(file(), "utf8")) };
    } catch {
      firstRun = true;
      current = { ...DEFAULTS };
    }
    if (!HOTKEYS.includes(current!.hotkey)) current!.hotkey = DEFAULTS.hotkey;
  }
  return current!;
}

export function saveSettings(patch: Partial<Settings>): Settings {
  const old = getSettings();
  const next: Settings = { ...old, ...clean(patch) };
  current = next;
  mkdirSync(path.dirname(file()), { recursive: true });
  writeFileSync(file(), JSON.stringify(next, null, 2));
  for (const l of listeners) l(next, old);
  return next;
}

export function onSettingsChange(fn: (s: Settings, old: Settings) => void) {
  listeners.push(fn);
}

// Only accept known fields with the right types (the values come from the settings page).
function clean(p: Partial<Settings>): Partial<Settings> {
  const out: Partial<Settings> = {};
  if (typeof p.league === "string" && p.league.trim()) out.league = p.league.trim();
  if (typeof p.hotkey === "string" && HOTKEYS.includes(p.hotkey)) out.hotkey = p.hotkey;
  if (typeof p.openAtLogin === "boolean") out.openAtLogin = p.openAtLogin;
  return out;
}
