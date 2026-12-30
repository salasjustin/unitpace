import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { photoBytes } from "@/testing/photo-bytes";
import { startPhotos } from "@/testing/r2";
import {
	deletePhoto,
	getPhoto,
	MAX_PHOTO_BYTES,
	PhotoRefusedError,
	putPhoto,
} from "./photo-store.server";

let bucket: R2Bucket;
let dispose: () => Promise<void>;

beforeAll(async () => {
	({ bucket, dispose } = await startPhotos());
});
afterAll(() => dispose());

const webp = (size: number) => photoBytes("image/webp", size);

describe("photo store", () => {
	it("gives back what was put, with its type and an etag", async () => {
		const key = await putPhoto(bucket, "user-1", webp(1024), "image/webp");
		const photo = await getPhoto(bucket, key);
		expect(photo).not.toBeNull();
		expect(
			new Uint8Array(await new Response(photo?.body).arrayBuffer()),
		).toEqual(webp(1024));
		expect(photo?.contentType).toBe("image/webp");
		expect(photo?.etag).toMatch(/^".+"$/);
	});

	it("has nothing under a key never put", async () => {
		expect(await getPhoto(bucket, "user-1/never-put")).toBeNull();
	});

	it("has nothing under a key once deleted", async () => {
		const key = await putPhoto(bucket, "user-1", webp(64), "image/webp");
		await deletePhoto(bucket, key);
		expect(await getPhoto(bucket, key)).toBeNull();
	});

	it("keys each photo under its owner, fresh on every put", async () => {
		const first = await putPhoto(
			bucket,
			"user-2",
			photoBytes("image/png", 64),
			"image/png",
		);
		const second = await putPhoto(
			bucket,
			"user-2",
			photoBytes("image/png", 64),
			"image/png",
		);
		expect(first.startsWith("user-2/")).toBe(true);
		expect(second.startsWith("user-2/")).toBe(true);
		expect(second).not.toBe(first);
		expect(first.slice("user-2/".length).length).toBeGreaterThanOrEqual(32);
	});

	it("names the key for its type", async () => {
		expect(await putPhoto(bucket, "user-3", webp(12), "image/webp")).toMatch(
			/\.webp$/,
		);
		expect(
			await putPhoto(
				bucket,
				"user-3",
				photoBytes("image/jpeg", 8),
				"image/jpeg",
			),
		).toMatch(/\.jpg$/);
		expect(
			await putPhoto(bucket, "user-3", photoBytes("image/png", 8), "image/png"),
		).toMatch(/\.png$/);
	});

	it("takes a photo of exactly 200 KB and refuses one byte more", async () => {
		expect(MAX_PHOTO_BYTES).toBe(200 * 1024);
		await expect(
			putPhoto(bucket, "user-4", webp(200 * 1024), "image/webp"),
		).resolves.toMatch(/^user-4\//);
		await expect(
			putPhoto(bucket, "user-4", webp(200 * 1024 + 1), "image/webp"),
		).rejects.toThrow(new PhotoRefusedError("too-large"));
	});

	it.each(["image/gif", "image/svg+xml", "text/html", ""])(
		"refuses a %j photo",
		async (type) => {
			await expect(putPhoto(bucket, "user-5", webp(8), type)).rejects.toThrow(
				new PhotoRefusedError("bad-type"),
			);
		},
	);

	it.each([
		["a png", "image/webp", photoBytes("image/png")],
		["a webp", "image/jpeg", photoBytes("image/webp")],
		[
			"html",
			"image/png",
			new TextEncoder().encode("<!doctype html><script>1</script>"),
		],
		[
			"svg",
			"image/webp",
			new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"),
		],
	] as const)(
		"refuses %s declared as %s, storing nothing",
		async (_, type, bytes) => {
			await expect(putPhoto(bucket, "user-7", bytes, type)).rejects.toThrow(
				new PhotoRefusedError("bad-type"),
			);
			expect((await bucket.list({ prefix: "user-7/" })).objects).toEqual([]);
		},
	);

	it("refuses a user id that would reach outside its own prefix", async () => {
		for (const userId of ["", "a/b", ".."]) {
			await expect(
				putPhoto(bucket, userId, webp(8), "image/webp"),
			).rejects.toThrow(new PhotoRefusedError("bad-owner"));
		}
	});

	it("stores nothing when it refuses", async () => {
		await putPhoto(bucket, "user-6", webp(8), "image/gif").catch(() => {});
		await putPhoto(bucket, "user-6", webp(200 * 1024 + 1), "image/png").catch(
			() => {},
		);
		expect((await bucket.list({ prefix: "user-6/" })).objects).toEqual([]);
	});
});
