import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Credential store.
 * - Environment variables always win (required on Netlify or Vercel, where the disk is read-only).
 * - Otherwise keys entered in the Connect tab are written to .ensemble/connections.json,
 *   encrypted with AES-256-GCM. The encryption key comes from ENSEMBLE_SECRET or a
 *   generated .ensemble/secret.key. Secrets are never sent back to the browser.
 */

export const SECRET_NAMES = [
  "HUBSPOT_TOKEN", "OPENAI_API_KEY", "CLAY_INGEST_KEY",
  "CALCOM_WEBHOOK_SECRET", "FATHOM_WEBHOOK_SECRET", "FIREFLIES_API_KEY", "FIREFLIES_WEBHOOK_SECRET",
  "EMAILBISON_API_KEY", "HEYREACH_API_KEY", "LEMLIST_API_KEY", "COMPOSIO_API_KEY", "COMPOSIO_WEBHOOK_SECRET", "COMPOSIO_API_KEY", "COMPOSIO_WEBHOOK_SECRET",
] as const;
export type SecretName = (typeof SECRET_NAMES)[number];

const DIR = path.join(process.cwd(), ".ensemble");
const FILE = path.join(DIR, "connections.json");
const KEY_FILE = path.join(DIR, "secret.key");
const STATS_FILE = path.join(DIR, "stats.json");

export const isReadOnlyHost = () => Boolean(process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME);

function encKey(): Buffer {
  if (process.env.ENSEMBLE_SECRET) return createHash("sha256").update(process.env.ENSEMBLE_SECRET).digest();
  if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true });
  if (!existsSync(KEY_FILE)) writeFileSync(KEY_FILE, randomBytes(32).toString("hex"), { mode: 0o600 });
  return Buffer.from(readFileSync(KEY_FILE, "utf8").trim(), "hex");
}

function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", encKey(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}

function decrypt(blob: string): string {
  const [iv, tag, data] = blob.split(".").map((s) => Buffer.from(s, "base64"));
  const d = createDecipheriv("aes-256-gcm", encKey(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString("utf8");
}

function readFileStore(): Partial<Record<SecretName, string>> {
  try {
    if (!existsSync(FILE)) return {};
    const raw = JSON.parse(readFileSync(FILE, "utf8")) as Record<string, string>;
    const out: Partial<Record<SecretName, string>> = {};
    for (const [k, v] of Object.entries(raw)) {
      try {
        out[k as SecretName] = decrypt(v);
      } catch {
        /* key rotated or file tampered — ignore that entry */
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function getSecret(name: SecretName): string | undefined {
  const env = process.env[name];
  if (env && env.trim()) return env.trim();
  return readFileStore()[name];
}

export function secretSource(name: SecretName): "env" | "saved" | null {
  if (process.env[name]?.trim()) return "env";
  return readFileStore()[name] ? "saved" : null;
}

export function saveSecrets(values: Partial<Record<SecretName, string | null>>) {
  if (isReadOnlyHost()) throw new Error("This host has a read-only disk. Set these as environment variables instead.");
  const current = readFileStore();
  for (const [k, v] of Object.entries(values)) {
    if (!(SECRET_NAMES as readonly string[]).includes(k)) continue;
    if (v === null || v === "") delete current[k as SecretName];
    else if (typeof v === "string") current[k as SecretName] = v.trim();
  }
  if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true });
  const enc = Object.fromEntries(Object.entries(current).map(([k, v]) => [k, encrypt(v as string)]));
  writeFileSync(FILE, JSON.stringify(enc, null, 2), { mode: 0o600 });
}

export function mask(v?: string) {
  if (!v) return null;
  return v.length <= 8 ? "••••" : `${v.slice(0, 4)}••••${v.slice(-4)}`;
}

/** The key Clay must send in the x-ensemble-key header. Generated on first use. */
export function getOrCreateIngestKey(): string {
  const existing = getSecret("CLAY_INGEST_KEY");
  if (existing) return existing;
  const key = "apk_" + randomBytes(18).toString("base64url");
  if (!isReadOnlyHost()) saveSecrets({ CLAY_INGEST_KEY: key });
  return key;
}

/* ---- tiny local counters (dedupe catches since connecting) ---- */

export function bumpStat(name: string, by = 1) {
  if (isReadOnlyHost()) return;
  try {
    if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true });
    const s = existsSync(STATS_FILE) ? JSON.parse(readFileSync(STATS_FILE, "utf8")) : {};
    s[name] = (s[name] ?? 0) + by;
    writeFileSync(STATS_FILE, JSON.stringify(s));
  } catch {
    /* stats are best-effort */
  }
}

export function readStat(name: string): number {
  try {
    return existsSync(STATS_FILE) ? Number(JSON.parse(readFileSync(STATS_FILE, "utf8"))[name] ?? 0) : 0;
  } catch {
    return 0;
  }
}

/** Live routes expose CRM data, so a deployed copy must be behind an access code. */
export function liveGuard(): string | null {
  if (isReadOnlyHost() && !process.env.ENSEMBLE_ACCESS_CODE) {
    return "Set ENSEMBLE_ACCESS_CODE before using live data on a deployed copy.";
  }
  return null;
}
