import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import example from "../../examples/pet-adoption.json";
import { parseFormConfig } from "../schema";
import { useFormFlow } from "./useFormFlow";

const config = parseFormConfig(example);

describe("useFormFlow", () => {
  it("walks a branch, goes back, and submits cleaned answers", async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: true });
    const { result } = renderHook(() => useFormFlow(config, { onSubmit }));
    const fill = (values: Record<string, unknown>) =>
      act(() => Object.entries(values).forEach(([k, v]) => result.current.setAnswer(k, v)));
    const next = () => act(() => result.current.next());

    expect(result.current.step.id).toBe("about-you");

    // Validation blocks moving on.
    await next();
    expect(result.current.step.id).toBe("about-you");
    expect(result.current.errors.fullName).toBe("Required");

    fill({ fullName: "Ada", email: "ada@example.com", age: "30" });
    expect(result.current.errors.fullName).toBeUndefined();
    await next();

    fill({ petType: "dog" });
    await next();
    expect(result.current.step.id).toBe("dog-details");
    fill({ dogSize: "small" });

    // Change our mind: go back and pick a cat.
    act(() => result.current.back());
    fill({ petType: "cat" });
    await next();
    expect(result.current.step.id).toBe("cat-details");
    expect(result.current.answers.otherCats).toBe(0); // defaultValue
    fill({ indoorOnly: "yes" });
    await next();

    fill({ housingType: "apartment", ownership: "own" });
    expect(result.current.fields.map((f) => f.id)).not.toContain("hasFencedYard");
    await next();

    expect(result.current.step.id).toBe("review");
    expect(result.current.isLastStep).toBe(true);
    expect(result.current.review.map((r) => r.stepId)).toContain("cat-details");

    fill({ agreeToTerms: true });
    await next();

    expect(result.current.status).toBe("success");
    const submitted = onSubmit.mock.calls[0]![0];
    expect(submitted).not.toHaveProperty("dogSize");
    expect(submitted).toMatchObject({ petType: "cat", indoorOnly: "yes", agreeToTerms: true });
  });

  it("surfaces submit errors", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("server down"));
    const { result } = renderHook(() =>
      useFormFlow(config, {
        onSubmit,
        initialAnswers: {
          fullName: "Ada",
          email: "a@b.co",
          age: 30,
          petType: "cat",
          indoorOnly: "no",
          housingType: "house",
          ownership: "own",
          agreeToTerms: true,
        },
      }),
    );
    for (let i = 0; i < 4; i++) await act(() => result.current.next());
    expect(result.current.step.id).toBe("review");
    await act(() => result.current.next());
    expect(result.current.status).toBe("error");
    expect((result.current.submitError as Error).message).toBe("server down");
  });
});
