import { describe, expect, it, vi } from "vitest";
import { MAX_PHOTO_BYTES } from "@/photo/photo-inputs";
import { encodePhoto } from "./photo-export";

const blobOf = (type: string, bytes: number) =>
	new Blob([new Uint8Array(bytes)], { type });

describe("encodePhoto", () => {
	it("keeps the first webp encode when it fits", async () => {
		const encode = vi.fn(async (type: string) => blobOf(type, 20_000));
		const file = await encodePhoto(encode);
		expect(file).toMatchObject({ name: "photo.webp", type: "image/webp" });
		expect(encode).toHaveBeenCalledExactlyOnceWith("image/webp", 0.9);
	});

	it("falls back to jpeg where the browser answers webp with a png", async () => {
		const encode = vi.fn(async (type: string) =>
			blobOf(type === "image/webp" ? "image/png" : type, 20_000),
		);
		const file = await encodePhoto(encode);
		expect(file).toMatchObject({ name: "photo.jpg", type: "image/jpeg" });
		expect(encode).toHaveBeenLastCalledWith("image/jpeg", 0.9);
	});

	it("steps the quality down until the photo fits under the cap", async () => {
		const encode = vi.fn(async (type: string, quality: number) =>
			blobOf(type, quality > 0.7 ? MAX_PHOTO_BYTES + 1 : MAX_PHOTO_BYTES),
		);
		const file = await encodePhoto(encode);
		expect(file.size).toBe(MAX_PHOTO_BYTES);
		expect(encode.mock.calls.map(([, quality]) => quality)).toEqual([
			0.9, 0.8, 0.7,
		]);
	});

	it("sends the smallest it made when nothing fits, for the save to refuse", async () => {
		const encode = vi.fn(async (type: string) =>
			blobOf(type, MAX_PHOTO_BYTES + 1),
		);
		const file = await encodePhoto(encode);
		expect(file.size).toBe(MAX_PHOTO_BYTES + 1);
		expect(encode).toHaveBeenLastCalledWith("image/webp", 0.4);
	});
});
