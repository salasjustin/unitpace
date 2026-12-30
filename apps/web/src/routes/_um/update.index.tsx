import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_um/update/")({
	beforeLoad: () => {
		throw redirect({ to: "/update/reports", replace: true });
	},
});
