/**
 * Composio as the one place the engine connects your tools (REST v3.1, x-api-key).
 *
 * Coverage, checked against Composio's toolkit pages on 2026-11-28:
 *   push  (trigger → our webhook): Fathom (webhook), Fireflies (polled by Composio)
 *   pull  (we call the tool on a schedule): Lemlist, HeyReach, Cal.com
 *   none  (use the direct webhook): EmailBison, RB2B
 *
 * Tool argument shapes are not fully documented; every call reports its own
 * error so the Connect tab shows exactly what worked against the real accounts.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { getSecret, saveSecrets } from "./store";

const BASE = "https://backend.composio.dev/api/v3.1";
export const COMPOSIO_USER = "ensemble";

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const COVERAGE = [
  { toolkit: "fathom", name: "Fathom", mode: "push", detail: "Transcripts and show-ups the moment a recording is ready", trigger: "FATHOM_MEETING_CONTENT_READY" },
  { toolkit: "fireflies", name: "Fireflies", mode: "push", detail: "Transcripts and show-ups (Composio checks every 2 minutes)", trigger: "FIREFLIES_TRANSCRIPTION_COMPLETE" },
  { toolkit: "lemlist", name: "Lemlist", mode: "pull", detail: "Email + LinkedIn activity pulled on each sync", tool: "LEMLIST_GET_RETRIEVE_ACTIVITIES" },
  { toolkit: "heyreach", name: "HeyReach", mode: "pull", detail: "LinkedIn conversations pulled on each sync", tool: "HEYREACH_GET_CONVERSATIONS_V2" },
  { toolkit: "cal", name: "Cal.com", mode: "pull", detail: "Bookings, cancels and no-shows pulled on each sync", tool: "CAL_FETCH_ALL_BOOKINGS" },
  { toolkit: "emailbison", name: "EmailBison", mode: "direct", detail: "Not in Composio. Uses its direct webhook." },
  { toolkit: "rb2b", name: "RB2B", mode: "direct", detail: "Not in Composio. Post visits to /api/events/site_visit." },
] as const;

export class ComposioError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function cz<T = J>(path: string, init: RequestInit = {}, key = getSecret("COMPOSIO_API_KEY")): Promise<T> {
  if (!key) throw new ComposioError(400, "Composio isn't connected. Add a project API key on the Connect tab.");
  const res = await fetch(BASE + path, {
    ...init,
    headers: { "x-api-key": key, "content-type": "application/json", ...(init.headers ?? {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  let body: J = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { raw: text.slice(0, 300) };
  }
  if (!res.ok) throw new ComposioError(res.status, body?.error?.message ?? body?.message ?? body?.raw ?? `HTTP ${res.status}`);
  return body as T;
}

export async function testComposio(key: string) {
  await cz("/connected_accounts?limit=1", {}, key);
  return true;
}

export async function connectedAccounts() {
  const r = await cz<{ items: J[] }>(`/connected_accounts?limit=100`);
  return (r.items ?? []).map((a) => ({ id: String(a.id), toolkit: String(a.toolkit?.slug ?? "").toLowerCase(), status: String(a.status ?? ""), reason: a.status_reason ?? null }));
}

/** Hosted connect page for one toolkit (OAuth or API-key form, hosted by Composio). */
export async function connectLink(toolkit: string, callbackUrl: string) {
  const configs = await cz<{ items: J[] }>(`/auth_configs?toolkit_slug=${encodeURIComponent(toolkit)}&limit=10`).catch(() => ({ items: [] as J[] }));
  let authConfigId = configs.items?.find((c) => String(c.toolkit?.slug ?? "").toLowerCase() === toolkit)?.id as string | undefined;
  if (!authConfigId) {
    const created = await cz<J>("/auth_configs", { method: "POST", body: JSON.stringify({ toolkit: { slug: toolkit }, auth_config: { type: "use_composio_managed_auth", credentials: {} } }) });
    authConfigId = created.auth_config?.id ?? created.id;
  }
  if (!authConfigId) throw new ComposioError(500, `Couldn't create an auth config for ${toolkit}. Create one in the Composio dashboard, then try again.`);
  const link = await cz<J>("/connected_accounts/link", { method: "POST", body: JSON.stringify({ auth_config_id: authConfigId, user_id: COMPOSIO_USER, callback_url: callbackUrl }) });
  return String(link.redirect_url);
}

/** Point the project's event delivery at our webhook and keep the signing secret. */
export async function ensureWebhookSubscription(url: string) {
  const body = { webhook_url: url, enabled_events: ["composio.trigger.message", "composio.connected_account.expired"], version: "V3" };
  let sub: J;
  try {
    sub = await cz<J>("/webhook_subscriptions", { method: "POST", body: JSON.stringify(body) });
  } catch (e) {
    if (!(e instanceof ComposioError && e.status === 409)) throw e;
    const list = await cz<J>("/webhook_subscriptions");
    const existing = (list.items ?? list.data ?? [])[0];
    sub = await cz<J>(`/webhook_subscriptions/${existing.id}`, { method: "PATCH", body: JSON.stringify(body) });
    if (!sub.secret) sub = { ...sub, ...(await cz<J>(`/webhook_subscriptions/${existing.id}`)) };
  }
  if (sub.secret) saveSecrets({ COMPOSIO_WEBHOOK_SECRET: String(sub.secret) });
  return { id: sub.id, secretSaved: Boolean(sub.secret || getSecret("COMPOSIO_WEBHOOK_SECRET")) };
}

export async function upsertTrigger(slug: string, connectedAccountId: string) {
  const r = await cz<J>(`/trigger_instances/${slug}/upsert`, { method: "POST", body: JSON.stringify({ user_id: COMPOSIO_USER, connected_account_id: connectedAccountId, trigger_config: {} }) });
  return { id: r.trigger_id ?? r.id, type: r.type, fallback: r.fallback_reason ?? null };
}

export async function executeTool(slug: string, connectedAccountId: string, args: J) {
  const r = await cz<J>(`/tools/execute/${slug}`, { method: "POST", body: JSON.stringify({ connected_account_id: connectedAccountId, user_id: COMPOSIO_USER, version: "latest", arguments: args }) });
  if (r.successful === false) throw new ComposioError(502, String(r.error ?? "tool failed"));
  return r.data as J;
}

/** Standard Webhooks signature: HMAC-SHA256(`${id}.${ts}.${body}`), base64. */
export function verifyComposio(raw: string, req: Request) {
  const secret = getSecret("COMPOSIO_WEBHOOK_SECRET");
  if (!secret) return true; // ingest key in the URL still applies
  const id = req.headers.get("webhook-id") ?? "";
  const ts = req.headers.get("webhook-timestamp") ?? "";
  if (!id || !ts || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const keys = [Buffer.from(secret, "utf8")];
  if (secret.startsWith("whsec_")) keys.unshift(Buffer.from(secret.slice(6), "base64"));
  const sigs = (req.headers.get("webhook-signature") ?? "").split(" ").map((s) => s.split(",").pop() ?? "");
  return keys.some((k) => {
    const expected = Buffer.from(createHmac("sha256", k).update(`${id}.${ts}.${raw}`).digest("base64"));
    return sigs.some((s) => {
      const got = Buffer.from(s);
      return got.length === expected.length && timingSafeEqual(got, expected);
    });
  });
}

/** Tool responses nest the vendor payload a level or two down; find the first array of records. */
export function findArray(x: unknown, depth = 0): J[] {
  if (Array.isArray(x)) return x as J[];
  if (!x || typeof x !== "object" || depth > 4) return [];
  for (const k of ["items", "data", "results", "activities", "bookings", "conversations", "response_data"]) {
    const v = (x as J)[k];
    const arr = findArray(v, depth + 1);
    if (arr.length) return arr;
  }
  return [];
}
