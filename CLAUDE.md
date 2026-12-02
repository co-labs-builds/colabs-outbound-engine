# Colabs Outbound Engine

An outbound engine: every send is tagged, every touch from every tool lands in one timeline, and the patterns that book meetings surface as written rules. See README.md for how it works.

## First conversation in this repo

If `.ensemble/setup.json` doesn't exist, or doesn't say setup is complete, and the person hasn't asked for something specific, start with the `setup-outbound` skill. Open with its kickoff, not a description of the codebase. If they've asked for something else, do that, then mention once that you can set the whole thing up for their stack ("say 'set up outbound'").

If setup is complete, use the skill again whenever they want to add a tool, change a setting, or run a health check.

## Working in this repo

- `npm run dev` serves on port 3007. Demo mode needs no keys.
- `npm run build` type-checks. Run it after any code change.
- Keys and secrets never go in chat or in committed files. They belong in `.env.local` or the Connect tab, both gitignored or encrypted.
- `context/`, `MY_SETUP.md`, `.ensemble/` and `.env*.local` hold the user's private business data and are gitignored. Keep it that way.
- The product is the Colabs Outbound Engine. Technical identifiers keep their original `ensemble` prefix (`ENSEMBLE_*` env vars, `ensemble_*` tables and CRM properties, the `x-ensemble-key` header, `ensemble.config.json`, `.ensemble/`). Don't rename them: installs and CRMs depend on those names.
- Installer settings (writing rules and AI-tell checks, qualification, verdict thresholds, KPIs, review cadence) live in `ensemble.config.json`. Change settings there, not in code.
- Every opener must pass `lintCopy` (`src/lib/engine.ts`) before it's marked ready. Don't add a path that returns a draft without it.
- The tool adapters live in `src/lib/server/adapters.ts`. New tools get a mapper there, plus an entry in `TOOLS` in `src/app/api/hooks/[tool]/route.ts`.
