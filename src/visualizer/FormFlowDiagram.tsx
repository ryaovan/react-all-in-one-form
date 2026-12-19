import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  useNodesState,
  type Edge,
  type Node,
  type NodeProps,
  type NodeTypes,
  type ReactFlowInstance,
} from "@xyflow/react";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import type { Answers } from "../engine";
import type { FormConfig } from "../schema";
import {
  buildFlowGraph,
  type GraphNode,
  type NodeStatus,
  type StepGraphNode,
  type TerminalGraphNode,
} from "./graph";
import { STEP_WIDTH, layoutFlowGraph, type LayoutDirection } from "./layout";

export interface FormFlowDiagramProps {
  config: FormConfig;
  /** Answers so far: the path they lead through is highlighted. */
  answers?: Answers;
  /** The step the user is on, e.g. `useFormFlow().step.id`. */
  currentStepId?: string;
  /** "TB" (top to bottom, default) or "LR" (left to right). */
  direction?: LayoutDirection;
  onStepClick?: (stepId: string) => void;
  showMiniMap?: boolean;
  /** "light" (default) or "dark" (Atom One Dark). */
  colorMode?: "light" | "dark";
  /** Override any theme color, on top of the `colorMode` preset. */
  theme?: Partial<DiagramTheme>;
  className?: string;
  /** Size the container: React Flow fills its parent. Defaults to 100% x 100%. */
  style?: CSSProperties;
}

/**
 * Renders a form config as a state machine on a pan/zoom canvas: steps are cards
 * (with their fields and `visibleWhen` rules), `next` rules are labelled arrows.
 *
 * Requires React Flow's stylesheet: `import "@xyflow/react/dist/style.css"`.
 */
export function FormFlowDiagram({
  config,
  answers,
  currentStepId,
  direction = "TB",
  onStepClick,
  showMiniMap = true,
  colorMode = "light",
  theme: themeOverrides,
  className,
  style,
}: FormFlowDiagramProps) {
  const theme = useMemo(
    () => ({ ...(colorMode === "dark" ? darkDiagramTheme : lightDiagramTheme), ...themeOverrides }),
    [colorMode, themeOverrides],
  );
  // Layout depends only on the config's shape, so highlighting never moves cards around.
  const layout = useMemo(() => {
    const graph = buildFlowGraph(config);
    return layoutFlowGraph(graph, direction).map((box): Node => ({
      id: box.id,
      position: { x: box.x, y: box.y },
      data: {},
    }));
  }, [config, direction]);

  // Positions live here so cards can be dragged around; reset when the config changes.
  const [positioned, setPositioned, onNodesChange] = useNodesState<Node>(layout);
  const [instance, setInstance] = useState<ReactFlowInstance<DiagramNode> | null>(null);
  useEffect(() => {
    setPositioned(layout);
    // Re-frame after the new positions render (e.g. direction or config changed).
    const frame = requestAnimationFrame(() => void instance?.fitView(fitViewOptions));
    return () => cancelAnimationFrame(frame);
  }, [layout, setPositioned, instance]);

  const graph = useMemo(
    () => buildFlowGraph(config, { answers, currentStepId }),
    [config, answers, currentStepId],
  );
  const byId = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph]);

  const nodes = useMemo(
    () =>
      positioned.flatMap((n): DiagramNode[] => {
        const node = byId.get(n.id);
        return node
          ? [{ ...n, type: node.kind, data: { node, direction, theme } } as DiagramNode]
          : [];
      }),
    [positioned, byId, direction, theme],
  );

  const edges = useMemo(
    () =>
      graph.edges.map((e): Edge => ({
        id: e.id,
        source: e.source,
        target: e.target,
        type: "smoothstep",
        label: e.label,
        animated: e.taken,
        markerEnd: { type: MarkerType.ArrowClosed, color: e.taken ? theme.accent : theme.edge },
        style: {
          stroke: e.taken ? theme.accent : theme.edge,
          strokeWidth: e.taken ? 2.5 : 1.5,
          strokeDasharray: e.kind === "fallback" ? "6 4" : undefined,
        },
        labelStyle: {
          fontSize: 12,
          fontFamily: mono,
          fill: e.taken ? theme.accent : theme.text,
        },
        labelBgStyle: { fill: theme.labelBg, stroke: e.taken ? theme.accent : theme.border },
        labelBgPadding: [6, 4],
        labelBgBorderRadius: 4,
      })),
    [graph, theme],
  );

  return (
    <div className={className} style={{ width: "100%", height: "100%", ...style }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodeClick={(_, node) => {
          if (node.type === "step") onStepClick?.(node.id);
        }}
        nodesConnectable={false}
        edgesFocusable={false}
        onInit={setInstance}
        fitView
        fitViewOptions={fitViewOptions}
        minZoom={0.1}
        proOptions={{ hideAttribution: true }}
        // Pin React Flow's own chrome (controls, minimap) to the same mode as the cards.
        className={colorMode}
        style={{ background: theme.canvas }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1}
          color={theme.dots}
          bgColor={theme.canvas}
        />
        <Controls showInteractive={false} />
        {showMiniMap && (
          <MiniMap
            pannable
            zoomable
            bgColor={theme.cardBg}
            maskColor={theme.minimapMask}
            nodeColor={(n) =>
              statusColor(theme, (n.data as { node?: GraphNode }).node?.status ?? "idle")
            }
          />
        )}
      </ReactFlow>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Nodes
// ---------------------------------------------------------------------------

type NodeData<T> = { node: T; direction: LayoutDirection; theme: DiagramTheme };
type StepNodeType = Node<NodeData<StepGraphNode>, "step">;
type TerminalNodeType = Node<NodeData<TerminalGraphNode>, "start" | "submit">;
type DiagramNode = StepNodeType | TerminalNodeType;

const fitViewOptions = { padding: 0.15 };
const mono = "ui-monospace, SFMono-Regular, Menlo, monospace";
export interface DiagramTheme {
  canvas: string;
  dots: string;
  cardBg: string;
  text: string;
  muted: string;
  border: string;
  edge: string;
  labelBg: string;
  accent: string;
  /** Background of the current step's card. */
  accentSoft: string;
  /** Border of steps on the highlighted path. */
  visited: string;
  idle: string;
  badgeBg: string;
  required: string;
  warnBg: string;
  warnText: string;
  warnBorder: string;
  success: string;
  /** Text on filled (active) Start/Submit pills. */
  onFilled: string;
  minimapMask: string;
  shadow: string;
  focusRing: string;
}

export const lightDiagramTheme: DiagramTheme = {
  canvas: "#ffffff",
  dots: "#cbd5e1",
  cardBg: "#ffffff",
  text: "#0f172a",
  muted: "#64748b",
  border: "#cbd5e1",
  edge: "#94a3b8",
  labelBg: "#ffffff",
  accent: "#2563eb",
  accentSoft: "#eff6ff",
  visited: "#93c5fd",
  idle: "#e2e8f0",
  badgeBg: "#f1f5f9",
  required: "#dc2626",
  warnBg: "#fffbeb",
  warnText: "#92400e",
  warnBorder: "#fde68a",
  success: "#16a34a",
  onFilled: "#ffffff",
  minimapMask: "rgba(240, 240, 240, 0.6)",
  shadow: "0 1px 2px rgba(15,23,42,.06)",
  focusRing: "rgba(37,99,235,.15)",
};

/** Atom One Dark. */
export const darkDiagramTheme: DiagramTheme = {
  canvas: "#282c34",
  dots: "#3e4451",
  cardBg: "#21252b",
  text: "#abb2bf",
  muted: "#7f848e",
  border: "#3e4451",
  edge: "#5c6370",
  labelBg: "#21252b",
  accent: "#61afef",
  accentSoft: "#2c313a",
  visited: "#3b6a92",
  idle: "#3e4451",
  badgeBg: "#2c313a",
  required: "#e06c75",
  warnBg: "#3a3326",
  warnText: "#e5c07b",
  warnBorder: "#5c4f2e",
  success: "#98c379",
  onFilled: "#1b1f23",
  minimapMask: "rgba(27, 31, 35, 0.6)",
  shadow: "0 1px 3px rgba(0,0,0,.4)",
  focusRing: "rgba(97,175,239,.2)",
};

function statusColor(theme: DiagramTheme, status: NodeStatus) {
  return status === "current" ? theme.accent : status === "visited" ? theme.visited : theme.idle;
}

function Handles({ direction }: { direction: LayoutDirection }) {
  const style = { opacity: 0, pointerEvents: "none" } as const;
  return (
    <>
      <Handle
        type="target"
        position={direction === "TB" ? Position.Top : Position.Left}
        style={style}
      />
      <Handle
        type="source"
        position={direction === "TB" ? Position.Bottom : Position.Right}
        style={style}
      />
    </>
  );
}

function StepNode({ data }: NodeProps<StepNodeType>) {
  const { node, direction, theme } = data;
  const current = node.status === "current";
  return (
    <div
      style={{
        width: STEP_WIDTH,
        boxSizing: "border-box",
        background: current ? theme.accentSoft : theme.cardBg,
        border: `${current ? 2 : 1}px solid ${node.status === "idle" ? theme.border : statusColor(theme, node.status)}`,
        borderRadius: 10,
        boxShadow: current ? `0 0 0 4px ${theme.focusRing}` : theme.shadow,
        fontFamily: "system-ui, sans-serif",
        color: theme.text,
        fontSize: 13,
        cursor: "pointer",
      }}
    >
      <Handles direction={direction} />
      <div style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <strong style={{ fontSize: 14, flex: 1 }}>{node.title}</strong>
          {node.stepType === "review" && <Badge theme={theme}>review</Badge>}
        </div>
        <div style={{ fontFamily: mono, fontSize: 11, color: theme.muted }}>{node.id}</div>
      </div>
      <div style={{ padding: "4px 12px 8px" }}>
        {node.fields.map((f) => (
          <div key={f.id} style={{ padding: "4px 0" }}>
            <div style={{ display: "flex", gap: 6, alignItems: "baseline" }}>
              <span
                style={{
                  flex: 1,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
                title={f.label}
              >
                {f.label}
                {f.required && <span style={{ color: theme.required }}> *</span>}
              </span>
              <Badge theme={theme}>{f.mask ? `${f.type} · mask` : f.type}</Badge>
            </div>
            <div style={{ fontFamily: mono, fontSize: 11, color: theme.muted }}>{f.id}</div>
            {f.visibleWhen && (
              <div style={{ fontFamily: mono, fontSize: 11, color: theme.accent }}>
                shown if {f.visibleWhen}
              </div>
            )}
          </div>
        ))}
        {node.fields.length === 0 && (
          <div style={{ color: theme.muted, padding: "4px 0" }}>No fields</div>
        )}
      </div>
      {node.warnings.map((w) => (
        <div
          key={w}
          style={{
            background: theme.warnBg,
            color: theme.warnText,
            fontSize: 11,
            padding: "4px 12px",
            borderTop: `1px solid ${theme.warnBorder}`,
          }}
        >
          ⚠ {w}
        </div>
      ))}
    </div>
  );
}

function TerminalNode({ data }: NodeProps<TerminalNodeType>) {
  const { node, direction, theme } = data;
  const isStart = node.kind === "start";
  const active = node.status !== "idle";
  const color = isStart ? theme.text : theme.success;
  return (
    <div
      style={{
        width: 120,
        height: 44,
        boxSizing: "border-box",
        display: "grid",
        placeItems: "center",
        borderRadius: 22,
        border: `2px solid ${color}`,
        background: active ? color : theme.cardBg,
        color: active ? theme.onFilled : color,
        fontFamily: "system-ui, sans-serif",
        fontWeight: 600,
        fontSize: 13,
      }}
    >
      <Handles direction={direction} />
      {isStart ? "Start" : "Submit"}
    </div>
  );
}

function Badge({ children, theme }: { children: ReactNode; theme: DiagramTheme }) {
  return (
    <span
      style={{
        fontFamily: mono,
        fontSize: 10,
        color: theme.muted,
        background: theme.badgeBg,
        borderRadius: 4,
        padding: "1px 5px",
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </span>
  );
}

const nodeTypes: NodeTypes = { step: StepNode, start: TerminalNode, submit: TerminalNode };
