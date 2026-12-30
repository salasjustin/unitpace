import { getPhoto } from "./photo-store.server";

// a key names one upload and is never rewritten: a new photo gets a new key
const CACHE_FOR_GOOD = "public, max-age=31536000, immutable";

// served on the app's own origin, where the session cookie lives: never as a document or script
const ONLY_AS_AN_IMAGE = {
	"x-content-type-options": "nosniff",
	"content-security-policy": "default-src 'none'; sandbox",
};

/** public, no session: the key's random uuid is the only thing guarding it */
export async function servePhoto(
	bucket: R2Bucket,
	key: string,
	request: Request,
): Promise<Response> {
	const photo = key ? await getPhoto(bucket, key) : null;
	if (!photo) return new Response(null, { status: 404 });
	const headers = { "cache-control": CACHE_FOR_GOOD, etag: photo.etag };
	if (heldByBrowser(request, photo.etag)) {
		await photo.body.cancel();
		return new Response(null, { status: 304, headers });
	}
	return new Response(photo.body, {
		headers: {
			...headers,
			...ONLY_AS_AN_IMAGE,
			"content-type": photo.contentType,
		},
	});
}

/** If-None-Match compares weakly: a W/ prefix still matches */
function heldByBrowser(request: Request, etag: string) {
	const held = request.headers.get("if-none-match");
	if (!held) return false;
	return held
		.split(",")
		.map((tag) => tag.trim().replace(/^W\//, ""))
		.some((tag) => tag === etag || tag === "*");
}
