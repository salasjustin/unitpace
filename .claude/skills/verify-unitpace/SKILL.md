---
name: verify-unitpace
description: Verify a unitpace change end to end. Runs the gate, rebuilds local D1, starts the dev server on port 5128, signs in, and walks the agent and UM screens at 375 and 1440. Use before handing a change over, or to see a change working.
---

# Verify unitpace

Run from the repo root, one step at a time; stop and report at the first red step. Nothing here touches
the remote database.

## 1. The gate

1. `pnpm check` — Vite+ (`vp check`), typecheck and the suite (70–95 s; `.claude/CLAUDE.md` → Gates).
2. `pnpm build`, then `pnpm --filter web exec tsc --noEmit` again: `pnpm check` typechecks a stale
   `routeTree.gen.ts`, and only the build regenerates it.

Red here is the result. A scoped run is `pnpm --filter web exec vp test <path>`, and a change to
`schema.ts` needs `src/client-privacy.test.ts` in scope.

## 2. Local D1

1. `pnpm db:generate` — must report no schema changes. A change that does generate one: read the
   migration and grep it for `__new_` (`.claude/CLAUDE.md` → Gates).
2. `pnpm db:migrate:local`
3. `pnpm --filter web seed-demo` — the unit's demo agents, activities and production.

For a clean slate, the `reset` skill empties every table and re-creates the UM seat instead.

## 3. Dev server

`pnpm dev` from the root. The port is pinned to 5128 with `strictPort` (`apps/web/vite.config.ts`), so a
busy port is a refusal to start rather than a move. Curl it before driving a browser:
`curl -s -o /dev/null -w '%{http_code}' http://localhost:5128/`. Leave it running in the background and
read its output for errors.

## 4. Sign in

`DEV_ORIGIN=http://localhost:5128 pnpm dev-sign-in` prints a claim link for the UM
(`apps/web/scripts/dev-sign-in.mjs`). Open it in the browser. For an agent, pass a seat's email:
`pnpm dev-sign-in <email>` (the script lists the seats when the email matches none). The agent screens
need a seat that has an agent code, so sign in as an agent seat, not the UM. Claiming spends the link
and the seat's session replaces any earlier one, so mint again when a flow signs out.

## 5. Flows to walk, at 375 and 1440

Drive the page with chrome-devtools (`emulate` to 375×812 and 1440×900), reading `spec/product.md` for
what each screen must carry. Read the console and the network list after each flow; an error there is a
finding even when the screen looks right.

**As an agent**
- **Home** — the *Approaches* counter with its four presses (*Approach*, *+ Sell*, *+ Hire*, *+ Invite*):
  tap each, hold one to see it repeat, then *Undo*. The count and its split under each press move, and
  taps flush to the server after the batch window (`apps/web/src/components/agent/tap-ledger.ts`),
  so reload and confirm the counts held. No points show anywhere.
- **Log an activity** — log one from Home's activity entry and confirm it lands in History (`/agent/activity`)
  and in the funnel.

**As the UM**
- **Team** (`/team`) — the agent table, then an agent's page (`/team/<agent code>`).
- **Update › Reports** and **Update › Persistency** — the Update tabs; Persistency opens on last
  month, shows *N of M entered*, and carries the amber mark beside *Update* while a rate is missing.
- **Production** (`/sales`) — month to date and year to date, *Production by agent*, the Roots view at 1440 and
  the list at 375.

At 375 the agent has a tab bar and the UM a drawer; at 1440 both have a sidebar.

## 6. Proof

Save screenshots and notes outside the repo, in a fresh directory under `/tmp` (for example
`/tmp/verify-unitpace/<change>/<screen>-375.png`), or under a gitignored path such as `.wrangler/`.
Never commit them. Report which flows were walked at which width, and name any left unwalked.
