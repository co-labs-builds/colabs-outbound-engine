// Generates n8n/ensemble-outbound-experiment-analyzer-v1.json
// Run: node scripts/build-n8n.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";

const SHEET_ID = "REPLACE_WITH_EXPERIMENT_HUB_SHEET_ID";
const TABLE = "ensemble_reservoir";

const runContextJs = `// Normalize both triggers into one run context.
const first = $input.first()?.json ?? {};
const body = first.body ?? {};
return [{
  json: {
    run_id: 'run_' + Date.now().toString(36),
    trigger: first.headers ? 'webhook' : 'schedule',
    started_at: new Date().toISOString(),
    webhook_rows: Array.isArray(body.rows) ? body.rows : [],
    batch_cap: Number(body.batch_cap ?? 100),
  },
}];`;

const normalizeJs = `// TYPE-SAFE NORMALIZATION + DEDUPE GATE
// Every ID becomes a trimmed string, URLs collapse to canonical keys,
// raw HTML is stripped below 2,500 chars, already-processed rows are dropped.
const ctx = $('Run Context').first().json;
const BATCH_CAP = Math.min(ctx.batch_cap || 100, 100);
const CLEAN_CAP = 2500;

const safeId = (v) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.trunc(v)) : '';
  return String(v).trim().replace(/\\.0+$/, '');
};
const linkedinSlug = (u) => {
  const s = safeId(u).toLowerCase();
  const m = s.match(/linkedin\\.com\\/(?:in|pub)\\/([^/?#\\s]+)/);
  let slug = m ? m[1] : s;
  try { slug = decodeURIComponent(slug); } catch (e) {}
  return slug.replace(/\\/+$/, '').replace(/[^a-z0-9-]/g, '');
};
const rootDomain = (v) => {
  let s = safeId(v).toLowerCase();
  if (!s) return '';
  if (s.includes('@') && !s.includes('/')) s = s.split('@')[1];
  s = s.replace(/^[a-z]+:\\/\\//, '').replace(/^www\\d?\\./, '').split(/[/?#:]/)[0];
  const p = s.split('.').filter(Boolean);
  if (p.length > 2 && /^(co|com|org|net)$/.test(p[p.length - 2]) && p[p.length - 1].length === 2) return p.slice(-3).join('.');
  return p.slice(-2).join('.');
};
const fnv1a = (str) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
};
const stripHtml = (raw) => String(raw ?? '')
  .replace(/<!--[\\s\\S]*?-->/g, ' ')
  .replace(/<(script|style|noscript|svg|iframe|head|nav|header|footer|aside|form)[^>]*>[\\s\\S]*?<\\/\\1>/gi, ' ')
  .replace(/<\\/?(p|div|li|ul|ol|h[1-6]|br|section|article)[^>]*>/gi, '\\n')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&amp;|&[a-z#0-9]+;/gi, ' ')
  .replace(/equal opportunity employer[^.]*\\.|reasonable accommodation[^.]*\\.|e-?verify[^.]*\\.|apply now|save job|share this job|privacy policy|terms of (use|service)/gi, ' ')
  .split(/\\n+/).map((l) => l.replace(/\\s+/g, ' ').trim()).filter((l) => l.length > 2)
  .filter((l, i, a) => a.indexOf(l) === i)
  .join('\\n').slice(0, CLEAN_CAP);

// Keys already in the reservoir (Data Table) — cast to string so 123 === '123'.
const processed = new Set(
  $('Load Processed Keys').all().map((i) => safeId(i.json.company_contact_hash)).filter(Boolean)
);

const sheetRows = $('Pull Raw Inbox').all().map((i) => i.json).filter((r) => Object.keys(r).length);
const incoming = [...ctx.webhook_rows, ...sheetRows];

const seenThisRun = new Set();
const out = [];
let dupes = 0;
for (const r of incoming) {
  const linkedin_slug = linkedinSlug(r.linkedin_url);
  const root_domain = rootDomain(r.domain || r.website || r.email);
  const hubspot_contact_id = safeId(r.hubspot_contact_id ?? r.hs_object_id);
  const person = (safeId(r.first_name) + ' ' + safeId(r.last_name)).toLowerCase().replace(/\\s+/g, ' ').trim();
  const company_contact_hash = fnv1a(root_domain + '|' + (linkedin_slug || person));
  const reply_text = safeId(r.reply_text);
  // Replies are always re-processed (post-send); pre-send rows dedupe on canonical key.
  const key = reply_text ? company_contact_hash + ':' + fnv1a(reply_text) : company_contact_hash;
  if (processed.has(key) || seenThisRun.has(key)) { dupes++; continue; }
  seenThisRun.add(key);
  out.push({ json: {
    run_id: ctx.run_id,
    dedupe_key: key,
    company_contact_hash,
    linkedin_slug,
    root_domain,
    hubspot_contact_id,
    attio_record_id: safeId(r.attio_record_id),
    first_name: safeId(r.first_name),
    company: safeId(r.company),
    title: safeId(r.title),
    icp_segment: safeId(r.icp_segment),
    experiment_id: safeId(r.experiment_id),
    message_variant: safeId(r.message_variant),
    sent_at: safeId(r.sent_at),
    meeting_booked: String(r.meeting_booked).toLowerCase() === 'true',
    job_post_clean: stripHtml(r.job_post_html || r.job_post_text),
    reply_text,
    dedupe_catches_this_run: 0,
  }});
  if (out.length >= BATCH_CAP) break;
}
if (out.length) out[0].json.dedupe_catches_this_run = dupes;
return out;`;

const systemMessage = `You are a pre-send research and post-send triage engine for outbound to PE/VC-backed companies.

Return ONLY JSON that matches the schema. Use ONLY facts present in job_post_clean, title, company and reply_text. Never invent metrics, tools, customers or events. If evidence is thin, set research_confidence to "low" and keep the opener generic but honest.

PRE-SEND (when job_post_clean is present):
- extracted_stack: tools explicitly named in the post (Clay, HubSpot, Salesforce, n8n, Snowflake, Attio, etc.).
- workflow_gap: one concrete operational gap the post implies, in under 12 words.
- personalization_hook: the single most specific evidence phrase you are anchoring on.
- recommended_opening: 25-55 words, peer-to-peer, plain English, exactly ONE question, ends with that question.
  BANNED (never use): "saw", "curious", "quick", "quick note", "pick your brain", "game changer", "hope this finds you", "reaching out", "touch base", "circle back", "synergy", "I noticed", "just wanted", "leverage", "revolutionize", exclamation marks, calendar asks, flattery.
  The opener must name at least one tool from extracted_stack or quote the hook.

POST-SEND (when reply_text is present):
- reply_classification: one of positive_meeting | interested_send_workflows | objection_have_agency | objection_timing | referral_redirect | not_interested | auto_reply.
- objection_theme: the reason in under 8 words ("Incumbent agency", "Q1 after fundraise", "Wants proof first").
If a field does not apply, return an empty string or empty array for it.`;

const userPrompt = `={{ JSON.stringify({
  company: $json.company,
  first_name: $json.first_name,
  title: $json.title,
  icp_segment: $json.icp_segment,
  message_variant: $json.message_variant,
  job_post_clean: $json.job_post_clean,
  reply_text: $json.reply_text
}) }}`;

const outputSchema = {
  type: "object",
  properties: {
    extracted_stack: { type: "array", items: { type: "string" } },
    workflow_gap: { type: "string" },
    personalization_hook: { type: "string" },
    recommended_opening: { type: "string" },
    reply_classification: {
      type: "string",
      enum: ["", "positive_meeting", "interested_send_workflows", "objection_have_agency", "objection_timing", "referral_redirect", "not_interested", "auto_reply"],
    },
    objection_theme: { type: "string" },
    research_confidence: { type: "string", enum: ["high", "medium", "low"] },
  },
  required: ["extracted_stack", "workflow_gap", "personalization_hook", "recommended_opening", "reply_classification", "objection_theme", "research_confidence"],
  additionalProperties: false,
};

const lintJs = `// GUARDRAIL LINTER — runs on every AI output before anything is persisted.
const BANNED = [/\\bsaw\\b/i, /\\bcurious\\b/i, /\\bquick(ly)?\\b/i, /pick your brain/i, /game[- ]?changer/i, /hope (this|you).{0,20}(finds you|well)/i, /reaching out/i, /touch base/i, /circle back/i, /synerg(y|ies)/i, /\\bi noticed\\b/i, /just wanted/i, /leverag(e|ing)/i, /revolutioni[sz]e/i, /!/];
const NEXT = {
  positive_meeting: 'book_meeting_and_create_deal',
  interested_send_workflows: 'send_workflow_loom_then_followup_48h',
  referral_redirect: 'enroll_referred_contact_with_warm_intro',
  objection_have_agency: 'nurture_90d_with_agency_vs_embedded_proof',
  objection_timing: 'snooze_until_stated_window',
  not_interested: 'suppress_and_close_sequence',
  auto_reply: 'pause_and_resume_after_return_date',
};
const src = $('Normalize + Dedupe').all();
return $input.all().map((item, i) => {
  const base = src[i]?.json ?? {};
  const ai = item.json.output ?? {};
  const opener = String(ai.recommended_opening ?? '');
  const words = (opener.match(/[A-Za-z0-9$%'+-]+/g) ?? []).length;
  const questions = (opener.match(/\\?/g) ?? []).length;
  const hits = BANNED.filter((re) => re.test(opener)).map((re) => re.source);
  const stack = Array.isArray(ai.extracted_stack) ? ai.extracted_stack : [];
  const grounded = !opener || stack.some((t) => opener.toLowerCase().includes(String(t).toLowerCase())) || (ai.personalization_hook && opener.toLowerCase().includes(String(ai.personalization_hook).toLowerCase().slice(0, 18)));
  const lint_pass = !opener || (hits.length === 0 && words >= 25 && words <= 75 && questions === 1 && grounded);
  const cls = ai.reply_classification || '';
  return { json: {
    ...base,
    job_post_clean: undefined,
    extracted_stack: stack.join(', '),
    workflow_gap: ai.workflow_gap ?? '',
    personalization_hook: ai.personalization_hook ?? '',
    recommended_opening: lint_pass ? opener : '',
    rejected_opening: lint_pass ? '' : opener,
    lint_pass,
    lint_issues: [hits.length ? 'banned:' + hits.length : '', words > 75 ? 'over_75w' : '', words && words < 25 ? 'under_25w' : '', opener && questions !== 1 ? 'questions:' + questions : '', grounded ? '' : 'ungrounded'].filter(Boolean).join('|'),
    opener_word_count: words,
    reply_classification: cls,
    objection_theme: ai.objection_theme ?? '',
    next_action: cls ? NEXT[cls] : (lint_pass ? 'queue_for_send' : 'regenerate_or_manual_review'),
    research_confidence: ai.research_confidence ?? 'low',
    processed_at: new Date().toISOString(),
  }};
});`;

const rollupJs = `// EXPERIMENT ROLLUP — Variant x ICP, raw reply rate vs. meeting conversion.
const rows = $input.all().map((i) => i.json);
const groups = {};
for (const r of rows) {
  const k = (r.experiment_id || 'unknown') + '|' + (r.message_variant || '') + '|' + (r.icp_segment || '');
  groups[k] ??= { experiment_id: r.experiment_id, message_variant: r.message_variant, icp_segment: r.icp_segment, sent: 0, replies: 0, positive: 0, meetings: 0, lint_failures: 0, dedupe_catches: 0 };
  const g = groups[k];
  g.sent += r.sent_at ? 1 : 0;
  g.replies += r.reply_classification && r.reply_classification !== 'auto_reply' ? 1 : 0;
  g.positive += ['positive_meeting', 'interested_send_workflows', 'referral_redirect'].includes(r.reply_classification) ? 1 : 0;
  g.meetings += r.meeting_booked ? 1 : 0;
  g.lint_failures += r.lint_pass ? 0 : 1;
  g.dedupe_catches += Number(r.dedupe_catches_this_run || 0);
}
const pct = (n, d) => (d ? +(100 * n / d).toFixed(2) : 0);
return Object.values(groups).map((g) => {
  const reply_rate = pct(g.replies, g.sent);
  const meeting_rate = pct(g.meetings, g.sent);
  const verdict = meeting_rate >= 1.5 ? 'SCALE: High Booking Conv.'
    : reply_rate >= 7.5 && meeting_rate < 1 ? 'TRAP: High Replies / Low Meetings'
    : g.lint_failures > 0 ? 'KILL: Cliché Opener Decay'
    : 'ITERATE: Hold & Retest';
  return { json: { ...g, reply_rate, positive_rate: pct(g.positive, g.replies), meeting_rate, verdict, rolled_up_at: new Date().toISOString() } };
});`;

const crmJs = `// CRM PATCH PAYLOAD — only rows that carry a reply classification.
return $input.all()
  .filter((i) => i.json.reply_classification && i.json.hubspot_contact_id)
  .map((i) => {
    const r = i.json;
    const winning_angle = /v4|case/i.test(r.message_variant) ? 'case_study_proof' : /v2|scrape/i.test(r.message_variant) ? 'hiring_signal_stack' : /v3|peer/i.test(r.message_variant) ? 'peer_question' : 'static_pitch';
    return { json: {
      hubspot_contact_id: String(r.hubspot_contact_id),
      hubspot_body: { properties: {
        ensemble_last_reply_intent: r.reply_classification,
        ensemble_objection_theme: r.objection_theme,
        ensemble_winning_angle: winning_angle,
        ensemble_next_action: r.next_action,
        ensemble_experiment_id: r.experiment_id,
        ensemble_canonical_key: r.company_contact_hash,
      } },
      attio_body: { data: { values: {
        linkedin: r.linkedin_slug ? 'https://www.linkedin.com/in/' + r.linkedin_slug : undefined,
        ensemble_last_reply_intent: [{ option: r.reply_classification }],
        ensemble_winning_angle: [{ option: winning_angle }],
        ensemble_next_action: r.next_action,
      } } },
    } };
  });`;

const sheetRef = (sheet) => ({
  documentId: { __rl: true, mode: "id", value: SHEET_ID },
  sheetName: { __rl: true, mode: "name", value: sheet },
});
const gsCred = { googleSheetsOAuth2Api: { id: "REPLACE_ME", name: "Google Sheets · Ensemble" } };

const nodes = [
  { name: "Daily 7:30 AM", type: "n8n-nodes-base.scheduleTrigger", typeVersion: 1.2, position: [0, 0], parameters: { rule: { interval: [{ field: "cronExpression", expression: "30 7 * * *" }] } } },
  { name: "On-demand Webhook", type: "n8n-nodes-base.webhook", typeVersion: 2, position: [0, 220], webhookId: randomUUID(), parameters: { httpMethod: "POST", path: "ensemble/analyze-experiments", responseMode: "onReceived", options: {} } },
  { name: "Run Context", type: "n8n-nodes-base.code", typeVersion: 2, position: [240, 110], parameters: { jsCode: runContextJs } },
  { name: "Pull Raw Inbox", type: "n8n-nodes-base.googleSheets", typeVersion: 4.5, position: [480, 110], alwaysOutputData: true, executeOnce: true, credentials: gsCred, parameters: { ...sheetRef("raw_inbox"), options: {} } },
  { name: "Load Processed Keys", type: "n8n-nodes-base.dataTable", typeVersion: 1.1, position: [720, 110], alwaysOutputData: true, executeOnce: true, parameters: { resource: "row", operation: "get", dataTableId: { __rl: true, mode: "name", value: TABLE }, returnAll: true } },
  { name: "Normalize + Dedupe", type: "n8n-nodes-base.code", typeVersion: 2, position: [960, 110], parameters: { jsCode: normalizeJs } },
  {
    name: "AI Synthesis + Reply Classifier",
    type: "@n8n/n8n-nodes-langchain.agent",
    typeVersion: 3.1,
    position: [1200, 110],
    retryOnFail: true,
    maxTries: 2,
    parameters: { promptType: "define", text: userPrompt, hasOutputParser: true, options: { systemMessage, maxIterations: 3, batching: { batchSize: 5, delayBetweenBatches: 500 } } },
  },
  { name: "OpenAI Chat Model", type: "@n8n/n8n-nodes-langchain.lmChatOpenAi", typeVersion: 1.2, position: [1140, 340], credentials: { openAiApi: { id: "REPLACE_ME", name: "OpenAI · Ensemble" } }, parameters: { model: { __rl: true, mode: "list", value: "gpt-4o-mini" }, options: { temperature: 0.3, maxTokens: 600 } } },
  { name: "Structured Output Parser", type: "@n8n/n8n-nodes-langchain.outputParserStructured", typeVersion: 1.3, position: [1300, 340], parameters: { schemaType: "manual", inputSchema: JSON.stringify(outputSchema, null, 2) } },
  { name: "Guardrail Lint", type: "n8n-nodes-base.code", typeVersion: 2, position: [1480, 110], parameters: { jsCode: lintJs } },
  {
    name: "Experiment Hub · Enriched Rows",
    type: "n8n-nodes-base.googleSheets",
    typeVersion: 4.5,
    position: [1760, -120],
    credentials: gsCred,
    parameters: { operation: "appendOrUpdate", ...sheetRef("enriched_rows"), columns: { mappingMode: "autoMapInputData", value: {}, matchingColumns: ["dedupe_key"], schema: [] }, options: {} },
  },
  {
    name: "Reservoir · Upsert Rows",
    type: "n8n-nodes-base.dataTable",
    typeVersion: 1.1,
    position: [1760, 40],
    parameters: {
      resource: "row",
      operation: "upsert",
      dataTableId: { __rl: true, mode: "name", value: TABLE },
      matchType: "allConditions",
      filters: { conditions: [{ keyName: "dedupe_key", condition: "eq", keyValue: "={{ $json.dedupe_key }}" }] },
      columns: { mappingMode: "autoMapInputData", value: null },
      options: {},
    },
  },
  { name: "Build Experiment Rollup", type: "n8n-nodes-base.code", typeVersion: 2, position: [1760, 200], parameters: { jsCode: rollupJs } },
  {
    name: "Experiment Hub · Rollups",
    type: "n8n-nodes-base.googleSheets",
    typeVersion: 4.5,
    position: [2020, 200],
    credentials: gsCred,
    parameters: { operation: "appendOrUpdate", ...sheetRef("experiment_rollups"), columns: { mappingMode: "autoMapInputData", value: {}, matchingColumns: ["experiment_id"], schema: [] }, options: {} },
  },
  { name: "Build CRM Patch Payload", type: "n8n-nodes-base.code", typeVersion: 2, position: [1760, 360], parameters: { jsCode: crmJs } },
  {
    name: "HubSpot · PATCH Contact",
    type: "n8n-nodes-base.httpRequest",
    typeVersion: 4.2,
    position: [2020, 360],
    onError: "continueRegularOutput",
    credentials: { hubspotAppToken: { id: "REPLACE_ME", name: "HubSpot · Ensemble private app" } },
    parameters: {
      method: "PATCH",
      url: "=https://api.hubapi.com/crm/v3/objects/contacts/{{ $json.hubspot_contact_id }}",
      authentication: "predefinedCredentialType",
      nodeCredentialType: "hubspotAppToken",
      sendBody: true,
      specifyBody: "json",
      jsonBody: "={{ JSON.stringify($json.hubspot_body) }}",
      options: { batching: { batch: { batchSize: 10, batchInterval: 1000 } } },
    },
  },
].map((n) => ({ id: randomUUID(), ...n }));

const main = (to) => ({ main: [to.map((node) => ({ node, type: "main", index: 0 }))] });

const connections = {
  "Daily 7:30 AM": main(["Run Context"]),
  "On-demand Webhook": main(["Run Context"]),
  "Run Context": main(["Pull Raw Inbox"]),
  "Pull Raw Inbox": main(["Load Processed Keys"]),
  "Load Processed Keys": main(["Normalize + Dedupe"]),
  "Normalize + Dedupe": main(["AI Synthesis + Reply Classifier"]),
  "AI Synthesis + Reply Classifier": main(["Guardrail Lint"]),
  "OpenAI Chat Model": { ai_languageModel: [[{ node: "AI Synthesis + Reply Classifier", type: "ai_languageModel", index: 0 }]] },
  "Structured Output Parser": { ai_outputParser: [[{ node: "AI Synthesis + Reply Classifier", type: "ai_outputParser", index: 0 }]] },
  "Guardrail Lint": main(["Experiment Hub · Enriched Rows", "Reservoir · Upsert Rows", "Build Experiment Rollup", "Build CRM Patch Payload"]),
  "Build Experiment Rollup": main(["Experiment Hub · Rollups"]),
  "Build CRM Patch Payload": main(["HubSpot · PATCH Contact"]),
};

const workflow = {
  name: "Ensemble · Outbound Experiment Analyzer v1",
  nodes,
  connections,
  pinData: {},
  active: false,
  settings: { executionOrder: "v1", saveManualExecutions: true, callerPolicy: "workflowsFromSameOwner" },
  meta: { templateCredsSetupCompleted: false },
  tags: [],
};

mkdirSync("n8n", { recursive: true });
writeFileSync("n8n/ensemble-outbound-experiment-analyzer-v1.json", JSON.stringify(workflow, null, 2));
console.log(`wrote ${nodes.length} nodes`);
