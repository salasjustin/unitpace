import { beforeEach, expect, it, vi } from "vitest";
import { signUpFromLanding } from "./-join-actions";

// the network boundary: the typed better auth client posting to /api/auth/recruit/sign-up
const signUp = vi.hoisted(() => vi.fn());
vi.mock("@/auth/client", () => ({ authClient: { recruit: { signUp } } }));

const LINK = { token: "demo-join-link-71000001", via: "qr" } as const;
const TYPED = {
	name: "Jun Dela Pena",
	email: "jun@example.test",
	facebook: "fb.com/jun",
};

beforeEach(() => {
	signUp.mockResolvedValue({ data: { ok: true }, error: null });
});

it("posts what the visitor typed, attributed to the link they opened", async () => {
	await expect(signUpFromLanding(LINK, TYPED)).resolves.toEqual({ ok: true });

	expect(signUp).toHaveBeenCalledWith({
		...TYPED,
		link: "demo-join-link-71000001",
		via: "qr",
	});
});

it("sends the link's token whatever else the form hands over", async () => {
	await signUpFromLanding(LINK, {
		...TYPED,
		link: "demo-join-link-71000003",
	} as never);

	expect(signUp).toHaveBeenCalledWith(
		expect.objectContaining({ link: "demo-join-link-71000001" }),
	);
});

it("hands a refusal back as the reason the endpoint named", async () => {
	signUp.mockResolvedValueOnce({
		data: { ok: false, reason: "already_signed_up" },
		error: null,
	});

	await expect(signUpFromLanding(LINK, TYPED)).resolves.toEqual({
		ok: false,
		reason: "already_signed_up",
	});
});

it("answers a refused request, the rate limit's included, as unavailable", async () => {
	signUp.mockResolvedValueOnce({
		data: null,
		error: { status: 429, statusText: "Too Many Requests" },
	});

	await expect(signUpFromLanding(LINK, TYPED)).resolves.toEqual({
		ok: false,
		reason: "unavailable",
	});
});
