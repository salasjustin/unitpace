import { MAX_PHOTO_BYTES } from "./photo-inputs";

export { MAX_PHOTO_BYTES };

const EXTENSION_BY_TYPE: Record<string, string> = {
	"image/webp": "webp",
	"image/jpeg": "jpg",
	"image/png": "png",
};

// the declared type is the client's word; the file's own opening bytes are checked against it
const SIGNATURE_BY_TYPE: Record<string, { at: number; bytes: number[] }[]> = {
	"image/webp": [
		{ at: 0, bytes: [0x52, 0x49, 0x46, 0x46] },
		{ at: 8, bytes: [0x57, 0x45, 0x42, 0x50] },
	],
	"image/jpeg": [{ at: 0, bytes: [0xff, 0xd8, 0xff] }],
	"image/png": [
		{ at: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
	],
};

const opensAs = (bytes: Uint8Array, contentType: string) =>
	(SIGNATURE_BY_TYPE[contentType] ?? []).every(({ at, bytes: signature }) =>
		signature.every((byte, i) => bytes[at + i] === byte),
	);

// better auth and the demo seed both mint ids from this alphabet; a "/" would let one user's
// photos land under another's prefix
const OWNER_ID = /^[A-Za-z0-9_-]+$/;

export type PhotoRefusal = "too-large" | "bad-type" | "bad-owner";

export class PhotoRefusedError extends Error {
	constructor(readonly reason: PhotoRefusal) {
		super(`photo refused: ${reason}`);
		this.name = "PhotoRefusedError";
	}
}

/** stores the photo under `<userId>/<random>.<ext>` and returns that key */
export async function putPhoto(
	bucket: R2Bucket,
	userId: string,
	bytes: Uint8Array,
	contentType: string,
): Promise<string> {
	if (!OWNER_ID.test(userId)) throw new PhotoRefusedError("bad-owner");
	const extension = EXTENSION_BY_TYPE[contentType];
	if (!extension) throw new PhotoRefusedError("bad-type");
	if (bytes.byteLength > MAX_PHOTO_BYTES)
		throw new PhotoRefusedError("too-large");
	if (!opensAs(bytes, contentType)) throw new PhotoRefusedError("bad-type");
	const key = `${userId}/${crypto.randomUUID()}.${extension}`;
	await bucket.put(key, bytes, { httpMetadata: { contentType } });
	return key;
}

const PHOTO_NAME = new RegExp(
	`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(${Object.values(EXTENSION_BY_TYPE).join("|")})$`,
);

/** true when `key` has the shape putPhoto gives a photo of `userId` */
export function isPhotoKeyOf(key: string, userId: string) {
	const ownerPrefix = `${userId}/`;
	return (
		OWNER_ID.test(userId) &&
		key.startsWith(ownerPrefix) &&
		PHOTO_NAME.test(key.slice(ownerPrefix.length))
	);
}

/** `etag` is the quoted http form, ready for an `ETag` header */
export async function getPhoto(bucket: R2Bucket, key: string) {
	const object = await bucket.get(key);
	if (!object) return null;
	return {
		body: object.body,
		contentType: object.httpMetadata?.contentType ?? "application/octet-stream",
		etag: object.httpEtag,
	};
}

export async function deletePhoto(bucket: R2Bucket, key: string) {
	await bucket.delete(key);
}

/**
 * deletes every photo under `userId`'s prefix but those in `keep`. one list page: whatever a page
 * leaves, the next save sweeps
 */
export async function deletePhotosOfExcept(
	bucket: R2Bucket,
	userId: string,
	keep: ReadonlyArray<string>,
) {
	if (!OWNER_ID.test(userId)) throw new PhotoRefusedError("bad-owner");
	const { objects } = await bucket.list({ prefix: `${userId}/` });
	const stale = objects.map((o) => o.key).filter((key) => !keep.includes(key));
	if (stale.length > 0) await bucket.delete(stale);
}
