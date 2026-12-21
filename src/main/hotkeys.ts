// Hotkeys. Ctrl+D (and Esc while the panel is open) are registered with Windows
// (Electron globalShortcut -> RegisterHotKey), which swallows the key: the game never
// sees the "D", so a WASD character doesn't walk. They are only registered while the
// game is the active window, so Ctrl+D keeps working normally in other programs.
import { globalShortcut, screen, type Rectangle } from "electron";
import { uIOhook, UiohookKey } from "uiohook-napi";
import { isGameFocused } from "./foreground";

interface Options {
  debug: boolean; // debug: hotkey works in any window
  /** Current price-check accelerator (from settings), e.g. "CommandOrControl+D". */
  hotkey: () => string;
  onPriceCheck: () => void;
  onClose: () => void;
  overlayBounds: () => Rectangle | null; // null when hidden
}

const CLOSE_KEY = "Escape";
const DEBOUNCE_MS = 400;

export function startHotkeys(opts: Options) {
  let lastCheck = 0;
  let registeredKey = opts.hotkey();

  const priceCheck = () => {
    const now = Date.now();
    if (now - lastCheck < DEBOUNCE_MS) return; // key auto-repeat
    lastCheck = now;
    // The game saw the key go down before Windows took it: send the key-up so it isn't held.
    const key = UiohookKey[registeredKey.split("+").pop() as keyof typeof UiohookKey];
    if (typeof key === "number") uIOhook.keyToggle(key, "up");
    opts.onPriceCheck();
  };

  const sync = () => {
    const active = opts.debug || isGameFocused();
    const panelOpen = opts.overlayBounds() !== null;
    const wanted = opts.hotkey();
    if (wanted !== registeredKey) {
      setRegistered(registeredKey, false, priceCheck); // hotkey changed in settings
      registeredKey = wanted;
    }
    setRegistered(registeredKey, active, priceCheck);
    setRegistered(CLOSE_KEY, active && panelOpen, opts.onClose);
  };
  setInterval(sync, 250);
  sync();

  // Clicking anywhere outside the panel closes it (uiohook reports physical pixels).
  uIOhook.on("mousedown", (e) => {
    const b = opts.overlayBounds();
    if (!b) return;
    const p = process.platform === "win32" ? screen.screenToDipPoint({ x: e.x, y: e.y }) : { x: e.x, y: e.y };
    const inside = p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
    if (!inside) opts.onClose();
  });
  uIOhook.start();
}

function setRegistered(accel: string, on: boolean, fn: () => void) {
  const is = globalShortcut.isRegistered(accel);
  if (on && !is) {
    if (!globalShortcut.register(accel, fn)) console.warn(`[hotkeys] could not register ${accel} (used by another program?)`);
  } else if (!on && is) {
    globalShortcut.unregister(accel);
  }
}

export function stopHotkeys() {
  globalShortcut.unregisterAll();
  uIOhook.stop();
}
