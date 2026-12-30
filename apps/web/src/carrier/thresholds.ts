// db-free, so a component can import the same figures the server reads against

/**
 * the issued api that makes an agent active over the rolling twelve months. a placeholder in
 * spec/metrics.md §1 and so a constant here: nothing in the ui sets it, and a stored setting would
 * offer a knob the screens have no box for
 */
export const ACTIVE_AGENT_API = 36_000;

/** the subteam production gate, ₱ (spec/metrics.md §1, Promotion progress) */
export const SUBTEAM_PRODUCTION_GATE = 2_000_000;

/** the personal production gate, ₱ (spec/metrics.md §1, Promotion progress) */
export const PERSONAL_PRODUCTION_GATE = 750_000;

/** the average monthly active agents gate (spec/metrics.md §1, Promotion progress) */
export const ACTIVE_AGENTS_GATE = 3;

/** the personal persistency gate, percent (spec/metrics.md §1, Promotion progress) */
export const PERSISTENCY_GATE = 80;
