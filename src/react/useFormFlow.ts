import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { Answers, FlowDraft } from "../engine";
import { FlowManager } from "../manager";
import type { FormConfig } from "../schema";

export interface UseFormFlowOptions {
  /** Pre-filled answers (e.g. a saved draft). Overrides each field's `defaultValue`. */
  initialAnswers?: Answers;
  /**
   * Open on the step where `initialAnswers` run out (first invalid step, or the last
   * step before submit) instead of the first step. For resuming drafts.
   */
  fastForward?: boolean;
  /** A saved draft to resume: loads its answers and fast-forwards. Ignored for another form. */
  draft?: FlowDraft | null;
  /** Called with a fresh draft whenever answers or the step change, for autosave. */
  onDraftChange?: (draft: FlowDraft) => void;
  /**
   * Called with the cleaned answers (hidden / abandoned-branch fields removed).
   * May return a promise: pass TanStack Query's `mutation.mutateAsync` straight in.
   */
  onSubmit?: (answers: Answers) => unknown;
}

/**
 * Create a FlowManager for `config` and own it in this component. A new `config`
 * starts a fresh flow. Used by FlowManagerProvider; use it directly to share one
 * manager however you like.
 */
export function useFlowManager(config: FormConfig, options: UseFormFlowOptions = {}): FlowManager {
  // initialAnswers only seeds a new flow, so it's deliberately not a dependency.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const manager = useMemo(() => new FlowManager(config, options), [config]);
  useEffect(() => manager.setOnSubmit(options.onSubmit), [manager, options.onSubmit]);
  useEffect(
    () => manager.setOnDraftChange(options.onDraftChange),
    [manager, options.onDraftChange],
  );
  return manager;
}

/**
 * Drive a flow from one component: state plus actions in a single object. For
 * larger forms, prefer FlowManagerProvider and its hooks (fine-grained re-renders).
 */
export function useFormFlow(config: FormConfig, options: UseFormFlowOptions = {}) {
  const manager = useFlowManager(config, options);
  const state = useSyncExternalStore(manager.subscribe, manager.getSnapshot, manager.getSnapshot);
  return {
    ...state,
    manager,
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

export type FormFlow = ReturnType<typeof useFormFlow>;
