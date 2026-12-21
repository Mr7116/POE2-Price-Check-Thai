// Reads the title of the window in the foreground (Windows only), so the hotkey
// only acts while Path of Exile 2 is the active window.
import koffi from "koffi";

const GAME_TITLE = "Path of Exile 2";

type Win32 = {
  GetForegroundWindow: () => unknown;
  GetWindowTextW: (hwnd: unknown, buf: Buffer, max: number) => number;
};

let win32: Win32 | null = null;

function load(): Win32 | null {
  if (win32 || process.platform !== "win32") return win32;
  const user32 = koffi.load("user32.dll");
  const HANDLE = koffi.pointer("HANDLE", koffi.opaque());
  koffi.alias("HWND", HANDLE);
  win32 = {
    GetForegroundWindow: user32.func("HWND __stdcall GetForegroundWindow()"),
    GetWindowTextW: user32.func(
      "int __stdcall GetWindowTextW(HWND hWnd, _Out_ uint16_t *lpString, int nMaxCount)",
    ),
  };
  return win32;
}

export function foregroundTitle(): string {
  const api = load();
  if (!api) return "";
  const hwnd = api.GetForegroundWindow();
  if (!hwnd) return "";
  const buf = Buffer.alloc(512 * 2);
  const len = api.GetWindowTextW(hwnd, buf, 512);
  return buf.toString("utf16le", 0, len * 2);
}

export function isGameFocused(): boolean {
  return foregroundTitle() === GAME_TITLE;
}
