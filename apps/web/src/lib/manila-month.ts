/** the last day of the month on which the month before it is still correctable */
const GRACE_THROUGH_DAY = 5;

/** the yyyy-mm a manila date falls in */
export const monthOf = (date: string) => date.slice(0, 7);

/** the day of the month, 1 to 31 — and so the days a month to date has elapsed */
export const dayOfMonth = (date: string) => Number(date.slice(8, 10));

/**
 * whether a manila date is still correctable as of `today` (spec/product.md §History, Correct a
 * day): the current manila month always, and the one before it up to and including the 5th.
 */
export function isInOpenMonth(date: string, today: string): boolean {
	const month = monthOf(date);
	if (month === monthOf(today)) return true;
	return (
		dayOfMonth(today) <= GRACE_THROUGH_DAY &&
		month === monthBefore(monthOf(today))
	);
}

/**
 * the earliest day the open month still holds, yyyy-mm-dd: the 1st of this month, or the 1st of last
 * month while the grace days are running. the floor a date control offers, against `today` as its
 * ceiling — the write re-checks both and names which one it turned down
 */
export function openMonthStart(today: string): string {
	const month = monthOf(today);
	return dayOfMonth(today) <= GRACE_THROUGH_DAY
		? `${monthBefore(month)}-01`
		: `${month}-01`;
}

/**
 * whether the agent may still correct this day: it has to be over, and inside the open month. the
 * screen's question, for deciding whether to offer the correction at all — the write re-checks
 * both and names which one it turned down.
 */
export function isCorrectableDay(date: string, today: string): boolean {
	return date < today && isInOpenMonth(date, today);
}

/** how many days a yyyy-mm holds; day 0 of the month after it is the last day of this one */
export const daysInMonth = (month: string) =>
	new Date(
		Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0),
	).getUTCDate();

/** the yyyy-mm before this one */
export function monthBefore(month: string): string {
	const year = Number(month.slice(0, 4));
	const ordinal = Number(month.slice(5, 7));
	return ordinal === 1
		? `${year - 1}-12`
		: `${year}-${String(ordinal - 1).padStart(2, "0")}`;
}

/** the yyyy-mm after this one */
export function monthAfter(month: string): string {
	const year = Number(month.slice(0, 4));
	const ordinal = Number(month.slice(5, 7));
	return ordinal === 12
		? `${year + 1}-01`
		: `${year}-${String(ordinal + 1).padStart(2, "0")}`;
}

const dayOrdinal = (date: string) =>
	Date.UTC(
		Number(date.slice(0, 4)),
		Number(date.slice(5, 7)) - 1,
		Number(date.slice(8, 10)),
	) / 86_400_000;

/** calendar days from one yyyy-mm-dd through another, both counted: 1 for the same day, 0 or less for a `to` before `from` */
export const daysThrough = (from: string, to: string) =>
	dayOrdinal(to) - dayOrdinal(from) + 1;
