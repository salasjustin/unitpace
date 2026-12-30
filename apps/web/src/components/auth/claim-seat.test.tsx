// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ClaimSeat } from "./claim-seat";

const seat = {
	name: "Divina Grace Espino",
	email: "despino@example.com",
	agentCode: "70105843",
};

describe("ClaimSeat", () => {
	it("spends the link once however many taps land while it is in flight", async () => {
		const user = userEvent.setup();
		let finish = () => {};
		const onClaim = vi.fn(
			() => new Promise<void>((resolve) => (finish = resolve)),
		);
		render(
			<ClaimSeat
				seat={seat}
				unitName="North Unit"
				providers={{ google: true }}
				error={null}
				onClaim={onClaim}
			/>,
		);
		await user.click(
			screen.getByRole("button", { name: "Continue with Google" }),
		);
		expect(
			screen.getByRole("button", { name: "Opening Google…" }),
		).toHaveAttribute("aria-disabled", "true");
		const email = screen.getByRole("button", { name: "Continue with email" });
		expect(email).toHaveAttribute("aria-disabled", "true");
		await user.click(email);
		expect(onClaim).toHaveBeenCalledTimes(1);
		expect(onClaim).toHaveBeenCalledWith("google");
		finish();
		expect(
			await screen.findByRole("button", { name: "Continue with Google" }),
		).not.toHaveAttribute("aria-disabled", "true");
	});

	it("hides providers that aren't configured", () => {
		render(
			<ClaimSeat
				seat={{ ...seat, agentCode: null }}
				unitName="North Unit"
				providers={{ google: false }}
				error={null}
				onClaim={vi.fn(async () => {})}
			/>,
		);
		expect(screen.getAllByRole("button")).toHaveLength(1);
		expect(screen.queryByText("What you can see")).not.toBeInTheDocument();
	});
});
