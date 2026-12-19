# TODO

Scratch notes for upcoming work. Delete this file once these are done or moved to issues.

## 1. Validate a config against our API

Check that a form config complies with the API it submits to, not only that it's a valid config.

- Today: `parseFormConfig` / `formConfigSchema` (Zod) and `form-config.schema.json` check the config's own shape.
- Wanted: compare the config with the API's contract, for example:
  - every field id maps to a property the API accepts, with a compatible type (number ↔ number, file ↔ multipart, select options ↔ enum);
  - every field the API requires is collected on every path to `$submit`;
  - no field is sent that the API doesn't know about.
- Open questions: what describes the API? (A JSON Schema for the request body, OpenAPI, or a Zod schema?) Is this a library function (`checkConfigAgainstSchema(config, apiSchema)`), a CLI (`npx react-all-in-one-form check form.json --api openapi.yaml`), or both?

## 2. Branching sanity check ("the form is saying this. Is that right?")

A tool that explains the flow in plain language so a human can confirm the logic makes sense.

- Generate readable statements from the config, for example:
  - "If petType is cat, the user goes to Cat preferences; otherwise to Dog preferences."
  - "Landlord details is only shown to renters."
  - "Photos of your yard is only asked when the home is a house with a fenced yard."
- Flag things that look wrong:
  - unreachable steps (the visualizer already flags these) and fields that can never be shown;
  - rules that can never match (e.g. `equals` a value that isn't one of the field's options);
  - rules that are always shadowed by an earlier rule;
  - required fields on a step that some path skips, when the API needs them (overlaps with 1);
  - routes to `$submit` that skip a review step.
- List every distinct route through the form, with the answers that lead to it.
- Possible homes: a "Check logic" tab in the playground, a CLI report, and/or annotations in `FormFlowDiagram`.
- The engine already has the building blocks: `resolveFlow`, `getSections`, `findResumePoint`, and the config's `next` rules and `visibleWhen` conditions.
