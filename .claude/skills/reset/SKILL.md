---
name: reset
description: Reset the local D1 database to a clean demo state — every row gone (the um's own imports and challenges included), the um seat re-created through first-time setup, demo data reseeded, and a fresh sign-in link printed. Local only. Use when the user asks to reset, wipe or clean the local database.
disable-model-invocation: true
---

# Reset the local database

`pnpm wipe-demo` is not a reset: it keeps the um seat and everything tied to it (carrier imports,
persistency, challenges). This skill empties every table, then rebuilds the unit the way a new
deployment gets it. It never touches the remote database — every command below is `--local`.

Run from `apps/web`, one step at a time; stop and report if a step fails.

1. **Dev server up.** Step 4 posts to it. Check `lsof -iTCP:5128 -sTCP:LISTEN`; if nothing listens,
   ask the user to start `pnpm dev` and wait.

2. **Migrations current.** `pnpm exec vp run db:migrate:local`.

3. **Empty every table**, keeping the schema and `d1_migrations`. `defer_foreign_keys` lets the
   deletes run in any order inside the one batch:

   ```bash
   npx wrangler d1 execute DB --local --json --command "select name from sqlite_master where type='table' and name not like 'sqlite_%' and name not like '_cf_%' and name <> 'd1_migrations'" \
     | python3 -c "import json,sys; print('PRAGMA defer_foreign_keys = true;'); [print(f'DELETE FROM \"{r[\"name\"]}\";') for r in json.load(sys.stdin)[0]['results']]" \
     > "$TMPDIR/wipe-all.sql"
   npx wrangler d1 execute DB --local --file="$TMPDIR/wipe-all.sql"
   ```

   Use the session scratchpad instead of `$TMPDIR` when one is listed.

4. **Re-create the um seat** through first-time setup, as production does (`scripts/first-um.mjs`).
   The test um is Sample Manager, `um@example.invalid`, agent code `70100000`, unless the
   user names another:

   ```bash
   SETUP_TOKEN=$(grep '^SETUP_TOKEN=' .dev.vars | cut -d= -f2- | tr -d '"') \
     node scripts/first-um.mjs http://localhost:5128 "Sample Manager" um@example.invalid 70100000
   ```

   It prints the claim link: that is the user's new sign-in, since step 3 ended every session.

5. **Reseed the demo.** `pnpm seed-demo`.

6. **Confirm** with one count query — users, `activity`, `client`, `nap_row`,
   `persistency_entry` — and report the counts and the claim link from step 4.
