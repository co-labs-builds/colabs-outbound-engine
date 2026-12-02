# Security check

Run this before the backfill, because the backfill brings in real people's data. Report each check as pass or fail with a one-line fix, then fix the failures with them. Don't move on with a failure unless they knowingly accept it, and write it in `MY_SETUP.md` under open items.

Explain it plainly first: "Before we pull in your real contacts, I want to make sure nobody else can read them, and that your keys can't leak."

## 1. Secrets stay out of the repo

- [ ] `git check-ignore .env.local .ensemble context MY_SETUP.md` lists all four.
- [ ] No keys are in tracked files: `git grep -nE "(sk-[A-Za-z0-9]{20,}|pat-[a-z0-9-]{20,}|postgres(ql)?://[^ ]+:[^ ]+@)"` returns nothing.
- [ ] `ensemble.config.json` holds settings only, with no keys, emails or customer names. Remind them it's public if the fork is public.
- [ ] `.mcp.json` doesn't exist in the repo, or is gitignored (connectors were added at local scope).
- [ ] `ENSEMBLE_SECRET` is set, so keys saved from the Connect tab are encrypted with their own key.

## 2. Nobody else can read the data

The read routes (`/api/events/*` GET, `/api/live/*`, the app pages) are only locked when `ENSEMBLE_ACCESS_CODE` is set.

- [ ] **Anytime the app can be reached from outside** (hosted, or local with a tunnel for webhooks), `ENSEMBLE_ACCESS_CODE` is set. A tunnel without it exposes every contact to anyone with the URL. This is a hard stop.
- [ ] Test it: `curl -s -o /dev/null -w "%{http_code}" BASE/api/events/touches` returns `401` without the cookie.
- [ ] The app redirects to `/login` in a private browser window.

## 3. Only the right tools can write data

- [ ] `curl -s -o /dev/null -w "%{http_code}" -X POST BASE/api/events/email_sent -H 'content-type: application/json' -d '{"email":"x@ensemble-test.example"}'` (no key) returns `401`.
- [ ] The same request with a wrong key returns `401`.
- [ ] Signing secrets are saved for every booking or recording tool in use (`CALCOM_WEBHOOK_SECRET`, `FATHOM_WEBHOOK_SECRET`, `FIREFLIES_WEBHOOK_SECRET`). `GET /api/connections` → `secrets` shows them as true.
- [ ] Every webhook URL uses `https://`.

## 4. The CRM is protected

- [ ] The HubSpot private app has only the scopes listed in `references/tools.md`.
- [ ] Writeback has been run as a dry run first, and it only touches `ensemble_*` properties.

## 5. Personal data is handled right

- [ ] `ENSEMBLE_SELF_DOMAINS` lists every domain their team uses, so staff never get stored as prospects.
- [ ] Call recording consent is handled (a line in the booking confirmation, or the recorder's own notice).
- [ ] If they contact people in the EU or UK, they know cold outreach and recording fall under GDPR. Recommend they note their lawful basis (usually legitimate interest) and honor removal requests. You aren't giving legal advice. Point them to their own counsel for anything beyond that.
- [ ] Unsubscribes and "not interested" replies stop further sends in their sending tool. The engine records them, but the sending tool enforces them.
- [ ] The test prospect from the end-to-end test is deleted (`references/verify.md`, step 4).

## 6. Everything works as it should

Run `references/verify.md` steps 1–3: one fake prospect through the whole loop, then one real event per tool.

Report it as a short table: check, result, fix.
