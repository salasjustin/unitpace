import { relations, sql } from "drizzle-orm";
import {
	type AnySQLiteColumn,
	check,
	index,
	integer,
	primaryKey,
	real,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { ExamRoute } from "@/activity/exam-routes";
import type { ClientStep, RecruitmentGroup } from "@/activity/funnels";
import type { ReportType } from "@/carrier/report";
import type { PlanCurrency, PlanType } from "@/plans/plans-inputs";

export type SeatRole = "um" | "admin" | "agent";
/** whose sign-in a `user` row is: a seat's, or a recruit's, who signed up from an agent's link and holds no seat */
export type UserRole = SeatRole | "recruit";
export type SeatStatus = "invited" | "active" | "closed";

/**
 * a sign-in: better auth's user row plus the seat fields (spec/domain.md §2). a recruit's row has
 * no agent code, and its mobile and image stay null — the app holds no phone or image of a recruit
 */
export const user = sqliteTable("user", {
	id: text("id").primaryKey(),
	name: text("name").notNull(),
	email: text("email").notNull().unique(),
	emailVerified: integer("email_verified", { mode: "boolean" })
		.default(false)
		.notNull(),
	image: text("image"),
	createdAt: integer("created_at", { mode: "timestamp_ms" })
		.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
		.notNull(),
	updatedAt: integer("updated_at", { mode: "timestamp_ms" })
		.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
		.$onUpdate(() => /* @__PURE__ */ new Date())
		.notNull(),
	role: text("role").$type<UserRole>().notNull(),
	status: text("status").$type<SeatStatus>().notNull(),
	// the agent's own, typed on their Profile; null until they type one
	mobile: text("mobile"),
	// the join to the agent row, which carries the name, the service dates and the tree edge
	agentCode: text("agent_code").unique(),
});

export const session = sqliteTable(
	"session",
	{
		id: text("id").primaryKey(),
		expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
		token: text("token").notNull().unique(),
		createdAt: integer("created_at", { mode: "timestamp_ms" })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull(),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" })
			.$onUpdate(() => /* @__PURE__ */ new Date())
			.notNull(),
		ipAddress: text("ip_address"),
		userAgent: text("user_agent"),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
	},
	(table) => [index("session_userId_idx").on(table.userId)],
);

export const account = sqliteTable(
	"account",
	{
		id: text("id").primaryKey(),
		accountId: text("account_id").notNull(),
		providerId: text("provider_id").notNull(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		accessToken: text("access_token"),
		refreshToken: text("refresh_token"),
		idToken: text("id_token"),
		accessTokenExpiresAt: integer("access_token_expires_at", {
			mode: "timestamp_ms",
		}),
		refreshTokenExpiresAt: integer("refresh_token_expires_at", {
			mode: "timestamp_ms",
		}),
		scope: text("scope"),
		password: text("password"),
		createdAt: integer("created_at", { mode: "timestamp_ms" })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull(),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" })
			.$onUpdate(() => /* @__PURE__ */ new Date())
			.notNull(),
	},
	(table) => [
		index("account_userId_idx").on(table.userId),
		// one google identity signs in to exactly one seat
		uniqueIndex("account_providerId_accountId_uidx").on(
			table.providerId,
			table.accountId,
		),
	],
);

export const verification = sqliteTable(
	"verification",
	{
		id: text("id").primaryKey(),
		identifier: text("identifier").notNull(),
		value: text("value").notNull(),
		expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
		createdAt: integer("created_at", { mode: "timestamp_ms" })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull(),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => /* @__PURE__ */ new Date())
			.notNull(),
	},
	(table) => [index("verification_identifier_idx").on(table.identifier)],
);

/**
 * an agent code's agency-side row (spec/domain.md §2): the tree edge and the dated title changes.
 * the carrier's own name and dates land here with the prism import; a seat points at it by agent code
 */
export const agent = sqliteTable(
	"agent",
	{
		agentCode: text("agent_code").primaryKey(),
		// as the carrier's export spells it; null until something names the code
		name: text("name"),
		// the tree edge, set by hand — prism has none. null at the root; cycles refused on write (./tree.ts)
		reportsTo: text("reports_to").references(
			(): AnySQLiteColumn => agent.agentCode,
		),
		// manila calendar dates, yyyy-mm-dd; the two service dates order by string comparison
		appointmentDate: text("appointment_date"),
		terminationDate: text("termination_date"),
		// the day the um tagged the agent inactive: off active counts from that day, still coded at
		// the carrier, sign-in untouched. set and cleared by hand, never by an import
		inactiveSince: text("inactive_on"),
		brokeAwayAt: text("broke_away_at"),
		promotedAt: text("promoted_at"),
	},
	// one step down the tree; a downline walk repeats it per level
	(table) => [index("agent_reportsTo_idx").on(table.reportsTo)],
);

/**
 * how a recruit reached the unit: the agent's link, or its qr code — or `added`, a record an agent
 * or the um entered by hand for someone not on the app
 */
export type RecruitVia = "link" | "qr" | "added";

/**
 * what the unit keeps about a recruit: someone who signed up from an agent's link, or someone not on
 * the app whom an agent or the um added by name. a signed-in recruit's name and email are the `user`
 * row's, and never copied here. `src/client-privacy.test.ts` writes this table's
 * permitted columns down by name and asserts they are exactly what it holds, so a later column
 * fails the test by existing (plan/activity-record/brief.md §Recruits)
 */
export const recruit = sqliteTable(
	"recruit",
	{
		id: text("id").primaryKey(),
		// at most one record per sign-in, null on an added record until its person signs in; deleting
		// the sign-in deletes the record with it
		userId: text("user_id")
			.unique()
			.references(() => user.id, { onDelete: "cascade" }),
		// the agent code of the link they used — the link decides it, never the recruit. no delete
		// rule: an agent row is never deleted
		invitedBy: text("invited_by")
			.notNull()
			.references(() => agent.agentCode),
		// no check: a check on this table would turn every later column into a table rebuild
		via: text("via").$type<RecruitVia>().notNull(),
		// a profile url or handle, as the recruit typed it; how the unit reaches them, never sent to
		facebook: text("facebook"),
		// manila calendar date, yyyy-mm-dd
		signedUpOn: text("signed_up_on").notNull(),
		// named by the admin; every journey item stays shown whatever the route
		examRoute: text("exam_route").$type<ExamRoute>(),
		// typed by the admin once coded. no key to `agent`: the code is typed before the agent list
		// import carries it
		agentCode: text("agent_code"),
		// an added record's name, as typed; null whenever `user_id` is set, since a sign-in's name is
		// the `user` row's. the pairing is the writes' to hold, per the no-check rule above
		name: text("name"),
	},
	(table) => [
		// an agent's *Recruits signed up*
		index("recruit_invitedBy_idx").on(table.invitedBy),
		uniqueIndex("recruit_agentCode_uidx").on(table.agentCode),
	],
);

/**
 * an agent's join link. the token is the only thing a public link carries: random, and never an
 * encoding of the agent code, so a sequential code can't be walked to a name on the landing
 */
export const joinLink = sqliteTable("join_link", {
	// no delete rule: an agent row is never deleted
	agentCode: text("agent_code")
		.primaryKey()
		.references(() => agent.agentCode),
	token: text("token").notNull().unique(),
	// manila calendar date, yyyy-mm-dd
	createdOn: text("created_on").notNull(),
});

/**
 * what a recruit's page records against a journey item: a plain tick, a tick with its date, a
 * payment (a date and a typed official receipt number, never an amount), and the two coding items —
 * the date coded read from the agent list import, the agent code typed by the admin
 */
export type JourneyItemKind =
	| "tick"
	| "dated"
	| "payment"
	| "coded-on"
	| "agent-code";

/**
 * one requirement on the admin's recruit journey, inside one of the recruitment funnel's eight
 * groups. the groups are the funnel and fixed, so an item names its group by the funnel's step id
 * and no table holds them. seeded from the approved board by migration, so a fresh deployment
 * already holds the journey. `src/client-privacy.test.ts` writes its columns down by name
 */
export const journeyItem = sqliteTable(
	"journey_item",
	{
		// a slug for the seeded rows: later work points at them, and a renamed item keeps its id
		id: text("id").primaryKey(),
		name: text("name").notNull(),
		// no check on this table or the next: one would turn every later column into a table rebuild
		funnelGroup: text("funnel_group").$type<RecruitmentGroup>().notNull(),
		kind: text("kind").$type<JourneyItemKind>().notNull(),
		// the board's own gloss on an item, shown beside its name
		note: text("note"),
		// within its group; the groups themselves go in the funnel's order
		sortOrder: integer("sort_order").notNull(),
	},
	(table) => [index("journey_item_funnelGroup_idx").on(table.funnelGroup)],
);

/** an exam route a journey item applies to. an item with no row here applies on every route */
export const journeyItemRoute = sqliteTable(
	"journey_item_route",
	{
		itemId: text("item_id")
			.notNull()
			.references(() => journeyItem.id, { onDelete: "cascade" }),
		route: text("route").$type<ExamRoute>().notNull(),
	},
	(table) => [primaryKey({ columns: [table.itemId, table.route] })],
);

/** how a recruit got through the career preview: a scheduled session, or an agent's table top */
export type CareerPreviewVia = "session" | "table-top";

/**
 * a journey item a recruit has done, one row per (recruit, item); unticking deletes the row, and no
 * history is kept. what `done_on` means follows the item's kind: the day ticked, the date the admin
 * gives (an exam sitting, a training), or the day paid. `src/client-privacy.test.ts` writes its
 * columns down by name
 */
export const recruitItem = sqliteTable(
	"recruit_item",
	{
		recruitId: text("recruit_id")
			.notNull()
			.references(() => recruit.id, { onDelete: "cascade" }),
		// keyed by id, so progress follows an item through renames and moves. no delete rule: the
		// journey has no delete path
		itemId: text("item_id")
			.notNull()
			.references(() => journeyItem.id),
		// manila calendar date, yyyy-mm-dd
		doneOn: text("done_on").notNull(),
		// a payment's official receipt number, as typed
		receiptNumber: text("receipt_number"),
		// the route to the career preview item; null on every other item
		via: text("via").$type<CareerPreviewVia>(),
	},
	(table) => [primaryKey({ columns: [table.recruitId, table.itemId] })],
);

/**
 * a sitting the admin schedules for one dated journey item — an exam, an ilt, a debriefing — which
 * each recruit ticked into it sees while the item is undone. that the item is `dated` is the
 * write's to enforce: a check here would turn every later column into a table rebuild.
 * `src/client-privacy.test.ts` writes its columns down by name
 */
export const recruitSession = sqliteTable(
	"recruit_session",
	{
		id: text("id").primaryKey(),
		// no delete rule: the journey has no delete path
		itemId: text("item_id")
			.notNull()
			.references(() => journeyItem.id),
		// manila calendar date, yyyy-mm-dd; may be ahead of today
		heldOn: text("held_on").notNull(),
		// manila time, hh:mm on a 24-hour clock
		startsAt: text("starts_at"),
		// a venue's name in words, never an address line
		place: text("place"),
		// an online session's url, the unit's own and never a person's
		meetingLink: text("meeting_link"),
		// manila calendar date, yyyy-mm-dd
		createdOn: text("created_on").notNull(),
	},
	(table) => [index("recruit_session_itemId_idx").on(table.itemId)],
);

/** a recruit in a session's batch; goes with either the session or the recruit */
export const recruitSessionMember = sqliteTable(
	"recruit_session_member",
	{
		sessionId: text("session_id")
			.notNull()
			.references(() => recruitSession.id, { onDelete: "cascade" }),
		recruitId: text("recruit_id")
			.notNull()
			.references(() => recruit.id, { onDelete: "cascade" }),
	},
	(table) => [
		primaryKey({ columns: [table.sessionId, table.recruitId] }),
		// a recruit's own page finds their sessions
		index("recruit_session_member_recruitId_idx").on(table.recruitId),
	],
);

/**
 * who recorded an event (plan/activity-record/activities.md §Who records an event). `client_move`
 * is a funnel step the agent recorded on a person, `person` a recruit who signed themselves up,
 * `unit` the um logging one event for everyone ticked, `import` the nightly prism file
 */
export type RecordedBy = "agent" | "client_move" | "person" | "unit" | "import";

/**
 * the sales funnel's steps an activity may carry. built in, never a catalogue row: nothing creates
 * one and no path renames or deletes one (`src/activity/funnels.ts` declares both funnels whole).
 * *issued* is absent on purpose — it stays a read of the prism import, so no activity carries it
 */
export type FunnelStep = "approached" | "presented" | "closed" | "submitted";

/**
 * why an approach was made, on an approach and nowhere else. built in beside the funnel's steps
 * rather than a catalogue row or a variant: a um composes, renames and deletes those, and a tag
 * home's counter writes has to outlive all three (plan/activity-record/decisions.md §the approach
 * counter takes a purpose). a plain approach is the null and no purpose is ever worth points
 */
export type ApproachPurpose = "sell" | "hire" | "invite";

/**
 * a category of the unit's own activities, which the um creates, renames and deletes freely
 * (plan/activity-record/brief.md §Funnels, categories and who logs what). the two funnels are not
 * categories and hold no row here. seeded from `activities.md` by migration, so a fresh deployment
 * with no demo seed is already furnished
 */
export const category = sqliteTable(
	"category",
	{
		// a slug rather than a generated id: the seeded rows are the ones later work points at
		id: text("id").primaryKey(),
		name: text("name").notNull(),
		// the order the activities screen and the agent's picker show them in
		sortOrder: integer("sort_order").notNull(),
	},
	(table) => [
		// case-insensitive, so *Advertisement* and *advertisement* are the one category the um means
		// (t11). the row keeps the capitals they typed; the collation is the index's
		uniqueIndex("category_name_uidx").on(sql`${table.name} collate nocase`),
	],
);

/** one activity a unit can log, inside a category, with who records it */
export const activityType = sqliteTable(
	"activity_type",
	{
		id: text("id").primaryKey(),
		// no delete rule: a category holding activities cannot be deleted out from under them
		categoryId: text("category_id")
			.notNull()
			.references(() => category.id),
		name: text("name").notNull(),
		recordedBy: text("recorded_by").$type<RecordedBy>().notNull(),
		sortOrder: integer("sort_order").notNull(),
		// null is unpriced, not worth 0. a variant's price wins over its activity's
		defaultPoints: integer("default_points"),
	},
	(table) => [
		index("activity_type_categoryId_idx").on(table.categoryId),
		// case-insensitive on the name, as on the category above (t11)
		uniqueIndex("activity_type_categoryId_name_uidx").on(
			table.categoryId,
			sql`${table.name} collate nocase`,
		),
	],
);

/**
 * a variant of an activity, so the unit's list stays short and a challenge can narrow to one.
 * `axis` is the question it answers: *Post* asks two, *where* and *what for*, and every other
 * activity asks once — null. no unique index on the name: the key would run through that nullable
 * axis, and sqlite counts two nulls as distinct, so the rule is the write path's (t11)
 */
export const activityVariant = sqliteTable(
	"activity_variant",
	{
		id: text("id").primaryKey(),
		// no delete rule, as on activity_type: an activity holding variants is not deleted under them
		activityTypeId: text("activity_type_id")
			.notNull()
			.references(() => activityType.id),
		axis: text("axis"),
		name: text("name").notNull(),
		sortOrder: integer("sort_order").notNull(),
		// null is unpriced, not worth 0; wins over the activity's own price
		defaultPoints: integer("default_points"),
	},
	(table) => [
		index("activity_variant_activityTypeId_idx").on(table.activityTypeId),
	],
);

/**
 * the unit's occupation list, shared by the challenge composer and a client's details. seeded with
 * the starter list (plan/activity-record/brief.md §A fresh deployment starts furnished); what agents
 * type under "Other" returns to the um in a sweep rather than landing here on its own
 */
export const occupation = sqliteTable(
	"occupation",
	{
		id: text("id").primaryKey(),
		name: text("name").notNull(),
		sortOrder: integer("sort_order").notNull(),
	},
	(table) => [
		// case-insensitive, as on the category and the activity (t11): *Driver* and *driver* are the
		// one job the um means, and this list exists to hold one row per job. the row keeps the
		// capitals she typed; the collation is the index's
		uniqueIndex("occupation_name_uidx").on(sql`${table.name} collate nocase`),
	],
);

/**
 * a typed occupation the um has seen and left off the list: *Leave* in the sweep, which alone
 * resolves nothing on its own (ticket t12). *Add* and *Fold in* move the clients onto an
 * `occupation_id` and the value stops being an *Other*, so only this decision needs storing.
 *
 * unique on the value and holding no client: a second client typing the same thing stays dismissed,
 * and the sweep's reads are alias-free by construction rather than by a filter
 */
export const dismissedOccupation = sqliteTable(
	"dismissed_occupation",
	{
		id: text("id").primaryKey(),
		// as the agent typed it, capitals kept; a read matching it needs `collate nocase` of its own
		value: text("value").notNull(),
		dismissedAt: integer("dismissed_at", { mode: "timestamp_ms" })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull(),
	},
	(table) => [
		// case-insensitive, as every name list the um composes is: *Tambay* dismissed is *tambay*
		// dismissed, so capitalising the word cannot undo a dismissal and hand it back to the sweep
		uniqueIndex("dismissed_occupation_value_uidx").on(
			sql`${table.value} collate nocase`,
		),
	],
);

/** how a client arrived in front of the agent: a stranger, or someone who already knew them */
export type ClientWarmth = "cold" | "warm";

/**
 * a client one agent is working, held as an alias and nothing that reaches the person behind it
 * (plan/activity-record/decisions.md §Clients, reversed): no phone, no email, no address, no
 * birthday. `src/client-privacy.test.ts` writes this table's permitted columns down by name and
 * asserts they are exactly what it holds, so a later column fails the test by existing.
 *
 * the funnel status is not a column: it is derived from the client's activities on every read, and
 * nothing past *Submitted* exists — *Issued* comes from the prism import, which carries policy
 * numbers and agent codes, so nothing can ever join it to an alias
 */
export const client = sqliteTable(
	"client",
	{
		id: text("id").primaryKey(),
		// the agent who logged them, and the only seat either alias is ever read back to
		agentCode: text("agent_code")
			.notNull()
			.references(() => agent.agentCode),
		// the agent's own word for a person whose name the app never holds
		alias: text("alias").notNull(),
		// from the unit's list, or typed under *Other*; the check holds it to one of the two
		occupationId: text("occupation_id").references(() => occupation.id),
		occupationOther: text("occupation_other"),
		warmth: text("warmth").$type<ClientWarmth>(),
		// whoever referred them, under the same rule as the client's own name. how a client arrived
		// is a detail and never points (brief.md §Clients and the sales funnel)
		referrerAlias: text("referrer_alias"),
		// the appointment that started the client, manila yyyy-mm-dd. a day still to come is the
		// point of scheduling one, so no write refuses it; a meeting with no presentation behind it
		// is what reads as *Scheduled*, which is a status and not a stage
		scheduledOn: text("scheduled_on"),
		createdAt: integer("created_at", { mode: "timestamp_ms" })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull(),
	},
	(table) => [
		// the agent's own clients list
		index("client_agentCode_idx").on(table.agentCode),
		check(
			"client_occupation_from_the_list_or_typed",
			sql`${table.occupationId} is null or ${table.occupationOther} is null`,
		),
	],
);

/**
 * the atomic record: what happened, the manila day it happened on, the agent it belongs to, and who
 * recorded it. every count, funnel and challenge score is derived from these and stored nowhere
 * else (plan/activity-record/brief.md §The record).
 *
 * a correction and a removal are later rows pointing back with `supersedes_id`; the row they
 * replace is never updated and never deleted, and the window read answers the current view
 */
export const activity = sqliteTable(
	"activity",
	{
		id: text("id").primaryKey(),
		// no delete rule: an agent row is never deleted — breakaway and termination are dates
		agentCode: text("agent_code")
			.notNull()
			.references(() => agent.agentCode),
		// manila calendar date, yyyy-mm-dd; the window read compares by string
		activityDate: text("activity_date").notNull(),
		// exactly one of the two says what happened, and the check below is what holds it to one
		funnelStep: text("funnel_step").$type<FunnelStep>(),
		// no delete rule: an activity type with rows logged against it cannot be deleted
		activityTypeId: text("activity_type_id").references(() => activityType.id),
		// what the approach was made for, null on a plain approach and on everything else. only an
		// approach may carry one, and the rule is the write path's: a check is a column sqlite can
		// only add by rebuilding the table, and nothing rebuilds this one (t3, t4)
		purpose: text("purpose").$type<ApproachPurpose>(),
		recordedBy: text("recorded_by").$type<RecordedBy>().notNull(),
		// the client a funnel move belongs to; null on everything an agent logs for themselves, and
		// on an approach, which carries no person at all
		clientId: text("client_id").references(() => client.id),
		/**
		 * the agent tagged as having helped — on a presentation, or on a practice meeting. their
		 * *helped* activity is derived from this column rather than written beside it
		 * (plan/activity-record/activities.md §Derived — no one logs these), so it cannot be minted
		 * on its own and removing the tag removes the credit
		 */
		helpedBy: text("helped_by").references(() => agent.agentCode),
		supersedesId: text("supersedes_id").references(
			(): AnySQLiteColumn => activity.id,
		),
		// a removal supersedes without standing in for anything: the current view drops both rows
		removal: integer("removal", { mode: "boolean" }).default(false).notNull(),
		recordedAt: integer("recorded_at", { mode: "timestamp_ms" })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull(),
	},
	(table) => [
		// one agent's window, and the day's rows in the order they were recorded
		index("activity_agentCode_activityDate_idx").on(
			table.agentCode,
			table.activityDate,
		),
		// one client's own timeline
		index("activity_clientId_idx").on(table.clientId),
		// the rows logged against one catalogue activity, which is what refuses deleting it with a count
		index("activity_activityTypeId_idx").on(table.activityTypeId),
		// the other half of an agent's window: the rows that credit them as the helper
		index("activity_helpedBy_idx").on(table.helpedBy),
		// one correction per row, so the current view can never fork. nulls count as distinct, which
		// is what leaves every uncorrected row free
		uniqueIndex("activity_supersedesId_uidx").on(table.supersedesId),
		check(
			"activity_funnel_step_or_activity_type",
			sql`(${table.funnelStep} is null) <> (${table.activityTypeId} is null)`,
		),
	],
);

/**
 * the variants an activity was logged with — one per axis the activity asks about, so *Post* carries
 * two and most carry one. a removal row copies nothing: it stands in for nothing
 */
export const activityVariantChoice = sqliteTable(
	"activity_variant_choice",
	{
		activityId: text("activity_id")
			.notNull()
			.references(() => activity.id),
		variantId: text("variant_id")
			.notNull()
			.references(() => activityVariant.id),
	},
	(table) => [primaryKey({ columns: [table.activityId, table.variantId] })],
);

/**
 * the team and per-agent monthly sales targets from their effective month on (spec/product.md §5,
 * Edit targets: *applies from this month on; past months keep theirs*). effective-dated by month,
 * not by day
 */
export const salesTarget = sqliteTable("sales_target", {
	// manila calendar month, yyyy-mm; in force for a month = the newest row on or before it
	effectiveMonth: text("effective_month").primaryKey(),
	teamMonthly: real("team_monthly").notNull(),
	perAgentMonthly: real("per_agent_monthly").notNull(),
});

/**
 * one agent's persistency rate for one month, copied from pru's own statement by the admin
 * (spec/metrics.md §2). never computed and never typed by the agent; an agent with no row for a
 * month is *not entered*, which is neither 0% nor last month's rate
 */
export const persistencyEntry = sqliteTable(
	"persistency_entry",
	{
		// no delete rule: an agent row is never deleted — breakaway and termination are dates
		agentCode: text("agent_code")
			.notNull()
			.references(() => agent.agentCode),
		// manila calendar month, yyyy-mm
		month: text("month").notNull(),
		// percent as pru states it, 0 to 100
		rate: real("rate").notNull(),
		enteredBy: text("entered_by")
			.notNull()
			.references(() => user.id),
		enteredAt: integer("entered_at", { mode: "timestamp_ms" })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull(),
	},
	(table) => [
		// one rate per agent per month, and the index the update screen's month reads
		primaryKey({ columns: [table.agentCode, table.month] }),
		// the unit rate scans a whole month instead
		index("persistency_entry_month_idx").on(table.month),
	],
);

/**
 * one uploaded prism file, header and all (spec/import.md §Ingest is an event, not a sync). every
 * carrier row points at one, which is what lets a past month render from the pulls that covered it.
 * there is no `as_of` column: the pull date is the coverage window's end date
 * (§The date range is the pull date), and `coverage_to` already holds it
 */
export const carrierSnapshot = sqliteTable(
	"carrier_snapshot",
	{
		id: text("id").primaryKey(),
		reportType: text("report_type").$type<ReportType>().notNull(),
		// the prism login the export ran under, and the header block's other two values
		pullerCode: text("puller_code").notNull(),
		pullerName: text("puller_name").notNull(),
		branch: text("branch").notNull(),
		// manila calendar dates, yyyy-mm-dd
		coverageFrom: text("coverage_from").notNull(),
		coverageTo: text("coverage_to").notNull(),
		importedBy: text("imported_by")
			.notNull()
			.references(() => user.id),
		importedAt: integer("imported_at", { mode: "timestamp_ms" })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull(),
	},
	// re-importing one file replaces it rather than duplicating its rows (§Ingest is an event)
	(table) => [
		uniqueIndex("carrier_snapshot_reportType_pullerCode_coverageTo_uidx").on(
			table.reportType,
			table.pullerCode,
			table.coverageTo,
		),
	],
);

/**
 * which agent codes a snapshot reached. recorded rather than read off the rows, because a month a
 * pull covered with no rows for an agent still counts as covered (spec/import.md §Scope 1) — which
 * is the difference between a late credit that warns and one that fills a gap
 */
export const snapshotAgent = sqliteTable(
	"snapshot_agent",
	{
		snapshotId: text("snapshot_id")
			.notNull()
			.references(() => carrierSnapshot.id, { onDelete: "cascade" }),
		agentCode: text("agent_code").notNull(),
	},
	(table) => [primaryKey({ columns: [table.snapshotId, table.agentCode] })],
);

/** one nap transaction: production of record, and the only production source (spec/import.md §NAP) */
export const napRow = sqliteTable(
	"nap_row",
	{
		policyNumber: text("policy_number").notNull(),
		// manila calendar date, yyyy-mm-dd
		transactionDate: text("transaction_date").notNull(),
		// the transaction: IS, LA, CF, RE, EN — a reversal is its own later row (§NAP is a ledger)
		accountType: text("account_type").notNull(),
		contractTypeCode: text("contract_type_code").notNull(),
		/**
		 * deliberately not a foreign key to `agent`: a nap file attributes production to codes no
		 * seat carries yet, and the import names them (§Applying each report, *Open Team*) rather
		 * than dropping production pru reported
		 */
		agentCode: text("agent_code").notNull(),
		agentName: text("agent_name").notNull(),
		// written once from the parsed cell and never accumulated into stored state, so the double
		// round-trips exactly; totals are summed at read time and rendered to two decimals
		api: real("api").notNull(),
		// the carrier's own case count: 1, 0 or -1
		ccCredit: integer("cc_credit").notNull(),
		// no delete rule, unlike snapshot_agent's cascade: deleting a snapshot must not take
		// production of record with it
		snapshotId: text("snapshot_id")
			.notNull()
			.references(() => carrierSnapshot.id),
	},
	(table) => [
		// policy number alone collides — one policy carries a row per transaction (§Identity and keys)
		primaryKey({ columns: [table.policyNumber, table.transactionDate] }),
		index("nap_row_agentCode_idx").on(table.agentCode),
		index("nap_row_transactionDate_idx").on(table.transactionDate),
	],
);

/**
 * the two columns policies issued contributes (spec/import.md §Minimum data). no foreign key to
 * `nap_row`: the two reports are pulled separately and this one reaches a minority of the book, so
 * both figures are absent by default rather than zero
 */
export const policyDetail = sqliteTable("policy_detail", {
	policyNumber: text("policy_number").primaryKey(),
	modalPremium: real("modal_premium").notNull(),
	sumAssured: real("sum_assured").notNull(),
	snapshotId: text("snapshot_id")
		.notNull()
		.references(() => carrierSnapshot.id),
});

/**
 * the product catalogue (spec/import.md §Product vocabularies), seeded from the distinct code-to-name
 * pairs a nap file carries. short name, type and currency are the hand-entered three: no report
 * supplies them, the um types them on the plans screen, and they stay null on a plan the import
 * added that nobody has edited
 */
export const plan = sqliteTable("plan", {
	// the carrier's contract type code; one code maps to one full name across the reference pull
	napCode: text("nap_code").primaryKey(),
	fullName: text("full_name").notNull(),
	// the unit's own shorthand — only the um can fill it
	shortName: text("short_name"),
	type: text("type").$type<PlanType>(),
	currency: text("currency").$type<PlanCurrency>(),
	// manila calendar date, yyyy-mm-dd; plans retire and never delete, old rows still point at them
	retiredAt: text("retired_at"),
});

/**
 * what a challenge row may be based on besides a catalogue activity: the four logged steps,
 * *issued*, which no activity carries — the scorer reads it off `nap_row` instead — and
 * *career-preview*, the invite: recruits whose `invited_by` is the member, since no event records one
 */
export type ChallengeStep = FunnelStep | "issued" | "career-preview";

/**
 * a challenge the um composed: a window and the rows it pays for. nothing about a score is stored —
 * standings are computed on read over the window's activities (plan/activity-build/brief.md
 * §Decided here), so two challenges over the same days score the same rows independently
 */
export const challenge = sqliteTable("challenge", {
	id: text("id").primaryKey(),
	title: text("title").notNull(),
	// manila calendar dates, yyyy-mm-dd, both inclusive
	startDate: text("start_date").notNull(),
	endDate: text("end_date").notNull(),
	// each member's own points meet it; null is no goal. no check here on purpose — a check on
	// this table turns every later column into a table rebuild
	goalPoints: integer("goal_points"),
	// the um's own words for what the challenge is worth; no table holds an amount owed or paid
	prize: text("prize"),
	// every row counts only what a member did within this many days of agent.appointment_date, day
	// one being that date, and nothing for a member with none. no row opts out. null is no window
	firstDaysFromCoded: integer("first_days_from_coded"),
});

/**
 * the challenge's own headings over its rows, in order, apart from the unit's categories — a row
 * grouped under one stays in its category everywhere else
 */
export const challengeGroup = sqliteTable(
	"challenge_group",
	{
		id: text("id").primaryKey(),
		challengeId: text("challenge_id")
			.notNull()
			.references(() => challenge.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		sortOrder: integer("sort_order").notNull(),
	},
	(table) => [index("challenge_group_challengeId_idx").on(table.challengeId)],
);

/**
 * one priced line of a challenge: a base, and the dials on it. a null dial is no such dial, never 0.
 * carries a check, so a later column may generate a table rebuild — read the migration (§Gates)
 */
export const challengeRow = sqliteTable(
	"challenge_row",
	{
		id: text("id").primaryKey(),
		challengeId: text("challenge_id")
			.notNull()
			.references(() => challenge.id, { onDelete: "cascade" }),
		// exactly one of the two is the base; the check below holds it to one
		funnelStep: text("funnel_step").$type<ChallengeStep>(),
		// no delete rule: an activity or variant a challenge pays for is not deleted under it
		activityTypeId: text("activity_type_id").references(() => activityType.id),
		// retired: always null, its values moved to challenge_row_variant. dropping it is a rebuild,
		// since the check below names it
		variantId: text("variant_id").references(() => activityVariant.id),
		pointsEach: integer("points_each").notNull(),
		forEveryN: integer("for_every_n"),
		// both caps are in points
		dailyCap: integer("daily_cap"),
		totalCap: integer("total_cap"),
		sortOrder: integer("sort_order").notNull(),
		// null is ungrouped, and a challenge need not have groups; deleting a group ungroups its rows
		groupId: text("group_id").references(() => challengeGroup.id, {
			onDelete: "set null",
		}),
	},
	(table) => [
		index("challenge_row_challengeId_idx").on(table.challengeId),
		// two bases or none would score a row twice or silently not at all
		check(
			"challenge_row_funnel_step_or_activity_type",
			sql`(${table.funnelStep} is null) <> (${table.activityTypeId} is null)`,
		),
		// a funnel step has no variants, so a variant on one would match nothing and pay nothing
		check(
			"challenge_row_variant_narrows_an_activity",
			sql`${table.variantId} is null or ${table.activityTypeId} is not null`,
		),
		// the scorer divides by it
		check(
			"challenge_row_for_every_n_positive",
			sql`${table.forEveryN} is null or ${table.forEveryN} > 0`,
		),
	],
);

/** the variants a row narrows its activity to — all of them must hold, so two can come from two axes */
export const challengeRowVariant = sqliteTable(
	"challenge_row_variant",
	{
		rowId: text("row_id")
			.notNull()
			.references(() => challengeRow.id, { onDelete: "cascade" }),
		// no delete rule, as on challenge_row: a variant a challenge pays for is not deleted under it
		variantId: text("variant_id")
			.notNull()
			.references(() => activityVariant.id),
	},
	(table) => [primaryKey({ columns: [table.rowId, table.variantId] })],
);

/** a row's conditions beyond its variants, at most one set per row. a null is no such condition */
export const challengeRowRule = sqliteTable("challenge_row_rule", {
	rowId: text("row_id")
		.primaryKey()
		.references(() => challengeRow.id, { onDelete: "cascade" }),
	// counts distinct days with a match rather than matches
	countDays: integer("count_days", { mode: "boolean" })
		.notNull()
		.default(false),
	// an issued row counts only policies whose issued api is at least this, in centavos
	minApi: integer("min_api"),
});

/**
 * which clients a client-step row pays for, at most one set per row. a null is no such condition.
 * every condition reads the client's history as of the challenge's start date, never as of the move
 * being scored, so a client first met during the window matches none
 */
export const challengeRowClient = sqliteTable("challenge_row_client", {
	rowId: text("row_id")
		.primaryKey()
		.references(() => challengeRow.id, { onDelete: "cascade" }),
	// the unit's list only: a client's typed occupation_other never matches. no delete rule, as on
	// client.occupation_id — nothing deletes an occupation
	occupationId: text("occupation_id").references(() => occupation.id),
	// the client's furthest step is at least this one
	reachedStep: text("reached_step").$type<ClientStep>(),
	// the client has not reached this step
	neverStep: text("never_step").$type<ClientStep>(),
	// days since the client's last move, at least this
	idleDays: integer("idle_days"),
});

/** the agents a challenge scores */
export const challengeMember = sqliteTable(
	"challenge_member",
	{
		challengeId: text("challenge_id")
			.notNull()
			.references(() => challenge.id, { onDelete: "cascade" }),
		agentCode: text("agent_code")
			.notNull()
			.references(() => agent.agentCode),
	},
	(table) => [
		primaryKey({ columns: [table.challengeId, table.agentCode] }),
		index("challenge_member_agentCode_idx").on(table.agentCode),
	],
);

export const userRelations = relations(user, ({ many }) => ({
	sessions: many(session),
	accounts: many(account),
}));

export const sessionRelations = relations(session, ({ one }) => ({
	user: one(user, {
		fields: [session.userId],
		references: [user.id],
	}),
}));

export const accountRelations = relations(account, ({ one }) => ({
	user: one(user, {
		fields: [account.userId],
		references: [user.id],
	}),
}));
