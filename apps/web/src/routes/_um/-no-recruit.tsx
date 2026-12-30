import { Link } from "@tanstack/react-router";

/** an address no recruit holds: a mistyped or stale link */
export function NoRecruit() {
	return (
		<section className="flex flex-col gap-4">
			<h1 className="font-display text-h2">No recruit here</h1>
			<Link className="text-ui underline" to="/recruitment">
				Back to Recruitment
			</Link>
		</section>
	);
}
