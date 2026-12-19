import { describe, expect, it } from "vitest";
import example from "../../examples/pet-adoption.json";
import { parseFormConfig, type FormConfigInput } from "../schema";
import {
  buildFlowGraph,
  describeCondition,
  START_NODE_ID,
  SUBMIT_NODE_ID,
  type GraphEdge,
  type StepGraphNode,
} from "./graph";
import { layoutFlowGraph } from "./layout";

const config = parseFormConfig(example);
const steps = (g: ReturnType<typeof buildFlowGraph>) =>
  g.nodes.filter((n): n is StepGraphNode => n.kind === "step");
const edge = (g: ReturnType<typeof buildFlowGraph>, id: string) =>
  g.edges.find((e) => e.id === id) as GraphEdge;

const form = (steps: FormConfigInput["steps"]) =>
  parseFormConfig({ id: "t", version: 1, title: "T", start: "a", steps });

describe("buildFlowGraph", () => {
  const graph = buildFlowGraph(config);

  it("has a start node, one node per step, and a submit node", () => {
    expect(graph.nodes.map((n) => n.id)).toEqual([
      START_NODE_ID,
      ...config.steps.map((s) => s.id),
      SUBMIT_NODE_ID,
    ]);
  });

  it("draws an arrow per transition with readable labels", () => {
    expect(edge(graph, `${START_NODE_ID}->about-you`)).toMatchObject({ kind: "always" });
    expect(edge(graph, "about-you->pet-choice")).toMatchObject({ kind: "always" });
    expect(edge(graph, "about-you->pet-choice").label).toBeUndefined();
    expect(edge(graph, "pet-choice->dog-details#0")).toMatchObject({
      kind: "condition",
      label: "petType = dog",
      ruleIndex: 0,
    });
    expect(edge(graph, "home->landlord#0").label).toBe("ownership = rent");
    expect(edge(graph, "home->review#1")).toMatchObject({ kind: "fallback", label: "otherwise" });
    expect(edge(graph, "review->$submit")).toMatchObject({ kind: "always" });
    expect(graph.edges).toHaveLength(10);
  });

  it("lists fields with their visibility rules", () => {
    const home = steps(graph).find((s) => s.id === "home")!;
    expect(home.fields.find((f) => f.id === "hasFencedYard")).toMatchObject({
      type: "checkbox",
      required: false,
      visibleWhen: "housingType = house AND petType = dog",
    });
    const landlord = steps(graph).find((s) => s.id === "landlord")!;
    expect(landlord.fields.find((f) => f.id === "landlordPhone")?.mask).toBe("(999) 999-9999");
  });

  it("has no warnings for the example (pet-choice covers every option)", () => {
    expect(steps(graph).flatMap((s) => s.warnings)).toEqual([]);
  });

  it("marks everything idle without answers", () => {
    expect(graph.nodes.every((n) => n.status === "idle")).toBe(true);
    expect(graph.edges.some((e) => e.taken)).toBe(false);
  });
});

describe("path highlighting", () => {
  it("highlights the path the answers lead through and the current step", () => {
    const graph = buildFlowGraph(config, {
      answers: { petType: "cat", ownership: "own" },
      currentStepId: "home",
    });
    const status = Object.fromEntries(graph.nodes.map((n) => [n.id, n.status]));
    expect(status).toMatchObject({
      [START_NODE_ID]: "visited",
      "about-you": "visited",
      "pet-choice": "visited",
      "cat-details": "visited",
      home: "current",
      review: "visited",
      "dog-details": "idle",
      landlord: "idle",
      [SUBMIT_NODE_ID]: "visited",
    });
    const taken = graph.edges.filter((e) => e.taken).map((e) => e.id);
    expect(taken).toEqual([
      `${START_NODE_ID}->about-you`,
      "about-you->pet-choice",
      "pet-choice->cat-details#1",
      "cat-details->home",
      "home->review#1",
      "review->$submit",
    ]);
  });

  it("stops highlighting where the branch is undecided", () => {
    const graph = buildFlowGraph(config, { answers: {}, currentStepId: "about-you" });
    expect(graph.edges.filter((e) => e.taken).map((e) => e.id)).toEqual([
      `${START_NODE_ID}->about-you`,
      "about-you->pet-choice",
    ]);
  });

  it("marks only the rule that fired when two rules lead to the same step", () => {
    const cfg = form([
      {
        id: "a",
        title: "A",
        fields: [{ id: "n", type: "number", label: "N" }],
        next: [{ if: { field: "n", gt: 10 }, goTo: "b" }, { goTo: "b" }],
      },
      { id: "b", title: "B", next: "$submit" },
    ]);
    const taken = (n: number) =>
      buildFlowGraph(cfg, { answers: { n } })
        .edges.filter((e) => e.taken)
        .map((e) => e.id);
    expect(taken(50)).toContain("a->b#0");
    expect(taken(50)).not.toContain("a->b#1");
    expect(taken(1)).toContain("a->b#1");
    expect(taken(1)).not.toContain("a->b#0");
  });
});

describe("warnings", () => {
  const warningsFor = (cfg: ReturnType<typeof form>, id: string) =>
    steps(buildFlowGraph(cfg)).find((s) => s.id === id)!.warnings;

  it("flags unreachable steps", () => {
    const cfg = form([
      { id: "a", title: "A", next: "$submit" },
      { id: "orphan", title: "Orphan", next: "a" },
    ]);
    expect(warningsFor(cfg, "orphan")).toEqual(["Unreachable: no arrow leads here"]);
    expect(warningsFor(cfg, "a")).toEqual([]);
  });

  it("flags rule lists without a fallback that could get stuck", () => {
    const cfg = form([
      {
        id: "a",
        title: "A",
        fields: [{ id: "n", type: "number", label: "N" }],
        next: [{ if: { field: "n", gt: 1 }, goTo: "$submit" }],
      },
    ]);
    expect(warningsFor(cfg, "a")).toEqual([
      "No fallback: the form can get stuck if no rule matches",
    ]);
  });

  it("doesn't flag a missing fallback when a required choice is fully covered", () => {
    const options = [
      { value: "x", label: "X" },
      { value: "y", label: "Y" },
    ];
    const make = (required: boolean, values: string[]) =>
      form([
        {
          id: "a",
          title: "A",
          fields: [{ id: "c", type: "radio", label: "C", options, required }],
          next: values.map((v) => ({ if: { field: "c", equals: v }, goTo: "$submit" })),
        },
      ]);
    expect(warningsFor(make(true, ["x", "y"]), "a")).toEqual([]);
    expect(warningsFor(make(true, ["x"]), "a")).toHaveLength(1); // y not covered
    expect(warningsFor(make(false, ["x", "y"]), "a")).toHaveLength(1); // could be left blank
  });

  it("flags rules placed after the fallback", () => {
    const cfg = form([
      {
        id: "a",
        title: "A",
        fields: [{ id: "n", type: "number", label: "N" }],
        next: [{ goTo: "$submit" }, { if: { field: "n", gt: 1 }, goTo: "$submit" }],
      },
    ]);
    expect(warningsFor(cfg, "a")).toEqual(["Rules after the fallback (no `if`) never run"]);
  });
});

describe("describeCondition", () => {
  it("reads every operator", () => {
    expect(describeCondition({ field: "a", equals: true })).toBe("a = true");
    expect(describeCondition({ field: "a", notEquals: "x" })).toBe("a ≠ x");
    expect(describeCondition({ field: "a", in: ["x", 1] })).toBe("a in [x, 1]");
    expect(describeCondition({ field: "a", notIn: ["x"] })).toBe("a not in [x]");
    expect(describeCondition({ field: "a", gt: 1 })).toBe("a > 1");
    expect(describeCondition({ field: "a", gte: 1 })).toBe("a ≥ 1");
    expect(describeCondition({ field: "a", lt: 1 })).toBe("a < 1");
    expect(describeCondition({ field: "a", lte: 1 })).toBe("a ≤ 1");
    expect(describeCondition({ field: "a", isEmpty: true })).toBe("a is empty");
    expect(describeCondition({ field: "a", isEmpty: false })).toBe("a is filled");
  });

  it("groups nested combinators", () => {
    expect(
      describeCondition({
        any: [
          {
            all: [
              { field: "a", equals: 1 },
              { field: "b", equals: 2 },
            ],
          },
          { not: { field: "c", equals: 3 } },
        ],
      }),
    ).toBe("(a = 1 AND b = 2) OR NOT c = 3");
  });
});

describe("layoutFlowGraph", () => {
  it("places every node without overlaps, flowing top to bottom", () => {
    const boxes = layoutFlowGraph(buildFlowGraph(config));
    expect(boxes).toHaveLength(9);
    for (const a of boxes) {
      for (const b of boxes) {
        if (a === b) continue;
        const overlap =
          a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height;
        expect(overlap, `${a.id} overlaps ${b.id}`).toBe(false);
      }
    }
    const y = Object.fromEntries(boxes.map((b) => [b.id, b.y]));
    expect(y[START_NODE_ID]!).toBeLessThan(y["about-you"]!);
    expect(y["home"]!).toBeLessThan(y["review"]!);
    expect(y["review"]!).toBeLessThan(y[SUBMIT_NODE_ID]!);
  });

  it("flows left to right with LR", () => {
    const boxes = layoutFlowGraph(buildFlowGraph(config), "LR");
    const x = Object.fromEntries(boxes.map((b) => [b.id, b.x]));
    expect(x[START_NODE_ID]!).toBeLessThan(x["about-you"]!);
    expect(x["review"]!).toBeLessThan(x[SUBMIT_NODE_ID]!);
  });
});
