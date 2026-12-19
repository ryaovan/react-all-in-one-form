# react-all-in-one-form

An opinionated, all-in-one toolkit for building and rendering multi-step React forms, where a **JSON config is the source of truth** for the whole flow. The config describes the steps, the fields on each step, and the rules for what shows and where to go next — so you can spec out a form without being a form-development expert.

- **React + TypeScript first.** React is the target; the engine underneath is plain typed functions you can test without a DOM.
- **Zod everywhere.** The config format is a Zod schema (configs are validated, types are inferred), and each step's answers are validated by a Zod schema generated from the config.
- **Plays well with TanStack Query.** `onSubmit` can return a promise, so `useMutation`'s `mutateAsync` drops straight in.
- **Input masking built in.** Add `"mask": "(999) 999-9999"` to a field; formatting, caret handling and validation are handled for you.

> Status: early. The API and config format will change.

## What's included

| Area             | Feature               | What you get                                                                                                    |
| ---------------- | --------------------- | --------------------------------------------------------------------------------------------------------------- |
| **Config**       | JSON source of truth  | One file describes the steps, their fields and the rules between them                                           |
|                  | Editor support        | Autocomplete and checks from the bundled JSON Schema; `defineForm` types it in TypeScript                       |
|                  | Config validation     | Zod checks on load, with a precise path: unknown or duplicate ids, invalid regex patterns, steps that loop back |
| **Rules engine** | Branching             | `next` is a step id, `$submit`, or rules checked top to bottom with a fallback                                  |
|                  | Conditions            | `equals`, `notEquals`, `in`, `notIn`, `gt`/`gte`/`lt`/`lte`, `isEmpty`, combined with `all`, `any`, `not`       |
|                  | Conditional fields    | `visibleWhen`; hidden fields and abandoned branches aren't required or submitted                                |
|                  | Headless engine       | Plain functions (`resolveFlow`, `validateStep`, `getSubmission`, …) for tests or a server                       |
| **Fields**       | Field types           | `text`, `email`, `tel`, `textarea`, `number`, `select`, `radio`, `checkbox`, `file`                             |
|                  | Input masks           | `"(999) 999-9999"` style: format as you type, caret handling, placeholder, completeness check                   |
|                  | File uploads          | `accept`, `multiple`, `maxFiles`, `maxSize`, and `toFormData` to submit them                                    |
| **Validation**   | Generated Zod schemas | Required, min/max, length, pattern, email, options, masks and files, with custom messages                       |
|                  | When it runs          | On blur (without flagging untouched fields) and on Next; `buildStepSchema` for other Zod-aware tools            |
| **React**        | `FlowManagerProvider` | Runs the flow; register one component per field type and `<FlowFields />` renders the step                      |
|                  | Hooks                 | Step, fields, a single field, navigation, answers, errors, review, custom selectors; fine-grained re-renders    |
|                  | `inputProps`          | Value, change handling, masking and accessibility attributes in one spread                                      |
|                  | `FlowForm`            | Enter advances, a failed Next focuses the first invalid field, step changes move focus and are announced        |
|                  | Review steps          | Every answer with a display value, plus `goToStep` for Edit links                                               |
|                  | Section navigation    | `useFlowSections` for steppers and "Jump to section" menus, with completion and locked steps                    |
|                  | Submitting            | Async `onSubmit` with status and error state; TanStack Query's `mutateAsync` drops straight in                  |
|                  | Without React         | `FlowManager` is framework-agnostic                                                                             |
| **Drafts**       | Saving                | `useSaveDraft` for a "Save draft" button, or `onDraftChange` to autosave; drafts are plain JSON                 |
|                  | Resuming              | Fast-forwards to the first incomplete step, or to the review step when everything is filled in                  |
| **Visualizer**   | `FormFlowDiagram`     | The config as a pan/zoom state machine: arrows, the current path, unreachable steps, light and dark themes      |
| **Packaging**    | Builds                | ESM and CommonJS with types; React 18+ and Zod 4 as peers; the visualizer is a separate entry point             |

## Install

```bash
npm install react-all-in-one-form zod
```

Needs React 18 or later and Zod 4. Zod is a peer dependency, so the schemas this package builds come from the same Zod as yours (one copy in your bundle, and `instanceof ZodError` works). For the [flow visualizer](#flow-visualizer), also install React Flow: `npm install @xyflow/react`.

Editors can autocomplete and check config files against the bundled JSON Schema:

```json
{ "$schema": "./node_modules/react-all-in-one-form/form-config.schema.json" }
```

## Quick look

Three pieces: the **JSON config** (the form definition), **your input components** (one per field type), and **`FlowManagerProvider`** (runs the flow and renders the right component for each field).

```tsx
import { useMutation } from "@tanstack/react-query";
import {
  FlowFields,
  FlowForm,
  FlowManagerProvider,
  defineFieldComponents,
  parseFormConfig,
  toFormData,
  useFlowNavigation,
  useFlowStep,
  type FieldComponentProps,
  type FieldOfType,
} from "react-all-in-one-form";
import petAdoption from "./pet-adoption.json";

const config = parseFormConfig(petAdoption); // throws a ZodError listing every problem

// 1. Your inputs: write each once, style however you like.
function TextInput({
  field,
  inputProps,
  error,
  errorId,
}: FieldComponentProps<FieldOfType<"text">>) {
  return (
    <div>
      <label htmlFor={inputProps.id}>{field.label}</label>
      <input {...inputProps} /> {/* value, onChange, mask, placeholder, aria-* all wired */}
      {error && <p id={errorId}>{error}</p>}
    </div>
  );
}

const components = defineFieldComponents({
  text: TextInput,
  email: TextInput,
  tel: TextInput,
  number: NumberInput,
  textarea: TextArea,
  select: Select,
  radio: RadioGroup,
  checkbox: Checkbox,
  file: FileInput, // see File uploads below
});

// 2. The flow: the provider owns state; components read it with hooks.
function PetAdoptionForm() {
  // toFormData because this form has file fields; plain JSON is fine otherwise.
  const submit = useMutation({
    mutationFn: (answers) => api.post("/applications", toFormData(answers)),
  });
  return (
    <FlowManagerProvider config={config} components={components} onSubmit={submit.mutateAsync}>
      <FlowForm>
        <StepHeader />
        <FlowFields /> {/* the current step's visible fields, each with its component */}
        <NavButtons />
      </FlowForm>
    </FlowManagerProvider>
  );
}

function StepHeader() {
  const { step, number } = useFlowStep();
  return (
    <h2>
      {number}. {step.title}
    </h2>
  );
}

function NavButtons() {
  const { back, canGoBack, isLastStep, isSubmitting } = useFlowNavigation();
  return (
    <>
      <button type="button" onClick={back} disabled={!canGoBack}>
        Back
      </button>
      <button type="submit" disabled={isSubmitting}>
        {isLastStep ? "Submit" : "Next"}
      </button>
    </>
  );
}
```

`onSubmit` receives only answers that count: fields that were visible on steps the user actually went through. If someone picks "dog", fills in dog details, goes back and picks "cat", the dog answers aren't submitted.

## FlowManagerProvider

The provider owns the flow: answers, step history, validation (Zod, from the config), navigation by the config's rules, and submission. Everything below it reads state through hooks that subscribe to just what they use, so typing in one field re-renders that field, not the form.

### Field components

Each component in `components` receives `FieldComponentProps`:

| Prop            | Description                                                                                                                                                                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `field`         | The field's config entry, narrowed by type (`options` on select/radio, `mask` on text, …).                                                                                                                                                             |
| `value`         | The answer: `string` for text-like/select/radio, `number` for number, `boolean` for checkbox, `File[]` for file.                                                                                                                                       |
| `onChange`      | Set the answer.                                                                                                                                                                                                                                        |
| `onBlur`        | Validates the field early (empty fields aren't flagged until Next).                                                                                                                                                                                    |
| `error`         | Message to show, if any.                                                                                                                                                                                                                               |
| `required`      | From the config.                                                                                                                                                                                                                                       |
| `id`, `errorId` | Stable DOM ids for `<label htmlFor>` and `aria-describedby`.                                                                                                                                                                                           |
| `inputProps`    | For text, email, tel and number: spread onto an `<input>` and you get value, change handling, input masking with caret handling, placeholder and a11y. For file: spread onto an `<input type="file">` (picks are added with `multiple`, else replace). |

Only register the types your configs use: a missing one throws an error naming the field. Override a single field with `fieldComponents={{ landlordPhone: FancyPhoneInput }}`.

### Hooks

| Hook                       | Returns                                                                                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useFlowStep()`            | `step`, `number` (1-based), `path` / `pathIndex` (progress), `isFirstStep`, `isLastStep`, `isReview`                                                                            |
| `useFlowFields()`          | The current step's visible fields                                                                                                                                               |
| `useFlowField(id)`         | One field's `field`, `value`, `error`, `visible`, `setValue`, `validate`                                                                                                        |
| `useFlowNavigation()`      | `next`, `back`, `goToStep`, `canGoToStep`, `fastForward`, `saveDraft`, `reset`, `canGoBack`, `isLastStep`, `status`, `isSubmitting`, `submitError`                              |
| `useFlowSections()`        | `sections` (the route, each with `number`, `title`, `isCurrent`, `isComplete`, `isReachable`), `current`, `goTo`, for a section nav ([Section navigation](#section-navigation)) |
| `useSaveDraft(onSave)`     | `save`, `isSaving`, `isDirty`, `lastSavedAt`, `error`, for a "Save draft" button ([Drafts](#drafts-and-resuming))                                                               |
| `useFlowAnswers()`         | All answers so far                                                                                                                                                              |
| `useFlowErrors()`          | Errors on the current step                                                                                                                                                      |
| `useFlowReview()`          | Answered fields grouped by step, for a `type: "review"` step (each with a `displayValue`)                                                                                       |
| `useFlowSelector(fn)`      | Any slice of state; re-renders only when that slice changes                                                                                                                     |
| `useFlowManagerInstance()` | The `FlowManager`, for imperative calls (`setAnswers`, `getSubmission`, …)                                                                                                      |

### Components

- `<FlowForm>`: a `<form>` whose submit (Enter or a submit button) runs `next()`. With no children it renders `<FlowFields />`. It handles focus for keyboard and screen reader users: a failed Next focuses the first invalid field, and a new step focuses its first field and announces "Step N: Title". Pass `manageFocus={false}` to do it yourself.
- `<FlowFields />`: the current step's visible fields.
- `<FlowField id="…" />`: one field, for hand-placed layouts. Renders nothing when the field is hidden or on another step.

### Without React context

`FlowManager` is the state machine underneath, usable on its own (`new FlowManager(config, { onSubmit })`, then `subscribe` / `getSnapshot` / `setAnswer` / `next`). `useFormFlow(config, options)` returns the whole state plus actions from one hook, for small forms.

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

| Key            | Description                                                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`           | Unique across the whole form; the answer is stored under this key.                                                                                            |
| `type`         | `text`, `email`, `tel`, `textarea`, `number`, `select`, `radio`, `checkbox`, `file`.                                                                          |
| `label`        | Label shown to the user.                                                                                                                                      |
| `description`  | Optional helper text.                                                                                                                                         |
| `required`     | `true` if the field must be filled (or, for a checkbox, ticked) to continue.                                                                                  |
| `options`      | For `select` / `radio`: `[{ "value", "label" }]`.                                                                                                             |
| `defaultValue` | Optional starting value (not for `file`).                                                                                                                     |
| `placeholder`  | Optional hint text, for text-like, `number` and `select` fields. On a masked field it replaces the generated `(___) ___-____` hint.                           |
| `mask`         | Optional, for text-like fields. See [Input masks](#input-masks).                                                                                              |
| `accept`       | For `file`: allowed types, as in HTML's `accept`: `"image/*,.pdf"`. Checked on validation too.                                                                |
| `multiple`     | For `file`: allow several files (the answer is always a `File[]`).                                                                                            |
| `maxFiles`     | For `file` with `multiple`: most files allowed.                                                                                                               |
| `maxSize`      | For `file`: largest size per file, in bytes.                                                                                                                  |
| `visibleWhen`  | Optional condition; the field only renders (and validates) when it's true.                                                                                    |
| `validation`   | Optional list of rules: `min` / `max` (numbers), `minLength` / `maxLength` / `pattern` (text; must be a valid regex), each `{ "rule", "value", "message"? }`. |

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

Steps only move forward: a `next` that could lead back to an earlier step is a config error. To revisit a step, users go Back or use `goToStep` (e.g. Edit buttons on a review step).

### Section navigation

`useFlowSections()` drives a stepper, sidebar or "Jump to section" select. It lists the steps the current answers lead through, each with whether it's complete and whether it can be jumped to:

```tsx
function SectionNav() {
  const { sections, goTo } = useFlowSections();
  return (
    <nav aria-label="Form sections">
      {sections.map((s) => (
        <button
          key={s.id}
          type="button"
          disabled={!s.isReachable}
          aria-current={s.isCurrent ? "step" : undefined}
          onClick={() => goTo(s.id)}
        >
          {s.number}. {s.title} {s.isComplete && "✓"}
        </button>
      ))}
    </nav>
  );
}
```

`goTo` goes back to any visited step, or forward up to the first incomplete one, so the nav can't be used to skip required fields. Forward jumps rebuild the history along the route, so Back still works. Steps after a branching question that isn't answered yet aren't listed until it is. The same data is available without React as `getSections(config, answers, history)`.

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

## File uploads

A `file` field's answer is a `File[]`. The engine validates `required`, `accept`, `maxFiles` and `maxSize`, and the review shows file names. `File`s don't survive `JSON.stringify`, so submit with `toFormData`:

```tsx
<FlowManagerProvider
  config={config}
  components={components}
  onSubmit={(answers) => fetch("/apply", { method: "POST", body: toFormData(answers) })}
/>
```

Each file is appended under its field id; other answers are stringified.

Register a component for `file` like any other type. Its `inputProps` go on a native `<input type="file">` (with `accept`, `multiple` and a11y set from the config). A file input can't show a controlled value, so render the chosen files from `value`:

```tsx
function FileInput({
  field,
  value = [],
  onChange,
  inputProps,
  error,
}: FieldComponentProps<FieldOfType<"file">>) {
  return (
    <div>
      <label htmlFor={inputProps.id}>{field.label}</label>
      <input {...inputProps} />
      <ul>
        {value.map((file) => (
          <li key={file.name}>
            {file.name} ({formatFileSize(file.size)})
            <button
              type="button"
              onClick={() => onChange(value.filter((f) => f !== file))}
              aria-label={`Remove ${file.name}`}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      {error && <p>{error}</p>}
    </div>
  );
}

defineFieldComponents({ /* …, */ file: FileInput });
```

With `multiple`, each pick is added to the list (duplicates skipped); otherwise it replaces the file. `formatFileSize` and `fileMatchesAccept` are exported for building your upload UI. The playground's [`FileUpload`](playground/components.tsx) adds drag-and-drop.

## Drafts and resuming

Long forms get abandoned halfway. The provider can hand you a draft to store and pick it back up later, without you collecting values from your inputs.

**Save** a draft from a button with `useSaveDraft`, or on every change with `onDraftChange`:

```tsx
function SaveDraftButton() {
  const { save, isSaving, isDirty, error } = useSaveDraft((draft) => api.saveDraft(draft));
  return (
    <button type="button" onClick={save} disabled={isSaving || !isDirty}>
      {isSaving ? "Saving…" : isDirty ? "Save draft" : "Saved"}
    </button>
  );
}

// or autosave (debounce it if you write to a server):
<FlowManagerProvider
  config={config}
  components={components}
  onDraftChange={(draft) => localStorage.setItem(draft.formId, JSON.stringify(draft))}
/>;
```

A draft is plain JSON: `{ formId, version, stepId, answers, omittedFields, savedAt }`. Files can't be serialized, so file answers are left out and listed in `omittedFields` (ask the user to attach them again). `onDraftChange` isn't called once the form has been submitted, so that's a good moment to delete the stored draft.

**Resume** by passing the draft back:

```tsx
const draft = JSON.parse(localStorage.getItem("pet-adoption") ?? "null");

<FlowManagerProvider config={config} components={components} draft={draft} />;
```

The provider loads its answers and **fast-forwards**: it walks the flow from the start, validating each step, and opens on the first step that's incomplete or invalid. If everything validates, it opens on the last step before submit, usually the review step. The skipped steps become the history, so Back works as if the user had clicked through them, and no "Required" errors are shown. A draft from a form with a different `id` is ignored.

You can also call it yourself:

- `fastForward: true`: the same jump for plain `initialAnswers`.
- `fastForward()`: from `useFlowNavigation()` or the manager, at any time.
- `findResumePoint(config, answers)`: the pure version, returning `{ stepId, history, reason }`, where `reason` is `"invalid"`, `"undecided"` or `"complete"`.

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
- **Dark mode:** `colorMode="dark"` switches to an Atom One Dark palette; `theme={{ accent: "#f0f" }}` overrides individual colors (see `DiagramTheme`, `lightDiagramTheme`, `darkDiagramTheme`).
- **Spec warnings on cards:** unreachable steps, rule lists with no fallback that could get stuck (unless they cover every option of a required choice), and rules placed after a fallback.

The visualizer is a separate entry point, so the core package doesn't pull in React Flow. Install it alongside: `npm i @xyflow/react`.

`buildFlowGraph(config)` returns the same graph as plain data (nodes, edges, labels, warnings) if you'd rather draw it with something else.

## Development

```bash
nvm use              # Node version from .nvmrc
npm install
npm run dev          # playground: try the example form beside its live flow diagram, or edit the JSON
                     # (field kit built with shadcn/ui + Base UI + Tailwind v4: playground/components.tsx)
npm test             # vitest
npm run typecheck
npm run lint         # eslint (lint:fix to autofix)
npm run format       # prettier (format:check in CI)
npm run build        # tsup -> dist/
npm run schema:json  # regenerate form-config.schema.json after changing src/schema.ts
```

In VS Code, install the recommended ESLint and Prettier extensions when prompted; the workspace settings format on save and apply ESLint fixes.
