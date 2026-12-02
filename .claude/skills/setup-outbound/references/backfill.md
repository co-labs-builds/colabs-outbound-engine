# Backfill: everything they've done so far

The goal is a real starting point. Every past contact gets a record and a timeline, and the baseline is measured from their own history instead of guessed.

Frame it: "Now I'll pull in everything you've done up to today. Every contact gets their own timeline, and we'll get a true baseline of your current numbers, so you'll know exactly what changes from here."

## What to pull, in this order

Ask how far back to go. Options: "Last 90 days" (Recommended), "Last 30 days", "Everything", "Pick a date".

1. **Accounts (company size and industry).** From Clay: re-run the HTTP column on existing rows. From the CRM: export companies with employee count, revenue, industry and domain, then post each one through the Clay endpoint (`POST BASE/api/clay/enrich` with `x-ensemble-key`), or save it straight to the accounts store. Company size drives every insight, so do this first.
2. **Sends and replies.** For each sending tool:
   - **Composio-covered tools:** `POST BASE/api/composio/sync?key=KEY&days=<N>`.
   - **Everything else:** export from the tool (CSV or API) and post in batches of 500 or fewer to `BASE/api/events/email_sent`, `email_replied`, `li_message_sent`, `li_replied` and so on, with `campaign_name`, `message_id`, subject, body and timestamps. Replies carry `in_reply_to` = the send's `message_id`, so they link up.
3. **LinkedIn activity:** connection requests, accepts, messages and replies, the same way.
4. **Meetings:** bookings, cancellations and no-shows from the booking tool. If the CRM is where "held" is recorded, export meetings with an outcome and post `meeting_held` / `meeting_no_show`.
5. **Calls:** transcripts from the recorder, as `call_transcript` with speaker segments where possible.
6. **CRM contacts with no outbound history:** skip them. The timeline is for people who were contacted. Say so if they ask.

Write the export-and-post work as a small script in `scripts/backfill-<tool>.mjs` when it's more than a few hundred rows. Read the export, map the fields with `references/tools.md` → Relays, and post in batches with a short pause. Show them the mapping before running it, and run it against 10 rows first.

## Tagging history

- Campaign names that already follow `Persona · Angle · Proof` tag themselves.
- For older campaigns with other names, build a small mapping table with them (old name → persona, angle, proof) and send those as `icp`, `angle` and `attachment_type` on each event. Ten minutes here makes the first read far more useful.
- Anything left untagged still counts toward the totals. It just shows as "untagged" in the splits.

## Check it

- `GET BASE/api/events/touches?days=<N>` count roughly matches what the tools report.
- Unmatched replies or bookings (people the engine couldn't tie to a send) are under about 10%. If they're higher, the usual causes are missing LinkedIn URLs, different emails for the same person, or no `in_reply_to` on replies.
- Spot-check three people in the app: is their timeline complete and in order?

## Set the baseline

From the backfilled data (`GET BASE/api/events/sends?days=<N>`), measure:
- Reply rate (replies ÷ sends)
- Meeting rate (meetings booked ÷ sends)
- Show rate (meetings held ÷ meetings booked)
- Meetings held per month

Write them to `ensemble.config.json` → `kpis.baseline`, with `measuredAt` set to today. If they chose targets in step 1, put those in `kpis.targets`. Otherwise targets stay null, and progress is read against the baseline.

Present it in a short table with the sample sizes. Say plainly if there's too little history for a number to mean much (under about 300 sends or 10 meetings).
