"use client";

import { useMemo, useState } from "react";
import { Bot, Braces, Clock, Database, Download, FileSpreadsheet, Globe, Network, Sheet, Sparkles, Webhook } from "lucide-react";
import workflow from "../../n8n/ensemble-outbound-experiment-analyzer-v1.json";
import { Badge, Card, JsonView, cx } from "./ui";

interface WfNode {
  id: string;
  name: string;
  type: string;
  typeVersion: number;
  position: number[];
  parameters: Record<string, unknown>;
}

const NODES = workflow.nodes as unknown as WfNode[];
const CONNECTIONS = workflow.connections as unknown as Record<string, Record<string, Array<Array<{ node: string; type: string }>>>>;

const W = 176;
const H = 58;
const PAD = 40;

function iconFor(type: string) {
  if (type.includes("scheduleTrigger")) return Clock;
  if (type.includes("webhook")) return Webhook;
  if (type.includes("googleSheets")) return FileSpreadsheet;
  if (type.includes("dataTable")) return Database;
  if (type.includes("agent")) return Bot;
  if (type.includes("lmChat")) return Sparkles;
  if (type.includes("outputParser")) return Braces;
  if (type.includes("httpRequest")) return Globe;
  return Sheet;
}

const STAGE: Record<string, { label: string; tone: string }> = {
  "Daily 7:30 AM": { label: "trigger", tone: "accent" },
  "On-demand Webhook": { label: "trigger", tone: "accent" },
  "Normalize + Dedupe": { label: "bottleneck 2", tone: "warn" },
  "AI Synthesis + Reply Classifier": { label: "bottleneck 3 + 4", tone: "warn" },
  "Guardrail Lint": { label: "bottleneck 3", tone: "warn" },
  "Build Experiment Rollup": { label: "bottleneck 4", tone: "warn" },
};

export default function Architecture() {
  const [selected, setSelected] = useState<string>("Normalize + Dedupe");

  const { minX, minY, width, height, pos } = useMemo(() => {
    const xs = NODES.map((n) => n.position[0]);
    const ys = NODES.map((n) => n.position[1]);
    const minX = Math.min(...xs) - PAD;
    const minY = Math.min(...ys) - PAD;
    const pos = Object.fromEntries(NODES.map((n) => [n.name, { x: n.position[0], y: n.position[1] }]));
    return { minX, minY, width: Math.max(...xs) - minX + W + PAD, height: Math.max(...ys) - minY + H + PAD, pos };
  }, []);

  const edges = useMemo(() => {
    const out: Array<{ from: string; to: string; kind: string }> = [];
    for (const [from, byType] of Object.entries(CONNECTIONS)) {
      for (const [kind, groups] of Object.entries(byType)) {
        for (const g of groups) for (const c of g) out.push({ from, to: c.node, kind });
      }
    }
    return out;
  }, []);

  const node = NODES.find((n) => n.name === selected)!;
  const code = typeof node.parameters.jsCode === "string" ? (node.parameters.jsCode as string) : null;
  const params = Object.fromEntries(Object.entries(node.parameters).filter(([k]) => k !== "jsCode"));

  function download() {
    const blob = new Blob([JSON.stringify(workflow, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ensemble-outbound-experiment-analyzer-v1.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <Card
        title="n8n pipeline · Ensemble Outbound Experiment Analyzer v1"
        icon={<Network size={14} />}
        right={
          <button onClick={download} className="inline-flex items-center gap-1.5 rounded-md bg-ink px-3 py-1.5 text-[12px] font-medium text-bg hover:opacity-90">
            <Download size={13} /> Download n8n Workflow (.json)
          </button>
        }
      >
        <div className="scroll-thin overflow-x-auto">
          <svg viewBox={`${minX} ${minY} ${width} ${height}`} className="min-w-[1100px]" style={{ width: "100%", height: "auto" }}>
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill="rgb(var(--faint))" />
              </marker>
            </defs>
            {edges.map((e, i) => {
              const a = pos[e.from];
              const b = pos[e.to];
              if (!a || !b) return null;
              if (e.kind !== "main") {
                const x1 = a.x + W / 2;
                const y1 = a.y;
                const x2 = b.x + W / 2 + (a.x < b.x ? -30 : 30);
                const y2 = b.y + H;
                return <path key={i} d={`M${x1},${y1} C${x1},${y1 - 60} ${x2},${y2 + 60} ${x2},${y2}`} fill="none" stroke="rgb(var(--accent))" strokeOpacity={0.6} strokeWidth={1.5} strokeDasharray="3 4" />;
              }
              const x1 = a.x + W;
              const y1 = a.y + H / 2;
              const x2 = b.x;
              const y2 = b.y + H / 2;
              const dx = Math.max(40, (x2 - x1) / 2);
              const active = selected === e.from || selected === e.to;
              return (
                <path
                  key={i}
                  d={`M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2 - 2},${y2}`}
                  fill="none"
                  stroke={active ? "rgb(var(--accent))" : "rgb(var(--faint))"}
                  strokeWidth={active ? 2 : 1.4}
                  markerEnd="url(#arrow)"
                />
              );
            })}
            {NODES.map((n) => {
              const Icon = iconFor(n.type);
              const p = pos[n.name];
              const isSel = n.name === selected;
              const stage = STAGE[n.name];
              const sub = n.type.includes("lmChat") || n.type.includes("outputParser");
              return (
                <g key={n.id} transform={`translate(${p.x},${p.y})`} onClick={() => setSelected(n.name)} className="cursor-pointer">
                  <rect
                    width={W}
                    height={H}
                    rx={10}
                    fill="rgb(var(--panel))"
                    stroke={isSel ? "rgb(var(--accent))" : "rgb(var(--line))"}
                    strokeWidth={isSel ? 2 : 1}
                    strokeDasharray={sub ? "4 3" : undefined}
                  />
                  <foreignObject x={0} y={0} width={W} height={H}>
                    <div className="flex h-full items-center gap-2.5 px-3">
                      <div className={cx("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", isSel ? "bg-accent/15 text-accent" : "bg-sunk text-dim")}>
                        <Icon size={15} />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[11.5px] font-medium leading-tight text-ink">{n.name}</div>
                        <div className="truncate tabular-nums text-[9.5px] text-faint">{n.type.split(".").pop()}</div>
                      </div>
                    </div>
                  </foreignObject>
                  {stage && (
                    <text x={W / 2} y={-8} textAnchor="middle" className="tabular-nums" fontSize={9.5} fill={stage.tone === "warn" ? "rgb(var(--warn))" : "rgb(var(--accent))"}>
                      {stage.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </Card>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card title={node.name} icon={(() => { const I = iconFor(node.type); return <I size={14} />; })()} right={<Badge tone="muted">{node.type} · v{node.typeVersion}</Badge>}>
          <div className="space-y-3 p-4">
            {code ? (
              <pre className="scroll-thin max-h-[420px] overflow-auto rounded-lg border border-line bg-sunk p-3 font-mono text-[11px] leading-relaxed text-dim">{code}</pre>
            ) : (
              <JsonView data={params} className="max-h-[420px]" />
            )}
          </div>
        </Card>
        <Card title="How the four bottlenecks map to nodes">
          <ol className="space-y-3 p-4 text-[12px] leading-relaxed text-dim">
            <li><span className="font-medium text-ink">1 · Clay cell overflow.</span> Raw job HTML never enters Clay. <code className="font-mono text-ink">Normalize + Dedupe</code> strips it to ≤ 2,500 chars; the agent returns structured fields that fit in one cell.</li>
            <li><span className="font-medium text-ink">2 · Silent dedupe failures.</span> IDs cast to trimmed strings, LinkedIn → slug, URL → root domain, then an FNV hash. Checked against the Data Table reservoir before any LLM call. Batch cap 100 per run.</li>
            <li><span className="font-medium text-ink">3 · Cliché openers.</span> System prompt bans the tropes; <code className="font-mono text-ink">Guardrail Lint</code> re-checks every output and blanks any opener that fails (word count, one question, evidence grounding).</li>
            <li><span className="font-medium text-ink">4 · Reply rollup.</span> Same agent classifies replies; <code className="font-mono text-ink">Build Experiment Rollup</code> writes Variant × ICP reply % vs. meeting % to Sheets, and the CRM patch syncs intent to HubSpot / Attio.</li>
          </ol>
          <div className="border-t border-line px-4 py-3 text-[11px] text-faint">
            Import: n8n → Workflows → Import from file. Replace the sheet ID and four credential placeholders, create the <code className="font-mono">ensemble_reservoir</code> Data Table, then activate.
          </div>
        </Card>
      </div>
    </div>
  );
}
