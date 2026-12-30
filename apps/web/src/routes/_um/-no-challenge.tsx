import { Link } from "@tanstack/react-router";

/** an address no challenge holds: a mistyped link, or one deleted since */
export function NoChallenge() {
	return (
		<section className="flex flex-col gap-4">
			<h1 className="font-display text-h2">No challenge here</h1>
			<Link className="text-ui underline" to="/challenges">
				Back to Challenges
			</Link>
		</section>
	);
}
