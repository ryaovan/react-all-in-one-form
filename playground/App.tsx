import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  Pencil,
  FastForward,
  RotateCcw,
  Save,
  Send,
  TriangleAlert,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import {
  FlowFields,
  FlowForm,
  FlowManagerProvider,
  findResumePoint,
  formConfigSchema,
  formatFileSize,
  isFile,
  useFlowAnswers,
  useFlowManagerInstance,
  useFlowNavigation,
  useSaveDraft,
  type FlowDraft,
  useFlowReview,
  useFlowSelector,
  useFlowStep,
  type Answers,
  type FormConfig,
} from "react-all-in-one-form";
import { FormFlowDiagram, type LayoutDirection } from "react-all-in-one-form/visualizer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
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

// Drafts live in localStorage for the demo; in an app this would be your API.
const draftKey = (formId: string) => `react-all-in-one-form:draft:${formId}`;
const loadDraft = (formId: string): FlowDraft | null => {
  try {
    return JSON.parse(localStorage.getItem(draftKey(formId)) ?? "null") as FlowDraft | null;
  } catch {
    return null;
  }
};

const layouts = [
  { value: "TB", label: "Top → bottom" },
  { value: "LR", label: "Left → right" },
];

export function App() {
  const [json, setJson] = useState(initialJson);
  const [problems, setProblems] = useState<string[]>([]);
  // Keep showing the last valid config while the JSON is mid-edit or broken.
  const [config, setConfig] = useState<FormConfig>(() => parseConfig(initialJson).config!);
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
    <div className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b bg-card px-4">
        <span className="font-mono text-sm font-semibold">
          <span className="text-atom-purple">react</span>
          <span className="text-atom-comment">-</span>
          <span className="text-atom-blue">all-in-one</span>
          <span className="text-atom-comment">-</span>
          <span className="text-atom-green">form</span>
        </span>
        <span className="text-sm text-muted-foreground">{config.title}</span>
        <div className="flex-1" />
        <span className="text-xs text-muted-foreground">Layout</span>
        <Select
          items={layouts}
          value={direction}
          onValueChange={(v: string | null) => v && setDirection(v as LayoutDirection)}
        >
          <SelectTrigger size="sm" className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {layouts.map((l) => (
              <SelectItem key={l.value} value={l.value}>
                {l.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </header>

      <FlowManagerProvider
        config={config}
        components={components}
        // Resumes on the step where the saved answers run out.
        draft={loadDraft(config.id)}
        onSubmit={async (answers) => {
          await new Promise((r) => setTimeout(r, 600)); // pretend network (or mutation.mutateAsync)
          localStorage.removeItem(draftKey(config.id));
          setSubmitted(answers);
        }}
      >
        <main className="grid min-h-0 flex-1 grid-cols-[minmax(360px,440px)_1fr]">
          <Tabs defaultValue="form" className="flex min-h-0 flex-col gap-0 border-r bg-card">
            <div className="border-b p-2">
              <TabsList className="w-full">
                <TabsTrigger value="form">Try the form</TabsTrigger>
                <TabsTrigger value="json">
                  Edit JSON
                  {problems.length > 0 && (
                    <Badge variant="destructive" className="ml-1">
                      {problems.length}
                    </Badge>
                  )}
                </TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="form" className="min-h-0 overflow-y-auto">
              <FormPanel submitted={submitted} />
            </TabsContent>
            <TabsContent value="json" className="flex min-h-0 flex-col">
              <JsonEditor json={json} onChange={editJson} problems={problems} />
            </TabsContent>
          </Tabs>

          <section className="relative min-h-0">
            <LiveDiagram direction={direction} />
            <Legend />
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
  if (status === "success") return <Submitted answers={submitted} />;
  return (
    <FlowForm className="flex flex-col gap-6 p-6">
      <SkipToReview />
      <StepNav />
      <StepHeader />
      <ReviewSummary />
      <FieldGroup>
        <FlowFields />
      </FieldGroup>
      <NavButtons />
    </FlowForm>
  );
}

/**
 * Jump between the sections on the path the answers lead through. Steps already
 * visited are always open. Later steps open once every step before them validates:
 * fastForward() rebuilds the history up to the first gap, then goToStep() lands on
 * the one clicked. Steps past the first gap stay locked.
 */
function StepNav() {
  const manager = useFlowManagerInstance();
  const config = useFlowSelector((s) => s.config);
  const answers = useFlowSelector((s) => s.answers);
  const path = useFlowSelector((s) => s.path);
  const history = useFlowSelector((s) => s.history);
  const currentId = useFlowSelector((s) => s.step.id);
  const resume = useMemo(() => findResumePoint(config, answers), [config, answers]);

  const go = (stepId: string) => {
    if (!history.includes(stepId)) manager.fastForward();
    manager.goToStep(stepId);
  };

  return (
    <nav aria-label="Form sections" className="-mx-2">
      <ol className="flex flex-wrap gap-1">
        {path.map((id, i) => {
          const step = config.steps.find((s) => s.id === id)!;
          const current = id === currentId;
          const reachable = history.includes(id) || resume.history.includes(id);
          const complete =
            resume.history.includes(id) && (id !== resume.stepId || resume.reason !== "invalid");
          return (
            <li key={id} className="shrink-0">
              <button
                type="button"
                onClick={() => go(id)}
                disabled={!reachable || current}
                aria-current={current ? "step" : undefined}
                title={reachable ? step.title : "Finish the earlier sections first"}
                className={[
                  "flex items-center gap-1.5 rounded-md px-2 py-1 text-xs whitespace-nowrap transition-colors",
                  current
                    ? "bg-accent text-accent-foreground"
                    : reachable
                      ? "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                      : "text-muted-foreground/50",
                ].join(" ")}
              >
                <span
                  className={[
                    "flex size-4 items-center justify-center rounded-full border text-[10px]",
                    current
                      ? "border-primary text-primary"
                      : complete
                        ? "border-atom-green bg-atom-green/15 text-atom-green"
                        : "border-current",
                  ].join(" ")}
                >
                  {complete && !current ? <Check className="size-3" /> : i + 1}
                </span>
                {step.title}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function StepHeader() {
  const { step, number, path, pathIndex } = useFlowStep();
  const progress = pathIndex >= 0 ? ((pathIndex + 1) / path.length) * 100 : 0;
  return (
    <div className="flex flex-col gap-3">
      <Progress value={progress} aria-label="Progress" />
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>Step {number}</span>
        <Badge variant="outline" className="font-mono text-atom-cyan">
          {step.id}
        </Badge>
      </div>
      <div>
        <h2 className="text-xl font-semibold text-accent-foreground">{step.title}</h2>
        {step.description && (
          <p className="mt-1 text-sm text-muted-foreground">{step.description}</p>
        )}
      </div>
    </div>
  );
}

function ReviewSummary() {
  const review = useFlowReview();
  const { goToStep } = useFlowNavigation();
  if (review.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      {review.map((item) => (
        <Card key={item.stepId} size="sm">
          <CardHeader>
            <CardTitle>{item.stepTitle}</CardTitle>
            <CardAction>
              <Button type="button" variant="ghost" size="xs" onClick={() => goToStep(item.stepId)}>
                <Pencil /> Edit
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
              {item.fields.map((f) => (
                <Row key={f.id} label={f.label} value={f.displayValue} />
              ))}
            </dl>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right text-accent-foreground">{value}</dd>
    </>
  );
}

function NavButtons() {
  const { back, canGoBack, isLastStep, isSubmitting, status } = useFlowNavigation();
  return (
    <div className="flex flex-col gap-3">
      {status === "error" && (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="size-4" /> Submit failed. Try again.
        </p>
      )}
      <div className="flex justify-between gap-2">
        <Button type="button" variant="outline" onClick={back} disabled={!canGoBack}>
          <ArrowLeft /> Back
        </Button>
        <SaveDraftButton />
        <Button type="submit" disabled={isSubmitting} className="ml-auto">
          {isSubmitting ? (
            <>
              <Loader2 className="animate-spin" /> Submitting…
            </>
          ) : isLastStep ? (
            <>
              Submit <Send />
            </>
          ) : (
            <>
              Next <ArrowRight />
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

// A finished application (minus the terms checkbox) for the example config. Owners skip
// the landlord step, so no file upload is needed to reach the review.
const sampleAnswers: Answers = {
  fullName: "Ada Lovelace",
  email: "ada@example.com",
  age: 36,
  petType: "dog",
  firstPet: false,
  dogSize: "small",
  dailyWalkMinutes: 45,
  housingType: "apartment",
  ownership: "own",
};

/**
 * Demo of fastForward: load answers, then jump to where they run out. With the sample
 * that's the review step; after a JSON edit it may stop earlier, on the first gap.
 */
function SkipToReview() {
  const manager = useFlowManagerInstance();
  const isReview = useFlowSelector((s) => s.step.type === "review");
  if (isReview) return null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">
      <span>Demo: resume a filled-in application</span>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={() => {
          manager.setAnswers(sampleAnswers);
          manager.fastForward();
        }}
      >
        <FastForward /> Fast-forward to review
      </Button>
    </div>
  );
}

function SaveDraftButton() {
  const { save, isSaving, isDirty, error } = useSaveDraft(async (draft) => {
    await new Promise((r) => setTimeout(r, 300)); // pretend network
    localStorage.setItem(draftKey(draft.formId), JSON.stringify(draft));
  });
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={() => void save()}
      disabled={isSaving || !isDirty}
      title={error ? "Couldn't save the draft" : "Saved drafts reopen where you left off"}
    >
      {isSaving ? <Loader2 className="animate-spin" /> : <Save />}
      {isSaving ? "Saving…" : isDirty ? "Save draft" : "Saved"}
    </Button>
  );
}

function Submitted({ answers }: { answers: Answers | null }) {
  const { reset } = useFlowNavigation();
  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center gap-2">
        <CheckCircle2 className="size-6 text-atom-green" />
        <h2 className="text-xl font-semibold text-accent-foreground">Submitted</h2>
      </div>
      <p className="text-sm text-muted-foreground">
        Only answers on the path you took are sent. Hidden fields and abandoned branches are
        dropped. With file fields, post it as{" "}
        <code className="text-atom-orange">toFormData(answers)</code>:
      </p>
      <pre className="overflow-auto rounded-lg border bg-atom-darker p-4 font-mono text-xs leading-relaxed">
        <JsonHighlight value={answers} />
      </pre>
      <Button variant="outline" className="self-start" onClick={() => reset()}>
        <RotateCcw /> Start over
      </Button>
    </div>
  );
}

/** Tiny JSON highlighter in Atom One Dark colors. */
function JsonHighlight({ value }: { value: unknown }) {
  // Files would print as {}: show what was picked instead.
  const json =
    JSON.stringify(
      value,
      (_, v: unknown) =>
        isFile(v) ? `${v.name} (${v.type || "unknown type"}, ${formatFileSize(v.size)})` : v,
      2,
    ) ?? "";
  const parts: ReactNode[] = [];
  const token = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?)/g;
  let last = 0;
  for (const m of json.matchAll(token)) {
    parts.push(json.slice(last, m.index));
    const [text, str, colon, keyword, num] = m;
    const cls = str
      ? colon
        ? "text-atom-red"
        : "text-atom-green"
      : keyword
        ? "text-atom-purple"
        : num
          ? "text-atom-orange"
          : "";
    parts.push(
      <span key={m.index} className={cls}>
        {colon ? str : text}
      </span>,
    );
    if (colon) parts.push(colon);
    last = m.index + text.length;
  }
  parts.push(json.slice(last));
  return <>{parts}</>;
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
      colorMode="dark"
      // Click a visited step on the canvas to jump back to it.
      onStepClick={(id) => history.includes(id) && manager.goToStep(id)}
    />
  );
}

function Legend() {
  return (
    <div className="absolute top-3 right-3 flex gap-4 rounded-lg border bg-card/90 px-3 py-1.5 text-xs text-muted-foreground backdrop-blur">
      <span className="flex items-center gap-1.5">
        <i className="size-3 rounded-sm border-2 border-atom-blue bg-secondary" /> current step
      </span>
      <span className="flex items-center gap-1.5">
        <i className="size-3 rounded-sm border-2 border-[#3b6a92]" /> path your answers lead through
      </span>
      <span className="flex items-center gap-1.5">
        <i className="w-4 border-t-2 border-dashed border-atom-comment" /> fallback
      </span>
    </div>
  );
}

function JsonEditor(props: { json: string; onChange: (s: string) => void; problems: string[] }) {
  return (
    <>
      <Textarea
        spellCheck={false}
        value={props.json}
        onChange={(e) => props.onChange(e.target.value)}
        className="min-h-0 flex-1 resize-none rounded-none border-0 bg-atom-darker p-4 font-mono text-xs leading-relaxed text-foreground focus-visible:ring-0 dark:bg-atom-darker"
      />
      {props.problems.length > 0 && (
        <ul className="max-h-[35%] shrink-0 overflow-auto border-t border-destructive/40 bg-destructive/10 px-4 py-2 font-mono text-xs text-destructive">
          {props.problems.map((p) => (
            <li key={p} className="flex gap-2 py-0.5">
              <TriangleAlert className="mt-0.5 size-3 shrink-0" />
              {p}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
