# One-pagers for every investor: design (draft for approval)

## Intent
A signed-in user finds a ready one-pager for an investor, with everything the site holds on it, without asking and waiting.

## Decided
- Deep research briefs are visible to all signed-in users. Talking points stay owner only.
- Zero extra cost.

## Approach
Extend the existing tear sheet (`site/investor-profile.js`, `/investors/<slug>`). It already merges stakes, deals, FPI, IFSCA, GLEIF, facts and the brief, and builds on open, so it is never a stale copy.
Rejected: pre-generating a stored page per investor (goes stale, needs a build job, adds nothing); deep research for every name (thousands of names, does not fit the Pro limit).

## Work, in order (each step ships alone)
1. **Briefs for all signed-in users.** New database function returning the brief for one investor (by holder key or slug) to any signed-in user, without `talking_points`, requester ids or emails. `ictBrief.load` uses it for members. Signed-out visitors see none.
2. **Last updated.** A date on each section from its own source: shareholdings period end, newest deal or story, FPI register last seen, brief `researched_at`. No single page-wide date.
3. **Links.** Every investor name in lists and profiles opens its page.
4. **One-pagers list.** Search and browse, with a "Researched" badge and date.
5. **More data.** Add remaining datasets one at a time, joined only on exact key or a confirmed alias. Never a fuzzy guess.
6. **Background research.** When no user request is waiting, research up to 5 top firms a day (by listed stakes, then deal count). Refresh briefs older than 90 days. User requests always go first.

## Never on the page
Owner notes, contacts, phones, emails, custody leads, who asked for what.
No research on individuals who appear as shareholders.

## Risks
- A wrong fact from AI research reaches more people. Keep the "check the source" line and the checked marks; add a way to remove a brief.
- Background research uses the Pro limit; the daily cap is the control.

## Done when
- A second signed-in account sees a brief it never asked for, without talking points; signed out sees none.
- Each section shows a date or says it has no data.
- A sample of names from each list opens the right page.

## Left to the builder
Wording, layout of dates and badge, how "firm" is told from "individual" (if unsure, skip the name).
