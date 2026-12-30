import * as z from "zod";

/**
 * the four types the plans screen offers, as the stable keys the column stores — never the display
 * strings, which are the ui's
 */
export const PLAN_TYPES = [
	"investment_linked",
	"health",
	"term",
	"accident",
] as const;

export const planType = z.enum(PLAN_TYPES, "Choose a type");

export type PlanType = z.infer<typeof planType>;

/** the two currencies a plan can be written in, stored as written */
export const PLAN_CURRENCIES = ["PHP", "USD"] as const;

export const planCurrency = z.enum(PLAN_CURRENCIES, "Choose a currency");

export type PlanCurrency = z.infer<typeof planCurrency>;

const NAME = "Enter the plan's name";
const CODE = "Enter the product code";

const fullName = z.string(NAME).trim().min(1, NAME);

const napCode = z.string(CODE).trim().min(1, CODE);

/** a cleared box is an unset field, not a stored blank: blank and whitespace both parse to null */
const clearable = <T extends z.ZodType>(value: T) =>
	z.preprocess(
		(raw) => (typeof raw === "string" ? raw.trim() || null : raw),
		value.nullable(),
	);

const shortName = clearable(z.string());

/** the four fields the um edits on a plan; the code is the identity and is not among them */
export const savePlanInput = z.object({
	fullName,
	shortName,
	type: clearable(planType),
	currency: clearable(planCurrency),
});

/** *Add a plan*: the same four, with the product code the plan is keyed by */
export const addPlanInput = savePlanInput.extend({ napCode });

/** *Retire* and *Restore*: a plan named by the code it is keyed by, with nothing to edit */
export const planKeyInput = z.object({ napCode });

/**
 * an edit over the wire: the code names the plan from outside the four fields, so a payload cannot
 * ask to write it
 */
export const savePlanByCodeInput = z.object({
	napCode,
	values: savePlanInput,
});

export type SavePlanInput = z.infer<typeof savePlanInput>;
export type AddPlanInput = z.infer<typeof addPlanInput>;
