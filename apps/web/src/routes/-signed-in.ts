/** the press an expired session leaves pending, the screen being on its way to sign-in */
const NAVIGATING = new Promise<never>(() => {});

/**
 * a `useServerFn` call's answer, for a caller that reads a field off it. an expired session is
 * answered with the sign-in navigation and resolves `undefined` — the type does not say so — and
 * reading `ok` off that throws over a screen already leaving. the press is left pending instead:
 * it claims no outcome, where a fabricated one would word a success or a refusal nobody earned.
 * only for endpoints that always answer with a value; a void one would never settle
 */
export async function whileSignedIn<T>(call: Promise<T>): Promise<T> {
	const answer = await call;
	return answer === undefined ? NAVIGATING : answer;
}
