import { getTableName, is } from "drizzle-orm";
import {
	getTableConfig,
	integer,
	SQLiteTable,
	sqliteTable,
	text,
} from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import {
	activityHistoryInput,
	activityWindowInput,
	approachAdjustInput,
	correctActivityInput,
	logActivityInput,
	recordActivityInput,
	removeActivityInput,
	unitEventInput,
	unitEventRemoveInput,
} from "@/activity/activity-inputs";
import { inviteInput } from "@/auth/seat-inputs";
import {
	clientDetailsInput,
	clientRefInput,
	correctClientMoveInput,
	moveClientInput,
	startClientInput,
} from "@/clients/clients-inputs";
import * as schema from "@/db/schema";
import {
	account,
	activity,
	activityType,
	activityVariant,
	activityVariantChoice,
	agent,
	carrierSnapshot,
	category,
	challenge,
	challengeGroup,
	challengeMember,
	challengeRow,
	challengeRowClient,
	challengeRowRule,
	challengeRowVariant,
	client,
	dismissedOccupation,
	joinLink,
	journeyItem,
	journeyItemRoute,
	napRow,
	occupation,
	persistencyEntry,
	plan,
	policyDetail,
	recruit,
	recruitItem,
	recruitSession,
	recruitSessionMember,
	salesTarget,
	session,
	snapshotAgent,
	user,
	verification,
} from "@/db/schema";

/**
 * spec/build-notes.md test 14: an agent logs activities, never who the prospect was. no endpoint
 * accepts, and no table stores, a client's name or contact.
 *
 * the seats are named on purpose (spec/domain.md §2) — `user.name`, `user.email` — so the rules
 * below run over the activity tables and the endpoints' inputs, and each is checked against a
 * person's row to prove it can see prose where prose is allowed.
 */

const qualify = (table: SQLiteTable, column: string) =>
	`${getTableConfig(table).name}.${column}`;

/** a manila date, by the name it goes under — the coverage window names itself after the window */
const CALENDAR_DATE = /_(date|at|on)$|^coverage_(from|to)$/;

/**
 * text columns that are neither a key into our own rows nor a manila date — the shape a client's
 * name or contact would have to arrive in
 */
function freeTextColumns(table: SQLiteTable): string[] {
	const config = getTableConfig(table);
	const keyed = new Set([
		...config.primaryKeys.flatMap((key) =>
			key.columns.map((column) => column.name),
		),
		...config.foreignKeys.flatMap((key) =>
			key.reference().columns.map((column) => column.name),
		),
	]);
	return config.columns
		.filter((column) => column.dataType === "string")
		.filter((column) => !column.primary && !keyed.has(column.name))
		.filter((column) => !CALENDAR_DATE.test(column.name))
		.map((column) => column.name);
}

/** what a person would be written down under, whatever the column happened to be called */
const NAMES_OR_REACHES_A_PERSON =
	/name|email|phone|mobile|contact|address|birth|client|prospect|customer|note|remark|comment/;

function personColumns(table: SQLiteTable): string[] {
	return getTableConfig(table)
		.columns.map((column) => column.name)
		.filter((name) => NAMES_OR_REACHES_A_PERSON.test(name));
}

/** the offending columns per table, so a failure names the table and the column rather than a count */
function offendersByTable(
	tables: SQLiteTable[],
	rule: (table: SQLiteTable) => string[],
): Record<string, string[]> {
	const offenders: Record<string, string[]> = {};
	for (const table of tables) {
		const columns = rule(table);
		if (columns.length > 0) offenders[getTableConfig(table).name] = columns;
	}
	return offenders;
}

describe("what the rules can see", () => {
	it("reads a seat's own name and email as free text, which is why seats sit outside the rule", () => {
		expect(freeTextColumns(user)).toEqual(
			expect.arrayContaining(["name", "email"]),
		);
		expect(personColumns(user)).toEqual(
			expect.arrayContaining(["name", "email"]),
		);
	});
});

/**
 * the carrier tables are the one route a client's identity could take into the app: the prism sheets
 * they are written from carry client names, and only the browser's column filter keeps those out
 * (spec/import.md §Minimum data). so the same two rules run over them, against a written list of the
 * columns that do hold prose — a client column has to be added to that list to pass.
 *
 * `agent` is one of them rather than an activity table: it is the roster of record, and the name
 * on it is the carrier's own spelling of a person, which the activity rules allow no column at all
 * to hold. moving it here judges it by the rules written for exactly that, the prose list included
 */
const CARRIER_TABLES = [
	agent,
	carrierSnapshot,
	snapshotAgent,
	napRow,
	policyDetail,
	plan,
];

/** a carrier vocabulary token — a product code or a transaction type, never prose */
const CARRIER_CODE = /_(code|type)$/;

/**
 * a column whose values come from a closed set the app defines and the ui offers: the um picks one,
 * she never types one, so nothing a client could be named by reaches it however it is named. the
 * sets themselves are in `plans-inputs.ts`
 */
const CARRIER_CLOSED_SET = new Set(["plan.type", "plan.currency"]);

/**
 * every carrier column that holds prose: the unit's own people and the office the pull ran under
 * (spec/domain.md §2 names agents and seats on purpose), and the carrier's own product names,
 * which name a plan rather than a person
 */
const CARRIER_PROSE = new Set([
	"agent.name",
	"carrier_snapshot.puller_name",
	"carrier_snapshot.branch",
	"nap_row.agent_name",
	"plan.full_name",
	"plan.short_name",
]);

const notProse =
	(rule: (table: SQLiteTable) => string[]) => (table: SQLiteTable) =>
		rule(table).filter((column) => !CARRIER_PROSE.has(qualify(table, column)));

/**
 * the code and closed-set exemptions are the free-text rule's alone. a column naming a person is
 * prose whatever it ends in, so `_code$` never excuses one there: it would let a `client_code` past
 * the person rule
 */
const unlisted =
	(rule: (table: SQLiteTable) => string[]) => (table: SQLiteTable) =>
		notProse(rule)(table).filter(
			(column) =>
				!CARRIER_CODE.test(column) &&
				!CARRIER_CLOSED_SET.has(qualify(table, column)),
		);

describe("what the carrier tables store", () => {
	it("holds every text column to a key, a date, a carrier code, a closed set or the written prose list", () => {
		expect(offendersByTable(CARRIER_TABLES, unlisted(freeTextColumns))).toEqual(
			{},
		);
	});

	it("carries no column that would name or reach a client", () => {
		expect(offendersByTable(CARRIER_TABLES, notProse(personColumns))).toEqual(
			{},
		);
	});

	it("flags every column either list excuses, so no entry outlives its column", () => {
		const flagged = new Set(
			CARRIER_TABLES.flatMap((table) =>
				[...freeTextColumns(table), ...personColumns(table)].map((column) =>
					qualify(table, column),
				),
			),
		);

		expect(
			[...CARRIER_PROSE, ...CARRIER_CLOSED_SET].filter(
				(column) => !flagged.has(column),
			),
		).toEqual([]);
	});
});

/**
 * the activity record's own tables (plan/activity-record/brief.md §The record). the same two rules
 * run over them as over the carrier tables, against written lists of what does hold prose and what
 * comes from a closed set — and a third rule of their own: the design is an honesty system, so no table
 * here may carry proof or a state waiting on anybody (activity-build/brief.md §Non-goals)
 */
const RECORD_TABLES = [
	activity,
	activityVariantChoice,
	category,
	activityType,
	activityVariant,
	occupation,
	dismissedOccupation,
];

/**
 * the unit's own words for what it does: a category, an activity, the question a variant answers,
 * and a job — the jobs on the list, and the one an agent typed that the um left off it. an
 * occupation names work, never the person who does it: *barangay tanod* is a job title whoever
 * typed it, and the dismissal holds the words alone, with no client column and no key to one
 * (`src/db/occupation-dismissals.test.ts` asserts that shape). the person a funnel step moves is a
 * client, and no column here reaches one
 */
const RECORD_VOCABULARY = new Set([
	"category.name",
	"activity_type.name",
	"activity_variant.name",
	"activity_variant.axis",
	"occupation.name",
	"dismissed_occupation.value",
]);

/**
 * a key into our own client rows rather than prose: a funnel move points at the client it moved.
 * the person rule flags it because the word *client* is in its name, and that flag is kept rather
 * than the regex loosened — the alias behind the id is guarded by the client block below, where the
 * permitted columns are written down and asserted to be exactly what the table holds
 */
const RECORD_KEYS = new Set(["activity.client_id"]);

/**
 * a closed set the app defines and a picker offers: the funnel's steps, what an approach was made
 * for, and who recorded an event. a purpose is one of the buttons home shows — the agent never
 * types one, and it narrows a report rather than paying for it
 */
const RECORD_CLOSED_SET = new Set([
	"activity.funnel_step",
	"activity.purpose",
	"activity.recorded_by",
	"activity_type.recorded_by",
]);

/**
 * proof of any kind, a file, and any state a row could wait in. there is no photo, no link, no
 * sign-off and no approval anywhere in the design, and a client's funnel status is derived from the
 * activities rather than stored, so a column naming one of these is a design reversal, not a gap
 */
const PROOF_OR_WAITING =
	/photo|image|picture|link|url|file|upload|attach|proof|evidence|screenshot|pending|approv|review|sign_off|signed|verif|status|state/;

describe("what the activity record stores", () => {
	it("holds every text column to a key, a date, the unit's own vocabulary or a closed set", () => {
		expect(
			offendersByTable(RECORD_TABLES, (table) =>
				freeTextColumns(table).filter(
					(column) =>
						!RECORD_VOCABULARY.has(qualify(table, column)) &&
						!RECORD_CLOSED_SET.has(qualify(table, column)),
				),
			),
		).toEqual({});
	});

	it("carries no column that would name or reach a client", () => {
		expect(
			offendersByTable(RECORD_TABLES, (table) =>
				personColumns(table).filter(
					(column) =>
						!RECORD_VOCABULARY.has(qualify(table, column)) &&
						!RECORD_KEYS.has(qualify(table, column)),
				),
			),
		).toEqual({});
	});

	it("flags every column the lists excuse, so no entry outlives its column", () => {
		const flagged = new Set(
			RECORD_TABLES.flatMap((table) =>
				[...freeTextColumns(table), ...personColumns(table)].map((column) =>
					qualify(table, column),
				),
			),
		);

		expect(
			[...RECORD_VOCABULARY, ...RECORD_CLOSED_SET, ...RECORD_KEYS].filter(
				(column) => !flagged.has(column),
			),
		).toEqual([]);
	});

	it("carries no proof, no file and no state a row waits in", () => {
		expect(
			offendersByTable(RECORD_TABLES, (table) =>
				getTableConfig(table)
					.columns.map((column) => column.name)
					.filter((name) => PROOF_OR_WAITING.test(name)),
			),
		).toEqual({});
	});
});

/**
 * the client tables, written down the other way round from every list above: not the columns that
 * are excused, but the columns the table may hold — by name, asserted to be exactly what it holds.
 * adding `client.alias` to a prose allowlist would buy one column and give up the guard on every
 * column added after it; here a later column fails this test by existing, whatever it is called
 * (ticket t3, lead). the two rules and the reflexive check below run over it as well, so the list
 * is a floor and not a pardon
 */
const CLIENT_TABLES = [client];

const CLIENT_COLUMNS: Record<string, readonly string[]> = {
	client: [
		"id",
		"agent_code",
		// the agent's own word for a person whose name the app never holds, and the same for
		// whoever referred them: read back to the agent who logged the client and to no other seat
		"alias",
		"referrer_alias",
		// from the unit's list, or typed under *Other*, which returns to the um in a sweep
		"occupation_id",
		"occupation_other",
		"warmth",
		// the appointment that started them; a meeting with no presentation reads *Scheduled*
		"scheduled_on",
		"created_at",
	],
};

/** the two aliases and the typed occupation. an occupation names work, never a person */
const CLIENT_PROSE = new Set([
	"client.alias",
	"client.referrer_alias",
	"client.occupation_other",
]);

/** cold or warm, from the pair the form offers; the agent never types one */
const CLIENT_CLOSED_SET = new Set(["client.warmth"]);

/**
 * what a row is worth is a challenge's to say and never the record's: a purpose tag or a detail
 * carrying points of its own would pay for the claim rather than for the work
 * (plan/activity-record/decisions.md §The approach counter takes a purpose)
 */
const SCORES_ITSELF = /point|score|weight|bonus|cap$/;

/**
 * the price a new challenge row arrives with, from the unit's grid (ticket t20). the row copies it
 * and the scorer reads only the row's own, so what an activity pays is still the challenge's to say
 */
const CATALOGUE_DEFAULT_PRICE = new Set([
	"activity_type.default_points",
	"activity_variant.default_points",
]);

/** the lib target has no `toSorted`, and neither list is ours to reorder in place */
const sorted = (columns: readonly string[]) => [...columns].sort();

const columnNames = (table: SQLiteTable) =>
	getTableConfig(table).columns.map((column) => column.name);

describe("what a client record stores", () => {
	it("holds exactly the columns written down here, so a later one fails by existing", () => {
		for (const table of CLIENT_TABLES) {
			const name = getTableConfig(table).name;
			expect(sorted(columnNames(table)), name).toEqual(
				sorted(CLIENT_COLUMNS[name] ?? []),
			);
		}
	});

	it("carries no phone, no email, no address and no birthday", () => {
		expect(offendersByTable(CLIENT_TABLES, personColumns)).toEqual({});
	});

	it("would flag one whatever it was called, so the silence above counts", () => {
		expect(
			[
				"mobile",
				"phone_number",
				"email",
				"home_address",
				"birthday",
				"date_of_birth",
				"contact",
				"client_name",
			].filter((column) => !NAMES_OR_REACHES_A_PERSON.test(column)),
		).toEqual([]);
	});

	it("holds every other text column to a key, a date, the two aliases or the warmth pair", () => {
		expect(
			offendersByTable(CLIENT_TABLES, (table) =>
				freeTextColumns(table).filter(
					(column) =>
						!CLIENT_PROSE.has(qualify(table, column)) &&
						!CLIENT_CLOSED_SET.has(qualify(table, column)),
				),
			),
		).toEqual({});
	});

	it("flags every column the lists excuse, so no entry outlives its column", () => {
		const flagged = new Set(
			CLIENT_TABLES.flatMap((table) =>
				[...freeTextColumns(table), ...personColumns(table)].map((column) =>
					qualify(table, column),
				),
			),
		);

		expect(
			[...CLIENT_PROSE, ...CLIENT_CLOSED_SET].filter(
				(column) => !flagged.has(column),
			),
		).toEqual([]);
	});

	it("stores no status, no proof and no state a row waits in", () => {
		// the funnel status is derived from the client's activities on every read: *Scheduled*,
		// *Presented*, *Closed*, *Submitted*, and nothing past it
		expect(
			offendersByTable(CLIENT_TABLES, (table) =>
				columnNames(table).filter((column) => PROOF_OR_WAITING.test(column)),
			),
		).toEqual({});
	});
});

describe("what the record is worth", () => {
	it("gives no activity, variant, occupation or client points of its own", () => {
		expect(
			offendersByTable([...RECORD_TABLES, ...CLIENT_TABLES], (table) =>
				columnNames(table).filter(
					(column) =>
						SCORES_ITSELF.test(column) &&
						!CATALOGUE_DEFAULT_PRICE.has(qualify(table, column)),
				),
			),
		).toEqual({});
	});

	it("excuses only a default price that exists and that the rule would flag", () => {
		const flagged = new Set(
			RECORD_TABLES.flatMap((table) =>
				columnNames(table)
					.filter((column) => SCORES_ITSELF.test(column))
					.map((column) => qualify(table, column)),
			),
		);

		expect(
			[...CATALOGUE_DEFAULT_PRICE].filter((column) => !flagged.has(column)),
		).toEqual([]);
	});

	it("reads a column named for points, a score or a weight as scoring, so the rule above can see one", () => {
		expect(
			["points", "base_score", "weight", "bonus", "daily_cap", "alias"].filter(
				(column) => SCORES_ITSELF.test(column),
			),
		).toEqual(["points", "base_score", "weight", "bonus", "daily_cap"]);
	});
});

/**
 * a challenge the um composed: where points belong, so the record's rule against them does not run
 * here. the rest does — the title, a group's heading and the prize are the um's own words, a row's
 * funnel step and its client conditions' steps closed sets, and nothing waits on
 * anybody: a logged row scores on the spot (ticket t20). a row targets clients by an occupation key
 * and those steps, never by a client, so no column here reaches one
 */
const CHALLENGE_TABLES = [
	challenge,
	challengeRow,
	challengeRowVariant,
	challengeRowRule,
	challengeRowClient,
	challengeMember,
	challengeGroup,
];

/**
 * the um's own words: what the challenge is called, the headings it groups its rows under (the
 * kash passport's knowledge, attitude, skills, habits), and what it is worth, as a sentence
 */
const CHALLENGE_VOCABULARY = new Set([
	"challenge.title",
	"challenge.prize",
	"challenge_group.name",
]);

const CHALLENGE_CLOSED_SET = new Set([
	"challenge_row.funnel_step",
	"challenge_row_client.reached_step",
	"challenge_row_client.never_step",
]);

/**
 * money owed or settled. a prize is words the um typed; a column holding a figure someone is owed,
 * or whether it was paid, makes the app a payroll and ends the honesty system (ticket t22)
 */
const OWES_OR_SETTLES =
	/amount|owed|owing|paid|pay|peso|php|cash|money|settle|balance|reimburs/;

/** a challenge column the money rule flags that is not money. none yet */
const NOT_MONEY = new Set<string>();

describe("what a challenge stores", () => {
	it("holds every text column to a key, a date, the um's own words or a closed set", () => {
		expect(
			offendersByTable(CHALLENGE_TABLES, (table) =>
				freeTextColumns(table).filter(
					(column) =>
						!CHALLENGE_VOCABULARY.has(qualify(table, column)) &&
						!CHALLENGE_CLOSED_SET.has(qualify(table, column)),
				),
			),
		).toEqual({});
	});

	it("carries no column that would name or reach a client", () => {
		expect(
			offendersByTable(CHALLENGE_TABLES, (table) =>
				personColumns(table).filter(
					(column) => !CHALLENGE_VOCABULARY.has(qualify(table, column)),
				),
			),
		).toEqual({});
	});

	it("flags every column the lists excuse, so no entry outlives its column", () => {
		const flagged = new Set(
			CHALLENGE_TABLES.flatMap((table) =>
				[...freeTextColumns(table), ...personColumns(table)].map((column) =>
					qualify(table, column),
				),
			),
		);

		expect(
			[...CHALLENGE_VOCABULARY, ...CHALLENGE_CLOSED_SET].filter(
				(column) => !flagged.has(column),
			),
		).toEqual([]);
	});

	it("carries no proof, no file and no state a row waits in", () => {
		expect(
			offendersByTable(CHALLENGE_TABLES, (table) =>
				columnNames(table).filter((name) => PROOF_OR_WAITING.test(name)),
			),
		).toEqual({});
	});

	it("carries no amount owed, no payout and no paid flag", () => {
		expect(
			offendersByTable(CHALLENGE_TABLES, (table) =>
				columnNames(table).filter(
					(column) =>
						OWES_OR_SETTLES.test(column) &&
						!NOT_MONEY.has(qualify(table, column)),
				),
			),
		).toEqual({});
	});

	it("excuses only a column that exists and that the money rule would flag", () => {
		const flagged = new Set(
			CHALLENGE_TABLES.flatMap((table) =>
				columnNames(table)
					.filter((column) => OWES_OR_SETTLES.test(column))
					.map((column) => qualify(table, column)),
			),
		);

		expect([...NOT_MONEY].filter((column) => !flagged.has(column))).toEqual([]);
	});

	it("reads a column named for an amount, a payout or a paid flag as money, and a prize as words", () => {
		expect(
			[
				"amount",
				"amount_owed",
				"owing",
				"paid_at",
				"is_paid",
				"payout",
				"peso_value",
				"cash_prize",
				"settled_on",
				"balance",
				"prize",
				"goal_points",
				"title",
			].filter((column) => OWES_OR_SETTLES.test(column)),
		).toEqual([
			"amount",
			"amount_owed",
			"owing",
			"paid_at",
			"is_paid",
			"payout",
			"peso_value",
			"cash_prize",
			"settled_on",
			"balance",
		]);
	});
});

/**
 * a recruit's record, apart from their identity: a signed-in recruit's name and email are the `user`
 * row's, and this table holds what the unit keeps beside it (plan/activity-record/brief.md §Recruits, *what does
 * the app hold about a recruit?*). written down the way `client`'s columns are — by name, asserted
 * to be exactly what the table holds — so a later column fails by existing. a later ticket that
 * adds one extends this list, and the two name rules below still run over whatever it adds
 */
const RECRUIT_TABLES = [
	recruit,
	recruitItem,
	recruitSession,
	recruitSessionMember,
];

const RECRUIT_COLUMNS: Record<string, readonly string[]> = {
	recruit: [
		"id",
		// the sign-in that carries their name and email; null on a record added by hand
		"user_id",
		// the agent code of the link they used
		"invited_by",
		// the link or its qr, from the pair the sign-up records, or `added` by hand; the recruit
		// never types one
		"via",
		// a profile url or handle as typed, if given: how the unit reaches them
		"facebook",
		"signed_up_on",
		// one of the four exam routes, from the closed set; named by the admin
		"exam_route",
		// their own agent code once coded, typed by the admin
		"agent_code",
		// the name an agent or the um typed for someone not on the app, and nothing else about them
		"name",
	],
	// a journey item done: the day ticked, the date given or the day paid, a payment's official
	// receipt number — never its amount — and the career preview's route, session or table top
	recruit_item: ["recruit_id", "item_id", "done_on", "receipt_number", "via"],
	// a sitting the admin schedules for a dated item: its day and start time, and a venue's name in
	// words — never an address line — or the unit's meeting url, which reaches the sitting and no
	// one's person
	recruit_session: [
		"id",
		"item_id",
		"held_on",
		"starts_at",
		"place",
		"meeting_link",
		"created_on",
	],
	// a recruit in that sitting's batch
	recruit_session_member: ["session_id", "recruit_id"],
};

/**
 * a name held here only while no sign-in carries one: someone not on the app, whom an agent or the um
 * added by name so their career preview can be scheduled and ticked. linking a later sign-up keeps the
 * sign-up's record and deletes this one, so a signed-in recruit's name stays on the `user` row alone
 */
const RECRUIT_NAME_UNTIL_SIGNED_IN = new Set(["recruit.name"]);

/**
 * what the app never holds about a recruit, whatever the column is called: no birthday, phone,
 * address, sss, tin, government id or licence number, no document or image, and no fee or amount —
 * a payment is a date and a receipt number. `sss` and `tin` are whole words only, so `waiting` and
 * `training` pass; `licence` only as the noun, so `licensing_paid_on` passes
 */
const NEVER_ABOUT_A_RECRUIT =
	/birth|bday|(^|_)dob($|_)|phone|mobile|landline|viber|whatsapp|address|street|barangay|province|postal|zip|(^|_)(sss|tin)($|_)|government|gov_id|national_id|valid_id|(^|_)id_(no|num|number|type)($|_)|passport|umid|licen[cs]e($|_)|document|(^|_)docs?($|_)|file|upload|attach|scan|pdf|image|photo|picture|avatar|selfie|portrait|fee|amount|price|cost|peso|php/;

describe("what a recruit's record stores", () => {
	it("holds exactly the columns written down here, so a later one fails by existing", () => {
		for (const table of RECRUIT_TABLES) {
			const name = getTableConfig(table).name;
			expect(sorted(columnNames(table)), name).toEqual(
				sorted(RECRUIT_COLUMNS[name] ?? []),
			);
		}
	});

	it("holds no birthday, phone, address, sss, tin, id, licence, document, image or fee", () => {
		expect(
			offendersByTable(RECRUIT_TABLES, (table) =>
				columnNames(table).filter((column) =>
					NEVER_ABOUT_A_RECRUIT.test(column),
				),
			),
		).toEqual({});
	});

	it("leaves the name and email on the sign-in rather than copying them here", () => {
		expect(
			offendersByTable(RECRUIT_TABLES, (table) =>
				personColumns(table).filter(
					(column) => !RECRUIT_NAME_UNTIL_SIGNED_IN.has(qualify(table, column)),
				),
			),
		).toEqual({});
	});

	it("would flag each of those whatever it was called, and none of what the record does hold", () => {
		const flagged = (columns: string[]) =>
			columns.filter((column) => NEVER_ABOUT_A_RECRUIT.test(column));
		const banned = [
			"birthday",
			"date_of_birth",
			"dob",
			"mobile",
			"phone_number",
			"home_address",
			"barangay",
			"sss",
			"sss_number",
			"tin",
			"tin_no",
			"government_id",
			"id_number",
			"passport_no",
			"license_number",
			"licence",
			"document",
			"id_scan",
			"file_key",
			"photo",
			"profile_image",
			"exam_fee",
			"amount_paid",
		];
		// the pm's list of what is held: the four payments' dates and receipt numbers, the steps
		// ticked, and their own agent code
		const held = [
			...(RECRUIT_COLUMNS.recruit ?? []),
			...(RECRUIT_COLUMNS.recruit_item ?? []),
			...(RECRUIT_COLUMNS.recruit_session ?? []),
			...(RECRUIT_COLUMNS.recruit_session_member ?? []),
			"receipt_number",
			"licensing_paid_on",
			"training_date",
			"exam_route",
			"step_ticked_on",
			"agent_code",
		];

		expect(flagged(banned)).toEqual(banned);
		expect(flagged(held)).toEqual([]);
	});

	it("would flag an amount on a done item by both rules, so the silence above counts", () => {
		const itemWithAnAmount = sqliteTable("recruit_item", {
			recruitId: text("recruit_id").notNull(),
			itemId: text("item_id").notNull(),
			doneOn: text("done_on").notNull(),
			receiptNumber: text("receipt_number"),
			amountPaid: integer("amount_paid"),
		});

		expect(
			columnNames(itemWithAnAmount).filter(
				(column) => !RECRUIT_COLUMNS.recruit_item?.includes(column),
			),
		).toEqual(["amount_paid"]);
		expect(
			offendersByTable([itemWithAnAmount], (table) =>
				columnNames(table).filter((column) =>
					NEVER_ABOUT_A_RECRUIT.test(column),
				),
			),
		).toEqual({ recruit_item: ["amount_paid"] });
	});

	it("would flag an address on a session by both rules, so a place stays a venue's name", () => {
		const sessionWithAnAddress = sqliteTable("recruit_session", {
			id: text("id").primaryKey(),
			itemId: text("item_id").notNull(),
			heldOn: text("held_on").notNull(),
			place: text("place"),
			createdOn: text("created_on").notNull(),
			address: text("address"),
		});

		expect(
			columnNames(sessionWithAnAddress).filter(
				(column) => !RECRUIT_COLUMNS.recruit_session?.includes(column),
			),
		).toEqual(["address"]);
		expect(
			offendersByTable([sessionWithAnAddress], (table) =>
				columnNames(table).filter((column) =>
					NEVER_ABOUT_A_RECRUIT.test(column),
				),
			),
		).toEqual({ recruit_session: ["address"] });
	});
});

/**
 * the admin's recruit journey: the requirements a recruit works through, which name a step and
 * never a recruit. an item's name is the unit's own words (*Exam fee* names the payment, never its
 * figure), so the name rules don't run here; what does is the recruit's own ban, over the columns,
 * so no fee, document or image column arrives on the journey that the record itself refuses
 */
const JOURNEY_TABLES = [journeyItem, journeyItemRoute];

const JOURNEY_COLUMNS: Record<string, readonly string[]> = {
	journey_item: [
		"id",
		"name",
		// one of the recruitment funnel's eight step ids
		"funnel_group",
		// tick, dated, payment or one of the coding pair, from the closed set a page records by
		"kind",
		// the board's own gloss beside the name
		"note",
		"sort_order",
	],
	// one of the four exam routes, from the closed set; no row means every route
	journey_item_route: ["item_id", "route"],
};

function unwrittenJourneyColumns(table: SQLiteTable) {
	const written = JOURNEY_COLUMNS[getTableConfig(table).name] ?? [];
	const held = columnNames(table);
	return {
		unwritten: held.filter((column) => !written.includes(column)),
		missing: written.filter((column) => !held.includes(column)),
	};
}

const neverAboutARecruit = (table: SQLiteTable) =>
	columnNames(table).filter((column) => NEVER_ABOUT_A_RECRUIT.test(column));

describe("what the recruit journey stores", () => {
	it("holds exactly the columns written down here, so a later one fails by existing", () => {
		for (const table of JOURNEY_TABLES) {
			expect(
				unwrittenJourneyColumns(table),
				getTableConfig(table).name,
			).toEqual({ unwritten: [], missing: [] });
		}
	});

	it("holds no fee, amount, document, image or anything else the recruit's record refuses", () => {
		expect(offendersByTable(JOURNEY_TABLES, neverAboutARecruit)).toEqual({});
	});

	it("would flag an amount column on an item by both rules, so the silence above counts", () => {
		const itemWithAnAmount = sqliteTable("journey_item", {
			id: text("id").primaryKey(),
			name: text("name").notNull(),
			funnelGroup: text("funnel_group").notNull(),
			kind: text("kind").notNull(),
			note: text("note"),
			sortOrder: integer("sort_order").notNull(),
			amount: integer("amount"),
		});

		expect(unwrittenJourneyColumns(itemWithAnAmount)).toEqual({
			unwritten: ["amount"],
			missing: [],
		});
		expect(offendersByTable([itemWithAnAmount], neverAboutARecruit)).toEqual({
			journey_item: ["amount"],
		});
	});
});

/**
 * the unit's own people and the machinery that signs them in: better auth's rows. these are named
 * on purpose (spec/domain.md §2) — a seat's name, their email, their mobile, a session's ip and a
 * provider's tokens are all the point of the table — so the free-text and person rules cannot run
 * over them. what still holds is that a client never has a seat and never signs in, so nothing here may reach one; that is the rule below, and it is
 * the reason this list can be the exemption without being a hole. an agent's join link is here
 * too: sign-up machinery keyed on the seat's agent code, whose token is random like a session's
 */
const SEAT_TABLES = [user, session, account, verification, joinLink];

/** the word a client would arrive under, on tables where a person's own name is allowed */
const NAMES_A_CLIENT = /client|prospect|customer/;

describe("what a seat's own tables store", () => {
	it("names the unit's people and reaches no client", () => {
		expect(
			offendersByTable(SEAT_TABLES, (table) =>
				columnNames(table).filter((column) => NAMES_A_CLIENT.test(column)),
			),
		).toEqual({});
	});

	it("would flag one whatever it was called, so the silence above counts", () => {
		expect(
			["client_id", "client_alias", "prospect_name", "customer_ref"].filter(
				(column) => !NAMES_A_CLIENT.test(column),
			),
		).toEqual([]);
	});
});

/**
 * a month and a number: the unit's targets and an agent's persistency rate, which pru states per
 * agent code and the admin copies in (spec/metrics.md §2). no person is named here at all, and
 * neither rule below has a list to excuse a column with — a prose column added to either table
 * fails by existing, as one added to `client` does
 */
const NO_PERSON_TABLES = [salesTarget, persistencyEntry];

describe("what the targets and the rates store", () => {
	it("holds every text column to a key, so none of it is prose", () => {
		expect(offendersByTable(NO_PERSON_TABLES, freeTextColumns)).toEqual({});
	});

	it("carries no column that would name or reach a person", () => {
		expect(offendersByTable(NO_PERSON_TABLES, personColumns)).toEqual({});
	});
});

/**
 * the guard on the guards: every rule above runs over a written list of tables, so a table named in
 * none of them is read by none of them — green because it is unseen rather than because it passed.
 * the tables are enumerated from the schema module itself rather than written down again here,
 * because a second hand-kept list would be blind the same way one layer up. `is` and
 * `getTableName` are drizzle's own, so nothing here reaches into a table's internals
 */
// the module exports relations and types beside the tables, so the values are read as unknown
const EVERY_TABLE = Object.values<unknown>(schema).filter(
	(value): value is SQLiteTable => is(value, SQLiteTable),
);

const WALKED_LISTS = {
	CARRIER_TABLES,
	RECORD_TABLES,
	CHALLENGE_TABLES,
	CLIENT_TABLES,
	RECRUIT_TABLES,
	JOURNEY_TABLES,
	SEAT_TABLES,
	NO_PERSON_TABLES,
};

const WALKED_TABLES = Object.values(WALKED_LISTS).flat();

describe("what the rules above are allowed to miss", () => {
	it("reads every table the schema declares, so a new one fails here until it is listed", () => {
		const listed = new Set<string>(WALKED_TABLES.map(getTableName));
		const unlisted = EVERY_TABLE.map(getTableName).filter(
			(name) => !listed.has(name),
		);

		expect(
			unlisted,
			"each of these tables is read by no rule in this file. add it to the list whose rules it belongs under — the prism carrier rows, the activity record, a challenge, a client, a recruit, the recruit journey, the unit's own seats, or the tables that carry no person at all",
		).toEqual([]);
	});

	it("walks no empty list, since a rule over no tables passes by reading none", () => {
		expect(
			Object.entries(WALKED_LISTS)
				.filter(([, tables]) => tables.length === 0)
				.map(([list]) => list),
		).toEqual([]);
	});
});

const PROSE = "Maria Santos, 0917 555 0134";

interface Intake {
	what: string;
	schema: { parse: (value: unknown) => unknown; safeParse: SafeParse };
	valid: Record<string, unknown>;
}

type SafeParse = (
	value: unknown,
) => { success: true; data: unknown } | { success: false };

/** every input schema the activity record and its clients are read and written through */
const INPUTS: Intake[] = [
	{
		what: "a burst of approach taps",
		schema: approachAdjustInput,
		valid: { date: "2026-09-16", deltas: { plain: 1 } },
	},
	{
		what: "the agent's history page",
		schema: activityHistoryInput,
		valid: { before: "2026-09-16", limit: 30 },
	},
	{
		what: "an activity",
		schema: recordActivityInput,
		valid: {
			date: "2026-09-16",
			what: { activityTypeId: "post", variantIds: ["post-where-fb-wall"] },
		},
	},
	{
		what: "the agent's own log",
		schema: logActivityInput,
		valid: {
			date: "2026-09-16",
			activityTypeId: "post",
			variantIds: ["post-where-fb-wall"],
		},
	},
	{
		what: "an activity correction",
		schema: correctActivityInput,
		valid: {
			activityId: "3f1a8c26-5b4e-4a2f-9d77-2c1f6b0e8a91",
			date: "2026-09-16",
			what: { funnelStep: "presented" },
		},
	},
	{
		what: "an activity removal",
		schema: removeActivityInput,
		valid: { activityId: "3f1a8c26-5b4e-4a2f-9d77-2c1f6b0e8a91" },
	},
	{
		what: "an agent's activity window",
		schema: activityWindowInput,
		valid: { start: "2026-09-01", end: "2026-09-16" },
	},
	{
		what: "the um's tick list",
		schema: unitEventInput,
		valid: {
			date: "2026-09-16",
			activityTypeId: "attend",
			variantIds: ["attend-kash-session"],
			attendees: [{ agentCode: "70100001" }],
		},
	},
	{
		what: "unticking an attendee",
		schema: unitEventRemoveInput,
		valid: {
			agentCode: "70100001",
			activityId: "3f1a8c26-5b4e-4a2f-9d77-2c1f6b0e8a91",
		},
	},
	{
		what: "a client's funnel move",
		schema: moveClientInput,
		valid: {
			clientId: "3f1a8c26-5b4e-4a2f-9d77-2c1f6b0e8a91",
			step: "presented",
			date: "2026-09-16",
		},
	},
	{
		what: "a correction to a client's move",
		schema: correctClientMoveInput,
		valid: {
			activityId: "3f1a8c26-5b4e-4a2f-9d77-2c1f6b0e8a91",
			date: "2026-09-16",
		},
	},
	{
		what: "a client's own page",
		schema: clientRefInput,
		valid: { clientId: "3f1a8c26-5b4e-4a2f-9d77-2c1f6b0e8a91" },
	},
];

describe("what the endpoints accept", () => {
	it.each(INPUTS)(
		"$what drops a client's name and contact sent beside it",
		({ schema, valid }) => {
			const smuggled = schema.parse({
				...valid,
				clientName: "Maria Santos",
				clientMobile: "0917 555 0134",
			});

			expect(smuggled).toEqual(schema.parse(valid));
		},
	);

	it.each(INPUTS)(
		"$what lets prose into no field it has",
		({ schema, valid }) => {
			for (const field of Object.keys(valid)) {
				const result = schema.safeParse({ ...valid, [field]: PROSE });
				// a read falls back on a bad value rather than failing, so the bar is that the prose is gone
				const kept = result.success ? JSON.stringify(result.data) : "";
				expect(kept, field).not.toContain("Maria");
			}
		},
	);

	it("refuses a burst of taps carrying prose rather than quietly keeping the counts", () => {
		const write = { date: "2026-09-16", deltas: { plain: 1 } };

		expect(
			approachAdjustInput.safeParse({ ...write, date: PROSE }).success,
		).toBe(false);
		expect(
			approachAdjustInput.safeParse({ ...write, deltas: PROSE }).success,
		).toBe(false);
		expect(
			approachAdjustInput.safeParse({
				...write,
				deltas: { plain: 1, clientName: PROSE },
			}).success,
		).toBe(false);
	});

	it("takes prose on the seat form, which is where the unit's own people are named", () => {
		// the same sweep over a form that does accept a name: it finds one, so its silence above counts
		expect(
			JSON.stringify(
				inviteInput.parse({
					name: PROSE,
					email: "maria@example.test",
					agentCode: "7200001",
					role: "agent",
				}),
			),
		).toContain("Maria");
	});
});

/**
 * the one form that does take a name-shaped field, and the reversal this ticket landed: a client
 * record holds an alias — the agent's own word for someone whose real name the app never holds —
 * and the form's own note says so. everything that would reach the person behind it has no field
 * to arrive in (plan/activity-record/decisions.md §Clients, reversed)
 */
/** the column a form field lands in: the schema names them camel, the table snake */
const clientColumnOf = (field: string) =>
	`client.${field.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)}`;

/** a client id as a form field's own sweep sends it; the id is a key, never a name */
const CLIENT_ID = "3f1a8c26-5b4e-4a2f-9d77-2c1f6b0e8a91";

describe("what the client form accepts", () => {
	it("takes the two aliases and drops every way of reaching the person behind them", () => {
		expect(
			startClientInput.parse({
				alias: "Doc from the gym",
				referrerAlias: "Kuya Ben",
				occupationOther: "barangay tanod",
				clientName: "Maria Santos",
				clientMobile: "0917 555 0134",
				email: "maria@example.test",
				birthday: "1988-04-02",
				address: "12 Mabini St",
			}),
		).toEqual({
			alias: "Doc from the gym",
			referrerAlias: "Kuya Ben",
			occupationOther: "barangay tanod",
		});
	});

	it("takes an occupation from the unit's list or typed under Other, never both", () => {
		expect(
			startClientInput.safeParse({
				alias: "Doc from the gym",
				occupationId: "doctor",
				occupationOther: "barangay tanod",
			}).success,
		).toBe(false);
	});

	it("submits on the alias alone, so occupation, warmth and referrer each stay skippable", () => {
		// *optional stays optional* (plan/activity-record/brief.md §What each actor gains): the sheet
		// sends what the agent filled in, and a field optional in name is not one required in practice
		expect(startClientInput.parse({ alias: "Kuya Ben" })).toEqual({
			alias: "Kuya Ben",
		});
	});

	it("takes the same fields on the details the presentation fills in, the booking apart", () => {
		// the one edit a client's record has (ticket t9): the same words, on a client already started
		expect(
			clientDetailsInput.parse({
				clientId: CLIENT_ID,
				alias: "Doc from the gym",
				referrerAlias: "Kuya Ben",
				occupationOther: "barangay tanod",
				scheduledOn: "2026-09-25",
				clientName: "Maria Santos",
				clientMobile: "0917 555 0134",
			}),
		).toEqual({
			clientId: CLIENT_ID,
			alias: "Doc from the gym",
			referrerAlias: "Kuya Ben",
			occupationOther: "barangay tanod",
		});
	});

	it("keeps the edit's prose to the same three columns, so no field is added by editing", () => {
		const keepsProse = [
			"alias",
			"occupationId",
			"occupationOther",
			"warmth",
			"referrerAlias",
		].filter((field) => {
			const result = clientDetailsInput.safeParse({
				clientId: CLIENT_ID,
				alias: "Doc from the gym",
				[field]: PROSE,
			});
			return result.success && JSON.stringify(result.data).includes("Maria");
		});

		expect(sorted(keepsProse.map(clientColumnOf))).toEqual(
			sorted([...CLIENT_PROSE]),
		);
	});

	it("takes prose in exactly the fields the table holds prose in, and refuses it in the rest", () => {
		// why this form is the one outside the endpoint sweep above: that sweep's bar is that no
		// field keeps prose, and three of these are the agent's own words by design. each is parsed
		// onto an alias alone, so the occupation pair never trips its own exclusivity rule
		const keepsProse = [
			"alias",
			"occupationId",
			"occupationOther",
			"warmth",
			"referrerAlias",
			"scheduledOn",
		].filter((field) => {
			const result = startClientInput.safeParse({
				alias: "Doc from the gym",
				[field]: PROSE,
			});
			return result.success && JSON.stringify(result.data).includes("Maria");
		});

		expect(sorted(keepsProse.map(clientColumnOf))).toEqual(
			sorted([...CLIENT_PROSE]),
		);
	});
});
