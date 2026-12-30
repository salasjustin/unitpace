import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createAuth } from "@/auth/auth.server";
import type { EmailMessage } from "@/auth/mailer";
import { createInvite, getCurrentSeat, type Seat } from "@/auth/seats.server";
import { createDb } from "@/db/client";
import { user } from "@/db/schema";
import { startD1 } from "@/testing/d1";
import { photoBytes } from "@/testing/photo-bytes";
import { startPhotos } from "@/testing/r2";
import { getPhoto, MAX_PHOTO_BYTES, putPhoto } from "./photo-store.server";
import { removeProfilePhoto, saveProfilePhoto } from "./profile-photo.server";

const origin = "http://localhost:5173";
let d1: Awaited<ReturnType<typeof startD1>>;
let photos: Awaited<ReturnType<typeof startPhotos>>;

beforeAll(async () => {
	[d1, photos] = await Promise.all([startD1(), startPhotos()]);
}, 30_000);
afterAll(async () => {
	await Promise.all([d1.dispose(), photos.dispose()]);
});

let seatCount = 0;

/** a claimed seat, signed in: the deps a photo write takes, and the seat the middleware would hand it */
async function signedInSeat() {
	seatCount += 1;
	const outbox: EmailMessage[] = [];
	const ctx = {
		env: {
			DB: d1.d1,
			BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret",
			BETTER_AUTH_URL: origin,
		},
		db: createDb(d1.d1),
		mailer: async (m: EmailMessage) => {
			outbox.push(m);
		},
	};
	const auth = createAuth(ctx);
	const invited = await createInvite(ctx, {
		name: `Photo Agent ${seatCount}`,
		email: `photo${seatCount}@example.com`,
		agentCode: `7200${String(seatCount).padStart(4, "0")}`,
		role: "agent",
	});
	if (!invited.ok) throw new Error(invited.reason);
	const token = outbox.at(-1)?.text.match(/[?&]token=([\w-]+)/)?.[1] ?? "";
	const claimed = await auth.handler(
		new Request(`${origin}/api/auth/seat-claim/accept`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				origin,
				"cf-connecting-ip": `198.51.100.${seatCount}`,
			},
			body: JSON.stringify({ token }),
		}),
	);
	const cookie = claimed.headers
		.getSetCookie()
		.map((c) => c.split(";")[0])
		.join("; ");
	const headers = new Headers({ cookie });
	return {
		db: ctx.db,
		deps: { bucket: photos.bucket, auth, headers },
		/** the seat as the next request's middleware reads it */
		seat: async () => {
			const seat = await getCurrentSeat(auth, ctx.db, headers);
			if (!seat) throw new Error("not signed in");
			return seat;
		},
	};
}

const photo = (size = 1024, type = "image/webp") =>
	new Blob([photoBytes(type, size)], { type });

const imageOf = async (db: ReturnType<typeof createDb>, seat: Seat) => {
	const [row] = await db
		.select({ image: user.image })
		.from(user)
		.where(eq(user.id, seat.id));
	return row?.image ?? null;
};

const keyOf = (url: string) => url.replace(/^\/api\/photos\//, "");

describe("saveProfilePhoto", () => {
	it("stores the photo and makes it the seat's image", async () => {
		const { db, deps, seat } = await signedInSeat();

		const result = await saveProfilePhoto(deps, await seat(), photo());

		if (!result.ok) throw new Error(result.reason);
		expect(result.url).toMatch(/^\/api\/photos\/.+\.webp$/);
		expect(await imageOf(db, await seat())).toBe(result.url);
		expect((await seat()).image).toBe(result.url);
		expect(await getPhoto(photos.bucket, keyOf(result.url))).not.toBeNull();
	});

	it("deletes the photo it replaces", async () => {
		const { deps, seat } = await signedInSeat();
		const first = await saveProfilePhoto(deps, await seat(), photo());
		if (!first.ok) throw new Error(first.reason);

		const second = await saveProfilePhoto(deps, await seat(), photo());

		expect(second.ok).toBe(true);
		expect(await getPhoto(photos.bucket, keyOf(first.url))).toBeNull();
	});

	it("leaves only the new photo under the seat, even one its image never pointed at", async () => {
		const { deps, seat } = await signedInSeat();
		const first = await saveProfilePhoto(deps, await seat(), photo());
		if (!first.ok) throw new Error(first.reason);
		// the upload a concurrent save or a direct /update-user left unreferenced
		const stray = await putPhoto(
			photos.bucket,
			(await seat()).id,
			photoBytes("image/png"),
			"image/png",
		);

		const saved = await saveProfilePhoto(deps, await seat(), photo());

		if (!saved.ok) throw new Error(saved.reason);
		const listed = await photos.bucket.list({
			prefix: `${(await seat()).id}/`,
		});
		expect(listed.objects.map((o) => o.key)).toEqual([keyOf(saved.url)]);
		expect(stray).not.toBe(keyOf(saved.url));
	});

	it("keeps the photo the seat's image points at when the sweep runs, not only its own", async () => {
		const { db, deps, seat } = await signedInSeat();
		const { id } = await seat();
		const other = await putPhoto(
			photos.bucket,
			id,
			photoBytes("image/png"),
			"image/png",
		);
		const otherUrl = `/api/photos/${other}`;
		// a concurrent save's image write landing after this one's, before its sweep
		const overtaken = {
			...deps.auth,
			api: {
				...deps.auth.api,
				updateUser: async (
					...args: Parameters<typeof deps.auth.api.updateUser>
				) => {
					const written = await deps.auth.api.updateUser(...args);
					await db.update(user).set({ image: otherUrl }).where(eq(user.id, id));
					return written;
				},
			},
		} as typeof deps.auth;

		const saved = await saveProfilePhoto(
			{ ...deps, auth: overtaken },
			await seat(),
			photo(),
		);

		if (!saved.ok) throw new Error(saved.reason);
		const listed = await photos.bucket.list({ prefix: `${id}/` });
		expect(listed.objects.map((o) => o.key).sort()).toEqual(
			[keyOf(saved.url), other].sort(),
		);
	});

	it("answers a landed save as ok when deleting the replaced photos fails", async () => {
		const { db, deps, seat } = await signedInSeat();
		const failingSweep = new Proxy(deps.bucket, {
			get(target, prop) {
				if (prop === "list")
					return async () => {
						throw new Error("r2 unavailable");
					};
				const value = Reflect.get(target, prop);
				return typeof value === "function" ? value.bind(target) : value;
			},
		});
		const logged = vi.spyOn(console, "error").mockImplementation(() => {});

		const saved = await saveProfilePhoto(
			{ ...deps, bucket: failingSweep },
			await seat(),
			photo(),
		);

		if (!saved.ok) throw new Error(saved.reason);
		expect(await imageOf(db, await seat())).toBe(saved.url);
		expect(logged).toHaveBeenCalled();
		logged.mockRestore();
	});

	it("never deletes another seat's photo its image was pointed at", async () => {
		const other = await signedInSeat();
		const theirs = await saveProfilePhoto(
			other.deps,
			await other.seat(),
			photo(),
		);
		if (!theirs.ok) throw new Error(theirs.reason);
		const { db, deps, seat } = await signedInSeat();
		// /update-user refuses another seat's path, so the row is written directly
		await db
			.update(user)
			.set({ image: theirs.url })
			.where(eq(user.id, (await seat()).id));

		await saveProfilePhoto(deps, await seat(), photo());

		expect(await getPhoto(photos.bucket, keyOf(theirs.url))).not.toBeNull();
	});

	it.each([
		["too-large", photo(MAX_PHOTO_BYTES + 1)],
		["bad-type", photo(1024, "image/gif")],
	] as const)("refuses as %s and changes nothing", async (reason, refused) => {
		const { db, deps, seat } = await signedInSeat();
		const kept = await saveProfilePhoto(deps, await seat(), photo());
		if (!kept.ok) throw new Error(kept.reason);

		const result = await saveProfilePhoto(deps, await seat(), refused);

		expect(result).toEqual({ ok: false, reason });
		expect(await imageOf(db, await seat())).toBe(kept.url);
		expect(await getPhoto(photos.bucket, keyOf(kept.url))).not.toBeNull();
		const listed = await photos.bucket.list({
			prefix: `${(await seat()).id}/`,
		});
		expect(listed.objects.map((o) => o.key)).toEqual([keyOf(kept.url)]);
	});

	it("leaves no object behind when the image write fails", async () => {
		const { deps, seat } = await signedInSeat();
		const signedOut = { ...deps, headers: new Headers() };

		await expect(
			saveProfilePhoto(signedOut, await seat(), photo()),
		).rejects.toThrow();

		const listed = await photos.bucket.list({
			prefix: `${(await seat()).id}/`,
		});
		expect(listed.objects).toEqual([]);
	});
});

describe("removeProfilePhoto", () => {
	it("clears the seat's image and deletes its photo", async () => {
		const { db, deps, seat } = await signedInSeat();
		const saved = await saveProfilePhoto(deps, await seat(), photo());
		if (!saved.ok) throw new Error(saved.reason);

		await removeProfilePhoto(deps, await seat());

		expect(await imageOf(db, await seat())).toBeNull();
		expect(await getPhoto(photos.bucket, keyOf(saved.url))).toBeNull();
	});

	it("leaves nothing under the seat, even a photo its image never pointed at", async () => {
		const { deps, seat } = await signedInSeat();
		await saveProfilePhoto(deps, await seat(), photo());
		await putPhoto(
			photos.bucket,
			(await seat()).id,
			photoBytes("image/png"),
			"image/png",
		);

		await removeProfilePhoto(deps, await seat());

		const listed = await photos.bucket.list({
			prefix: `${(await seat()).id}/`,
		});
		expect(listed.objects).toEqual([]);
	});
});
