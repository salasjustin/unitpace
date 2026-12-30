import { type RenderedEmail, renderEmail } from "./render";
import { slot } from "./slot";
import * as seatInvite from "./templates/seat-invite";
import * as sessionCancelled from "./templates/session-cancelled";
import * as sessionInvite from "./templates/session-invite";
import * as sessionMoved from "./templates/session-moved";
import * as signIn from "./templates/sign-in";
import * as stepDone from "./templates/step-done";
import type {
	SeatInviteView,
	SessionView,
	SignInView,
	StepDoneView,
} from "./views";

const slots = <K extends string>(keys: readonly K[]) =>
	Object.fromEntries(keys.map((k) => [k, slot(k)])) as Record<K, string>;

export const seatInviteSlots = [
	"unitName",
	"senderName",
	"name",
	"link",
	"expiresIn",
] as const satisfies readonly (keyof SeatInviteView)[];

export const signInSlots = [
	"unitName",
	"senderName",
	"code",
	"link",
	"expiresIn",
] as const satisfies readonly (keyof SignInView)[];

export const stepDoneSlots = [
	"unitName",
	"senderName",
	"cleared",
	"next",
	"link",
] as const satisfies readonly (keyof StepDoneView)[];

export const sessionSlots = [
	"unitName",
	"senderName",
	"item",
	"day",
	"when",
	"whenShort",
	"where",
	"link",
] as const satisfies readonly (keyof SessionView)[];

export async function generate() {
	return {
		seatInvite: await renderEmail(seatInvite.fromView(slots(seatInviteSlots))),
		signIn: await renderEmail(signIn.fromView(slots(signInSlots))),
		stepDone: await renderEmail(stepDone.fromView(slots(stepDoneSlots))),
		sessionInvite: await renderEmail(
			sessionInvite.fromView(slots(sessionSlots)),
		),
		sessionMoved: await renderEmail(sessionMoved.fromView(slots(sessionSlots))),
		sessionCancelled: await renderEmail(
			sessionCancelled.fromView(slots(sessionSlots)),
		),
	} satisfies Record<string, RenderedEmail>;
}

/** templates whose checked-in strings no longer match a fresh render */
export function staleTemplates(
	committed: Record<string, RenderedEmail>,
	fresh: Record<string, RenderedEmail>,
): string[] {
	const names = new Set([...Object.keys(committed), ...Object.keys(fresh)]);
	return [...names].filter((name) => {
		const a = committed[name];
		const b = fresh[name];
		return (
			a?.subject !== b?.subject || a?.html !== b?.html || a?.text !== b?.text
		);
	});
}
