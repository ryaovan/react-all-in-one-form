import { describe, expect, it } from "vitest";
import example from "../examples/pet-adoption.json";
import {
  evaluateCondition,
  getReview,
  getStep,
  getSubmission,
  getVisibleFields,
  parseFormConfig,
  resolveFlow,
  validateStep,
  type Answers,
} from "./index";

const config = parseFormConfig(example);

const dogRenter: Answers = {
  fullName: "Ada",
  email: "ada@example.com",
  age: 30,
  petType: "dog",
  firstPet: true,
  dogSize: "medium",
  dailyWalkMinutes: 45,
  trainingPlan: "Puppy classes",
  housingType: "house",
  hasFencedYard: true,
  ownership: "rent",
  landlordName: "Bob",
  landlordPhone: "(555) 010-0100",
  petsAllowed: true,
  agreeToTerms: true,
};

describe("config schema", () => {
  it("accepts the example", () => {
    expect(config.steps).toHaveLength(7);
  });

  it("allows placeholder on text, number and select fields only", () => {
    const withField = (field: Record<string, unknown>) => ({
      id: "x",
      version: 1,
      title: "X",
      start: "a",
      steps: [
        { id: "a", title: "A", fields: [{ id: "f", label: "F", ...field }], next: "$submit" },
      ],
    });
    const options = [{ value: "a", label: "A" }];
    for (const type of ["text", "email", "tel", "textarea", "number"]) {
      expect(() => parseFormConfig(withField({ type, placeholder: "hint" }))).not.toThrow();
    }
    expect(() =>
      parseFormConfig(withField({ type: "select", options, placeholder: "Choose one" })),
    ).not.toThrow();
    expect(() =>
      parseFormConfig(withField({ type: "radio", options, placeholder: "x" })),
    ).toThrow();
    expect(() => parseFormConfig(withField({ type: "checkbox", placeholder: "x" }))).toThrow();
  });

  it("reports broken references and duplicates", () => {
    const result = (() => {
      try {
        parseFormConfig({
          id: "x",
          version: 1,
          title: "X",
          start: "nope",
          steps: [
            {
              id: "a",
              title: "A",
              fields: [{ id: "f", type: "text", label: "F" }],
              next: "missing",
            },
            {
              id: "a",
              title: "A again",
              fields: [
                { id: "f", type: "text", label: "F", visibleWhen: { field: "ghost", equals: 1 } },
              ],
              next: "$submit",
            },
          ],
        });
      } catch (e) {
        return (e as { issues: { message: string }[] }).issues.map((i) => i.message);
      }
    })();
    expect(result).toEqual(
      expect.arrayContaining([
        'Unknown step "nope"',
        'Unknown step "missing"',
        'Duplicate step id "a"',
        expect.stringContaining('Duplicate field id "f"'),
        'Unknown field "ghost"',
      ]),
    );
  });

  it("requires exactly one operator per condition", () => {
    expect(() =>
      parseFormConfig({
        ...example,
        steps: example.steps.map((s) =>
          s.id === "home"
            ? {
                ...s,
                next: [{ if: { field: "ownership", equals: "rent", in: ["own"] }, goTo: "review" }],
              }
            : s,
        ),
      }),
    ).toThrow(/exactly one of/);
  });
});

describe("conditions", () => {
  it("handles operators and combinators", () => {
    const a = { n: 5, s: "x", empty: "  " };
    expect(evaluateCondition({ field: "n", gt: 4 }, a)).toBe(true);
    expect(evaluateCondition({ field: "n", lte: 4 }, a)).toBe(false);
    expect(evaluateCondition({ field: "s", in: ["x", "y"] }, a)).toBe(true);
    expect(evaluateCondition({ field: "empty", isEmpty: true }, a)).toBe(true);
    expect(evaluateCondition({ field: "missing", isEmpty: true }, a)).toBe(true);
    expect(
      evaluateCondition(
        { all: [{ field: "n", equals: 5 }, { not: { field: "s", equals: "y" } }] },
        a,
      ),
    ).toBe(true);
    expect(
      evaluateCondition(
        {
          any: [
            { field: "n", equals: 1 },
            { field: "s", equals: "y" },
          ],
        },
        a,
      ),
    ).toBe(false);
  });
});

describe("flow", () => {
  it("follows the dog + renter branch", () => {
    const flow = resolveFlow(config, dogRenter);
    expect(flow.path).toEqual([
      "about-you",
      "pet-choice",
      "dog-details",
      "home",
      "landlord",
      "review",
    ]);
    expect(flow.complete).toBe(true);
  });

  it("follows the cat + owner branch", () => {
    const flow = resolveFlow(config, {
      ...dogRenter,
      petType: "cat",
      indoorOnly: "yes",
      ownership: "own",
    });
    expect(flow.path).toEqual(["about-you", "pet-choice", "cat-details", "home", "review"]);
  });

  it("stops where a branch is still undecided", () => {
    const flow = resolveFlow(config, { fullName: "Ada" });
    expect(flow.path).toEqual(["about-you", "pet-choice"]);
    expect(flow.complete).toBe(false);
  });

  it("drops answers from abandoned branches and hidden fields on submit", () => {
    const switchedToCat = { ...dogRenter, petType: "cat", indoorOnly: "yes", ownership: "own" };
    const submission = getSubmission(config, switchedToCat);
    expect(submission).not.toHaveProperty("dogSize");
    expect(submission).not.toHaveProperty("landlordName");
    expect(submission).not.toHaveProperty("hasFencedYard"); // only shown for dogs
    expect(submission).toMatchObject({ petType: "cat", indoorOnly: "yes", ownership: "own" });
  });
});

describe("visibility and validation", () => {
  const home = getStep(config, "home");

  it("shows fields based on answers from earlier steps", () => {
    const ids = (a: Answers) => getVisibleFields(home, a).map((f) => f.id);
    expect(ids({ petType: "dog", housingType: "house" })).toContain("hasFencedYard");
    expect(ids({ petType: "cat", housingType: "house" })).not.toContain("hasFencedYard");
    expect(ids({ housingType: "other" })).toContain("housingTypeOther");
  });

  it("only requires visible fields", () => {
    expect(validateStep(home, { housingType: "house", ownership: "own" }).success).toBe(true);
    const result = validateStep(home, { housingType: "other", ownership: "own" });
    expect(result.errors).toEqual({ housingTypeOther: "Required" });
  });

  it("applies typed rules and custom messages", () => {
    const aboutYou = getStep(config, "about-you");
    const result = validateStep(aboutYou, { fullName: "  ", email: "nope", age: "17" });
    expect(result.errors).toEqual({
      fullName: "Required",
      email: "Enter a valid email address",
      age: "You must be 18 or older to adopt.",
    });
    expect(validateStep(aboutYou, { fullName: "Ada", email: "a@b.co", age: "18" })).toMatchObject({
      success: true,
      data: { age: 18 },
    });
  });

  it("requires required checkboxes to be ticked", () => {
    const review = getStep(config, "review");
    expect(validateStep(review, { agreeToTerms: false }).errors).toEqual({
      agreeToTerms: "Required",
    });
  });
});

describe("review", () => {
  it("lists answered steps with display labels", () => {
    const review = getReview(config, dogRenter);
    expect(review.map((r) => r.stepId)).toEqual([
      "about-you",
      "pet-choice",
      "dog-details",
      "home",
      "landlord",
    ]);
    const size = review
      .find((r) => r.stepId === "dog-details")!
      .fields.find((f) => f.id === "dogSize")!;
    expect(size.displayValue).toBe("Medium (20–50 lb)");
  });
});

describe("masked fields", () => {
  const landlord = getStep(config, "landlord");
  const base = { landlordName: "Bob", petsAllowed: true };

  it("requires a complete, correctly formatted value", () => {
    expect(validateStep(landlord, { ...base, landlordPhone: "(555) 010-0100" }).success).toBe(true);
    expect(validateStep(landlord, { ...base, landlordPhone: "(555) 010" }).errors).toEqual({
      landlordPhone: "Incomplete",
    });
    expect(validateStep(landlord, { ...base, landlordPhone: "5550100100" }).errors).toEqual({
      landlordPhone: "Incomplete",
    });
  });

  it("rejects an invalid mask in the config", () => {
    const steps = example.steps.map((s) =>
      s.id === "landlord"
        ? {
            ...s,
            fields: s.fields.map((f) => (f.id === "landlordPhone" ? { ...f, mask: "---" } : f)),
          }
        : s,
    );
    expect(() => parseFormConfig({ ...example, steps })).toThrow(/at least one slot/);
  });
});
