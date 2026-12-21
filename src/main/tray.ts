// Tray icon: the app has no main window, so this is how you reach settings or quit.
import { Tray, Menu, nativeImage, app } from "electron";
import path from "node:path";

let tray: Tray | null = null;

export function initTray(opts: { openSettings: () => void; status: () => string }) {
  const icon = nativeImage.createFromPath(path.join(__dirname, "..", "..", "assets", "icon.png")).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip("PoE2 Price Check");
  const menu = () =>
    Menu.buildFromTemplate([
      { label: opts.status(), enabled: false },
      { type: "separator" },
      { label: "ตั้งค่า...", click: opts.openSettings },
      { label: "ออก", click: () => app.quit() },
    ]);
  tray.on("click", opts.openSettings);
  // Rebuild so the status line (league, hotkey) is current.
  tray.on("right-click", () => tray?.popUpContextMenu(menu()));
}

export function trayNotice(title: string, content: string) {
  tray?.displayBalloon({ title, content, iconType: "info" });
}
