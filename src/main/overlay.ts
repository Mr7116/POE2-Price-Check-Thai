// The price-check panel. Like Exiled Exchange 2 it is docked full height next to the game's
// side panel: item in the inventory (right half) -> panel left of the inventory;
// item in the stash (left half) -> panel right of the stash. It never steals focus from the game.
import { BrowserWindow, screen, type Rectangle } from "electron";
import path from "node:path";

const WIDTH = 460;
// The game's inventory/stash panel is 370px wide at 800x600 and scales with height.
const SIDEBAR_RATIO = 370 / 600;

let win: BrowserWindow | null = null;

function create(): BrowserWindow {
  const w = new BrowserWindow({
    width: WIDTH,
    height: 600,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: true,
    webPreferences: {
      preload: path.join(__dirname, "..", "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  w.setAlwaysOnTop(true, "screen-saver");
  w.loadFile(path.join(__dirname, "..", "..", "renderer", "overlay.html"));
  w.on("closed", () => (win = null));
  return w;
}

export function initOverlay() {
  win = create();
}

/** Where the panel goes for a check at `cursor`, on the display the game is on (borderless fullscreen). */
export function dockedBounds(cursor: { x: number; y: number }, display: Rectangle): Rectangle {
  const sidebar = Math.round(display.height * SIDEBAR_RATIO);
  const inInventory = cursor.x > display.x + display.width / 2;
  const x = inInventory ? display.x + display.width - sidebar - WIDTH : display.x + sidebar;
  return { x, y: display.y, width: WIDTH, height: display.height };
}

export function showItem(itemText: string) {
  if (!win) win = create();
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor).bounds;
  win.setBounds(dockedBounds(cursor, display));
  win.webContents.send("item", itemText);
  win.showInactive(); // don't steal focus from the game
}

export function sendPrice(result: unknown) {
  win?.webContents.send("price", result);
}

export function hideOverlay() {
  if (win && win.isVisible()) win.hide();
}

export function overlayBounds(): Rectangle | null {
  return win && win.isVisible() ? win.getBounds() : null;
}
