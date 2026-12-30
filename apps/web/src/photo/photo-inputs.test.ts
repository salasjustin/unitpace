import { describe, expect, it } from "vitest";
import { PHOTO_FIELD, photoUploadInput } from "./photo-inputs";

const form = (value?: string | Blob) => {
	const data = new FormData();
	if (value !== undefined) data.set(PHOTO_FIELD, value);
	return data;
};

describe("photoUploadInput", () => {
	it("gives back the one file the form carries", () => {
		const file = new File([new Uint8Array(8)], "me.webp", {
			type: "image/webp",
		});

		const parsed = photoUploadInput.parse(form(file));

		expect(parsed).toBeInstanceOf(Blob);
		expect(parsed.type).toBe("image/webp");
		expect(parsed.size).toBe(8);
	});

	it.each([
		["a form with no photo", form()],
		["a photo field holding text", form("not a file")],
		["a plain object", { photo: "x" }],
	])("refuses %s", (_, input) => {
		expect(photoUploadInput.safeParse(input).success).toBe(false);
	});
});
