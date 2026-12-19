import { describe, expect, it } from "vitest";
import {
  applyMask,
  formatMask,
  getMaskLength,
  getMaskPlaceholder,
  isMaskComplete,
  isValidMask,
  maskInputChange,
  parseMask,
  unmask,
} from "./mask";

const PHONE = "(999) 999-9999";
const DATE = "99/99/9999";

describe("parseMask", () => {
  it("treats 9, a, * as slots and everything else as literals", () => {
    expect(parseMask("9a*-").map((t) => (t.kind === "slot" ? t.slot : `lit:${t.char}`))).toEqual([
      "9",
      "a",
      "*",
      "lit:-",
    ]);
  });

  it("escapes slot characters with a backslash", () => {
    const tokens = parseMask("\\9\\a-99");
    expect(tokens.slice(0, 2)).toEqual([
      { kind: "literal", char: "9" },
      { kind: "literal", char: "a" },
    ]);
    expect(getMaskLength("\\9\\a-99")).toBe(2);
  });

  it("rejects masks with no slots", () => {
    expect(() => parseMask("---")).toThrow(/no slots/);
    expect(() => parseMask("")).toThrow(/no slots/);
    expect(isValidMask("()-")).toBe(false);
    expect(isValidMask(PHONE)).toBe(true);
  });
});

describe("slot types", () => {
  it("9 accepts digits only", () => {
    expect(formatMask("1a2b3", "999")).toBe("123");
  });

  it("a accepts letters only, either case", () => {
    expect(formatMask("A1b2C", "aaa")).toBe("AbC");
  });

  it("* accepts letters and digits but not symbols", () => {
    expect(formatMask("a-1_B", "***")).toBe("a1B");
  });

  it("rejects non-ASCII digits and letters", () => {
    expect(formatMask("é٣1", "*")).toBe("1");
  });
});

describe("applyMask", () => {
  it("formats raw input", () => {
    expect(applyMask("5551234567", PHONE)).toEqual({
      masked: "(555) 123-4567",
      raw: "5551234567",
      complete: true,
    });
  });

  it("returns empty for empty input", () => {
    expect(applyMask("", PHONE)).toEqual({ masked: "", raw: "", complete: false });
  });

  it("only inserts literals once a following slot is filled", () => {
    expect(formatMask("5", PHONE)).toBe("(5");
    expect(formatMask("555", PHONE)).toBe("(555");
    expect(formatMask("5551", PHONE)).toBe("(555) 1");
    expect(formatMask("12", DATE)).toBe("12");
    expect(formatMask("123", DATE)).toBe("12/3");
  });

  it("accepts literals the user typed without doubling them", () => {
    expect(formatMask("12/", DATE)).toBe("12");
    expect(formatMask("12/3", DATE)).toBe("12/3");
    expect(formatMask("(555) 123-4567", PHONE)).toBe("(555) 123-4567");
  });

  it("is idempotent", () => {
    for (const input of ["5", "5551", "555123", "5551234567"]) {
      const once = formatMask(input, PHONE);
      expect(formatMask(once, PHONE)).toBe(once);
    }
  });

  it("reformats pasted values in other formats", () => {
    expect(formatMask("555.123.4567", PHONE)).toBe("(555) 123-4567");
    expect(formatMask("+ 555 123 4567", PHONE)).toBe("(555) 123-4567");
  });

  it("drops input beyond the last slot", () => {
    expect(applyMask("55512345678999", PHONE)).toMatchObject({
      masked: "(555) 123-4567",
      raw: "5551234567",
    });
  });

  it("supports trailing literals once complete", () => {
    expect(formatMask("12", "99%")).toBe("12");
    expect(formatMask("12", "\\$99")).toBe("$12");
  });

  it("handles mixed slot types", () => {
    expect(formatMask("k1a2b3", "a9a 9a9")).toBe("k1a 2b3");
  });
});

describe("unmask / isMaskComplete / placeholder", () => {
  it("unmask returns only slot characters", () => {
    expect(unmask("(555) 123-4567", PHONE)).toBe("5551234567");
    expect(unmask("(555) 1", PHONE)).toBe("5551");
  });

  it("isMaskComplete needs every slot filled and an exactly formatted value", () => {
    expect(isMaskComplete("(555) 123-4567", PHONE)).toBe(true);
    expect(isMaskComplete("(555) 123-456", PHONE)).toBe(false);
    expect(isMaskComplete("5551234567", PHONE)).toBe(false);
    expect(isMaskComplete("", PHONE)).toBe(false);
  });

  it("builds a placeholder", () => {
    expect(getMaskPlaceholder(PHONE)).toBe("(___) ___-____");
    expect(getMaskPlaceholder(DATE, "#")).toBe("##/##/####");
    expect(getMaskPlaceholder("\\9-9")).toBe("9-_");
  });
});

describe("maskInputChange (caret handling)", () => {
  it("formats while typing at the end and puts the caret at the end", () => {
    expect(maskInputChange(PHONE, "(555", "(5551", 5)).toEqual({
      value: "(555) 1",
      raw: "5551",
      caret: 7,
    });
  });

  it("keeps the caret after the inserted character when typing in the middle", () => {
    // "(555) 123" -> type "9" after the first "5"
    const result = maskInputChange(PHONE, "(555) 123", "(5955) 123", 3);
    expect(result.value).toBe("(595) 512-3");
    expect(result.caret).toBe(3);
  });

  it("backspacing a slot character removes it", () => {
    expect(maskInputChange(PHONE, "(555) 1", "(555) ", 6)).toEqual({
      value: "(555",
      raw: "555",
      caret: 4,
    });
  });

  it("backspacing over a literal removes the slot character before it", () => {
    // caret was after ")"; backspace deletes ")"
    const result = maskInputChange(PHONE, "(555) 123", "(555 123", 4);
    expect(result.value).toBe("(551) 23");
    expect(result.raw).toBe("55123");
    expect(result.caret).toBe(3);
  });

  it("deleting a selection in the middle closes the gap", () => {
    // select "123" in "(555) 123-4567" and delete
    const result = maskInputChange(PHONE, "(555) 123-4567", "(555) -4567", 6);
    expect(result.value).toBe("(555) 456-7");
    expect(result.caret).toBe(4); // right after the last slot before the gap
  });

  it("clearing the input yields an empty value", () => {
    expect(maskInputChange(PHONE, "(5", "", 0)).toEqual({ value: "", raw: "", caret: 0 });
  });

  it("ignores rejected characters without moving the caret", () => {
    expect(maskInputChange(PHONE, "(555", "(555x", 5)).toEqual({
      value: "(555",
      raw: "555",
      caret: 4,
    });
  });

  it("handles a paste of a full value", () => {
    expect(maskInputChange(PHONE, "", "555-123-4567", 12)).toEqual({
      value: "(555) 123-4567",
      raw: "5551234567",
      caret: 14,
    });
  });
});
