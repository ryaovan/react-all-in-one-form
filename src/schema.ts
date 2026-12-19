import { z } from "zod";
import { isValidMask } from "./mask";

/** Reserved `goTo` / `next` target that submits the form. */
export const SUBMIT = "$submit" as const;

// ---------------------------------------------------------------------------
// Conditions
// ---------------------------------------------------------------------------

type Scalar = string | number | boolean | null;

/** Compares one answer (looked up by field id) against a value. Use exactly one operator. */
export type FieldCondition = {
  field: string;
  equals?: Scalar;
  notEquals?: Scalar;
  in?: Scalar[];
  notIn?: Scalar[];
  gt?: number;
  gte?: number;
  lt?: number;
  lte?: number;
  isEmpty?: boolean;
};

export type Condition =
  FieldCondition | { all: Condition[] } | { any: Condition[] } | { not: Condition };

export const CONDITION_OPERATORS = [
  "equals",
  "notEquals",
  "in",
  "notIn",
  "gt",
  "gte",
  "lt",
  "lte",
  "isEmpty",
] as const;

const scalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);

const fieldConditionSchema = z
  .strictObject({
    field: z.string().min(1).describe("Id of the field whose answer is compared."),
    equals: scalar.optional(),
    notEquals: scalar.optional(),
    in: z.array(scalar).optional(),
    notIn: z.array(scalar).optional(),
    gt: z.number().optional(),
    gte: z.number().optional(),
    lt: z.number().optional(),
    lte: z.number().optional(),
    isEmpty: z.boolean().optional(),
  })
  .refine((c) => CONDITION_OPERATORS.filter((op) => c[op] !== undefined).length === 1, {
    message: `A field condition needs exactly one of: ${CONDITION_OPERATORS.join(", ")}`,
  });

export const conditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    fieldConditionSchema,
    z.strictObject({ all: z.array(conditionSchema).min(1) }),
    z.strictObject({ any: z.array(conditionSchema).min(1) }),
    z.strictObject({ not: conditionSchema }),
  ]),
);

// ---------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------

function isValidRegex(source: string): boolean {
  try {
    new RegExp(source);
    return true;
  } catch {
    return false;
  }
}

const validationRuleSchema = z.discriminatedUnion("rule", [
  z.strictObject({ rule: z.literal("min"), value: z.number(), message: z.string().optional() }),
  z.strictObject({ rule: z.literal("max"), value: z.number(), message: z.string().optional() }),
  z.strictObject({
    rule: z.literal("minLength"),
    value: z.number().int().nonnegative(),
    message: z.string().optional(),
  }),
  z.strictObject({
    rule: z.literal("maxLength"),
    value: z.number().int().nonnegative(),
    message: z.string().optional(),
  }),
  z.strictObject({
    rule: z.literal("pattern"),
    value: z
      .string()
      .refine(isValidRegex, { message: "Not a valid regular expression" })
      .describe("A JavaScript regular expression, without slashes, e.g. ^[A-Z]{2}\\d{4}$."),
    message: z.string().optional(),
  }),
]);

export type ValidationRule = z.infer<typeof validationRuleSchema>;

const optionSchema = z.strictObject({
  value: z.string(),
  label: z.string(),
});

export type FieldOption = z.infer<typeof optionSchema>;

const baseField = {
  id: z
    .string()
    .min(1)
    .describe("Unique across the whole form. The answer is stored under this key."),
  label: z.string(),
  description: z.string().optional(),
  required: z.boolean().optional(),
  visibleWhen: conditionSchema.optional(),
  validation: z.array(validationRuleSchema).optional(),
};

export const fieldSchema = z.discriminatedUnion("type", [
  z.strictObject({
    ...baseField,
    type: z.enum(["text", "email", "tel", "textarea"]),
    placeholder: z
      .string()
      .optional()
      .describe(
        "Hint text shown while the field is empty. Overrides a mask's generated placeholder.",
      ),
    defaultValue: z.string().optional(),
    mask: z
      .string()
      .refine(isValidMask, {
        message: "A mask needs at least one slot: 9 (digit), a (letter) or * (either)",
      })
      .optional()
      .describe(
        'Input mask. 9 = digit, a = letter, * = either; anything else is inserted as-is. E.g. "(999) 999-9999".',
      ),
  }),
  z.strictObject({
    ...baseField,
    type: z.literal("number"),
    placeholder: z.string().optional().describe("Hint text shown while the field is empty."),
    defaultValue: z.number().optional(),
  }),
  z.strictObject({
    ...baseField,
    type: z.literal("select"),
    options: z.array(optionSchema).min(1),
    placeholder: z
      .string()
      .optional()
      .describe('Prompt shown before an option is chosen, e.g. "Choose one…".'),
    defaultValue: z.string().optional(),
  }),
  z.strictObject({
    ...baseField,
    type: z.literal("radio"),
    options: z.array(optionSchema).min(1),
    defaultValue: z.string().optional(),
  }),
  z.strictObject({
    ...baseField,
    type: z.literal("checkbox"),
    defaultValue: z.boolean().optional(),
  }),
  z.strictObject({
    ...baseField,
    type: z.literal("file"),
    accept: z
      .string()
      .optional()
      .describe(
        'Allowed files, as in HTML\'s accept attribute: MIME types and/or extensions, e.g. "image/*,.pdf".',
      ),
    multiple: z
      .boolean()
      .optional()
      .describe("Allow more than one file. The answer is always a File[]."),
    maxFiles: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("With `multiple`: most files allowed."),
    maxSize: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Largest allowed size per file, in bytes (e.g. 5242880 for 5 MB)."),
  }),
]);

export type Field = z.infer<typeof fieldSchema>;
export type FieldType = Field["type"];

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------

const navigationRuleSchema = z.strictObject({
  if: conditionSchema.optional().describe("Omit to make this the fallback rule."),
  goTo: z.string().min(1).describe(`A step id, or "${SUBMIT}".`),
});

export type NavigationRule = z.infer<typeof navigationRuleSchema>;

export const stepSchema = z.strictObject({
  id: z.string().min(1),
  type: z.enum(["form", "review"]).optional(),
  title: z.string(),
  description: z.string().optional(),
  fields: z.array(fieldSchema).default([]),
  next: z
    .union([z.string().min(1), z.array(navigationRuleSchema).min(1)])
    .describe(`A step id, "${SUBMIT}", or a list of rules checked top to bottom.`),
});

export type Step = z.infer<typeof stepSchema>;

// ---------------------------------------------------------------------------
// Form
// ---------------------------------------------------------------------------

const formObjectSchema = z.strictObject({
  $schema: z.string().optional(),
  id: z.string().min(1),
  version: z.number().int().positive(),
  title: z.string(),
  start: z.string().min(1).describe("Id of the first step."),
  steps: z.array(stepSchema).min(1),
});

/** Structural schema only; use for JSON Schema generation. */
export const formConfigShapeSchema = formObjectSchema;

/** Full schema: structure plus cross-reference checks (ids exist, are unique, etc). */
export const formConfigSchema = formObjectSchema.superRefine((form, ctx) => {
  const stepIds = new Set<string>();
  const fieldIds = new Set<string>();

  form.steps.forEach((step, s) => {
    if (step.id === SUBMIT) {
      ctx.addIssue({
        code: "custom",
        path: ["steps", s, "id"],
        message: `"${SUBMIT}" is reserved`,
      });
    }
    if (stepIds.has(step.id)) {
      ctx.addIssue({
        code: "custom",
        path: ["steps", s, "id"],
        message: `Duplicate step id "${step.id}"`,
      });
    }
    stepIds.add(step.id);

    step.fields.forEach((field, f) => {
      if (fieldIds.has(field.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["steps", s, "fields", f, "id"],
          message: `Duplicate field id "${field.id}" (field ids must be unique across the form)`,
        });
      }
      fieldIds.add(field.id);
    });
  });

  if (!stepIds.has(form.start)) {
    ctx.addIssue({ code: "custom", path: ["start"], message: `Unknown step "${form.start}"` });
  }

  const checkTarget = (target: string, path: (string | number)[]) => {
    if (target !== SUBMIT && !stepIds.has(target)) {
      ctx.addIssue({ code: "custom", path, message: `Unknown step "${target}"` });
    }
  };

  const checkCondition = (cond: Condition, path: (string | number)[]) => {
    if ("all" in cond) cond.all.forEach((c, i) => checkCondition(c, [...path, "all", i]));
    else if ("any" in cond) cond.any.forEach((c, i) => checkCondition(c, [...path, "any", i]));
    else if ("not" in cond) checkCondition(cond.not, [...path, "not"]);
    else if (!fieldIds.has(cond.field)) {
      ctx.addIssue({
        code: "custom",
        path: [...path, "field"],
        message: `Unknown field "${cond.field}"`,
      });
    }
  };

  // The flow only moves forward (Back and goToStep walk the history), so a `next`
  // that can lead back to an earlier step would trap the user in a loop.
  const targets = new Map(
    form.steps.map((step) => [
      step.id,
      typeof step.next === "string" ? [step.next] : step.next.map((r) => r.goTo),
    ]),
  );
  const cycle =
    findCycle(form.start, targets) ?? form.steps.map((s) => findCycle(s.id, targets)).find(Boolean);
  if (cycle) {
    const s = form.steps.findIndex((step) => step.id === cycle[cycle.length - 2]);
    ctx.addIssue({
      code: "custom",
      path: ["steps", s, "next"],
      message: `Steps loop back on themselves: ${cycle.join(" → ")}. Use Back or goToStep to revisit a step.`,
    });
  }

  form.steps.forEach((step, s) => {
    if (typeof step.next === "string") {
      checkTarget(step.next, ["steps", s, "next"]);
    } else {
      step.next.forEach((rule, r) => {
        checkTarget(rule.goTo, ["steps", s, "next", r, "goTo"]);
        if (rule.if) checkCondition(rule.if, ["steps", s, "next", r, "if"]);
      });
    }
    step.fields.forEach((field, f) => {
      if (field.visibleWhen)
        checkCondition(field.visibleWhen, ["steps", s, "fields", f, "visibleWhen"]);
    });
  });
});

/** Depth-first search from `from`; returns the first loop found, e.g. ["a", "b", "a"]. */
function findCycle(from: string, targets: Map<string, string[]>): string[] | undefined {
  const path: string[] = [];
  const onPath = new Set<string>();
  const done = new Set<string>();
  const visit = (id: string): string[] | undefined => {
    if (onPath.has(id)) return [...path.slice(path.indexOf(id)), id];
    if (done.has(id) || !targets.has(id)) return undefined;
    path.push(id);
    onPath.add(id);
    for (const next of targets.get(id)!) {
      const cycle = visit(next);
      if (cycle) return cycle;
    }
    path.pop();
    onPath.delete(id);
    done.add(id);
    return undefined;
  };
  return visit(from);
}

export type FormConfig = z.infer<typeof formConfigSchema>;
/** What you write: same as FormConfig, but defaulted keys (like `fields`) are optional. */
export type FormConfigInput = z.input<typeof formConfigSchema>;

/** Validate untrusted config (e.g. imported JSON). Throws a ZodError listing every problem. */
export function parseFormConfig(input: unknown): FormConfig {
  return formConfigSchema.parse(input);
}

/** Typed helper for writing a config in TypeScript. Validates it at call time. */
export function defineForm(config: FormConfigInput): FormConfig {
  return parseFormConfig(config);
}
