import { createFileRoute, redirect } from "@tanstack/react-router";
import { homePath } from "@/auth/guards";
import { readSignedInVisitor } from "./-signed-in-visitor";

export const Route = createFileRoute("/signed-in")({
	beforeLoad: async () => {
		throw redirect({ to: homePath(await readSignedInVisitor()) });
	},
});
