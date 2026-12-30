# Product

Scope: who uses the product, every screen per role (job, contents, main states), navigation, the activity record and clients, challenges and ranking, recruits, sign-in, leader view and promotion.
Supersedes: the earlier handoff rounds, the v1 screen list and the user stories as screen and behaviour specs, and this file's own daily counters and counter-scored challenges (replaced by the activity record on 2026-09-24; in git history).

Metric definitions are in [metrics.md](metrics.md), the model in [domain.md](domain.md), the import in
[import.md](import.md), the reasons in [decisions.md](../decisions.md).
Screen names match the canvas artboards.

A web app for one Pru Life insurance unit, self-hosted on the UM's own account (§10): agents log their day's activity and move their own
clients, the unit manager reads what that adds up to beside Pru's own production and runs challenges,
the admin pulls Pru's reports weekly and walks recruits to coding, and a recruit sees where they are.
Agents and recruits use it on a phone; the UM and admin on a desktop.

---

## 1. Roles and who sees what

| Role | Who | Sees |
|---|---|---|
| **Agent** | a licensed agent with an agent code | own activities and clients; the challenges they are in, with their standing; their own recruits; their own production and promotion; the unit's issued-sales leaderboard |
| **Leader** | an agent with people under them (derived, not a role anyone assigns) | everything an agent sees, plus *My team*: people under them, view only |
| **Unit manager (UM)** | owns the deployment; also an agent, with his own agent screens like everyone else | the whole unit: what activities add up to (never a client's alias), challenges, recruits, Pru production, issued production by agent and plan |
| **Admin** | signs in as herself and works the UM's screens | the UM's screens, with nothing marking them as the admin's: the acting-for banner and the role in the name chip were removed 2026-09-18. Records she creates carry her name and the UM's. Not listed on Team, Activity, Performance or rankings — unless she also sells, in which case her seat carries an agent code and she is listed like any other agent (domain §2, Seat) |
| **Recruit** | someone who signed up from an agent's link or QR; no seat and no agent code until coded | their own page only: where they are on the way to coding (§6) |

- A client is seen only by the agent who logged them. The UM sees counts, rates and occupations, never an alias. The unit's issued business is visible by agent and plan; no Pru-supplied client names or premium detail are kept; policy numbers are stored on NAP rows but not listed on any sales screen (import §Minimum data).
- An unlicensed person joins as a recruit (§Recruits); the team table lists agents only.

## 2. Navigation

| Role | Desktop | Phone |
|---|---|---|
| Agent | sidebar: Home · Clients · History · Production · Profile | tab bar: Home · Clients · History · Production; avatar → Profile |
| Leader | agent's sidebar + **My team** | agent's tab bar; My team is a row on Profile, shown to leaders only |
| UM, admin | sidebar: Production · Team · Challenges · Recruits · Plans · Activities · Update | a drawer with the same items; desktop-first |
| Recruit | none: one page, `/recruit` | the same |

- The agent's Recruits page opens from Home's *Recruits signed up*, and a challenge's standings from its line on Home; neither has a nav item. The occupation sweep opens from Activities.
- Home (agent) and UM Home are the landing screens and carry **no page title**.
- Separate routes for agent and UM; no `/admin` route.
- The agent's Production and the UM's Production are separate screens under one name; the agent's leaderboard ranks the same issued figures the UM and the admin read as *Production by agent* on the UM's Production. Activity is counts only and ranks nobody (decisions.md, Points & ranking, 2026-09-21). No Reconcile screen.
- **Challenge lines** live on the agent's Home, one per running challenge (§3). The shell carries none.

---

## 3. Agent screens

### Home
**Job:** log today's activity, and see where each running challenge stands. Activity only: production and promotion live on Production.
**Contents:** four things, then the challenge lines.
- **Approaches:** one counter with four presses — *Approach*, *+ Sell*, *+ Hire*, *+ Invite* — the press being the approach's purpose; today's count, split under each. Holding a press repeats and speeds up; a still hold repeats, a moving finger scrolls the page and stops the count. *Undo* takes back the last tap this screen made. No points anywhere on it.
- **Schedule an appointment:** a sheet that starts a client: the alias, with *never put your client's real name on this app* under it; an occupation from the unit's list or typed under *Other*; cold or warm; an optional referrer; the appointment's day. Only the alias is required. The client reads *Scheduled*, and nothing is counted.
- **Log activity:** a sheet listing the activities the agent logs themselves, grouped by the unit's categories — never the unit's own activities, never a funnel step. Picking one asks its questions (*Post* asks *where* and *what for*); a practice meeting asks who helped, searched from the unit's seats, with *Nobody* checked on open. The day is the control itself, any day of the open month up to today.
- **Recruits signed up:** this month's signed-in recruits from the agent's link, opening Recruits.
- **Challenge lines:** one quiet line per running challenge the agent is in, with their standing (*2nd with 268 pts, ends 15 Apr*; with a goal, *7 of 10 pts, ends 15 Apr*), each opening that challenge. In none, no line and no placeholder.

No production, no promotion and no rank on Home.

**Main states:** nothing logged today; a locked day (the presses disabled and saying why); a tap that didn't save; in no challenge; in several.

### Clients
**Job:** the agent's own clients, and where each stands.
**Contents:** one row per client: the alias, occupation and warmth as pills, a three-step meter, and the status word — *Scheduled*, *Presented*, *Closed* or *Submitted*. Chips filter by status (*All n*, then one per status present), and one per running challenge that targets clients by their history: picking it lists only the clients that challenge pays for, each with every matching row's worth, or says in one line that it pays for none. No other challenge content anywhere on the tab, and nothing says *Issued*.
- **A client** (its own page): the alias and details, editable, the moves so far with their dates, and the next step: *Presentation* (its date, a *With UM* tick, and the client's details filled in after the fact), then *Close*, then *Submit*, each its own dated press. A move inside the open month can be corrected. The path ends at *Submitted*. No points, no challenge name, no *Issued*.

**Main states:** no clients yet; a filter matching none.

### History
**Job:** the agent's own events, and the fix for one still open.
**Contents:** every event, days newest first: the time, what happened (the activity alone, its answers and a helper as pills, a repeat as *×2*), and who caused it on its own line — the agent, the unit, a client's move, or the colleague who tagged them as helper. No points and no per-day totals. *Show earlier days*.
- **Correct or remove:** pressing an event of the agent's own inside the open month opens a sheet to correct it — restating its own questions, never naming a different activity — or take it off. **The open month** is the current Manila month, and the one before it up to and including the 5th; from the 6th, only the current month is open. A correction supersedes the event and records when; the first is never erased. A unit event offers no control, and the server refuses one. Nobody corrects another agent's event.

### Recruits
**Job:** the agent's own join link, who used it, and how far each has got. A nav item of its own, the agent's fifth phone tab.
**Contents:** the join link to copy and its QR code, which copies as an image; the recruits who signed up from either, newest first, in the UM's recruit table: name, email, link or QR, the sign-up day, where they are on the journey and their progress, the date coded. A recruit added by name is marked *not on the app*. A row opens nothing.

### A challenge
**Job:** one running challenge's standings, opened from its line on Home.
**Contents:** the goal (points each agent must reach, every member marked met or short) and the members ranked on the challenge's points, the viewer marked. A member reaches it only while the challenge runs.

### Production
**Job:** the agent's issued sales, the promotion gates, and where the unit stands on issued sales. Takes the Leaderboard's route and tab slot.
**Contents:**
- **Production:** cards for issued sales vs monthly target, cases issued, and this year's issued sales; as-of date.
- **Promotion:** four cards and *N of 4 met*, last 12 months, downline included, information only ([metrics.md](metrics.md) §1). A met gate says *Met*; an unmet one says nothing. Each figure prints alone, without *of <gate>*.
- **Leaderboard:** the whole unit ranked on issued sales for the month, cases beside; *Jump to your row*. Ranking marks follow §8.

**Main states:** persistency *not entered*; nothing issued yet this month (the whole unit level, no crown). Month only, never a period toggle.

### Profile (via avatar)
**Contents:** your details (display name, mobile, email, linked Google). The email address is read-only: it is the address the seat was invited at, and a wrong one is re-invited rather than edited. *From Pru* block (Agent List name, code, Date Appointed, tenure) read-only: wrong here means wrong at Pru. Sign out (this device only). No metrics.

## 4. Leader: My team

- Everyone under the leader, direct and indirect. **No self row.** Header: *N people under you · View only*.
- **Desktop:** table and tree, working like the UM's Team, clicks read-only.
- **Phone:** flat list (name, agent code, status). No nesting, no tree.
- No Activity, UM Production, Update or Issued sales for leaders.

---

## 5. UM screens

The admin sees the same screens with the acting-for banner.

### UM Home
**Job:** the unit's activity and recruiting at a glance, then its production.
**Contents:** in order: the period picker; **Activity**, the sales funnel; the recruitment funnel; the agent table; *Cold or warm* and *By occupation*; *Unit events*; **Production**, last on the page: Production's month-to-date headline — issued sales of the team target, the %, the bar with its on-pace tick, *₱X to go · N days left*, *On pace* — with cases and average case size beside it; an arrow beside the *Production* heading opens Production for the rest. Always month to date: the period picker doesn't move it, and it carries no as-of (Production does).
- **Persistency reminder:** while any agent in force last month (the month the *Persistency* tab opens on; pru states a month's rates only once it ends) has no rate entered for it, a soft amber (!) sits beside *Update* in the UM nav (side nav and phone menu) and beside Update's *Persistency* tab. Home itself carries no reminder card.
- **One span:** *Whole unit* (default) reads life to date, from the unit's first logged day; a picked running challenge reads its window, start to today, over the whole unit. The sales funnel and the agent table both read the span; Home shows no single day's counts. Only running challenges are listed.
- **Sales funnel:** five cards — approached, presented, closed, submitted from the agents' activities, issued from the import — each with its share of the step before. No appointment card and no referral card.
- **Recruitment funnel:** the journey's eight groups for a month of its own (default the current Manila month, *previous* and *next* beside its name, *next* shut at the current month): each group's name, a bar against the largest count, the count, and its share of the group before. Coding's bar is the met green. A month nobody moved keeps the eight with empty bars and says so. Counts only, no recruit named. Phone: name and count over the bar, then the note.
- **Agent table:** Agent and the four logged steps over the span, and a unit row; no rank column. Rows ranked on activities logged over the span (a unit event moves nobody); gold, silver and bronze crowns after the name on places 1–3, never on 0. The top 3 show; *+N more agents* opens the rest and *Show top 3* closes it. Phone: scrolls sideways with the Agent column held. Every agent in force today, plus anyone who logged while in force inside the span.
- ***Cold or warm*** and ***By occupation***: the close rate by how clients arrived, and clients per occupation, from every client who entered the funnel; a line under them says the UM sees figures, never a client's alias.
- **Unit events:** *Log a unit activity* — pick *Attend* or *Unit GC* with its variant and the day, tick who was there from the unit's agents (the list scrolls inside the panel; the footer stays put) — and the events logged, each with its attendees to untick or the whole event to remove. It lands on every ticked agent's day, and only the UM or the admin changes it.
- **Correcting an event** is the agent's own, in History (§History).

### Team (table · tree)
**Job:** who is in the unit and how they're arranged.
**Contents:** search by name or agent code (matches open their uplines in the tree); *Invite*.
- **Table:** heading *Direct agents*; name, agent code, status (Active · Invite not opened), joined (Date Appointed + tenure), manpower. Directs first; *(+N)* expands the people under a row in place. The *Joined* and *Manpower* headings sort the tree, each level among its own siblings: ascending, descending, then the default a to z; the sort is in the URL search. Each row carries a *Mark inactive* glyph behind a confirmation.
- **Inactive:** agents the UM has tagged inactive leave the tree (their directs are drawn under their own upline) and sit in an **Inactive** list below it: name, agent code, joined, inactive since, *Mark active* (no confirmation). Newest tag first; the list is absent while nobody is tagged. Delisted agents stay behind *Show delisted*.
- **Tree:** genealogy only: avatar, name, downline count, subtle lines. No cards, no sales figures.
- A row opens **Agent detail**.

### Agent detail
**Contents:** agent code, status, joined, manpower, **Reports to** (set by UM; Pru doesn't record it) · direct agents · this month's activity (the four logged steps, from activities) and from Pru (issued sales vs target, cases) · downline count · promotion cards (as on the agent's Production; Subteam production first) · sign-in card (email, *Resend invite* while not opened) · *Mark inactive* (or *Mark active* once tagged, with the day) · *Close the seat*.
Aggregates only: no client, alias or client id, and no challenge line.

### Invite agent
**Contents:** name, email, agent code, appointment date (defaults to today, editable by the UM or admin later). When the code is on Pru's Agent List, the match (Pru name, Date Appointed) shows before sending, and Pru's dates replace the seat's. *Send invite* creates the seat and sends the email in one step.
Before Pru issues a code, the admin types a temporary code and corrects it later.

### Recruits (list · a recruit · requirements)
**Job:** walk each recruit to coding. The UM and the admin both work it; *Recruits · Requirements* are its two tabs.
**Contents:**
- **List:** the unit's recruits under *In progress · Coded · All*, each with their current group, opening that recruit's page; the line under the heading counts who is in progress and who was coded this month.
- **A recruit** (`/recruits/{id}`): their name (marked *hasn't signed in yet* until they have, or *not on the app* for a recruit added by name), email, who invited them and by link, QR or by hand, the sign-up day; for a signed-up recruit, *Same person as…* to link a recruit the same agent added by name, whose history carries over; for one added by name with no ticks, *Remove*; then the recruit's own layout with controls, every group shown and done groups folded. Each item ticks; a dated item takes its date (the career preview, the exam sitting, ILT 1 and 2, the debriefing); a payment takes the date paid and the official receipt number, both required. The exam route is picked inside the open Exam group, and every item stays shown whatever the route. The Coding pair: *Agent code*, typed by the admin, and *Date coded*, from the Agent List import. A done dated item or payment is read-only; untick to correct. The page says that clearing a group emails the recruit what is next. No amount, no image, no way of paying.
- **Requirements** (`/recruits/requirements`): the journey — 25 items under the eight fixed groups, each with its note and the exam routes it applies to. The admin adds a tick or dated item to a group, renames one, moves it up or down or into another group. The Coding pair stays in place, and no group is added, renamed or deleted. No item shows a fee amount.

**Main states:** no recruits yet; a recruit not yet signed in; a recruit coded.

### Challenges (list · composer · page)
**Job:** run challenges composed from the unit's activities (§8). The UM and the admin both compose them.
**Contents:**
- **List:** the unit's own challenges under *Running*, *Upcoming* and *Ended*, each opening its page; no presets section. *New challenge*.
- **New challenge** (the one door, a modal): *start from a preset* — April Running Man, Reward Yourself, Rookie K.A.S.H Passport, and the unit's own earlier challenges — or *start from scratch*; then a title and the two dates. A preset opens the composer with its rows, groups, goal and prize loaded and names any poster line it could not bring; scratch opens it empty. Members and dates are never copied. There is no copy control anywhere else.
- **Composer:** *Basics*: title, dates, members picked by name from the unit's agents, and an optional first-N-days-from-coded window, shown on every row as a chip. *Goal* (none, or points each agent must reach) and what it is worth, in words. The challenge's own groups, added, renamed, reordered and removed. The rows, one table: *Add row* picks a base (a sales-funnel step, *issued*, career previews attended, or an activity from the unit's catalogue or one made on the spot into a category), its details (one answer per question the activity asks, distinct days, a minimum API on issued, and on presented, closed or submitted the client conditions: occupation, got as far as, but never, and it has been over a month or two), then points each, *for every N*, a daily cap and a whole-challenge cap. A row arrives priced from its default, empty where there is none; the caps read back what they reach (*Up to 2 a day*). Rows edit, reorder, move between groups and delete.
- **Challenge page:** the dates and where the window stands (*day 9 of 15*, *starts in 3 days*, *ended*); the goal, every member marked met or short of it; the prize; *Activities*, each row's count and points; *Standings*, the members ranked on points in one card; and under each client-condition row, how many of the unit's clients match today, across how many agents, and their occupations. No alias.

**Main states:** none yet; upcoming; running; ended.

### Activities (categories · occupations)
**Job:** the unit's own list of what an agent can log, and its occupation list.
**Contents:**
- **Activities** (`/activity`): one card per category, each activity with who logs it (the agent, or the unit) and its variants. Create, rename and delete a category; add and rename an activity; add a variant. The two funnels show as built in, with no control. Deleting a category still holding activities is refused with the count and an offer to move them; deleting an activity with logged events is refused with its count, and one a challenge pays for is refused naming how many.
- **Occupation sweep** (`/occupations`, from Activities): each value agents typed under *Other*, with how many clients carry it — *Add* it to the list, *Fold in* to one listed, or *Leave* it. Never an alias.

### Production, UM (month to date · year to date)
**Job:** Pru's production for the unit. Carrier figures only, with as-of date. Route `/production`; the sidebar entry carries the agent side's column-chart icon.
**Contents:** the toggle (default month to date) drives every sum. No month label where *As of 15 September.* already covers it; a figure from another window says its own (*Persistency, August*, the chart's *January to December*).
- **Headline** (the team target): issued sales large, *of ₱X team target*, the % at right, one bar with an on-pace tick and *₱X to go · N days left* (year to date = monthly target × months so far). Pace is the target spread evenly over the calendar days it covers — the viewed month, or 1 January through the end of the viewed month — read on the as-of day, never today. No as-of date or a ₱0 target: no tick, no days left, the % reads —. *Edit targets* sits on it.
- **Strip** under the headline: cases (the one case figure; *Issued cases* was the same number), average case size, average API per active agent; — where there is nothing to divide by.
- **Side panel** of the headline: persistency (its month, met/short colour against 80%, *N not entered*, *From Pru*) and active agents (12 mo, *since <month>* while coverage is partial).
- **Production by agent:** flat, each agent's own figures, biggest issued sales first; a share bar in the issued-sales cell; sort by agent, issued sales, cases; crowns on the top three by own sales; *Terminated* marked (year to date only); a unit total row. Desktop has *Table · Visual*: Visual is **Roots**, the team tree with the unit at the top, a dot per person sized by own sales, lines as thick as the team total flowing up them, a dashed ring for ₱0, terminated people greyed, and only the unit total and each leader's team total written; no crowns. Phone keeps the list, no Visual.
- **Where it came from:** product mix (largest few + *Everything else*) and rookies vs everyone else, one card, two stacked bars with amount and share per row.
- **Chart** last: Jan–Dec lines (last year · target · this year; months before data are gaps).
- **Edit targets:** team monthly and per-agent monthly. Applies from this month on; past months keep theirs. Validates on Save.

### Issued sales
**Contents:** Pru's issued totals only, a summary for the period: Agent · Plan (short name) · Cases · API, one row per agent × plan, from NAP, with as-of date. No self-reported toggle, no policy numbers shown, no issue date. Totals are derived from NAP rows.

### Update (import · persistency entry)
**Job:** the admin's weekly chore; must survive being boring.
**Contents:**
- **Import:** drop the week's two files (NAP, Agent List); each shows report, coverage window, rows, size. NAP is parsed in the browser and only the kept columns are sent, row by row; an NAP upload matches rows on policy number only for the agents in the file and only in the open months of its coverage window (a month's Pru totals stay open until the end of the following month): new rows add, changed rows update, missing rows are removed. A closed month an earlier import already covered for an agent (empty included) that differs shows a warning naming the month and the policy numbers that differ, and does not change; a closed month no earlier import covered for that agent fills from the file, with no warning (a new team's first-run uploads of last year and this year); a file pulled earlier than the newest stored NAP pull of the same coverage year is refused, naming both dates (a file for an earlier year is never refused for being older; closed-month rules decide). Can import without the Agent List. States: files ready · waiting for a file · importing (one state, no per-file progress) · failed · done.
- **What changed:** the last import's result per file (rows read, matched, unmatched; policy numbers added, changed and removed). Four import messages, here and nowhere else: unknown agent code → *Open Team*; unknown product code → *Add as plan*; closed month differs (warning naming the policy numbers, nothing changes); file older than the newest stored pull of the same coverage year (refused). Coverage too narrow for 12-month figures is stated.
- **Reports:** each report's slot shows *Last uploaded <day>* from the newest stored import of that report; nothing for a report never imported.
- **Persistency:** *Save rates* and *Last edited <day>* head the screen, above the table; month picker (past months editable, edits noted); a search by agent name; a sort, *Name (A–Z)* or *Rate (high to low)*, a blank last; one rate per agent, labelled *from Pru, entered by admin*; *N of M entered*; blank stays blank. Inactive agents are still listed: Pru still sends their rates.

### Plans
**Job:** map Pru's product codes to the names people use.
**Contents:** plan name, short name (form label *Name in lists*), Pru product code (NAP Contract Type Code, one per plan), type, currency, status (Active · Retired, with *Restore*); *Add a plan*. The short name shows on the Issued sales table; other carrier screens show full names. Retire, never delete.

---

## 6. Sign-in, invites and recruits

- **No sign-up for a seat.** A seat starts with an invite from the UM or admin (name, email, agent code). Until accepted, the Team row reads *Invite not opened*, with *Resend invite* on Agent detail.
- **Claim your seat** (from the invite link): shows the seat (name, agent code, unit, recruited by); the agent picks one method, Google or email (a sign-in link or code), and that method is attached to the seat.
- **Sign in:** Google, or an emailed sign-in link or code. The link and code stop working 15 minutes after sending. No passwords. A method lands on the seat it was attached to at *Claim your seat*; a Google account that never came through an invite link is refused.
- **Sign out** ends the current device only.
- **Code expiry and wrong code:** A code and its link stop working 15 minutes after sending. An emailed sign-in code allows 5 wrong entries; then that code is dead and the agent requests a new one. No seat lockout: nothing else is locked.
- **No email matching:** nothing is joined on email alone. A seat is reached through its invite link and nothing else.
- **Seat closed:** the person sees a notice only: the seat is closed and sign-in has ended. No download.
- **Recruits sign up; they hold no seat.** A recruit signs in by an emailed link or code, lands on their own page, and reaches no agent, UM or admin screen.
- Forms validate on submit, then re-check each field while correcting. A field's error sits under the input, flush with its left edge, with no icon; a banner refusal keeps its icon. Save is disabled until something is edited; from the first edit on it behaves as above, and a save shows a brief *Saved* that passes on its own.

### The recruit's own screens
In the signed-out frame, under the unit's mark and name. A recruit knows neither the jargon nor the process, so
these screens explain, where the agent's and the admin's do not.
- **The invitation** (an agent's join link or QR, `/join/{agent code}`): who invited them, what this is, one button. No fee, no payment and no ladder. A link whose agent holds no seat in force invites nobody.
- **Sign up:** name, email and an optional Facebook profile. Nobody is asked who invited them: the link says. A sign-in link is emailed to them; an address already signed up is sent the link again and makes no second recruit.
- **Where you are** (`/recruit`): every group done, folded to *done* and its day (Coding to *coded* and its day); the current group open with its items, each done one with its day, the first still to do marked as the step they are on, with its scheduled session's date, start time and place or meeting link when they are booked into one, a done career preview naming its route (*Career preview · session, 4 Oct*, *· table top, 3 Oct*), a payment reading *due*, the Coding pair reading *from Pru Life UK* until done and the agent code its own value once typed; the two groups ahead with their done of total; *More steps follow* when groups lie past them. The open Exam group names the exam route once the admin has. One plain line per group says what it is. Nothing names the recruit or who invited them, and nothing names an amount or a way to pay. *Sign out* below.
- **The step email:** when a tick clears a group, a signed-in recruit is emailed that the step is done and what is next — a payment worded as its fee being due, the Coding pair as coming from Pru Life UK — with a link to *Where you are*. One email per group cleared; nothing is sent through Facebook.

## 7. The activity record

Every activity is one row: what happened, its Manila day, the agent it belongs to, and who recorded
it. Counts, funnels, History and challenge scores are all read from these rows.

- **The sales funnel:** approached → presented → closed → submitted → issued. **Approached:** reached out, selling or hiring; a reply isn't needed. **Presented:** the meeting happened and the needs analysis was presented. **Closed:** the client said yes. **Submitted:** signed, initial premium paid, sent to Pru — no plan, no API. *Issued* is Pru's word and shows only from the import.
- **Three ways an activity is recorded, and no other:** the agent logs it (an approach, or an activity from *Log activity*); a client's move (presented, closed, submitted, pressed on the client); or the unit (the UM or admin ticking who was at an event).
- **An approach names no person** and carries only its purpose. A funnel move belongs to a client. Scheduling an appointment starts a client and is never counted.
- **A client's path ends at Submitted.** Nothing joins an alias to a policy, so *Issued* never shows on a client.
- **The unit's own activities** — categories, activities and variants — are the UM's to compose (§5, Activities); the funnels are built in.
- **A helper tagged** on a presentation or a practice meeting is credited from that one row: the activity shows on their History, naming who tagged them, never the client.
- **A unit event** lands on every ticked agent's day. The agent can neither add nor remove one.
- **An agent's own activity is theirs to correct or remove**, in History, inside the open month; nobody else does. Closed months are frozen. A correction supersedes; nothing is erased.
- **No proof, no sign-off, no pending.** A logged activity counts the moment it is logged.
- Every sales figure (API, cases, by plan) comes from Pru's NAP rows; sales compare issued against the UM's target.

## 8. Challenges, points and ranking

- **Outside a challenge there are no points.** Every screen shows plain counts: no unit rate card, no daily point target, no KPI %, no points ranking. A challenge pays for the activities its rows name, over its window.
- **A challenge** is a title, a window of Manila days (both inclusive), its members, and rows the UM or the admin composes (§5, Challenges). It may carry a goal (points each agent must reach on their own) and what it is worth, in words; no payout is recorded.
- **Several challenges may run at once, and an agent may be in several.** Each scores the same activities on its own.
- **A row** pays for one base (a sales-funnel step, *issued* (from the import, per policy issued in the window), career previews attended by the member's recruits (a UM-ticked session always, a table top once the recruit has signed in), or an activity from the unit's catalogue narrowed to its variants) with points each, an optional *for every N*, a daily cap and a whole-challenge cap. Its details narrow what counts (distinct days, a minimum API per issued policy), and a client step may target clients by their history as it stood when the challenge began. A challenge may count only each member's first N days from coded, on every row.
- **Scores are read, never stored.** Days are walked in order: the *for every N* remainder carries across days, a day's points stop at the daily cap and the rest is lost, and the row stops at the whole-challenge cap. A member's points are their rows summed; team points are the members' summed. A correction, a removal or a row's new points move the score on the next read.
- **A member** scores over the whole window, whenever added. A helper's credit scores on an activity row and never on a funnel step; a unit event scores like any activity.
- **Places:** members rank on the challenge's points; members level on points share a place and the next place is skipped; places 1–3 are crowned, never on 0.
- **Ranking marks, everywhere:** no *#N*; places 1–3 wear their crown inline after the name (*photo · name · crown*), and a truncated name keeps its crown. Ties are announced to screen readers only.
- **Rank on issued production.** Outside a challenge it is the only ranking; self-reported counts never rank anyone. Inside a challenge its members are placed on the challenge's points, wherever the challenge shows (Home's line, the challenge page). UM Home's agent table ranks on activities logged, unlabelled (§5).
- Distance to the next place, not to the top. Top-3 crown on issued API over the last 12 months.
- Production order moves weekly with the import; agents level on issued sales share a place. Challenge places move as activities are logged.


## 9. Promotion, first run, and what isn't drawn

### Promotion (as specified, not drawn)
- Promotion is Pru's decision. The app shows the gate bars and *N of 4 met* as information only; it never decides eligibility, never changes a title automatically and never removes UM status when numbers slip. After Pru acts, the UM or admin records the title change.
- One deployment per UM. When Pru promotes an agent to UM, their whole tree leaves the unit at a dated cut. Business written before the cut stays in the old unit's 12-month figures and ages out; business after never counts. Nothing renders for the cut node ([import.md](import.md) §Breakaway).
- **Promotion dialog** on the UM side: names the agent, dates the cut, states how many agents leave and that past production stays while future production doesn't. Not reversible from this screen.
- **New UM's first run:** the PM sets up the new deployment (§10); it starts empty and opens on Update, not an empty Home. Order: import last year's full-year NAP (January 1 to December 31) and this year's NAP (January 1 to the pull date), each with its matching Agent List, then build the tree, then start logging. It says up front what doesn't carry over: the tree is rebuilt by hand (PRISM has no recruiter column), activity starts fresh, and recruits do not carry over. If PRISM cannot pull last year, rolling twelve-month figures (promotion bars, active agent) show as partial, labelled *since January*, until twelve months accumulate.

### Not yet drawn
- Promotion dialog
- New UM's first run

## 10. Deployment and setup (no screens)

- **One unit per deployment.** No team switcher, no team slug; the address is the UM's own domain.
  Every page is behind sign-in except a recruit's invitation and sign-up.
- **The UM's own accounts:** a fork or private copy of the open-source repository, a Cloudflare
  account (Workers, D1, R2), SMTP credentials, and optional Google OAuth credentials.
- **Setup:** see [README.md](../README.md) for the step-by-step Cloudflare deployment and
  `pnpm first-um` bootstrap.
- **Updates:** sync from upstream and redeploy via GitHub Actions or `wrangler`.
