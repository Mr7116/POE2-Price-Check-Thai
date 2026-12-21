// Entry point: listens for the price-check hotkey (Ctrl+D by default) while PoE2 is focused, copies the item under
// the mouse and shows it in the overlay window.
import { app, ipcMain, shell } from "electron";
import { copyItemUnderCursor } from "./capture";
import { foregroundTitle, isGameFocused } from "./foreground";
import { getPrices } from "./ninja";
import { hideOverlay, initOverlay, overlayBounds, sendPrice, showItem } from "./overlay";
import { startHotkeys, stopHotkeys } from "./hotkeys";
import { getGameData } from "./gamedata";
import { priceItem, tradeSearch, type TradeSearchRequest } from "./pricing";
import path from "node:path";
import { getSettings, onSettingsChange, firstRun } from "./settings";
import { initSettingsIpc, openSettings } from "./settings-window";
import { initTray, trayNotice } from "./tray";

// POE2PC_DEBUG=1 logs every check. POE2PC_ANY_WINDOW=1 lets Ctrl+D work outside the game
// (e.g. Notepad with pasted item text) - it then takes over Ctrl+D everywhere.
const DEBUG = process.env.POE2PC_DEBUG === "1";
const ANY_WINDOW = process.env.POE2PC_ANY_WINDOW === "1";
const cacheDir = () => path.join(app.getPath("userData"), "gamedata");

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

async function onPriceCheck() {
  if (!ANY_WINDOW && !isGameFocused()) return;
  const text = await copyItemUnderCursor();
  if (DEBUG) console.log(`[check] window="${foregroundTitle()}" item=${text ? `\n${text}\n[end]` : "none"}`);
  if (!text) return;
  showItem(text); // open right away, the price follows
  const result = await priceItem(text, getSettings().league, cacheDir());
  if (DEBUG) console.log(`[price] ${result.status}${result.entry ? ` ${result.entry.divine} div` : ""}${result.error ? ` ${result.error}` : ""}`);
  sendPrice(result);
}

app.whenReady().then(() => {
  initOverlay();
  // Download prices in the background so the first check is instant.
  const settings = getSettings();
  app.setLoginItemSettings({ openAtLogin: settings.openAtLogin });
  getPrices(settings.league).catch((err) => console.warn("[ninja] initial load failed:", err.message));
  getGameData(cacheDir()).catch((err) => console.warn("[gamedata] initial load failed:", err.message));
  ipcMain.on("open-url", (_e, url: string) => {
    const allowed = ["https://poe.ninja/", "https://www.pathofexile.com/trade2/"];
    if (typeof url === "string" && allowed.some((p) => url.startsWith(p))) shell.openExternal(url);
  });
  ipcMain.handle("trade:search", async (_e, req: TradeSearchRequest) => {
    const res = await tradeSearch(req);
    if (DEBUG) console.log(`[trade] ${req.baseType} stats=${req.stats.length} -> ${res.error ?? res.total + " results"}`);
    return res;
  });

  startHotkeys({
    debug: ANY_WINDOW,
    hotkey: () => getSettings().hotkey,
    onPriceCheck: () => onPriceCheck().catch((err) => console.error("price check failed", err)),
    onClose: () => hideOverlay(),
    overlayBounds,
  });

  ipcMain.on("overlay:close", () => hideOverlay());

  initSettingsIpc();
  const keyName = (k: string) => k.replace("CommandOrControl", "Ctrl").replace(/\+/g, " + ");
  initTray({
    openSettings,
    status: () => `ลีก ${getSettings().league} · ${keyName(getSettings().hotkey)}`,
  });
  onSettingsChange((s, old) => {
    if (s.league !== old.league) getPrices(s.league).catch(() => {}); // preload the new league
    if (s.openAtLogin !== old.openAtLogin) app.setLoginItemSettings({ openAtLogin: s.openAtLogin });
  });
  if (firstRun) openSettings();
  else trayNotice("PoE2 Price Check ทำงานอยู่", `ชี้ไอเทมในเกมแล้วกด ${keyName(settings.hotkey)}`);

  console.log(`PoE2 price check running. Hover an item in game and press ${getSettings().hotkey}.${ANY_WINDOW ? " (any window)" : ""}`);
});

// Keep running in the background when the overlay is hidden.
app.on("window-all-closed", () => {});

app.on("will-quit", () => stopHotkeys());
// Starting the app again while it runs opens the settings page.
app.on("second-instance", () => openSettings());
