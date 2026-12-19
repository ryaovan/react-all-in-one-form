import {
  buildFieldSchema,
  createDraft,
  findResumePoint,
  getAnswersInScope,
  getInitialAnswers,
  getNextStepId,
  getReview,
  getStep,
  getSubmission,
  getVisibleFields,
  isEmptyValue,
  resolveFlow,
  validateStep,
  type Answers,
  type FieldErrors,
  type FlowDraft,
  type ResumePoint,
  type ReviewItem,
} from "./engine";
import { SUBMIT, type Field, type FormConfig, type Step } from "./schema";

export type SubmitStatus = "idle" | "submitting" | "success" | "error";

export interface FlowManagerOptions {
  /** Pre-filled answers (e.g. a saved draft). Overrides each field's `defaultValue`. */
  initialAnswers?: Answers;
  /**
   * Start on the step where `initialAnswers` run out instead of on `start`: the first
   * step that doesn't validate, or the last step before submit when they're complete.
   * See `fastForward()`.
   */
  fastForward?: boolean;
  /**
   * A draft from `saveDraft()` / `onDraftChange` to resume: its answers are loaded
   * (on top of `initialAnswers`) and the flow fast-forwards to where they run out.
   * Ignored when it was saved from a form with a different `id`.
   */
  draft?: FlowDraft | null;
  /**
   * Called with a fresh draft whenever answers or the current step change: autosave it
   * (debounce if you write to a server). Not called after a successful submit.
   */
  onDraftChange?: (draft: FlowDraft) => void;
  /**
   * Called with the cleaned answers (hidden / abandoned-branch fields removed).
   * May return a promise: TanStack Query's `mutation.mutateAsync` drops straight in.
   */
  onSubmit?: (answers: Answers) => unknown;
}

/**
 * Everything about where the user is in the flow. Immutable: each change produces a
 * new snapshot, and unchanged parts keep their identity (so selectors can compare by `===`).
 */
export interface FlowSnapshot {
  config: FormConfig;
  /** All answers given so far, including ones on branches the user backed out of. */
  answers: Answers;
  /** Field id -> message, for the current step. */
  errors: FieldErrors;
  /** Steps visited, oldest first; the last one is the current step. */
  history: string[];
  step: Step;
  /** Fields to render on the current step, already filtered by `visibleWhen`. */
  fields: Field[];
  /** Where `next()` will go: a step id, `"$submit"`, or undefined if no rule matches yet. */
  nextStepId: string | undefined;
  /** True when `next()` will submit. */
  isLastStep: boolean;
  canGoBack: boolean;
  /** Steps the current answers lead through, from the start (for progress indicators). */
  path: string[];
  /** Answered fields grouped by step, for a `type: "review"` step. Empty on other steps. */
  review: ReviewItem[];
  status: SubmitStatus;
  submitError: unknown;
}

type Listener = () => void;

/**
 * The flow's state machine: holds answers and the step history, validates with Zod,
 * moves between steps by the config's rules, and submits. Framework-agnostic: React
 * subscribes via `FlowManagerProvider` / `useFormFlow`, but it works on its own too.
 */
export class FlowManager {
  readonly config: FormConfig;
  private onSubmit: FlowManagerOptions["onSubmit"];
  private onDraftChange: FlowManagerOptions["onDraftChange"];
  private snapshot: FlowSnapshot;
  private listeners = new Set<Listener>();

  constructor(config: FormConfig, options: FlowManagerOptions = {}) {
    this.config = config;
    this.onSubmit = options.onSubmit;
    const draft = options.draft?.formId === config.id ? options.draft : undefined;
    this.snapshot = this.derive(
      {
        answers: getInitialAnswers(config, { ...options.initialAnswers, ...draft?.answers }),
        history: [config.start],
        errors: {},
        status: "idle",
        submitError: null,
      },
      undefined,
    );
    if (options.fastForward || draft) this.fastForward();
    // Set after the initial fast-forward so constructing a manager doesn't "save" anything.
    this.onDraftChange = options.onDraftChange;
  }

  // --- subscription (useSyncExternalStore-compatible; arrow fns so they can be passed around)

  getSnapshot = (): FlowSnapshot => this.snapshot;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Swap the submit handler without resetting state (e.g. a new closure each render). */
  setOnSubmit(onSubmit: FlowManagerOptions["onSubmit"]) {
    this.onSubmit = onSubmit;
  }

  /** Swap the autosave handler without resetting state. */
  setOnDraftChange(onDraftChange: FlowManagerOptions["onDraftChange"]) {
    this.onDraftChange = onDraftChange;
  }

  // --- actions

  setAnswer = (fieldId: string, value: unknown) => {
    this.setAnswers({ [fieldId]: value });
  };

  setAnswers = (values: Answers) => {
    const s = this.snapshot;
    const changed = Object.keys(values).filter((k) => !Object.is(s.answers[k], values[k]));
    if (changed.length === 0) return;
    const errors = omit(s.errors, changed);
    this.update({ answers: { ...s.answers, ...values }, errors });
  };

  /**
   * Check one field on its own (e.g. on blur) and show or clear its error. Empty fields
   * aren't flagged here, so tabbing through a form doesn't light it up with "Required".
   */
  validateField = (fieldId: string): boolean => {
    const s = this.snapshot;
    const field = s.fields.find((f) => f.id === fieldId);
    if (!field) return true;
    const value = s.answers[fieldId];
    if (isEmptyValue(value)) return !(fieldId in s.errors);
    const result = buildFieldSchema(field).safeParse(value);
    const message = result.success ? undefined : result.error.issues[0]?.message;
    if (message === s.errors[fieldId]) return result.success;
    this.update({
      errors: message ? { ...s.errors, [fieldId]: message } : omit(s.errors, [fieldId]),
    });
    return result.success;
  };

  /** Validate the current step, then move on (or submit). Resolves to whether it advanced. */
  next = async (): Promise<boolean> => {
    const s = this.snapshot;
    if (s.status === "submitting") return false;
    const result = validateStep(s.step, this.scope(s));
    if (!result.success) {
      this.update({ errors: result.errors });
      return false;
    }
    if (s.nextStepId === undefined) {
      throw new Error(`Step "${s.step.id}" has no "next" rule matching the current answers`);
    }

    if (s.nextStepId !== SUBMIT) {
      this.update({ errors: {}, history: [...s.history, s.nextStepId] });
      return true;
    }

    this.update({ errors: {}, status: "submitting", submitError: null });
    try {
      await this.onSubmit?.(getSubmission(this.config, this.snapshot.answers));
      this.update({ status: "success" });
      return true;
    } catch (error) {
      this.update({ status: "error", submitError: error });
      return false;
    }
  };

  back = () => {
    const { history } = this.snapshot;
    if (history.length > 1) this.update({ errors: {}, history: history.slice(0, -1) });
  };

  /**
   * Jump to a step: back to one already visited (e.g. "Edit" links on a review step),
   * or forward to one whose earlier steps all validate (e.g. a section nav). Going
   * forward rebuilds the history along the route the answers take, so Back still works.
   * Throws for a step that can't be reached yet; check with `canGoToStep`.
   */
  goToStep = (stepId: string) => {
    const { history } = this.snapshot;
    const i = history.lastIndexOf(stepId);
    if (i >= 0) {
      if (i < history.length - 1) this.update({ errors: {}, history: history.slice(0, i + 1) });
      return;
    }
    const route = findResumePoint(this.config, this.snapshot.answers).history;
    const j = route.indexOf(stepId);
    if (j < 0) {
      throw new Error(
        `Can't go to "${stepId}": it hasn't been visited and the steps before it aren't complete`,
      );
    }
    this.update({ errors: {}, history: route.slice(0, j + 1) });
  };

  /** Whether `goToStep(stepId)` would succeed. */
  canGoToStep = (stepId: string): boolean =>
    this.snapshot.history.includes(stepId) ||
    findResumePoint(this.config, this.snapshot.answers).history.includes(stepId);

  /**
   * Jump to where the answers run out, e.g. to resume a saved draft: the first step
   * whose answers are missing or invalid, or the last step before submit (usually a
   * review step) when everything validates. The steps passed become the history, so
   * Back works as if the user had clicked through them. No errors are shown.
   */
  fastForward = (): ResumePoint => {
    const point = findResumePoint(this.config, this.snapshot.answers);
    this.update({ history: point.history, errors: {} });
    return point;
  };

  /**
   * The flow so far as a JSON-safe draft (answers, current step, form id and version).
   * Files can't be saved: they're dropped and listed in `omittedFields`.
   */
  saveDraft = (): FlowDraft => {
    const s = this.snapshot;
    return createDraft(this.config, s.answers, s.step.id);
  };

  /** Start over with fresh (or given) answers. */
  reset = (initialAnswers?: Answers) => {
    this.update({
      answers: getInitialAnswers(this.config, initialAnswers),
      history: [this.config.start],
      errors: {},
      status: "idle",
      submitError: null,
    });
  };

  /** Answers that would be submitted right now. */
  getSubmission = (): Answers => getSubmission(this.config, this.snapshot.answers);

  // --- internals

  private scope(s: Pick<FlowSnapshot, "answers" | "step">) {
    return getAnswersInScope(this.config, s.answers, s.step.id);
  }

  private update(patch: Partial<Base>) {
    const prev = this.snapshot;
    this.snapshot = this.derive({ ...base(prev), ...patch }, prev);
    for (const listener of this.listeners) listener();
    const s = this.snapshot;
    const moved = s.answers !== prev.answers || s.history !== prev.history;
    if (moved && s.status !== "success") this.onDraftChange?.(this.saveDraft());
  }

  private derive(b: Base, prev: FlowSnapshot | undefined): FlowSnapshot {
    const stepId = b.history[b.history.length - 1]!;
    const step = getStep(this.config, stepId);
    const scope = getAnswersInScope(this.config, b.answers, stepId);
    const nextStepId = getNextStepId(step, scope);
    const path = resolveFlow(this.config, b.answers).path;
    const fields = getVisibleFields(step, scope);

    return {
      ...b,
      config: this.config,
      step,
      // Keep identities when nothing changed so subscribers don't re-render needlessly.
      fields: prev && sameItems(prev.fields, fields) ? prev.fields : fields,
      path: prev && sameItems(prev.path, path) ? prev.path : path,
      nextStepId,
      isLastStep: nextStepId === SUBMIT,
      canGoBack: b.history.length > 1,
      review: step.type === "review" ? getReview(this.config, b.answers) : EMPTY,
    };
  }
}

type Base = Pick<FlowSnapshot, "answers" | "history" | "errors" | "status" | "submitError">;
const base = ({ answers, history, errors, status, submitError }: FlowSnapshot): Base => ({
  answers,
  history,
  errors,
  status,
  submitError,
});

const EMPTY: ReviewItem[] = [];

function sameItems<T>(a: readonly T[], b: readonly T[]) {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

function omit<T extends Record<string, unknown>>(obj: T, keys: string[]): T {
  if (!keys.some((k) => k in obj)) return obj;
  const out = { ...obj };
  for (const k of keys) delete out[k];
  return out;
}
