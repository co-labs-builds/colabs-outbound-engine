# Colabs Outbound Engine

The first in a set of open-source growth systems from [co.labs](https://colabsfit.com) for small teams, one per stage of the customer lifecycle.

Most teams test outbound one ingredient at a time: one audience, one angle, a few hundred sends, weeks per answer. This engine lets you keep sending the way you already do while every send is tagged with its ingredients (persona, angle, hook, proof, send window, channel order). The patterns that book meetings that actually show surface on their own, by persona, along with the words your buyers use on calls. Every send makes the next one sharper.

What is in this module:
- **Pre-send enrichment:** signal extraction from job posts, type-safe dedupe, and openers locked to evidence and checked by a cliché linter.
- **One timeline:** every email, LinkedIn touch, site visit, booking and call transcript in one table, matched to one person and one company.
- **Insights:** the winning recipe by persona and company size, with sample sizes and confidence on every number.
- **Reply triage and CRM writeback:** replies classified across campaigns and written back to HubSpot.

Demo mode is synthetic and runs with no keys. Live mode reads one database fed by every outbound tool (see below).

## Set it up with Claude

The fastest way to get this running on your stack: clone the repo, open it in [Claude Code](https://claude.com/claude-code), and say **"set up outbound"**.

Claude runs the setup the way a consultant would:

1. **Discovery.** Short rounds of questions about your offer, buyers, tools, sending setup and team. If your CRM, docs or other tools are connected to the session, it reads them instead of asking. If they aren't, it offers to connect them or walks you through setting them up.
2. **Plan.** You approve it before anything in your tools changes.
3. **Build.** Environment, database, keys, webhooks, relays for tools that don't connect directly, and history import.
4. **Proof.** One test prospect goes through the whole loop, from send to reply to meeting to call.
5. **Hand-off.** A personal `MY_SETUP.md` with your tagging convention, reply buckets and a 30-day plan.

Keys never go through chat. Your answers and brand notes stay in gitignored files. The skill lives in `.claude/skills/setup-outbound/`.

Prefer to do it by hand? Everything below covers it.

```bash
npm install
npm run dev        # http://localhost:3007
npm run build      # type-check + production build
```

Optional: copy `.env.example` to `.env.local`, set `OPENAI_API_KEY`, and set `ENSEMBLE_SENDER` to a short description of your company (it goes into the opener prompt). That turns on the "Live LLM synthesis" toggle in the Sandbox. The output still goes through the same linter.

## One timeline: every tool, one database

Everything your team does on a prospect lands in one table (`ensemble_touches`). Each event is matched to one person and one company (domain). See **How people are matched** below. Raw events are stored as they arrive. Everything else is derived on read, so a new analysis never needs a re-import.

| Signal | Source |
| --- | --- |
| Company size, revenue, funding stage, industry, timezone | Clay → `POST /api/clay/enrich` |
| Email sent / opened / replied / bounced / unsubscribed | EmailBison webhook, Lemlist (webhook or Composio pull) |
| Link clicks and attachment opens | Tracked links `/a/<id>?e={{email}}` (Connect tab). EmailBison has no click webhook, and no tool tracks attachment opens |
| LinkedIn connection sent / accepted, message sent, reply, profile view | HeyReach webhook, Lemlist (webhook or Composio pull), Unipile webhook |
| WhatsApp message sent / reply | Unipile webhook |
| Website visits | RB2B / Claydar → `POST /api/events/site_visit` |
| Booked / rescheduled / cancelled / no-show, and the booker's phone | Cal.com webhook (or Composio pull) |
| Showed up + call transcript | Fathom, Fireflies (webhook or Composio trigger), Cal Video recordings |

**Setup**

1. **Database.** Set `DATABASE_URL` to any Postgres (Supabase pooled connection string works). Tables are created on first use. Without it, local dev writes to `.ensemble/db/`, and a hosted deploy (Netlify, Vercel) refuses writes.
2. **Composio (one connector).** Paste a Composio project API key on the Connect tab. Connect Fathom, Fireflies, Lemlist, HeyReach and Cal.com from there, click **Set up event delivery** (deployed URL only), and schedule `POST /api/composio/sync?key=<ingest key>&days=2` hourly.
   - Coverage checked 2026-11-28: Fathom pushes by webhook and Fireflies by Composio polling.
   - Lemlist, HeyReach and Cal.com have no Composio triggers, so they are pulled on sync.
   - EmailBison and RB2B aren't in Composio at all.
3. **Direct webhooks.** For real-time email, LinkedIn and WhatsApp events, and for EmailBison always, paste each URL from the Connect tab into the tool: `POST /api/hooks/<emailbison|heyreach|lemlist|calcom|fathom|fireflies|unipile>?key=<ingest key>`. Cal.com, Fathom and Fireflies signatures are verified when their secret is saved. Every event has a stable id, so webhook and Composio copies of the same event dedupe.
4. **Anything else.** Post to `/api/events/<type>` (one object or an array) with an email or LinkedIn URL. The types are listed in `src/lib/touches.ts`.

**How people are matched.** Every event's identifiers are normalized: email lowercased, the LinkedIn slug pulled from any URL format, phone numbers converted to E.164 (`+447700900123`). Any record that carries two identifiers links them, and links chain. So an enrichment row with email + phone, a HeyReach event with email + LinkedIn, and a WhatsApp thread with only a phone all land on one person. LinkedIn also matches on the internal member id (`ACoAA…`) that Unipile reports, and Unipile's accepted-invite events carry both the member id and the public slug, which links them. Events with no personal identifier roll up to the company domain. Names are never used for matching.

- Bare national phone numbers get a country code only when `ENSEMBLE_DEFAULT_COUNTRY_CODE` is set (for example `1`). Otherwise they are dropped rather than guessed.
- Cal.com bookings carry the booker's phone when the form asks for it: the built-in attendee phone field, the "attendee phone" location, or any custom field named like phone, mobile or WhatsApp. That is how a lead who started on WhatsApp joins their existing history when they book with their email. The organizer's own number is never used.
- `POST /api/events/<type>` accepts `phone` (or `phone_number`, `mobile`, `whatsapp`) next to email and LinkedIn, so an enrichment or CRM export can supply the links.

**Unipile (LinkedIn + WhatsApp).** Create two webhooks with `POST /api/v1/webhooks`: `source: "messaging"` and `source: "users"`, both with the Unipile URL from the Connect tab as `request_url`. Unipile doesn't sign webhooks, so the `?key=` in the URL (or an `x-ensemble-key` entry in the webhook's `headers`) is the authentication. `message_received` covers sent and received messages. Direction comes from comparing the sender with the connected account (`account_info.user_id`); if your sent messages show up as replies, list your own provider ids in `UNIPILE_SELF_IDS`. Group chats are skipped. Accepted invites (`new_relation`) can arrive up to about 8 hours late. The WhatsApp path follows the ids Unipile uses (`447700900123@s.whatsapp.net`) but hasn't been run against a live account.

**How events are credited.** For each person, every outbound message (email or LinkedIn) owns the time until the next one. Opens, clicks, attachment views, site visits (person or company), replies and bookings in that window are credited to it. Bookings count toward the last send in the 45 days before. A show-up is a recorded call where the prospect spoke, or the absence of a no-show flag. Cal.com's own meeting events fire on schedule, so they're not proof of attendance. Call language is mined from the prospect's side of the transcript only.

**Insights leads with company size.** The demo ICP is PE- and VC-backed, so the main split is headcount and revenue:
- **Size fit:** every funnel stage (opened → replied → positive → booked → held → show rate) by employee band, by revenue band, and as an employees × revenue grid.
- **Channel funnel:** email vs LinkedIn.
- **Call language by size:** pains, objections and quotes for each band.

Below that are drivers, the winning recipe, interactions and reply language. Each number carries its sample size, a 95% range and a confidence label.

Export any layer as CSV: `GET /api/events/<touches|sends|replies|calls|accounts>?format=csv`.

**Not tested against real accounts yet.** The adapters follow each vendor's docs, and the full chain passed an end-to-end test with sample payloads. A few things still need checking with real data:
- the Composio tool argument names and response shapes;
- the EmailBison reply and open payloads (documented only by a third party);
- the Lemlist `text` field.

Unipile has been tested with sample payloads only. The Connect tab reports per-tool errors so problems show up on the first sync.

## Other connections (Connect tab)

- **Clay (any plan, no Clay key needed).** Add an HTTP API column that POSTs to `/api/clay/enrich` with the `x-ensemble-key` header. The tab shows the URL, the key and a body template. Send `employee_count`, `annual_revenue`, `funding_stage`, `industry` and `timezone` columns: company size is what Insights splits on first.
- **HubSpot (optional).** Used for CRM dedupe in the Clay endpoint and for intent writeback from Reply Triage (dry run first, `ensemble_*` properties only). Scopes: `crm.objects.contacts.read`, `crm.objects.contacts.write`, `crm.schemas.contacts.write`, `crm.objects.companies.read`, `sales-email-read`.
- **OpenAI (optional).** Without a key, openers come from the local engine. LLM drafts that fail the linter fall back to it.

How keys are handled: keys saved from the Connect tab are encrypted with AES-256-GCM in `.ensemble/` (gitignored) and never returned to the browser. Environment variables override saved keys. On a deployed copy, set `ENSEMBLE_ACCESS_CODE`; live routes refuse to run without it. Webhooks authenticate with the ingest key (`x-ensemble-key` header or `?key=`). Set `ENSEMBLE_SELF_DOMAINS` (comma-separated, no default) so your own people are left out of transcripts and bookings.

The demo dataset (`src/data/deepDataset.ts` + `demoTimeline.ts`) is synthetic, with effects planted in it. Its findings show the method works, not real results.

## Map

| Path | What it is |
| --- | --- |
| `src/lib/engine.ts` | HTML sanitizer, signal extraction, canonical keys and dedupe gate, guardrail linter, opener synthesis, reply classifier |
| `src/lib/metrics.ts` | Rollups and verdict rules (SCALE / TRAP / KILL / ITERATE) |
| `src/data/mockExperiments.ts` | 15 campaigns, 32 prospects, 25 replies, dedupe collision fixtures |
| `src/data/sampleJobPosts.ts` | 3 sample job posts, including an 18,420-char raw HTML dump |
| `src/lib/touches.ts`, `src/lib/timeline.ts` | Event model, identity merge, and the touches → dataset derivation |
| `src/lib/server/db.ts` | Postgres (`DATABASE_URL`) or local store |
| `src/lib/server/adapters.ts` | EmailBison, HeyReach, Lemlist, Unipile, Cal.com, Fathom, Fireflies, Composio mappers |
| `src/lib/server/composio.ts` | Composio client: connect links, triggers, tool execution, signature check |
| `src/lib/insights.ts`, `src/lib/language.ts` | Stats, size-fit funnel, call-language mining |
| `src/components/*` | The tabs |
| `src/app/api/synthesize` | Optional OpenAI route (GET reports whether a key is set) |
| `n8n/colabs-outbound-engine-v1.json` | Importable n8n workflow (generated by `node scripts/build-n8n.mjs`) |

## n8n import

1. In n8n, go to Workflows, then Import from file, and pick `n8n/colabs-outbound-engine-v1.json`.
2. Create a Data Table named `ensemble_reservoir` with a `dedupe_key` column. The upsert auto-maps the other columns.
3. Create a Google Sheet with the tabs `raw_inbox`, `enriched_rows` and `experiment_rollups`, then replace `REPLACE_WITH_EXPERIMENT_HUB_SHEET_ID`.
4. Attach credentials for Google Sheets, OpenAI and the HubSpot private app.
5. Activate it. It runs daily at 7:30 AM, or on demand with `POST /webhook/ensemble/analyze-experiments` and the body `{ "rows": [...] }`.

## Want it installed on your stack?

The Colabs Outbound Engine is built and maintained by [co.labs](https://colabsfit.com). The code is free to use. If you would rather have it set up, tuned to your customer journey and connected to your tools, [book a call](https://colabsfit.com).

## License

MIT. See [LICENSE](LICENSE).
