# Contributing to unitpace

For self-hosting and production deployment, see [README.md](README.md) and
[.github/workflows/deploy.yml](.github/workflows/deploy.yml).

## Prerequisites

- **Node.js** 24.24.0 or newer
- **pnpm** `12.31.0` (pinned by `packageManager` in [package.json](package.json); install pnpm
  directly rather than through Corepack)

## Workspace layout

| Workspace             | Purpose                                                                                                                       |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`            | Main app: TanStack Start (SPA mode) on Cloudflare Workers, D1 + Drizzle ORM, Better Auth, Tailwind CSS v4 + shadcn primitives |
| `apps/emails-preview` | Local React Email preview harness (`pnpm dev:emails-preview`, port `3001`)                                                    |
| `packages/brand`      | Design tokens (`tokens.css`) and default icons copied into `apps/web/public/` by `brand-sync`                                 |
| `packages/emails`     | React Email templates prerendered at build time so the Worker never renders React for mail                                    |

## Install and local setup

```sh
pnpm install
cp apps/web/.dev.vars.example apps/web/.dev.vars
```

Edit `apps/web/.dev.vars` and set a local `BETTER_AUTH_SECRET` (at least 32 characters, e.g.
`openssl rand -base64 32`). Keep `BETTER_AUTH_URL=http://localhost:5128`. Leave `SMTP_HOST` and
`GOOGLE_CLIENT_ID` unset for local development. Sign-in links print to the terminal and emails log
instead of sending.

Apply local D1 migrations and seed synthetic demo data:

```sh
pnpm db:migrate:local
pnpm --filter web seed-demo
```

To reset demo data at any time without wiping your local UM seat, run `pnpm --filter web wipe-demo`
(or re-run `seed-demo`, which wipes demo rows first).

## Running locally

```sh
pnpm dev
```

The dev server is pinned to `http://localhost:5128` (`strictPort: true` in
[apps/web/vite.config.ts](apps/web/vite.config.ts)) so OAuth redirect URLs do not drift.

To create a local UM seat on a fresh database, set `SETUP_TOKEN` in `apps/web/.dev.vars` and run:

```sh
SETUP_TOKEN="<your-token>" pnpm first-um http://localhost:5128 "Sample Manager" um@example.invalid 70100000
```

To mint a fresh local sign-in link for the UM or any seeded seat without sending email:

```sh
DEV_ORIGIN=http://localhost:5128 pnpm dev-sign-in
DEV_ORIGIN=http://localhost:5128 pnpm dev-sign-in <seat-email>
```

To preview email templates locally:

```sh
pnpm dev:emails-preview
```

## Checks and build gate

Run the full gate before opening a pull request:

```sh
pnpm check
pnpm build
git diff --exit-code -- apps/web/src/routeTree.gen.ts
```

- `pnpm check`: Vite+ format, lint, and type-aware checks (`vp check`), Cloudflare Worker type sync
  (`wrangler types --check --env-file .dev.vars.example`), TypeScript (`tsc --noEmit`), and the
  full Vitest suite (`vp test`) against real local D1 via `wrangler`'s `getPlatformProxy`.
- `pnpm build`: syncs brand icons, regenerates `apps/web/src/routeTree.gen.ts`, and builds the
  SPA + Worker bundle. If you added or renamed routes, run `pnpm --filter web exec tsc --noEmit`
  again after `pnpm build`.
- Scoped test run while iterating: `pnpm --filter web exec vp test <path>`. Always include
  `apps/web/src/client-privacy.test.ts` whenever you touch `apps/web/src/db/schema.ts`.
- After editing email templates in `packages/emails/src/`, regenerate the prerendered strings with
  `pnpm --filter emails generate`.
- After editing `apps/web/wrangler.jsonc` or `apps/web/.dev.vars.example`, regenerate Worker types
  with `pnpm cf-typegen`.
- For schema changes, generate a named migration with
  `pnpm db:generate --name=<description>` and inspect the generated `.sql` file before
  committing (see [.claude/CLAUDE.md](.claude/CLAUDE.md) for D1 `CHECK` rebuild and `ON DELETE`
  hazards).

## Architecture and specs

Product behavior, carrier import rules, and design decisions live in:

- [decisions.md](decisions.md): current decisions and rationale
- [spec/product.md](spec/product.md): roles, navigation, and screen specifications
- [spec/domain.md](spec/domain.md): entities, keys, enums, and domain rules
- [spec/metrics.md](spec/metrics.md): metric definitions and sources
- [spec/import.md](spec/import.md): PRISM `.xlsx` parser rules and carrier edge cases
- [spec/build-notes.md](spec/build-notes.md): implementation traps and failure modes

Do not commit real PRISM exports, real agent codes, policy numbers, or client names to fixtures or
docs. All test and demo fixtures must use synthetic data.
