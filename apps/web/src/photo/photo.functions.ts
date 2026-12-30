import { env } from "cloudflare:workers";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { getAuth } from "@/auth/get-auth.server";
import { seatRequired } from "@/auth/seat-required";
import { photoUploadInput } from "./photo-inputs";
import {
	type ProfilePhotoDeps,
	removeProfilePhoto,
	saveProfilePhoto,
} from "./profile-photo.server";

const photoDeps = (): ProfilePhotoDeps => ({
	bucket: env.PHOTOS,
	auth: getAuth(),
	headers: getRequest().headers,
});

/** the signed-in seat's own photo, as `FormData` with the cropped file under `PHOTO_FIELD` */
export const saveMyPhoto = createServerFn({ method: "POST" })
	.middleware([seatRequired])
	.validator(photoUploadInput)
	.handler(({ data, context }) =>
		saveProfilePhoto(photoDeps(), context.seat, data),
	);

/** back to initials */
export const removeMyPhoto = createServerFn({ method: "POST" })
	.middleware([seatRequired])
	.handler(({ context }) => removeProfilePhoto(photoDeps(), context.seat));
