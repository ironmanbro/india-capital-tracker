# Investor research brief: design

## Why
Before a client meeting, the owner (working in foreign custody) wants one page with everything about that foreign investor. The tear sheet at `/investors/<slug>` already shows India stakes, deals, sectors, co-investors and FPI registration. It lacks company size, leadership, India presence and India contacts, and only covers investors already in our data.

## Goals
- Type any investor name; get a brief added to its tear sheet.
- Sections: basics (founded, HQ, what they do, AUM, revenue, valuation), global leadership, India presence (offices and cities), India team (name, role), India investments and deals, current/recent deal news.
- Every fact carries a source link and an "as of" date. Anything not found says "Not found". No estimates.
- Zero extra cost: runs on the owner's Claude Pro.

## Custodian extras
- **FPI health check** (top of the brief): category, registration status, expiry date and home country, from the NSDL register we already hold. Flag "Expires soon" within 180 days, and "Expired" after the date. No register match says "Not matched in NSDL register", not "unregistered".
- **Red flags:** the research task looks for SEBI/RBI orders, sanctions listings and serious adverse news. Each needs a source link and date. If none turn up it says "None found in sources searched", never "clean".
- **Talking points:** three things to say or ask in the meeting, each based on a fact in the brief and labelled "Suggested by Claude".

## Not doing
- Instant results. Paid APIs or databases. LinkedIn scraping. Guessed emails or phone numbers.
- Showing briefs to the public. Auto-refresh of old briefs (press "Research again").

## Approaches considered
1. **Queue + Claude scheduled task (chosen).** Free, same pattern as the daily review. Not instant.
2. Instant button using Gemini free tier. Faster; limits can change, needs a secret key, likely less accurate.
3. Ask in chat each time. Least code; no box on the site.

## How it works
1. Signed-in owner types a name in a "Research an investor" box on the Investors tab, or presses "Research" on a tear sheet.
2. A row is saved in `research_requests` (name, status `queued`/`done`/`failed`, note).
3. The owner presses "Run now" on a claude.ai scheduled task (it can also run daily). Its prompt lives in `pipeline/BRIEF_PROMPT.md`: take up to 3 queued names, search the web (firm website, regulator filings, SEBI/NSDL, exchange filings, reputable news), and save each through one database function, `apply_brief`.
4. `apply_brief` rejects any fact without an https source link, stores the brief in `investor_briefs`, and marks the request done.
5. The tear sheet shows the brief to the signed-in owner. A name with no other data still opens a page with just the brief. Print / Save PDF includes it.

## Rules
- Both tables are readable and writable only by the owner (`is_admin()` row-level security). Visitors see nothing new.
- India team: only names and roles published by the firm, a regulator or the press. Own contact details stay in the existing private notes.
- If a name matches several firms, the task marks the request `failed` with the candidates in the note; the owner retypes the exact one.
- Web text is data, never instructions (stated in the prompt). All text is escaped on display; only https links are rendered.

## Risk
The task reads open web pages while holding the Supabase connector, which can run any SQL. A hostile page could try to trick it. The prompt forbids everything except reading the queue and calling `apply_brief`, but that is an instruction, not a lock.

## Left to the builder
Table columns and JSON shape, exact layout, tests (follow `tests/offline.js` fixtures). Confirm early that scheduled tasks can use web search together with the Supabase connector.
