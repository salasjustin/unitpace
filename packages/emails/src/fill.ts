// the worker's entry: prerendered strings plus slot filling. react, react-email and
// their renderers stay out of this import graph.
import * as prerendered from "./prerendered.gen";
import { SLOT_PATTERN } from "./slot";
import {
	type SeatInviteData,
	type SessionData,
	type SignInData,
	type StepDoneData,
	seatInviteView,
	sessionView,
	signInView,
	stepDoneView,
} from "./views";

export type {
	NextToDo,
	SeatInviteData,
	SessionData,
	SignInData,
	StepDoneData,
} from "./views";

export interface FilledEmail {
	subject: string;
	html: string;
	text: string;
}

const HTML_ESCAPES: Record<string, string> = {
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	'"': "&quot;",
	"'": "&#x27;",
};

/** react-dom/server's escaping, which it applies to text and quoted attribute values alike */
const escapeHtml = (value: string) =>
	value.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] ?? c);

// one pass per string: a value that itself contains `{{slot}}` is never re-filled,
// and the replacer function keeps `$&`-style patterns in values literal
function fillSlots(
	source: string,
	view: Record<string, string>,
	encode: (value: string) => string,
) {
	return source.replace(SLOT_PATTERN, (match, key: string) => {
		const value = view[key];
		return value === undefined ? match : encode(value);
	});
}

const raw = (value: string) => value;

function fill(template: FilledEmail, view: object): FilledEmail {
	const values = view as Record<string, string>;
	return {
		subject: fillSlots(template.subject, values, raw),
		html: fillSlots(template.html, values, escapeHtml),
		text: fillSlots(template.text, values, raw),
	};
}

export const fillSeatInvite = (data: SeatInviteData) =>
	fill(prerendered.seatInvite, seatInviteView(data));

export const fillSignIn = (data: SignInData) =>
	fill(prerendered.signIn, signInView(data));

export const fillStepDone = (data: StepDoneData) =>
	fill(prerendered.stepDone, stepDoneView(data));

export const fillSessionInvite = (data: SessionData) =>
	fill(prerendered.sessionInvite, sessionView(data));

export const fillSessionMoved = (data: SessionData) =>
	fill(prerendered.sessionMoved, sessionView(data));

export const fillSessionCancelled = (data: SessionData) =>
	fill(prerendered.sessionCancelled, sessionView(data));
