export {
  SUBMIT,
  conditionSchema,
  fieldSchema,
  stepSchema,
  formConfigSchema,
  formConfigShapeSchema,
  parseFormConfig,
  defineForm,
  type Condition,
  type FieldCondition,
  type Field,
  type FieldType,
  type FieldOption,
  type ValidationRule,
  type NavigationRule,
  type Step,
  type FormConfig,
  type FormConfigInput,
} from "./schema";

export {
  evaluateCondition,
  isEmptyValue,
  getStep,
  isFieldVisible,
  getVisibleFields,
  getNextStepId,
  resolveFlow,
  getSubmission,
  getAnswersInScope,
  getInitialAnswers,
  buildFieldSchema,
  buildStepSchema,
  validateStep,
  getReview,
  type Answers,
  type FieldErrors,
  type FlowState,
  type StepValidation,
  type ReviewItem,
} from "./engine";

export {
  useFormFlow,
  type UseFormFlowOptions,
  type FormFlow,
  type SubmitStatus,
} from "./react/useFormFlow";

export {
  parseMask,
  isValidMask,
  getMaskLength,
  applyMask,
  formatMask,
  unmask,
  isMaskComplete,
  getMaskPlaceholder,
  maskInputChange,
  type MaskToken,
  type SlotChar,
  type MaskResult,
  type MaskChange,
} from "./mask";

export { useMaskInput, type UseMaskInputOptions } from "./react/useMaskInput";
