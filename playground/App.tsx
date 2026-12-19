import { useState } from "react";
import {
  FlowFields,
  FlowForm,
  FlowManagerProvider,
  formConfigSchema,
  useFlowAnswers,
  useFlowManagerInstance,
  useFlowNavigation,
  useFlowReview,
  useFlowSelector,
  useFlowStep,
  type Answers,
  type FormConfig,
} from "react-all-in-one-form";
import { FormFlowDiagram, type LayoutDirection } from "react-all-in-one-form/visualizer";
import example from "../examples/pet-adoption.json";
import { components } from "./components";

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
  const [submitted, setSubmitted] = useState<Answers | null>(null);

  const editJson = (text: string) => {
    setJson(text);
    const parsed = parseConfig(text);
    setProblems(parsed.problems);
    if (parsed.config && JSON.stringify(parsed.config) !== JSON.stringify(config)) {
      setConfig(parsed.config); // a new config starts a fresh flow
      setSubmitted(null);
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

      <FlowManagerProvider
        config={config}
        components={components}
        onSubmit={async (answers) => {
          await new Promise((r) => setTimeout(r, 400)); // pretend network (or mutation.mutateAsync)
          setSubmitted(answers);
        }}
      >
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
              <JsonEditor json={json} onChange={editJson} problems={problems} />
            ) : (
              <FormPanel submitted={submitted} />
            )}
          </section>
          <section className="canvas">
            <LiveDiagram direction={direction} />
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
      </FlowManagerProvider>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Everything below reads flow state from hooks: no prop drilling.
// ---------------------------------------------------------------------------

function FormPanel({ submitted }: { submitted: Answers | null }) {
  const status = useFlowSelector((s) => s.status);
  if (status === "success") {
    return (
      <div className="form">
        <h2>Submitted 🎉</h2>
        <p className="muted">
          Only answers on the path you took are sent (hidden fields and abandoned branches are
          dropped):
        </p>
        <pre>{JSON.stringify(submitted, null, 2)}</pre>
      </div>
    );
  }
  return (
    <FlowForm className="form">
      <StepHeader />
      <ReviewSummary />
      <FlowFields />
      <NavButtons />
    </FlowForm>
  );
}

function StepHeader() {
  const { step, number } = useFlowStep();
  return (
    <>
      <p className="muted">
        Step {number} · <code>{step.id}</code>
      </p>
      <h2>{step.title}</h2>
      {step.description && <p className="muted">{step.description}</p>}
    </>
  );
}

function ReviewSummary() {
  const review = useFlowReview();
  const { goToStep } = useFlowNavigation();
  return review.map((item) => (
    <div key={item.stepId} className="review">
      <h3>
        {item.stepTitle}{" "}
        <button type="button" className="link" onClick={() => goToStep(item.stepId)}>
          Edit
        </button>
      </h3>
      <dl>
        {item.fields.map((f) => (
          <div key={f.id}>
            <dt>{f.label}</dt>
            <dd>{f.displayValue}</dd>
          </div>
        ))}
      </dl>
    </div>
  ));
}

function NavButtons() {
  const { back, canGoBack, isLastStep, isSubmitting, status } = useFlowNavigation();
  return (
    <>
      {status === "error" && <p className="error">Submit failed. Try again.</p>}
      <div className="actions">
        <button type="button" onClick={back} disabled={!canGoBack}>
          Back
        </button>
        <button type="submit" className="primary" disabled={isSubmitting}>
          {isSubmitting ? "Submitting…" : isLastStep ? "Submit" : "Next"}
        </button>
      </div>
    </>
  );
}

function LiveDiagram({ direction }: { direction: LayoutDirection }) {
  const manager = useFlowManagerInstance();
  const answers = useFlowAnswers();
  const { step } = useFlowStep();
  const history = useFlowSelector((s) => s.history);
  const done = useFlowSelector((s) => s.status === "success");
  return (
    <FormFlowDiagram
      config={manager.config}
      answers={answers}
      currentStepId={done ? undefined : step.id}
      direction={direction}
      // Click a visited step on the canvas to jump back to it.
      onStepClick={(id) => history.includes(id) && manager.goToStep(id)}
    />
  );
}

function JsonEditor(props: { json: string; onChange: (s: string) => void; problems: string[] }) {
  return (
    <div className="json">
      <textarea
        spellCheck={false}
        value={props.json}
        onChange={(e) => props.onChange(e.target.value)}
      />
      {props.problems.length > 0 && (
        <ul className="problems">
          {props.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
