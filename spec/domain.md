# Domain model

Scope: the entities, keys, enums and rules the product runs on today.
Supersedes: the v1 model read off the demo (this file's earlier form, in git history), the earlier handoff rounds as a model, the Contact/Claim entities of the first build-notes, and this file's own daily log, counters and counter-scored challenges (replaced by the activity record on 2026-09-24; in git history).

Screens are in [product.md](product.md), carrier fields in [import.md](import.md), metric definitions
in [metrics.md](metrics.md), implementation traps in [build-notes.md](build-notes.md).

---

## 1. Who writes what

|---|---|---|
| **Carrier** | a PRISM import | the importer only |
| **Agent** | the agent | that agent |
| **Agency** | UM or admin | UM or admin |
| **Recruit** | the recruit's own sign-up | that recruit |
| **Derived** | computed at read time | nobody; never stored |

An activity row says who recorded it: the agent, a client's move (the agent, on a client), or the
unit (the UM or admin, onto each ticked agent's day). *Issued* and a recruit's sign-up are funnel
steps too, but each is read from its own record — an NAP row, a recruit — and never written as an
activity.

The one hand-typed carrier figure is the monthly persistency entry: typed by the admin, labelled
*from Pru, entered by admin* ([metrics.md](metrics.md) §2).

## 2. Entities

| Entity | Key | Tier | Fields and notes |
|---|---|---|---|
| **Unit** | deployment | agency | one deployment per unit manager, on the UM's own hosting account and database; the app holds exactly one unit. A promoted leader gets a new, empty one |
| **Seat** | internal id | agency | a person who can sign in: role (UM · admin · agent), sign-in email, linked Google, status (invite not opened · active · closed), appointment date (entered at invite, defaults to the invite date, editable by the UM or admin), termination date (the date the seat is marked departed). Created by an invite (name, email, agent code, appointment date). When an AGENT LIST row appears for the seat's code, its dates replace the seat's. The admin seat's agent code is optional: an admin who also sells carries one and counts as an agent; without one it has no activity or production |
| **Agent** | `agent_code` | carrier + agency | carrier: name, Date Appointed, Date Terminated (Agent List). agency: *reports to* (the tree edge), `broke_away_at`, `promoted_at` |
| **Activity** | internal id | agent, or agency for a unit event | the atomic record: what happened — exactly one of a sales-funnel step (approached · presented · closed · submitted) or a catalogue activity type — its Manila date, the agent it belongs to, and who recorded it (§1). An approach may carry a purpose; a funnel move carries its client; a presentation or practice meeting may carry the helper tagged. Its variants are rows beside it, one per question the activity asks. A correction or removal is a later row pointing back at the one it replaces, which is never updated or deleted; reads take the current view. Every count, funnel, History line and challenge score is derived from these rows |
| **Category** | internal id; a slug on a seeded row | agency | a heading over the unit's own activities, named by the UM; case-insensitive name. The two funnels are not categories |
| **Activity type** | internal id; a slug on a seeded row | agency | one activity the unit logs, in a category, with who records it (the agent, or the unit) and an optional default price (§4, Challenges) |
| **Variant** | internal id; a slug on a seeded row | agency | a narrower form of an activity, on an optional axis (*Post* asks *where* and *what for*; most ask one unnamed question), with an optional default price that wins over its activity's |
| **Occupation** | internal id; a slug on a seeded row | agency | the unit's list, shared by a client's details and a challenge row's conditions; seeded with 18 starter jobs. A value an agent typed under *Other* that the UM chose to leave is kept as a dismissal, holding the words alone |
| **Client** | internal id | agent | one agent's client: an alias, an occupation (from the list or typed under *Other*, never both), cold or warm, an optional referrer's alias, and the day of the appointment that started them. No phone, email, address, birthday or time of day. Status is derived from the client's moves, never stored: *Scheduled* (a booking, no move), *Presented*, *Closed*, *Submitted*, the furthest reached. Nothing past *Submitted* |
| **Unit event** | the activities it wrote | agency | not a table: one activity per ticked agent, recorded by the unit, for an *Attend* or *Unit GC* activity with its variants and date. No inviter and no guest |
| **Plan** | internal id | agency | full name, short name, one Pru product code (NAP `Contract Type Code`), type, currency, active/retired. Retire, never delete |
| **Snapshot** | `(report_type, puller_code, as_of)` | carrier | one upload, immutable: for NAP, the totals for its coverage window. The raw file never leaves the browser |
| **NAP row** | `(policy_number, transaction_date)` — confirmed against the 5.7-year pull of 2026-09-18, where one policy carries up to three rows and the pair is unique across all 158 | carrier | agent code, agent name, product code (Contract Type Code), transaction date, account type, api, cases (CCCredit), snapshot. A row is a transaction, not a policy: a lapse or cancellation arrives as a later row with the sign flipped, so sums net reversals out on their own (import §NAP is a ledger). Totals are derived at read time. An upload matches rows only for the agent codes in the file and only inside the open months of its coverage window: new rows add, changed rows update, missing rows are removed. A month's Pru totals stay open until the end of the following month; agent activity closes at month end. Closed months stay frozen for an agent an earlier snapshot covered, empty months included (a difference there is a warning naming the policy numbers, not a change); a closed month no earlier snapshot covered with that agent code takes the file's rows; an agent counts as in a file when they hold an active seat in the app at the file's pull date (appointment on or before it, no termination before it, taking dates from the latest AGENT LIST row for that code when one exists, otherwise the seat's own dates), sales or not; a file pulled earlier than the newest stored NAP pull of the same coverage year is refused; an earlier year's file never is. No client name or premium detail (import §Minimum data) |
| **Persistency entry** | `(agent, month)` | carrier, hand-typed | rate %, entered by, edits noted. Missing means *not entered*, never 0% or last month's value |
| **Target** | `(kind, effective_month)` | agency | kind = team monthly API · per-agent monthly API. A new value applies from its month on; past months keep theirs |
| **Challenge** | internal id | agency | title, start and end dates (Manila, both inclusive, the end on or after the start), an optional goal (points each member must reach on their own), an optional prize in the UM's own words, and an optional first-N-days-from-coded window every row obeys. Composed by the UM or admin; nothing about a score is stored |
| **Challenge row** | internal id | agency | one priced line: a base (a sales-funnel step, *issued*, *career-preview*, or a catalogue activity) plus points each, *for every N*, a daily cap and a whole-challenge cap (caps in points; a null dial is no dial), its order and its group. Beside it, each at most one per row: the variants it requires (all must hold), its rule (distinct days, an issued-API floor), and its client conditions (occupation, reached step, never step, idle days) |
| **Challenge group** | internal id | agency | the challenge's own heading over some of its rows, ordered and renameable, apart from the unit's categories |
| **Challenge member** | `(challenge, agent)` | agency | an agent code the challenge scores. No join date: a member scores over the whole window. Replaced as a set; any code the unit holds |
| **Recruit** | internal id | recruit + agency | someone who signed up from an agent's link: their sign-in (name, email; no seat, no agent code), or for an off-app recruit added by hand their name alone; the inviting agent's code and how they joined (link, QR or added by hand), an optional Facebook profile, the sign-up day; then the exam route and their own agent code, set by the admin. Nothing else (§4, Visibility) |
| **Journey item** | internal id; a slug on a seeded row | agency | one requirement of the admin's journey: name, note, its group (one of the recruitment funnel's eight), its kind (tick · dated · payment · the Coding pair), its order within the group, and the exam routes it applies to (none listed = every route). Seeded with 25 items |
| **Recruit item** | `(recruit, item)` | agency | an item done: the date (ticked, given, or paid) and, on a payment, the official receipt number. Unticking deletes it |
| **Recruit session** | internal id | agency | a sitting for one dated item: date, Manila start time, place, meeting link; and its batch of recruits |

## 3. Enums

| Enum | Values |
|---|---|
| Sales funnel step | `approached` · `presented` · `closed` · `submitted` · `issued` — built in, never a category. The first four are logged; `issued` is read from NAP rows. No appointment step, no referral step |
| Client status | `Scheduled` · `Presented` · `Closed` · `Submitted` — derived; *Scheduled* is a status, not a stage |
| Approach purpose | `sell` · `hire` · `invite`; a plain approach has none. On an approach only, never worth points |
| Recorded by | `agent` · `client_move` · `unit` on an activity row |
| Warmth | `cold` · `warm` |
| Recruitment group | Career preview · Application · Exam · MTM debriefing · BTC · Licensing · ROP 1 · Coding — the recruitment funnel, built in and fixed |
| Journey item kind | `tick` · `dated` · `payment` · `coded-on` · `agent-code` |
| Exam route | IIAP Online Traditional · IIAP Offsite Traditional · IC Online Trad/Variable · IC Offsite Trad/Variable — built in and fixed; the route is named, its fee never |
| Challenge row base | a logged sales step, `issued`, `career-preview`, or a catalogue activity |
| Report type | `NAP` · `AGENT_LIST` |
| Plan type | e.g. `Investment-linked` · `Health` · `Term` · `Accident` (admin-kept) |

## 4. Rules

### Activities
- Every activity is its own row on a Manila day, written when it is logged. An agent logs their own inside the open month — the current Manila month, and the one before it through the 5th — and on no day after today. Closed months are frozen.
- The agent corrects or removes their own activity inside the open month. A correction is a later row superseding the first; the first is never erased. A unit event is not the agent's to correct or remove, and a correction cannot turn an activity into a unit one.
- The write takes the agent code from the signed-in seat, never from the request.
- An agent's approaches stop at 999 a day across the four purposes. Logging and correcting carry no ceiling.
- A helper tagged on a presentation or a practice meeting is credited from that one row: it counts among the helper's activities and in no funnel column of theirs, and the helper never learns the client. Removing the tag or the row removes the credit. The helper is one of the unit's seats in force.
- **Count for a window** = the current rows in it, the agent's own plus those crediting them as helper. A conversion is one step over the step before, over the same window.
- A unit event lands on every ticked agent's day and counts in their History and in a challenge row that pays for it; it moves no funnel figure and no agent-table rank.
- Scheduling an appointment starts a client and writes no activity: it moves no count, funnel or score.

### Clients
- A client belongs to the agent who logged them; no other seat reads the alias, the referrer's alias or the client's id. The UM sees counts, rates and occupations.
- A client moves presented → closed → submitted, each step pressed as its own dated action and each a funnel activity on the client. A client holds one presentation. The path ends at *Submitted*: nothing joins a client to an NAP row.
- *Presentation* records whether the UM was there and fills in the client's details after the fact; the details stay editable.

### Challenges and points
- Outside a challenge there are no points: no unit rate card, no daily point target, no KPI %. A challenge pays for the activities its rows name, over its window.
- **Several challenges may run at once, and an agent may be in several**, each scoring the same activities on its own.
- **Row points** for a member: walk the window's days in order (only each member's first N days from coded, where the challenge sets N). Add the day's matching count — or 1 for a matching day, where the row counts distinct days — to a running remainder; pay ⌊remainder ÷ N⌋ × points each (N = 1 with no *for every N*) and keep the rest; cut the day's points to the daily cap and lose the excess; then cut the row's sum to the whole-challenge cap. A count a cap discarded is still spent.
- A row matches: its funnel step or activity, every variant it names, its API floor (issued rows), and for a client step its client conditions read as of the challenge's start. An issued row counts distinct issued (`IS`) policies by transaction date and never subtracts a later reversal. A career-preview row counts career previews the member's recruits attended, by the day attended. A helper's credit matches an activity row and never a funnel-step row; a unit event matches like any activity.
- **Member points** = Σ row points. **Team points** = Σ member points. A goal is met by each member's own points; there is no team goal.
- **Places** rank members on points; level members share a place and the next skips; places 1–3 crowned, never on 0 points.
- Default points sit on a variant, else on its activity, and only price a new row; the scorer reads the row's own points. Unpriced is empty, never 0.
- Every score is read, never stored: a correction, a removal or a row's new points move it on the next read.

### Recruits
- A recruit signs up from an agent's link or QR, which names the inviting agent; the agent must hold a seat in force that day. One recruit per email. Until the recruit first signs in, a sign-up from a newer link re-points them; after, attribution is fixed.
- A recruit counts on the agent's Home, and in the recruitment funnel past career preview, only once they have signed in. A career preview counts by attendance: a session attendance the UM ticked always, an off-app recruit's included; a table top the agent logged once the recruit has signed in.
- An off-app recruit is a name and the inviting agent, added by that agent or by the UM/admin, with no email or sign-in. The UM links a later sign-up to it (*Same person as…*): the sign-up's record stays and takes over the off-app record's ticks and sessions, and the off-app record goes. One with no sign-in and no ticks can be removed.
- A recruit session is a sitting for one dated item: a date, a Manila start time (`hh:mm`), a place and/or a meeting link, and its batch of recruits. A career preview needs the time and a place or link. Its signed-in members are emailed on invite, move and cancel.
- The admin and the UM tick items; an agent and a recruit cannot. A payment needs its date and receipt number. The Coding pair is *date coded*, read from the Agent List's date appointed for the recruit's agent code, and *agent code*, typed by the admin; one code per recruit, and none a seat already carries.
- A recruit's progress counts only the items their exam route owes (all 25 until a route is named). Their **current group** is the first group, in funnel order, holding an owed item not done; a group is **cleared** on the day its last owed item was done.
- A tick that clears a group emails a signed-in recruit once.

### Production
- Every production figure is summed at read time from NAP rows: API and CCCredit. Every production date is the NAP transaction date; there is no issue date. Policies Issued supplies sum assured and modal premium per policy and nothing else (import §Minimum data).
- A Submitted count never counts as production and never moves a gate or the production rank.
- **Active agent:** ≥ ₱36,000 issued API over the last 12 months (placeholder).
- **Rookie:** within 6 months of Date Appointed. Tenure is derived, never stored.
- **Year-to-date team target** = monthly target × months so far.

### Tree, leaders, promotion
- The tree is *reports to* edges, set by hand; PRISM has none. Reject cycles on write and bound walks on read.
- **Leader** = an agent with at least one person under them. Derived. Their scope is everyone under them, direct and indirect, excluding themselves; view only.
- Subteam API (12 mo) and downline count walk the tree at read time.
- **Promotion gates**, last 12 months, full downline: subteam production ₱2,000,000 · personal production ₱750,000 · avg monthly active agents 3 · personal persistency 80%. Information only: the app never decides eligibility, never changes a title and never removes UM status. A title change (`promoted_at`) is recorded by the UM or admin after Pru acts.
- **Breakaway** is dated: rows before `broke_away_at` still count for the old unit and age out of the 12-month window; rows after never do. Nothing renders for a cut node.
- **Termination:** stays in the tree with issued business; leaves active counts, targets and denominators from the termination date.

### Sign-in
- Methods: Google, or an emailed sign-in link or code. No passwords.
- The first sign-in goes through the invite link; the method picked there is attached to the seat, and later sign-ins with it land on that seat. A Google account that never came through an invite link is refused. Nothing is matched on email alone.
- *Sign out* ends the current device only.
- A code and its link stop working 15 minutes after sending. An emailed sign-in code allows 5 wrong entries; then that code is dead and the agent requests a new one. No seat lockout: nothing else is locked.
- Changing a seat's email changes where sign-in links and codes are sent; the Google sign-in attached to the seat is untouched.
- A recruit signs in by an emailed link or code with no seat: they land on their own page and reach no agent, UM or admin route. An email already signed up is sent the link again, never a second record.

### Visibility
- A client's alias, referrer's alias and id reach only the agent who logged them. The UM sees counts, rates and occupations; a helper sees that they helped, never on whom.
- A recruit's record holds nothing beyond what §2 lists: no birthday, phone, address, SSS, TIN, ID or licence number, no document or image, no amount and no way of paying. A recruit sees only their own page: the groups done, the current one, the next two.
- No carrier client names or premium detail are stored; policy numbers are stored on NAP rows but no screen lists them except the import's *What changed*. Issued production shows per agent and plan.
- Every agent sees the unit's issued production and its issued-sales ranking. A challenge's members see its standings while it runs.

---

## Historical (v1 only)

Not modelled any more: the 24 fixed activity types of v1's Daily Activity Log Entry (the unit
composes its own catalogue), Agenda Item, Admin Daily Checklist, Weekly Report, the 27-item
Licensing Checklist and Coding Status (the admin's recruit journey replaces both), Incentive Type,
hand-managed Product Type chips, stored Tenure, the header role/display mode switch.

### Live recalculation (design principle)

Derived figures must be computed at read time, never stored. Adding and then deleting a synthetic
₱1,000,000 submission for a downline agent moves the unit total, the org root's 12-month subteam
figure, and the upline leader's subteam production by ₱1,000,000 together, while leaving the
leader's own personal production untouched. Because nothing is cached, every screen stays consistent
without invalidation logic, and self-reported figures never reach production today.
