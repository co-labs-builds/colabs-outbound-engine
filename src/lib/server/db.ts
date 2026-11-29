/**
 * The single source of truth.
 *  - DATABASE_URL set  → Postgres (Supabase, Neon, RDS…). Tables are created on first use.
 *  - not set, local    → NDJSON files under .ensemble/db (dev only).
 *  - not set, hosted   → refuses writes with a clear message.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";
import type { Account } from "@/lib/schema";
import type { Touch } from "@/lib/touches";
import type { Change, Playbook } from "@/lib/playbook";
import { isReadOnlyHost } from "./store";

export interface Asset {
  id: string;
  url: string;
  label: string;
  /** The objection or pain this asset answers, e.g. "Proof it works at our stage". */
  pain: string;
  created_at: string;
}

export const backend = (): "postgres" | "local" => (process.env.DATABASE_URL ? "postgres" : "local");

/* ------------------------------------------------------------------ */
/* Postgres                                                            */
/* ------------------------------------------------------------------ */

let sql: ReturnType<typeof postgres> | null = null;
let migrated: Promise<void> | null = null;

function pg() {
  if (!sql) sql = postgres(process.env.DATABASE_URL!, { max: 3, idle_timeout: 20, prepare: false, ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL!) ? false : "require" });
  if (!migrated) migrated = migrate(sql);
  return migrated.then(() => sql!);
}

async function migrate(db: ReturnType<typeof postgres>) {
  await db.unsafe(`
    create table if not exists ensemble_touches (
      id            text primary key,
      type          text not null,
      channel       text not null,
      occurred_at   timestamptz not null,
      source        text not null,
      email         text not null default '',
      linkedin_slug text not null default '',
      phone         text not null default '',
      domain        text not null default '',
      name          text not null default '',
      title         text not null default '',
      company       text not null default '',
      campaign_id   text not null default '',
      campaign_name text not null default '',
      step          integer,
      subject       text not null default '',
      text          text not null default '',
      url           text not null default '',
      external_id   text not null default '',
      meta          jsonb not null default '{}'::jsonb,
      received_at   timestamptz not null default now()
    );
    create index if not exists ensemble_touches_time on ensemble_touches (occurred_at);
    create index if not exists ensemble_touches_email on ensemble_touches (email) where email <> '';
    create index if not exists ensemble_touches_li on ensemble_touches (linkedin_slug) where linkedin_slug <> '';
    alter table ensemble_touches add column if not exists phone text not null default '';
    create index if not exists ensemble_touches_phone on ensemble_touches (phone) where phone <> '';
    create index if not exists ensemble_touches_type on ensemble_touches (type);
    create table if not exists ensemble_accounts (
      root_domain text primary key,
      data        jsonb not null,
      updated_at  timestamptz not null default now()
    );
    create table if not exists ensemble_playbooks (
      version    text primary key,
      built_at   timestamptz not null default now(),
      data       jsonb not null,
      changes    jsonb not null default '[]'::jsonb
    );
    create table if not exists ensemble_assets (
      id         text primary key,
      url        text not null,
      label      text not null,
      pain       text not null default '',
      created_at timestamptz not null default now()
    );
  `);
}

/* ------------------------------------------------------------------ */
/* Local NDJSON                                                        */
/* ------------------------------------------------------------------ */

const DIR = path.join(process.cwd(), ".ensemble", "db");
type Table = "touches" | "accounts" | "assets" | "playbooks";
const file = (t: Table) => path.join(DIR, `${t}.ndjson`);

function localAppend(t: Table, rows: unknown[]) {
  if (isReadOnlyHost()) throw new Error("No database configured. Set DATABASE_URL (Supabase or any Postgres) to store events on a deployed copy.");
  if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true });
  if (rows.length) appendFileSync(file(t), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
}

function localRead<T>(t: Table): T[] {
  if (!existsSync(file(t))) return [];
  const out: T[] = [];
  for (const line of readFileSync(file(t), "utf8").split("\n")) {
    if (!line) continue;
    try {
      out.push(JSON.parse(line) as T);
    } catch {
      /* skip a torn line */
    }
  }
  return out;
}

function lastBy<T>(rows: T[], key: (r: T) => string) {
  const m = new Map<string, T>();
  for (const r of rows) m.set(key(r), r);
  return [...m.values()];
}

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

/** Insert touches; duplicates (same id) are ignored. Returns how many were new. */
export async function saveTouches(touches: Touch[]): Promise<number> {
  if (!touches.length) return 0;
  if (backend() === "postgres") {
    const db = await pg();
    const rows = touches.map((t) => ({ ...t, meta: db.json(t.meta as never) }));
    const r = await db`insert into ensemble_touches ${db(rows as never, "id", "type", "channel", "occurred_at", "source", "email", "linkedin_slug", "phone", "domain", "name", "title", "company", "campaign_id", "campaign_name", "step", "subject", "text", "url", "external_id", "meta")} on conflict (id) do nothing returning id`;
    return r.length;
  }
  const seen = new Set(localRead<Touch>("touches").map((t) => t.id));
  const fresh = touches.filter((t) => !seen.has(t.id) && seen.add(t.id));
  localAppend("touches", fresh);
  return fresh.length;
}

export async function readTouches(sinceIso?: string): Promise<Touch[]> {
  if (backend() === "postgres") {
    const db = await pg();
    const since = sinceIso ?? "1970-01-01";
    const rows = await db`select id, type, channel, occurred_at, source, email, linkedin_slug, phone, domain, name, title, company, campaign_id, campaign_name, step, subject, text, url, external_id, meta from ensemble_touches where occurred_at >= ${since} order by occurred_at`;
    return rows.map((r) => ({ ...(r as unknown as Touch), occurred_at: new Date(r.occurred_at as string).toISOString() }));
  }
  const all = localRead<Touch>("touches");
  const t0 = sinceIso ? Date.parse(sinceIso) : 0;
  return all.filter((t) => Date.parse(t.occurred_at) >= t0).sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
}

export async function saveAccount(a: Account) {
  if (!a.root_domain) return;
  if (backend() === "postgres") {
    const db = await pg();
    await db`insert into ensemble_accounts (root_domain, data) values (${a.root_domain}, ${db.json(a as never)}) on conflict (root_domain) do update set data = excluded.data, updated_at = now()`;
    return;
  }
  localAppend("accounts", [a]);
}

export async function readAccounts(): Promise<Account[]> {
  if (backend() === "postgres") {
    const db = await pg();
    return (await db`select data from ensemble_accounts`).map((r) => r.data as Account);
  }
  return lastBy(localRead<Account>("accounts"), (a) => a.root_domain);
}

export async function getAccount(rootDomain: string): Promise<Account | undefined> {
  return (await readAccounts()).find((a) => a.root_domain === rootDomain);
}

export async function saveAsset(a: Asset) {
  if (backend() === "postgres") {
    const db = await pg();
    await db`insert into ensemble_assets (id, url, label, pain) values (${a.id}, ${a.url}, ${a.label}, ${a.pain}) on conflict (id) do update set url = excluded.url, label = excluded.label, pain = excluded.pain`;
    return;
  }
  localAppend("assets", [a]);
}

export async function listAssets(): Promise<Asset[]> {
  if (backend() === "postgres") {
    const db = await pg();
    return (await db`select id, url, label, pain, created_at from ensemble_assets order by created_at desc`).map((r) => ({ ...(r as unknown as Asset), created_at: new Date(r.created_at as string).toISOString() }));
  }
  return lastBy(localRead<Asset>("assets"), (a) => a.id).reverse();
}

export async function getAsset(id: string) {
  return (await listAssets()).find((a) => a.id === id);
}

export interface PlaybookRecord {
  version: string;
  built_at: string;
  data: Playbook;
  changes: Change[];
}

/** Store a playbook version. Same version twice is a no-op. */
export async function savePlaybook(r: PlaybookRecord) {
  if (backend() === "postgres") {
    const db = await pg();
    await db`insert into ensemble_playbooks (version, built_at, data, changes) values (${r.version}, ${r.built_at}, ${db.json(r.data as never)}, ${db.json(r.changes as never)}) on conflict (version) do nothing`;
    return;
  }
  if (localRead<PlaybookRecord>("playbooks").some((p) => p.version === r.version)) return;
  localAppend("playbooks", [r]);
}

/** Newest first. */
export async function listPlaybooks(limit = 20): Promise<PlaybookRecord[]> {
  if (backend() === "postgres") {
    const db = await pg();
    return (await db`select version, built_at, data, changes from ensemble_playbooks order by built_at desc limit ${limit}`).map((r) => ({ ...(r as unknown as PlaybookRecord), built_at: new Date(r.built_at as string).toISOString() }));
  }
  return localRead<PlaybookRecord>("playbooks").reverse().slice(0, limit);
}

export async function dbStatus() {
  try {
    if (backend() === "postgres") {
      const db = await pg();
      const [{ n }] = await db`select count(*)::int as n from ensemble_touches`;
      return { backend: "postgres" as const, ok: true, touches: n as number };
    }
    return { backend: "local" as const, ok: !isReadOnlyHost(), touches: localRead<Touch>("touches").length };
  } catch (e) {
    return { backend: backend(), ok: false, touches: 0, error: e instanceof Error ? e.message : String(e) };
  }
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const esc = (v: unknown) => {
    const s = Array.isArray(v) ? v.join("; ") : v && typeof v === "object" ? JSON.stringify(v) : v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}
