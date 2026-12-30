import { env } from "cloudflare:workers";
import { createFileRoute } from "@tanstack/react-router";
import { servePhoto } from "@/photo/serve-photo.server";

// a splat, not `$key`: a key is `<userId>/<uuid>.<ext>`
export const Route = createFileRoute("/api/photos/$")({
	server: {
		handlers: {
			GET: ({ request, params }) =>
				servePhoto(env.PHOTOS, params._splat ?? "", request),
		},
	},
});
