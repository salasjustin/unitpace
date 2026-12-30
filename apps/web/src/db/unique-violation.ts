// d1 reports the constraint in the message, and drizzle rethrows carrying the original as the cause
export function isUniqueViolation(error: unknown): boolean {
	const text = [error, error instanceof Error ? error.cause : null]
		.map((e) => (e instanceof Error ? e.message : ""))
		.join(" ");
	return text.includes("UNIQUE constraint failed");
}
