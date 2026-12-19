# react-all-in-one-form

An opinionated, all-in-one toolkit for building and rendering multi-step React forms, where a **JSON config is the source of truth** for the whole flow. The config describes the steps, the fields on each step, and the rules for what shows and where to go next — so you can spec out a form without being a form-development expert.

- **React + TypeScript first.** React is the target; the engine underneath is plain typed functions you can test without a DOM.
- **Zod everywhere.** The config format is a Zod schema (configs are validated, types are inferred), and each step's answers are validated by a Zod schema generated from the config.
- **Plays well with TanStack Query.** `onSubmit` can return a promise, so `useMutation`'s `mutateAsync` drops straight in.
- **Input masking built in.** Add `"mask": "(999) 999-9999"` to a field; formatting, caret handling and validation are handled for you.

> Status: early. The API and config format will change.

## Quick look

```tsx
import { useMutation } from "@tanstack/react-query";
import { parseFormConfig, useFormFlow } from "react-all-in-one-form";
import petAdoption from "./pet-adoption.json";

const config = parseFormConfig(petAdoption); // throws a ZodError listing every problem

function PetAdoptionForm() {
  const submit = useMutation({ mutationFn: (answers) => api.post("/applications", answers) });
  const form = useFormFlow(config, { onSubmit: submit.mutateAsync });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        form.next();
      }}
    >
      <h2>{form.step.title}</h2>
      {form.fields.map((field) => (
        <MyField
          key={field.id}
          field={field}
          value={form.answers[field.id]}
          onChange={(v) => form.setAnswer(field.id, v)}
          error={form.errors[field.id]}
        />
      ))}
      {form.canGoBack && (
        <button type="button" onClick={form.back}>
          Back
        </button>
      )}
      <button type="submit" disabled={form.status === "submitting"}>
        {form.isLastStep ? "Submit" : "Next"}
      </button>
    </form>
  );
}
```

`useFormFlow` gives you the current `step`, its visible `fields`, `answers`, `errors`, `next()` / `back()`, the `path` the answers lead through (for progress bars), `review` data for a review step, and submit `status`. Components for rendering fields come next; for now you bring your own.

`onSubmit` receives only answers that count: fields that were visible on steps the user actually went through. If someone picks "dog", fills in dog details, goes back and picks "cat", the dog answers aren't submitted.

## Example

See [`examples/pet-adoption.json`](examples/pet-adoption.json): 7 steps with branching on pet type and on own/rent, fields that appear based on earlier answers, and a masked phone number.

## Config shape

Add `"$schema"` pointing at `form-config.schema.json` (shipped with the package, generated from the Zod schema) to get autocomplete and errors in your editor:

```jsonc
{
  "$schema": "./node_modules/react-all-in-one-form/form-config.schema.json",
  "id": "pet-adoption", // unique form id
  "version": 1, // bump when the config changes
  "title": "Pet Adoption Application",
  "start": "about-you", // id of the first step
  "steps": [/* flat list of steps */],
}
```

`parseFormConfig` also checks things a JSON Schema can't: step and field ids are unique, `start` and every `goTo` point at real steps, and every condition refers to a real field. In TypeScript, `defineForm({...})` does the same with autocomplete.

### Steps

Steps are a **flat list**. Order in the array doesn't matter for flow — each step says where to go next.

| Key           | Description                                                                          |
| ------------- | ------------------------------------------------------------------------------------ |
| `id`          | Unique step id, referenced by `start` and `next`.                                    |
| `title`       | Heading shown for the step.                                                          |
| `description` | Optional helper text.                                                                |
| `type`        | Optional. `"form"` (default) or `"review"` (the hook provides a summary of answers). |
| `fields`      | The fields rendered on this step.                                                    |
| `next`        | Where to go after this step (see below).                                             |

### Fields

| Key            | Description                                                                                                                            |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `id`           | Unique across the whole form; the answer is stored under this key.                                                                     |
| `type`         | `text`, `email`, `tel`, `textarea`, `number`, `select`, `radio`, `checkbox`.                                                           |
| `label`        | Label shown to the user.                                                                                                               |
| `description`  | Optional helper text.                                                                                                                  |
| `required`     | `true` if the field must be filled (or, for a checkbox, ticked) to continue.                                                           |
| `options`      | For `select` / `radio`: `[{ "value", "label" }]`.                                                                                      |
| `defaultValue` | Optional starting value.                                                                                                               |
| `placeholder`  | Optional hint text, for text-like, `number` and `select` fields. On a masked field it replaces the generated `(___) ___-____` hint.    |
| `mask`         | Optional, for text-like fields. See [Input masks](#input-masks).                                                                       |
| `visibleWhen`  | Optional condition; the field only renders (and validates) when it's true.                                                             |
| `validation`   | Optional list of rules: `min` / `max` (numbers), `minLength` / `maxLength` / `pattern` (text), each `{ "rule", "value", "message"? }`. |

### Navigation (`next`)

- A step id: `"next": "home"` — always go there.
- A list of rules, checked top to bottom; the first match wins. A rule with no `if` is the fallback:

  ```json
  "next": [
    { "if": { "field": "ownership", "equals": "rent" }, "goTo": "landlord" },
    { "goTo": "review" }
  ]
  ```

- `"$submit"` — submit the form.

### Conditions

Used by `visibleWhen` and `next[].if`. A condition compares an answer by field id using exactly one operator:

| Operator                    | Example                                                |
| --------------------------- | ------------------------------------------------------ |
| `equals` / `notEquals`      | `{ "field": "petType", "equals": "dog" }`              |
| `in` / `notIn`              | `{ "field": "housingType", "in": ["house", "other"] }` |
| `gt` / `gte` / `lt` / `lte` | `{ "field": "age", "gte": 65 }`                        |
| `isEmpty`                   | `{ "field": "notes", "isEmpty": false }`               |

Combine them with `all` (and), `any` (or), and `not`:

```json
{
  "all": [
    { "field": "housingType", "equals": "house" },
    { "field": "petType", "equals": "dog" }
  ]
}
```

## Input masks

A mask is a pattern where `9` is a digit, `a` is a letter, `*` is a letter or digit, and anything else is inserted for the user. Escape a slot character with a backslash to use it literally (`"\\9"` in JSON).

| Mask             | Typed        | Shown            |
| ---------------- | ------------ | ---------------- |
| `(999) 999-9999` | `5551234567` | `(555) 123-4567` |
| `99/99/9999`     | `12252026`   | `12/25/2026`     |
| `a9a 9a9`        | `k1a2b3`     | `k1a 2b3`        |

Behavior:

- Characters that don't fit the next slot are dropped; anything past the last slot is dropped.
- Literals appear only once the slot after them is filled (`(555`, not `(555) `).
- Typing or pasting the literals yourself works (`555-123-4567` → `(555) 123-4567`).
- Backspacing over a literal deletes the character before it, so the caret never gets stuck.
- The stored answer is the formatted value. A masked field only passes validation when it's complete.

For your input components, `useMaskInput` returns props for a controlled `<input>` (formatting, caret position, placeholder like `(___) ___-____`, numeric keyboard for digit-only masks):

```tsx
const props = useMaskInput({
  mask: field.mask,
  value,
  onChange: (masked, raw) => setValue(masked),
});
return <input {...props} />;
```

The pure functions (`applyMask`, `formatMask`, `unmask`, `isMaskComplete`, `getMaskPlaceholder`, `maskInputChange`) are exported too.

## Flow visualizer

`FormFlowDiagram` draws a config as a state machine on a pan/zoom canvas (built on [React Flow](https://reactflow.dev)): each step is a card listing its fields, and each `next` rule is an arrow labelled with its condition. Layout is automatic (top-to-bottom or left-to-right), and cards can be dragged.

```tsx
import "@xyflow/react/dist/style.css";
import { FormFlowDiagram } from "react-all-in-one-form/visualizer";

<div style={{ height: 600 }}>
  <FormFlowDiagram config={config} />
</div>;
```

- **Conditions on arrows:** `petType = dog`, `otherwise` (dashed) for a fallback rule.
- **Fields show their `visibleWhen`:** e.g. `shown if housingType = house AND petType = dog`.
- **Live highlighting:** pass `answers` and `currentStepId` (from `useFormFlow`) to light up the current step and the path the answers lead through.
- **Spec warnings on cards:** unreachable steps, rule lists with no fallback that could get stuck (unless they cover every option of a required choice), and rules placed after a fallback.

The visualizer is a separate entry point, so the core package doesn't pull in React Flow. Install it alongside: `npm i @xyflow/react`.

`buildFlowGraph(config)` returns the same graph as plain data (nodes, edges, labels, warnings) if you'd rather draw it with something else.

## Development

```bash
nvm use              # Node version from .nvmrc
npm install
npm run dev          # playground: try the example form beside its live flow diagram, or edit the JSON
npm test             # vitest
npm run typecheck
npm run lint         # eslint (lint:fix to autofix)
npm run format       # prettier (format:check in CI)
npm run build        # tsup -> dist/
npm run schema:json  # regenerate form-config.schema.json after changing src/schema.ts
```

In VS Code, install the recommended ESLint and Prettier extensions when prompted; the workspace settings format on save and apply ESLint fixes.
