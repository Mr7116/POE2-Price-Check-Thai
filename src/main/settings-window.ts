// The settings page (opened from the tray icon).
import { BrowserWindow, ipcMain, app } from "electron";
import path from "node:path";
import { getSettings, saveSettings, HOTKEYS, type Settings } from "./settings";
import { listLeagues } from "./ninja";

let win: BrowserWindow | null = null;

export function initSettingsIpc() {
  ipcMain.handle("settings:get", async () => {
    const leagues = await listLeagues().catch(() => []);
    return { settings: getSettings(), hotkeys: HOTKEYS, leagues, version: app.getVersion() };
  });
  ipcMain.handle("settings:save", (_e, patch: Partial<Settings>) => saveSettings(patch));
  ipcMain.on("settings:close", () => win?.close());
}

export function openSettings() {
  if (win) {
    win.show();
    win.focus();
    return;
  }
  win = new BrowserWindow({
    width: 480,
    height: 560,
    resizable: false,
    title: "PoE2 Price Check - ตั้งค่า",
    icon: path.join(__dirname, "..", "..", "assets", "icon.png"),
    autoHideMenuBar: true,
    backgroundColor: "#16130f",
    webPreferences: {
      preload: path.join(__dirname, "..", "preload-settings.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, "..", "..", "renderer", "settings.html"));
  win.on("closed", () => (win = null));
}
