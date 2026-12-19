# react-form-engine

An all-in-one toolkit for building and rendering React forms, where a **JSON config is the source of truth** for the whole flow. The config describes the steps, the fields on each step, and the rules for what shows and where to go next — so you can spec out a form without being a form-development expert.

> Status: early design. The config format below is a first draft.

## Example

See [`examples/pet-adoption.json`](examples/pet-adoption.json) for a complete multi-step form with branching.

## Config shape

```jsonc
{
  "id": "pet-adoption",       // unique form id
  "version": 1,               // bump when the config changes
  "title": "Pet Adoption Application",
  "start": "about-you",       // id of the first step
  "steps": [ /* flat list of steps */ ]
}
```

### Steps

Steps are a **flat list**. Order in the array doesn't matter for flow — each step says where to go next.

| Key           | Description |
|---------------|-------------|
| `id`          | Unique step id, referenced by `start` and `next`. |
| `title`       | Heading shown for the step. |
| `description` | Optional helper text. |
| `type`        | Optional. Defaults to a normal step; `"review"` shows a summary of answers. |
| `fields`      | The fields rendered on this step. |
| `next`        | Where to go after this step (see below). |

### Fields

| Key            | Description |
|----------------|-------------|
| `id`           | Unique across the whole form; the answer is stored under this key. |
| `type`         | `text`, `email`, `tel`, `number`, `textarea`, `select`, `radio`, `checkbox`. |
| `label`        | Label shown to the user. |
| `required`     | `true` if the field must be filled to continue. |
| `options`      | For `select` / `radio`: `[{ "value", "label" }]`. |
| `defaultValue` | Optional starting value. |
| `visibleWhen`  | Optional condition; the field only renders (and validates) when it's true. |
| `validation`   | Optional list of `{ "rule", "value", "message" }`. |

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

Used by `visibleWhen` and `next[].if`. A condition compares an answer by field id:

```json
{ "field": "petType", "equals": "dog" }
```

Combine them with `all` (and), `any` (or), and `not`:

```json
{
  "all": [
    { "field": "housingType", "equals": "house" },
    { "field": "petType", "equals": "dog" }
  ]
}
```
