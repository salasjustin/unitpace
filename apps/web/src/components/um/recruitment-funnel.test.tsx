// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { RecruitmentFunnelGroup } from "@/recruit/recruitment-funnel.server";
import {
	RecruitmentFunnelSection,
	type RecruitmentFunnelSectionProps,
} from "./recruitment-funnel";

/** the board's month: each group against the one before it */
const groups: RecruitmentFunnelGroup[] = [
	{ id: "career-preview", name: "Career preview", count: 64, ofBefore: null },
	{ id: "application", name: "Application", count: 41, ofBefore: 64.0625 },
	{ id: "exam", name: "Exam", count: 22, ofBefore: (22 / 41) * 100 },
	{ id: "mtm-debriefing", name: "MTM debriefing", count: 14, ofBefore: 63.6 },
	{ id: "btc", name: "BTC", count: 12, ofBefore: (12 / 14) * 100 },
	{ id: "licensing", name: "Licensing", count: 10, ofBefore: (10 / 12) * 100 },
	{ id: "rop-1", name: "ROP 1", count: 9, ofBefore: 90 },
	{ id: "coding", name: "Coding", count: 5, ofBefore: (5 / 9) * 100 },
];

/** a month nobody moved in: the read's eight, every count nought and every hop unread */
const nobody = groups.map((group) => ({ ...group, count: 0, ofBefore: null }));

function mount(over: Partial<RecruitmentFunnelSectionProps> = {}) {
	const props: RecruitmentFunnelSectionProps = {
		groups,
		month: "2026-08",
		currentMonth: "2026-09",
		onMonth: vi.fn(),
		...over,
	};
	render(<RecruitmentFunnelSection {...props} />);
	return props;
}

const section = () =>
	screen.getByRole("region", { name: "Recruitment funnel" });
const rows = () => within(section()).getAllByRole("listitem");

describe("RecruitmentFunnelSection", () => {
	it("draws the eight groups in the funnel's order, each with its count and note", () => {
		mount();

		expect(rows().map((row) => row.textContent)).toEqual([
			"Career preview64by session or table top",
			"Application4164% of the stage before",
			"Exam2254% of the stage before",
			"MTM debriefing1464% of the stage before",
			"BTC1286% of the stage before",
			"Licensing1083% of the stage before",
			"ROP 1990% of the stage before",
			"Coding556% of the stage before",
		]);
	});

	it("draws each bar against the largest count, coding's in the met colour alone", () => {
		mount();

		const bars = rows().map((row) => row.querySelector("[data-slot=progress]"));
		expect(bars.map((bar) => bar?.getAttribute("aria-hidden"))).toEqual(
			Array(8).fill("true"),
		);
		const fills = bars.map((bar) =>
			bar?.querySelector<HTMLElement>("[data-slot=progress-indicator]"),
		);
		expect(fills[0]?.style.transform).toBe("translateX(-0%)");
		// 5 of 64
		expect(fills[7]?.style.transform).toBe(`translateX(-${100 - 7.8125}%)`);
		expect(
			bars.map((bar) =>
				bar?.classList.contains("[&>[data-slot=progress-indicator]]:bg-met"),
			),
		).toEqual([false, false, false, false, false, false, false, true]);
	});

	it("prints no share off a group before that counted nothing", () => {
		mount({
			groups: groups.map((group) =>
				group.id === "exam" ? { ...group, ofBefore: null } : group,
			),
		});

		const exam = rows()[2];
		expect(exam).toHaveTextContent(/^Exam22$/);
		expect(within(section()).queryByText(/^0% of/)).not.toBeInTheDocument();
	});

	it("heads the month it counts, and steps a month either way", async () => {
		const user = userEvent.setup();
		const { onMonth } = mount({ month: "2026-01" });

		expect(within(section()).getByText("January 2026")).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Previous month" }));
		await user.click(screen.getByRole("button", { name: "Next month" }));

		expect(onMonth).toHaveBeenNthCalledWith(1, "2025-12");
		expect(onMonth).toHaveBeenNthCalledWith(2, "2026-02");
	});

	it("goes no further than the current month", async () => {
		const user = userEvent.setup();
		const { onMonth } = mount({ month: "2026-09" });

		const next = screen.getByRole("button", { name: "Next month" });
		expect(next).toBeDisabled();
		await user.click(next);

		expect(onMonth).not.toHaveBeenCalled();
	});

	it("hands focus to the previous press as it steps onto the current month, which shuts the next one", async () => {
		const user = userEvent.setup();
		const { onMonth } = mount({ month: "2026-08" });

		await user.click(screen.getByRole("button", { name: "Next month" }));

		expect(onMonth).toHaveBeenCalledWith("2026-09");
		expect(
			screen.getByRole("button", { name: "Previous month" }),
		).toHaveFocus();
	});

	it("keeps the eight on a month nobody moved, with empty bars and a quiet line", () => {
		mount({ groups: nobody });

		expect(rows().map((row) => row.textContent)).toEqual([
			"Career preview0by session or table top",
			"Application0",
			"Exam0",
			"MTM debriefing0",
			"BTC0",
			"Licensing0",
			"ROP 10",
			"Coding0",
		]);
		for (const row of rows()) {
			expect(
				row.querySelector<HTMLElement>("[data-slot=progress-indicator]")?.style
					.transform,
			).toBe("translateX(-100%)");
		}
		expect(
			within(section()).getByText("No recruits moved this month."),
		).toBeInTheDocument();
	});

	it("says nothing of an empty month where anyone moved", () => {
		mount();

		expect(
			within(section()).queryByText("No recruits moved this month."),
		).not.toBeInTheDocument();
	});
});

const filterSlot = () =>
	screen.getByRole("button", { name: "Agent filter" }).parentElement;

describe("RecruitmentFunnelSection, the agent filter", () => {
	const monthControl = () =>
		screen.getByRole("button", { name: "Previous month" }).parentElement;

	it("draws a passed filter in the header row, just ahead of the month control", () => {
		mount({ filter: <button type="button">Agent filter</button> });
		expect(filterSlot()?.nextElementSibling).toBe(monthControl());
	});

	it("leaves the month control beside the heading when none is passed", () => {
		mount();
		expect(monthControl()?.parentElement).toContainElement(
			screen.getByRole("heading", { name: "Recruitment funnel" }),
		);
	});
});
