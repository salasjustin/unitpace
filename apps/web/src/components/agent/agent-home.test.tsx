// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type {
	CatalogueCategory,
	Occupation,
} from "@/activity/catalogue.server";
import type { ApproachDay } from "@/agent/agent-reads.server";
import { AgentHome } from "./agent-home";
import { shortDateLineLabel } from "./format";

const TODAY: ApproachDay = {
	date: "2026-09-16",
	approaches: { plain: 4, sell: 2, hire: 1, invite: 0 },
};

/** what *Log activity* offers; the sheet's own list is covered in log-activity-sheet.test.tsx */
const LOGGABLE: CatalogueCategory[] = [
	{
		id: "productivity",
		name: "Productivity",
		activities: [
			{
				id: "client-servicing",
				name: "Client servicing",
				recordedBy: "agent",
				defaultPoints: null,
				axes: [],
			},
		],
	},
];

/** what *Schedule an appointment* offers; the sheet's own picker is covered with the sheet */
const OCCUPATIONS: Occupation[] = [{ id: "doctor", name: "Doctor" }];

const heading = (name: string) => screen.queryByRole("heading", { name });
const region = (name: string) => screen.queryByRole("region", { name });

function mount(today: ApproachDay | null = TODAY) {
	render(
		<AgentHome
			helpers={[]}
			loggable={LOGGABLE}
			onAdjust={vi.fn(async () => {})}
			onLog={vi.fn(async () => ({ ok: true }) as const)}
			onSchedule={vi.fn(async () => ({ ok: true }) as const)}
			occupations={OCCUPATIONS}
			today={today}
		/>,
	);
}

it("heads the screen with the day alone, no month figure beside it", () => {
	mount();
	expect(heading("Home")).toBeInTheDocument();
	const dateLine = screen.getByText("Wednesday, 16 September").closest("p");
	// the phone's short label and the wide one, and nothing after them
	expect(dateLine?.textContent).toBe(
		`${shortDateLineLabel(TODAY.date)}Wednesday, 16 September`,
	);
	// the counter is the first of Home's four things, and nothing stands between
	expect(dateLine?.nextElementSibling).toHaveAccessibleName("Approaches");
	expect(screen.queryByText(/points|pts/)).toBeNull();
});

it("draws none of the cards Home no longer carries", () => {
	mount();
	for (const gone of [
		"Month funnel",
		"This week's activity",
		"Your month",
		"Activity breakdown",
		"Where you rank",
	])
		expect(heading(gone)).toBeNull();
	// the tiles and the points card went with the daily counts, and the funnel warning with them
	expect(region("Today's counts")).toBeNull();
	expect(region("Today's points")).toBeNull();
	expect(screen.queryByRole("group", { name: "Closed" })).toBeNull();
	expect(screen.queryByRole("button", { name: /One more/ })).toBeNull();
});

it("counts nothing on a seat with no agent code", () => {
	mount(null);
	expect(
		screen.getByText("There's nothing to count on this seat."),
	).toBeInTheDocument();
});

it("carries no production and no promotion: they live on Production", () => {
	mount();
	for (const gone of ["Production", "Promotion", "Leaderboard"])
		expect(heading(gone)).toBeNull();
	expect(screen.queryByText(/₱/)).toBeNull();
});

// the agent's recruits are a screen in the nav, so Home carries no way to them
it("carries no recruits card", () => {
	mount();
	expect(screen.queryByRole("link")).toBeNull();
	expect(screen.queryByText(/recruit/i)).toBeNull();
});
