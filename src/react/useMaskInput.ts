import { useCallback, useLayoutEffect, useRef, type ChangeEvent } from "react";
import { getMaskPlaceholder, maskInputChange, parseMask } from "../mask";

export interface UseMaskInputOptions {
  /** Mask pattern, e.g. "(999) 999-9999". Omit to pass input through untouched. */
  mask?: string;
  /** The current (masked) value. */
  value: string;
  /** Called with the new masked value. */
  onChange: (value: string, raw: string) => void;
  /** Hint text. Defaults to the mask's shape, e.g. "(___) ___-____". */
  placeholder?: string;
}

/**
 * Props for a controlled `<input>` that formats as the user types and keeps the
 * caret where they expect it (including when they backspace over a literal).
 *
 * ```tsx
 * const props = useMaskInput({ mask: "(999) 999-9999", value, onChange: setValue });
 * return <input {...props} />;
 * ```
 */
export function useMaskInput({ mask, value, onChange, placeholder }: UseMaskInputOptions) {
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);

  // Restore the caret after React writes the formatted value.
  useLayoutEffect(() => {
    const input = ref.current;
    if (caret.current === null || !input) return;
    if (input.ownerDocument.activeElement === input)
      input.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });

  const handleChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const next = e.target.value;
      if (!mask) {
        onChange(next, next);
        return;
      }
      const result = maskInputChange(mask, value, next, e.target.selectionStart ?? next.length);
      caret.current = result.caret;
      onChange(result.value, result.raw);
    },
    [mask, value, onChange],
  );

  const digitsOnly = mask
    ? parseMask(mask).every((t) => t.kind === "literal" || t.slot === "9")
    : false;

  return {
    ref,
    value,
    onChange: handleChange,
    placeholder: placeholder ?? (mask ? getMaskPlaceholder(mask) : undefined),
    inputMode: digitsOnly ? ("numeric" as const) : undefined,
  };
}
