import { beforeEach, expect, it, vi } from "vitest";
import { Route } from "./join.$token";

// the endpoint resolves the DB binding, which `cloudflare:workers` refuses to give a test
const getInvitation = vi.hoisted(() => vi.fn());
vi.mock("@/recruit/recruit.functions", () => ({ getInvitation }));

const TOKEN = "q7Vd3kXw9fT2mLpA0bZrYs";

beforeEach(() => {
	getInvitation.mockReset().mockResolvedValue({
		inviterName: "Divina Grace Espino",
		unitName: "North Unit",
	});
});

const loader = (token: string) => {
	const { loader } = Route.options;
	if (typeof loader !== "function") throw new Error("expected a loader fn");
	return loader({ params: { token } } as never);
};

it("reads the invitation the link's token names", async () => {
	await expect(loader(TOKEN)).resolves.toEqual({
		inviterName: "Divina Grace Espino",
		unitName: "North Unit",
	});

	expect(getInvitation).toHaveBeenCalledWith({ data: { token: TOKEN } });
});

it("answers a token no open seat holds with a not found, not a form", async () => {
	getInvitation.mockResolvedValueOnce(null);

	await expect(loader(TOKEN)).rejects.toMatchObject({ isNotFound: true });
});

it("answers an agent code in the token's place with the same not found, without asking", async () => {
	await expect(loader("71000001")).rejects.toMatchObject({ isNotFound: true });

	expect(getInvitation).not.toHaveBeenCalled();
});
