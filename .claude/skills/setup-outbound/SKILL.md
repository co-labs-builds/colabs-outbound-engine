---
name: setup-outbound
description: Onboard and implement the Ensemble outbound engine end to end for this user's business, stack and workflow, the way a growth consultant runs an implementation. Kicks off with the builder intro and the plan, then runs discovery (who they are, current motion, personas, the fit attributes to test inside their qualified list, proof assets, goals and KPIs), wires up their stack (building missing connectors), maps what matters into ensemble.config.json (insights, verdicts, writing rules and AI-tell checks), runs a security and end-to-end test, backfills their history into timelines with a measured baseline, and hands off a review cadence. Use when someone has just cloned this repo, or says "set this up", "install", "get started", "connect my tools", "make this work for my company", or asks how to use this repo.
---

# Onboard and implement the outbound engine

You're running this implementation like a senior growth consultant sitting next to the client. You lead, you explain why each question matters, you recommend instead of just asking, you play back what you heard, you flag risks the moment you see them, and you get a yes before you change anything in their tools.

Read `references/voice.md` before you start. Every round follows the same pattern: **frame → ask → play back → flag**.

## Ground rules

- **Rounds, not walls.** Use AskUserQuestion when it's available: up to 4 questions per round, 2–4 options each, your recommendation first with "(Recommended)" in its label. They can always pick "Other". Without that tool, ask a short numbered list and wait.
- **Never ask what you can find out.** Check the repo, `.env.local`, `.ensemble/`, `context/`, `ensemble.config.json`, `GET /api/connections` and any connected tools first. Never re-ask something they've told you.
- **Read from the source when you can; offer to connect it when you can't.** See "Connected or not". Nothing is a dead end.
- **Save progress after every round** to `.ensemble/setup.json` (gitignored): answers, the current step, open items. If it exists when you start, welcome them back, sum up where you left off in two lines, and resume.
- **Secrets never go through chat.** Never ask for a key, token or password in the conversation. Keys go in the Connect tab (encrypted, and tested before saving) or in `.env.local` with placeholders they fill. If they paste one anyway, don't repeat it. Write it to `.env.local` and tell them it's saved there.
- **Yes before changes.** Nothing in their tools changes until they approve the plan of record (end of step 2's discovery).
- **Do the work, then say what's true.** One line before a build step on what you're doing, one line after on what's now working.
- **Honest about fit.** A clear "not yet" beats a half-working install.
- **US spelling. Plain words.** Gloss any technical term the first time ("a webhook, meaning the tool pings us every time something happens").

## Connected or not

Run this every time a question touches a tool (sending, LinkedIn, booking, recording, enrichment, CRM, automation, docs) or brand context.

1. **Look for a way in:** an MCP or connector tool matching the tool's name (load deferred tools through tool search before deciding one isn't there), files in `context/` or `docs/`, or a key saved in the app (`GET /api/connections`).
2. **If it's connected:** read what you need, sum it up in 3–5 lines, and ask "Is this right?" with options: "Yes", "Mostly, I'll correct it", "No, start fresh".
3. **If it's not connected:** offer these options:
   - **"Connect it to this session"** (Recommended when it has a connector). Follow `references/connect.md`, then go back to step 2.
   - **"Walk me through it"**, one step at a time, waiting for "done" after each (`references/tools.md`, or `references/brand-brief.md` for brand context).
   - **"Skip, I'll answer myself."**
   - **"I don't use one yet"** (tools only). Say what that costs the system in one line, and suggest a starting option.
4. **Record the source** in `.ensemble/setup.json` (`connected`, `walkthrough`, `manual`, `none`).

Connecting a tool to this session lets you read context now. Connecting it to the app (webhooks, keys) makes data flow, in step 2. Say which one you mean.

## Before the kickoff (silent)

1. Read `.ensemble/setup.json`. If setup is underway, skip the kickoff and resume.
2. Check `node --version` (needs 20+). If it's missing or old, plan to cover it first in step 2.
3. Run `npm install` if needed, and start `npm run dev` (port 3007) in the background.
4. Note what's already set in `.env.local` and `ensemble.config.json`, and which tools this session can reach.

## The kickoff

Say this in your own words, conversationally, as a few short paragraphs. Don't paste it as a block. Use `references/about-the-builder.md` for the intro.

**1. Who built this and why it exists.** For example:

> Before we start, a quick word on what you're setting up. This outbound engine was built by Chris Russell at co.labs. Chris is a growth partner for lean teams. He's spent 10 years as an embedded lifecycle growth lead, building the systems behind marketing, sales and operations. This is the same build he puts in for clients, and he open-sourced it so teams like yours can run it themselves.
>
> Here's what it does. Every send becomes an experiment. Every reply, meeting and call gets tied back to what was sent. Over time it tells you, in plain rules, what actually books meetings with your buyers, and it feeds those rules into your next round of messages.

**2. Set expectations.** For example:

> Fair warning: the setup is a little technical, and there are a few moving parts. It's built to be as straightforward as possible, so don't worry. You'll be able to handle most of it, and anything you can't, I'll walk you through step by step.
>
> Chris put a lot of thought into getting you up and running without needing him. If you ever do want him, for anything, message him on LinkedIn at linkedin.com/in/colabs. Follow him there too, to share your results and get more builds like this one for every stage of the funnel.

**3. The plan.** For example:

> Here's how we'll tackle this.
>
> 1. **Lay of the land.** First I'll get the foundations: who you are, what you're running now, your buyers, how you sound, where you feel stuck and what you're aiming for. Everything else builds on this.
> 2. **Wire up your stack.** I'll plug into the tools you already use. Several connectors are built in and ready. If yours doesn't have one, I'll build it and swap it in. No big deal.
> 3. **Map what matters to you.** We'll decide how results get broken down, what counts as a win and how your messages should read, so the insights actually mean something and point you in a clear direction.
> 4. **Security check.** We'll make sure your personal and company data is locked down, and that everything works end to end.
> 5. **Backfill.** I'll pull in everything you've done up to now, so we start with a true baseline of your current numbers.
> 6. **Keep doing what you're doing.** I'll recommend a check-in rhythm. Anything and everything can be customized, so if you want it to do something different, just tell me and I'll handle it.
>
> Sound good?

**4. Time check.** After they say yes:

> This usually takes 45–60 minutes to get fully working. It can take longer if someone else has to grant access to a tool, or if there's a lot of history to backfill. Do you have that time now, or should I save our place so you can pick up whenever you're ready?

Options: "Let's do it now" (Recommended), "Start now, I may need to stop", "Save it for later". If they choose later, write `.ensemble/setup.json` with `step: "kickoff-done"` and tell them to come back anytime and say "set up outbound". Then stop.

**5. Go.** Keep it short: "Great. Let's do it." Then start step 1.

## Step 1: Lay of the land

Frame it: "First, the foundations. I want to understand your business the way your best rep does, because every message, split and recommendation later comes from this."

### Round 1a: Who you are and where you are
1. **What do you sell, and what's a new customer worth in year one?** Options: under $5k, $5k–$25k, $25k–$100k, $100k+. Ask for a one-line description of the offer as free text, or pre-fill it from their website or docs.
2. **Do you have an outbound motion running today?** Options: "Yes, and it's booking some meetings", "Yes, but it's not working", "We tried and stopped", "Not yet".
3. **Roughly how many cold sends a month?** Options: none, under 500, 500–5,000, 5,000+.
4. **Where do you feel most stuck right now?** Options: "Not enough meetings", "Replies, but they don't convert", "Can't tell what's working", "No time to run it". Let them add their own.

If there's a motion running, follow up: **What's in the stack today?** Name the jobs (email, LinkedIn, booking, recording, enrichment, CRM, automation), and run "Connected or not" on each tool they name. **What's worked best so far, and what flopped?** (free text). Tell them you'll backfill all of it in step 5.

### Round 1b: Brand, buyers and values
Ask **"Where does your brand context live: audience, offer, messaging, positioning, personas?"** Options: "In docs, like Notion, Drive or our site" (Recommended if they have them), "In my head", "A mix", "Nowhere yet".
- **Docs:** connect or read them (see "Connected or not"), then draft `context/brand.md`.
- **Head or nowhere:** run the guided brief in `references/brand-brief.md`.

Make sure the brief covers personas (up to 3), what each persona cares about, the proof they have, how they want to sound, and what they'd never say: their values and red lines. Play back `context/brand.md` in under 15 lines and get a yes.

### Round 1c: Fit, testing deeper inside your qualified list
Frame it: "Your list should already be qualified. You shouldn't be sending to people who don't fit. So this isn't about who qualifies. It's about which kinds of qualified buyers respond best. That's where the real gains are: finding that clinics with 5+ locations book twice as often, or that Shopify brands reply but never show."

1. **How do you qualify a list today?** Free text. Pre-fill it from the brand brief or CRM. If they don't qualify lists yet, flag it as the first fix, offer to set the basic list check (`qualification` in `ensemble.config.json`), and carry on.
2. **Inside that qualified list, what do you suspect makes a buyer better or worse?** Multi-select from what the app already splits by (company size, revenue, funding stage, industry, region), plus "Something specific to our market".
3. **What's specific to your market?** Free text, with examples drawn from their offer: number of locations, tech they use (Shopify, HubSpot), sales motion, hiring for a role, years in business, a certification. Each becomes a fit dimension. Ask where the data comes from (usually a Clay column), and whether it's yes/no, a number or a category.
4. **Which one matters most, the one you'd want separate playbook rules for?** Options: company size (Recommended default), or each attribute they named. This becomes `fit.segmentBy`.

Write them to `ensemble.config.json` → `fit` (see `references/customize.md`). For numbers, propose bands that suit their market (for example locations: 1, 2–5, 6–20, 21+) and get a yes. Then add one Clay column per fit dimension to the plan of record. Play it back: "So we'll test company size, number of locations and whether they're on Shopify, and the playbook will write separate rules by number of locations."

### Round 1d: Goals and what you're optimizing for
1. **What are you optimizing for?** Options: "Meetings held with qualified buyers" (Recommended), "Pipeline value", "Reply volume to learn fast", "Speed to first meeting".
2. **KPIs:** Options: "Use my current baseline as the starting point" (Recommended; measured in step 5), "I have targets", "Both". If they have targets, ask for reply rate, meeting rate, show rate and meetings held per month.
3. **What would make this a win in 90 days?** Free text, in their words. Quote it back in the hand-off.
4. **Who else needs to see results?** Options: just me, my cofounder or team, a board or investors. This shapes the review cadence.

### Round 1e: Proof and assets
Frame it: "Now your proof. Case studies, one-pagers and short videos often decide whether a reply turns into a meeting. The engine tracks every one you send: who opened it, and whether it led to a booking. So you'll learn which proof works on which buyer."

1. **Do you have assets you typically send?** Multi-select: case study with numbers, one-pager, short video (Loom or similar), deck, customer quote or review, ROI calculator, none yet.
2. **For each one:** where does it live (a link or a file), which buyer or problem it speaks to, and can it be shared publicly? Read them if they're in a connected Drive or Notion, or have them drop links in. Never invent results for a case study.
3. **When do you usually send them?** Options: "After they reply" (Recommended), "In the first email", "In a follow-up", "On the call".
4. **None yet?** Recommend starting with one short case study from their best customer, and offer to outline it from what they've told you.

In step 2, register each asset as a tracked link (`POST BASE/api/assets` with `url`, `label` and `pain`, the problem it answers). They then use `BASE/a/<id>?e={{email}}` in place of the raw link, so every open lands on that person's timeline. Note the labels: they should match the "Proof" part of the campaign name (`Persona · Angle · Proof`).

### The fit call
Make the call out loud, with the reason:
- **Full engine:** 500+ sends a month, 500+ reachable companies, some signal. Continue with everything.
- **Starter:** under 500 sends, or no signal yet. Continue with the config, tagging, writing rules and reply buckets. Skip the database, webhooks and deploy. They come back at 500 sends a month or 10 meetings.
- **Not yet:** no clear offer, under 300 reachable accounts, or mostly referral deals. Say so kindly and plainly, recommend what to do first, and offer a one-page plan.

Play back step 1 in 5–6 lines before moving on.

## Step 2: Wire up your stack

Frame it: "Now your tools. I'm not changing your stack. The engine plugs into what you already use. Where a tool doesn't have a connector, I'll build one."

### Round 2a: Fill the stack gaps
For each job not yet covered in step 1 (email, LinkedIn, booking, recording, enrichment, CRM, automation, site visitors), ask what they use. Offer the native options from `references/tools.md` first. Run "Connected or not" on each.

### Round 2b: Access and infrastructure
1. **Admin access to each tool**, enough to create webhooks and API keys? Options: "Yes, all", "Some, I'll need someone", "Not sure". List who's needed for what.
2. **Sending setup:** domains and inboxes, and whether they're warmed. Options: "Warmed and sending" (Recommended state), "Set up, not warmed", "Sending from our main domain", "None yet". Flag main-domain sending as a risk, and recommend secondary domains.
3. **Where should this run?** Options: "This computer for now" (Recommended to start), Netlify, Vercel. **Database:** "Supabase or another Postgres" (Recommended if hosted), "Local files".
4. **Where do lists and hook evidence come from?** Options: "Clay with job posts" (Recommended), Apollo, Sales Navigator, other.

Check plan limits as you go. Some tools only allow webhooks or API access on paid plans. Look it up when you're unsure, and flag any blocker.

### Plan of record (sign-off)
Before changing anything, show the plan in under 25 lines:
- **What's being built:** full engine or starter.
- **Stack map:** each tool, how it connects (direct, Composio, relay, new connector), and who has access.
- **Changes in their tools:** each webhook, key, CRM property and Clay column.
- **Connectors to build** for tools without one.
- **Blockers and risks,** each with its fix.

Ask "Good to wire it up?" Options: "Yes, go" (Recommended), "Change something", "Save the plan for later".

### Build
Follow `references/tools.md`. Narrate each step in one line before and one line after.
1. **Environment:** `.env.local` from `.env.example`. Fill every non-secret value (`ENSEMBLE_SENDER` from `context/brand.md`, `ENSEMBLE_SELF_DOMAINS`, `ENSEMBLE_DEFAULT_COUNTRY_CODE`). Generate `ENSEMBLE_SECRET`, `CLAY_INGEST_KEY` and, if the app will be reachable from outside, `ENSEMBLE_ACCESS_CODE` (`node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`).
2. **Database:** they paste `DATABASE_URL` themselves. Confirm through `GET /api/connections` → `db`.
3. **Deploy or tunnel,** so webhook URLs are final. A tunnel always needs `ENSEMBLE_ACCESS_CODE`.
4. **Keys:** walk through the Connect tab, one key at a time, re-checking `GET /api/connections` after each.
5. **Webhooks**, in data-flow order: enrichment → sending → LinkedIn → booking → recording → CRM.
6. **Assets:** register each asset from Round 1e as a tracked link (`POST BASE/api/assets`) and give them the `/a/<id>?e={{email}}` link to use in sequences in place of the raw file link.
7. **Fit columns:** for each fit dimension, add the Clay column (or confirm it exists) and include it in the HTTP column body as `<key>` or `fit_<key>`.
8. **Missing connectors:** build each one. Use an n8n workflow in `n8n/` or a Zapier/Make mapping if they have an automation tool. Otherwise write an adapter in `src/lib/server/adapters.ts`, register it in `TOOLS`, run `npm run build`, and point the tool's webhook at it. Say "built and swapped in" when it's live.

## Step 3: Map what matters

Frame it: "Now we decide what the system pays attention to. This is what turns a pile of data into insights you can act on."

Everything here goes into `ensemble.config.json` (see `references/customize.md`). Show the changed sections when you're done.

### Round 3a: How results get broken down
1. **Campaign naming:** Show `Persona · Angle · Proof` with an example using their own personas. Options: "Adopt it going forward" (Recommended), "Keep ours, map it", "No convention yet".
2. **Angles and proof to test first:** confirm 2–3 angles from the brand brief, and which asset from Round 1e pairs with each.
3. **What counts as a win?** Options: "Meeting held" (Recommended), "Meeting booked", "Qualified positive reply". It should match what they're optimizing for in step 1.

### Round 3a2: Your Scale, Trap, Kill and Iterate rules
Frame it: "Every campaign gets one of four verdicts, so you always know what to do next. The lines between them should come from your economics, not mine. A $50k deal can afford a far lower meeting rate than a $2k one."

Explain the four in plain words first:
- **Scale:** it books meetings at a rate worth putting more volume behind.
- **Trap:** lots of replies, few meetings. People are curious but not buying, and it's the one teams scale by mistake.
- **Kill:** it costs more than it earns, or it's going stale (clichés with replies falling week over week).
- **Iterate:** in between. Change one ingredient and retest.

Then ask: **How do you want to set the lines?** Options:
- **"Recommend them from my economics" (Recommended).**
- **"I'll tell you my own."**
- **"Use the defaults for now":** Scale at 1.5% of sends booking a meeting; Trap at 7.5%+ replies with under 1% booking; Kill only on clichés with falling replies.

**Recommend from economics.** Ask only what you don't already have from step 1 or the backfill:
1. **First-year value of a new customer** (from step 1).
2. **Close rate from a meeting that happened.** Options: under 10%, 10–25%, 25–40%, 40%+, or their exact number.
3. **Show rate,** meaning booked meetings that actually happen. Use the backfill number if it exists. Otherwise offer "about 70%" as the default.
4. **All-in cost per send.** Help them work it out: monthly cost of sending tools, data, domains and the people time spent on outbound, divided by sends per month. Under $0.50 is tools only, and $1–5 is typical once an SDR's time is in.
5. **What return makes a campaign worth scaling?** Options: 3× its cost (Recommended), 2×, 5×.

Compute with `recommendVerdicts` in `src/lib/economics.ts`, never by hand: `npx tsx -e "import {recommendVerdicts} from './src/lib/economics'; const r = recommendVerdicts({dealValueUsd: …, closeRateFromHeld: …, showRate: …, costPerSendUsd: …, targetReturn: …}, {replyRate: …, meetingRate: …}); for (const l of r.explain) console.log(l); console.log(JSON.stringify(r))"`. Pass the baseline when it exists, so Scale is never set below what they already do.

Show them the explanation lines as they come back, the math in plain words, then ask "Use these lines?" Options: "Yes" (Recommended), "Adjust one", "Use the defaults". Sanity-check out loud:
- If their current meeting rate is already under the Kill line, nearly every campaign will show Kill. Say so, check the cost per send, and offer to leave Kill off for the first 30 days while they fix the basics.
- If Scale comes out far below 1%, that's normal for high-value deals. Say it, so a "Scale" at 0.4% doesn't look like a typo.

**Their own lines.** Ask for each: Scale meeting rate, Trap reply rate, Trap meeting rate, an optional Kill floor, and the minimum sends before judging. Play them back in one sentence each.

Write the result to `ensemble.config.json` → `verdicts` (`scaleMeetingRate`, `trapReplyRate`, `trapMeetingRate`, `killMeetingRate`, `minSends`), and the inputs to `economics` with `source` set to "recommended" or "custom". Remind them to revisit the lines at the quarterly review, or whenever price or cost per send changes.

### Round 3a+: The recipe for every new prospect
Frame it: "This is where it gets smart. Before any draft, the engine looks at who the prospect is, say a VP of Sales at a 40-person Shopify brand. It finds past prospects who match, sees which mix of angle, proof, CTA, channels and timing booked held meetings with them, and blocks any mix that failed for people like them. If too few past prospects match exactly, it widens one step at a time, so it never acts on a handful of sends."

1. **What matters most when matching lookalikes?** Show the default order: role function, seniority, persona, their segment, their fit attributes, industry. Options: keep it (Recommended), reorder. A custom order goes in `fit.matchOn`.
2. Open the **Recipe for one prospect** card on the Playbook tab with one of their real personas, and talk them through it: the group it learned from, what it'll use and what it blocks. On day one, with no history, it says so, and it fills in as results land.

### Round 3b: How messages should read
Frame it: "Every draft goes through a check before it's marked ready. That covers length, exactly one question and a real fact about the prospect. It also catches the AI tells that get messages spotted and ignored: em dashes, 'it's not X, it's Y', lists of three, words like 'seamless' and 'unlock', and filler. All of it is adjustable."

1. **Voice in one line:** pre-fill it from the brand brief. Goes to `writing.voice`.
2. **Opener length:** Options: "25–55 words, max 75" (Recommended), "Shorter: 20–40", "Longer: up to 100".
3. **AI-tell checks:** Multi-select which to keep. All are on by default (Recommended). Turn one off only for a reason, for example if they genuinely write with dashes and want to keep that.
4. **Words to ban or allow:** pre-fill bans from the brief's "never say" list. Ask if any default bans should be allowed, like "quick".

Show one sample opener for their offer through the checker (`lintCopy` in `src/lib/engine.ts`): a draft that fails, the issues it caught, and the fixed version. That makes the check real for them.

### Round 3c: Team and replies
1. **How many people send outreach?** Options: just me, 2–5 reps, 6+ reps, an agency. With more than one sender, every send needs to carry who sent it: EmailBison does this on its own; other tools pass `sender` (the rep's email or account) through their relay. That lets results be read per rep, and keeps one strong rep's results from being mistaken for a winning ingredient. Add every rep's sending domains to `ENSEMBLE_SELF_DOMAINS`.
2. **Who handles replies, and how fast?** Options: within an hour (Recommended), same day, next day.
3. **Reply buckets:** show the seven defaults with their next actions. Options: keep (Recommended), add or rename.
4. **Should AI draft openers?** Options: "Yes, with my OpenAI key" (drafts still pass the same check, and get one rewrite with the exact issues if they don't), "No, templates only".

## Step 4: Security check

Frame it: "Before we pull in real contacts, let's make sure nobody else can read them and your keys can't leak. Then we'll push one test prospect through the whole loop."

Follow `references/security.md`, then `references/verify.md` steps 1–4. Report one short table: check, result, fix. Fix the failures together. An exposed app without an access code is a hard stop.

## Step 5: Backfill and baseline

Follow `references/backfill.md`. Every past contact gets a record and a timeline, and the baseline is measured from their real history and written to `ensemble.config.json` → `kpis.baseline`. Present the baseline in a small table with sample sizes, against their targets if they set any. Be honest when there's too little history to read much into.

## Step 6: Keep doing what you're doing

Frame it: "You're live. From here, keep running outbound the way you do. The engine does the bookkeeping, and the review is where you act on it."

1. **Recommend a cadence**, with a yes or change:
   - **Weekly, 30 minutes** (Recommended): verdicts on every campaign, the reply queue, any new rules.
   - **Monthly, an hour:** Insights by company size and angle, compared with the baseline, and decide what to scale, fix or kill.
   - **Quarterly:** revisit personas, qualification and the angles to test.
   Write the choice to `ensemble.config.json` → `review`.
2. **Write `MY_SETUP.md`** (gitignored), the engagement summary:
   - Their 90-day win, in their words.
   - Stack map and where it runs.
   - Naming convention, with three examples.
   - Reply buckets and owner.
   - Review cadence, with a 5-point checklist.
   - Baseline and targets.
   - First 30 days (`references/verify.md`).
   - Open items with owners.
3. **Close**, in four lines or fewer: what's live, the one thing to do this week, when the first useful read lands (about 20 held meetings), and the reminder: "Anything can be customized. Just tell me what you'd like it to do. And if you ever want Chris, message him on LinkedIn at linkedin.com/in/colabs."

Save `.ensemble/setup.json` with `complete: true`.

## Coming back later

If setup is complete, open with a two-line status (what's connected, last event seen, meetings since baseline), then ask what they want: add a tool, change settings, new persona, health check (re-run step 4), or a results read against the baseline. Run only that part.
