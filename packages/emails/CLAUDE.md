# emails

React Email templates, workspace member `emails`. Exports raw source; apps/web's bundler compiles it. Previewed by `apps/emails-preview` (`pnpm dev:emails-preview`, port 3001) — add a preview entry there with each template.

- **two entries:** `emails/fill` (`src/fill.ts`) is the worker's: prerendered strings + `fillSeatInvite`/`fillSignIn`, no react. `emails` (`src/index.ts`) is `renderEmail` + the tsx templates, for the preview app and the generate step only — a live render costs ~7–9 ms of the worker's 10 ms CPU and ~266 KiB gzip.
- **prerendering:** `pnpm --filter emails generate` renders each template's `fromView` with `{{slot}}` placeholders into `src/prerendered.gen.ts` (checked in). After any template, component or theme change, regenerate; `fill.test.ts` fails on stale strings.
- **shape:** `templates/<name>.tsx` exports `IData`, `fromView(view)` and `template(data) => { node, subject }`. Data → view (every printed slot as a string) and the subject live in react-free `src/views.ts`, shared by both entries. Every view value is a slot, so formatting (plurals) happens in the view, never in the jsx.
- **values:** styles are inline literals from `src/theme.ts`, keyed by token name in `packages/brand/tokens.css` (clients ignore css vars). A value not in `theme.ts` comes from `tokens.css` or is a gap, never picked.
- **branding comes in as data** (unit name, sender name); nothing per-unit hardcoded. No images or fetched fonts.
