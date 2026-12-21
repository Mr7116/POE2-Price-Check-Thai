// Copies the item under the mouse: sends Ctrl+C to the game, waits for the
// item text to land on the clipboard, then puts back what was there before.
import { clipboard } from "electron";
import { uIOhook, UiohookKey } from "uiohook-napi";
import { isItemText } from "./capture-text";
export { isItemText };

const POLL_MS = 40;
const TIMEOUT_MS = 600;


let busy = false;

export async function copyItemUnderCursor(): Promise<string | null> {
  if (busy) return null;
  busy = true;
  const before = await clipboard.readText().catch(() => "");
  try {
    await clipboard.writeText("");
    // Ctrl is usually still held from Ctrl+D; keyTap presses it again anyway.
    uIOhook.keyTap(UiohookKey.C, [UiohookKey.Ctrl]);

    const started = Date.now();
    while (Date.now() - started < TIMEOUT_MS) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      const text = await clipboard.readText().catch(() => "");
      if (text && isItemText(text)) return text;
    }
    return null;
  } finally {
    // Restore the user's clipboard (unless it held an item, no point keeping that).
    if (!isItemText(before)) await clipboard.writeText(before).catch(() => {});
    busy = false;
  }
}
