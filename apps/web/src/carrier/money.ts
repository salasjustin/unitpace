/**
 * summing reals leaves dust, and every carrier figure renders to two decimals. settling a total
 * there first is also what lets the divide-by-zero and fully-reversed guards test for exact zero
 */
export const toCentavo = (amount: number) => Math.round(amount * 100) / 100;

/** an average with nothing to divide by has no reading at all, which is not an average of zero */
export const perUnit = (amount: number, divisor: number) =>
	divisor === 0 ? null : toCentavo(amount / divisor);
