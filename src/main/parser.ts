// Turns the text PoE2 puts on the clipboard (Ctrl+C on an item) into structured data.
// Works with the English and Thai game clients: the header lines are read by position,
// and the few labels we need are listed in both languages.

export type Rarity = "normal" | "magic" | "rare" | "unique" | "currency" | "gem" | "other";

export interface ParsedItem {
  itemClass: string;
  rarity: Rarity;
  rarityText: string;
  /** Unique/rare name, or the base type for everything else. */
  name: string;
  /** Base type (second name line for rares/uniques, otherwise same as name). */
  baseType: string;
  stackSize?: { current: number; max: number };
  itemLevel?: number;
  /** Gem level ("Level: 20"), also on uncut gems. */
  gemLevel?: number;
  quality?: number;
  unidentified: boolean;
  corrupted: boolean;
  fractured: boolean;
  raw: string;
}

const RARITY_WORDS: Record<string, Rarity> = {
  normal: "normal", magic: "magic", rare: "rare", unique: "unique", currency: "currency", gem: "gem",
  // Thai client (confirmed in game: เมจิก, แรร์, เงินตรา)
  "ปกติ": "normal", "เมจิก": "magic", "แรร์": "rare", "ยูนิค": "unique", "เงินตรา": "currency", "เจม": "gem", "หิน": "gem",
};

const LABELS = {
  stackSize: ["Stack Size", "ขนาดกอง"],
  itemLevel: ["Item Level", "เลเวลไอเทม"],
  gemLevel: ["Level", "เลเวล"],
  quality: ["Quality", "ค่าคุณภาพ"],
};
const FLAGS = {
  unidentified: ["Unidentified", "ยังไม่ได้ตรวจสอบ"],
  corrupted: ["Corrupted", "คอร์รัปต์", "ถูกคอร์รัปต์"],
  fractured: ["Fractured Item", "ไอเทมแตกร้าว"],
};

const SEPARATOR = "--------";

function valueAfterLabel(line: string): string {
  const i = line.indexOf(": ");
  return i === -1 ? line.trim() : line.slice(i + 2).trim();
}

function findLabel(lines: string[], labels: string[]): string | undefined {
  for (const line of lines) {
    for (const label of labels) {
      if (line.startsWith(label + ": ")) return valueAfterLabel(line);
    }
  }
  return undefined;
}

function toNumber(s: string): number {
  return Number(s.replace(/[,\s]/g, ""));
}

export function parseItem(raw: string): ParsedItem | null {
  const lines = raw.replace(/\r/g, "").split("\n").map((l) => l.trimEnd());
  const sepIndex = lines.indexOf(SEPARATOR);
  const header = (sepIndex === -1 ? lines : lines.slice(0, sepIndex)).filter(Boolean);
  if (header.length < 3) return null;

  const itemClass = valueAfterLabel(header[0]);
  const rarityText = valueAfterLabel(header[1]);
  const rarity = RARITY_WORDS[rarityText.toLowerCase()] ?? RARITY_WORDS[rarityText.toLowerCase().split(" ")[0]] ?? "other";
  const names = header.slice(2);
  const name = names[0];
  const baseType = names[1] ?? names[0];

  const body = lines.slice(sepIndex === -1 ? lines.length : sepIndex + 1);
  const trimmed = body.map((l) => l.trim());

  let stackSize: ParsedItem["stackSize"];
  const stackText = findLabel(body, LABELS.stackSize);
  if (stackText) {
    const m = stackText.match(/^([\d,]+)\s*\/\s*([\d,]+)/);
    if (m) stackSize = { current: toNumber(m[1]), max: toNumber(m[2]) };
  }

  const ilvlText = findLabel(body, LABELS.itemLevel);
  const itemLevel = ilvlText ? toNumber(ilvlText) : undefined;

  const gemText = findLabel(body, LABELS.gemLevel);
  const gemLevel = gemText ? toNumber(gemText.split(" ")[0]) : undefined;
  const qualityText = findLabel(body, LABELS.quality);
  const quality = qualityText ? toNumber(qualityText.replace(/[+%]/g, " ").trim().split(" ")[0]) : undefined;

  const has = (words: string[]) => trimmed.some((l) => words.includes(l));

  return {
    itemClass,
    rarity,
    rarityText,
    name,
    baseType,
    stackSize,
    itemLevel: Number.isFinite(itemLevel) ? itemLevel : undefined,
    gemLevel: Number.isFinite(gemLevel) ? gemLevel : undefined,
    quality: Number.isFinite(quality) ? quality : undefined,
    unidentified: has(FLAGS.unidentified),
    corrupted: has(FLAGS.corrupted),
    fractured: has(FLAGS.fractured),
    raw,
  };
}
