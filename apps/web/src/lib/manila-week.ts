const DAY_MS = 86_400_000;

export const daysApart = (from: string, to: string) =>
	Math.round((asInstant(to).getTime() - asInstant(from).getTime()) / DAY_MS);

// a yyyy-mm-dd is a calendar day, not an instant: read at utc, it never drifts with the runner's zone
const asInstant = (date: string) => new Date(`${date}T00:00:00Z`);

/** the manila day `days` either side of this one, yyyy-mm-dd */
export const shiftDays = (date: string, days: number) =>
	new Date(asInstant(date).getTime() + days * DAY_MS)
		.toISOString()
		.slice(0, 10);
