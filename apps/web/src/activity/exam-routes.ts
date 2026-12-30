/**
 * the four ways a recruit can sit the insurance exam, from the unit's comparative requirements
 * guide (plan/activity-record/licensing.md §The exam's requirements differ by route). built in like
 * the funnel: a recruit takes one, and a journey item names the ones it applies to. a route is
 * named, and its fee never is
 */
export const EXAM_ROUTES = [
	{ id: "iiap-online-trad", name: "IIAP Online Traditional" },
	{ id: "iiap-offsite-trad", name: "IIAP Offsite Traditional" },
	{ id: "ic-online", name: "IC Online Trad/Variable" },
	{ id: "ic-offsite", name: "IC Offsite Trad/Variable" },
] as const;

export type ExamRoute = (typeof EXAM_ROUTES)[number]["id"];
