# Carrier import

Scope: how PRISM data enters the product, what each report feeds, and the carrier traps.
Supersedes: the import and claim-matching parts of the earlier handoff rounds.

Written against the PRISM pull of `20260915` (17 reports, one unit manager's own account and
branch — the real code and branch name are the sample's and stay out of this repo), then checked
against the full-history `.xlsx` pull of
2026-09-18 — same code, 5 Nov 2020 to 18 Sep 2026, all three in-scope reports with rows. Column
order and the header row are confirmed against that pull; counts and code lists below are read off it.

## Scope

Two of the seventeen reports carry the product's entire carrier surface:

| Report | Cadence | Feeds |
|---|---|---|
| `NAP REPORT` | weekly | production of record: one row per policy credit, with API and case credit |
| `AGENT LIST` | weekly, with NAP | appointment and termination dates; the roster itself lives in the app. It returns rows only when the window reaches back to the unit's start — the same code over 1 Jan to 18 Sep 2026 returns nobody, over 5 Nov 2020 to 18 Sep 2026 returns 24 |
| `POLICIES ISSUED REPORT` | with NAP (2026-09-18) | sum assured and modal premium per policy number, and a cross-check naming policies it lists that NAP has not reported yet. Never a source of production |

**Weekly, confirmed with unit admins.** Two consequences that are easy to get wrong:

1. **Every pull is cumulative, over a window the puller chooses.** Both dates are set by hand in
   PRISM and neither is anchored to January 1: the pull of 18 Sep 2026 was taken over 5 Nov 2020 to
   18 Sep 2026 and returned 5.7 years in one file, while an earlier attempt the same morning came
   back as 1 May to 1 Jun. So the window is read from the header, never assumed, and a file re-delivers
   whatever it spans. An NAP upload **matches rows on policy number + transaction date** inside the **open months** of that
   file's coverage window (from its header date range), for the agent codes present in the file: new
   rows add, changed rows update, and rows missing from the newer file that covers their date are
   removed. A month's Pru totals stay open until the end of the
   following month (August takes changes until September 30, then freezes), because Pru's late
   issuance and reversals land weeks after the transaction date. Closed months stay frozen: if
   an earlier snapshot already covered a closed month with an agent code in it and the file's rows
   differ (added, changed or missing), the import screen warns, naming the month and the policy numbers
   that differ, and nothing changes. A month covered with no rows for that agent counts as covered, so
   a late credit to it warns. An agent counts as in a file when they hold an active seat in the app at
   the file's pull date (appointment on or before it, no termination before it, taking dates from the
   latest AGENT LIST row for that code when one exists, otherwise the seat's own
   appointment and departure dates), sales or not. A closed month that no earlier snapshot covered with that agent code in
   it takes the file's rows for that agent, with no warning, so a new team's first-run uploads of last
   year and this year, and a newly seen agent code, fill in. An agent absent from the file keeps their stored rows. A file
   whose pull date is older than the newest stored NAP pull of the same coverage year (the year of the header range's start) is
   refused, with a message naming both dates. A file for an earlier year is never refused for being
   older: all its months are closed, so the closed-month rules decide, and first-run upload order does
   not matter. An importer that appends what it reads will multiply the unit's production by the
   number of weeks since January.
2. **A skipped week is harmless.** The next pull covers the missed week too. Rows dated before a
   file's coverage window are untouched, so earlier years persist from the last upload that covered
   them. Nothing needs backfilling and no gap needs detecting.

**The other fifteen are out of scope, and that is now a decision rather than a pending question.**
The reduced export (2026-09-16) contains NAP, Policies Issued and Agent List; Policies Issued was
dropped on 2026-09-17. The rule that follows is strict and is the reason this section is short:

> **Data that does not appear in these two reports does not appear in the UI, and no rule may
> depend on it.**

That is not a deferral. A screen built on a report nobody pulls renders an empty state forever, and a
gate computed from data nobody supplies is a number someone will eventually type by hand — which is
the failure this whole import exists to remove. What the reduction costs is set out in
[What PRISM never supplies](#what-prism-never-supplies); the largest single casualty is the
**Anticipated Lapse** report, and with it the lapse worklist and any computed persistency rate
(persistency is typed in by the admin instead, [metrics.md](metrics.md) §2).

Nothing here forecloses adding a report later — every one shares the same header block and `AG:`
grouping — but nothing may be designed in anticipation of one.

**Pulls run under the UM's own PRISM login.** Scope of any import is therefore that login's
hierarchy. Taken over the full history that is **24 agents on Agent List and 25 producing codes on
NAP** — and the two sets barely agree: 14 producing codes have no Agent List row (the puller's own
code among them) and 13 listed agents never sold. Neither report is the roster on its own, which is
why the roster lives in the app and these two only supply dates and production against a code.

**Excel only.** The admin can export both NAP and AGENT LIST as `.xlsx`, and the importer takes
`.xlsx` only. PDF is not a supported path: PDFs wrap cell content across physical lines (a date renders
as `29 APR` on one line and `2026` on the next) and column positions are layout-derived rather than
declared.

---

## Minimum data (Pru exposure)

Decided 2026-09-17 to reduce exposure to Pru: the app keeps only what a screen or rule uses. Policy
numbers are kept again (2026-09-17) because each unit's data lives in the UM's own account; client
detail stays out, and of premium detail only Policies Issued's sum assured and modal premium come in
(2026-09-18). Parsing happens **in the browser at upload**; only what is kept is sent, so a
dropped column never reaches the server or a snapshot.

| | What |
|---|---|
| **Kept** | NAP rows: policy number, agent code, agent name, product code (Contract Type Code), transaction date, account type, API, CCCredit. Agent List: agent name, agent code, date appointed, date terminated. Policies Issued: sum assured and modal premium, joined to a NAP row on policy number |
| **Kept once, not per row** | the distinct `Contract Type Code` → `Type Desc` pairs in the file, which seed the Plans catalogue (§Product vocabularies). Resolved 2026-09-19: the row above drops Type Desc and §Product vocabularies seeds Plans from it, which cannot both hold. A carrier's own product name exposes nobody, and the alternative is the UM typing eleven names by hand to make her own import legible — so it is kept, as a list of eleven pairs rather than a column repeated down 158 rows |
| **Read in the browser, never sent** | Policies Issued policy numbers and first issue dates, compared against the NAP file in the same upload to warn about policies NAP has not reported yet (§Cross-check on NAP) |
| **Dropped in the browser** | every other NAP column (and any client name or payment mode column); every other Policies Issued column, its Client Name first; Agent List birthday and contacts |

The raw file never leaves the browser.

**No Pru-supplied data identifies a client.** The clients an agent keeps are their own aliases, logged in the app and never joined to an import row ([product.md](product.md) §3). The app never logs into PRISM and stores no PRISM credentials; files are uploaded by hand.

---

## Report schemas

Every report opens with the same five-line header, which the importer reads and stores rather
than skipping: report title, date range (`January 01, 2026 to September 16, 2026`), `Agent Code`,
`Agent Name`, `Branch`. The date range is the snapshot's coverage window and matters for freezing past months. Its
end date is the pull date (checked against the pull of 16 Sep 2026: see
[The date range is the pull date](#the-date-range-is-the-pull-date)).

Rows are grouped under `AG: <code> - <name>` blocks, one per agent in the puller's hierarchy. On NAP
the `Agent Code` column is filled on every row, so the `AG:` lines are presentation only and the
importer ignores them. **One file can hold several agents** (three in the sample: the account holder
plus others), so a file is team-scoped even though its filename carries one agent code.

#### What the sheet holds, as against what it displays

Read off the three `.xlsx` files of the 2026-09-18 pull, through `read-excel-file` (§The reader).
The field tables below give each value as PRISM *renders* it; the cell holds something else, and a
parser written from the rendering alone is wrong in four ways.

**The row numbers are not the ones the header block suggests.** All three reports share one layout,
and two of its rows are empty:

| Row | Holds |
|---|---|
| 1 | report title |
| 2 | the coverage window — `November 5, 2020 to September 18, 2026` |
| 3 | *(empty)* |
| 4–6 | `Agent Code:` · `Agent Name:` · `Branch:`, each a label in column A and its value in column B |
| 7 | *(empty)* |
| 8 | the column headers |
| 9… | the data |

Past the data come two more empty rows and a `Note:` footer carrying PRISM's copyright line, in
column A with its text in column B. So **neither end of the data is found by counting** — a reader
that takes row 6 as the column headers, or the sheet's own row count as the last row, is reading the
blanks. Find the header row by **the whole set** of headings a report writes — NAP and Policies
Issued both spell their first one `AG`, so the first heading alone cannot tell the two apart, and
telling them apart is exactly what naming the wrong file requires. No report's set is a subset of
another's, and matching a superset leaves room for a column PRISM adds later. Then stop at the first
row whose Policy Number (Agent Code, on Agent List) is empty. Against the 2026-09-18 pull that is 158
NAP rows, 28 Policies Issued and 24 Agent List, which is what the counts throughout this document mean.

The other three:

- **`AG:` is a column, not a row.** Column A of every data row repeats `AG: <code> - <name>`; the
  documented columns start at B. There are no group-header rows to skip.
- **Dates are Excel serials**, not the text `29 APR 2026`. The reader converts them, to **midnight
  UTC** on the right day — so the `yyyy-mm-dd` the app stores is formatted from the date's UTC parts.
  Read in local parts it slips a day for any admin west of Greenwich, which is the whole Americas.
- **The disclaimer is a row.** It reaches the parser as data unless the stop rule above ends the read
  before it.

Amounts arrive as numbers (`12000`), not the formatted `60,000.00` of the rendering, and the reader
trims the fixed-width padding Policies Issued writes into its text cells (`PHP `,
`MONTHLY             `). The coverage line differs between reports in zero-padding alone — NAP writes
`November 5, 2020`, Agent List `November 05, 2020` — so it is parsed, never string-matched.

#### The reader

`read-excel-file`, which parses `.xlsx` in the browser and was checked against all three files of
the 2026-09-18 pull: it finds the sheet without being told its name, hands back the serial dates as
`Date`s, leaves the amounts as numbers, and trims the padding.

Two things about it that cost an hour to find, so they are written here rather than rediscovered:
**the rows come from the named `readSheet`, imported from `read-excel-file/browser`.** There is no
root export in 9.x, and the default export returns a list of sheets rather than a sheet's rows. And
**its own types are wrong about dates** — the shipped `CellValue` names the `Date` constructor where
it means an instance — which is the one cast in the reader, at the library boundary.

The footer label is `Note:` on NAP and Policies Issued and `Note` on Agent List. Nothing depends on
it, because the blank rows above it stop the read first; it is recorded so the discrepancy doesn't
read as a bug later.

Rejected: **`xlsx` (SheetJS)**, whose npm copy has been frozen at `0.18.5` with known advisories since
the project moved distribution to its own CDN, which a pnpm workspace can only follow by pinning a
URL; and **`exceljs`**, which is built to *write* workbooks from Node and carries that weight into a
bundle that has to reach a phone. Neither offers anything these three flat sheets need.

### NAP REPORT

Columns in this order, as read from the pull of 16 Sep 2026. No
client name column.

| Field | Sample | Notes |
|---|---|---|
| Policy Number | `10000001` | 8-digit. Kept; **not unique on its own**: one policy carries a row per transaction, up to three in a multi-year pull. The row match key is policy number + transaction date, which is unique across all rows |
| Account Type | `IS` `LA` `CF` `RE` `EN` | the transaction: issued, lapsed, cancelled, reinstated, endorsed. Kept, so a reversal can be told from a sale on *What changed* and a fallen month can be explained. See [NAP is a ledger](#nap-is-a-ledger) |
| Contract Type Code | `RLP`, `C20` | carrier product code, the one Plans maps; kept. See [Product vocabularies](#product-vocabularies) |
| Type Desc | `PRULINK ASSURANCE ACCOUNT PLUS` | long product name. Not kept per row; the file's distinct code-to-name pairs are kept once, to seed Plans (§Minimum data) |
| Transaction Date | `29 APR 2026` | the credit date; kept, and the only production date the product uses. A reversal carries the date it happened, not the sale's: for example, policy `10000002` issued 22 Aug 2024 and lapsed 22 Nov 2024 puts the minus in November |
| Temp Receipt Date | `29 APR 2026` | can precede transaction date: for example, policy `10000003` receipted `07 JUN 2026` and transacted `26 JUN 2026`, weeks apart. This is why months are keyed on Transaction Date, never on receipt date. Dropped in the browser |
| Agent Code | `70100001` | on every row; attribution is read from this column, not the `AG:` lines; kept |
| Agent Name | `SURNAME, GIVEN NAMES` | kept for display |
| SUCode | `00999` | sales unit; dropped in the browser |
| Branch Name | `SAMPLE LIFE AGENCY` | dropped in the browser |
| **API** | `60,000.00` | annualised premium income, peso; kept |
| **CCCredit** | `1` | case credit, the carrier's own case count; `1`, `0` or `-1`; kept |

A multi-year PRISM export holds rows across many policies, agent codes, and months. The browser
sends each row's kept columns only; totals are derived at read time.

#### NAP is a ledger

A NAP row is a transaction, not a policy. A sale issues (`IS`, plus API, one case) and anything that
undoes it comes back as its own later row with the sign flipped — `LA` lapse and `CF` cancellation are
negative, `RE` reinstatement positive again, `EN` endorsement adjusts the premium either way and
usually credits no case. In the full pull: 147 `IS`, 4 `LA`, 1 `CF`, 1 `RE`, 5 `EN`; six rows carry
negative API.

Summing the kept API and CCCredit over a window therefore nets reversals out with no rule of our own,
which is what [domain.md](domain.md) §Production already says to do. Two consequences the product
must live with: a month's production can fall after the fact when a policy lapses months later, and a
figure summed over a window that excludes the original sale but includes its lapse goes negative.

### POLICIES ISSUED REPORT (two columns + the NAP cross-check)

Imported since 2026-09-18 for Sum Assured and Modal Premium only, matched to a NAP row on policy
number, and since 2026-09-18 read a second time as a **cross-check on NAP** (below). Every other
column is dropped in the browser, Client Name first. The table below is the whole file as pulled;
the Notes say which two survive.

**It covers a minority of the book.** Over the same 5.7-year window NAP returns 149 policies and
Policies Issued returns 28 — every one of them a NAP policy, but 121 NAP policies have no row here.
Sum assured and modal premium are therefore *absent by default*, not present by default: a screen
showing either renders a blank, never a zero, and never a total that reads as the whole book.

| Field | Sample | Notes |
|---|---|---|
| Policy Number | `10000001` | same value as on NAP; the match key, not stored again |
| Plan Code | `PLPP`, `CA20`, `YPPT` | a different vocabulary from NAP's Contract Type Code; dropped |
| Currency | `PHP` | dropped |
| Client Name | `DELA CRUZ, JUAN SANTOS` | dropped in the browser, never sent |
| First Issue Date | `29 APR 2026` | the same day as the policy's NAP transaction date on all 28 shared policies in the 2026-09-18 pull. Read in the browser for the cross-check's warning line; not stored |
| Mode | `MONTHLY`, `QUARTERLY` | premium frequency; dropped |
| Modal Premium | `5,000.00` | **kept** |
| Sum Assured | `600,000.00` | **kept** |
| API | `60,000.00` | modal premium × frequency |

Twenty-eight rows in the 5.7-year pull, every one of them a policy NAP also reports, seen from the
issuance side. No agent code column: attribution is in the `AG:` block header only, which is why this
report can never attribute production on its own.

#### Cross-check on NAP

Agents report that NAP sometimes lags what they know they have sold. The two reports were compared on
the pull of 2026-09-18 and **no lag was visible**: Policies Issued held no policy NAP was missing,
both stopped at the same date (11 Sep, seven days before the pull), and the 28 shared policies carried
the same date in both files. That rules out Policies Issued being *ahead* of NAP in this pull; it
cannot rule out both trailing reality, which no comparison of two files can test.

So the report is kept as a standing detector. At upload, **in the browser, with both files in hand**,
the importer compares the policy numbers and reports any that Policies Issued lists and NAP does not:

> Policies Issued lists 2 policies NAP has not reported yet: `10000015` (6 Sep), `10000018` (6 Sep).
> They are not counted. Next week's NAP should carry them.

**A policy found this way is never turned into production.** It is named and nothing else. Four things
it lacks make an invented row worse than a missing one:

- **No case credit column**, so its case count would have to be assumed. Half the product's figures
  count cases.
- **A different product vocabulary** (`PLPP` for `RLP`): three of the eleven NAP codes have a known
  Policies Issued equivalent, so the rest would be guessed.
- **No reversals, ever.** A row sourced here could never lapse, and would outlive the policy.
- **A quarter of the unit.** It covered 4 agent codes against NAP's 25 in the 2026-09-18 pull.

Production therefore stays sourced from NAP alone, which is what keeps every figure reconcilable
against Pru's own report ([decisions.md](../decisions.md#import), 2026-09-18). The warning is shown at
import time and not stored: both files are in the browser together, so the comparison needs no server
round trip and no new column leaves the machine.

If the warning fires week after week for the same policies, NAP is genuinely behind and the finding
belongs with Pru, not in the app.

### AGENT LIST (xlsx)

`Agent Name` · `Agent Code` · `Birthday` · `Date Appointed` · `Date Terminated` · `Contacts`

`Birthday` and `Contacts` are **dropped at upload**.

The header rows above the column headers carry the same date-range line as NAP (`January 01, 2026 to
September 16, 2026`), so the file has an in-file date.

Empty in the pull of 16 Sep 2026 and in two re-pulls on 18 Sep (`NO RESULTS FOUND`), while NAP in the
same pulls held rows — **the window was the cause, not the account**: the first date has to reach back
past the earliest appointment or the report returns nobody at all, and it gives no hint that it is
the dates. Over 5 Nov 2020 to 18 Sep 2026 the same code returns 24 agents, 12 of them terminated,
appointments from Sep 2021 to Oct 2025. The roster still does not depend on it: the team is the app's
seats, and AGENT LIST only enriches dates when it has rows. **No recruiter column** — see [What PRISM never supplies](#what-prism-never-supplies).

---

## Identity and keys

Joining agents by name breaks whenever two rows share one name (for example, two rows for
`SANTOS, MARIA CLARA` under codes `70100021` and `70100022`). PRISM hands over real keys and that
bug retires.

| Entity | Key | Source |
|---|---|---|
| NAP row | `(policy_number, transaction_date)` — one policy carries a row per transaction | carrier; totals are derived at read time |
| Agent | `agent_code` | carrier, 8-digit, issued at appointment |
| Snapshot | `(report_type, puller_code, coverage_to)` | one upload; for NAP, the kept rows for its coverage window |

Names are display, never identity. An agent with no code is a pre-code recruit and lives only in
the agency's own pipeline until PRISM issues one.

---

## Ingest is an event, not a sync

Each file lands as an immutable **snapshot**:

```
snapshot
  id
  report_type        NAP | AGENT_LIST | POLICIES_ISSUED
  puller_code        the PRISM login the export ran under
  puller_name
  branch
  coverage_from      from the report header's date range
  coverage_to        also the pull date — see §The date range is the pull date
  imported_by        the app user who uploaded it
  imported_at
```

There is no separate `as_of` column: the pull date *is* the coverage window's end date, so
`coverage_to` already holds it. Nor is the kept row data a column of the snapshot — the kept columns
are rows of their own tables, each pointing back here; the raw file never leaves the browser.

Every carrier-sourced row carries `snapshot_id`, and therefore a pull date. Three consequences
fall out of this and each one solves a problem the current design has:

1. **Past reports freeze by construction**, after a one-month grace period: a month's Pru
   totals take changes until the end of the following month, then freeze. A February report renders
   from the snapshots whose coverage includes February. It does not change when the roster changes.
2. **An NAP upload changes rows only in the open months of its coverage window, for the agents in
   the file.** Closed months, rows dated before the window, and agents absent from the file stay as
   they were; an older pull than the newest stored one of the same coverage year is refused. An agent missing from an Agent List upload is still never
   treated as terminated.
3. **Coverage is visible.** The product can state which agents the latest pull actually covered
   and which are running on stale data. This is the honest version of "source of truth" and
   should be on screen, not buried.

Re-importing the same file is idempotent, but by update rather than by replacement: the same
`(report_type, puller_code, coverage_to)` finds the existing snapshot row and updates it in place,
keeping its id. It is not deleted and rewritten — the carrier rows point at that id with no delete
rule, and D1 enforces every foreign key on every query with no way to turn them off, so an id that
moved would have to drag every row pointing at it along or fail.

---

## Reconciliation

There is none. Production comes only from Pru; an agent's Submitted counts are never matched to
carrier rows, and there is no claim, pending state, Issued badge or reconcile screen ([decisions.md](../decisions.md#import)).

The Policies Issued cross-check (§Cross-check on NAP) is not an exception: it compares two carrier
files to each other at upload and names a gap, never matching anything an agent typed and never
changing a figure.

## Applying each report

### NAP

NAP carries agent attribution per row and `CCCredit`, the carrier's own case count. It is the
production source of record and the only production source. Every production date is the NAP
transaction date; there is no issue date anywhere.

The browser parses NAP and sends each row's kept columns only. For the agent codes in the file, the
server matches rows on policy number (plus transaction date where one policy has several rows) inside
the open months of the file's coverage window: new rows add, changed rows update, rows missing from
the file are removed. In a closed month, an agent an earlier snapshot already covered keeps their rows,
empty months included (a difference raises a warning naming the policy numbers); an agent no earlier
snapshot covered for that month takes the file's rows, with no warning. *What changed* may list the
policy numbers added, changed and removed. The Issued sales table is a summary derived from these rows
for the period: Agent · Plan · Cases · API, one row per agent × plan, with as-of date.

An import raises four messages and no others, all on Update only; no other screen shows an import
warning:

- an agent code no agent on Team carries, with *Open Team*;
- a product code no plan claims, with *Add as plan*;
- a closed month, already covered for an agent by an earlier snapshot (zero included), whose file rows differ: a warning naming the month and the
  policy numbers that differ; nothing changes;
- a file whose pull date is older than the newest stored NAP pull of the same coverage year (the year of the header range's start): refused, naming both dates.

### Roster (Agent List)

The team roster lives in the app: seats with agent codes, created by invite. AGENT LIST only enriches
appointment and termination dates when it has rows; an empty one changes nothing. A seat with no AGENT LIST
row uses its own dates: appointment date is the date the UM or admin enters when inviting (defaults to
the invite date, editable by the UM or admin); termination date is the date the seat is marked departed
(*Close the seat*). When an AGENT LIST row later appears for that code, its dates replace the seat's. A NAP agent code the
roster has no agent row for raises the unknown-agent message; a code the UM has added off a carrier
file has an agent row and no login, and is known.

Upsert dates on `agent_code`. `Date Appointed` replaces the hand-entered `Date Coded` and derives
tenure, which should stop being a stored enum (`Rookie`, `1 Year Agent`) and become a function of
appointment date and today.

`Date Terminated`: a terminated agent stays in the tree, keeps their issued business and
their recruits' edges, and drops out of active-agent counts, targets and denominators from the
termination date forward. Historical months still count them, because they were there; in
the UM's Production they show only in year-to-date production, marked *Terminated*.

An agent in the app but absent from a covering `AGENT LIST` import is **not** terminated. They
may be pre-code, or outside the pull's scope. Absence is not an event.

### Breakaway

When an agent is promoted to Unit Manager their whole tree leaves the unit. Pru's hierarchy
does not agree: it still carries that unit beneath the original UM, because override commission is paid down
it. **Every future pull will therefore keep delivering those agents' production.**

So breakaway is an import filter, not a deletion. The agent carries a dated `broke_away_at`; on
import, any row attributed to that agent or to anyone beneath them in the tree as it stood at that
date is recognised, stored against the snapshot, and excluded from the current unit's figures.

Storing rather than discarding matters for two reasons. Re-importing an older pull must not
resurrect them, and the rule that pre-promotion production ages out of the rolling window rather than
vanishing at once *requires* those rows. A departed team's pre-promotion production stays in the
parent unit's twelve-month figures until it passes twelve months old, so the filter excludes rows
by **transaction date relative to the cut**, not by agent alone: rows dated before `broke_away_at`
still count, rows dated after it never do.

Nothing renders for a cut node or anything beneath it. This is an ingest and figures rule
only; there is no UI for it.

### Promotion

A promoted leader's instance starts from zero and imports its own PRISM exports under its own UM
login. There is no handover file and no export path to build.

Two things follow for the importer. At setup the admin imports **last year's full-year NAP**
(January 1 to December 31) and **this year's NAP** (January 1 to the pull date), each with its matching
Agent List. Both are ordinary uploads under the cumulative rules: last year's months are all closed on
arrival and fill because nothing covered them. That is what makes an empty instance immediately useful.
If PRISM cannot pull last year, rolling twelve-month figures (promotion bars, active agent) show as
partial, labelled *since January*, until twelve months accumulate. And the first-run path must tolerate an app with no
agents at all: the roster is the seats the UM or admin invites, and AGENT LIST adds dates when it has
rows. The recruiter tree is always typed by hand, because PRISM has no
recruiter column.

---

## What PRISM never supplies

This is the half that determines what the product must own.

| Missing | Consequence |
|---|---|
| **Recruiter / upline** | `AGENT LIST` has no such column, and `AG:` grouping records attribution rather than parent-child edges. The genealogy tree is agency-authored permanently. |
| Sub-team | agency-authored (e.g., `SUBTEAM A`, `DIRECT`) |
| Pre-code recruit pipeline | a recruit does not exist to PRISM until coded; the pipeline is the app's own recruit journey, joined to the import only by the agent code the admin types at *Coding* |
| The activity record | the product's whole reason to exist |
| Tenure | derivable from `Date Appointed`, should not be stored |

### And what the reduced scope gives up

The two in-scope reports describe **new business and who wrote it**. Nothing describes a policy
after it is issued. That removes a whole class of feature, and it is better to name the class than to
rediscover it one screen at a time:

| Gone with the report | What can no longer be built |
|---|---|
| `ANTICIPATED LAPSE` | the lapse worklist, lapse exposure, and any at-risk count |
| `PREMIUM DUE LIST` | payment-due chasing, including the admin checklist item that named it |
| `RELEASED POLICIES`, `UNSUCCESSFUL CC BILLING` | delivery and billing-failure follow-up |
| the seven underwriting reports | pending-case tracking; a case is submitted or issued, with nothing in between |
| *(all of the above, jointly)* | **a computed persistency rate** — no lapse, no renewal, no in-force denominator. The admin types Pru's own figure monthly instead ([metrics.md](metrics.md) §2) |

**The product therefore measures production, not conservation.** It can say what an agent wrote and
whether Pru issued it. It cannot say whether the book stayed on the books. Every promotion gate,
target and chart must be expressible in those terms or it does not ship.

---

## Known traps

### Product vocabularies

Pru's product code and the agency's shorthand differ, and Policies Issued adds a third vocabulary of
its own (`PLPP` for `RLP`, `CA20` for `C20`, `YPPT` for `YPT`) — which is why the two reports join on
policy number and never on a product code.

The eleven products in the 5.7-year pull, with the carrier's own `Type Desc` as the full name:

| NAP Contract Type Code | Full name (Type Desc) | Rows | Agency shorthand |
|---|---|---|---|
| `RLP` | PRULINK ASSURANCE ACCOUNT PLUS | 115 | `PAA+` |
| `C20` | PRUHealth Prime | 11 | `Pruhealth Prime` |
| `YPT` | PRULINK ELITE PROTECTOR 10 | 9 | — |
| `YP5` | PRULINK ELITE PROTECTOR 5 | 6 | — |
| `LPD` | PRU ADVANCE 20 | 5 | — |
| `YPF` | PRULINK ELITE PROTECTOR 15 | 5 | — |
| `LPC` | PRU ADVANCE 15 | 2 | — |
| `XLT` | PRULINK EXACT PROTECTOR 10 | 2 | — |
| `D06` | PRUDengue MedCare - 6 mos | 1 | — |
| `D12` | PRUDengue MedCare - 12 mos | 1 | — |
| `YP7` | PRULINK ELITE PROTECTOR 7 | 1 | — |

A code maps to exactly one full name across all 158 rows, so seeding Plans from a NAP pull is safe.
The shorthand column is the unit's own and only the UM can fill it.

The product owns a mapping table, the **Plans** screen: full name, short name, NAP code, type,
currency, active or retired. Each plan maps one Pru product code. Agents pick a short name from
active plans; carrier surfaces show the full name. Plans retire, never delete, because old rows
still point at them. v1's hand-managed product chip list is gone.

### `Mode` is moot

`Mode` meant premium frequency on Policies Issued and payment method on Anticipated Lapse. Neither
report is imported, so no in-scope column is called `Mode`. If a report carrying it is ever added,
parse it per report, never as a shared enum.

### API is not APE

PRISM reports `API` (annualised premium income), which is modal premium times mode frequency
(for example, policy `10000003`, modal ₱5,000.00 monthly, API ₱60,000.00, exactly twelve times). The
product says **API** throughout, matching the carrier, and the agent's own field is labelled
*Annual premium (API)*. The group definition of APE applies a one-tenth factor to single premiums. For regular monthly business the two are identical. They diverge only if single-premium
product enters the book, which is still open.

### Empty is zero

Ten of seventeen reports returned `NO RESULTS FOUND`. This means genuinely zero. An
empty report is still a valid snapshot and should be stored as one — it is evidence that nothing
happened, which is different from not having looked.

### The date range is the pull date

Reports carry a coverage window as a line under the title and, for the `MIS<Report>_<agentcode>_<yyyymmdd>`
files, a stamp in the filename. They disagree by a day: the NAP pulled with stamp `20260915` reads
`January 01, 2026 to September 16, 2026`. **The pull date is the header range's end date; the filename
stamp is only a fallback.** `AGENT LIST.xlsx` has no filename stamp but carries the same range line in
its header rows, so it has an in-file date too.

**The window is whatever the puller typed**, both ends by hand: the pull of 2026-09-18 covers
2020-11-05 to 2026-09-18, 5.7 years in one file (§Open dependencies). An earlier round of this
document assumed every window opened on January 1 and concluded that rolling twelve-month figures
needed a second, previous-year pull; they do not, and nothing shows as partial *since January* on
that account. What remains true is the reason that paragraph existed: a window can still be too
narrow to support the promotion gates, so the importer states the coverage it holds rather than
silently computing a low number off a short one.

---

## Open dependencies

**Settled**, recorded here as decisions rather than assumptions:

- NAP is the production source of record, because it carries `CCCredit` and per-row
  attribution.
- Nothing renders for a cut node or its subtree. The ingest rule is unchanged: the rows
  still arrive and are still stored.
- Pre-promotion production ages out of the rolling window. The breakaway filter is
  therefore date-scoped, not agent-scoped.
- A promoted leader's instance starts from zero. No export or handover path to build.

- A terminated agent stays in the tree and leaves the counts from the termination date.

**Still open** (placeholder until the first UM running the app settles them):

- Whether PRISM's `API` already annualises a single premium, and whether any product is single-premium.
  Until then API is used as PRISM reports it.

**Closed by the reduced export**, not by an answer:

- Persistency cannot be computed from the in-scope reports. Reopened 2026-09-17 and answered:
  the admin types each agent's rate monthly from Pru's statement ([metrics.md](metrics.md) §2).
- The underwriting-pipeline reports are out. Nothing sits between submitted and issued.

Non-blocking but needed before code:

- **Confirmed** by the pull of 16 Sep 2026: NAP is cumulative from January 1 (header range
  `January 01, 2026 to September 16, 2026`); the pull date is the header's end date, one day after the
  filename stamp; NAP carries the agent code on every row; one file holds several agents; NAP column order
  is as in [NAP REPORT](#nap-report); `AGENT LIST.xlsx` carries the range line in its header rows.
- One pull taken under the UM's own login, to confirm unit-wide scope.
- **Closed 2026-09-18 by the full-history pull:**
  - A sample NAP `.xlsx`: 158 rows, column order as documented above.
  - NAP row identity: policy number alone collides (one policy carries three rows); policy number +
    transaction date is unique across all 158.
  - Reversal rows: a later row with the sign flipped, typed `LA`, `CF` or `EN` (§NAP is a ledger).
  - Contract type code stability: each of the eleven codes maps to one `Type Desc` across 5.7 years.
  - Whether PRISM allows an arbitrary range: it does, both dates by hand, back to 2020 in one file —
    so rolling twelve-month figures need no second pull and nothing shows as partial *since January*.
- **Closed earlier:** an empty `AGENT LIST` beside a non-empty NAP is a too-narrow window, not an
  account trait; either way the roster lives in the app's seats, so nothing waits on it.
