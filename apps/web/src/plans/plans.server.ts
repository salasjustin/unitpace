import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { plan } from "@/db/schema";
import { isUniqueViolation } from "@/db/unique-violation";
import type {
	AddPlanInput,
	PlanCurrency,
	PlanType,
	SavePlanInput,
} from "./plans-inputs";

/** one row of the catalogue, as the plans screen lists it */
export interface PlanRow {
	napCode: string;
	fullName: string;
	shortName: string | null;
	type: PlanType | null;
	currency: PlanCurrency | null;
	/** manila calendar date, yyyy-mm-dd; null while the plan is active */
	retiredAt: string | null;
}

/**
 * the whole catalogue, retired plans included: a retired plan is claimed rather than missing, and
 * old nap rows still point at it
 */
export async function readPlans(db: Db): Promise<PlanRow[]> {
	return (
		db
			.select({
				napCode: plan.napCode,
				fullName: plan.fullName,
				shortName: plan.shortName,
				type: plan.type,
				currency: plan.currency,
				retiredAt: plan.retiredAt,
			})
			.from(plan)
			// 0 before 1: the active plans, then the retired, each by name however the um cased it
			.orderBy(
				sql`${plan.retiredAt} is not null`,
				sql`${plan.fullName} collate nocase`,
			)
	);
}

/**
 * a product code the catalogue already holds. only the message crosses a server-function boundary,
 * so it names the code the ui puts the field error under
 */
export class DuplicatePlanError extends Error {
	constructor(readonly napCode: string) {
		super(`Product code ${napCode} is already in the catalogue`);
		this.name = "DuplicatePlanError";
	}
}

/**
 * one code maps to one plan, so a code already held is refused rather than updated — the screen
 * edits through savePlan. the primary key is the guarantee: two adds of one code both reach the
 * insert and the loser is classified here, which no check-then-insert could promise
 */
export async function addPlan(db: Db, values: AddPlanInput): Promise<void> {
	try {
		await db.insert(plan).values(values);
	} catch (error) {
		if (isUniqueViolation(error)) throw new DuplicatePlanError(values.napCode);
		throw error;
	}
}

/** a product code no row carries; every write but addPlan names a plan that must already be there */
export class UnknownPlanError extends Error {
	constructor(readonly napCode: string) {
		super(`No plan is held under product code ${napCode}`);
		this.name = "UnknownPlanError";
	}
}

/**
 * the four fields the um edits. the code is the identity, so there is no rename: a plan under the
 * wrong code is retired and the right one added
 */
export async function savePlan(
	db: Db,
	napCode: string,
	values: SavePlanInput,
): Promise<void> {
	await updateOne(db, napCode, values);
}

/** claims the plan on `today`, the manila date the caller holds; nothing deletes */
export async function retirePlan(
	db: Db,
	napCode: string,
	today: string,
): Promise<void> {
	await updateOne(db, napCode, { retiredAt: today });
}

export async function restorePlan(db: Db, napCode: string): Promise<void> {
	await updateOne(db, napCode, { retiredAt: null });
}

// the returned rows are what tells an edit apart from a code the catalogue never held
async function updateOne(
	db: Db,
	napCode: string,
	values: Partial<typeof plan.$inferInsert>,
): Promise<void> {
	const edited = await db
		.update(plan)
		.set(values)
		.where(eq(plan.napCode, napCode))
		.returning({ napCode: plan.napCode });
	if (edited.length === 0) throw new UnknownPlanError(napCode);
}
