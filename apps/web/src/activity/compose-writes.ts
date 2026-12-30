import { sql } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { mayComposeCatalogue } from "@/auth/seat-rules";
import type { SeatRole } from "@/db/schema";

/** every write the um composes names the seat that asked; an agent seat is refused each one */
export interface ComposeAs {
	actor: SeatRole;
}

/** `agent_seat` is an agent reaching for what the unit composes, which mints their own points */
export type SeatRefusal = { ok: false; reason: "agent_seat" };

export const refuseSeat = (actor: SeatRole): SeatRefusal | undefined =>
	mayComposeCatalogue(actor) ? undefined : { ok: false, reason: "agent_seat" };

/** the row already holding a name, as it holds it: the capitals typed then, not the ones just typed */
export interface NameHolder {
	id: string;
	name: string;
}

/**
 * the name is one another row already holds, folded to case. the unique keys refuse it too, but a
 * constraint violation cannot name the holder — so the read comes first and this is what the screen
 * words (t2 handed the naming half over; the index is the half no later write path can bypass)
 */
export type DuplicateName = {
	ok: false;
	reason: "duplicate_name";
	held: NameHolder;
};

export const asDuplicate = (held: NameHolder[]): DuplicateName | undefined =>
	held[0] ? { ok: false, reason: "duplicate_name", held: held[0] } : undefined;

/**
 * the name folded to case, matching the collation on the unique index so the read plans as a lookup
 * on it. sqlite's `nocase` folds ascii only, so two non-ascii spellings stay two names here exactly
 * as they stay two rows in the index
 */
export const sameName = (column: SQLiteColumn, name: string) =>
	sql`${column} = ${name} collate nocase`;

/**
 * sqlite's `nocase` and nothing more: ascii only, so this fold agrees with the unique index it
 * stands in for rather than with javascript's own idea of a lowercase letter
 */
export const foldAscii = (name: string) =>
	name.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
