"use client";

import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";

export function cx(...c: Array<string | false | null | undefined>) {
  return c.filter(Boolean).join(" ");
}

export function Card({ children, className, title, icon, right }: { children: ReactNode; className?: string; title?: ReactNode; icon?: ReactNode; right?: ReactNode }) {
  return (
    <section className={cx("rounded-xl border border-line bg-panel", className)}>
      {title && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="flex items-center gap-2 text-[13px] font-medium text-ink">
            {icon && <span className="text-dim">{icon}</span>}
            {title}
          </div>
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

export type Tone = "good" | "warm" | "warn" | "bad" | "muted" | "accent";

const TONE: Record<Tone, string> = {
  good: "bg-good/10 text-good border-good/25",
  warm: "bg-accent/10 text-accent border-accent/25",
  accent: "bg-accent/10 text-accent border-accent/25",
  warn: "bg-warn/10 text-warn border-warn/25",
  bad: "bg-bad/10 text-bad border-bad/25",
  muted: "bg-sunk text-dim border-line",
};

export function Badge({ tone = "muted", children, className, title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 tabular-nums text-[11px] font-medium", TONE[tone], className)}>
      {children}
    </span>
  );
}

/** One bordered row of summary numbers. Not a card grid. */
export function StatRow({ items }: { items: { label: string; value: string; sub?: string }[] }) {
  return (
    <div className="grid grid-cols-2 divide-line overflow-hidden rounded-xl border border-line bg-panel sm:flex sm:divide-x">
      {items.map((i) => (
        <div key={i.label} className="min-w-0 flex-1 px-4 py-3">
          <div className="text-[12px] text-dim">{i.label}</div>
          <div className="mt-1 text-[20px] font-semibold leading-tight tabular-nums text-ink">{i.value}</div>
          {i.sub && <div className="mt-0.5 truncate text-[12px] text-faint">{i.sub}</div>}
        </div>
      ))}
    </div>
  );
}

export function Segmented<T extends string>({ options, value, onChange, all = "All" }: { options: readonly T[]; value: T | "all"; onChange: (v: T | "all") => void; all?: string }) {
  const opts: Array<T | "all"> = ["all", ...options];
  return (
    <div className="flex flex-wrap gap-1 rounded-lg border border-line bg-sunk p-1">
      {opts.map((o) => (
        <button
          key={o}
          onClick={() => onChange(o)}
          className={cx(
            "rounded-md px-2.5 py-1 text-[12px] transition-colors",
            value === o ? "bg-panel text-ink shadow-sm ring-1 ring-line" : "text-dim hover:text-ink",
          )}
        >
          {o === "all" ? all : o}
        </button>
      ))}
    </div>
  );
}

export function JsonView({ data, className }: { data: unknown; className?: string }) {
  return (
    <pre className={cx("scroll-thin overflow-auto rounded-lg border border-line bg-sunk p-3 font-mono text-[11px] leading-relaxed text-dim", className)}>
      <JsonLines value={data} />
    </pre>
  );
}

function JsonLines({ value }: { value: unknown }) {
  const text = JSON.stringify(value, null, 2);
  const parts = text.split(/("(?:\\.|[^"\\])*"(?:\s*:)?|\b-?\d+(?:\.\d+)?\b|\btrue\b|\bfalse\b|\bnull\b)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (/^".*":$/.test(p.replace(/\s/g, ""))) return <span key={i} className="text-ink">{p}</span>;
        if (p.startsWith('"')) return <span key={i} className="text-good">{p}</span>;
        if (/^-?\d/.test(p) || p === "true" || p === "false" || p === "null") return <span key={i} className="text-accent">{p}</span>;
        return <span key={i}>{p}</span>;
      })}
    </>
  );
}

export function Disclosure({ summary, children, defaultOpen = false }: { summary: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-1 text-[11.5px] text-dim hover:text-ink">
        <ChevronRight size={13} className={cx("transition-transform", open && "rotate-90")} />
        {summary}
      </button>
      {open && <div className="mt-2">{children}</div>}
    </div>
  );
}

export function Sparkline({ values, tone = "dim", width = 64, height = 20 }: { values: number[]; tone?: "good" | "bad" | "dim"; width?: number; height?: number }) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * (width - 4) + 2},${height - 2 - ((v - min) / span) * (height - 4)}`).join(" ");
  const color = tone === "good" ? "rgb(var(--good))" : tone === "bad" ? "rgb(var(--bad))" : "rgb(var(--faint))";
  const last = pts.split(" ").pop()!.split(",");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden>
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r={2} fill={color} />
    </svg>
  );
}

export function Meter({ value, max, tone = "accent" }: { value: number; max: number; tone?: "accent" | "good" | "warn" | "bad" }) {
  const w = Math.min(100, (value / max) * 100);
  const bg = { accent: "bg-accent", good: "bg-good", warn: "bg-warn", bad: "bg-bad" }[tone];
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-sunk">
      <div className={cx("h-full rounded-full", bg)} style={{ width: `${w}%` }} />
    </div>
  );
}
