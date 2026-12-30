import { createFileRoute } from "@tanstack/react-router";
import { handleFirstUmRequest } from "@/auth/first-um.server";
import { authDeps } from "@/auth/get-auth.server";

export const Route = createFileRoute("/api/setup/first-um")({
	server: {
		handlers: {
			POST: ({ request }) => handleFirstUmRequest(request, authDeps()),
		},
	},
});
