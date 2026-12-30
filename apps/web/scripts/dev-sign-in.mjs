// mints a claim link for a seat in the local database, so signing in on the dev server needs no
// email. the link is the app's own invite path — it spends a real claim token and ends in a real
// session, so nothing here is a sign-in the app wouldn't otherwise do.
//
// local d1 only: every statement below is --local, and no flag points this at the deployed
// database. the seat goes back to `invited` so its claim link works again; claiming re-activates it.
// a live session is unaffected — seat status is read when a session is made, not on every request.
//
// vite.config.ts calls mintClaimLink to print a link as the dev server comes up. run on its own:
//   pnpm dev-sign-in [email]        (no email picks the um seat)

import { execFileSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

// the wrangler.jsonc binding, which is what the other db scripts name
const BINDING = "DB";
// claim-token.ts keys the verification row on this prefix plus the token's sha-256
const PREFIX = "seat-claim:";
// claim-token.ts's own ttl, restated because this file never imports worker code
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;

function d1(sql) {
	const out = execFileSync(
		"npx",
		[
			"wrangler",
			"d1",
			"execute",
			BINDING,
			"--local",
			"--json",
			"--command",
			sql,
		],
		{ encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
	);
	// wrangler answers one result object per statement; these are all single statements
	return JSON.parse(out)[0].results;
}

/** every seat in the local database, for naming what a missed email could have meant */
export function localSeats() {
	return d1("select email, role from user order by role, email");
}

/**
 * a fresh claim link for one seat, or null where the database holds no such seat. `origin` is the
 * dev server's, which only it knows. `unlessLive` leaves a seat with an unexpired session alone and
 * answers it with no link: minting sends the seat back to `invited`, and a seat nobody re-claims
 * stays that way under a session that still works — dropped from every list of active seats.
 */
export function mintClaimLink({ email, origin, unlessLive = false }) {
	// the um first when no one is named: it is the seat with every screen on it
	const pick = email
		? `where email = ${quote(email)}`
		: "order by case role when 'um' then 0 when 'admin' then 1 else 2 end, email limit 1";
	const [seat] = d1(`select id, email, name, role, status from user ${pick}`);
	if (!seat) return null;
	if (
		unlessLive &&
		seat.status === "active" &&
		d1(
			`select 1 from session where user_id = ${quote(seat.id)} and expires_at > ${Date.now()} limit 1`,
		).length > 0
	) {
		return { ...seat, link: null };
	}

	const token = randomBytes(32).toString("base64url");
	const identifier = PREFIX + createHash("sha256").update(token).digest("hex");
	const now = Date.now();

	d1(
		`delete from verification where identifier like ${quote(`${PREFIX}%`)} and value = ${quote(seat.id)}`,
	);
	d1(
		`insert into verification (id, identifier, value, expires_at, created_at, updated_at)
		 values (${quote(randomUUID())}, ${quote(identifier)}, ${quote(seat.id)}, ${now + TTL_MS}, ${now}, ${now})`,
	);
	// an active seat's claim link is refused as already used, so the seat waits to be claimed again
	d1(`update user set status = 'invited' where id = ${quote(seat.id)}`);

	const link = new URL("/claim", origin);
	link.searchParams.set("token", token);
	return { ...seat, link: link.toString() };
}

// run as a command rather than imported by the dev server
if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(process.argv[1]).href
) {
	const email = process.argv[2];
	const seat = mintClaimLink({
		email,
		origin: process.env.DEV_ORIGIN ?? "http://localhost:5173",
	});

	if (!seat) {
		const all = localSeats();
		console.error(
			email
				? `no seat with the email ${email}.`
				: "no seats in the local database.",
		);
		if (all.length > 0) {
			console.error("\nseats here:");
			for (const row of all) console.error(`  ${row.email}  (${row.role})`);
		} else {
			console.error(
				"run pnpm seed-demo, or pnpm first-um against the dev server.",
			);
		}
		process.exit(1);
	}

	console.log(`\n${seat.name} — ${seat.email} (${seat.role})`);
	if (seat.status === "closed") {
		console.log("this seat was closed; the link reopens it.");
	}
	console.log(`\n${seat.link}\n`);
	console.log("open it, choose Continue with email, and you are signed in.\n");
}
