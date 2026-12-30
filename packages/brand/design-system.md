# Design system — coverage ledger

What this system actually holds, so a reader does not have to open nine directories to find out.
Values live in [`tokens.css`](tokens.css) beside this file and are spendable only through
`apps/web/src/styles/app.css`, which maps them onto utility names. This file records what each
value is *for* and what it is bounded to; it never holds a value of its own.

**Status** — `designed`: the value is in the token file and mapped, no shipped component spends it
yet · `built`: a shipped component spends it · `absent`: named by a screen and deliberately not
held.

## Colour

| Token | Spends as | What it colours | Bound | Status | Shipped as |
|---|---|---|---|---|---|
| `--slate-50` … `--slate-900`, `--white`, `--black` | the `--text-*` / `--surface-*` / `--border-*` aliases | every neutral in the product: ink, cards, rules, tracks | the whole neutral ramp; nothing else is a neutral | built | `app.css` semantic names |
| `--green-700` | `text-met` / `bg-met` | a challenge or promotion gate met; the unit's persistency at or above its 80% pass mark | met only — never "good", never a brand accent | built | `components/challenge/result-pill.tsx`, `components/agent/promotion-cards.tsx`, `components/um/production-screen.tsx` |
| `--orange-700` | `text-short` | the unit's persistency below its 80% pass mark | short of the pass mark only — never a warning, never an error | built | `components/um/production-screen.tsx` |
| `--red-500` | `--surface-destructive` → `destructive` | errors and the destructive press | errors only (decisions.md §Points & ranking) | built | `components/form/field-message.tsx`, `components/team/close-seat-dialog.tsx` |
| `--chart-this-year` | the monthly API chart's line and key | this year's line, and only that line | the one hue outside the slate ramp; on no scale, so named for what it draws | built | `components/um/production-chart.tsx` |
| `--rank-gold` | `text-rank-gold` / `fill-rank-gold` | the crown on 1st place, *Where you rank*; 1st place's segment in a challenge's team bar | **the crowned places and nothing else** — a crown, or that place's share of a team bar; not a button, not a highlight, not a "premium" accent | designed | — |
| `--rank-silver` | `text-rank-silver` / `fill-rank-silver` | the crown on 2nd place, *Where you rank*; 2nd place's segment in a challenge's team bar | as above; it is a place, not a disabled or muted state, and never stands in for `--text-muted` | designed | — |
| `--rank-bronze` | `text-rank-bronze` / `fill-rank-bronze` | the crown on 3rd place, *Where you rank*; 3rd place's segment in a challenge's team bar | as above; it is brown, not the `short` orange, and carries no met/short meaning | designed | — |

The three metals decorate **places**, not performance. The product already spends colour on met / short
(green / orange) and on error (red); a metal beside a number must not be read as either, which is
why bronze sits far off `--orange-700` in both chroma and hue. They come from decisions.md
§Points & ranking (PM, 2026-09-20) and spec/metrics.md §*Where you rank — agent Home*: the top
three on issued API over a trailing twelve months are told apart, ties sharing a place.

## Ranking rows

This rule holds app-wide: a row that ranks people reads "{photo} name {crown}". No row prints a
place number ("#N"); the crown is enough. Places 1–3 carry `RankCrown` inline, right after the
name, so every name starts at the same x. The crown never shrinks, so when a long name
truncates, the crown stays visible after the ellipsis. Rows keep their ordinary padding;
nothing hangs in the left gutter.

Every row keeps its place in words for a screen reader ("9th, tied"). A tie has no visible mark.
Nobody is crowned on a zero. (PM, 2026-09-21.) Status: built — `agent/agent-production.tsx`,
`agent/team-performance.tsx`, `um/challenge-members.tsx`, `um/production-by-agent.tsx`;
`um/unit-activity-table.tsx` carries no crowns.

## Promotion cards

A promotion card shows its measure alone, with no "of <gate>" beside it, and no "Not met" pill:
the bar and its colour carry the reading. "Met" stays. With the gate no longer printed, it is the
only words that say the gate is met, so dropping it would leave the reading to colour and bar
length alone. (PM, 2026-09-21.) Status: built — `agent/promotion-cards.tsx`.

## Challenge team bar

A challenge's team total against its shared target is one bar, stacked by contributor. From left
to right it has 1st place's points in `--rank-gold`, 2nd in `--rank-silver`, 3rd in
`--rank-bronze`, then everyone else summed in one `--slate-300` segment. The empty
`--slate-100` track runs on to the goal at the right end.

Each segment's width is its share of the target. Past the goal the bar is full and the segments
scale to the total. Segments are separated by the same 2px track gap the points card draws. The
bar carries the figures in its accessible name: total, target, the top three by name, and
everyone else. It is drawn wherever a challenge's team total appears: agent Home's *Team
performance*, the UM challenge page (running and ended), and UM Home's funnel in a challenge
view. (PM, 2026-09-21.) Status: built — `components/challenge/team-bar.tsx`.

## Error messages

A field's error message is text only: no icon before it, and its first line starts flush with the
input's left edge. It keeps the `--red-500` ink and the `text-note` role, sits under the input it
describes, and the input carries `--ring-invalid`. This holds app-wide (PM, 2026-09-21, from the
Challenges canvas). Status: built — `components/form/field-message.tsx`.

## Counter tiles

A counter tile on agent Home's Today reads, top to bottom:

- the name, with the "N pts" chip on the right;
- "N pts each" as a tiny sub-line under the name (12px, the smallest note size);
- the count, with the minus right beside it;
- at the bottom right, in the same 12px secondary ink: the tile's count as a share of the
  previous funnel step's count, from today's counts (Presentation 2 after Approached 8 reads
  "25%"). The steps are Approached → Presentation → Closed → Submitted. Approached has no
  previous step and Referral isn't in the funnel, so neither shows a share, and nothing shows
  when the previous step is 0. It rounds the way `shareOf` does: "<1%" for a tiny non-zero share,
  "0%" for none.

Outside a challenge there are no points, so the chip and the sub-line go: the name, then the count
and its minus. In a challenge they carry the challenge's points. The rule holds on phone and
desktop.

The whole tile is one press that adds one and carries the counter's shade. There is no visible
"+1": the tap is the affordance.

The minus is small and round: a 24px circle with a 1px ring in the tile's secondary ink, a 12px
glyph inside, and no fill. It is quiet enough not to compete with the count and can't read as a
digit. Its hit area stays 40px (`--control-h`) through invisible padding. It is a sibling of the
tile's press, never a button nested inside another button: the press fills the tile, and the
drawn content above it lets taps through except on the minus.

The tile and the minus both keep hold-to-count under `touch-action: pan-y`, never `touch-none`.
A still hold repeats. A finger that moves vertically scrolls the page, and the resulting
`pointercancel` stops the count; that is intended, not the failure it was under `touch-none`.
The 8px gaps between tiles and the 16px page gutter are plain scroll surface too. (PM,
2026-09-21, from the Challenges canvas.) Status: retired with the counters (t18); hold-to-count
lives on in `components/agent/approaches-counter.tsx` through `use-hold-repeat.ts`. A touch counts at release, so a scroll that starts on a
tile adds nothing; keyboard and assistive-tech presses count at once.

## Elsewhere in this system

Type roles, spacing, radii, shadows and the shell measurements are in `tokens.css` under their own
grouped headers, each naming the screen it was drawn from. They have no rows here yet — this ledger
was started for the colour set and grows a section at a time rather than being back-filled at once.
