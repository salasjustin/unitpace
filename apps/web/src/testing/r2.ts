import { Miniflare } from "miniflare";

/**
 * an in-memory local r2 (workerd via Miniflare) for the PHOTOS binding.
 * a sibling of `startD1` rather than an option on it: a photo test needs no migrations
 */
export async function startPhotos() {
	const mf = new Miniflare({
		enableDevRegistry: false,
		workers: [
			{
				config: {
					name: "unitpace-r2-test",
					compatibilityDate: "2026-09-16",
					compatibilityFlags: ["nodejs_compat"],
					manifest: {
						mainModule: "worker.mjs",
						modules: {
							"worker.mjs": {
								type: "esm",
								contents:
									"export default { fetch() { return new Response(null, { status: 404 }); } };",
							},
						},
					},
					env: {
						PHOTOS: { type: "r2", name: "unitpace-photos-test" },
					},
				},
			},
		],
	});
	try {
		const bucket = (await mf.getR2Bucket("PHOTOS")) as unknown as R2Bucket;
		return { bucket, dispose: () => mf.dispose() };
	} catch (error) {
		await mf.dispose();
		throw error;
	}
}
