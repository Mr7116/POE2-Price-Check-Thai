// Settings page: every change is saved right away.
const $ = (id) => document.getElementById(id);
const LABELS = {
  "CommandOrControl+D": "Ctrl + D",
  "CommandOrControl+Shift+D": "Ctrl + Shift + D",
  "Alt+D": "Alt + D",
  "CommandOrControl+Q": "Ctrl + Q",
  F5: "F5",
};

function option(value, text, selected) {
  const o = document.createElement("option");
  o.value = value;
  o.textContent = text;
  o.selected = selected;
  return o;
}

let statusTimer;
async function save(patch) {
  await window.settingsApi.save(patch);
  $("status").textContent = "บันทึกแล้ว ✓";
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => ($("status").textContent = ""), 1500);
}

async function init() {
  const { settings, hotkeys, leagues, version } = await window.settingsApi.get();
  $("version").textContent = `v${version}`;

  const league = $("league");
  const names = leagues.map((l) => l.name);
  if (!names.includes(settings.league)) leagues.unshift({ name: settings.league, hardcore: false });
  for (const l of leagues) league.append(option(l.name, l.name + (l.hardcore ? " (HC)" : ""), l.name === settings.league));
  $("league-note").textContent = leagues.length > 1 ? "ราคาจาก poe.ninja และเว็บเทรดของลีกนี้" : "โหลดรายชื่อลีกไม่ได้ (ออฟไลน์?)";
  league.addEventListener("change", () => save({ league: league.value }));

  const hotkey = $("hotkey");
  for (const h of hotkeys) hotkey.append(option(h, LABELS[h] || h, h === settings.hotkey));
  hotkey.addEventListener("change", () => save({ hotkey: hotkey.value }));

  const login = $("login");
  login.checked = settings.openAtLogin;
  login.addEventListener("change", () => save({ openAtLogin: login.checked }));

  $("done").addEventListener("click", () => window.settingsApi.close());
}
init();
