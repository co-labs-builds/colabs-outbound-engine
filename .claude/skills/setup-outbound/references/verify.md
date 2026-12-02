# Prove it end to end

Setup isn't done until one test prospect makes it through the whole loop. Run this after the build, and again for any health check.

`BASE` is the app URL and `KEY` is the ingest key (`GET BASE/api/connections` → `clay.ingestKey`).

## Step 1: Push one fake prospect through every stage

Use a clearly fake domain, so the test is easy to find and remove later. Swap in their real campaign naming convention, so tags get tested too.

```bash
B=BASE; K=KEY; E=test.prospect@ensemble-test.example; C="Founder · Headcount cost · Case study"
curl -s -X POST "$B/api/events/email_sent?key=$K" -H 'content-type: application/json' \
  -d "{\"email\":\"$E\",\"domain\":\"ensemble-test.example\",\"name\":\"Test Prospect\",\"title\":\"Founder\",\"company\":\"Ensemble Test Co\",\"campaign_name\":\"$C\",\"message_id\":\"test-send-1\",\"subject\":\"hiring your first SDR\",\"body\":\"You're hiring a first SDR. What would it be worth to get pipeline without the hire?\"}"
curl -s -X POST "$B/api/events/email_replied?key=$K" -H 'content-type: application/json' \
  -d "{\"email\":\"$E\",\"in_reply_to\":\"test-send-1\",\"message_id\":\"test-reply-1\",\"body\":\"Happy to chat, send me a link for next week.\"}"
curl -s -X POST "$B/api/events/meeting_booked?key=$K" -H 'content-type: application/json' \
  -d "{\"email\":\"$E\",\"booking_uid\":\"test-booking-1\"}"
curl -s -X POST "$B/api/events/meeting_held?key=$K" -H 'content-type: application/json' \
  -d "{\"email\":\"$E\",\"booking_uid\":\"test-held-1\"}"
curl -s -X POST "$B/api/events/call_transcript?key=$K" -H 'content-type: application/json' \
  -d "{\"email\":\"$E\",\"recording_id\":\"test-call-1\",\"segments\":[{\"speaker\":\"Test Prospect\",\"email\":\"$E\",\"prospect\":true,\"text\":\"We are drowning in manual research and cannot hire fast enough.\"}],\"transcript\":\"We are drowning in manual research and cannot hire fast enough.\"}"
```

On Windows PowerShell, use `Invoke-RestMethod` with the same URLs and bodies, or run the commands in Git Bash.

Each call should return a success with a count. A 401 means the key is wrong. A 404 means the event type is misspelled.

## Step 2: Check the loop closed

```bash
curl -s "$B/api/events/sends?days=1" | grep -i ensemble-test
curl -s "$B/api/events/replies?days=1" | grep -i ensemble-test
```

Confirm all of these:
- [ ] The send shows `icp` = the persona and `angle` = the angle from the campaign name. That proves the naming convention works.
- [ ] The reply is linked to that send and classified as a meeting request.
- [ ] The send shows `meeting_booked` and `meeting_held` as true.
- [ ] The call's prospect language shows up in Insights.
- [ ] In the app (Live mode), the person appears once, with every touch in one timeline.

If you're hosted with `ENSEMBLE_ACCESS_CODE` set, the read routes need the access cookie. Check in the browser instead.

## Step 3: Test each real tool

Synthetic events prove the engine. Real ones prove the wiring. For each connected tool, trigger one real event, then check it in `GET BASE/api/events/touches?days=1`:

- **Sending tool:** send one email from a live campaign to their own test inbox, and reply to it.
- **LinkedIn:** accept or send one message from a test account.
- **Booking:** book and cancel a slot with a test email.
- **Recorder:** record a 1-minute test call with a second email address.
- **Clay:** run the HTTP column on one row and check the response columns fill in.
- **HubSpot:** run Reply Triage writeback as a dry run and check the payload.

Report it in a table: tool, event seen (yes/no), time, and the fix if it's missing.

## Step 4: Remove the test prospect

The test domain is `ensemble-test.example`.
- **Postgres:** `delete from ensemble_touches where email like '%@ensemble-test.example' or domain = 'ensemble-test.example';` Ask before running it, and show them the row count first.
- **Local files:** remove the lines containing `ensemble-test.example` from the files in `.ensemble/db/`.

## The 30-day plan (base for MY_SETUP.md)

Rewrite it with their personas, angles, proof and baseline.

**Week 1: Tag and prepare**
- Rename live campaigns to the convention, or start new ones that use it.
- Pull hook evidence for the first 300–500 prospects.
- Run every opener through the checklist (Sandbox tab).

**Week 2: Send**
- Launch 2–3 angles per persona, with every send tagged.
- Answer replies within the agreed time, using the reply buckets.

**Week 3: Connect the results**
- Check that every booking and call lands on the right person (the timeline view).
- Fix any unmatched events. Missing LinkedIn URLs or phone numbers are the usual cause.

**Week 4: First read**
- Give every campaign a verdict: Scale, Trap, Kill or Iterate.
- Read Insights by company size, then by angle.
- Write the first 3–5 rules, marked as hypotheses until there are about 20 held meetings.
- Compare against the baseline from Phase 1.
