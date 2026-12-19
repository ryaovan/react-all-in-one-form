import { useCallback, useMemo, useState } from "react";
import {
  getAnswersInScope,
  getInitialAnswers,
  getNextStepId,
  getReview,
  getStep,
  getSubmission,
  getVisibleFields,
  resolveFlow,
  validateStep,
  type Answers,
  type FieldErrors,
} from "../engine";
import { SUBMIT, type FormConfig } from "../schema";

export type SubmitStatus = "idle" | "submitting" | "success" | "error";

export interface UseFormFlowOptions {
  /** Pre-filled answers (e.g. a saved draft). Overrides each field's `defaultValue`. */
  initialAnswers?: Answers;
  /**
   * Called with the cleaned answers (hidden / abandoned-branch fields removed).
   * May return a promise: pass TanStack Query's `mutation.mutateAsync` straight in.
   */
  onSubmit: (answers: Answers) => unknown;
}

export function useFormFlow(config: FormConfig, options: UseFormFlowOptions) {
  const { onSubmit, initialAnswers } = options;

  const [answers, setAnswers] = useState<Answers>(() => getInitialAnswers(config, initialAnswers));
  const [history, setHistory] = useState<string[]>([config.start]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [status, setStatus] = useState<SubmitStatus>("idle");
  const [submitError, setSubmitError] = useState<unknown>(null);

  const stepId = history[history.length - 1]!;
  const step = getStep(config, stepId);
  const scope = useMemo(
    () => getAnswersInScope(config, answers, stepId),
    [config, answers, stepId],
  );
  const fields = useMemo(() => getVisibleFields(step, scope), [step, scope]);
  const nextStepId = getNextStepId(step, scope);
  const flow = useMemo(() => resolveFlow(config, answers), [config, answers]);
  const review = useMemo(
    () => (step.type === "review" ? getReview(config, answers) : []),
    [config, answers, step.type],
  );

  const setAnswer = useCallback((fieldId: string, value: unknown) => {
    setAnswers((prev) => ({ ...prev, [fieldId]: value }));
    setErrors((prev) => {
      if (!(fieldId in prev)) return prev;
      const { [fieldId]: _, ...rest } = prev;
      return rest;
    });
  }, []);

  /** Validate the current step, then move on (or submit). Resolves to whether it advanced. */
  const next = useCallback(async (): Promise<boolean> => {
    const result = validateStep(step, scope);
    if (!result.success) {
      setErrors(result.errors);
      return false;
    }
    setErrors({});

    if (nextStepId === undefined) {
      throw new Error(`Step "${step.id}" has no "next" rule matching the current answers`);
    }

    if (nextStepId === SUBMIT) {
      setStatus("submitting");
      setSubmitError(null);
      try {
        await onSubmit(getSubmission(config, answers));
        setStatus("success");
        return true;
      } catch (err) {
        setSubmitError(err);
        setStatus("error");
        return false;
      }
    }

    setHistory((h) => [...h, nextStepId]);
    return true;
  }, [answers, config, nextStepId, onSubmit, scope, step]);

  const back = useCallback(() => {
    setErrors({});
    setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h));
  }, []);

  return {
    step,
    /** Fields to render on this step, already filtered by `visibleWhen`. */
    fields,
    answers,
    setAnswer,
    errors,
    next,
    back,
    canGoBack: history.length > 1,
    /** True when `next()` will submit. */
    isLastStep: nextStepId === SUBMIT,
    /** Steps visited so far, oldest first. */
    history,
    /** Steps the current answers lead through, from the start. Grows as branches get decided. */
    path: flow.path,
    /** Answered fields grouped by step, for a `type: "review"` step. Empty on other steps. */
    review,
    status,
    submitError,
  };
}

export type FormFlow = ReturnType<typeof useFormFlow>;
