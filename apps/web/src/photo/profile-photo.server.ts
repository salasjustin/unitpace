import type { Auth } from "@/auth/auth.server";
import type { Seat } from "@/auth/seats.server";
import { PHOTO_URL_PREFIX } from "./photo-inputs";
import {
	deletePhoto,
	deletePhotosOfExcept,
	MAX_PHOTO_BYTES,
	type PhotoRefusal,
	PhotoRefusedError,
	putPhoto,
} from "./photo-store.server";

export interface ProfilePhotoDeps {
	bucket: R2Bucket;
	auth: Auth;
	/** the request's: better auth writes the image as the session's own user */
	headers: Headers;
}

export type SavePhotoResult =
	| { ok: true; url: string }
	| { ok: false; reason: PhotoRefusal };

export async function saveProfilePhoto(
	{ bucket, auth, headers }: ProfilePhotoDeps,
	seat: Pick<Seat, "id">,
	photo: Blob,
): Promise<SavePhotoResult> {
	// before the read: a caller past the cropper can send any size
	if (photo.size > MAX_PHOTO_BYTES) return { ok: false, reason: "too-large" };
	let key: string;
	try {
		key = await putPhoto(
			bucket,
			seat.id,
			new Uint8Array(await photo.arrayBuffer()),
			photo.type,
		);
	} catch (error) {
		if (error instanceof PhotoRefusedError)
			return { ok: false, reason: error.reason };
		throw error;
	}
	const url = `${PHOTO_URL_PREFIX}${key}`;
	try {
		await auth.api.updateUser({ body: { image: url }, headers });
	} catch (error) {
		await deletePhoto(bucket, key);
		throw error;
	}
	await sweepPhotosOf({ bucket, auth, headers }, seat.id, key);
	return { ok: true, url };
}

/** back to initials; a provider's photo is dropped from the seat, never deleted */
export async function removeProfilePhoto(
	{ bucket, auth, headers }: ProfilePhotoDeps,
	seat: Pick<Seat, "id">,
) {
	await auth.api.updateUser({ body: { image: null }, headers });
	await sweepPhotosOf({ bucket, auth, headers }, seat.id, null);
}

/**
 * by the seat's own prefix, never by its stored image alone: the prefix also reaches uploads a
 * concurrent save or a direct /update-user left unreferenced. the image is re-read just before, so
 * a concurrent save whose write landed after this one's keeps its photo. runs after the image write
 * has landed, so a failure is logged, not answered: the next save sweeps what it left
 */
async function sweepPhotosOf(
	{ bucket, auth, headers }: ProfilePhotoDeps,
	seatId: string,
	keep: string | null,
) {
	try {
		const current = await auth.api.getSession({
			headers,
			query: { disableCookieCache: true },
		});
		const image = current?.user.image;
		const pointedAt = image?.startsWith(PHOTO_URL_PREFIX)
			? image.slice(PHOTO_URL_PREFIX.length)
			: null;
		await deletePhotosOfExcept(
			bucket,
			seatId,
			[keep, pointedAt].filter((key) => key !== null),
		);
	} catch (error) {
		console.error("stale photos not deleted", error);
	}
}
