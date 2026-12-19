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

## 3. A skill for AI-generated configs

Configs should be easy for an AI to write from a human's description of the steps and goals. Ship a skill (e.g. `skills/form-config/SKILL.md`, usable by Claude Code and other agents) that turns a brief like "pet adoption: who you are, which pet, your home, landlord if renting, review" into a valid config.

- **Input:** the human's steps, goals and any rules they mention, in plain language. Optionally the API it submits to (see 1).
- **Output:** a config that passes `parseFormConfig`, with a `$schema` line, plus a short report.
- **Intelligent defaults when the brief doesn't say.** Each default should be listed in the report so it can be overridden:
  - field types from names and meaning (email → `email`, phone → `tel` with a mask, age → `number` with min/max, yes/no → `checkbox` or `radio`, a fixed set of choices → `select` or `radio`, documents → `file` with a sensible `accept` and `maxSize`);
  - `required` for fields the goal can't work without, optional otherwise;
  - ids in camelCase and step ids in kebab-case, labels in sentence case;
  - one topic per step, about 3–6 fields each;
  - a `review` step before `$submit`, and a fallback on every rule list;
  - `visibleWhen` instead of an extra step when only one or two fields depend on an answer.
- **Call out gaps worth checking**, at the end, ranked by impact:
  - assumptions that change the flow (which branch a rule takes, what happens on "other" or "not sure");
  - data that may be sensitive or regulated (IDs, health, finances) and whether it should be collected at all;
  - validation guesses (age limits, file size, formats);
  - fields the goal implies but the brief never mentions (consent or terms, contact preference);
  - anything the API requires that no path collects (see 1).
- **Self-check before answering:**
  - run `parseFormConfig` (or the JSON Schema) and fix every error;
  - walk each route with `resolveFlow` / `getSections` and describe it in a sentence (see 2's plain-English report), so the human can confirm the branching matches what they meant.
- **Reference material for the skill:** the README's config shape, `form-config.schema.json`, `examples/pet-adoption.json`, and a few short brief → config → report examples.
- **Later:** an eval set of briefs with expected configs, to check the skill's output as the config format changes.

## 4. Host the playground on www.randyvan.com

Publish the playground as a live demo on the personal site, e.g. `www.randyvan.com/react-all-in-one-form`.

- Build it as a static site: `vite build` with the playground config, and `base` set to the sub-path so assets resolve.
- Decide how it gets there: a GitHub Actions job on release (or on pushes to main) that builds the playground and deploys it to wherever randyvan.com is hosted. That could mean pushing to the site's repo, or uploading to its host (Vercel, Netlify, Cloudflare Pages, GitHub Pages with the custom domain). Check how the site is hosted first.
- Build against the published package version, so the demo matches what's on npm. Show the version in the playground header.
- Drafts use `localStorage`; key them by version or clear them on config changes so old drafts don't break the demo.
- Once it's live, link it from the README (a "Try it" badge or link near the top), the GitHub repo website field, and the npm package `homepage`.
