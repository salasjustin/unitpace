import * as z from "zod";

/** the form field the cropped photo travels in */
export const PHOTO_FIELD = "photo";

// the client crops to a ~256px square; this is headroom over that, not a quality knob
export const MAX_PHOTO_BYTES = 200 * 1024;

/** where a photo of ours is served; an image outside it is a provider's */
export const PHOTO_URL_PREFIX = "/api/photos/";

/** size and type are the save's to refuse, as named reasons the screen can show */
export const photoUploadInput = z
	.instanceof(FormData)
	.transform((form) => form.get(PHOTO_FIELD))
	.pipe(z.instanceof(File));
