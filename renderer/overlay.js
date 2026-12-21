// Overlay UI: shows the copied item right away, then its price when the main process sends it.
const $ = (id) => document.getElementById(id);

// Rarity label -> CSS class (English and Thai client).
const RARITY = {
  normal: "normal", magic: "magic", rare: "rare", unique: "unique", currency: "currency", gem: "gem",
  "ปกติ": "normal", "เมจิก": "magic", "แรร์": "rare", "ยูนิค": "unique", "เงินตรา": "currency", "หิน": "gem", "เจม": "gem",
};
function rarityClass(label) {
  const key = label.trim().toLowerCase();
  return RARITY[key] || RARITY[key.split(" ")[0]] || "other";
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function fmt(n) {
  if (!isFinite(n)) return "-";
  const abs = Math.abs(n);
  const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : abs >= 1 ? 2 : abs >= 0.01 ? 3 : 4;
  return n.toLocaleString("en-US", { maximumFractionDigits: digits });
}

// Show big values in Divine, small ones in Exalted (the other one underneath).
function money(divine, exPerDiv) {
  const ex = divine * exPerDiv;
  if (divine >= 1) return { main: `${fmt(divine)} div`, alt: `≈ ${fmt(ex)} ex` };
  return { main: `${fmt(ex)} ex`, alt: `≈ ${fmt(divine)} div` };
}

let currentText = "";

function showItem(text) {
  currentText = text;
  const lines = text.split(/\r?\n/);
  const header = [];
  for (const line of lines) {
    if (line.startsWith("--------")) break;
    if (line) header.push(line);
  }
  const itemClass = (header[0] || "").replace(/^[^:]+:\s*/, "");
  const rarity = (header[1] || "").replace(/^[^:]+:\s*/, "");
  const names = header.slice(2);

  $("name").textContent = names[0] || "(ไม่ทราบชื่อ)";
  $("sub").textContent = [names[1], itemClass, rarity].filter(Boolean).join(" · ");
  document.body.className = "rarity-" + rarityClass(rarity);
  $("icon").hidden = true;
  $("raw").textContent = text;
  $("raw-box").open = false;
  $("price").replaceChildren(el("div", "loading", "กำลังหาราคา..."));
  $("footer").replaceChildren();
  document.querySelector(".body").scrollTop = 0;
}

function showMessage(title, detail) {
  const box = el("div", "message");
  box.append(el("div", "msg-title", title));
  if (detail) box.append(el("div", "msg-detail", detail));
  $("price").replaceChildren(box);
}

function showPrice(r) {
  if (!r || !r.item || r.item.raw !== currentText) return; // result for an older check

  if (r.status === "rare") {
    renderRare(r);
    return; // the rare view manages its own footer
  } else if (r.status === "trade") {
    renderTradeOnly(r);
    return;
  } else if (r.status === "unidentified") {
    showMessage("ยูนิคที่ยังไม่ได้ตรวจสอบ", "ตรวจสอบไอเทมก่อนเพื่อดูว่าเป็นยูนิคตัวไหน แล้วกด Ctrl+D อีกครั้ง");
  } else if (r.status === "not-found") {
    showMessage("ไม่พบราคาใน poe.ninja", "ไอเทมนี้อาจไม่มีการซื้อขายมากพอ หรือยังไม่รองรับประเภทนี้");
  } else if (r.status === "error") {
    showMessage("เกิดข้อผิดพลาด", r.error);
  } else if (r.status === "ok") {
    renderPrice(r);
  }

  const parts = [`ลีก ${r.league}`];
  if (r.fetchedAt) parts.push(`ราคาเมื่อ ${new Date(r.fetchedAt).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}`);
  const footer = [el("span", "", parts.join(" · "))];
  if (r.entry) {
    const link = el("button", "link", "เปิดใน poe.ninja ↗");
    link.addEventListener("click", () => window.poe2pc.openUrl(r.entry.url));
    footer.push(link);
  }
  $("footer").replaceChildren(...footer);
}

function renderPrice(r) {
  const { entry, item, exaltedPerDivine: rate } = r;
  if (entry.image) {
    $("icon").src = entry.image;
    $("icon").hidden = false;
  }

  const box = el("div", "price");
  const each = money(entry.divine, rate);
  const row = el("div", "row");
  const label = el("div", "label", item.stackSize ? "ราคาต่อชิ้น" : "ราคา");
  const value = el("div", "value");
  value.append(el("div", "main", each.main), el("div", "alt", each.alt));
  row.append(label, value);
  box.append(row);

  if (item.stackSize && item.stackSize.current > 1) {
    const total = money(entry.divine * item.stackSize.current, rate);
    const trow = el("div", "row total");
    const tval = el("div", "value");
    tval.append(el("div", "main", total.main), el("div", "alt", total.alt));
    trow.append(el("div", "label", `ทั้งกอง (${item.stackSize.current} ชิ้น)`), tval);
    box.append(trow);
  }

  const stats = el("div", "stats");
  if (entry.change7d !== null && entry.change7d !== undefined) {
    const c = entry.change7d;
    stats.append(el("span", c > 0 ? "up" : c < 0 ? "down" : "", `7 วัน ${c > 0 ? "▲" : c < 0 ? "▼" : ""} ${fmt(Math.abs(c))}%`));
  }
  if (entry.listings !== undefined) stats.append(el("span", "", `ประกาศขาย ${entry.listings} รายการ`));
  stats.append(el("span", "", `1 div = ${fmt(rate)} ex`));
  box.append(stats);

  if (entry.corrupted !== undefined && entry.corrupted !== item.corrupted) {
    box.append(el("div", "note", item.corrupted
      ? "ไม่มีราคาของที่ corrupt แล้ว ราคานี้เป็นของที่ยังไม่ corrupt"
      : "ราคานี้เป็นของที่ corrupt แล้ว"));
  }
  if (entry.listings !== undefined && entry.listings < 10) {
    box.append(el("div", "note", "มีคนขายน้อย ราคาอาจไม่แม่น"));
  }

  $("price").replaceChildren(box);
}

// ---------- rares: pick mods, search the trade site ----------

// Mods that rarely change the price: unticked by default.
const LOW_VALUE = [/Attribute Requirements/i, /per enemy killed/i, /per Enemy Hit/i, /Light Radius/i, /Stun Threshold/i, /Accuracy/i, /Thorns/i, /Mana Regeneration/i, /Life Regeneration/i, /Flask/i, /Charm/i];

let rareState = null; // { league, baseType, rows: [{ stat, checked, min }] }
let searchSeq = 0;

function defaultMin(v) {
  if (v === null || v === undefined) return undefined;
  const x = v * 0.8; // 80% of the item's roll
  return Math.abs(x) >= 10 ? Math.trunc(x) : Math.round(x * 10) / 10;
}

function fillText(text, value) {
  if (value === null || value === undefined) return text;
  const shown = fmt(value);
  if ((text.match(/#/g) || []).length > 1) return `${text} (เฉลี่ย ${shown})`;
  // "# to maximum Life" -> "+9 to maximum Life" (the game shows the plus sign too)
  const plus = value > 0 && /^#%? to /.test(text) ? "+" : "";
  return text.replace("#", plus + shown);
}

function currencyLabel(c) {
  return { exalted: "ex", divine: "div", chaos: "c" }[c] || c;
}

function ago(iso) {
  const min = Math.max(0, (Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 60) return `${Math.round(min)} นาที`;
  if (min < 60 * 24) return `${Math.round(min / 60)} ชม.`;
  return `${Math.round(min / 1440)} วัน`;
}

function renderRare(r) {
  const mods = r.mods || [];
  const rows = [];
  for (const mod of mods) {
    if (!mod.stats.length) {
      rows.push({ mod, stat: null, checked: false });
      continue;
    }
    mod.stats.forEach((stat, i) => {
      const lowValue = LOW_VALUE.some((re) => re.test(stat.text));
      rows.push({
        mod,
        stat,
        first: i === 0,
        checked: mod.kind === "explicit" && stat.value !== null && !lowValue,
        min: defaultMin(stat.value),
      });
    });
  }
  rareState = { league: r.league, baseType: r.item.baseType, rows, rate: r.exaltedPerDivine };

  const box = el("div", "rare");
  const list = el("div", "mods");
  for (const row of rows) list.append(modRow(row));
  if (!rows.length) list.append(el("div", "msg-detail", r.item.unidentified ? "ยังไม่ได้ตรวจสอบ: ค้นด้วย base อย่างเดียว" : "ไม่มีม็อด"));

  const actions = el("div", "actions");
  const btn = el("button", "search", "ค้นหาราคา");
  btn.id = "search-btn";
  btn.addEventListener("click", runSearch);
  actions.append(btn, el("span", "hint-small", "ค่าต่ำสุดเริ่มที่ 80% ของค่าบนไอเทม"));

  const results = el("div", "results");
  results.id = "results";
  box.append(list, actions, results);
  $("price").replaceChildren(box);
  $("footer").replaceChildren(el("span", "", `ลีก ${r.league} · ราคาจากเว็บเทรด`));
  runSearch();
}

// Gems and uniques poe.ninja doesn't list: search the trade site by name (no mods to pick).
function renderTradeOnly(r) {
  const q = r.query;
  rareState = { league: r.league, baseType: q.baseType, rows: [], rate: r.exaltedPerDivine, query: q };

  const box = el("div", "rare");
  const what = el("div", "message");
  const title = q.name ? `${q.name} (${q.baseType})` : q.baseType;
  what.append(el("div", "msg-title", `ค้นในเว็บเทรด: ${title}`));
  const conds = [];
  if (q.gemLevel) conds.push(`เลเวล ${q.gemLevel}+`);
  if (q.quality) conds.push(`คุณภาพ ${q.quality}%+`);
  if (q.corrupted !== undefined) conds.push(q.corrupted ? "corrupt" : "ไม่ corrupt");
  const why = q.gemLevel !== undefined || r.item.rarity === "gem" ? "poe.ninja ไม่มีราคาเจมชนิดนี้" : "poe.ninja ไม่มีราคายูนิคตัวนี้";
  what.append(el("div", "msg-detail", [conds.join(" · "), why].filter(Boolean).join(" — ")));
  if (r.englishName) what.append(el("div", "msg-detail", `ชื่อในเกม: ${r.item.name}`));

  const actions = el("div", "actions");
  const btn = el("button", "search", "ค้นหาอีกครั้ง");
  btn.id = "search-btn";
  btn.addEventListener("click", runSearch);
  actions.append(btn);

  const results = el("div", "results");
  results.id = "results";
  box.append(what, actions, results);
  $("price").replaceChildren(box);
  $("footer").replaceChildren(el("span", "", `ลีก ${r.league} · ราคาจากเว็บเทรด`));
  runSearch();
}

function modRow(row) {
  const wrap = el("label", "mod" + (row.mod.kind === "implicit" ? " implicit" : "") + (row.stat ? "" : " unmatched"));
  const cb = document.createElement("input");
  cb.type = "checkbox";
  cb.checked = row.checked;
  cb.disabled = !row.stat;
  cb.addEventListener("change", () => (row.checked = cb.checked));

  const text = el("div", "mod-text");
  if (row.stat) {
    const tags = [];
    if (row.mod.kind === "implicit") tags.push("แฝง");
    if (row.mod.fractured) tags.push("แตกร้าว");
    if (row.mod.crafted) tags.push("คราฟท์");
    const main = el("div", "mod-en", fillText(row.stat.text, row.stat.value));
    for (const t of tags) main.append(el("span", "tag", t));
    text.append(main);
    if (row.first) text.append(el("div", "mod-th", row.mod.lines.join(" / ")));
  } else {
    text.append(el("div", "mod-th", row.mod.lines.join(" / ")));
    text.append(el("div", "mod-warn", "จับคู่ม็อดนี้ไม่ได้ (ไม่นำไปค้นหา)"));
  }

  wrap.append(cb, text);
  if (row.stat && row.stat.value !== null) {
    const input = document.createElement("input");
    input.type = "number";
    input.step = "any";
    input.className = "min";
    input.value = row.min ?? "";
    input.title = row.stat.value < 0 ? "ค่าสูงสุด (ม็อดค่าติดลบ)" : "ค่าต่ำสุด";
    input.addEventListener("input", () => {
      row.min = input.value === "" ? undefined : Number(input.value);
      if (!cb.checked) {
        cb.checked = true;
        row.checked = true;
      }
    });
    wrap.append(input);
  }
  return wrap;
}

async function runSearch() {
  if (!rareState) return;
  const seq = ++searchSeq;
  const stats = rareState.rows
    .filter((r) => r.checked && r.stat)
    .map((r) => {
      if (r.min === undefined) return { id: r.stat.tradeId };
      // Negative mods (e.g. "reduced") are stored as negative values: "at least 80%" means a maximum.
      return r.stat.value < 0 ? { id: r.stat.tradeId, max: r.min } : { id: r.stat.tradeId, min: r.min };
    });
  const btn = $("search-btn");
  btn.disabled = true;
  $("results").replaceChildren(el("div", "loading", "กำลังค้นหาในเว็บเทรด..."));

  const res = await window.poe2pc.searchTrade({ ...(rareState.query || {}), league: rareState.league, baseType: rareState.baseType, stats });
  if (seq !== searchSeq) return;
  btn.disabled = false;
  renderResults(res);
}

function renderResults(res) {
  const out = $("results");
  if (res.error) {
    const msg = el("div", "message");
    msg.append(el("div", "msg-title", res.error));
    if (res.waitSeconds) msg.append(el("div", "msg-detail", `ลองใหม่ในอีก ${res.waitSeconds} วินาที`));
    out.replaceChildren(msg);
    return;
  }
  const rate = res.exaltedPerDivine || rareState.rate;
  const head = el("div", "res-head");
  head.append(el("span", "", `พบ ${res.total.toLocaleString()} ชิ้น`));
  const link = el("button", "link", "เปิดในเว็บเทรด ↗");
  link.addEventListener("click", () => window.poe2pc.openUrl(res.url));
  head.append(link);

  if (!res.listings.length) {
    out.replaceChildren(head, el("div", "msg-detail pad", "ไม่พบของที่ตรงเงื่อนไข ลองเอาติ๊กบางม็อดออก หรือลดค่าต่ำสุด แล้วกดค้นหาอีกครั้ง"));
    return;
  }

  const priced = res.listings.filter((l) => l.divine !== null).map((l) => l.divine).sort((a, b) => a - b);
  const summary = el("div", "row");
  if (priced.length) {
    const low = money(priced[0], rate);
    const mid = money(priced[Math.floor((priced.length - 1) / 2)], rate);
    const v = el("div", "value");
    v.append(el("div", "main", low.main), el("div", "alt", `กลาง ${res.listings.length} อันดับแรก: ${mid.main}`));
    summary.append(el("div", "label", "ถูกสุด"), v);
  }

  const table = el("div", "listings");
  for (const l of res.listings) {
    const line = el("div", "listing");
    line.append(
      el("span", "amt", `${fmt(l.amount)} ${currencyLabel(l.currency)}`),
      el("span", "conv", l.divine !== null && l.currency !== "exalted" ? `≈ ${money(l.divine, rate).main}` : ""),
      el("span", "ilvl", l.ilvl ? `ilvl ${l.ilvl}` : ""),
      el("span", "age", ago(l.indexed)),
    );
    table.append(line);
  }
  out.replaceChildren(head, summary, table);
}

window.poe2pc.onItem(showItem);
window.poe2pc.onPrice(showPrice);
$("close").addEventListener("click", () => window.poe2pc.close());
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") window.poe2pc.close();
});

