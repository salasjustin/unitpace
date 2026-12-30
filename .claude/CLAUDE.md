# unitpace

Read [README.md](../README.md) for product overview and deployment, and [CONTRIBUTING.md](../CONTRIBUTING.md) for local setup, gates, and the spec map. `decisions.md` and `spec/` win over the design canvas.

## Stack layout

- **routes + server functions** — `@tanstack/react-start`, SPA mode (`apps/web/vite.config.ts`); React Email templates in `packages/emails` are prerendered at build time
- **ui** — React 19; shadcn primitives over `radix-ui` and `cmdk` (`apps/web/components.json`)
- **platform + data** — Cloudflare Workers, Wrangler, D1 (`apps/web/wrangler.jsonc`), and the `PHOTOS` R2 bucket
- **not a product surface** — `apps/emails-preview` is a `next` + `react-email` harness for previewing templates; nothing ships from it
- **project skills** — `.claude/skills/reset` (local D1 wipe and re-create), `.claude/skills/verify-unitpace` (the gate, local D1, the dev server and the screens to walk)

## Gates

`pnpm check` is Biome, typecheck and the suite, and `pnpm build` is the second half of the gate.
**The suite is what costs: 165 files and 1791 tests, 70–95 s of wall clock measured over three full
runs**, jsdom rather than a browser. Two things no config states: **`maxWorkers` is 3** in
`apps/web/vitest.config.ts` because one worker per core timed the real-D1 files out, and those files
are the expensive ones at 6–7 s each — `challenge/`, `auth/`, `carrier/`. Scope a run to what
changed: `pnpm --filter web exec vitest run <path>`.

Local D1 is `pnpm db:generate` → `pnpm db:migrate:local` → `pnpm --filter web seed-demo`. A named migration goes through the package, not the root: `pnpm --filter web db:generate --name=<words>` — the root script runs through turbo, which refuses the `--name` flag. Demo data is reseeded, never
migrated — `apps/web/scripts/seed-demo.mjs --wipe` is the reset.

**The dev server is pinned to port 5128 with `strictPort`** (`apps/web/vite.config.ts`), so a busy
port is a refusal to start. The standalone `pnpm dev-sign-in` still defaults its claim link to
`http://localhost:5173` (`apps/web/scripts/dev-sign-in.mjs`), so pass `DEV_ORIGIN=http://localhost:5128`
for a usable one. Give it a seat's email to sign in as someone other than the UM (no argument picks
the UM, and the agent screens are hidden from a seat with no agent code). A browser-driving seat
needs the port **curled**, not the process confirmed.

**Read every generated migration before committing it, and grep it for `__new_`.** **Three tables
carry a `CHECK`** — `activity` (`activity_funnel_step_or_activity_type`), `client`
(`client_occupation_from_the_list_or_typed`) and `challenge_row`, which carries three of them
(`_funnel_step_or_activity_type`, `_variant_narrows_an_activity`, `_for_every_n_positive`) — and
SQLite cannot `ALTER` one, so drizzle-kit may
answer a change to either with a full create-copy-drop-rename instead of an `ALTER`. `client` is the
worse one to have it happen to, because `client-privacy.test.ts` asserts its columns as a closed
list, so a rebuild is a privacy guard rewritten by a tool. That rebuild is unshippable on D1 three
ways: its copy step selects the newly added column *from the old table*; it opens with `PRAGMA
foreign_keys=OFF`, which D1 ignores (D1 wraps every query in a transaction — `defer_foreign_keys` is the substitute); and its `DROP TABLE` runs with
`activity_variant_choice` and `activity.supersedes_id`'s self-reference live. When it happens, keep
drizzle's journal entry and `meta/*_snapshot.json` from a normal `db:generate --name=…` and replace
only the `.sql` body by hand, then re-run `db:generate` and confirm it reports no schema changes so
nothing re-emits the rebuild later. `--custom` is the wrong tool: it snapshots the *previous* schema
and leaves the diff pending. `0021_carry_an_approachs_purpose.sql` (squashed into `0000_baseline.sql` on 2026-09-27; read it in git history) is the worked example; `0019` is
the counter-example, where two columns and two indexes on the same table generated plain `ALTER`s —
so this is a hazard to check for, not a certainty. **`challenge_row` is the one to expect it on
next**: t21 adds a row's narrowing conditions as columns on that table. t22's `group_id` went on it
and came out a plain `ALTER`, which is evidence it fires occasionally rather than that it is retired. `challenge` itself carries no `CHECK`,
deliberately, so a goal column there is not at risk.

**A generated `ALTER TABLE … ADD … REFERENCES` can come out without its `ON DELETE` rule, and the snapshot will not tell you.** t22's `group_id` on `challenge_row` is declared `onDelete: "set null"` in `schema.ts`, and `meta/*_snapshot.json` recorded it — but the emitted `.sql` line carried only `REFERENCES challenge_group(id)`. So the snapshot and the live database disagreed **silently**: `db:generate` reports no schema changes, because as far as it is concerned the rule is already there, and the live foreign key is `NO ACTION`. The symptom arrives much later and elsewhere — deleting a parent row fails with `D1_ERROR: FOREIGN KEY constraint failed` instead of nulling the child. **After any generated `ADD … REFERENCES`, read the line and check the rule is on it**; fix it by editing that one line of the `.sql` body, keep drizzle's journal entry and snapshot, then re-run `db:generate` and confirm it still reports no changes. `pragma_foreign_key_list('<table>')` on the migrated database is the check that the rule actually landed. `0030_group_a_challenge_and_set_its_goal.sql` (in git history, before the 2026-09-27 squash) is the worked example — and note this is a **different** hazard from the `CHECK`-table rebuild above: it fired on a plain `ALTER` that was otherwise exactly right.

**Inside `db.batch`, a projection naming the same underlying column twice shifts every field after it.** Not a tidy collapse — a **positional** shift. drizzle reads D1's row with `Object.keys(row)` and fills the projection by position, so a repeated name keeps its first slot but takes its **last** value, one value drops out of the list, and **every field after the repeat reads its right-hand neighbour**; the final field comes back `undefined`. Verified by probe on real D1, and the mechanism read in `drizzle-orm/d1/session.js` (0.45.2). Selecting `{typeName: activityType.name, variantName: activityVariant.name, sortOrder, axis}` over a join returns `{typeName:"Booth", variantName:"table top", sortOrder:1, axis:null}` alone and **`{typeName:"table top", variantName:1, sortOrder:null}`** inside `db.batch`. Nothing throws, the TypeScript type still claims every key, and `variantName` holds the **number 1** — so a string-typed field carries an integer and no gate sees it. `.get()` inside a batch goes through the same path.

  - The trigger is the **underlying** column name, so **renaming the drizzle key does not help** — that is the failing case above. Use plain awaits or `Promise.all`, or make the result columns' own names differ (a SQL-level `.as()` alias, which does change what D1 returns; a drizzle key does not).
  - **Nothing in the app is affected today** — audited across every batched select. **Four reads would break the moment someone moved them into a batch**, and the first sat in one until t20 leg 3: `readChallenge` (`challenge/compose-challenge.server.ts`, two `name`s — the UM's challenge would show wrong points), `readCatalogue` (`activity/catalogue.server.ts`, `id` and `name` three times each — ten fields to five values), `readUnitEvents` (`activity/unit-event.server.ts`, feeding UM Home, whose `readUmHome` already batches in the same `Promise.all`) and `readActivitiesByIds` (`activity/activity.server.ts`, where a live row's `id` reads null so a correction is refused).

**`ROWS_PER_INSERT.activity` is 8 because D1 binds at most 100 parameters per statement** and
`activity` has 12 columns (8 × 12 = 96). A thirteenth column breaks it and the chunk size has to
drop to 7.

## Testing

- **`cloudflare:workers` does not resolve under vitest.** `env` and `waitUntil` come from it
  (`db/get-db.server.ts`, `auth/get-auth.server.ts`), so any module reaching
  the binding is unimportable from a test. That single fact drives the three-way file split:
  - `*.server.ts` — the logic, taking its deps as arguments (`db`, `env`, `mailer`). Importable,
    and where the tests live.
  - `*.functions.ts` — the `createServerFn` endpoints. They resolve the binding and call the
    `.server.ts` function, so they are thin by necessity and go untested.
  - `*-inputs.ts` — the zod validators, as a sibling so a test can import one without dragging the
    endpoint in. A validator declared inline in a `.functions.ts` is unreachable from any test.
- **Real D1, not a mock:** `src/testing/d1.ts`'s `startD1()` boots the `wrangler.jsonc` `DB` binding
  as an in-memory workerd D1 via `getPlatformProxy`, then applies every file in `migrations/` in
  order. Call `dispose` in teardown. vitest-pool-workers only peers on vitest 4, which is why the
  proxy is reached from node instead.
- **`apps/web/vitest.config.ts` is deliberately separate from `vite.config.ts`** — the Cloudflare
  plugin in the latter would start workerd for unit tests.
- **Environment is node by default; a test that renders or touches `document` opts in with `// @vitest-environment jsdom`** at the top of the file.
- **A schema change is never in scope on its own: `src/client-privacy.test.ts` walks every table in `schema.ts` and it sits at `src/` root**, so a run scoped to `src/db` and the feature's own directory does not collect it. It asserts `client`'s columns as a closed list, holds every table to a rule about free text, person-reaching columns, proof and pending state, and **refuses a table it has never heard of** — so a *new* table fails it as surely as a bad column. It also bans a column matching `point|score|weight|bonus|cap$` on the record tables. t20's leg 1 added `default_points` to the two catalogue tables and **committed with that guard red**, through a scoped run that omitted it and a pre-commit hook that only typechecks. Put the file in scope, or run the whole suite, whenever `schema.ts` changes.
- **Scope a run by the files the change touched, not by where the new code lives.** A route's test
  sits in `src/routes` beside the route, so a slice whose components are under `src/components` and
  whose mount is one line in a route file needs **both** paths in scope — and a scoped run that omits
  the second is green while the route's own test is broken. It has happened here: t10's screen added
  `-unit-event-actions` to `_um/_home`, and that route's test **collected zero tests** across two
  separate verifications, the builder's and the lead's, because neither run included `src/routes`.
- **A route test mocks every `.functions` module the route reaches, transitively.** Add an actions
  file that imports a new one and the existing test stops collecting rather than failing loudly —
  nothing in the summary counts a file that contributed no tests, so it reads as green. `grep` the
  route's imports for `.functions` and check each is mocked when a route gains a dependency.
- **`pnpm check` typechecks a stale `routeTree.gen.ts`.** Only `pnpm build` regenerates it, so a slice that adds or renames a route passes the gate against the *old* tree and then fails — or silently misses an error — until the build has run. Run the build, then typecheck again. Related: a flat leaf route gains a `$param` sibling and must become `<name>.index.tsx`, or it turns into a layout wanting an `<Outlet />` (`_um/team.index.tsx` is the precedent); `to="/agent/clients"` keeps typechecking across that rename.
- **The pre-commit hook typechecks STAGED FILES ONLY**, so passing it is not evidence the repo
  typechecks. lefthook runs `tsc-files` over what is staged, which cannot see a *consumer* the staged
  change broke — a read whose shape changes commits green while the screen reading it does not
  compile. t14's server leg committed with 12 errors in a component it was told not to touch, and only
  a repo-wide `tsc --noEmit` found them. Run that, not the hook, before claiming a green tree; and note
  the suites can all pass alongside it, because a component's tests supply their own fixtures.
- **The IDE diagnostics feed goes stale in this repo** — unresolvable `@/` aliases, a missing
  `toBeInTheDocument`, phantom implicit `any`, fixtures reported as missing fields they carry. It has
  contradicted a clean `tsc --noEmit` every time so far, once reporting ten errors in a file that does
  not exist anywhere in the repo. The gate's exit code is the truth.

## Design system

**Browser Support:** Baseline Widely available

- **Tokens:** `packages/brand/tokens.css`, transcribed from `design/_ds/shadcn-ui-design-system-591fc9cc-8b2d-436a-a84b-777a6a822312/tokens/`, then from `design/canvas/*.dc.html` wherever the drawn screens differ: the canvas wins. The closed set, and it has two cases, not one: a **role the set does not cover** takes the canvas's value as a new token (`--scroll-fade-min` for a scroll edge's fade, `--radius-sheet` for a bottom sheet's top corners — nothing in the file was within reach of either), while a **small delta from a role that already fits** spends the existing token and the difference is reported rather than tokenised (the pass-3 counter's 1-4px leading differences against `text-brand-lg`, `text-h1` and `text-note`). A value that is neither — no role and not drawn anywhere — is a gap for the user, never a new line. Every addition goes in its own block naming the boards it came from. `apps/web/src/styles/app.css` maps shadcn's semantic names onto it and zeroes Tailwind's stock palette, faces, weights and radii.
- **Utilities:** shadcn colours (`bg-accent`, `text-muted-foreground`), type roles (`text-ui`, `text-caption`, `text-h2`…), status `text-met` / `text-short` (a met gate, a pass mark), other tokens as `bg-(--surface-muted)`. Spacing is Tailwind's 4px step, and only steps that equal a token length pass. A new type role also goes in `apps/web/src/lib/utils.ts`, or `cn` reads it as a colour and drops one of the pair.
- **Collision:** a type role passed into a vendored component that already sets `text-sm` loses silently — both classes survive the plain `cn`, and Tailwind emits `text-sm` last. Put the role on a child (`confirm-dialog.tsx`'s `DialogTitle`, `agent-detail.tsx`'s Change button) or on a part that sets no size (`crumb-trail.tsx`). An `<input>` has no child, so there the role goes on important (`text-subtle!`, `team-table.tsx`'s search). The gate can't see any of it.
- **Gate:** `apps/web/src/styles/conformance.test.ts` — every class generates css, and app components (not `src/components/ui/`) spend only token values. Its scanner reads string literals inside a `cn(` body but not comments, so **a quote of any kind in a comment there — an apostrophe included** opens a string it never closes, and the rest of the file is scanned as class names. Its `closeParen` treats `"`, `'` and a backtick alike, so an innocent *"a question's height"* is enough; it surfaces as a *generates no css* failure naming words out of your prose. A class name held in a bare string const is invisible to it — declare one through `cn` to keep it seen. And **the gate checks a length against every `px` in the token file without caring what that value was for** — past about 130px nearly all of them are *widths* (`--menu-w` 236, `--dropdown-w` 246, `--select-w` 204, `--rate-field-w` 296), so a `max-h-59` passes because a menu is 236px wide. Conformance on paper, drift in fact. Prefer `flex-1` under an existing cap to picking a length the gate will wave through. The scanner is also **blind to lengths inside a media condition** — it only reads declarations ending in `;` — so a breakpoint in an `@custom-variant` is unchecked either way; read it off the theme (`theme(--breakpoint-sm)`) rather than typing a number, and accept the `biome-ignore` that `theme()` needs in CSS, since duplicating a breakpoint is the worse trade.
- **Adding a component:** `pnpm dlx shadcn@latest add <name> -c apps/web`, from the repo root. Without `-c` the CLI refuses with *Use the -c flag to specify a workspace*, and that includes the `info --json` probe the `shadcn` skill opens with.
- **A horizontal `ScrollFade` clips vertically too.** A computed `overflow-x` clips **both** axes, so a focused child's 2px outer ring is cut at the top and bottom of an `axis="x"` region — the same class of defect as a full-width row's ring inside a vertical one, which is what `--ring-focus-inset` exists for. On the horizontal axis the room is the fix: a half-step of padding on the scroll region, commented in place. Every `axis="x"` caller needs one or the other.
- **A comment can change the build.** Tailwind v4's source scan is plain text and over-includes comments, so naming a `@theme` variable inside one — even in CSS, even in a comment explaining the very rule below it — emits that variable into `:root`. A comment reading `--text-note` added 34 bytes to a bundle while changing nothing a browser paints. Name the role in prose instead (*two note-role lines*); the plain `:root` tokens like `--space-16` are safe, since they ship wholesale anyway.
- **Look:** Red Hat faces: Display (`font-display`, `font-heading`) for page/section headings and headline numbers, Mono (`font-mono`) for codes, policy numbers and file names, Text for everything else. Slate neutrals, green-700 met, orange-700 short; no dark set, no motion tokens.

## Constraints no config states

- **The platform limits that shape the build are written down, not here:** the free plan's 10 ms CPU and 100k Worker calls a day, static assets free and unlimited, D1's 100k rows written a day and 7-day Time Travel (`decisions.md` §Stack & hosting); SMTP over 587 or 465, one deployment per UM with no tenant id or slug (`spec/build-notes.md` §10); what the PRISM `.xlsx` may not carry past the admin's browser (§9, `spec/import.md`).
- **Counter taps batch client-side before they write** — hold-to-repeat against D1's daily write ceiling; `apps/web/src/components/agent/tap-ledger.ts` holds the flush window.
