import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ChangeEvent,
  type ComponentType,
  type FormEvent,
  type FormHTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import {
  getSections,
  type Answers,
  type FieldErrors,
  type FlowDraft,
  type FlowSection,
  type ResumePoint,
  type ReviewItem,
} from "../engine";
import type { FlowManager, FlowSnapshot, SubmitStatus } from "../manager";
import type { Field, FieldType, FormConfig, Step } from "../schema";
import { useFlowManager, type UseFormFlowOptions } from "./useFormFlow";
import { useMaskInput } from "./useMaskInput";

// ---------------------------------------------------------------------------
// Field component contract
// ---------------------------------------------------------------------------

/**
 * The config entry for a given field type, e.g. `FieldOfType<"select">` has `options`.
 * (Some schema variants cover several types, so narrow each variant rather than Extract.)
 */
export type FieldOfType<T extends FieldType> = NarrowField<Field, T>;
type NarrowField<F, T> = F extends { type: infer U }
  ? [Extract<U, T>] extends [never]
    ? never
    : F & { type: Extract<U, T> }
  : never;

/** What an answer looks like for each field type. */
export type FieldValue<F extends Field = Field> = F extends { type: "number" }
  ? number | undefined
  : F extends { type: "checkbox" }
    ? boolean | undefined
    : F extends { type: "file" }
      ? File[] | undefined
      : string | undefined;

type InputType = "text" | "email" | "tel" | "number";

/**
 * Ready-made props for a native `<input>`: value, change handling (including input
 * masks and caret position), placeholder, a11y attributes. Spread them and style away.
 */
export interface NativeInputProps {
  ref: Ref<HTMLInputElement>;
  id: string;
  name: string;
  type: InputType;
  value: string | number;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onBlur: () => void;
  placeholder?: string;
  inputMode?: "numeric";
  required: boolean;
  "aria-invalid": boolean;
  "aria-describedby"?: string;
}

/**
 * Ready-made props for a native `<input type="file">`. File inputs can't be controlled,
 * so this one only reports picks: with `multiple`, new picks are added to the current
 * list (duplicates skipped); otherwise they replace it. Render the chosen files from
 * `value`, and remove one with `onChange(value.filter(...))`.
 */
export interface FileInputProps {
  id: string;
  name: string;
  type: "file";
  accept?: string;
  multiple: boolean;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onBlur: () => void;
  required: boolean;
  "aria-invalid": boolean;
  "aria-describedby"?: string;
}

/** Props every registered field component receives. */
export interface FieldComponentProps<F extends Field = Field> {
  /** This field's config entry: label, options, placeholder, mask, … */
  field: F;
  value: FieldValue<F>;
  onChange: (value: FieldValue<F>) => void;
  /** Call on blur to validate this field early (empty fields aren't flagged until Next). */
  onBlur: () => void;
  error?: string;
  required: boolean;
  /** Stable DOM id for the control: use as `<label htmlFor>` target. */
  id: string;
  /** DOM id for the error message, wired into `aria-describedby`. */
  errorId: string;
  /**
   * For text-like and number fields: spread onto an `<input>` to get masking and a11y for
   * free. For file fields: spread onto an `<input type="file">` (see FileInputProps).
   */
  inputProps: F extends { type: InputType }
    ? NativeInputProps
    : F extends { type: "file" }
      ? FileInputProps
      : undefined;
}

/**
 * Your input components, keyed by field `type`. The engine renders the right one for
 * each visible field. Only the types your configs use are required.
 */
export type FieldComponents = {
  [T in FieldType]?: ComponentType<FieldComponentProps<FieldOfType<T>>>;
};

/** Identity helper that type-checks a component registry. */
export function defineFieldComponents<C extends FieldComponents>(components: C): C {
  return components;
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

interface FlowContextValue {
  manager: FlowManager;
  components: FieldComponents;
  /** Per-field overrides, by field id. */
  fieldComponents: Record<string, ComponentType<FieldComponentProps<never>>>;
  idPrefix: string;
}

const FlowContext = createContext<FlowContextValue | null>(null);

export interface FlowManagerProviderProps extends UseFormFlowOptions {
  /** The form definition (parse JSON with `parseFormConfig` first). A new config starts a fresh flow. */
  config: FormConfig;
  /** Your input components keyed by field type. */
  components: FieldComponents;
  /** Override the component for specific fields, by field id. */
  fieldComponents?: Record<string, ComponentType<FieldComponentProps<never>>>;
  /** Supply your own FlowManager (e.g. created outside React); `config`/options are then ignored. */
  manager?: FlowManager;
  children: ReactNode;
}

/**
 * Runs a form flow: owns answers, steps, validation and submission, and renders
 * fields with your components. Read state anywhere below it with the `useFlow*` hooks.
 *
 * ```tsx
 * <FlowManagerProvider config={config} components={components} onSubmit={mutation.mutateAsync}>
 *   <FlowForm>
 *     <StepHeader />   // uses useFlowStep()
 *     <FlowFields />   // renders the current step's visible fields
 *     <NavButtons />   // uses useFlowNavigation()
 *   </FlowForm>
 * </FlowManagerProvider>
 * ```
 */
export function FlowManagerProvider({
  config,
  components,
  fieldComponents = {},
  manager: external,
  initialAnswers,
  fastForward,
  draft,
  onDraftChange,
  onSubmit,
  children,
}: FlowManagerProviderProps) {
  const owned = useFlowManager(config, {
    initialAnswers,
    fastForward,
    draft,
    onDraftChange,
    onSubmit,
  });
  const manager = external ?? owned;
  const idPrefix = useId();
  const value = useMemo(
    () => ({ manager, components, fieldComponents, idPrefix }),
    [manager, components, fieldComponents, idPrefix],
  );
  return <FlowContext.Provider value={value}>{children}</FlowContext.Provider>;
}

function useFlowContext(): FlowContextValue {
  const ctx = useContext(FlowContext);
  if (!ctx)
    throw new Error("useFlow* hooks and Flow components must be used inside <FlowManagerProvider>");
  return ctx;
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

/** The FlowManager itself, for imperative use (`setAnswers`, `reset`, `getSubmission`, …). */
export function useFlowManagerInstance(): FlowManager {
  return useFlowContext().manager;
}

/**
 * Subscribe to any slice of flow state. Re-renders only when the selected value changes
 * (by `Object.is`), so select primitives or parts of the snapshot, not new objects.
 */
export function useFlowSelector<T>(selector: (state: FlowSnapshot) => T): T {
  const { manager } = useFlowContext();
  const get = () => selector(manager.getSnapshot());
  return useSyncExternalStore(manager.subscribe, get, get);
}

/** The whole snapshot plus actions. Re-renders on every change; prefer the narrower hooks. */
export function useFlow() {
  const manager = useFlowManagerInstance();
  const state = useFlowSelector((s) => s);
  return { ...state, ...actions(manager) };
}

export interface FlowStepInfo {
  step: Step;
  /** 1-based position in the user's history. */
  number: number;
  /** Steps the current answers lead through (length = best estimate of total). */
  path: string[];
  /** Index of this step in `path`, for progress bars. */
  pathIndex: number;
  isFirstStep: boolean;
  isLastStep: boolean;
  isReview: boolean;
}

/** The current step and where it sits in the flow. */
export function useFlowStep(): FlowStepInfo {
  const step = useFlowSelector((s) => s.step);
  const history = useFlowSelector((s) => s.history);
  const path = useFlowSelector((s) => s.path);
  const isLastStep = useFlowSelector((s) => s.isLastStep);
  return useMemo(
    () => ({
      step,
      number: history.length,
      path,
      pathIndex: path.indexOf(step.id),
      isFirstStep: history.length === 1,
      isLastStep,
      isReview: step.type === "review",
    }),
    [step, history, path, isLastStep],
  );
}

/** Fields to render on the current step (already filtered by `visibleWhen`). */
export function useFlowFields(): Field[] {
  return useFlowSelector((s) => s.fields);
}

export interface FlowFieldState<F extends Field = Field> {
  field: F;
  value: FieldValue<F>;
  error: string | undefined;
  /** False when `visibleWhen` hides it or it's not on the current step. */
  visible: boolean;
  setValue: (value: FieldValue<F>) => void;
  validate: () => boolean;
}

/** One field's config, value, error and setter. Re-renders only when that field changes. */
export function useFlowField<F extends Field = Field>(fieldId: string): FlowFieldState<F> {
  const { manager } = useFlowContext();
  const field = useMemo(() => {
    const found = manager.config.steps.flatMap((s) => s.fields).find((f) => f.id === fieldId);
    if (!found) throw new Error(`Unknown field "${fieldId}"`);
    return found as F;
  }, [manager, fieldId]);
  const value = useFlowSelector((s) => s.answers[fieldId]) as FieldValue<F>;
  const error = useFlowSelector((s) => s.errors[fieldId]);
  const visible = useFlowSelector((s) => s.fields.some((f) => f.id === fieldId));
  const setValue = useCallback(
    (v: FieldValue<F>) => manager.setAnswer(fieldId, v),
    [manager, fieldId],
  );
  const validate = useCallback(() => manager.validateField(fieldId), [manager, fieldId]);
  return { field, value, error, visible, setValue, validate };
}

/** All answers so far. */
export function useFlowAnswers(): Answers {
  return useFlowSelector((s) => s.answers);
}

/** Errors on the current step, by field id. */
export function useFlowErrors(): FieldErrors {
  return useFlowSelector((s) => s.errors);
}

/** Answered fields grouped by step, for a review step. */
export function useFlowReview(): ReviewItem[] {
  return useFlowSelector((s) => s.review);
}

export interface FlowSections {
  /** The steps the answers lead through, with completion and reachability. */
  sections: FlowSection[];
  /** The current section. */
  current: FlowSection | undefined;
  /** Jump to a reachable section (see FlowManager.goToStep). */
  goTo: (stepId: string) => void;
}

/**
 * For a section nav, stepper or "Jump to section" select: every step on the route the
 * answers take, whether it's complete, and whether it can be jumped to. Forward jumps
 * are allowed only up to the first incomplete step.
 *
 *   const { sections, goTo } = useFlowSections();
 *   sections.map((s) => (
 *     <button key={s.id} disabled={!s.isReachable} onClick={() => goTo(s.id)}>
 *       {s.number}. {s.title} {s.isComplete && "✓"}
 *     </button>
 *   ));
 */
export function useFlowSections(): FlowSections {
  const manager = useFlowManagerInstance();
  const config = useFlowSelector((s) => s.config);
  const answers = useFlowSelector((s) => s.answers);
  const history = useFlowSelector((s) => s.history);
  return useMemo(() => {
    const sections = getSections(config, answers, history);
    return { sections, current: sections.find((s) => s.isCurrent), goTo: manager.goToStep };
  }, [manager, config, answers, history]);
}

export interface FlowNavigation {
  next: () => Promise<boolean>;
  back: () => void;
  goToStep: (stepId: string) => void;
  /** Whether `goToStep(stepId)` would succeed. */
  canGoToStep: (stepId: string) => boolean;
  /** Jump to where the answers run out (see FlowManager.fastForward). */
  fastForward: () => ResumePoint;
  /** The flow so far as a JSON-safe draft (see FlowManager.saveDraft). */
  saveDraft: () => FlowDraft;
  reset: (initialAnswers?: Answers) => void;
  canGoBack: boolean;
  isLastStep: boolean;
  status: SubmitStatus;
  isSubmitting: boolean;
  submitError: unknown;
}

/** Buttons' worth of state: next/back, whether the next click submits, submit status. */
export function useFlowNavigation(): FlowNavigation {
  const manager = useFlowManagerInstance();
  const canGoBack = useFlowSelector((s) => s.canGoBack);
  const isLastStep = useFlowSelector((s) => s.isLastStep);
  const status = useFlowSelector((s) => s.status);
  const submitError = useFlowSelector((s) => s.submitError);
  return useMemo(
    () => ({
      ...actions(manager),
      canGoBack,
      isLastStep,
      status,
      isSubmitting: status === "submitting",
      submitError,
    }),
    [manager, canGoBack, isLastStep, status, submitError],
  );
}

export interface SaveDraftState {
  /** Build a draft of the flow so far and hand it to your save function. Resolves to the
   * saved draft, or undefined if saving failed (see `error`) or a save is in flight. */
  save: () => Promise<FlowDraft | undefined>;
  isSaving: boolean;
  /** When the last successful save happened (this session). */
  lastSavedAt: Date | null;
  /** True when answers changed since the last successful save (or nothing saved yet). */
  isDirty: boolean;
  /** What the last save threw or rejected with; cleared on the next success. */
  error: unknown;
}

/**
 * State for a "Save draft" button: `save()` builds the draft from the provider's state
 * (no need to collect values from your inputs) and passes it to `onSave`, which can be
 * async, e.g. a TanStack Query `mutateAsync` or a localStorage write.
 *
 *   const { save, isSaving, isDirty } = useSaveDraft((draft) => api.saveDraft(draft));
 *   <button type="button" onClick={save} disabled={isSaving || !isDirty}>Save draft</button>
 */
export function useSaveDraft(onSave: (draft: FlowDraft) => unknown): SaveDraftState {
  const manager = useFlowManagerInstance();
  const answers = useFlowSelector((s) => s.answers);
  const [savedAnswers, setSavedAnswers] = useState<Answers | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [error, setError] = useState<unknown>(null);
  const saving = useRef(false);
  const latestOnSave = useRef(onSave);
  useEffect(() => {
    latestOnSave.current = onSave;
  });

  const save = useCallback(async () => {
    if (saving.current) return undefined;
    saving.current = true;
    setIsSaving(true);
    const snapshotAnswers = manager.getSnapshot().answers;
    const draft = manager.saveDraft();
    try {
      await latestOnSave.current(draft);
      setSavedAnswers(snapshotAnswers);
      setLastSavedAt(new Date(draft.savedAt));
      setError(null);
      return draft;
    } catch (e) {
      setError(e);
      return undefined;
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }, [manager]);

  return { save, isSaving, lastSavedAt, isDirty: answers !== savedAnswers, error };
}

function actions(manager: FlowManager) {
  return {
    setAnswer: manager.setAnswer,
    setAnswers: manager.setAnswers,
    validateField: manager.validateField,
    next: manager.next,
    back: manager.back,
    goToStep: manager.goToStep,
    canGoToStep: manager.canGoToStep,
    fastForward: manager.fastForward,
    saveDraft: manager.saveDraft,
    reset: manager.reset,
  };
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

/** Renders every visible field on the current step with your registered components. */
export function FlowFields() {
  const fields = useFlowFields();
  return (
    <>
      {fields.map((f) => (
        <FlowField key={f.id} id={f.id} />
      ))}
    </>
  );
}

/**
 * Renders one field by id with its registered component (for hand-placed layouts).
 * Renders nothing when the field is hidden or not on the current step.
 */
export function FlowField({ id }: { id: string }) {
  const { components, fieldComponents, idPrefix } = useFlowContext();
  const { field, value, error, visible, setValue, validate } = useFlowField(id);

  const domId = `${idPrefix}-${field.id}`;
  const errorId = `${domId}-error`;
  const isText = field.type === "text" || field.type === "email" || field.type === "tel";
  const masked = useMaskInput({
    mask: isText && "mask" in field ? field.mask : undefined,
    placeholder: "placeholder" in field ? field.placeholder : undefined,
    value: typeof value === "string" || typeof value === "number" ? String(value) : "",
    onChange: (v) => setValue(v),
  });

  if (!visible) return null;

  const Component = (fieldComponents[field.id] ?? components[field.type]) as
    ComponentType<FieldComponentProps> | undefined;
  if (!Component) {
    throw new Error(
      `No component registered for field type "${field.type}" (field "${field.id}"). ` +
        `Add one to FlowManagerProvider's \`components\`.`,
    );
  }

  const required = field.required ?? false;
  const a11y = {
    id: domId,
    name: field.id,
    onBlur: () => void validate(),
    required,
    "aria-invalid": Boolean(error),
    "aria-describedby": error ? errorId : undefined,
  };
  let inputProps: NativeInputProps | FileInputProps | undefined;
  if (isText) {
    inputProps = { ...a11y, ...masked, type: field.type as InputType };
  } else if (field.type === "number") {
    inputProps = {
      ...a11y,
      ref: masked.ref,
      type: "number",
      value: (value as number | undefined) ?? "",
      placeholder: field.placeholder,
      onChange: (e) => setValue(e.target.value === "" ? undefined : e.target.valueAsNumber),
    };
  } else if (field.type === "file") {
    const multiple = field.multiple ?? false;
    inputProps = {
      ...a11y,
      type: "file",
      accept: field.accept,
      multiple,
      onChange: (e) => {
        const picked = Array.from(e.target.files ?? []);
        e.target.value = ""; // so picking the same file again still fires a change
        if (picked.length === 0) return;
        setValue(multiple ? mergeFiles(value as File[] | undefined, picked) : picked.slice(0, 1));
        void validate();
      },
    };
  }

  return (
    <Component
      field={field}
      value={value}
      onChange={setValue}
      onBlur={a11y.onBlur}
      error={error}
      required={required}
      id={domId}
      errorId={errorId}
      inputProps={inputProps}
    />
  );
}

export interface FlowFormProps extends Omit<FormHTMLAttributes<HTMLFormElement>, "onSubmit"> {
  /** Defaults to `<FlowFields />`. */
  children?: ReactNode;
  /**
   * Accessibility defaults (on unless `false`): when a step fails validation, focus its
   * first invalid field; when the step changes, focus the new step's first field and
   * announce "Step N: Title" to screen readers.
   */
  manageFocus?: boolean;
}

/** A `<form>` whose submit (Enter, or a `type="submit"` button) runs `next()`. */
export function FlowForm({
  children,
  noValidate = true,
  manageFocus = true,
  ...rest
}: FlowFormProps) {
  const manager = useFlowManagerInstance();
  const { idPrefix } = useFlowContext();
  const { step, number } = useFlowStep();
  const form = useRef<HTMLFormElement>(null);
  const [announcement, setAnnouncement] = useState("");

  const focusField = (fieldId: string | undefined) => {
    if (!fieldId || !form.current) return;
    const el = form.current.ownerDocument.getElementById(`${idPrefix}-${fieldId}`);
    if (!el || !form.current.contains(el)) return;
    el.focus();
    // Group controls (e.g. a radio group) may put the id on a non-focusable wrapper.
    if (el.ownerDocument.activeElement !== el) {
      el.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    }
  };

  // Move focus and announce when the step changes (not on first render).
  const shownStep = useRef(step.id);
  useEffect(() => {
    if (!manageFocus || shownStep.current === step.id) return;
    shownStep.current = step.id;
    setAnnouncement(`Step ${number}: ${step.title}`);
    focusField(manager.getSnapshot().fields[0]?.id);
    // focusField only reads refs and the manager; re-run on step changes alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manageFocus, step.id, number, step.title, manager]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void manager.next().then((advanced) => {
      if (advanced || !manageFocus) return;
      const { fields, errors } = manager.getSnapshot();
      focusField(fields.find((f) => errors[f.id])?.id);
    });
  };

  return (
    <form {...rest} ref={form} noValidate={noValidate} onSubmit={onSubmit}>
      {children ?? <FlowFields />}
      {manageFocus && (
        <div role="status" aria-live="polite" style={visuallyHidden}>
          {announcement}
        </div>
      )}
    </form>
  );
}

const FOCUSABLE =
  'input:not([type="hidden"]):not([disabled]), select, textarea, button:not([disabled]), [tabindex]:not([tabindex="-1"])';

const visuallyHidden: CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
  border: 0,
};

const fileKey = (f: File) => `${f.name}:${f.size}:${f.lastModified}`;

function mergeFiles(current: File[] = [], picked: File[]): File[] {
  const seen = new Set(current.map(fileKey));
  return [...current, ...picked.filter((f) => !seen.has(fileKey(f)))];
}
