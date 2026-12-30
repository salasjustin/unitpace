/**
 * the day closed at midnight manila before a write reached it, so the taps it carried were never
 * counted (spec/product.md §3: past days are locked for the agent). client-safe on purpose —
 * the screens branch on it, so nothing here may reach for the worker runtime or the database.
 */
export class DayLockedError extends Error {
	/** the brand `isDayLocked` reads, so the guard holds across a realm or a serialized throw */
	readonly dayLocked = true;

	constructor(message = "the day closed before these taps were counted") {
		super(message);
		this.name = "DayLockedError";
	}
}

/** whether a rejection means the day closed, as against any other reason a write did not land */
export function isDayLocked(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		(error as { dayLocked?: unknown }).dayLocked === true
	);
}
