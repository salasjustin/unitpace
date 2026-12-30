# Build notes

Scope: implementation traps for whoever builds this, each with its failure mode.
Supersedes: the claims-and-confirmation model in this file's first version (2026-09-16), and its daily counters (replaced by the activity record on 2026-09-24; in git history).

[product.md](product.md) is the screens, [domain.md](domain.md) the model, [import.md](import.md) the
carrier boundary, [metrics.md](metrics.md) the figures; this file is the computation rules and the
things that will be got wrong.

Every trap below is stated with its **failure mode**, because a rule without a consequence gets
optimised away by the next person who reads it.

---

## 1. Provenance is the organising rule

Every field has exactly one origin, and the origin decides who may write it.

| Tier | Origin | Writable by |
|---|---|---|
| **Carrier of record** | a PRISM import | the importer only — never a user, never a form |
| **Agent-originated** | the agent | that agent |
| **Agency-originated** | the UM or admin | UM/admin |
| **Derived** | computed at read time | nobody — **must not be stored** |

**Failure mode if ignored:** a stored derived figure drifts from its inputs, two screens disagree,
and there is no way to tell which is right. v1 already proves the computed approach works — deleting
a ₱1M submission moved the org root, the leader's subteam figure and the team total together, and
left personal production untouched, because nothing was cached.

There is no exception. A client's Submitted move is never matched to carrier rows, so there is no
variance to store. A client's status and a challenge's standings are derived too: neither has a column.

---

## 2. Entities and keys

| Entity | Key | Tier | Notes |
|---|---|---|---|
| Agent | `agent_code` (8-digit, carrier) | carrier | a recruit has none until coded; see below |
| NAP row | `policy_number` (+ `transaction_date` where one policy has several rows; confirm on a real export) | carrier | agent code, agent name, product code, transaction date, API, CCCredit; totals derived at read time |
| Snapshot | `(report_type, puller_code, as_of)` | carrier | immutable; the kept NAP rows for one coverage window. The raw file never leaves the browser |
| Activity | internal id | agent, or agency for a unit event | one row per thing that happened, on a Manila day; the source of every activity count and challenge score. A correction is a later row pointing back, never an update |
| Client | internal id | agent | an alias and a few details, read back only to the agent who logged it |
| Recruit | internal id | recruit + agency | a sign-in with no seat, the inviting agent's code, and the journey items done |
| Reports-to edge | `(agent, upline)` | agency | PRISM has no such column, ever |
| Persistency entry | `(agent, month)` | carrier, hand-typed | the admin's monthly entry from Pru's statement |
| Target | `(kind, effective_month)` | agency | applies from its month on; past months keep theirs |

Full list in [domain.md](domain.md).

**Names are display, never identity.** A unit's roster can easily contain duplicate agent rows under
the same name (for example, two rows for `SANTOS, MARIA CLARA` under codes `70100021` and
`70100022`). Keying on `agent_code` retires that bug.

### A recruit is not an agent yet

A recruit is not an agent: they sit in their own table, with a sign-in but no seat and no agent row,
until PRISM codes them. Their own agent code is typed by the admin before the Agent List import
carries it, so a recruit's code may name no `agent` row yet, and *date coded* reads nothing until one
appears. Anything that joins a recruit to `agent` must tolerate the row being absent rather than
treating it as a data error.

---

## 3. Derived — compute, never store

- Tenure (`Rookie` / `1 Year` / `4 Year`) — from `Date Appointed` and today
- Subteam production — walk the recruiter tree at read time
- Downline count — same
- Activity counts for a window: the current activity rows in it, the agent's own plus those crediting them as helper
- A client's status: the furthest step of their current moves, or *Scheduled* with none
- Points, only inside a challenge: each row scored over the window's activities with its dials, per member, from the row's current values; member and team points and places from those
- A recruit's current group and the day each group cleared; *date coded*, read from the Agent List through the recruit's code
- Conversion ratios and funnel shape: ratios of counts over the same period
- Active-agent status (≥ ₱36,000 issued API over 12 months; placeholder), rookie status (6 months from Date Appointed)
- Leader status and scope (anyone with people under them)
- Every rank position

**Persistency is not on this list.** No in-scope report lets it be computed. It is a stored,
hand-typed carrier figure: the admin's monthly entry per agent, labelled *from Pru, entered by admin*.
A missing month renders *not entered* — **never 0% and never last month's value.**

---

## 4. The importer, in order

```
1.  read header        report_type, coverage_from, coverage_to, puller_code, branch   (browser)
2.  stamp as_of        the header range's END date (both NAP and AGENT LIST.xlsx carry it);
                       the filename stamp (MIS<Report>_<code>_<yyyymmdd>) is a fallback only
3.  attribute rows     NAP: from the Agent Code column on every row; AG: lines are
                       presentation only and ignored; one file holds several agents   (browser)
4.  keep NAP columns    policy number, agent code + name, product code, transaction date,
                       API, CCCredit; drop every other column (client name, premium detail)  (browser)
5.  store snapshot     immutable; only the kept columns arrive
6.  reconcile window   refuse if as_of is older than the newest stored NAP pull of the same
                       coverage year (header range start year); earlier years never refused; for the agent
                       codes in the file only, match rows on policy_number (+ transaction_date)
                       dated inside the OPEN months of coverage_from..coverage_to
                       (a month stays open until the end of the following month):
                       new -> insert, changed -> update, missing from file -> delete;
                       closed month an earlier snapshot covered with this agent code (no rows
                       counts) and file differs -> warning naming the policy numbers, no change;
                       closed month no earlier snapshot covered with this agent code (in = active seat
                       in the app at the pull date, sales or not) -> insert,
                       no warning
7.  flag unknowns      agent codes no Team agent has, product codes no Plan claims; shown on Update only
```

### Step 2: `as_of` is the header's end date, not the filename

The header date range is the report's *coverage window* and runs from January 1 to the pull date. In
the pull of 16 Sep 2026 the NAP header read `January 01, 2026 to September 16, 2026` while the filename
stamp read `20260915`: the stamp is a day behind. The pull date is the header's end date; the filename
stamp is a fallback only. `AGENT LIST.xlsx` carries the same range line in its header rows.
**Failure mode if the filename stamp is used:** every pull is dated a day early, and the older-file
refusal compares the wrong dates.

### Step 3: attribution is on the row

NAP fills `Agent Code` on every row, and one file holds several agents (three in the sample) even though
the filename carries one agent code. **Failure mode if attribution is read from the filename or the
account holder:** every row lands on the puller.

### Step 6: pulls are CUMULATIVE, so an upload reconciles its open months row by row

This is the one that will bite hardest. Every weekly NAP pull re-delivers January 1 to the pull date.
For the agent codes in the file, an upload matches rows on policy number (plus transaction date where
one policy has several rows) inside the open months of its coverage window, in one transaction: new
rows add, changed rows update, rows missing from the file are removed.

**Failure mode: an importer that appends instead of matching multiplies the unit's production by the
number of weeks elapsed since January.** It will look plausible in week one and be 30× wrong by August.
**Failure mode if missing rows are kept:** a reversed policy keeps counting as production.
**Failure mode if the match key is policy number alone and one policy has several rows:** the second
row overwrites the first and production drops.

**Closed months stay frozen.** A month's Pru totals close at the end of the following month
(August takes changes until September 30), because Pru's late issuance and reversals land weeks after
the transaction date. Agent activity keeps its own rule and closes at month end. **Failure mode if Pru
totals close at month end like activity:** every late issuance and reversal becomes a warning and never
counts. If an earlier snapshot already covered a closed month with an agent code in it and the file's rows
differ (added, changed or missing), the import screen warns, naming the month and the policy numbers
that differ; nothing changes. **Failure mode if replaced:**
a reported month moves after it was closed. A closed month that **no** earlier snapshot covered with that agent
code in it takes the file's rows for that agent, with no warning. An agent counts as in a file
when they hold an active seat in the app at the file's pull date (appointment on or before it, no termination before it, taking dates from the latest AGENT LIST row for that code when one exists, otherwise the seat's own appointment and departure dates), sales or not. A covered month with no rows
counts as covered. **Failure mode if the test is "no stored rows":** a late credit to a month where the
agent sold nothing fills silently, and a closed month moves. **Failure mode if it warns instead:** a
new team's first-run upload of last year stores nothing, this year's stores only the last two months, and a newly seen agent code has
no history.

**Reconciliation is scoped to the agent codes in the file.** An agent absent from the file keeps their
stored rows. **Failure mode if the whole window is replaced:** a pull under a narrower login (the
admin's own code covers only her recruits) wipes everyone else's production for the year.

**An older pull of the same coverage year is refused.** A file whose pull date is older than the newest
stored NAP pull of the same coverage year (the year of the header range's start) is refused, with a message naming both dates. A file for an
earlier year is never refused for being older: all its months are closed, so the closed-month rules
decide. **Failure mode if the refusal ignores the year:** last year's full-year file is refused whenever
this year's was uploaded first. **Failure mode if accepted:** re-uploading last month's
file removes rows that were credited since and rolls the open months back.

### Outside the window, nothing moves

Rows dated before the file's coverage window, in closed months, or for agents absent from the file are untouched, so earlier years persist from the last
upload that covered them. First run is two ordinary uploads: last year's full-year NAP (all months closed on
arrival, filled because nothing covered them) and this year's, each with its matching Agent List. A skipped week is
harmless and needs no backfill and no gap detection: the next pull covers it.

### Empty is a valid import

`NO RESULTS FOUND` means a confirmed zero, not a failure. It must be recorded as a successful import
with zero rows and must render as *"nothing to import — confirmed zero"*.

---

## 5. No reconciliation

A client's Submitted move and a carrier row are separate records and **nothing matches them.**
A client holds an alias, the carrier row a policy number and an agent code: there is nothing to join
on, and nothing should be added to make one. There is no claim, no pending state, no Issued badge and
no reconcile screen ([decisions.md](../decisions.md#import)).

- Production figures compute from NAP rows only. **A Submitted move never counts as production**,
  never moves a gate and never decides the production rank.
- Submitted carries no plan and no API. It feeds the activity counts and, inside a challenge, the rows
  that pay for it.
- A challenge's *issued* row reads NAP rows too — distinct issued policies in its window — and never a
  client.
- A carrier row with no Submitted move behind it is ordinary production. It raises nothing.

**Failure mode:** any match, even a "helpful" suggested one, brings back the queue this design removed.

## 6. The activity record and challenge scores

Every activity is one row: what happened (a sales-funnel step or a catalogue activity), its Manila
day, the agent, and who recorded it. A client's move carries the client; a helper tag sits on the row.

1. **The day is a Manila day.** An activity's date is the Manila calendar day it happened.
   **Failure mode if the server or the phone's timezone decides:** a late-night approach lands on the
   wrong day, and the open-month check refuses a day that is still open.
2. **A row is never updated or deleted.** A correction or a removal is a later row pointing back at
   the one it replaces; reads take the current view, and one row can be superseded once.
   **Failure mode if a correction updates in place:** a challenge's standings change with no record of
   why, and two corrections can fork one row into two current ones.
3. **An activity is written only inside the open month, and only by its own agent;** once a month
   closes, frozen. The write takes the agent code from the signed-in seat, never from the request, and
   refuses a unit activity. **Failure mode if the rule is only in the UI:** an agent writes a
   teammate's day or a closed month's through the API, or corrects their own row into attendance
   nobody ticked, and a challenge's standings move.
4. **Every read goes through the one window read, never around it.** A helper's credit is the
   `helped_by` on the row that tagged them, found only by reading `agent_code = x OR helped_by = x`.
   **Failure mode if a read queries `activity` by `agent_code`:** the helper's credit silently goes
   missing from their History and their challenges.
5. **Approach taps batch before they write,** and a day stops at 999 approaches. **Failure mode if
   each tap writes:** a held press spends D1's 100,000 daily writes for the whole unit.
6. **Scheduling writes no activity.** **Failure mode if it does:** an agent adds to the unit's
   figures without anything having happened.
7. **A challenge is scored on read, and the cap order is the risk.** Walk the days in order; carry the
   *for every N* remainder across days; cut each day to the daily cap and lose the excess; then cut the
   total. **Failure mode if the caps run in another order:** the row pays a figure the poster never
   meant, in silence — capping the sum before the days paid 15 where the right order pays 25. **Failure mode if the remainder resets daily:** 24
   approaches a day on a *10 per 25* row pay nothing all month.
8. **Client-history conditions read as of the challenge's start.** **Failure mode if read as of the
   scored move:** the move itself changes the client's history, and *presented, never closed* stops
   matching the moment it pays.
9. **An issued row counts distinct `IS` policies and never nets a later reversal.** Production nets
   them; the two differ on purpose. **Failure mode if "fixed" to match:** a prize already collected is
   owed back when a policy lapses months later.

Activity counts for a window are counts of current rows in it.

---

## 7. Tree walks

`subteam12`, `downline` and `inDownline` recurse. The genealogy is hand-entered.

**Guard the recursion.** One bad edge — an agent recruited by their own downline — hangs the screen.
**Failure mode:** an infinite loop in a read-time computation, on the screen the UM opens most.

Reject cycles at write time *and* bound the walk at read time. Both, not either.

### Breakaway is date-scoped, not agent-scoped

When an agent is promoted to UM, they and their tree leave — but **PRISM keeps delivering their rows
forever**, because Pru retains the hierarchy for override commission. So:

- Never delete. Every future import would resurrect the rows.
- Store `broke_away_at` and filter on it: **rows dated before the cut still count; rows dated after it
  never do.**
- Past production therefore ages out of the rolling twelve-month window naturally rather than
  vanishing on promotion day.

**Failure mode if implemented as a delete or as an agent-level exclusion:** either the rows come back
next week, or the unit's twelve-month total drops by roughly half overnight when a large leader's
subteam leaves.

---

## 8. Carrier vocabulary traps

### Two product vocabularies

NAP's `RLP` is `PAA+` in the agency's own product list. Policies Issued's Plan Code (`PLPP`) is gone
with that report. **Do not build one enum.** Each Plan maps one NAP contract type code and resolves to
the agency name for display only.

### `Mode` is moot

It meant premium frequency on Policies Issued and payment method on Anticipated Lapse; neither is
imported. If a report carrying it is ever added, parse it per report, never as a shared enum.

### API is not APE

PRISM reports **API** = modal premium × frequency (for example, policy `10000003`, modal ₱5,000.00
monthly, API ₱60,000.00, exactly ×12). v1 said **APE**, and the group definition of
APE applies a one-tenth factor to single premiums. **Identical for regular monthly business, divergent
the moment single-premium product enters the book**.

Placeholder until the first UM running the app settles whether any product is single-premium and whether PRISM's API already annualises one: API is used as PRISM reports
it, with no one-tenth factor applied. The product says API everywhere.

### `.xlsx` only

The importer takes `.xlsx` for both reports; PDF is not a supported path. In the PDFs, cell content
wraps across physical lines (a date renders as `29 APR` on one line and `2026` on the next) and column
positions are layout-derived rather than declared. Column positions and the header row are fixed against
a sample NAP `.xlsx` before the importer is coded.

---

## 9. Privacy constraints that are code, not policy

- **The PRISM export used for analysis contains real client names and addresses. It must never enter
  the repository.** Build importer fixtures from synthetic data.
- **A client is an alias and nothing that reaches the person behind it.** `client` holds exactly
  its written columns — id, the owning agent's code, alias, referrer's alias, occupation (listed or
  typed), warmth, the appointment's day, created-at — and no phone, email, address, birthday or time.
  Every activity and client endpoint input drops a client's name and contact sent beside it. The alias, the referrer's
  alias and the client id are read back to the owning agent only: no UM read carries any of the three.
  **Failure mode if a UM read carries the id:** a handle to a person reaches a seat with no use for it,
  and the alias is one join away.
- **A recruit's record is a closed list too.** `recruit` holds its sign-in (or, for an off-app recruit with none, their name alone), the inviting agent's code,
  how they joined (link, QR or added by hand), an optional Facebook profile, the sign-up day, the exam route and their own agent code;
  `recruit_item` the item, its date, a payment's receipt number and a career preview's route (session or table top); `recruit_session` its date, start time, place and meeting link. No birthday, phone, address, SSS,
  TIN, ID or licence number, no document or image, and no fee or amount. Their name and email stay
  on the sign-in, whose mobile and image stay empty for a recruit.
- **No proof, no waiting state and no money on a challenge.** No record, client or challenge table
  holds a photo, link, file, pending or approval column; no challenge table holds an amount owed or a
  paid flag; and no activity, variant, occupation or client carries points of its own beyond the
  catalogue's default price.
- **`src/client-privacy.test.ts` is the guard for all of the above (test 14),** and it only guards what
  it walks: it refuses a table it has never heard of, so a new table fails it until it is placed under
  a rule. It sits at `src/` root. **Failure mode if a run is scoped to the feature's directory:** the
  guard collects nothing and a schema change commits past it, as one already has.
- No carrier-supplied client names or premium detail: Policies Issued is not imported; NAP rows keep only policy number, agent code and name, product code, transaction date, API and CCCredit, and every other column (client name, sum assured, payment mode, premium per payment) is dropped in the browser, as are Agent List Birthday and Contacts (import §Minimum data). A test must prove no client name or premium column reaches the server.
- A leader's *My team* is view only and scoped to people under them. Enforce the scope and every
  mutation server-side; hiding a button is never the check.

---

## 10. Deployment per UM

One open-source codebase (MIT), many single-unit deployments. Each UM deploys from this repository
(or a fork/copy of it) onto their own Cloudflare account, D1 database, R2 bucket, and domain. There
is no tenant id and no team slug.

- **An update is pull/sync then redeploy.** Every schema change must migrate a database that is not
  shared with any other unit. **Failure mode if a migration assumes one database:** it runs on test
  data and fails on a live unit's database.
- **Nothing is configured by team slug.** Unit name (`VITE_UNIT_NAME`), logo (`packages/brand/icons/`),
  sign-in email sender, and domain live in the deployment's own config and secrets. **Failure mode if
  code branches on a team slug:** one unit's deployment shows another unit's branding.
- **Backups:** D1 Time Travel restores 7 days on the free plan; backups past 7 days need a scheduled
  export.
- **Stack:** Cloudflare Workers free plan (one account per UM), TanStack Start in SPA mode, React,
  react-hook-form + zod, D1 with Drizzle, Better Auth, Excel read in the browser, pnpm, vitest,
  Biome. **Failure mode if pages render on the server:** Worker calls blow the free plan's 10 ms CPU
  limit; that UM moves to Workers Paid (5 USD a month).
- **Sign-in apps and email:** register `https://<your-domain>/api/auth/callback/google` on your
  Google OAuth app if enabling Google sign-in. Sign-in email goes over SMTP on port 587 or 465.
  **Failure mode if SMTP uses port 25:** Workers block it and no sign-in email is sent.

---

## 11. What to test first

In this order, because each one is cheap and each one has bitten:

1. **Import the same file twice.** Production must not change. (Cumulative-pull trap.)
2. **Import week 2 after week 1.** Rows inside the window are matched on policy number, not doubled.
3. **Import this year's file (January 1 to the pull date) after last year's full-year file.** Last year's rows survive.
4. **Import `NO RESULTS FOUND`.** Succeeds, records zero, does not read as an error.
5. **Tap *Approach* twice, then *Undo* once.** The day's count is 1, written as one batch; in a challenge paying for approaches, its points follow on the next read.
6. **Approach at 23:59 and 00:01 Manila time, phone set to another timezone.** The two approaches land on the two Manila days.
7. **Add a cyclic recruiter edge.** Rejected at write; read-time walk still terminates.
8. **Break away a leader, then import.** Their rows arrive, are stored, and do not appear in unit
   totals for dates after the cut — and *do* for dates before it.
9. **Submit a client whose policy PRISM never issues.** Never counts as production; no pending state appears; the client stops at *Submitted*.
10. **A carrier row with no Submitted move.** Counts as production; raises nothing.
11. **Correct yesterday's activity as the agent, then a closed month's, then another agent's, then a unit event on the agent's own day.** Yesterday's is superseded and the original row stays; the closed month is refused; another agent's can't be named — the write reads the code off the seat; the unit event is refused. The UM has no correction.
12. **Leave a month's persistency blank.** Renders *not entered*, not 0% and not last month.
13. **Upload an NAP file and inspect the request.** Only policy number, agent code, agent name, product code, transaction date, API and CCCredit arrive; no client name, sum assured, payment mode, premium per payment or other column reaches the server.
14. **Run `src/client-privacy.test.ts` over the whole schema.** It walks every table `schema.ts` declares and fails on one it has never heard of. It holds `client` to its closed column list (id, agent code, alias, referrer alias, occupation id, occupation typed, warmth, scheduled on, created at), and `recruit`, `recruit_item` and the journey's two tables to theirs, so a column fails by existing whatever it is called; bans any recruit column matching birthday, phone, address, SSS, TIN, government ID, licence, document, file, image or fee and amount, and proves the pattern flags each; runs the name, contact and free-text rules over the record, carrier and challenge tables against written allow-lists, each list proven to name a real column; refuses proof, file and waiting-state columns, points on the record, and money on a challenge; and sends a client's name and mobile beside every activity and client endpoint input, which each must drop. Nothing accepts or stores a client's name or contact.
15. **Import a file on September 20 that changes August.** August is in its grace period: the change applies, no warning.
16. **Import a file whose rows differ for a closed month an earlier snapshot covered.** Stored rows for that month do not change; the warning names the month and the policy numbers that differ.
17. **Import a file missing an agent who has stored rows.** That agent's rows are unchanged.
18. **Import a file pulled earlier than the newest stored NAP pull of the same coverage year.** Refused; the message names both dates; nothing changes.
19. **At first run, import last year's full-year NAP and this year's into an empty team, in both orders (last year then this year; this year then last year).** Same result either way: every month of both is stored, last year's closed months included; no warnings and no refusal. Without last year's file, rolling twelve-month figures show as partial, labelled *since January*.
20. **Import a late credit to a closed month where an earlier snapshot covered the agent with no rows.** Warns, naming the month and the policy number; the month stays empty.
21. **Import a newer covering file that no longer has a policy.** In an open month the row is removed and production drops; in a closed month nothing changes and the warning names that policy number.
22. **Change a running challenge row's points.** Every member's past days rescore on the new values on the next read; nothing stored has to be rewritten.
23. **Import an empty AGENT LIST (`NO RESULTS FOUND`) with a three-agent NAP, all three agents holding seats.** All three agents' rows import; no appointment or termination date changes.
24. **Invite a seat on 1 Sep with no AGENT LIST row, then import NAP pulls dated 31 Aug and 16 Sep.** The agent counts as in the 16 Sep pull and not in the 31 Aug one.
25. **Enter an emailed sign-in code at minute 16.** Refused; *Send a new code* sends one that works.
26. **Score Running Man's approach row (10 per 25, 10 a day) against 50 approaches on one day and 24 on each of two others.** The day's cap holds at 10, the capped rows stay spent, and the two days of 24 carry into one payout.
27. **Read a client as the UM and as another agent, through every read that carries one.** No alias, referrer's alias or client id comes back.
28. **Sign in as a recruit and call every agent, UM and admin route and server function.** Each refuses; the recruit's own page loads.
