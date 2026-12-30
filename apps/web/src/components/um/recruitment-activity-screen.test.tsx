// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
	RecruitmentActivityScreen,
	type RecruitmentActivityScreenProps,
} from "./recruitment-activity-screen";

type Recruitment = RecruitmentActivityScreenProps["recruitment"];

/** the recruitment funnel's month, which the section tests read closely */
const recruitment: Recruitment["recruitment"] = {
	month: "2026-09",
	groups: [
		{ id: "career-preview", name: "Career preview", count: 6, ofBefore: null },
		{ id: "application", name: "Application", count: 3, ofBefore: 50 },
		{ id: "exam", name: "Exam", count: 2, ofBefore: (2 / 3) * 100 },
		{ id: "mtm-debriefing", name: "MTM debriefing", count: 2, ofBefore: 100 },
		{ id: "btc", name: "BTC", count: 1, ofBefore: 50 },
		{ id: "licensing", name: "Licensing", count: 1, ofBefore: 100 },
		{ id: "rop-1", name: "ROP 1", count: 1, ofBefore: 100 },
		{ id: "coding", name: "Coding", count: 0, ofBefore: 0 },
	],
	items: [{ itemId: "exam-fee", name: "Exam fee", count: 4 }],
	tinAndSss: 3,
};

function mount(over: Partial<RecruitmentActivityScreenProps> = {}) {
	const props: RecruitmentActivityScreenProps = {
		recruitment: { date: "2026-09-16", recruitment },
		onRecruitMonth: vi.fn(),
		...over,
	};
	render(<RecruitmentActivityScreen {...props} />);
	return props;
}

const inFunnel = () =>
	within(screen.getByRole("region", { name: "Recruitment funnel" }));

describe("RecruitmentActivityScreen", () => {
	it("draws no page heading of its own, which the Activities layout owns", () => {
		mount();
		expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
	});

	it("draws the read's eight groups over its month, counts only", () => {
		mount();
		expect(
			inFunnel()
				.getAllByRole("listitem")
				.map((row) => row.textContent),
		).toEqual([
			"Career preview6by session or table top",
			"Application350% of the stage before",
			"Exam267% of the stage before",
			"MTM debriefing2100% of the stage before",
			"BTC150% of the stage before",
			"Licensing1100% of the stage before",
			"ROP 11100% of the stage before",
			"Coding00% of the stage before",
		]);
		// the analytics lines ride the read beside the eight, and none of them is drawn
		expect(screen.queryByText(/Exam fee|TIN/)).toBeNull();
	});

	it("holds the month at today's, and steps back through the callback", async () => {
		const user = userEvent.setup();
		const { onRecruitMonth } = mount();
		const funnel = inFunnel();

		expect(funnel.getByText("September 2026")).toBeVisible();
		expect(funnel.getByRole("button", { name: "Next month" })).toBeDisabled();
		await user.click(funnel.getByRole("button", { name: "Previous month" }));

		expect(onRecruitMonth).toHaveBeenCalledWith("2026-08");
	});
});

describe("RecruitmentActivityScreen, the agent filter", () => {
	it("hands a passed filter to the funnel's header row, beside the month control", () => {
		mount({ filter: <button type="button">Agent filter</button> });
		const slot = inFunnel().getByRole("button", {
			name: "Agent filter",
		}).parentElement;
		expect(slot?.nextElementSibling).toContainElement(
			inFunnel().getByRole("button", { name: "Previous month" }),
		);
	});
});
