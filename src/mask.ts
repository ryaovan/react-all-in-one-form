/**
 * Input masking.
 *
 * A mask is a pattern string. These characters are slots the user fills in:
 *
 *   9  a digit         0-9
 *   a  a letter        a-z, A-Z
 *   *  a letter or digit
 *
 * Every other character is a literal that is inserted for the user, e.g.
 * "(999) 999-9999" or "99/99/9999". Put a backslash before a slot character to
 * use it as a literal: "\\9" in JSON (one backslash in the actual string) is a literal "9".
 *
 * Rules (see mask.test.ts):
 * - Characters that don't fit the next slot are dropped.
 * - Literals are inserted only once a slot after them is filled,
 *   so "(999) 999-9999" with "123" gives "(123", not "(123) ".
 * - A typed character that equals the next literal is accepted as that literal
 *   (typing "(" or "-" yourself doesn't double it).
 * - Input beyond the last slot is dropped.
 */

export type MaskToken =
  | { kind: "slot"; slot: SlotChar; test: (ch: string) => boolean }
  | { kind: "literal"; char: string };

export type SlotChar = "9" | "a" | "*";

const SLOT_TESTS: Record<SlotChar, (ch: string) => boolean> = {
  "9": (ch) => /^[0-9]$/.test(ch),
  a: (ch) => /^[a-zA-Z]$/.test(ch),
  "*": (ch) => /^[a-zA-Z0-9]$/.test(ch),
};

const cache = new Map<string, MaskToken[]>();

/** Split a mask pattern into slot and literal tokens. Throws if it has no slots. */
export function parseMask(mask: string): MaskToken[] {
  const cached = cache.get(mask);
  if (cached) return cached;

  const tokens: MaskToken[] = [];
  const chars = Array.from(mask);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!;
    if (ch === "\\" && i + 1 < chars.length) {
      tokens.push({ kind: "literal", char: chars[++i]! });
    } else if (ch in SLOT_TESTS) {
      tokens.push({ kind: "slot", slot: ch as SlotChar, test: SLOT_TESTS[ch as SlotChar] });
    } else {
      tokens.push({ kind: "literal", char: ch });
    }
  }
  if (!tokens.some((t) => t.kind === "slot")) {
    throw new Error(`Mask "${mask}" has no slots (use 9, a or *)`);
  }
  cache.set(mask, tokens);
  return tokens;
}

/** True if `mask` is a usable pattern (has at least one slot). */
export function isValidMask(mask: string): boolean {
  try {
    parseMask(mask);
    return true;
  } catch {
    return false;
  }
}

/** Number of slots in the mask, i.e. the length of a complete raw value. */
export function getMaskLength(mask: string): number {
  return parseMask(mask).filter((t) => t.kind === "slot").length;
}

export interface MaskResult {
  /** What to show in the input, e.g. "(555) 12". */
  masked: string;
  /** Only the characters that filled slots, e.g. "55512". */
  raw: string;
  /** True when every slot is filled. */
  complete: boolean;
}

/** Format any input (typed, pasted, or a raw value) against a mask. */
export function applyMask(input: string, mask: string): MaskResult {
  const tokens = parseMask(mask);
  const chars = Array.from(input ?? "");
  let masked = "";
  let raw = "";
  let pending = ""; // literals waiting for the next slot to be filled
  let i = 0;
  let t = 0;

  while (t < tokens.length && i < chars.length) {
    const token = tokens[t]!;
    if (token.kind === "literal") {
      pending += token.char;
      if (chars[i] === token.char) i++; // user typed the literal themselves
      t++;
      continue;
    }
    const ch = chars[i++]!;
    if (token.test(ch)) {
      masked += pending + ch;
      raw += ch;
      pending = "";
      t++;
    }
  }

  const slotCount = tokens.filter((tk) => tk.kind === "slot").length;
  return { masked, raw, complete: raw.length === slotCount };
}

/** The formatted value for display. */
export function formatMask(input: string, mask: string): string {
  return applyMask(input, mask).masked;
}

/** Strip a value down to the characters that filled slots. */
export function unmask(value: string, mask: string): string {
  return applyMask(value, mask).raw;
}

/** True when `value` is exactly a fully filled-in mask, e.g. "(555) 123-4567". */
export function isMaskComplete(value: string, mask: string): boolean {
  const result = applyMask(value, mask);
  return result.complete && result.masked === value;
}

/** A placeholder showing the shape, e.g. "(___) ___-____". */
export function getMaskPlaceholder(mask: string, char = "_"): string {
  return parseMask(mask)
    .map((t) => (t.kind === "slot" ? char : t.char))
    .join("");
}

export interface MaskChange {
  value: string;
  raw: string;
  /** Where the caret should go in `value`. */
  caret: number;
}

/**
 * Handle an edit in a masked input, keeping the caret in a sensible place.
 *
 * @param prevValue the masked value before the edit
 * @param nextValue the input's value after the edit (unmasked mess is fine)
 * @param caret     the input's selectionStart after the edit
 */
export function maskInputChange(
  mask: string,
  prevValue: string,
  nextValue: string,
  caret: number,
): MaskChange {
  let result = applyMask(nextValue, mask);
  // How many slot characters sit before the caret: the caret goes after that many in the output.
  let slotsBefore = applyMask(nextValue.slice(0, caret), mask).raw.length;

  // Deleting only a literal (e.g. backspace over ") ") would change nothing and trap the caret,
  // so delete the slot character before it instead.
  const prev = applyMask(prevValue, mask);
  if (nextValue.length < prevValue.length && result.raw === prev.raw && slotsBefore > 0) {
    const raw = result.raw.slice(0, slotsBefore - 1) + result.raw.slice(slotsBefore);
    slotsBefore -= 1;
    result = applyMask(raw, mask);
  }

  return {
    value: result.masked,
    raw: result.raw,
    caret: caretAfterSlots(result.masked, mask, slotsBefore),
  };
}

/** Index in `masked` just after the nth filled slot (0 = start). */
function caretAfterSlots(masked: string, mask: string, n: number): number {
  if (n <= 0) return 0;
  const tokens = parseMask(mask);
  let filled = 0;
  let pos = 0;
  for (const token of tokens) {
    if (pos >= masked.length) break;
    pos += 1;
    if (token.kind === "slot" && ++filled === n) return pos;
  }
  return masked.length;
}
