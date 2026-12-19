import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { useMaskInput } from "./useMaskInput";

function MaskedInput({ mask, placeholder }: { mask?: string; placeholder?: string }) {
  const [value, setValue] = useState("");
  const [raw, setRaw] = useState("");
  const props = useMaskInput({
    mask,
    placeholder,
    value,
    onChange: (v, r) => {
      setValue(v);
      setRaw(r);
    },
  });
  return (
    <>
      <input aria-label="phone" {...props} />
      <output>{raw}</output>
    </>
  );
}

describe("useMaskInput", () => {
  it("formats typed input and reports the raw value", () => {
    render(<MaskedInput mask="(999) 999-9999" />);
    const input = screen.getByLabelText<HTMLInputElement>("phone");
    expect(input.placeholder).toBe("(___) ___-____");
    expect(input.inputMode).toBe("numeric");

    input.focus();
    fireEvent.change(input, { target: { value: "5551234" } });
    expect(input.value).toBe("(555) 123-4");
    expect(screen.getByRole("status").textContent).toBe("5551234");
  });

  it("puts the caret back after a mid-value edit", () => {
    render(<MaskedInput mask="(999) 999-9999" />);
    const input = screen.getByLabelText<HTMLInputElement>("phone");
    input.focus();
    fireEvent.change(input, { target: { value: "555123" } });
    expect(input.value).toBe("(555) 123");

    // Backspace over ")" with the caret right after it.
    // Simulate the browser: value changes, caret sits where the ")" was.
    // (The native setter bypasses React's value tracking, like a real keystroke.)
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
      input,
      "(555 123",
    );
    input.setSelectionRange(4, 4);
    fireEvent.input(input);
    expect(input.value).toBe("(551) 23");
    expect(input.selectionStart).toBe(3);
  });

  it("lets an explicit placeholder override the mask's", () => {
    render(<MaskedInput mask="(999) 999-9999" placeholder="Landlord's number" />);
    expect(screen.getByLabelText<HTMLInputElement>("phone").placeholder).toBe("Landlord's number");
  });

  it("passes input through when there is no mask", () => {
    render(<MaskedInput />);
    const input = screen.getByLabelText<HTMLInputElement>("phone");
    expect(input.placeholder).toBe("");
    fireEvent.change(input, { target: { value: "anything!" } });
    expect(input.value).toBe("anything!");
  });
});
