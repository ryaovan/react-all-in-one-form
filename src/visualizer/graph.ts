import { evaluateCondition, resolveFlow, type Answers } from "../engine";
import { SUBMIT, type Condition, type Field, type FormConfig, type Step } from "../schema";

/**
 * A renderer-agnostic graph of a form config: steps are states, `next` rules are
 * transitions. FormFlowDiagram renders this with React Flow, but you can feed it to
 * anything (Mermaid, an export to tldraw/Excalidraw, a test assertion).
 */

export const START_NODE_ID = "$start";
export const SUBMIT_NODE_ID = SUBMIT;

export type NodeStatus = "idle" | "visited" | "current";

export interface GraphField {
  id: string;
  label: string;
  type: Field["type"];
  required: boolean;
  /** Readable `visibleWhen`, e.g. `petType = dog`. Undefined if always shown. */
  visibleWhen?: string;
  mask?: string;
}

export interface StepGraphNode {
  kind: "step";
  id: string;
  title: string;
  stepType: "form" | "review";
  fields: GraphField[];
  /** Config smells worth showing on the canvas (unreachable step, missing fallback, …). */
  warnings: string[];
  status: NodeStatus;
}

export interface TerminalGraphNode {
  kind: "start" | "submit";
  id: typeof START_NODE_ID | typeof SUBMIT_NODE_ID;
  status: NodeStatus;
}

export type GraphNode = StepGraphNode | TerminalGraphNode;

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  /** "always" = plain `next: "id"`, "condition" = rule with `if`, "fallback" = rule without `if`. */
  kind: "always" | "condition" | "fallback";
  /** Text for the arrow: the condition, "otherwise", or none. */
  label?: string;
  /** Position of the rule in the step's `next` list (rules are checked in order). */
  ruleIndex?: number;
  /** True when the given answers send the user along this arrow. */
  taken: boolean;
}

export interface FlowGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface BuildFlowGraphOptions {
  /** Answers so far: highlights the path they lead through. */
  answers?: Answers;
  /** The step the user is on (e.g. `useFormFlow().step.id`). */
  currentStepId?: string;
}

export function buildFlowGraph(config: FormConfig, options: BuildFlowGraphOptions = {}): FlowGraph {
  const { answers, currentStepId } = options;
  const fieldsById = new Map(config.steps.flatMap((s) => s.fields.map((f) => [f.id, f] as const)));

  // Path highlighting
  const flow = answers ? resolveFlow(config, answers) : undefined;
  const pathIds = flow?.path ?? (currentStepId ? [currentStepId] : []);
  const visited = new Set(pathIds);
  const takenPairs = new Set<string>();
  if (flow) {
    takenPairs.add(`${START_NODE_ID}->${config.start}`);
    flow.path.forEach((id, i) => {
      const next =
        flow.path[i + 1] ?? (flow.complete && i === flow.path.length - 1 ? SUBMIT : undefined);
      if (next) takenPairs.add(`${id}->${next}`);
    });
  }
  const statusOf = (id: string): NodeStatus =>
    id === currentStepId ? "current" : visited.has(id) ? "visited" : "idle";

  // Edges
  const edges: GraphEdge[] = [
    {
      id: `${START_NODE_ID}->${config.start}`,
      source: START_NODE_ID,
      target: config.start,
      kind: "always",
      taken: takenPairs.has(`${START_NODE_ID}->${config.start}`),
    },
  ];
  for (const step of config.steps) {
    if (typeof step.next === "string") {
      edges.push({
        id: `${step.id}->${step.next}`,
        source: step.id,
        target: step.next,
        kind: "always",
        taken: takenPairs.has(`${step.id}->${step.next}`),
      });
      continue;
    }
    // Rules are checked in order; only the first match fires.
    const firing =
      flow && visited.has(step.id)
        ? step.next.findIndex((r) => !r.if || evaluateCondition(r.if, flow.answers))
        : -1;
    step.next.forEach((rule, i) => {
      const taken = i === firing && takenPairs.has(`${step.id}->${rule.goTo}`);
      edges.push({
        id: `${step.id}->${rule.goTo}#${i}`,
        source: step.id,
        target: rule.goTo,
        kind: rule.if ? "condition" : "fallback",
        label: rule.if ? describeCondition(rule.if) : "otherwise",
        ruleIndex: i,
        taken,
      });
    });
  }

  // Nodes
  const reachable = findReachable(edges);
  const nodes: GraphNode[] = [
    { kind: "start", id: START_NODE_ID, status: flow || currentStepId ? "visited" : "idle" },
    ...config.steps.map((step): StepGraphNode => ({
      kind: "step",
      id: step.id,
      title: step.title,
      stepType: step.type ?? "form",
      fields: step.fields.map((f) => ({
        id: f.id,
        label: f.label,
        type: f.type,
        required: f.required ?? false,
        visibleWhen: f.visibleWhen ? describeCondition(f.visibleWhen) : undefined,
        mask: "mask" in f ? f.mask : undefined,
      })),
      warnings: stepWarnings(step, reachable, fieldsById),
      status: statusOf(step.id),
    })),
  ];
  if (edges.some((e) => e.target === SUBMIT)) {
    nodes.push({ kind: "submit", id: SUBMIT_NODE_ID, status: flow?.complete ? "visited" : "idle" });
  }

  return { nodes, edges };
}

// ---------------------------------------------------------------------------
// Condition labels
// ---------------------------------------------------------------------------

const fmt = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));

/** Short, readable text for a condition, e.g. `housingType = house AND petType = dog`. */
export function describeCondition(condition: Condition): string {
  const group = (c: Condition) =>
    "all" in c || "any" in c ? `(${describeCondition(c)})` : describeCondition(c);

  if ("all" in condition) return condition.all.map(group).join(" AND ");
  if ("any" in condition) return condition.any.map(group).join(" OR ");
  if ("not" in condition) return `NOT ${group(condition.not)}`;

  const f = condition.field;
  if (condition.equals !== undefined) return `${f} = ${fmt(condition.equals)}`;
  if (condition.notEquals !== undefined) return `${f} ≠ ${fmt(condition.notEquals)}`;
  if (condition.in !== undefined) return `${f} in [${condition.in.map(fmt).join(", ")}]`;
  if (condition.notIn !== undefined) return `${f} not in [${condition.notIn.map(fmt).join(", ")}]`;
  if (condition.gt !== undefined) return `${f} > ${condition.gt}`;
  if (condition.gte !== undefined) return `${f} ≥ ${condition.gte}`;
  if (condition.lt !== undefined) return `${f} < ${condition.lt}`;
  if (condition.lte !== undefined) return `${f} ≤ ${condition.lte}`;
  if (condition.isEmpty !== undefined) return `${f} is ${condition.isEmpty ? "empty" : "filled"}`;
  return f;
}

// ---------------------------------------------------------------------------
// Warnings
// ---------------------------------------------------------------------------

function findReachable(edges: GraphEdge[]): Set<string> {
  const out = new Map<string, string[]>();
  for (const e of edges) out.set(e.source, [...(out.get(e.source) ?? []), e.target]);
  const seen = new Set<string>();
  const queue = [START_NODE_ID];
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    queue.push(...(out.get(id) ?? []));
  }
  return seen;
}

function stepWarnings(step: Step, reachable: Set<string>, fields: Map<string, Field>): string[] {
  const warnings: string[] = [];
  if (!reachable.has(step.id)) warnings.push("Unreachable: no arrow leads here");

  if (Array.isArray(step.next)) {
    const fallbackAt = step.next.findIndex((r) => !r.if);
    if (fallbackAt >= 0 && fallbackAt < step.next.length - 1) {
      warnings.push("Rules after the fallback (no `if`) never run");
    }
    if (fallbackAt < 0 && !coversAllOptions(step, fields)) {
      warnings.push("No fallback: the form can get stuck if no rule matches");
    }
  }
  return warnings;
}

/**
 * True when the rules are all `equals` on one required select/radio and cover every
 * option, so a fallback isn't needed (e.g. dog → A, cat → B).
 */
function coversAllOptions(step: Step, fields: Map<string, Field>): boolean {
  if (!Array.isArray(step.next)) return true;
  const conds = step.next.map((r) => r.if);
  const first = conds[0];
  if (!first || !("field" in first)) return false;
  const field = fields.get(first.field);
  if (!field || (field.type !== "select" && field.type !== "radio") || !field.required)
    return false;

  const covered = new Set<unknown>();
  for (const c of conds) {
    if (!c || !("field" in c) || c.field !== first.field || c.equals === undefined) return false;
    covered.add(c.equals);
  }
  return field.options.every((o) => covered.has(o.value));
}
