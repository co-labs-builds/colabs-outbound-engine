/**
 * Minimal HubSpot client (private app token). Required scopes:
 *   crm.objects.contacts.read, crm.objects.contacts.write,
 *   crm.schemas.contacts.write (only for "Install Ensemble properties"),
 *   sales-email-read (to read sent emails and reply bodies),
 *   crm.objects.companies.read (firmographics for Insights).
 */
import { getSecret } from "./store";

const BASE = "https://api.hubapi.com";

export class HubSpotError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function hs<T>(pathname: string, init: RequestInit = {}, token = getSecret("HUBSPOT_TOKEN")): Promise<T> {
  if (!token) throw new HubSpotError(400, "HubSpot isn't connected. Add a private app token in the Connect tab.");
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(BASE + pathname, {
      ...init,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers ?? {}) },
      cache: "no-store",
    });
    if (res.status === 429 && attempt < 2) {
      await new Promise((r) => setTimeout(r, 1100 * (attempt + 1)));
      continue;
    }
    if (!res.ok) {
      const body = await res.text();
      let msg = body.slice(0, 300);
      try {
        msg = JSON.parse(body).message ?? msg;
      } catch {}
      throw new HubSpotError(res.status, msg);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }
  throw new HubSpotError(429, "HubSpot rate limit — try again in a few seconds.");
}

export async function testHubSpot(token?: string) {
  const r = await hs<{ results: unknown[] }>("/crm/v3/objects/contacts?limit=1&properties=email", {}, token);
  let portalId: number | undefined;
  try {
    const info = await hs<{ portalId: number }>("/account-info/v3/details", {}, token);
    portalId = info.portalId;
  } catch {
    /* account-info needs an extra scope; not required */
  }
  return { ok: true, sampleCount: r.results.length, portalId };
}

/* ------------------------------------------------------------------ */
/* Property install                                                    */
/* ------------------------------------------------------------------ */

const yesNo = [
  { label: "Yes", value: "true", displayOrder: 0 },
  { label: "No", value: "false", displayOrder: 1 },
];
const intents = ["positive_meeting", "interested_send_workflows", "referral_redirect", "objection_have_agency", "objection_timing", "not_interested", "auto_reply"];

export const ENSEMBLE_PROPERTIES = [
  { name: "ensemble_experiment_id", label: "Ensemble · Experiment ID", type: "string", fieldType: "text" },
  { name: "ensemble_experiment_name", label: "Ensemble · Experiment name", type: "string", fieldType: "text" },
  { name: "ensemble_message_variant", label: "Ensemble · Message variant", type: "string", fieldType: "text" },
  { name: "ensemble_icp_segment", label: "Ensemble · ICP segment", type: "string", fieldType: "text" },
  { name: "ensemble_sent_at", label: "Ensemble · First sent at", type: "datetime", fieldType: "date" },
  { name: "ensemble_meeting_booked", label: "Ensemble · Meeting booked", type: "bool", fieldType: "booleancheckbox", options: yesNo },
  { name: "ensemble_last_reply_intent", label: "Ensemble · Last reply intent", type: "enumeration", fieldType: "select", options: intents.map((v, i) => ({ label: v, value: v, displayOrder: i })) },
  { name: "ensemble_objection_theme", label: "Ensemble · Objection theme", type: "string", fieldType: "text" },
  { name: "ensemble_winning_angle", label: "Ensemble · Winning angle", type: "string", fieldType: "text" },
  { name: "ensemble_next_action", label: "Ensemble · Next action", type: "string", fieldType: "text" },
  { name: "ensemble_classifier_confidence", label: "Ensemble · Classifier confidence", type: "number", fieldType: "number" },
  { name: "ensemble_canonical_key", label: "Ensemble · Canonical dedupe key", type: "string", fieldType: "text" },
  { name: "ensemble_linkedin_slug", label: "Ensemble · LinkedIn slug", type: "string", fieldType: "text" },
  { name: "ensemble_opener", label: "Ensemble · Opener", type: "string", fieldType: "textarea" },
  { name: "ensemble_opener_word_count", label: "Ensemble · Opener word count", type: "number", fieldType: "number" },
  { name: "ensemble_lint_pass", label: "Ensemble · Opener passed linter", type: "bool", fieldType: "booleancheckbox", options: yesNo },
  { name: "ensemble_detected_stack", label: "Ensemble · Detected stack", type: "string", fieldType: "text" },
  { name: "ensemble_research_confidence", label: "Ensemble · Research confidence", type: "string", fieldType: "text" },
  { name: "ensemble_employee_band", label: "Ensemble · Employee band", type: "string", fieldType: "text" },
  { name: "ensemble_revenue_band", label: "Ensemble · Revenue band", type: "string", fieldType: "text" },
  { name: "ensemble_funding_stage", label: "Ensemble · Funding stage", type: "string", fieldType: "text" },
  { name: "ensemble_industry_group", label: "Ensemble · Industry group", type: "string", fieldType: "text" },
  { name: "ensemble_last_send_framework", label: "Ensemble · Last send framework", type: "string", fieldType: "text" },
  { name: "ensemble_last_send_angle", label: "Ensemble · Last send angle", type: "string", fieldType: "text" },
  { name: "ensemble_attachment_pain", label: "Ensemble · Attachment speaks to", type: "string", fieldType: "text" },
  { name: "ensemble_hours_to_reply", label: "Ensemble · Hours to reply", type: "number", fieldType: "number" },
  { name: "ensemble_reply_sentiment", label: "Ensemble · Reply sentiment", type: "string", fieldType: "text" },
] as const;

export async function installProperties() {
  const results: { name: string; status: "created" | "exists" | "error"; message?: string }[] = [];
  try {
    await hs("/crm/v3/properties/contacts/groups", { method: "POST", body: JSON.stringify({ name: "ensemble", label: "Ensemble outbound experiments", displayOrder: -1 }) });
  } catch (e) {
    if (!(e instanceof HubSpotError && e.status === 409)) throw e;
  }
  for (const p of ENSEMBLE_PROPERTIES) {
    try {
      await hs("/crm/v3/properties/contacts", { method: "POST", body: JSON.stringify({ ...p, groupName: "ensemble" }) });
      results.push({ name: p.name, status: "created" });
    } catch (e) {
      if (e instanceof HubSpotError && e.status === 409) results.push({ name: p.name, status: "exists" });
      else results.push({ name: p.name, status: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }
  return results;
}

/* ------------------------------------------------------------------ */
/* Reads                                                               */
/* ------------------------------------------------------------------ */

export interface HsObject {
  id: string;
  properties: Record<string, string | null>;
}

const CONTACT_PROPS = [
  "firstname", "lastname", "email", "jobtitle", "company", "website",
  "hs_sales_email_last_replied", "engagements_last_meeting_booked", "hs_timezone",
  ...ENSEMBLE_PROPERTIES.map((p) => p.name),
];

/** Every contact enrolled in an Ensemble experiment (search API caps at 10,000). */
export async function fetchExperimentContacts(max = 5000): Promise<HsObject[]> {
  const out: HsObject[] = [];
  let after: string | undefined;
  do {
    const r = await hs<{ results: HsObject[]; paging?: { next?: { after: string } } }>("/crm/v3/objects/contacts/search", {
      method: "POST",
      body: JSON.stringify({
        filterGroups: [{ filters: [{ propertyName: "ensemble_experiment_id", operator: "HAS_PROPERTY" }] }],
        properties: CONTACT_PROPS,
        limit: 100,
        after,
      }),
    });
    out.push(...r.results);
    after = r.paging?.next?.after;
  } while (after && out.length < max);
  return out;
}

export interface InboundEmail {
  id: string;
  text: string;
  subject: string;
  timestamp: string;
  contactId: string | null;
}

/** Inbound (reply) emails logged in HubSpot since a date, with their contact. */
export async function fetchInboundEmails(sinceIso: string, max = 300): Promise<InboundEmail[]> {
  const emails: HsObject[] = [];
  let after: string | undefined;
  do {
    const r = await hs<{ results: HsObject[]; paging?: { next?: { after: string } } }>("/crm/v3/objects/emails/search", {
      method: "POST",
      body: JSON.stringify({
        filterGroups: [{ filters: [
          { propertyName: "hs_email_direction", operator: "EQ", value: "INCOMING_EMAIL" },
          { propertyName: "hs_timestamp", operator: "GTE", value: String(new Date(sinceIso).getTime()) },
        ] }],
        properties: ["hs_email_text", "hs_email_subject", "hs_timestamp"],
        sorts: [{ propertyName: "hs_timestamp", direction: "DESCENDING" }],
        limit: 100,
        after,
      }),
    });
    emails.push(...r.results);
    after = r.paging?.next?.after;
  } while (after && emails.length < max);

  const contactOf: Record<string, string> = {};
  for (let i = 0; i < emails.length; i += 100) {
    const batch = emails.slice(i, i + 100);
    const r = await hs<{ results: { from: { id: string }; to: { toObjectId: number | string }[] }[] }>("/crm/v4/associations/emails/contacts/batch/read", {
      method: "POST",
      body: JSON.stringify({ inputs: batch.map((e) => ({ id: e.id })) }),
    });
    for (const a of r.results) if (a.to?.[0]) contactOf[a.from.id] = String(a.to[0].toObjectId);
  }

  return emails.map((e) => ({
    id: e.id,
    text: cleanReply(e.properties.hs_email_text ?? ""),
    subject: e.properties.hs_email_subject ?? "",
    timestamp: e.properties.hs_timestamp ?? "",
    contactId: contactOf[e.id] ?? null,
  }));
}

/** Drop quoted history and signatures so only the new message is analysed. */
export function cleanReply(t: string, max = 600) {
  const cut = t.split(/\n\s*(?:On .{5,120}wrote:|-----Original Message-----|From: .+\n|>)/)[0];
  return cut.replace(/\s+/g, " ").trim().slice(0, max);
}

/* ------------------------------------------------------------------ */
/* Bulk reads for the Insights dataset                                 */
/* ------------------------------------------------------------------ */

/** Logged emails in one direction since a date, oldest first. EMAIL = sent by your team. */
export async function searchEmails(direction: "EMAIL" | "INCOMING_EMAIL", sinceIso: string, max = 5000): Promise<HsObject[]> {
  const out: HsObject[] = [];
  let after: string | undefined;
  do {
    const r = await hs<{ results: HsObject[]; paging?: { next?: { after: string } } }>("/crm/v3/objects/emails/search", {
      method: "POST",
      body: JSON.stringify({
        filterGroups: [{ filters: [
          { propertyName: "hs_email_direction", operator: "EQ", value: direction },
          { propertyName: "hs_timestamp", operator: "GTE", value: String(new Date(sinceIso).getTime()) },
        ] }],
        properties: ["hs_email_text", "hs_email_subject", "hs_timestamp", "hs_attachment_ids"],
        sorts: [{ propertyName: "hs_timestamp", direction: "ASCENDING" }],
        limit: 100,
        after,
      }),
    });
    out.push(...r.results);
    after = r.paging?.next?.after;
  } while (after && out.length < max);
  return out;
}

/** First associated record for each id, e.g. emails → contacts, contacts → companies. */
export async function firstAssociation(from: string, to: string, ids: string[]): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 100) {
    const r = await hs<{ results: { from: { id: string }; to: { toObjectId: number | string }[] }[] }>(`/crm/v4/associations/${from}/${to}/batch/read`, {
      method: "POST",
      body: JSON.stringify({ inputs: unique.slice(i, i + 100).map((id) => ({ id })) }),
    });
    for (const a of r.results) if (a.to?.[0]) map[a.from.id] = String(a.to[0].toObjectId);
  }
  return map;
}

export async function batchRead(objectType: "contacts" | "companies", ids: string[], properties: string[]): Promise<HsObject[]> {
  const out: HsObject[] = [];
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 100) {
    const r = await hs<{ results: HsObject[] }>(`/crm/v3/objects/${objectType}/batch/read`, {
      method: "POST",
      body: JSON.stringify({ inputs: unique.slice(i, i + 100).map((id) => ({ id })), properties }),
    });
    out.push(...r.results);
  }
  return out;
}

export const CONTACT_FIELDS = CONTACT_PROPS;

export async function batchReadContacts(ids: string[]): Promise<HsObject[]> {
  const out: HsObject[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const r = await hs<{ results: HsObject[] }>("/crm/v3/objects/contacts/batch/read", {
      method: "POST",
      body: JSON.stringify({ inputs: ids.slice(i, i + 100).map((id) => ({ id })), properties: CONTACT_PROPS }),
    });
    out.push(...r.results);
  }
  return out;
}

/** Find an existing contact by any canonical identifier (OR across filter groups). */
export async function findDuplicate(keys: { hubspot_contact_id: string; company_contact_hash: string; linkedin_slug: string; email?: string }) {
  const groups: { filters: { propertyName: string; operator: string; value: string }[] }[] = [];
  if (keys.hubspot_contact_id) groups.push({ filters: [{ propertyName: "hs_object_id", operator: "EQ", value: keys.hubspot_contact_id }] });
  if (keys.company_contact_hash) groups.push({ filters: [{ propertyName: "ensemble_canonical_key", operator: "EQ", value: keys.company_contact_hash }] });
  if (keys.linkedin_slug) groups.push({ filters: [{ propertyName: "ensemble_linkedin_slug", operator: "EQ", value: keys.linkedin_slug }] });
  if (keys.email) groups.push({ filters: [{ propertyName: "email", operator: "EQ", value: keys.email.toLowerCase().trim() }] });
  if (!groups.length) return null;
  const r = await hs<{ results: HsObject[] }>("/crm/v3/objects/contacts/search", {
    method: "POST",
    body: JSON.stringify({ filterGroups: groups.slice(0, 5), properties: ["email", "ensemble_canonical_key", "ensemble_linkedin_slug"], limit: 1 }),
  });
  return r.results[0] ?? null;
}

/* ------------------------------------------------------------------ */
/* Writes                                                              */
/* ------------------------------------------------------------------ */

export async function batchUpdateContacts(inputs: { id: string; properties: Record<string, string> }[]) {
  let updated = 0;
  for (let i = 0; i < inputs.length; i += 100) {
    await hs("/crm/v3/objects/contacts/batch/update", { method: "POST", body: JSON.stringify({ inputs: inputs.slice(i, i + 100) }) });
    updated += Math.min(100, inputs.length - i);
  }
  return updated;
}
