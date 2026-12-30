import { join } from "node:path";
import { getPlatformProxy } from "wrangler";

/**
 * the wrangler.jsonc PHOTOS binding as a real local r2 (workerd), in memory.
 * a sibling of `startD1` rather than an option on it: a photo test needs no migrations
 */
export async function startPhotos() {
	const proxy = await getPlatformProxy<{ PHOTOS: R2Bucket }>({
		configPath: join(import.meta.dirname, "../../wrangler.jsonc"),
		persist: false,
		remoteBindings: false,
		envFiles: [],
	});
	return { bucket: proxy.env.PHOTOS, dispose: proxy.dispose };
}
