# Metrics

Scope: which v1 analytics survive, what each one counts, and which screen carries it.
Supersedes: the persistency, Scorecard and Activity parts of the earlier handoff rounds, and the v1 screen list as a list of metrics.

Picked by the product owner on 2026-09-17 from the full v1 list.
Screen names are the canvas artboards; screens are specified in [product.md](product.md). The decisions behind this file are in
[decisions.md](../decisions.md) under Metrics.

---

## 1. Kept

### Agent — Home, Clients and History

| Metric | Definition | Source |
|---|---|---|
| **Today's approaches** | today's approach rows, in total and under each press (plain, sell, hire, invite); no points | activities |
| **Recruits signed up** | recruits who signed up from the agent's link or QR this Manila month and have signed in; the same figure heads the agent's Recruits page | recruits |
| **Challenge line** | per running challenge the agent is in: their place and points, or with a goal, their points of it; and its end date | activities + challenge |
| **Client status** | per client, the furthest step reached — *Presented*, *Closed*, *Submitted* — or *Scheduled* with none; the Clients filter counts clients per status | activities |
| **Row's worth** | on the Clients list filtered to a running challenge: each client it pays for, with each matching row's points (*30 pts when submitted*, *10 pts per 3 when presented*) | challenge |
| **History** | per day, newest first: each event with its time, what happened and who caused it. No points and no per-day totals | activities |

Outside a challenge nothing is scored: no points figure, no daily point target, no KPI %. v1's
150/day target and the unit rate card are gone (decisions.md, Points & ranking, 2026-09-21).

### Challenge — agent Home, the challenge page

| Metric | Definition | Source |
|---|---|---|
| **Row points** | per member per row: the matching count over the window, paid per *for every N* with the remainder carried across days, cut to the daily cap, then to the whole-challenge cap ([domain.md](domain.md) §4) | activities + NAP + recruits + challenge |
| **Member points** | the member's row points summed | activities + challenge |
| **Each against the goal** | on a goal: every member's own points, marked met or short | activities + challenge |
| **Places** | members ranked on points; level members share a place and the next is skipped; crowns on places 1–3, never on 0 | activities + challenge |
| **By activity** | per row: its count and points, summed over members; a count includes what a cap discarded | activities + challenge |
| **Clients matching** | UM only, per client-condition row: the unit's clients matching it today, how many agents hold them, and their occupations with counts. Never an alias | clients + challenge |

### Production — agent

| Metric | Definition | Source |
|---|---|---|
| **Sales vs monthly target** | agent's issued API this month ÷ per-agent monthly target (₱100,000 default, UM-editable); issued case count beside it | NAP |
| **Production ranking** | the whole unit ranked on issued API for the month; issued cases beside it; crowns on places 1–3 | NAP |
| **Top-3 crown** | the three highest issued-API agents over the last 12 months, told apart: gold, silver, bronze. Ties share a place and the next is skipped | NAP |

The whole unit ranked is the Leaderboard on the agent's Production screen (decisions.md, Points & ranking, 2026-09-21); each rank shows distance to the next place. No points ranking.

### Activity — UM Home

| Metric | Definition | Source |
|---|---|---|
| **Sales funnel** | five cards over the page's span: approached, presented, closed, submitted from activities, issued from NAP; each with its share of the step before, none after a 0 | activities + NAP |
| **Agent table** | every agent in force, plus anyone who logged while in force inside the span: the four logged steps over the span, and a unit row. Ranked on activities logged over the span — own rows plus helper credit, unit events excluded; crowns on places 1–3, never on 0 | activities |
| **Cold or warm** | per warmth, the clients who entered the funnel and how many reached *Closed*: the close rate. Clients with no warmth are counted apart | clients + activities |
| **By occupation** | clients who entered the funnel, per occupation word, with how many closed; the unrecorded last. Never an alias | clients + activities |
| **Agent detail month** | on the UM's page for one agent: the four logged steps this month, matching UM Home's figures for that agent | activities |

The span is life to date (the unit's first logged day to today), or a picked running challenge's
window over the whole unit. Scheduling moves none of these: a client with a booking and no step is
in neither client card.

### Recruitment — UM Home

| Metric | Definition | Source |
|---|---|---|
| **Recruitment funnel** | the eight groups for a Manila month: *Career preview* = recruits who attended one that month (a UM-ticked session always, a table top once the recruit has signed in); *Application* through *ROP 1* = recruits who cleared the group that month (every item their route owes in it done, the last that month); *Coding* = recruits whose date appointed falls in the month. Each bar carries its share of the group before, none where that group counted nothing. Past career preview, signed-in recruits only; no recruit named | recruits + Agent List |
| **Analytics lines** | read beside the eight and derivable inside them: E-Licensing applicants (*E-Licensing detail form*), TIN & SSS (both proofs), paid and registered examinees (*Exam fee*, *Registered for the exam*), paid and attended MTM, ROP 1 registrants (*ILT 1*) — recruits with that item done in the month. Not drawn | recruits |

### Production — UM

| Metric | Definition | Source |
|---|---|---|
| **Total API** | issued API, for the period chosen on the toggle (month to date or year to date) | NAP |
| **Total cases** | case credit, for the period chosen on the toggle (month to date or year to date) | NAP |
| **Active agents** | agents with ≥ ₱36,000 issued API over the last 12 months (placeholder). Partial until twelve months of data exist: labelled *since January* | NAP |
| **Average API** | total issued API ÷ active agents | NAP |
| **Persistency rate** | unit rate, from the admin's monthly entry (§2) | admin-entered |
| **Team target + achievement %** | team monthly target (₱600,000 default, editable) and issued API ÷ target; the same headline, month to date, closes UM Home | NAP + setting |
| **Issued cases** | the same figure as Total cases: case credit for the period. There is no separate policy count | NAP |
| **Monthly API chart** | Jan–Dec lines: last year · target · this year. Months before the first pull's 12-month window render as gaps, not zeros | NAP |
| **Product mix** | issued API by product display name, largest few plus *Everything else* | NAP + Plans ([import.md](import.md#product-vocabularies)) |
| **Agent API share** | each agent's share of the period's issued API, drawn as a share bar in the production-by-agent table | NAP |
| **Agent case share** | same, for case credit | NAP |
| **Rookie vs experienced** | share of the period's issued API from rookies vs everyone else | NAP + Agent List |

**Rookie** = an agent within **6 months of Date Appointed**. Tenure is derived, never stored
([import.md](import.md)).

### Team — tree, table, agent detail

| Metric | Definition | Source |
|---|---|---|
| **Subteam API (12 mo)** | on agent detail, not the tree: own plus full downline's issued API, last 12 months | NAP + tree |
| **Downline count** | people under the agent, direct and indirect | tree |
| **Promotion progress** | four bars, last 12 months incl. full downline: Subteam production vs ₱2,000,000 · Personal production vs ₱750,000 · Avg monthly active agents vs 3 · **Personal persistency vs 80%**. Partial until twelve months of data exist: labelled *since January* | NAP + tree + admin-entered |

### Issued sales — UM

| Metric | Definition | Source |
|---|---|---|
| **Issued sales table** | Pru's issued totals only, a summary for the period: Agent · Plan (short name) · Cases · API, one row per agent × plan, with as-of date. Summed from NAP rows at read time. No policy numbers shown, no issue date, no client names (import §Minimum data) | NAP |

---

## 2. Persistency is typed in, monthly, per agent

Reverses the earlier rule of no persistency at all.

- **The admin enters each agent's persistency rate once a month**, copied from Pru's own statement,
  on the Update screen beside the weekly import.
- It is labelled **from Pru, entered by admin** everywhere it shows. It is never computed and never
  typed by the agent.
- It feeds two places: the unit rate on the UM's Production and the fourth promotion bar. The promotion card
  shows **four gates**.
- An agent with no entry for the month shows *not entered*, not 0% and not last month's value.
- The entry screen lists every agent in force over the month, **inactive agents included**: Pru still
  sends their rates. The unit rate itself reads only agents still counted active (§ decisions, Team &
  leader: an inactive agent leaves denominators from the day the tag is set).

This is the one named exception to [import.md](import.md)'s rule that data absent from the two imported PRISM reports
may not appear in the UI. It enters as a hand-typed carrier figure, and the label says so.

## 3. Activity is the record

- Each activity is one row: what happened, its Manila day, the agent it belongs to, and who recorded it. Every activity metric counts current rows over its window — the agent's own, plus the rows crediting them as helper — and a conversion divides two steps over the same window.
- A helper's credit counts among their activities and in no funnel column of theirs. A unit event counts in History and in a challenge row that pays for it, and in no funnel figure or rank.
- Scheduling an appointment is no activity and moves no figure.
- A client's path ends at *Submitted*. Every sales figure (API, cases, by plan) comes from Pru's NAP rows; sales compare issued against the UM's target. *Issued* on UM Home's funnel is NAP's, never a client's.
- A correction supersedes a row inside the open month (`spec/product.md` §History), and every figure reads the current view.

---

## 4. Later

- Nothing waits here: this month's recruiting (new recruits · exam fee paid · MTM fee paid) shipped
  inside the recruitment funnel (§1, Recruitment — UM Home).

## 5. Dropped

| Gone | Why |
|---|---|
| Copy summary to send to agent | the agent sees the same scorecard directly |
| Incentive statuses (Rookie Bonus · Quarterly Bonus · Contest Qualifier · Travel Incentive) and their shortfall lines | they need commission, computed from the NAP report and per-product commission rates, and publishing commission on the team view makes agents complacent |
