// PoE2 item text starts with two "Label: value" lines ("Item Class: ...", "Rarity: ...")
// and has "--------" separators. Checked loosely so other game languages also match.
export function isItemText(text: string): boolean {
  return /^[^\r\n]+: [^\r\n]+\r?\n[^\r\n]+: [^\r\n]+\r?\n/.test(text) && text.includes("--------");
}
