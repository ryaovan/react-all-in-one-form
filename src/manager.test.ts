import { describe, expect, it, vi } from "vitest";
import example from "../examples/pet-adoption.json";
import type { Answers } from "./engine";
import { FlowManager } from "./manager";
import { parseFormConfig } from "./schema";

const config = parseFormConfig(example);
const aboutYou = { fullName: "Ada", email: "ada@example.com", age: 30 };

describe("FlowManager", () => {
  it("starts at the config's start step with default values", () => {
    const m = new FlowManager(config);
    const s = m.getSnapshot();
    expect(s.step.id).toBe("about-you");
    expect(s.history).toEqual(["about-you"]);
    expect(s.answers.otherCats).toBe(0);
    expect(s.fields.map((f) => f.id)).toEqual(["fullName", "email", "age"]);
    expect(s.canGoBack).toBe(false);
  });

  it("notifies subscribers on change and stops after unsubscribe", () => {
    const m = new FlowManager(config);
    const listener = vi.fn();
    const unsubscribe = m.subscribe(listener);
    m.setAnswer("fullName", "Ada");
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    m.setAnswer("fullName", "Grace");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("ignores no-op updates", () => {
    const m = new FlowManager(config, { initialAnswers: { fullName: "Ada" } });
    const listener = vi.fn();
    m.subscribe(listener);
    const before = m.getSnapshot();
    m.setAnswer("fullName", "Ada");
    expect(listener).not.toHaveBeenCalled();
    expect(m.getSnapshot()).toBe(before);
  });

  it("keeps unchanged parts of the snapshot identical", () => {
    const m = new FlowManager(config);
    const before = m.getSnapshot();
    m.setAnswer("fullName", "Ada");
    const after = m.getSnapshot();
    expect(after).not.toBe(before);
    expect(after.fields).toBe(before.fields);
    expect(after.history).toBe(before.history);
    expect(after.step).toBe(before.step);
  });

  it("updates visible fields when an answer changes them", () => {
    const m = new FlowManager(config, {
      initialAnswers: {
        ...aboutYou,
        petType: "dog",
        firstPet: false,
        dogSize: "small",
        dailyWalkMinutes: 20,
      },
    });
    void m.next();
    void m.next();
    expect(m.getSnapshot().step.id).toBe("dog-details");
    expect(m.getSnapshot().fields.map((f) => f.id)).not.toContain("trainingPlan");
    m.setAnswer("firstPet", true);
    expect(m.getSnapshot().fields.map((f) => f.id)).toContain("trainingPlan");
  });

  it("blocks next() on invalid answers and clears an error once the field changes", async () => {
    const m = new FlowManager(config);
    expect(await m.next()).toBe(false);
    expect(m.getSnapshot().errors).toMatchObject({ fullName: "Required", email: "Required" });
    m.setAnswer("fullName", "Ada");
    expect(m.getSnapshot().errors.fullName).toBeUndefined();
    expect(m.getSnapshot().errors.email).toBe("Required");
  });

  it("validateField flags bad values but not empty ones", () => {
    const m = new FlowManager(config);
    expect(m.validateField("email")).toBe(true);
    expect(m.getSnapshot().errors).toEqual({});
    m.setAnswer("email", "nope");
    expect(m.validateField("email")).toBe(false);
    expect(m.getSnapshot().errors.email).toBe("Enter a valid email address");
    m.setAnswer("email", "a@b.co");
    expect(m.validateField("email")).toBe(true);
    expect(m.getSnapshot().errors).toEqual({});
  });

  it("goToStep jumps back to a visited step only", async () => {
    const m = new FlowManager(config, { initialAnswers: { ...aboutYou, petType: "cat" } });
    await m.next();
    await m.next();
    expect(m.getSnapshot().history).toEqual(["about-you", "pet-choice", "cat-details"]);
    m.goToStep("about-you");
    expect(m.getSnapshot().history).toEqual(["about-you"]);
    expect(() => m.goToStep("landlord")).toThrow(/hasn't been visited/);
  });

  it("goToStep jumps forward up to the first incomplete step", () => {
    const m = new FlowManager(config, {
      initialAnswers: { ...aboutYou, petType: "dog", dogSize: "small", dailyWalkMinutes: 30 },
    });
    expect(m.canGoToStep("home")).toBe(true);
    expect(m.canGoToStep("review")).toBe(false); // home isn't answered yet
    m.goToStep("dog-details");
    expect(m.getSnapshot().history).toEqual(["about-you", "pet-choice", "dog-details"]);
    m.goToStep("home");
    expect(m.getSnapshot().step.id).toBe("home");
    m.back();
    expect(m.getSnapshot().step.id).toBe("dog-details");
    expect(() => m.goToStep("review")).toThrow(/aren't complete/);
  });

  it("submits cleaned answers and tracks status", async () => {
    let resolve!: () => void;
    const onSubmit = vi.fn((_answers: Answers) => new Promise<void>((r) => (resolve = r)));
    const m = new FlowManager(config, {
      onSubmit,
      initialAnswers: {
        ...aboutYou,
        petType: "cat",
        indoorOnly: "yes",
        dogSize: "large", // abandoned branch: must not be submitted
        housingType: "apartment",
        ownership: "own",
        agreeToTerms: true,
      },
    });
    for (let i = 0; i < 4; i++) await m.next();
    expect(m.getSnapshot().step.id).toBe("review");
    expect(m.getSnapshot().isLastStep).toBe(true);
    expect(m.getSnapshot().review.length).toBeGreaterThan(0);

    const done = m.next();
    expect(m.getSnapshot().status).toBe("submitting");
    expect(await m.next()).toBe(false); // double submit ignored
    resolve();
    expect(await done).toBe(true);
    expect(m.getSnapshot().status).toBe("success");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]![0]).not.toHaveProperty("dogSize");
  });

  it("reset starts over", async () => {
    const m = new FlowManager(config, { initialAnswers: aboutYou });
    await m.next();
    m.reset();
    expect(m.getSnapshot().history).toEqual(["about-you"]);
    expect(m.getSnapshot().answers.fullName).toBeUndefined();
  });

  describe("drafts", () => {
    const lease = [new File(["%PDF"], "lease.pdf", { type: "application/pdf" })];
    const dogAnswers = {
      ...aboutYou,
      petType: "dog",
      dogSize: "small",
      dailyWalkMinutes: 30,
    };

    it("fastForward jumps to where the answers run out, with a working Back", () => {
      const m = new FlowManager(config, { initialAnswers: dogAnswers });
      expect(m.getSnapshot().step.id).toBe("about-you");
      expect(m.fastForward()).toMatchObject({ stepId: "home", reason: "invalid" });
      const s = m.getSnapshot();
      expect(s.step.id).toBe("home");
      expect(s.history).toEqual(["about-you", "pet-choice", "dog-details", "home"]);
      expect(s.errors).toEqual({}); // resuming doesn't light up "Required"
      m.back();
      expect(m.getSnapshot().step.id).toBe("dog-details");
    });

    it("the fastForward option opens on the resume step", () => {
      const m = new FlowManager(config, { initialAnswers: dogAnswers, fastForward: true });
      expect(m.getSnapshot().step.id).toBe("home");
    });

    it("saveDraft round-trips through JSON and resumes with the draft option", () => {
      const m = new FlowManager(config, {
        initialAnswers: { ...dogAnswers, leaseDocument: lease },
      });
      m.fastForward();
      const draft = JSON.parse(JSON.stringify(m.saveDraft())) as ReturnType<
        FlowManager["saveDraft"]
      >;
      expect(draft).toMatchObject({ formId: "pet-adoption", stepId: "home" });
      expect(draft.omittedFields).toEqual(["leaseDocument"]);

      const resumed = new FlowManager(config, { draft });
      expect(resumed.getSnapshot().step.id).toBe("home");
      expect(resumed.getSnapshot().answers).toMatchObject(dogAnswers);
    });

    it("ignores a draft saved from a different form", () => {
      const draft = { ...new FlowManager(config, { initialAnswers: dogAnswers }).saveDraft() };
      const m = new FlowManager(config, { draft: { ...draft, formId: "something-else" } });
      expect(m.getSnapshot().step.id).toBe("about-you");
      expect(m.getSnapshot().answers.petType).toBeUndefined();
    });

    it("onDraftChange autosaves on answer and step changes, but not on creation or after submit", async () => {
      const onDraftChange = vi.fn();
      const m = new FlowManager(config, {
        initialAnswers: dogAnswers,
        fastForward: true,
        onDraftChange,
        onSubmit: vi.fn(),
      });
      expect(onDraftChange).not.toHaveBeenCalled();

      m.setAnswer("housingType", "apartment");
      expect(onDraftChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          stepId: "home",
          answers: expect.objectContaining({ housingType: "apartment" }),
        }),
      );
      m.setAnswer("ownership", "own");
      await m.next();
      expect(onDraftChange).toHaveBeenLastCalledWith(expect.objectContaining({ stepId: "review" }));

      m.setAnswer("agreeToTerms", true);
      const calls = onDraftChange.mock.calls.length;
      await m.next();
      expect(m.getSnapshot().status).toBe("success");
      expect(onDraftChange).toHaveBeenCalledTimes(calls);
    });
  });
});
