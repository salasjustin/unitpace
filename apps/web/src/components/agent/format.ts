// a yyyy-mm-dd is a calendar day, not an instant: read at utc, it never drifts with the reader's zone
const atUtc = (date: string) => new Date(`${date}T00:00:00Z`);

const monthAndDay = new Intl.DateTimeFormat("en-US", {
	month: "short",
	day: "numeric",
	timeZone: "UTC",
});

/** a manila yyyy-mm-dd as every date on these screens reads: `Sep 17` */
export function dayLabel(date: string): string {
	return monthAndDay.format(atUtc(date));
}

const weekdayName = new Intl.DateTimeFormat("en-US", {
	weekday: "long",
	timeZone: "UTC",
});

/** the weekday the correction dialog leads with: `Wednesday` */
export function weekdayLabel(date: string): string {
	return weekdayName.format(atUtc(date));
}

// day before month, which en-US won't order; en-GB abbreviates september `Sept`
const monthName = new Intl.DateTimeFormat("en-US", {
	month: "short",
	timeZone: "UTC",
});

const dayThenMonth = (at: Date) => `${at.getUTCDate()} ${monthName.format(at)}`;

/** a date without its year, as the team cards read it: `12 Sep` */
export function shortDayLabel(date: string): string {
	return dayThenMonth(atUtc(date));
}

/** a date in full, year included: `16 Sep 2026` */
export function longDayLabel(date: string): string {
	const at = atUtc(date);
	return `${dayThenMonth(at)} ${at.getUTCFullYear()}`;
}

const shortWeekdayName = new Intl.DateTimeFormat("en-US", {
	weekday: "short",
	timeZone: "UTC",
});

const fullMonthName = new Intl.DateTimeFormat("en-US", {
	month: "long",
	timeZone: "UTC",
});

/** a date spelled out whole: `Wednesday 16 September` */
export function fullDayLabel(date: string): string {
	const at = atUtc(date);
	return `${weekdayLabel(date)} ${at.getUTCDate()} ${fullMonthName.format(at)}`;
}

/** agent home's date line, spelled out: `Monday, 21 September` */
export function dateLineLabel(date: string): string {
	const at = atUtc(date);
	return `${weekdayLabel(date)}, ${at.getUTCDate()} ${fullMonthName.format(at)}`;
}

/** the same line cut to fit a phone: `Mon, 21 Sep` */
export function shortDateLineLabel(date: string): string {
	return `${shortWeekdayName.format(atUtc(date))}, ${shortDayLabel(date)}`;
}

/** a day with its weekday and no comma, as a booking reads: `Sat 4 Oct` */
export function weekdayDayLabel(date: string): string {
	return `${shortWeekdayName.format(atUtc(date))} ${shortDayLabel(date)}`;
}

/** a manila hh:mm on a 24-hour clock, read on a 12-hour one: `14:00` is `2:00 PM` */
export function clockLabel(time: string): string {
	const [hours = 0, minutes = 0] = time.split(":").map(Number);
	const hour = hours % 12 === 0 ? 12 : hours % 12;
	return `${hour}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

/**
 * a day as History heads it: `Thu 9 Apr`, and the day it is where that is today — so the newest
 * heading needs no second rule once today's own events reach the read
 */
export function eventDayLabel(date: string, today: string): string {
	const named = weekdayDayLabel(date);
	return date === today ? `Today, ${named}` : named;
}

/**
 * the days a month-to-date figure has run over, as the team funnel captions itself: `1–16 Sep`.
 * the first of the month is a single day rather than a span of one
 */
export function monthToDateLabel(month: string, date: string): string {
	const name = monthName.format(atUtc(`${month}-01`));
	const day = atUtc(date).getUTCDate();
	return day === 1 ? `1 ${name}` : `1–${day} ${name}`;
}

/** a manila yyyy-mm as the agent's detail heads its month: `September` */
export function monthLabel(month: string): string {
	return fullMonthName.format(atUtc(`${month}-01`));
}

/**
 * how long someone has been on the team, as the team table reads it beside their joined date:
 * whole years while there is at least one, else whole months, else whole weeks
 */
export function tenureLabel(joined: string, today: string): string {
	const from = atUtc(joined);
	const to = atUtc(today);
	let months =
		(to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
		(to.getUTCMonth() - from.getUTCMonth());
	if (to.getUTCDate() < from.getUTCDate()) months--;
	if (months >= 12) return `${Math.floor(months / 12)}yr`;
	if (months >= 1) return `${months}mo`;
	const days = (to.getTime() - from.getTime()) / 86_400_000;
	// an appointment date still ahead reads as the nothing it is rather than a negative
	return `${Math.max(0, Math.floor(days / 7))}wk`;
}

/** how many agents a ranking ran over, so a one-seat unit never reads `1 agents` */
export const agentCount = (size: number) =>
	`${size} ${size === 1 ? "agent" : "agents"}`;

const grouped = new Intl.NumberFormat("en-US");

export function formatPoints(value: number): string {
	return grouped.format(value);
}

/**
 * a figure over the unit's own. a share that rounds to nothing but isn't nothing says so rather
 * than reading as a zero the agent did not write. a period whose total is zero has no whole for a
 * figure to be a share of — nothing over nothing is still nothing, but something is no share at all
 */
export function shareOf(
	part: number,
	total: number,
): { label: string; faint: boolean } {
	if (total === 0) return { label: part === 0 ? "0%" : "—", faint: true };
	const percent = Math.round((part / total) * 100);
	// -0 compares equal to 0, so a share rounding up from below never prints a signed zero
	if (percent === 0) return { label: part === 0 ? "0%" : "<1%", faint: true };
	return { label: `${percent}%`, faint: false };
}
