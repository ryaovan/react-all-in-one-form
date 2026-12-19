import { Graph, layout } from "@dagrejs/dagre";
import type { FlowGraph, GraphNode } from "./graph";

export type LayoutDirection = "TB" | "LR";

export interface NodeBox {
  id: string;
  /** Top-left corner. */
  x: number;
  y: number;
  width: number;
  height: number;
}

// Rough sizes; the step card in FormFlowDiagram is styled to match.
export const STEP_WIDTH = 280;
const TERMINAL_SIZE = { width: 120, height: 44 };
const HEADER = 58;
const FIELD = 38;
const FIELD_CONDITION = 16;
const WARNING = 24;
const PADDING = 12;

export function estimateNodeSize(node: GraphNode): { width: number; height: number } {
  if (node.kind !== "step") return { ...TERMINAL_SIZE }; // dagre writes x/y into this object
  const fields = node.fields.reduce((h, f) => h + FIELD + (f.visibleWhen ? FIELD_CONDITION : 0), 0);
  return {
    width: STEP_WIDTH,
    height: HEADER + fields + node.warnings.length * WARNING + PADDING,
  };
}

/** Position every node with dagre so arrows mostly flow one way and labels get room. */
export function layoutFlowGraph(graph: FlowGraph, direction: LayoutDirection = "TB"): NodeBox[] {
  const g = new Graph({ multigraph: true });
  g.setGraph({
    rankdir: direction,
    nodesep: 48,
    ranksep: 72,
    edgesep: 24,
    marginx: 24,
    marginy: 24,
  });
  g.setDefaultEdgeLabel(() => ({}));

  for (const node of graph.nodes) g.setNode(node.id, estimateNodeSize(node));
  for (const edge of graph.edges) {
    g.setEdge(
      edge.source,
      edge.target,
      edge.label
        ? { width: Math.min(edge.label.length * 6.5 + 20, 260), height: 24, labelpos: "c" }
        : {},
      edge.id,
    );
  }

  layout(g);

  return graph.nodes.map((node) => {
    const { x, y, width, height } = g.node(node.id) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    return { id: node.id, x: x - width / 2, y: y - height / 2, width, height };
  });
}
