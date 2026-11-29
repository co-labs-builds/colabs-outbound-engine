"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Copy, KeyRound, Loader2, Plug, RefreshCw, Send, Sparkles, Table2 } from "lucide-react";
import { SAMPLE_JOB_POSTS } from "@/data/sampleJobPosts";
import { Badge, Card, JsonView, cx } from "./ui";
import { AssetsCard, DatabaseCard, SourcesCard } from "./Sources";
import { ComposioCard } from "./Composio";

export interface ConnStatus {
  readOnlyHost: boolean;
  accessCodeSet: boolean;
  hubspot: { connected: boolean; source: "env" | "saved" | null; masked: string | null };
  openai: { connected: boolean; source: "env" | "saved" | null; masked: string | null };
  clay: { ingestKey: string; source: "env" | "saved" | null };
  db?: { backend: "postgres" | "local"; ok: boolean; touches: number; error?: string };
  secrets?: Record<string, boolean>;
  composio?: { connected: boolean; masked: string | null };
}

const HUBSPOT_SCOPES = ["crm.objects.contacts.read", "crm.objects.contacts.write", "crm.schemas.contacts.write", "crm.objects.companies.read", "sales-email-read"];

export default function Connect({ status, refresh, onGoLive }: { status: ConnStatus | null; refresh: () => void; onGoLive: () => void }) {
  if (!status) {
    return (
      <div className="flex items-center gap-2 text-[13px] text-dim">
        <Loader2 size={14} className="animate-spin" /> Checking connections…
      </div>
    );
  }
  const steps = [
    { label: "Database", done: Boolean(status.db?.ok) },
    { label: "Connect tools (Composio or webhooks)", done: (status.db?.touches ?? 0) > 0 },
    { label: "Wire the Clay column", done: false },
    { label: "Switch to Live", done: false },
  ];
  return (
    <div className="space-y-5">
      {status.readOnlyHost && (
        <Banner tone="warn">
          This copy is deployed on a read-only host, so keys can&apos;t be saved from this screen. Set <code>HUBSPOT_TOKEN</code>, <code>OPENAI_API_KEY</code> (optional), <code>CLAY_INGEST_KEY</code> and <code>ENSEMBLE_ACCESS_CODE</code> as environment variables, then redeploy.
        </Banner>
      )}
      {status.readOnlyHost && !status.accessCodeSet && (
        <Banner tone="bad">No <code>ENSEMBLE_ACCESS_CODE</code> is set. Live data stays off until this deployment is behind an access code.</Banner>
      )}

      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        {steps.map((s, i) => (
          <div key={s.label} className="flex items-center gap-2">
            <span className={cx("flex h-5 w-5 items-center justify-center rounded-full border tabular-nums text-[10.5px]", s.done ? "border-good/40 bg-good/10 text-good" : "border-line text-dim")}>
              {s.done ? <Check size={11} /> : i + 1}
            </span>
            <span className={s.done ? "text-ink" : "text-dim"}>{s.label}</span>
            {i < steps.length - 1 && <span className="mx-1 h-px w-6 bg-line" />}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <DatabaseCard status={status} />
        <ComposioCard status={status} refresh={refresh} />
      </div>
      <SourcesCard status={status} refresh={refresh} />
      <AssetsCard />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-3">
        <ClayCard ingestKey={status.clay.ingestKey} readOnly={status.readOnlyHost} refresh={refresh} />
        <HubSpotCard status={status} refresh={refresh} onGoLive={onGoLive} />
        <OpenAICard status={status} refresh={refresh} />
      </div>
      <CaptureCard ingestKey={status.clay.ingestKey} />
    </div>
  );
}

function Banner({ tone, children }: { tone: "warn" | "bad"; children: React.ReactNode }) {
  return (
    <div className={cx("flex items-start gap-2 rounded-lg border px-3 py-2.5 text-[12px]", tone === "warn" ? "border-warn/30 bg-warn/5 text-warn" : "border-bad/30 bg-bad/5 text-bad")}>
      <AlertTriangle size={14} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

function useSaver(service: string, refresh: () => void) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = useCallback(
    async (value: string | null) => {
      setBusy(true);
      setMsg(null);
      try {
        const r = await fetch("/api/connections", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ service, value }) });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error);
        setMsg({ ok: true, text: value === null ? "Disconnected." : "Connected and saved (encrypted on this machine)." });
        refresh();
        return true;
      } catch (e) {
        setMsg({ ok: false, text: e instanceof Error ? e.message : "Failed" });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [service, refresh],
  );
  return { busy, msg, save };
}

function SecretInput({ placeholder, onSubmit, busy, disabled }: { placeholder: string; onSubmit: (v: string) => Promise<boolean>; busy: boolean; disabled?: boolean }) {
  const [v, setV] = useState("");
  return (
    <form
      className="flex gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (v.trim() && (await onSubmit(v.trim()))) setV("");
      }}
    >
      <input
        type="password"
        autoComplete="off"
        value={v}
        disabled={disabled}
        onChange={(e) => setV(e.target.value)}
        placeholder={placeholder}
        className="min-w-0 flex-1 rounded-lg border border-line bg-sunk px-3 py-2 font-mono text-[12px] text-ink outline-none placeholder:text-faint focus:border-accent/50 disabled:opacity-50"
      />
      <button disabled={busy || !v.trim() || disabled} className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-2 text-[12px] font-medium text-bg disabled:opacity-40">
        {busy ? <Loader2 size={13} className="animate-spin" /> : <Plug size={13} />} Test &amp; save
      </button>
    </form>
  );
}

function ConnectedRow({ masked, source, onDisconnect, busy }: { masked: string | null; source: string | null; onDisconnect: () => void; busy: boolean }) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-good/25 bg-good/5 px-3 py-2 text-[12px]">
      <span className="flex items-center gap-2 text-good">
        <Check size={13} /> Connected <span className="tabular-nums text-dim">{masked}</span>
        <Badge tone="muted">{source === "env" ? "from env" : "saved"}</Badge>
      </span>
      {source === "saved" && (
        <button disabled={busy} onClick={onDisconnect} className="text-[11.5px] text-dim hover:text-bad">
          Disconnect
        </button>
      )}
    </div>
  );
}

function Msg({ msg }: { msg: { ok: boolean; text: string } | null }) {
  if (!msg) return null;
  return <div className={cx("text-[11.5px]", msg.ok ? "text-good" : "text-bad")}>{msg.text}</div>;
}

/* ------------------------------------------------------------------ */

function HubSpotCard({ status, refresh, onGoLive }: { status: ConnStatus; refresh: () => void; onGoLive: () => void }) {
  const { busy, msg, save } = useSaver("hubspot", refresh);
  const [install, setInstall] = useState<{ busy: boolean; results?: { name: string; status: string; message?: string }[]; error?: string }>({ busy: false });

  async function runInstall() {
    setInstall({ busy: true });
    try {
      const r = await fetch("/api/hubspot/install", { method: "POST" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setInstall({ busy: false, results: d.results });
    } catch (e) {
      setInstall({ busy: false, error: e instanceof Error ? e.message : "Failed" });
    }
  }

  const created = install.results?.filter((r) => r.status === "created").length ?? 0;
  const existed = install.results?.filter((r) => r.status === "exists").length ?? 0;
  const failed = install.results?.filter((r) => r.status === "error") ?? [];

  return (
    <Card title="HubSpot" icon={<KeyRound size={14} />} right={<Badge tone={status.hubspot.connected ? "good" : "muted"}>{status.hubspot.connected ? "connected" : "optional"}</Badge>}>
      <div className="space-y-4 p-4 text-[12.5px]">
        <p className="leading-relaxed text-dim">Optional. Used to catch duplicates against the CRM before enrichment, and to write reply intent back to contacts. Create a private app in HubSpot (Settings → Integrations → Private Apps) with these scopes, then paste its access token.</p>
        <div className="flex flex-wrap gap-1">
          {HUBSPOT_SCOPES.map((s) => (
            <Badge key={s} tone="muted">{s}</Badge>
          ))}
        </div>
        {status.hubspot.connected ? (
          <ConnectedRow masked={status.hubspot.masked} source={status.hubspot.source} busy={busy} onDisconnect={() => save(null)} />
        ) : (
          <SecretInput placeholder="pat-na1-…" onSubmit={save} busy={busy} disabled={status.readOnlyHost} />
        )}
        <Msg msg={msg} />

        {status.hubspot.connected && (
          <div className="space-y-3 border-t border-line pt-4">
            <div>
              <div className="font-medium text-ink">Install Ensemble properties</div>
              <p className="mt-1 leading-relaxed text-dim">
                Adds an &quot;Ensemble outbound experiments&quot; group with 27 contact properties (<code className="font-mono text-[11px]">ensemble_experiment_id</code>, <code className="font-mono text-[11px]">ensemble_message_variant</code>, <code className="font-mono text-[11px]">ensemble_last_reply_intent</code>…). Safe to re-run; existing properties are left alone.
              </p>
            </div>
            <button onClick={runInstall} disabled={install.busy} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-[12px] text-ink hover:bg-sunk disabled:opacity-40">
              {install.busy ? <Loader2 size={13} className="animate-spin" /> : <Table2 size={13} />} Install properties
            </button>
            {install.results && (
              <div className="text-[11.5px] text-dim">
                {created} created · {existed} already existed{failed.length ? ` · ${failed.length} failed: ${failed[0].message}` : ""}
              </div>
            )}
            {install.error && <div className="text-[11.5px] text-bad">{install.error}</div>}
            <div className="rounded-lg bg-sunk p-3 text-[11.5px] leading-relaxed text-dim">
              To put a contact in an experiment, set <code className="font-mono">ensemble_experiment_id</code>, <code className="font-mono">ensemble_message_variant</code>, <code className="font-mono">ensemble_icp_segment</code> and <code className="font-mono">ensemble_sent_at</code>. Clay&apos;s HubSpot integration can map these from table columns. Replies and booked meetings are read from HubSpot&apos;s own email and meeting activity.
            </div>
            <button onClick={onGoLive} className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-[12px] font-medium text-bg">
              Switch dashboard to Live data
            </button>
          </div>
        )}
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */

const CLAY_BODY = `{
  "job_post_url": "{{Job Post URL}}",
  "linkedin_url": "{{LinkedIn Profile}}",
  "domain": "{{Company Domain}}",
  "email": "{{Work Email}}",
  "hubspot_contact_id": "{{HubSpot Contact ID}}",
  "first_name": "{{First Name}}",
  "last_name": "{{Last Name}}",
  "company": "{{Company Name}}",
  "role": "{{Job Title Hiring For}}",
  "use_llm": false
}`;

const CLAY_FIELDS = ["status", "duplicate", "recommended_opening", "detected_stack", "hiring_pain_signals", "workflow_gaps", "personalization_hook", "research_confidence", "lint_pass", "company_contact_hash"];

function ClayCard({ ingestKey, readOnly, refresh }: { ingestKey: string; readOnly: boolean; refresh: () => void }) {
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const [test, setTest] = useState<{ busy: boolean; result?: unknown; error?: string }>({ busy: false });
  const { busy, save } = useSaver("clay", refresh);
  useEffect(() => setOrigin(window.location.origin), []);
  const endpoint = `${origin}/api/clay/enrich`;
  const isLocal = /localhost|127\.0\.0\.1/.test(origin);

  function copy(label: string, text: string) {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(label);
      setTimeout(() => setCopied(null), 1500);
    });
  }

  async function runTest() {
    setTest({ busy: true });
    const s = SAMPLE_JOB_POSTS[0];
    try {
      const r = await fetch("/api/clay/enrich", {
        method: "POST",
        headers: { "content-type": "application/json", "x-ensemble-key": ingestKey },
        body: JSON.stringify({ job_post_html: s.raw, linkedin_url: "https://www.linkedin.com/in/new-prospect-test/", domain: "ledgerline.io", first_name: s.firstName, last_name: "Test", company: s.company, role: s.role }),
      });
      setTest({ busy: false, result: await r.json() });
    } catch (e) {
      setTest({ busy: false, error: e instanceof Error ? e.message : "Failed" });
    }
  }

  const CopyBtn = ({ label, text }: { label: string; text: string }) => (
    <button onClick={() => copy(label, text)} className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line px-2 py-1 text-[11px] text-dim hover:text-ink">
      {copied === label ? <Check size={11} className="text-good" /> : <Copy size={11} />} {copied === label ? "Copied" : "Copy"}
    </button>
  );

  return (
    <Card title="Clay" icon={<Table2 size={14} />} right={<Badge tone="accent">any plan · no Clay key needed</Badge>}>
      <div className="space-y-4 p-4 text-[12.5px]">
        <p className="leading-relaxed text-dim">
          Clay calls this app, not the other way around. Add an <span className="text-ink">HTTP API</span> column to your table that POSTs each row here. The job post is fetched and cleaned outside Clay, and only short structured fields come back, so you stay under the cell limit.
        </p>

        <Field label="Method · URL">
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md bg-sunk px-2 py-1.5 font-mono text-[11px] text-ink">POST {endpoint}</code>
            <CopyBtn label="url" text={endpoint} />
          </div>
        </Field>
        <Field label="Header">
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md bg-sunk px-2 py-1.5 font-mono text-[11px] text-ink">x-ensemble-key: {ingestKey.slice(0, 8)}••••••••</code>
            <CopyBtn label="key" text={ingestKey} />
            {!readOnly && (
              <button disabled={busy} onClick={() => save(null)} title="Generate a new key (the old one stops working)" className="rounded-md border border-line p-1 text-dim hover:text-ink">
                <RefreshCw size={12} />
              </button>
            )}
          </div>
        </Field>
        <Field label="Body (swap in your column names)">
          <div className="relative">
            <pre className="scroll-thin overflow-auto rounded-md bg-sunk p-2.5 font-mono text-[10.5px] leading-relaxed text-dim">{CLAY_BODY}</pre>
            <div className="absolute right-2 top-2"><CopyBtn label="body" text={CLAY_BODY} /></div>
          </div>
        </Field>
        <Field label="Map these response fields to columns">
          <div className="flex flex-wrap gap-1">{CLAY_FIELDS.map((f) => <Badge key={f} tone="muted">{f}</Badge>)}</div>
        </Field>
        <p className="text-[11.5px] leading-relaxed text-dim">
          Send <code className="font-mono">job_post_url</code> to keep raw HTML out of Clay entirely, or <code className="font-mono">job_post_html</code> if you already scraped it. Rows that match an existing HubSpot contact come back <code className="font-mono">skipped_duplicate</code> before any LLM spend. Use Clay&apos;s &quot;only run if&quot; on <code className="font-mono">status = ok</code> for the downstream HubSpot push.
        </p>
        {isLocal && (
          <div className="rounded-lg border border-warn/25 bg-warn/5 px-3 py-2 text-[11.5px] text-warn">
            Clay can&apos;t reach localhost. Deploy this app (Netlify works) or open a tunnel (e.g. <code className="font-mono">cloudflared tunnel --url http://localhost:3007</code>) and use that URL in Clay.
          </div>
        )}
        <div className="space-y-2 border-t border-line pt-4">
          <button onClick={runTest} disabled={test.busy} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-[12px] text-ink hover:bg-sunk disabled:opacity-40">
            {test.busy ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} Send a sample row (Ledgerline job post)
          </button>
          {test.error && <div className="text-[11.5px] text-bad">{test.error}</div>}
          {test.result !== undefined && <JsonView data={test.result} className="max-h-72" />}
        </div>
      </div>
    </Card>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] text-faint">{label}</div>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function OpenAICard({ status, refresh }: { status: ConnStatus; refresh: () => void }) {
  const { busy, msg, save } = useSaver("openai", refresh);
  return (
    <Card title="OpenAI" icon={<Sparkles size={14} />} right={<Badge tone={status.openai.connected ? "good" : "muted"}>{status.openai.connected ? "connected" : "optional"}</Badge>}>
      <div className="space-y-4 p-4 text-[12.5px]">
        <p className="leading-relaxed text-dim">
          Optional. Without it, openers come from the local engine (deterministic and free). With it, the Sandbox toggle and Clay rows sent with <code className="font-mono text-[11px]">&quot;use_llm&quot;: true</code> use the guardrailed prompt. Anything that fails the linter falls back to the local opener.
        </p>
        {status.openai.connected ? (
          <ConnectedRow masked={status.openai.masked} source={status.openai.source} busy={busy} onDisconnect={() => save(null)} />
        ) : (
          <SecretInput placeholder="sk-…" onSubmit={save} busy={busy} disabled={status.readOnlyHost} />
        )}
        <Msg msg={msg} />
        <div className="rounded-lg bg-sunk p-3 text-[11.5px] leading-relaxed text-dim">
          Keys are tested before they&apos;re saved, stored encrypted (AES-256-GCM) in <code className="font-mono">.ensemble/</code> on this machine, and never sent back to the browser. Environment variables override anything saved here.
        </div>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */

const SEND_EXAMPLE = `POST /api/events/send
{
  "send_id": "{{message_id}}",
  "experiment_id": "EXP-07",
  "variant": "v4: Case-Study First",
  "icp": "Series B+ CRO",
  "contact_email": "{{email}}",
  "title": "{{job_title}}",
  "sent_at": "{{sent_at}}",
  "step": 2,
  "subject": "{{subject}}",
  "body": "{{email_body}}",
  "attachment_type": "Case study PDF",
  "attachment_pain": "Proof it works at our stage"
}`;

const REPLY_EXAMPLE = `POST /api/events/reply
{
  "send_id": "{{in_reply_to_message_id}}",
  "contact_email": "{{from_email}}",
  "replied_at": "{{received_at}}",
  "body": "{{reply_text}}"
}

POST /api/events/meeting
{ "contact_email": "{{email}}", "booked_at": "{{start_time}}" }`;

function CaptureCard({ ingestKey }: { ingestKey: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (label: string, text: string) =>
    navigator.clipboard.writeText(text).then(() => {
      setCopied(label);
      setTimeout(() => setCopied(null), 1500);
    });
  return (
    <Card title="Capture webhooks · send, reply, meeting" icon={<Send size={14} />} right={<Badge tone="muted">x-ensemble-key: {ingestKey.slice(0, 8)}••••</Badge>}>
      <div className="grid gap-5 p-4 text-[12.5px] lg:grid-cols-[1fr_1fr_1fr]">
        <div className="space-y-2 leading-relaxed text-dim">
          <p>Point your sequencer (Smartlead, Instantly, HubSpot workflows) or n8n at these three endpoints, using the same key as Clay. Send the raw email text. Everything else is derived on arrival:</p>
          <ul className="space-y-1 text-[12px]">
            <li>• <span className="text-ink">Send:</span> recipient-local hour and day, seniority and function from the title, word count, questions, framework, angle, CTA type, personalization depth, clichés. Joined to the account&apos;s size, revenue, stage and industry from the Clay research.</li>
            <li>• <span className="text-ink">Reply:</span> time to reply, intent, sentiment, tone, every question asked and its theme, key phrases, and which of our words they echoed.</li>
            <li>• <span className="text-ink">Meeting:</span> the outcome everything is scored against.</li>
          </ul>
          <p className="text-[11.5px]">Tag <code className="font-mono">attachment_pain</code> with the objection the asset answers. That&apos;s the one field that can&apos;t be inferred from the text. Export any layer as CSV from <code className="font-mono">/api/events/sends?format=csv</code>.</p>
        </div>
        {[["send", SEND_EXAMPLE], ["reply", REPLY_EXAMPLE]].map(([label, text]) => (
          <div key={label} className="relative">
            <pre className="scroll-thin h-full overflow-auto rounded-md bg-sunk p-3 font-mono text-[10.5px] leading-relaxed text-dim">{text}</pre>
            <button onClick={() => copy(label, text)} className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md border border-line bg-panel px-2 py-1 text-[11px] text-dim hover:text-ink">
              {copied === label ? <Check size={11} className="text-good" /> : <Copy size={11} />} {copied === label ? "Copied" : "Copy"}
            </button>
          </div>
        ))}
      </div>
    </Card>
  );
}
