// react-free: the fill entry imports this, and it must stay out of the worker's react graph.
import { plural } from "./plural";

export interface SeatInviteData {
	unitName: string;
	senderName: string;
	/** the invited seat's name */
	name: string;
	/** the claim link, token included */
	link: string;
	/** must quote the ttl the claim token is issued with */
	expiresInDays: number;
}

/** every value a template prints, already formatted: one string per slot */
export interface SeatInviteView {
	unitName: string;
	senderName: string;
	name: string;
	link: string;
	expiresIn: string;
}

export const seatInviteView = ({
	expiresInDays,
	...rest
}: SeatInviteData): SeatInviteView => ({
	...rest,
	expiresIn: plural(expiresInDays, "day"),
});

export const seatInviteSubject = (_: SeatInviteView) => "Claim your seat";

export interface SignInData {
	unitName: string;
	senderName: string;
	code: string;
	/** signs in without typing the code */
	link: string;
	/** must quote the ttl the code is issued with */
	expiresInMinutes: number;
}

export interface SignInView {
	unitName: string;
	senderName: string;
	code: string;
	link: string;
	expiresIn: string;
}

export const signInView = ({
	expiresInMinutes,
	...rest
}: SignInData): SignInView => ({
	...rest,
	expiresIn: plural(expiresInMinutes, "minute"),
});

export const signInSubject = ({ code }: SignInView) =>
	`Your sign-in code: ${code}`;

/** what the recruit does next, in the journey's words: a step and one of its items */
export interface NextToDo {
	step: string;
	item: string;
	/** a payment is worded as due, never with how much or how to pay; `from-carrier` is Pru Life UK's to give */
	kind: "task" | "payment" | "from-carrier";
}

export interface StepDoneData {
	unitName: string;
	senderName: string;
	/** the journey step the recruit just cleared */
	cleared: string;
	/** null once nothing is left to do */
	next: NextToDo | null;
	/** the recruit's own status page */
	link: string;
}

export interface StepDoneView {
	unitName: string;
	senderName: string;
	cleared: string;
	next: string;
	link: string;
}

// a payment's item name is the admin's label for it done ("Paid"), so its step names it
const nextLine = (next: NextToDo | null) => {
	if (next === null) return "Every step is done.";
	switch (next.kind) {
		case "task":
			return `Next: ${next.item}, in ${next.step}.`;
		case "payment":
			return `Next: the ${next.step} fee is due.`;
		case "from-carrier":
			return `Next: ${next.step}, which comes from Pru Life UK.`;
	}
};

export const stepDoneView = ({
	next,
	...rest
}: StepDoneData): StepDoneView => ({
	...rest,
	next: nextLine(next),
});

export const stepDoneSubject = ({ cleared }: StepDoneView) =>
	`Your ${cleared} step is done`;

/** a scheduled sitting of one journey item, as the recruit's invite, change and cancel give it */
export interface SessionData {
	unitName: string;
	senderName: string;
	/** the journey item's name, as the database holds it */
	item: string;
	/** manila yyyy-mm-dd */
	heldOn: string;
	/** manila hh:mm, 24-hour; null on a session with no start time */
	startsAt: string | null;
	/** a venue's name in words */
	place: string | null;
	/** http or https, as the session input admits it */
	meetingLink: string | null;
	/** the recruit's own status page */
	link: string;
}

export interface SessionView {
	unitName: string;
	senderName: string;
	item: string;
	/** the day alone, for a subject that names only the day */
	day: string;
	/** the day and the manila time, or the day alone for a session with no time */
	when: string;
	/** `when` without the zone, where a sentence names it once already or not at all */
	whenShort: string;
	where: string;
	link: string;
}

const WEEKDAYS = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
];
const MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];

// by hand rather than Intl: workerd's and node's locale data need not agree on a comma
const dayLine = (heldOn: string) => {
	const day = new Date(`${heldOn}T00:00:00Z`);
	return `${WEEKDAYS[day.getUTCDay()]} ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`;
};

const timeLine = (startsAt: string) => {
	const [hours = 0, minutes = 0] = startsAt.split(":").map(Number);
	const hour = hours % 12 === 0 ? 12 : hours % 12;
	return `${hour}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
};

const whereLine = ({ place, meetingLink }: SessionData) => {
	if (place !== null && meetingLink !== null)
		return `At ${place}, or online: ${meetingLink}`;
	if (meetingLink !== null) return `Online: ${meetingLink}`;
	return place === null ? "" : `At ${place}.`;
};

export function sessionView(data: SessionData): SessionView {
	const day = dayLine(data.heldOn);
	const time = data.startsAt === null ? null : timeLine(data.startsAt);
	return {
		unitName: data.unitName,
		senderName: data.senderName,
		item: data.item,
		day,
		when: time === null ? day : `${day}, ${time}, Manila time`,
		whenShort: time === null ? day : `${day}, ${time}`,
		where: whereLine(data),
		link: data.link,
	};
}

export const sessionInviteSubject = ({ item, whenShort }: SessionView) =>
	`${item}: ${whenShort}`;

export const sessionMovedSubject = ({ item, whenShort }: SessionView) =>
	`${item} changed: ${whenShort}`;

export const sessionCancelledSubject = ({ item, day }: SessionView) =>
	`${item} cancelled: ${day}`;
