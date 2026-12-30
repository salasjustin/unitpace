import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { photoBytes } from "@/testing/photo-bytes";
import { startPhotos } from "@/testing/r2";
import { putPhoto } from "./photo-store.server";
import { servePhoto } from "./serve-photo.server";

let photos: Awaited<ReturnType<typeof startPhotos>>;

beforeAll(async () => {
	photos = await startPhotos();
});
afterAll(() => photos.dispose());

const bytes = photoBytes("image/webp", 512, 3);
const request = (headers: HeadersInit = {}) =>
	new Request("http://localhost/api/photos/x", { headers });

describe("servePhoto", () => {
	it("sends the photo, cacheable for good", async () => {
		const key = await putPhoto(photos.bucket, "user-1", bytes, "image/webp");

		const res = await servePhoto(photos.bucket, key, request());

		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toBe("image/webp");
		expect(res.headers.get("cache-control")).toBe(
			"public, max-age=31536000, immutable",
		);
		expect(res.headers.get("etag")).toMatch(/^".+"$/);
		expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
	});

	it("forbids the browser to read the photo as anything but its type", async () => {
		const key = await putPhoto(photos.bucket, "user-1", bytes, "image/webp");

		const res = await servePhoto(photos.bucket, key, request());

		expect(res.headers.get("x-content-type-options")).toBe("nosniff");
		expect(res.headers.get("content-security-policy")).toBe(
			"default-src 'none'; sandbox",
		);
	});

	it("answers 304 with no body when the browser holds the same photo", async () => {
		const key = await putPhoto(photos.bucket, "user-1", bytes, "image/webp");
		const first = await servePhoto(photos.bucket, key, request());
		const etag = first.headers.get("etag") ?? "";

		const res = await servePhoto(
			photos.bucket,
			key,
			request({ "if-none-match": `W/"stale", ${etag}` }),
		);

		expect(res.status).toBe(304);
		expect(res.body).toBeNull();
		expect(res.headers.get("etag")).toBe(etag);
		expect(res.headers.get("cache-control")).toBe(
			"public, max-age=31536000, immutable",
		);
	});

	it("sends the photo again when the browser's copy is another", async () => {
		const key = await putPhoto(photos.bucket, "user-1", bytes, "image/webp");

		const res = await servePhoto(
			photos.bucket,
			key,
			request({ "if-none-match": '"not-this-one"' }),
		);

		expect(res.status).toBe(200);
	});

	it("answers 404 for a key with no photo", async () => {
		const res = await servePhoto(photos.bucket, "user-1/gone.webp", request());

		expect(res.status).toBe(404);
		expect(res.headers.get("cache-control")).toBeNull();
	});

	it("answers 404 for no key at all", async () => {
		const res = await servePhoto(photos.bucket, "", request());

		expect(res.status).toBe(404);
	});
});
