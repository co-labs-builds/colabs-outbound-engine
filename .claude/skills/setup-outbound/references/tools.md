# Tool reference

How each tool connects, what to turn on, and where to click. `BASE` is the app's public URL: the deployed domain, or a tunnel URL when running locally. `KEY` is the ingest key: read it from `GET BASE/api/connections` → `clay.ingestKey`, or from `CLAY_INGEST_KEY` in `.env.local`.

Every webhook URL has the form `BASE/api/hooks/<tool>?key=KEY`. Generic events go to `BASE/api/events/<type>?key=KEY`.

Vendor menus change. If a click path below doesn't match what the user sees, look up the tool's current webhook docs instead of guessing, and tell them where you found the new path.

## Support at a glance

| Job | Connects directly | Connects through Composio | Needs a relay or an adapter |
| --- | --- | --- | --- |
| Cold email | EmailBison, Lemlist | Lemlist | Instantly, Smartlead, Apollo |
| LinkedIn | HeyReach, Lemlist, Unipile | HeyReach, Lemlist | anything else |
| WhatsApp | Unipile | | |
| Booking | Cal.com | Cal.com | Calendly, HubSpot Meetings |
| Call recording | Fathom, Fireflies, Cal Video | Fathom, Fireflies | Gong, Zoom, Grain |
| Enrichment | Clay (HTTP column) | | Apollo enrichment |
| CRM writeback | HubSpot | | Attio, Salesforce |
| Site visitors | RB2B, Claydar (via `/api/events/site_visit`) | | |

**Relay** means an n8n, Zapier or Make step that catches the tool's webhook and posts it to `/api/events/<type>` (see "Relays" below). **Adapter** means writing a new mapper in `src/lib/server/adapters.ts` and adding the tool name to `TOOLS` in `src/app/api/hooks/[tool]/route.ts`. Offer an adapter when the user has no automation tool or high volume. Model it on the closest existing mapper, and give each event a stable `external_id` so retries dedupe.

## Native tools

### EmailBison
- **URL:** `BASE/api/hooks/emailbison?key=KEY`
- **Where:** Settings → Webhooks → Add webhook.
- **Events:** Email sent, Email opened, Lead replied, Untracked reply received, Email bounced, Lead unsubscribed.
- **Notes:** EmailBison has no click webhook. For clicks, use tracked links from the Connect tab (`BASE/a/<id>?e={{email}}`). The campaign name becomes the send's tags, so it must follow the naming convention. Put the LinkedIn URL in a custom variable whose name contains "linkedin" so email and LinkedIn activity join on one person.

### Lemlist (email + LinkedIn)
- **URL:** `BASE/api/hooks/lemlist?key=KEY`
- **Where:** Settings → Integrations → Webhooks, or through the API. Lemlist can also be pulled through Composio on the hourly sync.
- **Events:** emailsSent, emailsOpened, emailsClicked, emailsReplied, emailsBounced, emailsUnsubscribed, linkedinInviteDone, linkedinInviteAccepted, linkedinSent, linkedinReplied, linkedinVisitDone.

### HeyReach (LinkedIn)
- **URL:** `BASE/api/hooks/heyreach?key=KEY`
- **Where:** Integrations → Webhooks.
- **Events:** Connection request sent, Connection request accepted, Message sent, InMail sent, Message reply received, InMail reply received, Every message reply received, Viewed profile.

### Unipile (LinkedIn + WhatsApp)
- **URL:** `BASE/api/hooks/unipile?key=KEY`
- **Where:** Dashboard → Webhooks. Add one for messaging and one for users/relations (new_relation).
- **Notes:** If their own sent messages show up as replies, set `UNIPILE_SELF_IDS` to their own provider ids.

### Cal.com (booking + Cal Video recordings)
- **URL:** `BASE/api/hooks/calcom?key=KEY`
- **Where:** Settings → Developer → Webhooks → New.
- **Events:** Booking created, Booking rescheduled, Booking cancelled, Booking no-show updated, After guests Cal Video no-show, Recording transcription generated.
- **Secret:** Have them set a secret in Cal.com and paste the same value on the Connect tab (or `CALCOM_WEBHOOK_SECRET`). Signatures are verified once it's saved.
- **Phone:** Turn on the attendee phone number field so WhatsApp and calls join the same person.

### Fathom (call recording)
- **URL:** `BASE/api/hooks/fathom?key=KEY`
- **Where:** Settings → API & Webhooks → Add webhook. Include the transcript.
- **Secret:** Paste the webhook secret on the Connect tab (`FATHOM_WEBHOOK_SECRET`).

### Fireflies (call recording)
- **URL:** `BASE/api/hooks/fireflies?key=KEY`
- **Where:** Integrations → Webhooks (event: transcription completed). It also needs `FIREFLIES_API_KEY`, because the webhook only sends an id and the app fetches the transcript.
- **Secret:** `FIREFLIES_WEBHOOK_SECRET`, pasted on the Connect tab.

### Composio (one connector for several tools)
- **When:** The user prefers one login over several webhooks, or a tool (Lemlist, HeyReach, Cal.com) is easier to pull than push.
- **How:** Paste a Composio project API key on the Connect tab. Connect each tool from there, then click "Set up event delivery" (needs a deployed URL).
- **Schedule:** Run `POST BASE/api/composio/sync?key=KEY&days=2` hourly, using the user's automation tool, a Netlify scheduled function or cron.
- **Duplicates:** If they also add direct webhooks, both copies dedupe on stable ids.

### Clay (enrichment)
- **Where:** In their table, add an HTTP API column. Method: POST. URL: `BASE/api/clay/enrich`. Header: `x-ensemble-key: KEY`.
- **Body:** Send the job post URL (or raw HTML) plus identity columns: email, linkedin_url, company, domain, first_name, last_name, title, `employee_count`, `annual_revenue`, `funding_stage`, `industry`, `timezone`. Add one column per fit dimension from `ensemble.config.json` → `fit.dimensions`, named `<key>` or `fit_<key>`.
- **What comes back:** Map the response fields (signals, opener, lint result, dedupe result) into Clay columns.
- **Notes:** Company size is what Insights splits on first, so `employee_count` matters most. The Connect tab shows a ready-made body template.

### HubSpot (dedupe + reply writeback)
- **How:** Create a private app with the scopes `crm.objects.contacts.read`, `crm.objects.contacts.write`, `crm.schemas.contacts.write`, `crm.objects.companies.read` and `sales-email-read`. Paste the token on the Connect tab.
- **Properties:** Use the Connect tab's install button to create the `ensemble_*` properties.
- **Writeback:** Reply Triage writes back as a dry run first, and only ever touches `ensemble_*` properties.

### RB2B / Claydar (website visitors)
Point their webhook (or a relay) at `BASE/api/events/site_visit?key=KEY`, with email or linkedin_url, domain, url and timestamp.

## Relays (n8n, Zapier, Make)

Catch the tool's webhook, then make an HTTP POST to `BASE/api/events/<type>` with the header `x-ensemble-key: KEY`. The body can be one object or an array. Each event needs at least one identifier: email, linkedin_url, phone or domain. Messages also need text.

Fields the endpoint reads (any one alias works):

| Field | Aliases |
| --- | --- |
| email | contact_email, lead_email |
| linkedin_url | linkedin, profile_url |
| phone | phone_number, mobile, whatsapp |
| domain | company_domain, website |
| name | first_name + last_name |
| title | job_title |
| company | company_name |
| campaign_name | campaign |
| campaign_id | experiment_id |
| text | body, message, transcript |
| occurred_at | sent_at, replied_at, booked_at, timestamp, created_at |
| external_id | message_id, booking_uid, recording_id |
| ref (links a reply to its send) | in_reply_to, parent_message_id |
| tags | variant, icp, angle, framework, cta_type, attachment_type |

Event types: email_sent, email_opened, email_clicked, email_replied, email_bounced, email_unsubscribed, li_connect_sent, li_connect_accepted, li_message_sent, li_replied, li_profile_viewed, wa_message_sent, wa_replied, site_visit, meeting_booked, meeting_rescheduled, meeting_cancelled, meeting_held, meeting_no_show, call_transcript. Short aliases: `send`, `reply`, `meeting`.

### Common relay mappings
- **Instantly / Smartlead / Apollo sequences:** Map sent → `email_sent`, reply → `email_replied`, bounce → `email_bounced`, unsubscribe → `email_unsubscribed`. Always pass `campaign_name`, `message_id`, and the subject and body text.
- **Calendly:** invitee.created → `meeting_booked` (with `booking_uid` = the event uri), invitee.canceled → `meeting_cancelled`, no-show → `meeting_no_show`. Calendly doesn't report who showed up, so pair it with a call recorder or mark `meeting_held` from the CRM.
- **Gong / Zoom / Grain:** Post the finished call as `call_transcript`, with the prospect's email and the transcript text. If the tool gives speaker turns, pass `segments` as `[{speaker, email, prospect, text}]`, so only the prospect's words are mined.
- **Attio / Salesforce writeback:** There's no built-in writeback. Read `GET BASE/api/live/replies` from the relay and update the CRM with the classification and next action. Or offer to write a writeback route modeled on `src/app/api/live/writeback/route.ts`.

For n8n, offer to generate an importable workflow in `n8n/` (Webhook node → Set node mapping the fields above → HTTP Request node). Use `n8n/ensemble-outbound-experiment-analyzer-v1.json` as a reference for node shapes.
