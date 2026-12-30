// en-CA formats as yyyy-mm-dd, the shape every manila date column stores
const manilaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" });

/**
 * the manila calendar day an instant falls on, yyyy-mm-dd. the day is manila's wherever the
 * caller's clock is set, so a phone in another zone counts against the same day the unit does
 * (spec/domain.md §4, Counters, challenges and points).
 */
export function manilaDate(at: Date = new Date()): string {
	return manilaDay.format(at);
}

// en-GB renders hh:mm; h23 rather than hour12:false, which gives midnight as 24:00 in some engines
const manilaClock = new Intl.DateTimeFormat("en-GB", {
	timeZone: "Asia/Manila",
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
});

/**
 * the manila wall clock an instant reads as, hh:mm. formatted here rather than in the browser for
 * the reason the day is: a phone set to another zone would otherwise show a time that disagrees
 * with the manila day it is filed under
 */
export function manilaTime(at: Date): string {
	return manilaClock.format(at);
}
