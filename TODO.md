# TODO

Scratch notes for upcoming work. Delete this file once these are done or moved to issues.

## 1. Validate every config at runtime, and fail loudly

Every config passed to react-all-in-one-form should go through Zod at runtime, so an invalid one throws a clear error instead of misbehaving later.

- Today it's opt-in. `parseFormConfig` / `defineForm` validate with `formConfigSchema`, but `new FlowManager(config)`, `FlowManagerProvider`, `useFormFlow`, `FormFlowDiagram` and the engine functions take the config as given. A typo'd step id or a bad rule from a hand-built or fetched config isn't caught until it breaks mid-flow.
- Plan:
  - Validate in the `FlowManager` constructor (it backs the provider and the hooks) and in `FormFlowDiagram`. Skip configs that already passed `parseFormConfig`, e.g. by marking parsed configs with a WeakSet so they're only checked once.
  - Throw one error that lists every issue with its path (`steps[2].next[0].goTo: Unknown step "lanlord"`), using `z.prettifyError` or similar. Use a named class, e.g. `FormConfigError`, so apps can catch it.
  - In React, throw during render so error boundaries catch it. Consider a dev-only `console.error` with the same report.
  - Also validate `initialAnswers` and `draft` loosely (an object; a draft with `formId`, `stepId`, `answers`), and the field registry: every field `type` used by the config has a component, so a missing one throws "No component registered for type "file"" rather than rendering nothing.
- Tests: an invalid config passed straight to the provider, `useFormFlow` and the diagram throws `FormConfigError` with readable paths; a parsed config isn't re-validated.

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
