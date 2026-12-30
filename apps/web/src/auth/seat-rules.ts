import type { SeatRole } from "@/db/schema";

const managedBy: Record<SeatRole, readonly SeatRole[]> = {
	um: ["agent", "admin"],
	admin: ["agent"],
	agent: [],
};

/** whether a `user` row's role is a seat's: an allow-list, so a role added later holds no seat until named here */
export const isSeatRole = (role: string): role is SeatRole =>
	Object.hasOwn(managedBy, role);

/** whether a seat of `actor` role may invite, resend to, or close a seat of `target` role */
export function mayManage(actor: SeatRole, target: SeatRole): boolean {
	return managedBy[actor].includes(target);
}

/**
 * whether a seat may log or untick the unit's own activities, which land on an agent's day and are
 * not theirs to add or remove. it is the same question as managing agents, asked of the same map:
 * an agent manages nobody, so an agent claims nobody's attendance, their own included
 */
export const mayLogUnitActivity = (actor: SeatRole) =>
	mayManage(actor, "agent");

/**
 * whether a seat may compose the unit's catalogue — create a category, add an activity, add a
 * variant. the same seats that may log a unit activity, asked of the same map for the same reason:
 * an admin is unit staff who is not paid in the points an activity mints, so widening the writer
 * widens nobody's incentive, and a um away for a day should not make the catalogue uneditable
 */
export const mayComposeCatalogue = (actor: SeatRole) =>
	mayManage(actor, "agent");

/** the termination date is the agent's last day served; none means still serving */
export const servesOn = (terminationDate: string | null, today: string) =>
	terminationDate === null || terminationDate >= today;
