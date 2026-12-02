# Customizing the engine

Change only what the user asked to change. After any code change, run `npm run build` to make sure it still compiles, and tell them which file changed in one line.

## Campaign naming convention (the tags)

Native tools like EmailBison, Lemlist and HeyReach only send a campaign name, so the name carries the tags. The app reads names written as:

```
Persona · Angle · Proof
```

For example: `Founder · Headcount cost · Case study`, or `VP Sales | Speed to pipeline | None`. The separator is ` · ` or ` | ` with spaces around it. `/` doesn't work, because personas like "Founder / CEO" contain it.

How it's read (`parseCampaignName` in `src/lib/timeline.ts`):
- **Persona** becomes `icp`.
- **Angle** becomes `angle`. If there's no angle in the name, it falls back to detecting one from the email body.
- **Proof** becomes `attachment_type`, unless a tracked asset link was used.
- Explicit tags sent through `/api/events` (`icp`, `angle`, `attachment_type`) always win.

If they keep their own naming, map it: either rename campaigns going forward, or have their relay send `icp` and `angle` explicitly.

Other tags are detected from the message itself, so nobody has to type them: send window (from the timestamp and the company's timezone), channel order, word count, question count, CTA type and clichés.

## ensemble.config.json: the installer's settings

Most customization lives in `ensemble.config.json` at the repo root, with no code changes. Edit it, then restart `npm run dev` (or rebuild when hosted). Null values mean "use the default". Validate it as JSON after every edit (`node -e "JSON.parse(require('fs').readFileSync('ensemble.config.json','utf8'))"`).

| Section | What it controls | Read by |
| --- | --- | --- |
| `writing.voice` | One line on how they sound. Goes into the AI opener prompt | `src/lib/server/synth.ts` |
| `writing.wordLimit`, `targetRange`, `questions` | Opener length and question count | `lintCopy` in `src/lib/engine.ts` |
| `writing.extraBannedPhrases` | Their own banned words, added to the defaults | `BANNED_PHRASES` |
| `writing.allowedPhrases` | Default bans they want to allow (match the label, e.g. `"quick"`) | `BANNED_PHRASES` |
| `writing.aiTells` | Turn each AI-tell check on or off: `emDash`, `notXButY`, `triads`, `aiVocabulary`, `fillerPhrases`, `hedging`, `exclamation`, `rhetoricalSetups` | `AI_TELLS` in `src/lib/engine.ts` |
| `fit.dimensions` | Their own fit attributes to test inside the qualified list: `key`, `label`, `type` (`category`, `number` or `boolean`), `bands` (numbers) or `order` (categories) | Stored on each account by the Clay endpoint. They show up as their own splits in Insights (drivers, recipe, interactions) as `fit_<key>` |
| `fit.segmentBy` | Which split the playbook writes separate rules for: `employee_band` (default), `revenue_band`, `funding_stage`, `industry` or `fit_<key>` | `SEGMENT_DIM` in `src/lib/insights.ts`, the Playbook tab, and the opener brief |
| `fit.matchOn` | Order for finding lookalikes of each new prospect, most important first. Empty = `function`, `seniority`, `icp`, `segmentBy`, fit dimensions, `industry` | `buildMix` in `src/lib/mix.ts`, the Clay endpoint (`mix_*` fields), `/api/playbook/mix`, and the Recipe card |
| `qualification` | Optional list check, not a gate: employee and revenue ranges, funding stages, industries, title keywords, notes. Flags rows that slipped through | `qualify()` in `src/lib/qualify.ts`; returned by the Clay endpoint as `qualified` + `qualification_reasons` |
| `verdicts` | Scale, Trap and Kill lines (% of sends): `scaleMeetingRate`, `trapReplyRate`, `trapMeetingRate`, `killReplyDropPts`, `killMeetingRate` (economic floor, null = off), `minSends` (wait before judging, 0 = off) | `verdictFor` in `src/lib/metrics.ts` |
| `economics` | Deal value, close rate from a held meeting, show rate, cost per send, target return. Inputs only, kept so the lines can be recomputed | `recommendVerdicts` in `src/lib/economics.ts` (used by setup) |
| `kpis` | `startFrom` (baseline or targets), the measured `baseline`, and their `targets` | Setup and reviews (written by the backfill step) |
| `review` | Cadence, day and owner | Setup and the hand-off |

### How a draft becomes "ready"

Every opener, whether from a template or an AI, goes through:
1. `humanize()`: mechanical fixes only. Dashes become commas, and exclamation marks become periods.
2. `lintCopy()`: banned phrases, every active AI tell, word limit, question count, and at least one verified evidence term.
3. If an AI draft fails, it gets one rewrite with the exact issues listed, then is checked again.
4. Only a passing draft is returned. The Clay endpoint sends `draft_status: "ready"`, or `"needs_rewrite"` with an empty opener, plus `lint_issues` and `ai_tells` saying why.

To add a new AI-tell pattern, add an entry to `AI_TELLS` in `src/lib/engine.ts` and a matching key in `AiTellId` (`src/lib/config.ts`), `aiTells` in the config, and `TELL_RULES` in `synth.ts`. Test it on a sentence that should fail and one that should pass before shipping. The checks are regex patterns, so prefer catching the obvious form over a broad one that flags normal writing.

### Fit dimensions

The list should already be qualified. Fit dimensions are for testing deeper inside it.

```json
"fit": {
  "segmentBy": "fit_locations",
  "dimensions": [
    { "key": "locations", "label": "Number of locations", "type": "number", "bands": [1, 5, 20] },
    { "key": "uses_shopify", "label": "Uses Shopify", "type": "boolean" },
    { "key": "buyer_motion", "label": "Sales motion", "type": "category", "order": ["Self-serve", "Sales-led", "Hybrid"] }
  ]
}
```

- **Numbers** are banded by their upper edges: `[1, 5, 20]` → ≤1, 2–5, 6–20, 21+.
- **Booleans** accept yes/no, true/false or 1/0.
- **Categories** are stored as they come. Normalize them in Clay first, so "Sales led" and "sales-led" don't split.
- **Clay** sends each one as a column named `<key>` or `fit_<key>`. The endpoint returns `fit_segment` and `fit_values` so they can check it.
- **Accounts** enriched before a dimension was added show as "Unknown" for it until they're re-run.
- **Keep it to about 3–5 dimensions.** Each extra split thins the data, and rules need 60+ sends per value to show up.

### Qualification notes

`qualified` comes back as `yes`, `no` (with reasons) or `unknown` (no rules set, or no data to judge). Criteria the config can't express, like "uses HubSpot", "not a competitor" or "not a current customer", go in `qualification.notes`. Handle them where the data lives: a Clay filter column, a suppression list in the sending tool, or the CRM.

## Company size bands

These are defined in three places, and the labels must match exactly:
1. `EMPLOYEE_BANDS` and `REVENUE_BANDS` in `src/lib/schema.ts` (the labels).
2. The `edges` arrays in `employeeBand` and `revenueBand` in `src/lib/features.ts` (the cut points).
3. The `order` arrays for `employee_band` and `revenue_band` in `src/lib/insights.ts` (display order, ending with "Unknown").

Only change them if their market clearly doesn't fit the defaults, for example if every buyer has under 50 employees and they need finer bands like 1–5, 6–20 and 21–50.

## Playbook maturity

`maturityOf` in `src/lib/playbook.ts` marks rules as Too early (under 20 meetings), Learning (under 60), Proven (under 150) and Tight (150+). A "do" rule needs at least 5 wins (`minHits`). Leave these alone unless the user insists. They protect against false winners.

## What counts as a win

The playbook switches from booked meetings to held meetings once 30 meetings have been held (`goal` in `buildPlaybook`, `src/lib/playbook.ts`). If the user chose "Meeting held" as their win, that's already the default once there's enough data. If they chose "Positive reply", explain that replies are an early signal and the engine still ranks by meetings. Don't change the code for this.

## Opener writer context

`ENSEMBLE_SENDER` in `.env.local` is who the opener is written as (the one line from `context/brand.md`). The playbook brief at `/api/playbook/brief?employees=<n>` goes into every opener prompt automatically. Any LLM step in their own tools (n8n, Clay AI columns) can fetch the same brief.

## The per-prospect recipe (lookalike mix)

`buildMix` in `src/lib/mix.ts`. For each new prospect:
1. Read who they are on the `fit.matchOn` dimensions. Function and seniority come from the job title.
2. Build lookalike groups: everyone, then matching on the first dimension, then the first two, and so on. Stop when a group drops under 120 sends or 6 wins.
3. In each group, judge each ingredient value against that group's average. **Use** needs 1.15×+ lift, 4+ wins and a significant result. **Avoid** needs 0.7× or worse and a significant result. A value needs 40+ sends to be judged.
4. The closest group with a clear verdict wins, and it records when it overrides a broader one ("wins for VPs overall, but not for prospects like this one").
5. A winning ingredient that came mostly (70%+) from one rep is flagged as possibly the rep.

It feeds the opener: the local templates prefer its angle and skip blocked ones, and the AI prompt gets the full recipe. The Clay endpoint returns `mix_matched_on`, `mix_sample`, `mix_use` and `mix_avoid`. Thresholds are constants at the top of `mix.ts`.

## Verdict lines from economics

Checked in order, first match wins (`verdictFor`, `src/lib/metrics.ts`):
1. **Too early:** fewer than `minSends` sends.
2. **Kill:** banned phrases in the opener and reply rate down more than `killReplyDropPts` points since launch.
3. **Kill:** meeting rate under `killMeetingRate`, the break-even floor.
4. **Scale:** meeting rate at or above `scaleMeetingRate`.
5. **Trap:** reply rate at or above `trapReplyRate` while meeting rate is under `trapMeetingRate`.
6. **Iterate:** everything else.

`recommendVerdicts` (`src/lib/economics.ts`):
- Value of a booked meeting = deal value × show rate × close rate from a held meeting.
- Break-even = cost per send ÷ that value. This becomes the Kill line.
- Scale = target return × break-even, and never below 1.25× their current meeting rate.
- Trap reply line = 1.5× their current reply rate (at least 5%), or 7.5% with no baseline. Trap meeting line = Scale.
- Min sends = enough to expect about 3 meetings at the Scale line, between 150 and 2,000.

Worked example: a $12,000 deal, 75% show, 20% close, $2 a send, current meeting rate 0.8%.
- A booked meeting is worth $1,800.
- Break-even is 0.111% of sends, so that's the Kill line.
- 3× return would be 0.33%. They already book 0.8%, so Scale goes to 1.0%.
- Min sends is 300.

Rates in the config are percentages of sends: `1.5` means 1.5%.
