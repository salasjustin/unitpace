# unitpace

A self-hosted web app for a Pru Life UK insurance unit in the Philippines. Agents log their day's
activity and client funnel on their phones (approaches, scheduled appointments, presentations,
closes, submissions, and the unit's own activities). The unit manager reads the funnel, runs
activity challenges, tracks recruits from career preview to coding, and ranks the unit on Pru's
issued production imported weekly from PRISM `.xlsx` exports.

Each unit runs its own single-tenant deployment on its own Cloudflare account and domain (for
example, `pru.example.com`), keeping activity and PRISM data inside that account under RA 10173.

## Deploy your unit

unitpace runs as a static SPA plus server functions on Cloudflare Workers (free plan), Cloudflare D1
for storage, and Cloudflare R2 for profile photos. Static page loads are free and unlimited; only
API, auth, setup, and photo requests hit the Worker.

### 1. Fork or clone this repository

Fork `salasjustin/unitpace` (or copy it into a private repository for your unit).

### 2. Create Cloudflare resources

In your Cloudflare account (via dashboard or `cf`):

```sh
pnpm install
pnpm --filter web exec cf d1 create --name unitpace --primary-location-hint apac
pnpm --filter web exec cf r2 buckets create --name unitpace-photos --location-hint apac
```

(Change the location hint if your unit operates outside Asia-Pacific.)

Update [apps/web/cloudflare.config.ts](apps/web/cloudflare.config.ts) (or set the matching
repository variables in Step 4):

1. Replace the default UUID in `D1_DATABASE_ID` with the `uuid` returned by `cf d1 create`.
2. Uncomment and set `domains` to your own custom domain (required because `workersDev` is off):

```ts
domains: ["pru.example.com"],
```

### 3. Set unit branding (optional)

- **Unit name:** Set the build-time environment variable `VITE_UNIT_NAME` (for GitHub Actions, add
  a repository variable named `UNIT_NAME`). When unset, the app defaults to `unitpace`.
- **Unit logo:** Replace the icon files in [packages/brand/icons/](packages/brand/icons/).
  `brand-sync` copies them into `apps/web/public/` before every build.

### 4. Deploy

Deploy first so the Worker exists in your Cloudflare account before attaching secrets in Step 5
(or pass `--secrets-file <path>` on your first `cf deploy --prebuilt` run).

**With GitHub Actions** ([.github/workflows/deploy.yml](.github/workflows/deploy.yml)):

Add two repository secrets and any optional repository variables, then push to `main` (or trigger
the `deploy` workflow manually):

- Secret `CLOUDFLARE_API_TOKEN`: API token with Workers Scripts, D1, and R2 edit permissions.
- Secret `CLOUDFLARE_ACCOUNT_ID`: your Cloudflare account ID.
- Variable `UNIT_NAME` (optional): your unit's display name passed as `VITE_UNIT_NAME`.
- Variable `CLOUDFLARE_D1_DATABASE_ID` (optional): your D1 database `uuid` if you left the default
  in `apps/web/cloudflare.config.ts`.
- Variable `CLOUDFLARE_DOMAIN` (optional): your bare custom domain (for example, `pru.example.com`)
  if you left `domains` commented out in `apps/web/cloudflare.config.ts`.

**Or from your machine:**

```sh
pnpm db:migrate:remote
VITE_UNIT_NAME="North Unit" pnpm deploy
```

If you did not commit your D1 UUID or custom domain in `apps/web/cloudflare.config.ts`, pass
`CLOUDFLARE_D1_DATABASE_ID` (and `CLOUDFLARE_DOMAIN`) in front of those commands. `pnpm deploy`
runs `sync-brand` and `build` with `VITE_UNIT_NAME` before deploying to Cloudflare.

### 5. Configure Worker secrets

Set the runtime secrets documented in [apps/web/.dev.vars.example](apps/web/.dev.vars.example) on
your deployed Worker:

```sh
pnpm --filter web exec cf workers secrets update BETTER_AUTH_SECRET --worker unitpace
pnpm --filter web exec cf workers secrets update BETTER_AUTH_URL --worker unitpace
```

- `BETTER_AUTH_SECRET`: random 32+ byte secret (`openssl rand -base64 32`).
- `BETTER_AUTH_URL`: your exact public origin with no trailing slash (for example,
  `https://pru.example.com`). Must match the custom domain in `cloudflare.config.ts`.
- **Email sign-in & invites (SMTP, port 587 or 465):** set `SMTP_HOST`, `SMTP_PORT` (`587` for
  STARTTLS or `465` for TLS; Workers block port 25), `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, and
  optional `SMTP_FROM_NAME`. Always set `SMTP_HOST` in production: when unset, full sign-in links
  and codes are written to Worker logs instead of sent.
- **Google sign-in (optional):** set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and register
  `https://<your-domain>/api/auth/callback/google` as an authorized redirect URI in Google Cloud.
  Leave unset to hide the Google button and use emailed links/codes only.
- **One-time bootstrap token:** set a temporary `SETUP_TOKEN` (`openssl rand -hex 24`) to create
  the first unit manager seat.

### 6. Create the first unit manager seat

Run the one-time setup script against your live deployment, then remove `SETUP_TOKEN`:

```sh
SETUP_TOKEN="<your-setup-token>" pnpm first-um https://pru.example.com "Your Name" um@example.com 70100001
pnpm --filter web exec cf workers secrets delete SETUP_TOKEN --worker unitpace
```

Open the printed claim link (or the invite email) to attach your sign-in method. From there, invite
your admin and agents from **Team** and upload your first PRISM `.xlsx` exports on **Reports**,
under **Update**.

## Roles and screens

| Role | Screens |
|---|---|
| **Agent** (phone-first) | **Home** (Approaches counter, *Schedule an appointment*, *Log activity*, *Recruits signed up*, running challenge lines), **Clients**, **History**, **Recruits** (join link & QR), **Production** (issued sales, promotion gates, unit leaderboard), **Profile** |
| **Leader** (any agent with downlines) | All agent screens plus **My team** (view-only table and genealogy tree) |
| **Unit manager & admin** (desktop-first) | **Production** (team target, agent table & Roots visual, plan mix, Jan-Dec chart, recent issued sales), **Team** (roster table, tree, invites, inactive tags), **Challenges** (presets & custom composer), **Recruits** (list, journey ticks, requirements, sessions), **Plans**, **Activities** (sales/recruitment funnels, unit events, catalogue, occupation sweep), **Update** (weekly PRISM `.xlsx` import & monthly persistency entry) |
| **Recruit** | Signed-out invite & sign-up via an agent's link or QR, then **Where you are** (`/recruit`) showing completed groups, current step, and scheduled sessions |

Sign-in is invite-only for seats (Google or emailed link and code). Recruits sign up only through
an active agent's link or QR.

## Contributing and documentation

- **Local setup, tests, and pull requests:** see [CONTRIBUTING.md](CONTRIBUTING.md).
- **Architecture and product rules:** [decisions.md](decisions.md),
  [spec/product.md](spec/product.md), [spec/metrics.md](spec/metrics.md),
  [spec/domain.md](spec/domain.md), [spec/import.md](spec/import.md), and
  [spec/build-notes.md](spec/build-notes.md).
- **License:** [MIT](LICENSE).
