// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { Promotion } from "@/carrier/promotion.server";
import { PromotionCards, PromotionRail } from "./promotion-cards";

vi.mock("@tanstack/react-router", () => ({
	Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
		<a href={to} {...props}>
			{children}
		</a>
	),
}));

const PROMOTION: Promotion = {
	agentCode: "0012345",
	window: { start: "2025-10-01", end: "2026-09-16" },
	subteamProduction: { value: 2_140_000, gate: 2_000_000, met: true },
	personalProduction: { value: 612_000, gate: 750_000, met: false },
	activeAgents: { value: 2.75, gate: 3, met: false },
	persistency: { rate: 84, month: "2026-08", gate: 80, met: true },
	met: 2,
	coveredFrom: "2025-09",
};

function mount(over: Partial<Promotion> = {}) {
	render(<PromotionCards promotion={{ ...PROMOTION, ...over }} />);
}

/** one gate's whole bar: the label's row, the track beneath it and the fill inside */
const barOf = (label: string) => {
	const bar = screen
		.getByText(label)
		.closest("div")
		?.parentElement?.querySelector("[data-slot=progress]");
	if (!bar) throw new Error(`no bar under ${label}`);
	return bar;
};

/** how far the fill runs, which the indicator carries as the transform off its own right edge */
const fillOf = (label: string) =>
	barOf(label)
		.querySelector("[data-slot=progress-indicator]")
		?.getAttribute("style") ?? "";

describe("PromotionCards", () => {
	it("prints each gate's figure alone, with no gate beside it", () => {
		mount();
		expect(screen.getByText("₱2,140,000")).toBeInTheDocument();
		expect(screen.getByText("₱612,000")).toBeInTheDocument();
		expect(screen.getByText("2.75")).toBeInTheDocument();
		expect(screen.getByText("84%")).toBeInTheDocument();
		for (const gate of screen.getAllByText(/^of /))
			expect(gate).toHaveClass("sr-only");
	});

	it("tells a screen reader each figure's gate, and which are not met", () => {
		mount();
		expect(screen.getByText("₱2,140,000")).toHaveTextContent(
			/^₱2,140,000 of ₱2,000,000$/,
		);
		expect(screen.getByText("₱612,000")).toHaveTextContent(
			/^₱612,000 of ₱750,000, not met$/,
		);
		expect(screen.getByText("2.75")).toHaveTextContent(/^2\.75 of 3, not met$/);
		expect(screen.getByText("84%")).toHaveTextContent(/^84% of 80%$/);
	});

	it("colours a met gate and leaves an unmet one neutral", () => {
		mount();
		expect(screen.getByText("₱2,140,000")).toHaveClass("text-met");
		expect(screen.getByText("₱612,000")).not.toHaveClass("text-met");
		expect(barOf("Subteam production")).toHaveClass(
			"[&>[data-slot=progress-indicator]]:bg-met",
		);
		expect(barOf("Personal production")).not.toHaveClass(
			"[&>[data-slot=progress-indicator]]:bg-met",
		);
	});

	it("fills the track at the gate and never past it", () => {
		mount({
			subteamProduction: { value: 5_000_000, gate: 2_000_000, met: true },
		});
		// two and a half times the gate is a full track, not a bar running out of its own card
		expect(fillOf("Subteam production")).toContain("translateX(-0%)");
		// 612,000 of 750,000 is 81.6%, and the fill runs that far and no further
		expect(fillOf("Personal production")).toMatch(/translateX\(-18\.4/);
	});

	it("reads an agent pru has said nothing about as not entered, and not as met", () => {
		mount({
			persistency: { rate: null, month: null, gate: 80, met: false },
			met: 1,
		});
		expect(screen.getByText("Not entered")).toBeInTheDocument();
		// no rate at all is neither nought percent nor a rate of its own (spec/metrics.md §2)
		expect(screen.queryByText(/^\d+%$/)).toBeNull();
		expect(screen.getByText("From Pru")).toBeInTheDocument();
		expect(screen.getByText("Last 12 months")).toBeInTheDocument();
		expect(screen.getByText("1 of 4 met")).toBeInTheDocument();
		expect(fillOf("Personal persistency")).toContain("translateX(-100%)");
		expect(barOf("Personal persistency")).not.toHaveClass(
			"[&>[data-slot=progress-indicator]]:bg-met",
		);
	});

	it("says whose production the subteam gate counts", () => {
		mount();
		expect(screen.getByText("Own plus full downline")).toBeInTheDocument();
	});

	it("says met on a met card, and nothing in words on an unmet one", () => {
		mount();
		expect(screen.getAllByText("Met")).toHaveLength(2);
		for (const unmet of screen.getAllByText(/not met/i))
			expect(unmet).toHaveClass("sr-only");
		expect(screen.getAllByText("Met")[0]).toHaveClass("text-met");
	});

	it("names the month an entered rate was typed for", () => {
		mount();
		expect(screen.getByText("From Pru, August 2026")).toBeInTheDocument();
	});

	it("carries the read's own count of met gates", () => {
		mount({ met: 4 });
		expect(screen.getByText("Last 12 months")).toBeInTheDocument();
		expect(screen.getByText("4 of 4 met")).toBeInTheDocument();
	});

	it("says so where the imports do not reach the whole window", () => {
		mount({ coveredFrom: "2026-01" });
		expect(screen.getByText("Since January")).toBeInTheDocument();
		expect(screen.getByText("2 of 4 met")).toBeInTheDocument();
	});

	it("leaves the line on whose decision it is to the screen", () => {
		mount({ met: 4 });
		expect(document.body).not.toHaveTextContent("Pru's decision");
	});
});

describe("PromotionRail", () => {
	function mountRail(leadsTeam = false, over: Partial<Promotion> = {}) {
		render(
			<PromotionRail
				leadsTeam={leadsTeam}
				promotion={{ ...PROMOTION, ...over }}
			/>,
		);
	}
	const rows = () =>
		within(screen.getByRole("region", { name: "Promotion" })).getAllByRole(
			"listitem",
		);

	it("reads one compact row per gate, under the window it covers", () => {
		mountRail();
		expect(
			rows().map((row) => row.firstChild?.firstChild?.textContent),
		).toEqual([
			"Subteam production",
			"Personal production",
			"Avg monthly active agents",
			"Personal persistency",
		]);
		expect(screen.getByText("Last 12 months")).toBeInTheDocument();
	});

	it("counts no met gates and names no downline", () => {
		mountRail();
		expect(screen.queryByText(/of 4 met/)).toBeNull();
		expect(screen.queryByText(/Own plus full downline/)).toBeNull();
	});

	it("keeps a met gate green with its pill, and tells a screen reader the rest are not met", () => {
		mountRail();
		expect(screen.getByText("₱2,140,000")).toHaveClass("text-met");
		expect(screen.getByText("₱612,000")).toHaveTextContent(
			/^₱612,000 of ₱750,000, not met$/,
		);
		expect(screen.getAllByText("Met")).toHaveLength(2);
	});

	it("says persistency comes from Pru", () => {
		mountRail(false, {
			persistency: { rate: null, month: null, gate: 80, met: false },
		});
		expect(screen.getByText("Not entered")).toBeInTheDocument();
		expect(screen.getByText("From Pru")).toBeInTheDocument();
	});

	it("opens My team from Subteam production for an agent who leads one", () => {
		mountRail(true);
		expect(
			screen.getByRole("link", { name: "Subteam production" }),
		).toHaveAttribute("href", "/agent/my-team");
	});

	it("keeps Subteam production plain text for an agent who leads nobody", () => {
		mountRail(false);
		expect(screen.queryByRole("link")).toBeNull();
		expect(screen.getByText("Subteam production")).toBeInTheDocument();
	});

	it("names the window a partial import really covers", () => {
		mountRail(false, { coveredFrom: "2026-01" });
		expect(screen.getByText("Since January")).toBeInTheDocument();
	});
});
