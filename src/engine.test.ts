import { describe, expect, it } from "vitest";
import example from "../examples/pet-adoption.json";
import {
  buildFieldSchema,
  createDraft,
  defineForm,
  findResumePoint,
  getSections,
  evaluateCondition,
  fileMatchesAccept,
  formConfigSchema,
  formatFileSize,
  toFormData,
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

  const issues = (input: unknown) => {
    const result = formConfigSchema.safeParse(input);
    return result.success
      ? []
      : result.error.issues.map((i) => ({ path: i.path, message: i.message }));
  };
  const form = (steps: unknown[]) => ({ id: "x", version: 1, title: "X", start: "a", steps });

  it("rejects pattern rules that aren't valid regular expressions", () => {
    const withPattern = (value: string) =>
      form([
        {
          id: "a",
          title: "A",
          fields: [
            { id: "code", type: "text", label: "Code", validation: [{ rule: "pattern", value }] },
          ],
          next: "$submit",
        },
      ]);
    expect(issues(withPattern("^[A-Z]{2}\\d{4}$"))).toEqual([]);
    expect(issues(withPattern("([a-z]"))).toEqual([
      {
        path: ["steps", 0, "fields", 0, "validation", 0, "value"],
        message: "Not a valid regular expression",
      },
    ]);
  });

  it("rejects steps that can loop back on themselves", () => {
    const step = (id: string, next: unknown) => ({ id, title: id, next });
    // Only reachable through one branch of a rule list, and not via `start` directly.
    expect(
      issues(
        form([
          step("a", [{ if: { field: "f", equals: "x" }, goTo: "b" }, { goTo: "$submit" }]),
          { ...step("b", "c"), fields: [{ id: "f", type: "text", label: "F" }] },
          step("c", "b"),
        ]),
      ),
    ).toEqual([
      {
        path: ["steps", 2, "next"],
        message:
          "Steps loop back on themselves: b → c → b. Use Back or goToStep to revisit a step.",
      },
    ]);
    expect(issues(form([step("a", "a")]))[0]?.message).toContain("a → a");
    expect(issues(form([step("a", "b"), step("b", "$submit")]))).toEqual([]);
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
  const base = {
    landlordName: "Bob",
    petsAllowed: true,
    leaseDocument: [new File(["%PDF"], "lease.pdf", { type: "application/pdf" })],
  };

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

describe("file fields", () => {
  const home = getStep(config, "home");
  const landlord = getStep(config, "landlord");
  const yardPhotos = home.fields.find((f) => f.id === "yardPhotos")!;
  const lease = landlord.fields.find((f) => f.id === "leaseDocument")!;
  const image = (name: string, size = 10) =>
    new File([new Uint8Array(size)], name, { type: "image/jpeg" });
  const pdf = new File(["%PDF"], "lease.pdf", { type: "application/pdf" });
  const error = (field: typeof lease, value: unknown) => {
    const result = buildFieldSchema(field).safeParse(value);
    return result.success ? undefined : result.error.issues[0]?.message;
  };

  it("matches accept lists by extension, MIME type and wildcard", () => {
    expect(fileMatchesAccept(pdf, ".pdf,image/*")).toBe(true);
    expect(fileMatchesAccept(image("a.JPG"), ".pdf,image/*")).toBe(true);
    expect(fileMatchesAccept({ name: "a.PDF", type: "" }, ".pdf")).toBe(true);
    expect(fileMatchesAccept({ name: "a.txt", type: "text/plain" }, ".pdf,image/*")).toBe(false);
    expect(
      fileMatchesAccept({ name: "a.json", type: "application/json" }, "application/json"),
    ).toBe(true);
    expect(fileMatchesAccept({ name: "a.txt", type: "text/plain" }, " ")).toBe(true);
  });

  it("formats sizes", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(1536)).toBe("1.5 KB");
    expect(formatFileSize(5 * 1024 * 1024)).toBe("5 MB");
  });

  it("validates required, count, type and size", () => {
    expect(error(lease, undefined)).toBe("Required");
    expect(error(lease, [])).toBe("Required");
    expect(error(lease, [pdf])).toBeUndefined();
    // Not `multiple`: one file only.
    expect(error(lease, [pdf, image("b.jpg")])).toBe("Choose one file");
    expect(error(lease, [new File(["x"], "notes.txt", { type: "text/plain" })])).toBe(
      "notes.txt isn't an allowed file type",
    );
    expect(error(lease, [image("huge.jpg", 10 * 1024 * 1024 + 1)])).toBe(
      "huge.jpg is larger than 10 MB",
    );
    expect(error(lease, ["lease.pdf"])).toBe("Expected a file");

    // Optional, `multiple` with maxFiles 3.
    expect(error(yardPhotos, undefined)).toBeUndefined();
    expect(error(yardPhotos, [image("1.jpg"), image("2.jpg"), image("3.jpg")])).toBeUndefined();
    expect(
      error(
        yardPhotos,
        [1, 2, 3, 4].map((n) => image(`${n}.jpg`)),
      ),
    ).toBe("Choose at most 3 files");
    expect(error(yardPhotos, [pdf])).toBe("lease.pdf isn't an allowed file type");
  });

  it("shows file names on review and hides the field until its rule matches", () => {
    const answers: Answers = {
      ...dogRenter,
      hasFencedYard: true,
      yardPhotos: [image("front.jpg"), image("back.jpg")],
      leaseDocument: [pdf],
    };
    expect(getVisibleFields(home, answers).map((f) => f.id)).toContain("yardPhotos");
    expect(
      getVisibleFields(home, { ...answers, hasFencedYard: false }).map((f) => f.id),
    ).not.toContain("yardPhotos");
    const fields = getReview(config, answers).flatMap((r) => r.fields);
    expect(fields.find((f) => f.id === "yardPhotos")?.displayValue).toBe("front.jpg, back.jpg");
    expect(fields.find((f) => f.id === "leaseDocument")?.displayValue).toBe("lease.pdf");
  });

  it("builds FormData with one entry per file", () => {
    const data = toFormData({
      fullName: "Ada",
      age: 30,
      firstPet: true,
      skipped: undefined,
      yardPhotos: [image("front.jpg"), image("back.jpg")],
      leaseDocument: [pdf],
    });
    expect(data.get("fullName")).toBe("Ada");
    expect(data.get("age")).toBe("30");
    expect(data.get("firstPet")).toBe("true");
    expect(data.has("skipped")).toBe(false);
    expect(data.getAll("yardPhotos").map((f) => (f as File).name)).toEqual([
      "front.jpg",
      "back.jpg",
    ]);
    expect((data.get("leaseDocument") as File).name).toBe("lease.pdf");
  });
});

describe("findResumePoint", () => {
  const lease = [new File(["%PDF"], "lease.pdf", { type: "application/pdf" })];

  it("stops at the first step whose answers are missing or invalid", () => {
    expect(findResumePoint(config, {})).toEqual({
      stepId: "about-you",
      history: ["about-you"],
      reason: "invalid",
    });
    // Invalid, not just missing: a bad email keeps the user on step 1.
    expect(findResumePoint(config, { ...dogRenter, email: "nope" }).stepId).toBe("about-you");
    expect(findResumePoint(config, { fullName: "Ada", email: "a@b.co", age: 30 })).toEqual({
      stepId: "pet-choice",
      history: ["about-you", "pet-choice"],
      reason: "invalid",
    });
  });

  it("follows the branch the answers choose and stops where they run out", () => {
    const { leaseDocument: _, ...withoutLease } = { ...dogRenter, leaseDocument: lease };
    expect(findResumePoint(config, withoutLease)).toEqual({
      stepId: "landlord",
      history: ["about-you", "pet-choice", "dog-details", "home", "landlord"],
      reason: "invalid",
    });
  });

  it("lands on the last step before submit when everything validates", () => {
    expect(findResumePoint(config, { ...dogRenter, leaseDocument: lease })).toEqual({
      stepId: "review",
      history: ["about-you", "pet-choice", "dog-details", "home", "landlord", "review"],
      reason: "complete",
    });
    // The review step's own required checkbox still counts.
    const unconfirmed = { ...dogRenter, leaseDocument: lease, agreeToTerms: false };
    expect(findResumePoint(config, unconfirmed)).toMatchObject({
      stepId: "review",
      reason: "invalid",
    });
  });

  it("stops where no next rule matches yet", () => {
    const form = defineForm({
      id: "x",
      version: 1,
      title: "X",
      start: "a",
      steps: [
        {
          id: "a",
          title: "A",
          fields: [{ id: "f", type: "text", label: "F" }],
          next: [{ if: { field: "f", equals: "go" }, goTo: "b" }],
        },
        { id: "b", title: "B", next: "$submit" },
      ],
    });
    expect(findResumePoint(form, {})).toMatchObject({ stepId: "a", reason: "undecided" });
    expect(findResumePoint(form, { f: "go" })).toMatchObject({ stepId: "b", reason: "complete" });
  });
});

describe("createDraft", () => {
  it("keeps JSON-safe answers and lists the file fields it drops", () => {
    const draft = createDraft(
      config,
      { ...dogRenter, leaseDocument: [new File(["x"], "lease.pdf")], nickname: undefined },
      "landlord",
    );
    expect(draft).toMatchObject({
      formId: "pet-adoption",
      version: config.version,
      stepId: "landlord",
      omittedFields: ["leaseDocument"],
    });
    expect(draft.answers).toEqual(dogRenter);
    expect(JSON.parse(JSON.stringify(draft))).toEqual(draft);
    expect(Number.isNaN(Date.parse(draft.savedAt))).toBe(false);
  });
});

describe("getSections", () => {
  const brief = (sections: ReturnType<typeof getSections>) =>
    sections.map((s) => [s.id, s.isComplete, s.isReachable, s.isCurrent]);

  it("lists only the decided route on a blank form", () => {
    expect(brief(getSections(config, {}, ["about-you"]))).toEqual([
      ["about-you", false, true, true],
      ["pet-choice", false, false, false],
    ]);
  });

  it("marks complete steps and stops reachability at the first gap", () => {
    const answers = { ...dogRenter, housingType: undefined };
    const sections = getSections(config, answers, ["about-you", "pet-choice"]);
    expect(brief(sections)).toEqual([
      ["about-you", true, true, false],
      ["pet-choice", true, true, true],
      ["dog-details", true, true, false],
      ["home", false, true, false], // the first gap: reachable, not complete
      // Still on the route (ownership: "rent"), but locked until home is done.
      ["landlord", false, false, false],
      ["review", false, false, false],
    ]);
    expect(sections.map((s) => s.number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(sections[2]!.isVisited).toBe(false);
  });
});
