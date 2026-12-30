import { MAX_PHOTO_BYTES } from "@/photo/photo-inputs";

/** the saved photo's side, in pixels: the largest avatar draws at 40, so this covers 3x and more */
export const PHOTO_SIDE = 256;

const QUALITIES = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4] as const;

/** the crop in the source image's own pixels, as the cropper reports it */
export interface CropArea {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** one encode of the drawn square; null where the browser produced nothing */
export type EncodePhoto = (
	type: string,
	quality: number,
) => Promise<Blob | null>;

/**
 * webp where the browser can encode it — `toBlob` answers an unsupported type with a png, so the
 * blob's own type is the test — else jpeg, stepping the quality down until it fits. a photo still
 * over the cap at the lowest step goes as it is, and the save refuses it by name
 */
export async function encodePhoto(encode: EncodePhoto): Promise<File> {
	const probe = await encode("image/webp", QUALITIES[0]);
	const type = probe?.type === "image/webp" ? "image/webp" : "image/jpeg";
	let blob = type === "image/webp" ? probe : await encode(type, QUALITIES[0]);
	for (const quality of QUALITIES.slice(1)) {
		if (blob !== null && blob.size <= MAX_PHOTO_BYTES) break;
		blob = await encode(type, quality);
	}
	if (blob === null) throw new Error("the photo could not be encoded");
	const name = type === "image/webp" ? "photo.webp" : "photo.jpg";
	return new File([blob], name, { type });
}

function loadImage(src: string): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () => reject(new Error("the photo could not be read"));
		image.src = src;
	});
}

/** draws `area` of the image at `src` onto a PHOTO_SIDE square and encodes it */
export async function exportCrop(src: string, area: CropArea): Promise<File> {
	const image = await loadImage(src);
	const canvas = document.createElement("canvas");
	canvas.width = PHOTO_SIDE;
	canvas.height = PHOTO_SIDE;
	const context = canvas.getContext("2d");
	if (context === null) throw new Error("no 2d canvas");
	context.imageSmoothingQuality = "high";
	context.drawImage(
		image,
		area.x,
		area.y,
		area.width,
		area.height,
		0,
		0,
		PHOTO_SIDE,
		PHOTO_SIDE,
	);
	return encodePhoto(
		(type, quality) =>
			new Promise((resolve) => canvas.toBlob(resolve, type, quality)),
	);
}
