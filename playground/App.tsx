import { useState, type ReactNode } from "react";
import {
  formConfigSchema,
  useFormFlow,
  useMaskInput,
  type Answers,
  type Field,
  type FormConfig,
} from "react-all-in-one-form";
import { FormFlowDiagram, type LayoutDirection } from "react-all-in-one-form/visualizer";
import example from "../examples/pet-adoption.json";

const initialJson = JSON.stringify(example, null, 2);

function parseConfig(json: string): { config?: FormConfig; problems: string[] } {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch (e) {
    return { problems: [`JSON: ${(e as Error).message}`] };
  }
  const result = formConfigSchema.safeParse(data);
  return result.success
    ? { config: result.data, problems: [] }
    : {
        problems: result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
      };
}

export function App() {
  const [json, setJson] = useState(initialJson);
  const [problems, setProblems] = useState<string[]>([]);
  // Keep showing the last valid config while the JSON is mid-edit or broken.
  const [config, setConfig] = useState<FormConfig>(() => parseConfig(initialJson).config!);
  const [tab, setTab] = useState<"form" | "json">("form");
  const [direction, setDirection] = useState<LayoutDirection>("TB");

  const editJson = (text: string) => {
    setJson(text);
    const parsed = parseConfig(text);
    setProblems(parsed.problems);
    if (parsed.config && JSON.stringify(parsed.config) !== JSON.stringify(config)) {
      setConfig(parsed.config);
    }
  };

  return (
    <div className="app">
      <header>
        <strong>react-all-in-one-form</strong>
        <span className="muted">{config.title}</span>
        <div className="spacer" />
        <label>
          Layout{" "}
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value as LayoutDirection)}
          >
            <option value="TB">Top → bottom</option>
            <option value="LR">Left → right</option>
          </select>
        </label>
      </header>
      {/* Remount the form when the config changes so state matches the new flow. */}
      <FormAndDiagram
        key={JSON.stringify(config)}
        config={config}
        direction={direction}
        tab={tab}
        setTab={setTab}
        json={json}
        setJson={editJson}
        problems={problems}
      />
    </div>
  );
}

function FormAndDiagram(props: {
  config: FormConfig;
  direction: LayoutDirection;
  tab: "form" | "json";
  setTab: (t: "form" | "json") => void;
  json: string;
  setJson: (s: string) => void;
  problems: string[];
}) {
  const { config, direction, tab, setTab, json, setJson, problems } = props;
  const [submitted, setSubmitted] = useState<Answers | null>(null);
  const form = useFormFlow(config, {
    onSubmit: async (answers) => {
      await new Promise((r) => setTimeout(r, 400)); // pretend network
      setSubmitted(answers);
    },
  });

  return (
    <main>
      <section className="panel">
        <nav className="tabs">
          <button className={tab === "form" ? "active" : ""} onClick={() => setTab("form")}>
            Try the form
          </button>
          <button className={tab === "json" ? "active" : ""} onClick={() => setTab("json")}>
            Edit JSON {problems.length > 0 && <span className="pill">{problems.length}</span>}
          </button>
        </nav>

        {tab === "json" ? (
          <div className="json">
            <textarea spellCheck={false} value={json} onChange={(e) => setJson(e.target.value)} />
            {problems.length > 0 && (
              <ul className="problems">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
          </div>
        ) : form.status === "success" ? (
          <div className="form">
            <h2>Submitted 🎉</h2>
            <p className="muted">
              Only answers on the path you took are sent (hidden fields and abandoned branches are
              dropped):
            </p>
            <pre>{JSON.stringify(submitted, null, 2)}</pre>
          </div>
        ) : (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void form.next();
            }}
          >
            <p className="muted">
              Step {form.history.length} · <code>{form.step.id}</code>
            </p>
            <h2>{form.step.title}</h2>
            {form.step.description && <p className="muted">{form.step.description}</p>}

            {form.step.type === "review" &&
              form.review.map((item) => (
                <div key={item.stepId} className="review">
                  <h3>{item.stepTitle}</h3>
                  <dl>
                    {item.fields.map((f) => (
                      <div key={f.id}>
                        <dt>{f.label}</dt>
                        <dd>{f.displayValue}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}

            {form.fields.map((field) => (
              <FieldInput
                key={field.id}
                field={field}
                value={form.answers[field.id]}
                error={form.errors[field.id]}
                onChange={(v) => form.setAnswer(field.id, v)}
              />
            ))}

            {form.status === "error" && <p className="error">Submit failed. Try again.</p>}
            <div className="actions">
              <button type="button" onClick={form.back} disabled={!form.canGoBack}>
                Back
              </button>
              <button type="submit" className="primary" disabled={form.status === "submitting"}>
                {form.status === "submitting" ? "Submitting…" : form.isLastStep ? "Submit" : "Next"}
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="canvas">
        <FormFlowDiagram
          config={config}
          answers={form.answers}
          currentStepId={form.status === "success" ? undefined : form.step.id}
          direction={direction}
        />
        <div className="legend">
          <span>
            <i className="swatch current" /> current step
          </span>
          <span>
            <i className="swatch visited" /> path your answers lead through
          </span>
          <span>
            <i className="dash" /> fallback (otherwise)
          </span>
        </div>
      </section>
    </main>
  );
}

/** A bare-bones field renderer. Ready-made components will ship in the package later. */
function FieldInput({
  field,
  value,
  error,
  onChange,
}: {
  field: Field;
  value: unknown;
  error?: string;
  onChange: (value: unknown) => void;
}) {
  const id = `field-${field.id}`;
  const label = (
    <span>
      {field.label}
      {field.required && <span className="req"> *</span>}
    </span>
  );

  let control: ReactNode;
  switch (field.type) {
    case "checkbox":
      return (
        <div className="field">
          <label className="check">
            <input
              type="checkbox"
              checked={value === true}
              onChange={(e) => onChange(e.target.checked)}
            />
            {label}
          </label>
          {error && <p className="error">{error}</p>}
        </div>
      );
    case "radio":
      control = (
        <div className="radios" role="radiogroup" aria-labelledby={id}>
          {field.options.map((o) => (
            <label key={o.value} className="check">
              <input
                type="radio"
                name={field.id}
                checked={value === o.value}
                onChange={() => onChange(o.value)}
              />
              {o.label}
            </label>
          ))}
        </div>
      );
      break;
    case "select":
      control = (
        <select id={id} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)}>
          <option value="" disabled>
            {field.placeholder ?? "Choose…"}
          </option>
          {field.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
      break;
    case "textarea":
      control = (
        <textarea
          id={id}
          rows={3}
          placeholder={field.placeholder}
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      );
      break;
    case "number":
      control = (
        <input
          id={id}
          type="number"
          placeholder={field.placeholder}
          value={(value as number | string | undefined) ?? ""}
          onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))}
        />
      );
      break;
    default:
      control = (
        <TextInput id={id} field={field} value={(value as string) ?? ""} onChange={onChange} />
      );
  }

  return (
    <div className="field">
      <label htmlFor={id} id={id}>
        {label}
      </label>
      {control}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function TextInput({
  id,
  field,
  value,
  onChange,
}: {
  id: string;
  field: Extract<Field, { type: "text" | "email" | "tel" | "textarea" }>;
  value: string;
  onChange: (value: string) => void;
}) {
  const props = useMaskInput({ mask: field.mask, placeholder: field.placeholder, value, onChange });
  return <input id={id} type={field.type} {...props} />;
}
