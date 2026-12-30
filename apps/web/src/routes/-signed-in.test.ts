import { expect, it } from "vitest";
import { whileSignedIn } from "./-signed-in";

/** what a promise has done after every queued callback has run: its value, or still pending */
async function settledBy<T>(promise: Promise<T>) {
	const PENDING = Symbol("pending");
	const first = await Promise.race([
		promise,
		new Promise<typeof PENDING>((resolve) => setTimeout(resolve, 0, PENDING)),
	]);
	return first === PENDING ? "pending" : { value: first };
}

it("hands back the answer a live session gets, refusal or not", async () => {
	const refused = { ok: false, reason: "gone" };

	expect(await settledBy(whileSignedIn(Promise.resolve(refused)))).toEqual({
		value: refused,
	});
});

it("passes a null answer through: null is an endpoint's own nothing, not a navigation", async () => {
	expect(await settledBy(whileSignedIn(Promise.resolve(null)))).toEqual({
		value: null,
	});
});

it("never settles the answer `useServerFn` gives an expired session, so nothing reads a field off it", async () => {
	// an expired session: `useServerFn` follows the redirect and resolves what navigate does
	const dead = Promise.resolve(undefined as unknown as { ok: boolean });

	expect(await settledBy(whileSignedIn(dead))).toBe("pending");
});

it("keeps a rejection a rejection", async () => {
	await expect(
		whileSignedIn(Promise.reject(new Error("offline"))),
	).rejects.toThrow("offline");
});
