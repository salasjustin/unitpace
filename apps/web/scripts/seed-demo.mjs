// prints the sql for the demo unit, for looking at screens before the prism import exists. the
// people, their clients and every activity here are invented (design/canvas/*.dc.html); no carrier
// data is ever seeded. pnpm seed-demo / wipe-demo redirect this to a file and hand that to cf d1
// raw via scripts/d1.mjs.
//
// usage: node scripts/seed-demo.mjs [yyyy-mm-dd] [--wipe] [--remote]
//   --wipe    the delete block alone, no inserts
//   --remote  the sql is headed for the real d1; requires CONFIRM_REMOTE=<today, yyyy-mm-dd>
//
// the um seat is NOT seeded: it comes from /api/setup/first-um so the claim link and the sign-in
// method attach the way they do in production (spec/product.md §6).

// node strips the file's types itself (22.18 and later); every import it makes is type-only
import { PRESETS } from "../src/challenge/presets.ts";

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const WIPE_ONLY = flags.has("--wipe");

// the confirmation is today's date, so it can't be read off the repo and can't be pasted out of
// yesterday's shell history: the operator has to look at a calendar the moment they mean to run it.
// the refusal below names the format and nothing else — a message carrying the passing command is
// a paste away from the run it exists to stop
if (flags.has("--remote") && process.env.CONFIRM_REMOTE !== manilaToday()) {
	console.error(
		"refusing to build sql for the remote database.\n" +
			"set CONFIRM_REMOTE to today's date in Manila, yyyy-mm-dd, then run it again.",
	);
	process.exit(2);
}

const TODAY = args.find((a) => !a.startsWith("--")) ?? manilaToday();
/** the days the unit's activities are spread over, today included: a month-to-date span and a
 * life-to-date one read different figures off it */
const WINDOW_DAYS = 90;

/**
 * how much a seat logs over the window. `clients` is the status each client ends on, one per
 * client, so a strong seat's presentations outnumber its closes and its closes its submissions;
 * approaches, one row apiece, outnumber them all
 */
const TIERS = {
	strong: {
		approaches: 30,
		clients: [
			"submitted",
			"submitted",
			"closed",
			"presented",
			"presented",
			"scheduled",
		],
		ownLogs: 8,
	},
	middling: {
		approaches: 14,
		clients: ["submitted", "closed", "presented", "scheduled"],
		ownLogs: 4,
	},
	thin: { approaches: 5, clients: ["scheduled"], ownLogs: 1 },
	none: { approaches: 0, clients: [], ownLogs: 0 },
};

/**
 * the unit as the canvas draws it, minus the um; codes are invented, in the 8-digit prism shape.
 * `under` is the tree edge: a code here, or nothing for a seat sitting directly under the um.
 * `helpedBy` tags that seat's practice meeting with a helper, so one row shows on two agents'
 * screens. `presentsWithUm` tags its first presentation with the um, the only helper one takes.
 * `closedDaysAgo` closes the seat inside the window: its days before that still count in any span
 * covering them. `appointedDaysAgo` dates a rookie coded weeks ago,
 * inside the KASH passport's first 30 days; every other seat takes appointedOn's date, which reads
 * the order by index, so the order is load-bearing
 */
const AGENTS = [
	{ code: "70100001", name: "Renato Lazaro", tier: "strong" },
	{ code: "70100002", name: "Teresita Fajardo", tier: "strong" },
	{ code: "70100003", name: "Divina Grace Espino", tier: "middling" },
	{ code: "70100004", name: "Katrina Peralta", tier: "strong" },
	{
		code: "70100005",
		name: "Karina Villamor",
		under: "70100002",
		tier: "middling",
		helpedBy: "70100002",
		presentsWithUm: true,
	},
	{
		code: "70100006",
		name: "Lorna Aquino",
		under: "70100010",
		tier: "middling",
		helpedBy: "70100010",
		presentsWithUm: true,
		appointedDaysAgo: 40,
	},
	{
		code: "70100007",
		name: "Marlon Bernardo",
		under: "70100010",
		tier: "middling",
		closedDaysAgo: 45,
	},
	{
		code: "70100008",
		name: "Nadia Lucero",
		under: "70100010",
		tier: "thin",
		appointedDaysAgo: 20,
	},
	{
		code: "70100009",
		name: "Mia Tan",
		under: "70100005",
		tier: "thin",
		helpedBy: "70100005",
		appointedDaysAgo: 12,
	},
	{ code: "70100010", name: "Enrico Bacani", tier: "middling" },
	{ code: "70100011", name: "Chona Ramirez", status: "invited", tier: "none" },
];

/**
 * the recruit journey as migration 0001_furnish_the_catalogue_and_journey furnishes it, in the funnel's order: each item a tick can
 * point at, its kind, and the routes it is held to (none is every route). the coding pair is read
 * off the recruit and the agent list, never ticked, so it is not here
 */
const IIAP_ONLY = ["iiap-online-trad", "iiap-offsite-trad"];
const JOURNEY = [
	["career-preview-attended", "career-preview", "dated"],
	["application-e-licensing-form", "application", "tick"],
	["application-valid-id", "application", "tick"],
	["application-tin", "application", "tick"],
	["application-sss", "application", "tick"],
	["exam-registration-form", "exam", "tick"],
	["exam-valid-id", "exam", "tick"],
	["exam-atd-form", "exam", "tick"],
	["exam-form-0930-photo-signature", "exam", "tick", IIAP_ONLY],
	["exam-photo", "exam", "tick"],
	["exam-pru-review-certificate", "exam", "tick", IIAP_ONLY],
	["exam-iiap-registration-file", "exam", "tick", IIAP_ONLY],
	["exam-official-receipt", "exam", "tick"],
	["exam-fee", "exam", "payment"],
	["exam-registered", "exam", "tick"],
	["exam-sitting", "exam", "dated"],
	["exam-results", "exam", "tick"],
	["mtm-debriefing-paid", "mtm-debriefing", "payment"],
	["mtm-debriefing-attended", "mtm-debriefing", "dated"],
	["btc-paid", "btc", "payment"],
	["licensing-paid", "licensing", "payment"],
	["rop-1-ilt-1", "rop-1", "dated"],
	["rop-1-ilt-2", "rop-1", "dated"],
].map(([id, group, kind, routes = []]) => ({ id, group, kind, routes }));

/** src/activity/funnels.ts RECRUITMENT_STEPS, the journey's groups in order */
const RECRUITMENT_GROUPS = [
	"career-preview",
	"application",
	"exam",
	"mtm-debriefing",
	"btc",
	"licensing",
	"rop-1",
	"coding",
];

/**
 * people who signed up from a demo seat's link or qr, one standing in each group and one coded.
 * `at` is the group they are on: every item their route owes before it is done, and `partial` of
 * that group's own. `signedIn: false` has never opened the sign-in email. `coded` is the code the
 * admin typed and the day the agent list says it was appointed, landing an agent row with no seat.
 * addresses are on the reserved .invalid domain and a facebook on the reserved .example host, so
 * no seeded contact can reach a real person
 */
const RECRUITS = [
	{
		name: "Paolo Santiago",
		invitedBy: "70100001",
		via: "link",
		daysAgo: 1,
		at: "career-preview",
		signedIn: false,
	},
	{
		name: "Bea Magsino",
		invitedBy: "70100004",
		via: "qr",
		daysAgo: 3,
		at: "career-preview",
	},
	{
		name: "Jerome Villanueva",
		invitedBy: "70100005",
		via: "link",
		daysAgo: 6,
		at: "application",
		signedIn: false,
	},
	{
		name: "Aileen Cabrera",
		invitedBy: "70100002",
		via: "link",
		daysAgo: 9,
		at: "application",
		partial: 2,
	},
	{
		name: "Mark Anthony Ocampo",
		invitedBy: "70100002",
		via: "qr",
		daysAgo: 24,
		at: "exam",
		route: "iiap-online-trad",
		partial: 5,
	},
	{
		name: "Kristine Mae Salazar",
		invitedBy: "70100010",
		via: "link",
		daysAgo: 31,
		at: "exam",
		route: "ic-online",
		partial: 7,
		facebook: "https://www.facebook.example/kristine.mae.salazar",
	},
	{
		name: "Rhea Buenaventura",
		invitedBy: "70100002",
		via: "link",
		daysAgo: 42,
		at: "mtm-debriefing",
		route: "iiap-offsite-trad",
	},
	{
		name: "Carlo Dizon",
		invitedBy: "70100001",
		via: "qr",
		daysAgo: 50,
		at: "btc",
		route: "ic-offsite",
	},
	{
		name: "Janelle Robles",
		invitedBy: "70100004",
		via: "link",
		daysAgo: 61,
		at: "licensing",
		route: "iiap-online-trad",
	},
	{
		name: "Ramon Estrada",
		invitedBy: "70100006",
		via: "link",
		daysAgo: 70,
		at: "rop-1",
		route: "ic-online",
		partial: 1,
	},
	{
		name: "Grace Pangilinan",
		invitedBy: "70100005",
		via: "qr",
		daysAgo: 82,
		at: "coding",
		route: "iiap-offsite-trad",
	},
	{
		name: "Jericho Manalo",
		invitedBy: "70100001",
		via: "link",
		daysAgo: 88,
		at: "coding",
		route: "ic-online",
		coded: { code: "70100012", daysAgo: 8 },
		facebook: "https://www.facebook.example/jericho.manalo",
	},
];

/**
 * people not on the app whom their agent added by name: no sign-in, no email, and nothing ticked
 * yet, so each stands at the career preview
 */
const ADDED_RECRUITS = [
	{ name: "Joy Dimaculangan", invitedBy: "70100003", daysAgo: 2 },
	{ name: "Nestor Lualhati", invitedBy: "70100006", daysAgo: 5 },
];

/**
 * sittings the admin scheduled: an online career preview six days out for everyone still at it, one
 * held at a place five days back whose batch attended, an exam a week out for everyone standing at
 * the exam, and an ilt 1 three days back whose whole batch attended, so each member's item is done
 * on its day. `inDays` is from TODAY, negative for one already held; `startsAt` is manila time
 */
const RECRUIT_SESSIONS = [
	{
		item: "career-preview-attended",
		inDays: 6,
		startsAt: "14:00",
		place: null,
		meetingLink: "https://meet.example/demo-career-preview",
		createdDaysAgo: 1,
		members: [
			...RECRUITS.filter((r) => r.at === "career-preview").map((r) => r.name),
			...ADDED_RECRUITS.map((r) => r.name),
		],
	},
	{
		item: "career-preview-attended",
		inDays: -5,
		startsAt: "10:00",
		place: "Ortigas",
		createdDaysAgo: 8,
		// both signed up before its day, so the tick lands after the sign-up
		members: ["Jerome Villanueva", "Aileen Cabrera"],
	},
	{
		item: "exam-sitting",
		inDays: 7,
		place: "Makati",
		createdDaysAgo: 2,
		members: RECRUITS.filter((r) => r.at === "exam").map((r) => r.name),
	},
	{
		item: "rop-1-ilt-1",
		inDays: -3,
		place: null,
		createdDaysAgo: 12,
		// the two whose spread-out ticks put licensing before that day and any ilt 2 after it
		members: ["Ramon Estrada", "Grace Pangilinan"],
	},
].map((session, i) => ({
	...session,
	id: `demo-session-${String(i + 1).padStart(2, "0")}`,
	heldOn: shiftDays(TODAY, session.inDays),
}));

const OPEN_SEATS = AGENTS.filter((a) => !a.closedDaysAgo && !a.status).map(
	(a) => a.code,
);

/**
 * challenges started from the posters as createChallengeFrom copies them, then dated and filled by
 * the um. the running two overlap on the rookies, whose appointments put rookie training 1 inside
 * one's first 30 days and outside another's; reward yourself ran a week last month
 */
const CHALLENGES = [
	{
		preset: "running-man",
		title: `${monthName(shiftDays(TODAY, -20))} Running Man`,
		startDate: shiftDays(TODAY, -20),
		endDate: shiftDays(TODAY, 10),
		members: OPEN_SEATS,
	},
	{
		preset: "kash-passport",
		startDate: shiftDays(TODAY, -25),
		endDate: shiftDays(TODAY, 4),
		members: AGENTS.filter((a) => a.appointedDaysAgo).map((a) => a.code),
	},
	{
		preset: "reward-yourself",
		startDate: `${lastMonth()}-08`,
		endDate: `${lastMonth()}-14`,
		members: AGENTS.filter(
			(a) => OPEN_SEATS.includes(a.code) && a.tier !== "thin",
		).map((a) => a.code),
	},
];

/**
 * the clients, handed out in order to the seats that start one. an alias is a description of the
 * person and never a name: the app holds no client's real name. `job` is an occupation id the
 * migrations furnish; `typed` is what an agent put under *Other* — two differing only in capitals
 * and one the list already covers, the three the occupation sweep folds, folds in and refuses to
 * add. neither is *Not recorded*, and so is a missing `warmth`
 */
const CLIENTS = [
	{ alias: "Canteen tita", job: "business-owner", warmth: "warm" },
	{
		alias: "Gym buddy",
		job: "it-professional",
		warmth: "warm",
		referrer: "Spin class friend",
	},
	{ alias: "Barber shop kuya", job: "business-owner", warmth: "cold" },
	{ alias: "Choir friend from church", job: "teacher", warmth: "warm" },
	{ alias: "Neighbour in unit 3B", job: "bpo-or-call-centre" },
	{ alias: "Burger stall manager", typed: "Vlogger", warmth: "cold" },
	{ alias: "College blockmate", job: "engineer", warmth: "warm" },
	{ alias: "Tricycle driver at the corner", job: "driver", warmth: "cold" },
	{
		alias: "Cousin's officemate",
		job: "accountant",
		warmth: "warm",
		referrer: "Cousin from Cavite",
	},
	{ alias: "Carwash owner", job: "business-owner", warmth: "cold" },
	{ alias: "Salon ate", warmth: "cold" },
	{ alias: "Condo guard", job: "police-or-military", warmth: "cold" },
	{ alias: "Bakery owner", job: "business-owner", warmth: "warm" },
	{ alias: "Pickleball partner", typed: "vlogger", warmth: "warm" },
	{ alias: "Dentist's receptionist", job: "sales", warmth: "cold" },
	{ alias: "Seatmate on the bus", job: "ofw", warmth: "cold" },
	{ alias: "Laundry shop ate" },
	{ alias: "Office pantry friend", job: "bpo-or-call-centre", warmth: "warm" },
	{ alias: "Jeep terminal kuya", job: "driver", warmth: "cold" },
	{
		alias: "Sari-sari store owner",
		job: "business-owner",
		warmth: "warm",
		referrer: "Canteen tita",
	},
	{ alias: "Bank teller", job: "accountant", warmth: "cold" },
	{ alias: "Zumba classmate", job: "teacher", warmth: "warm" },
	{ alias: "Coffee shop barista", job: "student", warmth: "cold" },
	{ alias: "Water refill guy", job: "driver", warmth: "cold" },
	{ alias: "Pharmacy ate", typed: "Nurse", warmth: "warm" },
	{ alias: "Former boss", job: "business-owner", warmth: "warm" },
	{ alias: "Kapitbahay sa kanto", job: "retired", warmth: "warm" },
	{ alias: "Basketball teammate", job: "it-professional", warmth: "warm" },
	{ alias: "Mall kiosk seller", job: "sales", warmth: "cold" },
	{ alias: "HOA treasurer", job: "government-employee" },
	{ alias: "Grab rider", job: "driver", warmth: "cold" },
	{
		alias: "Math tutor",
		job: "teacher",
		warmth: "warm",
		referrer: "Zumba classmate",
	},
	{ alias: "Ukay-ukay seller", warmth: "cold" },
	{ alias: "Airbnb host", job: "ofw", warmth: "warm" },
	{ alias: "Spa therapist", job: "nurse", warmth: "cold" },
	{ alias: "Nephew's teacher", job: "teacher", warmth: "warm" },
	{ alias: "Parish office staff", job: "government-employee", warmth: "warm" },
	{ alias: "Bike shop mechanic", job: "engineer" },
	{ alias: "Karinderya cook", job: "business-owner", warmth: "cold" },
	{ alias: "Seafarer from the reunion", job: "seafarer", warmth: "warm" },
];

/** src/activity/funnels.ts APPROACH_KINDS; null is the plain approach, weighted to lead */
const PURPOSES = [null, null, "sell", "hire", "invite"];

/** src/activity/funnels.ts CLIENT_STEPS */
const CLIENT_STEPS = ["presented", "closed", "submitted"];

/** the agent's own catalogue logs, taken in turn; ids are the ones the migrations furnish */
const OWN_LOGS = [
	{ type: "post", variants: ["post-where-fb-wall", "post-for-branding"] },
	{ type: "follow-up", variants: ["follow-up-for-selling"] },
	{ type: "networking", variants: ["networking-new-friends"] },
	{ type: "post", variants: ["post-where-hiring-groups", "post-for-hiring"] },
	{ type: "client-servicing", variants: [] },
	{ type: "booth", variants: ["booth-table-top"] },
	{ type: "prospect-list", variants: ["prospect-list-clients"] },
	{ type: "post", variants: ["post-where-myday", "post-for-gratitude"] },
];

/**
 * the um's tick lists. neither carries an inviter — the record has no column for one. the career
 * orientation is today's, so it sits inside the open month the um's own list reads
 */
const UNIT_EVENTS = [
	{
		variant: "attend-career-orientation",
		daysAgo: 0,
		attendees: ["70100001", "70100003", "70100005", "70100008", "70100009"],
		sharedLearnings: ["70100001"],
	},
	// the rookies' trainings, which the KASH passport pays for inside each one's first 30 days only
	{
		variant: "attend-rookie-training-1",
		daysAgo: 15,
		attendees: ["70100006", "70100008", "70100009"],
		sharedLearnings: [],
	},
	{
		variant: "attend-rookie-training-2",
		daysAgo: 5,
		attendees: ["70100006", "70100008", "70100009"],
		sharedLearnings: [],
	},
];

/**
 * one row corrected and one removed, as correctActivity and removeActivity write them, so History
 * draws both. each takes the seat's latest row of that kind
 */
const CORRECTED = {
	agentCode: "70100001",
	type: "post",
	variants: ["post-where-instagram", "post-for-branding"],
};
const REMOVED = { agentCode: "70100003", step: "approached" };

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

// the like pattern every invented code matches. the wipe reaches its rows through it rather
// than naming a table alone, so a run against a database holding a real unit touches only the demo one
const DEMO_CODE_LIKE = "701000%";
const ofDemoAgent = `agent_code LIKE ${q(DEMO_CODE_LIKE)}`;
// first-um can land the um's own code inside the prefix; the seed never writes a um seat, so any
// um there is the real one: its seat and its own rows survive, and its carrier imports point at
// its user row by imported_by
const ofDemoSeatIn = (column) =>
	`${column} LIKE ${q(DEMO_CODE_LIKE)} AND ${column} NOT IN (SELECT agent_code FROM "user" WHERE role = 'um')`;
const ofDemoSeat = ofDemoSeatIn("agent_code");

// a demo row's id where a server input takes it through z.uuid(). version 8, which
// crypto.randomUUID, the minter of every real id, never makes: the prefix is a demo row's alone, so
// the wipe can reach one by it. the fourth group names the kind, the last counts within it
const DEMO_UUID_PREFIX = "00000000-0000-8000-";
const DEMO_UUID_LIKE = `${DEMO_UUID_PREFIX}%`;
const DEMO_UUID_KIND = {
	client: "8001",
	activity: "8002",
	challenge: "8003",
	group: "8004",
	row: "8005",
};
const demoUuid = (kind, n) =>
	`${DEMO_UUID_PREFIX}${DEMO_UUID_KIND[kind]}-${String(n).padStart(12, "0")}`;

const lines = [];
const say = (sql) => lines.push(sql);

say(
	WIPE_ONLY
		? "-- clears the demo unit."
		: "-- demo unit. invented people, invented activities. safe to wipe.",
);
sayWipe();
if (!WIPE_ONLY) sayUnit();
console.log(lines.join("\n"));

/**
 * everything the seed writes, cleared, plus what a demo session hangs off it. the only copy of the
 * list: `pnpm wipe-demo` runs this alone and the seed runs it first, so re-seeding is idempotent
 * and a table the seed starts writing can't be left behind by the wipe. the um seat and its
 * session survive; everything else goes.
 *
 * every statement reaches its rows through the demo agent codes or the invented ids — the same
 * database may hold a real unit, and a wipe that named a table alone would take it.
 */
function sayWipe() {
	say("PRAGMA defer_foreign_keys = on;");
	// the seed never writes this one, but a demo session does, and its fk to agent(agent_code)
	// is ON DELETE no action: one typed rate blocks the agent delete below
	say(`DELETE FROM persistency_entry WHERE ${ofDemoSeat};`);
	// the record, children first: a choice points at its activity, an activity at its client. one
	// statement takes a seat's whole supersede chain, so the self-reference never dangles between two
	say(
		`DELETE FROM activity_variant_choice WHERE activity_id IN (SELECT id FROM activity WHERE ${ofDemoSeat});`,
	);
	say(`DELETE FROM activity WHERE ${ofDemoSeat};`);
	// a row outside the demo unit may credit a demo seat as its helper. only the demo part goes:
	// the tag, whose fk to agent(agent_code) would block the agent delete below
	say(
		`UPDATE activity SET helped_by = NULL WHERE ${ofDemoSeatIn("helped_by")};`,
	);
	say(`DELETE FROM client WHERE ${ofDemoSeat};`);
	// a challenge the um composed is hers and stays; only its demo members go, whose fk to
	// agent(agent_code) would block the agent delete below
	say(`DELETE FROM challenge_member WHERE ${ofDemoSeat};`);
	// the seed's own challenges, whole: their groups, rows, narrowing and members cascade. a database
	// seeded before the ids were uuids still holds its challenges as demo-challenge-<preset>
	say(
		`DELETE FROM challenge WHERE id LIKE ${q(DEMO_UUID_LIKE)} OR id LIKE ${q("demo-challenge-%")};`,
	);
	// a local prism import can reach the demo codes. no foreign key to agent, so order is free; they
	// go because nothing tied to a demo code outlives the wipe. the snapshots are the um's and stay
	say(`DELETE FROM snapshot_agent WHERE ${ofDemoAgent};`);
	say(`DELETE FROM nap_row WHERE ${ofDemoAgent};`);
	// the seed's links and any a demo session made; the fk to agent(agent_code) is ON DELETE no action
	say(`DELETE FROM join_link WHERE ${ofDemoSeat};`);
	// the seed's sessions, and any a demo sitting scheduled over demo sign-ups alone. one holding a
	// real recruit stays, its demo members going with their sign-in below
	const demoRecruitIds = `SELECT id FROM recruit WHERE ${ofDemoSeatIn("invited_by")}`;
	say(
		`DELETE FROM recruit_session WHERE id LIKE ${q("demo-session-%")} OR (id IN (SELECT session_id FROM recruit_session_member WHERE recruit_id IN (${demoRecruitIds})) AND id NOT IN (SELECT session_id FROM recruit_session_member WHERE recruit_id NOT IN (${demoRecruitIds})));`,
	);
	// a recruit's fk to agent(agent_code) is ON DELETE no action, so every sign-up from a demo seat's
	// link goes, the seed's and a demo session's alike. the sign-in takes its record and ticks with it
	say(
		`DELETE FROM "user" WHERE id IN (SELECT user_id FROM recruit WHERE ${ofDemoSeatIn("invited_by")});`,
	);
	// an added recruit has no sign-in to take it, so it goes by its inviter
	say(`DELETE FROM recruit WHERE ${ofDemoSeatIn("invited_by")};`);
	say(`DELETE FROM "user" WHERE ${ofDemoSeat};`);
	// the edges go first: an agent row still pointed at by a sibling can't be deleted while it
	// stands, and the pointer may come from outside the demo unit if a seat was moved under one
	say(
		`UPDATE agent SET reports_to = NULL WHERE reports_to LIKE ${q(DEMO_CODE_LIKE)};`,
	);
	say(`DELETE FROM agent WHERE ${ofDemoSeat};`);
}

function sayUnit() {
	const now = Date.now();
	for (const [i, a] of AGENTS.entries()) {
		say(
			// the name as the agent list import stores it: personName's first-name-first title case
			`INSERT INTO agent (agent_code, name, appointment_date, termination_date) VALUES (${q(a.code)}, ${q(a.name)}, ${q(a.appointedDaysAgo ? shiftDays(TODAY, -a.appointedDaysAgo) : appointedOn(i))}, ${orNull(a.closedDaysAgo && shiftDays(TODAY, -a.closedDaysAgo))});`,
		);
		say(
			`INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at, role, status, agent_code) VALUES (` +
				[
					q(`demo-${a.code}`),
					q(a.name),
					q(`${slug(a.name)}@example.invalid`),
					0,
					now,
					now,
					q("agent"),
					q(a.closedDaysAgo ? "closed" : (a.status ?? "active")),
					q(a.code),
				].join(", ") +
				");",
		);
		// a fixed token, so a local walk-through's link survives a reseed. a real deployment's are
		// random, made by ensureJoinLink the first time the agent opens Recruits
		say(
			`INSERT INTO join_link (agent_code, token, created_on) VALUES (${q(a.code)}, ${q(`demo-join-link-${a.code}`)}, ${q(TODAY)});`,
		);
	}

	// the edges land after every agent row exists, so a parent may sit anywhere in the list above
	for (const a of AGENTS) {
		if (!a.under) continue;
		say(
			`UPDATE agent SET reports_to = ${q(a.under)} WHERE agent_code = ${q(a.code)};`,
		);
	}

	const { clients, activities } = unitDays();
	for (const c of clients) {
		say(
			`INSERT INTO client (id, agent_code, alias, occupation_id, occupation_other, warmth, referrer_alias, scheduled_on, created_at) VALUES (${[
				q(c.id),
				q(c.agentCode),
				q(c.alias),
				orNull(c.job),
				orNull(c.typed),
				orNull(c.warmth),
				orNull(c.referrer),
				q(c.scheduledOn),
				c.createdAt,
			].join(", ")});`,
		);
	}
	for (const a of activities) {
		say(
			`INSERT INTO activity (id, agent_code, activity_date, funnel_step, activity_type_id, purpose, recorded_by, client_id, helped_by, supersedes_id, removal, recorded_at) VALUES (${[
				q(a.id),
				q(a.agentCode),
				q(a.date),
				orNull(a.funnelStep),
				orNull(a.activityTypeId),
				orNull(a.purpose),
				q(a.recordedBy),
				orNull(a.clientId),
				a.withUm ? umOtherThan(a.agentCode) : orNull(a.helpedBy),
				orNull(a.supersedesId),
				a.removal ? 1 : 0,
				a.recordedAt,
			].join(", ")});`,
		);
	}
	for (const a of activities) {
		for (const variant of a.variantIds) {
			say(
				`INSERT INTO activity_variant_choice (activity_id, variant_id) VALUES (${q(a.id)}, ${q(variant)});`,
			);
		}
	}

	sayRecruits();
	sayRecruitSessions();
	sayChallenges();
}

/** each challenge as createChallengeFrom writes a preset's, narrowingOf's rows included */
function sayChallenges() {
	for (const [i, c] of CHALLENGES.entries()) {
		const preset = PRESETS.find((one) => one.id === c.preset);
		const id = demoUuid("challenge", i + 1);
		// a group or row counts from the challenge's own thousand, so its id reads which one it is in
		const within = (kind, n) => demoUuid(kind, (i + 1) * 1000 + n);
		say(
			`INSERT INTO challenge (id, title, start_date, end_date, goal_points, prize, first_days_from_coded) VALUES (${[
				q(id),
				q(c.title ?? preset.title),
				q(c.startDate),
				q(c.endDate),
				numOrNull(preset.goal?.points),
				orNull(preset.prize),
				numOrNull(preset.firstDaysFromCoded),
			].join(", ")});`,
		);
		const groupId = (name) => within("group", preset.groups.indexOf(name) + 1);
		for (const [sortOrder, name] of preset.groups.entries()) {
			say(
				`INSERT INTO challenge_group (id, challenge_id, name, sort_order) VALUES (${q(groupId(name))}, ${q(id)}, ${q(name)}, ${sortOrder});`,
			);
		}
		for (const [sortOrder, row] of preset.rows.entries()) {
			const rowId = within("row", sortOrder + 1);
			say(
				`INSERT INTO challenge_row (id, challenge_id, funnel_step, activity_type_id, points_each, for_every_n, daily_cap, total_cap, sort_order, group_id) VALUES (${[
					q(rowId),
					q(id),
					orNull(row.base.funnelStep),
					orNull(row.base.activityTypeId),
					row.pointsEach,
					numOrNull(row.forEveryN),
					numOrNull(row.dailyCap),
					numOrNull(row.totalCap),
					sortOrder,
					row.group === null ? "NULL" : q(groupId(row.group)),
				].join(", ")});`,
			);
			for (const variant of new Set(row.base.variantIds ?? [])) {
				say(
					`INSERT INTO challenge_row_variant (row_id, variant_id) VALUES (${q(rowId)}, ${q(variant)});`,
				);
			}
			const { countDays, minApi } = row.rule;
			// a rule of every default writes no row, as narrowingOf leaves it out
			if (countDays || minApi !== null) {
				say(
					`INSERT INTO challenge_row_rule (row_id, count_days, min_api) VALUES (${q(rowId)}, ${countDays ? 1 : 0}, ${numOrNull(minApi)});`,
				);
			}
		}
		for (const agentCode of c.members) {
			say(
				`INSERT INTO challenge_member (challenge_id, agent_code) VALUES (${q(id)}, ${q(agentCode)});`,
			);
		}
	}
}

/**
 * each recruit as signUpRecruit writes them, then the admin's ticks as tickRecruitItem does: a
 * dated item or payment carries its date, a payment its receipt number too. the ticks spread from
 * the sign-up day to yesterday, or to the day before a coded one's appointment. a career preview
 * reached outside a session was an agent's table top. the added recruits follow, name only
 */
function sayRecruits() {
	let receipts = 0;
	for (const [i, r] of RECRUITS.entries()) {
		const n = String(i + 1).padStart(2, "0");
		const id = recruitId(r.name);
		const userId = `demo-recruit-user-${n}`;
		const signedUpOn = shiftDays(TODAY, -r.daysAgo);
		const createdAt = dayStart(signedUpOn);
		if (r.coded) {
			// what the agent list import lands for a code no seat carries yet: its name and dates
			say(
				`INSERT INTO agent (agent_code, name, appointment_date) VALUES (${q(r.coded.code)}, ${q(r.name)}, ${q(shiftDays(TODAY, -r.coded.daysAgo))});`,
			);
		}
		say(
			`INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at, role, status) VALUES (${[
				q(userId),
				q(r.name),
				q(`${slug(r.name)}@example.invalid`),
				r.signedIn === false ? 0 : 1,
				createdAt,
				createdAt,
				q("recruit"),
				q("active"),
			].join(", ")});`,
		);
		say(
			`INSERT INTO recruit (id, user_id, invited_by, via, facebook, signed_up_on, exam_route, agent_code) VALUES (${[
				q(id),
				q(userId),
				q(r.invitedBy),
				q(r.via),
				orNull(r.facebook),
				q(signedUpOn),
				orNull(r.route),
				orNull(r.coded?.code),
			].join(", ")});`,
		);

		const current = RECRUITMENT_GROUPS.indexOf(r.at);
		const owed = JOURNEY.filter(
			(item) =>
				!r.route || item.routes.length === 0 || item.routes.includes(r.route),
		);
		const done = [
			...owed.filter(
				(item) => RECRUITMENT_GROUPS.indexOf(item.group) < current,
			),
			...owed.filter((item) => item.group === r.at).slice(0, r.partial ?? 0),
		];
		const lastDay = shiftDays(TODAY, -(r.coded ? r.coded.daysAgo + 1 : 1));
		const span = Math.max(daysBetween(signedUpOn, lastDay), 0);
		for (const [k, item] of done.entries()) {
			// marking attendance ticks the item done on the session's day
			const attended = RECRUIT_SESSIONS.find(
				(session) =>
					session.item === item.id && session.members.includes(r.name),
			);
			const doneOn =
				attended?.heldOn ??
				shiftDays(
					signedUpOn,
					Math.floor((k * span) / Math.max(done.length - 1, 1)),
				);
			let receipt = null;
			if (item.kind === "payment") {
				receipts += 1;
				receipt = `OR-${String(204_100 + receipts).padStart(7, "0")}`;
			}
			const via =
				item.id === "career-preview-attended"
					? attended
						? "session"
						: "table-top"
					: null;
			say(
				`INSERT INTO recruit_item (recruit_id, item_id, done_on, receipt_number, via) VALUES (${q(id)}, ${q(item.id)}, ${q(doneOn)}, ${orNull(receipt)}, ${orNull(via)});`,
			);
		}
	}
	for (const r of ADDED_RECRUITS) {
		say(
			`INSERT INTO recruit (id, user_id, invited_by, via, signed_up_on, name) VALUES (${[
				q(recruitId(r.name)),
				"NULL",
				q(r.invitedBy),
				q("added"),
				q(shiftDays(TODAY, -r.daysAgo)),
				q(r.name),
			].join(", ")});`,
		);
	}
}

function recruitId(name) {
	const i = RECRUITS.findIndex((r) => r.name === name);
	if (i >= 0) return `demo-recruit-${String(i + 1).padStart(2, "0")}`;
	const added = ADDED_RECRUITS.findIndex((r) => r.name === name);
	if (added < 0) throw new Error(`no demo recruit is named ${name}`);
	return `demo-recruit-added-${String(added + 1).padStart(2, "0")}`;
}

function sayRecruitSessions() {
	for (const session of RECRUIT_SESSIONS) {
		say(
			`INSERT INTO recruit_session (id, item_id, held_on, starts_at, place, meeting_link, created_on) VALUES (${[
				q(session.id),
				q(session.item),
				q(session.heldOn),
				orNull(session.startsAt),
				orNull(session.place),
				orNull(session.meetingLink),
				q(shiftDays(TODAY, -session.createdDaysAgo)),
			].join(", ")});`,
		);
		for (const name of session.members) {
			say(
				`INSERT INTO recruit_session_member (session_id, recruit_id) VALUES (${q(session.id)}, ${q(recruitId(name))});`,
			);
		}
	}
}

/**
 * every seat's clients and activities over the window, in the row shapes the app's own writers
 * produce (src/activity/activity.server.ts, src/activity/unit-event.server.ts,
 * src/clients/clients.server.ts). deterministic in TODAY, so re-seeding the same day produces the
 * same unit and a screenshot stays comparable
 */
function unitDays() {
	const firstDay = shiftDays(TODAY, -(WINDOW_DAYS - 1));
	const clients = [];
	const activities = [];
	const nextId = (kind, list) => demoUuid(kind, list.length + 1);
	const log = (random, row) => {
		const written = {
			id: nextId("activity", activities),
			funnelStep: null,
			activityTypeId: null,
			purpose: null,
			recordedBy: "agent",
			clientId: null,
			helpedBy: null,
			withUm: false,
			supersedesId: null,
			removal: false,
			variantIds: [],
			// through a manila working day, 09:00 to 19:00
			recordedAt: dayStart(row.date) + Math.floor(random() * 600) * 60_000,
			...row,
		};
		activities.push(written);
		return written;
	};

	for (const seat of AGENTS) {
		const tier = TIERS[seat.tier];
		const random = seeded(`${TODAY}#${seat.code}`);
		const lastDay = seat.closedDaysAgo
			? shiftDays(TODAY, -seat.closedDaysAgo - 1)
			: TODAY;
		const someDay = (from = firstDay) =>
			shiftDays(from, Math.floor(random() * (daysBetween(from, lastDay) + 1)));
		const own = { agentCode: seat.code };

		// the first on the seat's last day, so today's span has something to show for every open seat
		for (let n = 0; n < tier.approaches; n += 1) {
			log(random, {
				...own,
				date: n === 0 ? lastDay : someDay(),
				funnelStep: "approached",
				purpose: PURPOSES[Math.floor(random() * PURPOSES.length)],
			});
		}

		let tagged = false;
		for (const status of tier.clients) {
			const pool = CLIENTS[clients.length % CLIENTS.length];
			const id = nextId("client", clients);
			const reached = CLIENT_STEPS.slice(0, CLIENT_STEPS.indexOf(status) + 1);
			// each step a few days after the last, the furthest no later than the seat's last day
			const dates = [someDay(shiftDays(firstDay, 12))];
			while (dates.length < reached.length)
				dates.unshift(shiftDays(dates[0], -(1 + Math.floor(random() * 4))));
			// an open seat's appointment still to come; a closed seat's was kept before it closed
			const scheduledOn =
				reached.length > 0
					? dates[0]
					: seat.closedDaysAgo
						? someDay()
						: shiftDays(TODAY, 1 + Math.floor(random() * 6));
			clients.push({
				id,
				agentCode: seat.code,
				...pool,
				scheduledOn,
				createdAt: dayStart(scheduledOn < TODAY ? scheduledOn : TODAY),
			});
			for (const [n, step] of reached.entries()) {
				const withUm = step === "presented" && seat.presentsWithUm && !tagged;
				if (withUm) tagged = true;
				log(random, {
					...own,
					date: dates[n],
					funnelStep: step,
					recordedBy: "client_move",
					clientId: id,
					withUm,
				});
			}
		}

		for (let n = 0; n < tier.ownLogs; n += 1) {
			const pick = OWN_LOGS[n % OWN_LOGS.length];
			log(random, {
				...own,
				date: someDay(),
				activityTypeId: pick.type,
				variantIds: pick.variants,
			});
		}

		if (seat.helpedBy) {
			log(random, {
				...own,
				date: someDay(),
				activityTypeId: "practice-meeting",
				variantIds: ["practice-meeting-with-a-senior-agent"],
				helpedBy: seat.helpedBy,
			});
		}
	}

	const random = seeded(`${TODAY}#unit`);
	for (const event of UNIT_EVENTS) {
		const date = shiftDays(TODAY, -event.daysAgo);
		for (const agentCode of event.attendees) {
			log(random, {
				agentCode,
				date,
				activityTypeId: "attend",
				recordedBy: "unit",
				variantIds: event.sharedLearnings.includes(agentCode)
					? [event.variant, "attend-shared-learnings"]
					: [event.variant],
			});
		}
	}

	const latest = (match) =>
		activities
			.filter(match)
			.reduce(
				(last, row) => (last && last.date >= row.date ? last : row),
				null,
			);
	const original = latest(
		(row) =>
			row.agentCode === CORRECTED.agentCode &&
			row.activityTypeId === CORRECTED.type,
	);
	// correctActivity: a later row carrying the corrected values, the recorder the original's
	log(random, {
		agentCode: original.agentCode,
		date: original.date,
		activityTypeId: CORRECTED.type,
		recordedBy: original.recordedBy,
		variantIds: CORRECTED.variants,
		supersedesId: original.id,
		recordedAt: original.recordedAt + 3_600_000,
	});
	const removed = latest(
		(row) =>
			row.agentCode === REMOVED.agentCode && row.funnelStep === REMOVED.step,
	);
	// removalRowFor: the original's columns, no variants, standing in for nothing
	log(random, {
		agentCode: removed.agentCode,
		date: removed.date,
		funnelStep: removed.funnelStep,
		purpose: removed.purpose,
		activityTypeId: removed.activityTypeId,
		recordedBy: removed.recordedBy,
		clientId: removed.clientId,
		helpedBy: removed.helpedBy,
		withUm: removed.withUm,
		supersedesId: removed.id,
		removal: true,
		recordedAt: removed.recordedAt + 3_600_000,
	});

	return { clients, activities };
}

/** a repeatable stream of numbers in [0, 1) for one key (mulberry32) */
function seeded(key) {
	let state = [...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
	};
}

/** 09:00 in manila on a yyyy-mm-dd, as epoch ms */
function dayStart(date) {
	return Date.parse(`${date}T01:00:00Z`);
}

/**
 * the um's code, read at insert time: the seed never writes the um, first-um does. null with no um
 * yet, or when the um is the row's own agent, so a presentation is untagged rather than self-tagged
 */
function umOtherThan(agentCode) {
	return `(SELECT agent_code FROM "user" WHERE role = 'um' AND agent_code <> ${q(agentCode)})`;
}

function orNull(value) {
	return value ? q(value) : "NULL";
}

/** a number as its literal, where 0 is a value and only a missing one is null */
function numOrNull(value) {
	return value ?? "NULL";
}

function shiftDays(date, days) {
	const d = new Date(`${date}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}

function daysBetween(from, to) {
	return Math.round(
		(Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
			86_400_000,
	);
}

/** the month before TODAY's, yyyy-mm */
function lastMonth() {
	return shiftDays(`${TODAY.slice(0, 7)}-01`, -1).slice(0, 7);
}

function monthName(date) {
	return new Intl.DateTimeFormat("en", {
		month: "long",
		timeZone: "UTC",
	}).format(new Date(`${date}T00:00:00Z`));
}

function manilaToday() {
	return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(
		new Date(),
	);
}

/** spread appointments over the last three years so rookie tenure has both sides of its cut-off */
function appointedOn(i) {
	const d = new Date(`${TODAY}T00:00:00Z`);
	d.setUTCMonth(d.getUTCMonth() - (2 + i * 4));
	return d.toISOString().slice(0, 10);
}

function slug(name) {
	return name.toLowerCase().replace(/[^a-z]+/g, ".");
}
