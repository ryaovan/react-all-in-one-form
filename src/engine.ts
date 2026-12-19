import { z } from "zod";
import { isMaskComplete } from "./mask";
import { SUBMIT, type Condition, type Field, type FormConfig, type Step } from "./schema";

/** Answers keyed by field id. */
export type Answers = Record<string, unknown>;

/** Field id -> first error message. */
export type FieldErrors = Record<string, string>;

// ---------------------------------------------------------------------------
// Conditions
// ---------------------------------------------------------------------------

export function isEmptyValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0)
  );
}

export function evaluateCondition(condition: Condition, answers: Answers): boolean {
  if ("all" in condition) return condition.all.every((c) => evaluateCondition(c, answers));
  if ("any" in condition) return condition.any.some((c) => evaluateCondition(c, answers));
  if ("not" in condition) return !evaluateCondition(condition.not, answers);

  const value = answers[condition.field] ?? null;
  const num = typeof value === "number" ? value : undefined;

  if (condition.equals !== undefined) return value === condition.equals;
  if (condition.notEquals !== undefined) return value !== condition.notEquals;
  if (condition.in !== undefined) return condition.in.includes(value as never);
  if (condition.notIn !== undefined) return !condition.notIn.includes(value as never);
  if (condition.gt !== undefined) return num !== undefined && num > condition.gt;
  if (condition.gte !== undefined) return num !== undefined && num >= condition.gte;
  if (condition.lt !== undefined) return num !== undefined && num < condition.lt;
  if (condition.lte !== undefined) return num !== undefined && num <= condition.lte;
  if (condition.isEmpty !== undefined) return isEmptyValue(value) === condition.isEmpty;
  return false;
}

// ---------------------------------------------------------------------------
// Steps, visibility, navigation
// ---------------------------------------------------------------------------

export function getStep(config: FormConfig, stepId: string): Step {
  const step = config.steps.find((s) => s.id === stepId);
  if (!step) throw new Error(`Unknown step "${stepId}"`);
  return step;
}

export function isFieldVisible(field: Field, answers: Answers): boolean {
  return field.visibleWhen ? evaluateCondition(field.visibleWhen, answers) : true;
}

export function getVisibleFields(step: Step, answers: Answers): Field[] {
  return step.fields.filter((f) => isFieldVisible(f, answers));
}

/**
 * Where to go after `step`: a step id, `"$submit"`, or `undefined` when no rule
 * matches yet (e.g. the answer that decides the branch hasn't been given).
 */
export function getNextStepId(step: Step, answers: Answers): string | undefined {
  if (typeof step.next === "string") return step.next;
  return step.next.find((rule) => !rule.if || evaluateCondition(rule.if, answers))?.goTo;
}

export interface FlowState {
  /** Step ids the user will pass through, from `start`, as far as current answers decide. */
  path: string[];
  /** True when the path reaches `$submit`. */
  complete: boolean;
  /**
   * Answers that count: only fields that are visible on steps in `path`.
   * Answers left over from a branch the user backed out of are dropped.
   */
  answers: Answers;
}

/**
 * Walk the flow from `start`, following `next` rules with the given answers.
 * Pass `until` to stop after that step (inclusive).
 */
export function resolveFlow(config: FormConfig, answers: Answers, until?: string): FlowState {
  const path: string[] = [];
  const effective: Answers = {};
  const seen = new Set<string>();
  let current: string | undefined = config.start;

  while (current && current !== SUBMIT && !seen.has(current)) {
    seen.add(current);
    path.push(current);
    const step = getStep(config, current);

    // Fields on a step can react to earlier steps and to each other.
    const scope = {
      ...effective,
      ...pick(
        answers,
        step.fields.map((f) => f.id),
      ),
    };
    for (const field of getVisibleFields(step, scope)) {
      if (field.id in answers) effective[field.id] = answers[field.id];
    }

    if (current === until) break;
    current = getNextStepId(step, effective);
  }

  return { path, complete: current === SUBMIT, answers: effective };
}

/** Answers that would be submitted: visible fields on the steps actually reached. */
export function getSubmission(config: FormConfig, answers: Answers): Answers {
  return resolveFlow(config, answers).answers;
}

/** Answers in scope while on `stepId`: earlier steps' effective answers plus this step's raw ones. */
export function getAnswersInScope(config: FormConfig, answers: Answers, stepId: string): Answers {
  const step = getStep(config, stepId);
  return {
    ...resolveFlow(config, answers, stepId).answers,
    ...pick(
      answers,
      step.fields.map((f) => f.id),
    ),
  };
}

/**
 * A saved, JSON-safe snapshot of a flow in progress: store it anywhere (localStorage,
 * your API) and pass it back as the `draft` option to resume.
 */
export interface FlowDraft {
  /** The config's `id`: a draft only resumes into the same form. */
  formId: string;
  /** The config's `version` when saved. */
  version: number;
  /** The step the user was on. */
  stepId: string;
  /** Answers given so far, minus values that can't be serialized (files). */
  answers: Answers;
  /** Fields left out of `answers` because they can't be saved (e.g. file uploads). */
  omittedFields: string[];
  /** ISO timestamp. */
  savedAt: string;
}

/** Build a FlowDraft from answers. File answers are dropped and listed in `omittedFields`. */
export function createDraft(config: FormConfig, answers: Answers, stepId: string): FlowDraft {
  const saved: Answers = {};
  const omittedFields: string[] = [];
  for (const [id, value] of Object.entries(answers)) {
    if (value === undefined) continue;
    if (isFile(value) || (Array.isArray(value) && value.some(isFile))) omittedFields.push(id);
    else saved[id] = value;
  }
  return {
    formId: config.id,
    version: config.version,
    stepId,
    answers: saved,
    omittedFields,
    savedAt: new Date().toISOString(),
  };
}

export interface ResumePoint {
  /** The step to resume on. */
  stepId: string;
  /** Steps passed through from `start`, ending with `stepId` (a ready-made Back history). */
  history: string[];
  /**
   * Why it stopped there: `"invalid"` (a step's answers are missing or don't validate),
   * `"undecided"` (no `next` rule matches the answers yet) or `"complete"` (every step
   * validates; `stepId` is the last step before submit, usually a review step).
   */
  reason: "invalid" | "undecided" | "complete";
}

/**
 * Where to pick a saved draft back up: walks the flow from `start` with `answers`,
 * validating each step, and stops at the first step that fails validation. When every
 * step passes, stops on the last step before `"$submit"` (it never submits).
 */
export function findResumePoint(config: FormConfig, answers: Answers): ResumePoint {
  const history: string[] = [];
  let stepId = config.start;
  for (;;) {
    history.push(stepId);
    const step = getStep(config, stepId);
    const scope = getAnswersInScope(config, answers, stepId);
    if (!validateStep(step, scope).success) return { stepId, history, reason: "invalid" };
    const next = getNextStepId(step, scope);
    if (next === SUBMIT) return { stepId, history, reason: "complete" };
    // Loops are rejected when a config is parsed; the `includes` check just guarantees
    // this terminates for configs that skipped parsing.
    if (next === undefined || history.includes(next)) {
      return { stepId, history, reason: "undecided" };
    }
    stepId = next;
  }
}

/** One step on the path the answers lead through, for section navs and steppers. */
export interface FlowSection {
  id: string;
  title: string;
  /** 1-based position on the path. */
  number: number;
  step: Step;
  /** The step the user is on. */
  isCurrent: boolean;
  /** In the Back history. */
  isVisited: boolean;
  /** Its answers validate (and so do every earlier step's). */
  isComplete: boolean;
  /** `goToStep` can land here: visited, or every step before it validates. */
  isReachable: boolean;
}

/**
 * The steps the answers lead through, from `start`, each with whether it's complete
 * and whether it can be jumped to. Steps past the first incomplete one aren't
 * reachable, so a section nav can't be used to skip required fields. Steps whose
 * route isn't decided yet (e.g. before a branching answer) aren't listed.
 */
export function getSections(
  config: FormConfig,
  answers: Answers,
  history: readonly string[],
): FlowSection[] {
  const current = history[history.length - 1];
  const resume = findResumePoint(config, answers);
  const complete = new Set(
    resume.reason === "invalid" ? resume.history.slice(0, -1) : resume.history,
  );
  return resolveFlow(config, answers).path.map((id, i) => {
    const step = getStep(config, id);
    const isVisited = history.includes(id);
    return {
      id,
      title: step.title,
      number: i + 1,
      step,
      isCurrent: id === current,
      isVisited,
      isComplete: complete.has(id),
      isReachable: isVisited || resume.history.includes(id),
    };
  });
}

/** Starting answers: every field's `defaultValue`, overridden by `initial`. */
export function getInitialAnswers(config: FormConfig, initial: Answers = {}): Answers {
  const answers: Answers = {};
  for (const step of config.steps) {
    for (const field of step.fields) {
      // Files can't come from JSON, so file fields have no defaultValue.
      if ("defaultValue" in field && field.defaultValue !== undefined) {
        answers[field.id] = field.defaultValue;
      }
    }
  }
  return { ...answers, ...initial };
}

// ---------------------------------------------------------------------------
// Zod validation
// ---------------------------------------------------------------------------

const emptyToUndefined = (v: unknown) => (isEmptyValue(v) ? undefined : v);
const REQUIRED = "Required";

function typed(expected: string) {
  return { error: (iss: { input: unknown }) => (iss.input === undefined ? REQUIRED : expected) };
}

function stringSchema(field: Field): z.ZodType {
  let s =
    field.type === "email"
      ? z.email(typed("Enter a valid email address"))
      : z.string(typed("Expected text"));
  s = s.trim();
  for (const rule of field.validation ?? []) {
    const error = rule.message;
    if (rule.rule === "minLength")
      s = s.min(rule.value, { error: error ?? `Must be at least ${rule.value} characters` });
    if (rule.rule === "maxLength")
      s = s.max(rule.value, { error: error ?? `Must be at most ${rule.value} characters` });
    if (rule.rule === "pattern")
      s = s.regex(new RegExp(rule.value), { error: error ?? "Invalid format" });
  }
  const mask = "mask" in field ? field.mask : undefined;
  if (mask) return s.refine((v) => isMaskComplete(v, mask), { error: "Incomplete" });
  return s;
}

function numberSchema(field: Field): z.ZodType {
  let n = z.number(typed("Must be a number"));
  for (const rule of field.validation ?? []) {
    if (rule.rule === "min")
      n = n.min(rule.value, { error: rule.message ?? `Must be at least ${rule.value}` });
    if (rule.rule === "max")
      n = n.max(rule.value, { error: rule.message ?? `Must be at most ${rule.value}` });
  }
  return z.preprocess((v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v), n);
}

/** True for browser `File`s (and anything File-shaped: a Blob with a name). */
export function isFile(value: unknown): value is File {
  return typeof Blob !== "undefined" && value instanceof Blob && "name" in value;
}

/** Human-readable size: 512 B, 1.5 KB, 5 MB. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let size = bytes / 1024;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit++;
  }
  return `${Number(size.toFixed(1))} ${units[unit]}`;
}

/**
 * Whether a file matches an HTML-style `accept` list: extensions (".pdf"),
 * exact MIME types ("application/pdf") or wildcards ("image/*").
 */
export function fileMatchesAccept(file: Pick<File, "name" | "type">, accept: string): boolean {
  const tokens = accept
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return tokens.some((t) =>
    t.startsWith(".")
      ? name.endsWith(t)
      : t.endsWith("/*")
        ? type.startsWith(t.slice(0, -1))
        : type === t,
  );
}

function fileSchema(field: Extract<Field, { type: "file" }>): z.ZodType {
  const maxFiles = field.multiple ? field.maxFiles : 1;
  let files = z.array(
    z.custom<File>(isFile, { error: "Expected a file" }),
    typed("Expected a list of files"),
  );
  if (maxFiles !== undefined) {
    files = files.max(maxFiles, {
      error: maxFiles === 1 ? "Choose one file" : `Choose at most ${maxFiles} files`,
    });
  }
  return files.superRefine((list, ctx) => {
    for (const file of list) {
      if (field.accept && !fileMatchesAccept(file, field.accept)) {
        ctx.addIssue({ code: "custom", message: `${file.name} isn't an allowed file type` });
        return;
      }
      if (field.maxSize !== undefined && file.size > field.maxSize) {
        ctx.addIssue({
          code: "custom",
          message: `${file.name} is larger than ${formatFileSize(field.maxSize)}`,
        });
        return;
      }
    }
  });
}

/** The Zod schema for one field's answer. */
export function buildFieldSchema(field: Field): z.ZodType {
  if (field.type === "checkbox") {
    return field.required ? z.literal(true, { error: REQUIRED }) : z.boolean().optional();
  }

  let schema: z.ZodType;
  switch (field.type) {
    case "number":
      schema = numberSchema(field);
      break;
    case "file":
      schema = fileSchema(field);
      break;
    case "select":
    case "radio":
      schema = z.enum(
        field.options.map((o) => o.value) as [string, ...string[]],
        typed("Choose one of the options"),
      );
      break;
    default:
      schema = stringSchema(field);
  }

  return z.preprocess(emptyToUndefined, field.required ? schema : schema.optional());
}

/**
 * Zod object schema for the fields currently visible on `step`. Hidden fields are
 * left out, so they're never required. Works with any Zod-aware tool
 * (e.g. react-hook-form's zodResolver).
 */
export function buildStepSchema(step: Step, answers: Answers) {
  const shape: Record<string, z.ZodType> = {};
  for (const field of getVisibleFields(step, answers)) shape[field.id] = buildFieldSchema(field);
  return z.object(shape);
}

export type StepValidation =
  | { success: true; data: Answers; errors: Record<string, never> }
  | { success: false; data?: undefined; errors: FieldErrors };

export function validateStep(step: Step, answers: Answers): StepValidation {
  const result = buildStepSchema(step, answers).safeParse(answers);
  if (result.success) return { success: true, data: result.data, errors: {} };

  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path[0]);
    errors[key] ??= issue.message;
  }
  return { success: false, errors };
}

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------

export interface ReviewItem {
  stepId: string;
  stepTitle: string;
  fields: { id: string; label: string; value: unknown; displayValue: string }[];
}

/** Answered steps and fields on the current path, with display values for a review screen. */
export function getReview(config: FormConfig, answers: Answers): ReviewItem[] {
  const flow = resolveFlow(config, answers);
  return flow.path
    .map((id) => getStep(config, id))
    .filter((step) => step.type !== "review")
    .map((step) => ({
      stepId: step.id,
      stepTitle: step.title,
      fields: step.fields
        .filter((f) => f.id in flow.answers)
        .map((f) => ({
          id: f.id,
          label: f.label,
          value: flow.answers[f.id],
          displayValue: formatValue(f, flow.answers[f.id]),
        })),
    }))
    .filter((item) => item.fields.length > 0);
}

function formatValue(field: Field, value: unknown): string {
  if (isEmptyValue(value)) return "—";
  if (field.type === "checkbox") return value ? "Yes" : "No";
  if (field.type === "file" && Array.isArray(value)) {
    return value.map((f) => (isFile(f) ? f.name : String(f))).join(", ");
  }
  if (field.type === "select" || field.type === "radio") {
    return field.options.find((o) => o.value === value)?.label ?? String(value);
  }
  return String(value);
}

/**
 * Answers as `FormData`, for submitting forms with file fields (Files don't survive
 * JSON.stringify). Files and lists of files are appended under the field id, one entry
 * each; other values are stringified; empty values are skipped.
 *
 *   onSubmit={(answers) => fetch("/apply", { method: "POST", body: toFormData(answers) })}
 */
export function toFormData(answers: Answers): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(answers)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item === undefined || item === null) continue;
      if (isFile(item)) data.append(key, item, item.name);
      else data.append(key, typeof item === "object" ? JSON.stringify(item) : String(item));
    }
  }
  return data;
}

function pick(answers: Answers, keys: string[]): Answers {
  const out: Answers = {};
  for (const k of keys) if (k in answers) out[k] = answers[k];
  return out;
}
