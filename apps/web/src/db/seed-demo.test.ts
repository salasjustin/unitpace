import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { and, eq, gt, isNotNull, lt, ne } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { removeActivityInput } from "@/activity/activity-inputs";
import { myChallengeInput } from "@/agent/agent-inputs";
import { personName } from "@/carrier/person-name";
import {
	deleteChallengeGroupInput,
	deleteChallengeRowInput,
} from "@/challenge/challenge-inputs";
import { readRunningChallenges } from "@/challenge/running-challenges.server";
import { scoreChallenge } from "@/challenge/score-challenge.server";
import { clientRefInput } from "@/clients/clients-inputs";
import { manilaDate } from "@/lib/manila-day";
import { readRecruit, readRecruits } from "@/recruit/recruit-record.server";
import { startD1 } from "@/testing/d1";
import { createDb, type Db } from "./client";
import {
	activity,
	challenge,
	challengeGroup,
	challengeMember,
	challengeRow,
	client,
	joinLink,
	recruit,
	recruitItem,
	recruitSession,
	recruitSessionMember,
	user,
} from "./schema";

const script = fileURLToPath(
	new URL("../../scripts/seed-demo.mjs", import.meta.url),
);

function run(args: string[], env: Record<string, string> = {}): string {
	return execFileSync(process.execPath, [script, ...args], {
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
		env: { ...process.env, ...env },
	});
}

function runFailing(
	args: string[],
	env: Record<string, string> = {},
): { status: number; stdout: string; stderr: string } {
	try {
		run(args, env);
	} catch (error) {
		return error as { status: number; stdout: string; stderr: string };
	}
	throw new Error(`expected a non-zero exit from ${args.join(" ")}`);
}

/** the executable statements, without the comment lines wrangler ignores */
function sql(output: string): string[] {
	return output
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line.length > 0 && !line.startsWith("--"));
}

/**
 * the only handles a wipe statement may reach its rows by: the invented agent codes' prefix, the
 * invented ids and the invented uuids' version-8 prefix. anything else is a statement that would
 * take a real unit's rows with it.
 */
const DEMO_SCOPES = [/'701000%'/, /'demo-/, /'00000000-0000-8000-%'/];

/** the deletes and updates, past the pragma that carries no scope of its own */
function writes(output: string): string[] {
	return sql(output).filter((s) => !s.startsWith("PRAGMA"));
}

describe("seed-demo --wipe", () => {
	it("writes no row while it clears", () => {
		const statements = sql(run(["--wipe"]));

		expect(statements.filter((s) => s.startsWith("INSERT"))).toEqual([]);
	});

	it("scopes every statement to demo rows", () => {
		const statements = writes(run(["--wipe"]));

		expect(statements.length).toBeGreaterThan(0);
		expect(statements.filter((s) => !/ WHERE /.test(s))).toEqual([]);
		expect(
			statements.filter((s) => !DEMO_SCOPES.some((scope) => scope.test(s))),
		).toEqual([]);
	});

	it("clears the tables pointing at a demo agent before the agent row goes", () => {
		const statements = sql(run(["--wipe"]));
		const agentGone = statements.findIndex((s) =>
			s.startsWith("DELETE FROM agent "),
		);

		for (const table of [
			"persistency_entry",
			"activity_variant_choice",
			"activity",
			"client",
			"challenge_member",
			"join_link",
			"recruit",
		]) {
			const cleared = statements.findIndex((s) =>
				s.startsWith(`DELETE FROM ${table} `),
			);
			expect(cleared, `${table} is not in the wipe`).toBeGreaterThan(-1);
			expect(cleared, `${table} is cleared after the agent`).toBeLessThan(
				agentGone,
			);
		}
	});

	it("is the seed's own delete block, statement for statement", () => {
		const wipe = sql(run(["--wipe"]));
		const seed = sql(run(["2026-09-18"]));

		expect(seed.slice(0, wipe.length)).toEqual(wipe);
	});
});

/** the tables the seed's own rows land in, past the delete block it opens with */
function insertedTables(output: string): string[] {
	const tables = sql(output).flatMap(
		(s) => /^INSERT INTO "?(\w+)"? /.exec(s)?.[1] ?? [],
	);
	return [...new Set(tables)].sort();
}

/** one seeded activity, as much of it as the current view reads */
interface SeededActivity {
	id: string;
	step: string | null;
	supersedes: string | null;
	removal: boolean;
}

/** the seeded activities, in the insert's own column order */
function seededActivities(output: string): SeededActivity[] {
	return sql(output).flatMap((line) => {
		const values = /^INSERT INTO activity \(.*\) VALUES \((.*)\);$/
			.exec(line)?.[1]
			?.split(", ")
			.map((value) => (value === "NULL" ? null : value.replace(/^'|'$/g, "")));
		if (!values) return [];
		const [id, , , step, , , , , , supersedes, removal] = values;
		return [
			{
				id: id ?? "",
				step: step ?? null,
				supersedes: supersedes ?? null,
				removal: removal === "1",
			},
		];
	});
}

/** each funnel step's rows as the current view holds them: no superseded row, no removal */
function currentSteps(output: string): Record<string, number> {
	const rows = seededActivities(output);
	const superseded = new Set(rows.map((row) => row.supersedes));
	const steps: Record<string, number> = {};
	for (const row of rows) {
		if (row.removal || superseded.has(row.id) || row.step === null) continue;
		steps[row.step] = (steps[row.step] ?? 0) + 1;
	}
	return steps;
}

describe("the demo unit's days", () => {
	it("writes only the tables the demo unit lives in", () => {
		expect(insertedTables(run(["2026-09-18"]))).toEqual([
			"activity",
			"activity_variant_choice",
			"agent",
			"challenge",
			"challenge_group",
			"challenge_member",
			"challenge_row",
			"challenge_row_rule",
			"challenge_row_variant",
			"client",
			"join_link",
			"recruit",
			"recruit_item",
			"recruit_session",
			"recruit_session_member",
			"user",
		]);
	});

	it("falls down the funnel across its four logged steps", () => {
		const {
			approached = 0,
			presented = 0,
			closed = 0,
			submitted = 0,
		} = currentSteps(run(["2026-09-18"]));

		expect(approached).toBeGreaterThan(presented);
		expect(presented).toBeGreaterThan(closed);
		expect(closed).toBeGreaterThan(submitted);
		// every step draws on every screen; a zero one reads as a screen with nothing in it
		expect(submitted).toBeGreaterThan(0);
	});

	// the app never holds a client's real name, and a demo alias shaped like one teaches the
	// opposite to whoever reads the screen
	it("names every client and referrer by an alias no one could take for a full name", () => {
		const aliases = sql(run(["2026-09-18"])).flatMap((line) => {
			const values = /^INSERT INTO client \(.*\) VALUES \((.*)\);$/.exec(
				line,
			)?.[1];
			if (!values) return [];
			// alias and referrer_alias, the third and seventh columns; an apostrophe in one is doubled
			// in the literal
			const cells = values.match(/'(?:[^']|'')*'|NULL|\d+/g) ?? [];
			return [cells[2], cells[6]].flatMap((cell) =>
				cell?.startsWith("'") ? [cell.slice(1, -1).replace(/''/g, "'")] : [],
			);
		});

		expect(aliases.length).toBeGreaterThan(0);
		expect(
			aliases.filter((alias) =>
				/^\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+)+$/u.test(alias),
			),
		).toEqual([]);
	});
});

const manilaToday = new Intl.DateTimeFormat("en-CA", {
	timeZone: "Asia/Manila",
}).format(new Date());
const manilaYesterday = new Date(`${manilaToday}T00:00:00Z`);
manilaYesterday.setUTCDate(manilaYesterday.getUTCDate() - 1);

describe("seed-demo --remote", () => {
	it("builds nothing without the confirmation", () => {
		const failed = runFailing(["--remote", "--wipe"]);

		expect(failed.status).toBe(2);
		expect(failed.stdout).toBe("");
	});

	it("builds nothing when the confirmation is yesterday's date", () => {
		expect(
			runFailing(["--remote", "--wipe"], {
				CONFIRM_REMOTE: manilaYesterday.toISOString().slice(0, 10),
			}).status,
		).toBe(2);
	});

	// the refusal is the whole guard: a message carrying the passing command is a paste away from
	// the run it exists to stop
	it("refuses with the format and no command to run", () => {
		const { stderr } = runFailing(["--remote", "--wipe"]);

		expect(stderr).toContain("yyyy-mm-dd");
		expect(stderr).not.toMatch(/CONFIRM_REMOTE=|pnpm |node |wrangler /);
	});

	it("builds the same sql as the local run once today confirms it", () => {
		expect(run(["--remote", "--wipe"], { CONFIRM_REMOTE: manilaToday })).toBe(
			run(["--wipe"]),
		);
	});
});

/**
 * a real unit sharing the database with the demo one: an imported agent, their seat, a client and
 * two activities, one logged with a variant.
 */
const REAL_UNIT = [
	"INSERT INTO agent (agent_code) VALUES ('72000001');",
	`INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at, role, status, agent_code) VALUES ('real-1', 'Real Agent', 'real@example.invalid', 0, 0, 0, 'agent', 'active', '72000001');`,
	"INSERT INTO persistency_entry (agent_code, month, rate, entered_by) VALUES ('72000001', '2026-08', 0.91, 'real-1');",
	"INSERT INTO client (id, agent_code, alias) VALUES ('real-client-1', '72000001', 'Real alias');",
	"INSERT INTO activity (id, agent_code, activity_date, funnel_step, recorded_by, client_id) VALUES ('real-act-1', '72000001', '2026-09-17', 'presented', 'client_move', 'real-client-1');",
	"INSERT INTO activity (id, agent_code, activity_date, activity_type_id, recorded_by) VALUES ('real-act-2', '72000001', '2026-09-17', 'post', 'agent');",
	"INSERT INTO activity_variant_choice (activity_id, variant_id) VALUES ('real-act-2', 'post-where-fb-wall');",
	`INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at, role, status) VALUES ('real-recruit-user-1', 'Real Recruit', 'real.recruit@example.invalid', 1, 0, 0, 'recruit', 'active');`,
	"INSERT INTO recruit (id, user_id, invited_by, via, signed_up_on) VALUES ('real-recruit-1', 'real-recruit-user-1', '72000001', 'link', '2026-09-17');",
	"INSERT INTO join_link (agent_code, token, created_on) VALUES ('72000001', 'real-join-token', '2026-09-17');",
	"INSERT INTO recruit_session (id, item_id, held_on, created_on) VALUES ('real-session-1', 'career-preview-attended', '2026-09-20', '2026-09-17');",
	"INSERT INTO recruit_session_member (session_id, recruit_id) VALUES ('real-session-1', 'real-recruit-1');",
	"INSERT INTO recruit_session (id, item_id, held_on, created_on) VALUES ('real-session-2', 'exam-sitting', '2026-10-02', '2026-09-17');",
	// the id crypto.randomUUID mints, version 4, which the demo prefix never matches
	"INSERT INTO challenge (id, title, start_date, end_date) VALUES ('1f0e2d3c-4b5a-4968-8776-655443322110', 'Real challenge', '2026-09-01', '2026-09-30');",
	"INSERT INTO challenge_member (challenge_id, agent_code) VALUES ('1f0e2d3c-4b5a-4968-8776-655443322110', '72000001');",
];

/** a challenge an earlier seed wrote, named by its preset where the seed now writes a uuid */
const EARLIER_SEED = [
	"INSERT INTO challenge (id, title, start_date, end_date) VALUES ('demo-challenge-running-man', 'September Running Man', '2026-08-29', '2026-09-28');",
	"INSERT INTO challenge_row (id, challenge_id, funnel_step, points_each, sort_order) VALUES ('demo-challenge-running-man-row-01', 'demo-challenge-running-man', 'approached', 1, 0);",
];

/**
 * what a demo session hangs off the demo unit — none of it the seed's, and every agent-keyed row
 * blocks its agent. a demo agent logs, takes a row back and starts a client; the real agent tags a
 * demo agent as their helper
 */
const DEMO_SESSION = [
	"INSERT INTO persistency_entry (agent_code, month, rate, entered_by) VALUES ('70100001', '2026-08', 0.88, 'demo-70100002');",
	"INSERT INTO activity (id, agent_code, activity_date, activity_type_id, recorded_by) VALUES ('sess-act-1', '70100001', '2026-09-18', 'booth', 'agent');",
	"INSERT INTO activity_variant_choice (activity_id, variant_id) VALUES ('sess-act-1', 'booth-finsem');",
	"INSERT INTO activity (id, agent_code, activity_date, activity_type_id, recorded_by, supersedes_id, removal) VALUES ('sess-act-2', '70100001', '2026-09-18', 'booth', 'agent', 'sess-act-1', 1);",
	"INSERT INTO client (id, agent_code, alias) VALUES ('sess-client-1', '70100003', 'Session alias');",
	"INSERT INTO activity (id, agent_code, activity_date, funnel_step, recorded_by, client_id) VALUES ('sess-act-3', '70100003', '2026-09-18', 'presented', 'client_move', 'sess-client-1');",
	"INSERT INTO activity (id, agent_code, activity_date, activity_type_id, recorded_by, helped_by) VALUES ('real-act-3', '72000001', '2026-09-18', 'practice-meeting', 'agent', '70100005');",
	`INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at, role, status) VALUES ('sess-recruit-user-1', 'Session Recruit', 'session.recruit@example.invalid', 0, 0, 0, 'recruit', 'active');`,
	"INSERT INTO recruit (id, user_id, invited_by, via, signed_up_on) VALUES ('sess-recruit-1', 'sess-recruit-user-1', '70100004', 'qr', '2026-09-18');",
	"INSERT INTO recruit_item (recruit_id, item_id, done_on) VALUES ('sess-recruit-1', 'career-preview-attended', '2026-09-18');",
	"INSERT INTO recruit_session (id, item_id, held_on, place, created_on) VALUES ('sess-session-1', 'exam-sitting', '2026-09-25', 'Makati', '2026-09-18');",
	"INSERT INTO recruit_session_member (session_id, recruit_id) VALUES ('sess-session-1', 'sess-recruit-1'), ('sess-session-1', 'demo-recruit-05');",
	"INSERT INTO recruit_session_member (session_id, recruit_id) VALUES ('real-session-1', 'sess-recruit-1');",
];

/**
 * the um seat first-um made, on a code inside the demo prefix, and a prism import it ran that
 * reached the demo codes. the seat is not the seed's; its import points at it by imported_by, and
 * its own approach and the helper credit it earned on a real presentation are its own too
 */
const UM_IN_DEMO_RANGE = [
	"INSERT INTO agent (agent_code) VALUES ('70100000');",
	`INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at, role, status, agent_code) VALUES ('um-1', 'The Um', 'um@example.invalid', 0, 0, 0, 'um', 'active', '70100000');`,
	"INSERT INTO carrier_snapshot (id, report_type, puller_code, puller_name, branch, coverage_from, coverage_to, imported_by) VALUES ('snap-1', 'NAP', '70100000', 'The Um', 'Branch', '2026-09-01', '2026-09-18', 'um-1');",
	"INSERT INTO snapshot_agent (snapshot_id, agent_code) VALUES ('snap-1', '70100001'), ('snap-1', '72000001');",
	"INSERT INTO nap_row (policy_number, transaction_date, account_type, contract_type_code, agent_code, agent_name, api, cc_credit, snapshot_id) VALUES ('P-1', '2026-09-10', 'IS', 'X1', '70100001', 'Renato Lazaro', 1000, 1, 'snap-1'), ('P-2', '2026-09-10', 'IS', 'X1', '72000001', 'Real Agent', 2000, 1, 'snap-1');",
	"INSERT INTO activity (id, agent_code, activity_date, funnel_step, recorded_by) VALUES ('um-act-1', '70100000', '2026-09-17', 'approached', 'agent');",
	"INSERT INTO activity (id, agent_code, activity_date, funnel_step, recorded_by, client_id, helped_by) VALUES ('um-helped-1', '72000001', '2026-09-18', 'presented', 'client_move', 'real-client-1', '70100000');",
	`INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at, role, status) VALUES ('um-recruit-user-1', 'Um Recruit', 'um.recruit@example.invalid', 1, 0, 0, 'recruit', 'active');`,
	"INSERT INTO recruit (id, user_id, invited_by, via, signed_up_on) VALUES ('um-recruit-1', 'um-recruit-user-1', '70100000', 'link', '2026-09-18');",
	"INSERT INTO join_link (agent_code, token, created_on) VALUES ('70100000', 'um-join-token', '2026-09-18');",
];

describe("the wipe against a real d1", () => {
	let d1: Awaited<ReturnType<typeof startD1>>;

	async function exec(statements: string[]) {
		await d1.d1.batch(statements.map((s) => d1.d1.prepare(s)));
	}

	async function keys(query: string): Promise<string[]> {
		const { results } = await d1.d1.prepare(query).all<{ key: string }>();
		return results.map((row) => row.key);
	}

	beforeAll(async () => {
		d1 = await startD1();
		await exec(sql(run(["2026-09-18"])));
		await exec(REAL_UNIT);
		await exec(DEMO_SESSION);
		await exec(UM_IN_DEMO_RANGE);
		await exec(EARLIER_SEED);
		// the act: a throw here is the foreign key the wipe deleted out of order
		await exec(sql(run(["--wipe"])));
	}, 30_000);

	afterAll(async () => {
		await d1.dispose();
	});

	it("leaves no demo row behind", async () => {
		expect(
			await keys("SELECT agent_code AS key FROM agent ORDER BY 1"),
		).toEqual(["70100000", "72000001"]);
		expect(await keys(`SELECT id AS key FROM "user" ORDER BY 1`)).toEqual([
			"real-1",
			"real-recruit-user-1",
			"um-1",
			"um-recruit-user-1",
		]);
		expect(await keys("SELECT id AS key FROM recruit ORDER BY 1")).toEqual([
			"real-recruit-1",
			"um-recruit-1",
		]);
		expect(await keys("SELECT recruit_id AS key FROM recruit_item")).toEqual(
			[],
		);
		expect(
			await keys("SELECT agent_code AS key FROM persistency_entry"),
		).toEqual(["72000001"]);
		expect(await keys("SELECT id AS key FROM client ORDER BY 1")).toEqual([
			"real-client-1",
		]);
		expect(await keys("SELECT id AS key FROM activity ORDER BY 1")).toEqual([
			"real-act-1",
			"real-act-2",
			"real-act-3",
			"um-act-1",
			"um-helped-1",
		]);
		expect(
			await keys("SELECT activity_id AS key FROM activity_variant_choice"),
		).toEqual(["real-act-2"]);
		expect(
			await keys("SELECT agent_code AS key FROM join_link ORDER BY 1"),
		).toEqual(["70100000", "72000001"]);
	});

	it("clears every demo challenge, this seed's and an earlier one's, and keeps a real one", async () => {
		expect(await keys("SELECT id AS key FROM challenge")).toEqual([
			"1f0e2d3c-4b5a-4968-8776-655443322110",
		]);
		expect(await keys("SELECT challenge_id AS key FROM challenge_row")).toEqual(
			[],
		);
		expect(
			await keys("SELECT agent_code AS key FROM challenge_member"),
		).toEqual(["72000001"]);
	});

	// a session over demo sign-ups alone is the demo's, whoever scheduled it; one a real recruit is
	// in, or one nobody is in yet, is the unit's
	it("clears the demo's sessions and keeps a real one, less its demo members", async () => {
		expect(
			await keys("SELECT id AS key FROM recruit_session ORDER BY 1"),
		).toEqual(["real-session-1", "real-session-2"]);
		expect(
			await keys(
				"SELECT session_id || ' ' || recruit_id AS key FROM recruit_session_member",
			),
		).toEqual(["real-session-1 real-recruit-1"]);
	});

	// the tag is the demo part of a real row: it goes and the row stays. the um's credit is the
	// um's, whatever its code
	it("takes a demo helper's tag off a real row and keeps the um's", async () => {
		expect(
			await keys(
				"SELECT id || ' ' || helped_by AS key FROM activity WHERE helped_by IS NOT NULL",
			),
		).toEqual(["um-helped-1 70100000"]);
	});

	it("clears the import's demo rows and keeps the um's snapshot", async () => {
		expect(await keys("SELECT id AS key FROM carrier_snapshot")).toEqual([
			"snap-1",
		]);
		expect(await keys("SELECT agent_code AS key FROM snapshot_agent")).toEqual([
			"72000001",
		]);
		expect(await keys("SELECT agent_code AS key FROM nap_row")).toEqual([
			"72000001",
		]);
	});
});

describe("a seeded local database", () => {
	let d1: Awaited<ReturnType<typeof startD1>>;
	let db: Db;

	beforeAll(async () => {
		d1 = await startD1();
		db = createDb(d1.d1);
		await d1.d1.batch(sql(run(["2026-09-18"])).map((s) => d1.d1.prepare(s)));
	}, 30_000);

	afterAll(async () => {
		await d1.dispose();
	});

	// a seeded id a screen hands back through a uuid input is refused before the read, and the page
	// reads as not loaded
	it("gives every id a server input validates as a uuid one that input accepts", async () => {
		const ids = async (
			table:
				| typeof client
				| typeof activity
				| typeof challenge
				| typeof challengeRow
				| typeof challengeGroup,
		) => (await db.select({ id: table.id }).from(table)).map((row) => row.id);
		const refused = [
			...(await ids(client)).filter(
				(clientId) => !clientRefInput.safeParse({ clientId }).success,
			),
			...(await ids(activity)).filter(
				(activityId) => !removeActivityInput.safeParse({ activityId }).success,
			),
			...(await ids(challenge)).filter(
				(challengeId) => !myChallengeInput.safeParse({ challengeId }).success,
			),
			...(await ids(challengeRow)).filter(
				(rowId) => !deleteChallengeRowInput.safeParse({ rowId }).success,
			),
			...(await ids(challengeGroup)).filter(
				(groupId) => !deleteChallengeGroupInput.safeParse({ groupId }).success,
			),
		];

		expect(await db.$count(challengeGroup)).toBeGreaterThan(0);
		expect(refused).toEqual([]);
	});

	it("gives every demo seat a join link whose token reads as a demo one", async () => {
		const links = await db
			.select({ agentCode: user.agentCode, token: joinLink.token })
			.from(user)
			.leftJoin(joinLink, eq(joinLink.agentCode, user.agentCode))
			.where(eq(user.role, "agent"))
			.orderBy(user.agentCode);

		expect(links).toEqual(
			[
				"70100001",
				"70100002",
				"70100003",
				"70100004",
				"70100005",
				"70100006",
				"70100007",
				"70100008",
				"70100009",
				"70100010",
				"70100011",
			].map((code) => ({ agentCode: code, token: `demo-join-link-${code}` })),
		);
		expect(await db.$count(joinLink)).toBe(links.length);
	});

	it("keeps each demo token to a real one's alphabet and length, so the landing reads it like one", async () => {
		const tokens = await db.select({ token: joinLink.token }).from(joinLink);

		expect(
			tokens.filter(({ token }) => !/^[A-Za-z0-9_-]{22,}$/.test(token)),
		).toEqual([]);
	});

	it("stands a recruit in each of the journey's eight groups, and one past them", async () => {
		const standings = new Set(
			(await readRecruits(db)).map((r) => r.currentGroup),
		);

		expect([...standings].sort()).toEqual([
			"application",
			"btc",
			"career-preview",
			"coding",
			"done",
			"exam",
			"licensing",
			"mtm-debriefing",
			"rop-1",
		]);
	});

	it("codes one recruit through a code the agent list dates", async () => {
		const coded = (await readRecruits(db)).filter((r) => r.codedOn !== null);

		expect(coded).toHaveLength(1);
		expect(coded[0]?.currentGroup).toBe("done");
	});

	it("leaves some recruits not yet signed in", async () => {
		const recruits = await readRecruits(db);

		expect(recruits.filter((r) => !r.signedIn).length).toBeGreaterThan(0);
		expect(recruits.filter((r) => r.signedIn).length).toBeGreaterThan(
			recruits.length / 2,
		);
	});

	it("names both kinds of exam route and every way in", async () => {
		const recruits = await readRecruits(db);

		expect(new Set(recruits.map((r) => r.examRoute?.slice(0, 2)))).toEqual(
			new Set([undefined, "ii", "ic"]),
		);
		expect(new Set(recruits.map((r) => r.via))).toEqual(
			new Set(["link", "qr", "added"]),
		);
	});

	// a demo address that could be someone's real one would mail a stranger from the sign-in flow
	it("reaches no recruit through a real address or profile", async () => {
		const recruits = await Promise.all(
			(await readRecruits(db)).map((r) => readRecruit(db, r.id, manilaDate())),
		);

		expect(recruits.length).toBeGreaterThan(0);
		expect(
			recruits.filter(
				(r) => r?.email != null && !r.email.endsWith("@example.invalid"),
			),
		).toEqual([]);
		expect(
			recruits
				.flatMap((r) => r?.facebook ?? [])
				.filter((url) => !url.startsWith("https://www.facebook.example/")),
		).toEqual([]);
	});

	it("records every payment with its date and receipt number", async () => {
		const payments = (
			await Promise.all(
				(await readRecruits(db)).map((r) =>
					readRecruit(db, r.id, manilaDate()),
				),
			)
		)
			.flatMap((r) => r?.groups ?? [])
			.flatMap((g) => g.items)
			.filter((item) => item.kind === "payment" && item.done);

		expect(payments.length).toBeGreaterThan(0);
		expect(
			payments.filter(
				(item) =>
					!item.progress?.receiptNumber || item.progress.doneOn > "2026-09-18",
			),
		).toEqual([]);
	});

	/** a seeded session's members, by recruit id */
	const membersOf = async (sessionId: string) =>
		(
			await db
				.select({ recruitId: recruitSessionMember.recruitId })
				.from(recruitSessionMember)
				.where(eq(recruitSessionMember.sessionId, sessionId))
				.orderBy(recruitSessionMember.recruitId)
		).map((m) => m.recruitId);

	const sessionFor = async (itemId: string) => {
		const [one, ...more] = await db
			.select()
			.from(recruitSession)
			.where(eq(recruitSession.itemId, itemId));
		expect(more).toEqual([]);
		return one;
	};

	it("schedules an exam sitting a week out for the recruits standing at the exam", async () => {
		const sitting = await sessionFor("exam-sitting");
		const atExam = (await readRecruits(db))
			.filter((r) => r.currentGroup === "exam")
			.map((r) => r.id)
			.sort();

		expect(sitting).toMatchObject({ heldOn: "2026-09-25", place: "Makati" });
		expect(atExam.length).toBeGreaterThanOrEqual(2);
		expect(await membersOf(sitting?.id ?? "")).toEqual(atExam);
	});

	// the upcoming sitting is what a member sees on their page, which shows only while it is undone
	it("leaves the exam sitting undone for everyone in its batch", async () => {
		const sitting = await sessionFor("exam-sitting");
		const members = await membersOf(sitting?.id ?? "");
		const ticked = await db
			.select({ recruitId: recruitItem.recruitId })
			.from(recruitItem)
			.where(eq(recruitItem.itemId, "exam-sitting"));

		expect(ticked.filter((t) => members.includes(t.recruitId))).toEqual([]);
	});

	it("keeps a past ilt 1 whose batch attended, each ticked done on its day", async () => {
		const ilt = await sessionFor("rop-1-ilt-1");
		const members = await membersOf(ilt?.id ?? "");
		const attended = await db
			.select({ recruitId: recruitItem.recruitId, doneOn: recruitItem.doneOn })
			.from(recruitItem)
			.innerJoin(
				recruitSessionMember,
				and(
					eq(recruitSessionMember.recruitId, recruitItem.recruitId),
					eq(recruitSessionMember.sessionId, ilt?.id ?? ""),
				),
			)
			.where(eq(recruitItem.itemId, "rop-1-ilt-1"))
			.orderBy(recruitItem.recruitId);

		expect(ilt?.heldOn).toBe("2026-09-15");
		expect(members.length).toBeGreaterThanOrEqual(2);
		expect(attended).toEqual(
			members.map((recruitId) => ({ recruitId, doneOn: "2026-09-15" })),
		);
	});

	it("holds only seeded recruits in a session", async () => {
		const recruits = new Set(
			(await db.select({ id: recruit.id }).from(recruit)).map((r) => r.id),
		);
		const members = await db.select().from(recruitSessionMember);

		expect(members.length).toBeGreaterThan(0);
		expect(members.filter((m) => !recruits.has(m.recruitId))).toEqual([]);
	});

	it("adds recruits not on the app by name, with no sign-in", async () => {
		const added = await db
			.select({ userId: recruit.userId, name: recruit.name })
			.from(recruit)
			.where(eq(recruit.via, "added"));

		expect(added.length).toBeGreaterThanOrEqual(2);
		expect(added.filter((r) => r.userId !== null || !r.name)).toEqual([]);
	});

	it("names no one by hand who signed in", async () => {
		expect(
			await db
				.select({ id: recruit.id })
				.from(recruit)
				.where(and(isNotNull(recruit.userId), isNotNull(recruit.name))),
		).toEqual([]);
	});

	it("schedules an online career preview ahead, at a start time, with an added recruit in its batch", async () => {
		const [ahead, ...more] = await db
			.select()
			.from(recruitSession)
			.where(
				and(
					eq(recruitSession.itemId, "career-preview-attended"),
					gt(recruitSession.heldOn, "2026-09-18"),
				),
			);
		const added = (
			await db
				.select({ id: recruit.id })
				.from(recruit)
				.where(eq(recruit.via, "added"))
		).map((r) => r.id);

		expect(more).toEqual([]);
		expect(ahead).toMatchObject({
			startsAt: expect.stringMatching(/^([01]\d|2[0-3]):[0-5]\d$/),
			place: null,
			meetingLink: expect.stringMatching(/^https:\/\/[^/]+\.example\//),
		});
		expect(
			(await membersOf(ahead?.id ?? "")).filter((id) => added.includes(id)),
		).not.toEqual([]);
	});

	it("keeps a past career preview held at a place, its batch ticked through the session", async () => {
		const [past, ...more] = await db
			.select()
			.from(recruitSession)
			.where(
				and(
					eq(recruitSession.itemId, "career-preview-attended"),
					lt(recruitSession.heldOn, "2026-09-18"),
				),
			);
		const members = await membersOf(past?.id ?? "");
		const ticks = await db
			.select({ recruitId: recruitItem.recruitId, via: recruitItem.via })
			.from(recruitItem)
			.where(eq(recruitItem.itemId, "career-preview-attended"));

		expect(more).toEqual([]);
		expect(past?.place).not.toBeNull();
		expect(past?.startsAt).not.toBeNull();
		expect(members.length).toBeGreaterThan(0);
		expect(
			ticks.filter((t) => members.includes(t.recruitId)).map((t) => t.via),
		).toEqual(members.map(() => "session"));
		expect(ticks.filter((t) => t.via === "table-top").length).toBeGreaterThan(
			0,
		);
	});

	it("gives a route only to the career preview", async () => {
		expect(
			await db
				.select({ itemId: recruitItem.itemId })
				.from(recruitItem)
				.where(
					and(
						isNotNull(recruitItem.via),
						ne(recruitItem.itemId, "career-preview-attended"),
					),
				),
		).toEqual([]);
	});

	/** every seeded challenge, with its window and members */
	async function challenges() {
		const [windows, members] = await db.batch([
			db.select().from(challenge),
			db.select().from(challengeMember),
		]);
		return windows.map((one) => ({
			...one,
			members: members
				.filter((m) => m.challengeId === one.id)
				.map((m) => m.agentCode),
		}));
	}

	it("runs two challenges over shared days for shared agents", async () => {
		const running = (await challenges()).filter(
			(c) => c.startDate <= "2026-09-18" && c.endDate >= "2026-09-18",
		);
		const [first, second] = running;

		expect(running).toHaveLength(2);
		expect(
			first?.members.filter((code) => second?.members.includes(code)).length,
		).toBeGreaterThan(1);
	});

	it("keeps one challenge that ended last month", async () => {
		const ended = (await challenges()).filter((c) => c.endDate < "2026-09-01");

		expect(ended.map((c) => c.endDate >= "2026-08-01")).toEqual([true]);
	});

	// the challenge lines name a member off the agent row, which the agent list import fills
	it("names every running challenge's members as the agent list import spells them", async () => {
		const lines = await readRunningChallenges(db, "70100006", "2026-09-18");
		const members = lines.flatMap((line) => line.members);

		expect(members.length).toBeGreaterThan(0);
		expect(
			members.filter(
				(m) => m.name === null || personName(m.name.toUpperCase()) !== m.name,
			),
		).toEqual([]);
	});

	// a standing of zeros draws the same screen as a challenge nobody joined
	it("scores each running challenge for several of its members", async () => {
		const running = (await challenges()).filter(
			(c) => c.endDate >= "2026-09-18",
		);
		const scores = await Promise.all(
			running.map((c) => scoreChallenge(db, c.id)),
		);

		expect(scores).toHaveLength(2);
		for (const score of scores) {
			expect(
				score?.members.filter((m) => m.total > 0).length,
			).toBeGreaterThanOrEqual(3);
		}
	});
});

/**
 * where a recruit's record, the links they sign up from and a challenge's composition live, each
 * as the FROM that counts it
 */
const RECRUIT_AND_CHALLENGE_ROWS = {
	recruit_user: `"user" WHERE role = 'recruit'`,
	recruit: "recruit",
	recruit_item: "recruit_item",
	recruit_session: "recruit_session",
	recruit_session_member: "recruit_session_member",
	join_link: "join_link",
	challenge: "challenge",
	challenge_group: "challenge_group",
	challenge_row: "challenge_row",
	challenge_row_variant: "challenge_row_variant",
	challenge_row_rule: "challenge_row_rule",
	challenge_member: "challenge_member",
};

// a presentation's helper is the um or no one; first-um writes the um before the seed runs
describe("a database seeded under its um", () => {
	let d1: Awaited<ReturnType<typeof startD1>>;
	let presented: { helper: string | null }[];

	beforeAll(async () => {
		d1 = await startD1();
		await d1.d1.batch(
			[
				"INSERT INTO agent (agent_code) VALUES ('72000000');",
				`INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at, role, status, agent_code) VALUES ('um-1', 'The Um', 'um@example.invalid', 0, 0, 0, 'um', 'active', '72000000');`,
				...sql(run(["2026-09-18"])),
			].map((s) => d1.d1.prepare(s)),
		);
		({ results: presented } = await d1.d1
			.prepare(
				"SELECT helped_by AS helper FROM activity WHERE funnel_step = 'presented'",
			)
			.all<{ helper: string | null }>());
	}, 30_000);

	afterAll(async () => {
		await d1.dispose();
	});

	it("tags no presentation with a helper other than the um", () => {
		expect(
			presented.filter((row) => row.helper && row.helper !== "72000000"),
		).toEqual([]);
	});

	it("presents some with the um and most without", () => {
		const withUm = presented.filter((row) => row.helper === "72000000");

		expect(withUm.length).toBeGreaterThan(0);
		expect(withUm.length * 2).toBeLessThan(presented.length);
	});
});

describe("wiping a seeded database and seeding it again", () => {
	let d1: Awaited<ReturnType<typeof startD1>>;

	async function exec(output: string) {
		await d1.d1.batch(sql(output).map((s) => d1.d1.prepare(s)));
	}

	async function counts(): Promise<Record<string, number | undefined>> {
		const counted = Object.entries(RECRUIT_AND_CHALLENGE_ROWS);
		const results = await d1.d1.batch<{ n: number }>(
			counted.map(([, from]) =>
				d1.d1.prepare(`SELECT count(*) AS n FROM ${from}`),
			),
		);
		return Object.fromEntries(
			counted.map(([name], i) => [name, results[i]?.results[0]?.n]),
		);
	}

	let seeded: Record<string, number | undefined>;

	beforeAll(async () => {
		d1 = await startD1();
		await exec(run(["2026-09-18"]));
		seeded = await counts();
		// the seed opens with the wipe, so a second run lands on the first's rows cleared
		await exec(run(["2026-09-18"]));
	}, 30_000);

	afterAll(async () => {
		await d1.dispose();
	});

	it("seeds over its own rows without doubling them", async () => {
		expect(Object.values(seeded).filter((n) => !n)).toEqual([]);
		expect(await counts()).toEqual(seeded);
	});

	it("empties every recruit and challenge table, and seeds again after", async () => {
		await exec(run(["--wipe"]));

		expect(await counts()).toEqual(
			Object.fromEntries(
				Object.keys(RECRUIT_AND_CHALLENGE_ROWS).map((name) => [name, 0]),
			),
		);

		await exec(run(["2026-09-18"]));

		expect(await counts()).toEqual(seeded);
	}, 30_000);
});
