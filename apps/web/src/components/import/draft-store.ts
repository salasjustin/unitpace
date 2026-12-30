import { createStore, del, get, set } from "idb-keyval";
import type { Draft } from "./draft";

/**
 * the draft kept across a closed tab. indexeddb rather than localStorage: a first-ever full-history
 * nap pull is around 10,000 rows, which fails localStorage on both its ~5 MB cap and its
 * synchronous api.
 *
 * one draft under one key. staging a file again replaces that report's entry inside the draft —
 * there is no draft history and no second slot for the same report.
 */

const KEY = "draft";

/**
 * `createStore` opens the database on first use, not here, so a browser that refuses indexeddb
 * throws from inside `get`/`set`/`del` below — where each catch already is. Named for this app so
 * the draft never shares idb-keyval's default `keyval-store`.
 */
const store = createStore("unitpace", "update-draft");

/** a browser that refuses indexeddb reads as no draft, which is what she sees on a fresh screen */
export async function loadDraft(): Promise<Draft | null> {
	try {
		return (await get<Draft>(KEY, store)) ?? null;
	} catch {
		return null;
	}
}

/** false when the browser refused it, so the screen can tell her the draft is not being kept */
export async function saveDraft(draft: Draft): Promise<boolean> {
	try {
		await set(KEY, draft, store);
		return true;
	} catch {
		return false;
	}
}

export async function clearDraft(): Promise<void> {
	try {
		await del(KEY, store);
	} catch {
		// a draft that cannot be cleared is not worth failing a completed Save over
	}
}
