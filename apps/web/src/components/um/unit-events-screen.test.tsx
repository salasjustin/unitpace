// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
	UnitEventRemoveResult,
	UnitEventResult,
} from "@/activity/unit-event.server";
import {
	UnitEventsScreen,
	type UnitEventsScreenProps,
} from "./unit-events-screen";

const TODAY = "2026-09-16";

const unitEvents: UnitEventsScreenProps["unitEvents"] = {
	date: TODAY,
	unitActivities: [
		{
			id: "productivity",
			name: "Productivity",
			activities: [
				{
					id: "unit-gc",
					name: "Unit GC",
					recordedBy: "unit",
					defaultPoints: null,
					axes: [
						{
							axis: null,
							variants: [
								{
									id: "unit-gc-morning-huddle",
									name: "morning huddle",
									defaultPoints: null,
								},
							],
						},
					],
				},
			],
		},
	],
	attendees: [
		{ agentCode: "70100100", name: "Josefa Ramos" },
		{ agentCode: "70106921", name: "Mia Tan" },
	],
	unitEvents: [],
};

function mount(over: Partial<UnitEventsScreenProps> = {}) {
	const props: UnitEventsScreenProps = {
		unitEvents,
		onLog: vi.fn(
			async (): Promise<UnitEventResult> => ({ ok: true, activities: [] }),
		),
		onUntick: vi.fn(async (): Promise<UnitEventRemoveResult> => ({ ok: true })),
		onRemoveEvent: vi.fn(
			async (): Promise<UnitEventRemoveResult> => ({ ok: true }),
		),
		...over,
	};
	const user = userEvent.setup();
	render(<UnitEventsScreen {...props} />);
	return { user, ...props };
}

describe("UnitEventsScreen", () => {
	it("draws the unit events section and no page heading of its own", () => {
		mount();
		expect(screen.getByRole("region", { name: "Unit events" })).toBeVisible();
		expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
	});

	it("opens the log sheet and hands the saved event to onLog, dated today", async () => {
		const { user, onLog } = mount();
		await user.click(
			screen.getByRole("button", { name: "Log a unit activity" }),
		);
		await user.click(screen.getByRole("combobox", { name: /^Activity/ }));
		await user.click(await screen.findByRole("option", { name: "Unit GC" }));
		await user.click(screen.getByRole("radio", { name: "morning huddle" }));
		await user.click(screen.getByRole("checkbox", { name: "Mia Tan" }));
		await user.click(screen.getByRole("button", { name: "Save Unit GC" }));

		expect(onLog).toHaveBeenCalledExactlyOnceWith({
			date: TODAY,
			activityTypeId: "unit-gc",
			variantIds: ["unit-gc-morning-huddle"],
			attendees: [{ agentCode: "70106921", variantIds: [] }],
		});
	});
});

describe("UnitEventsScreen, the agent filter", () => {
	it("hands a passed filter to the section's header row, beside the Log press", () => {
		mount({ filter: <button type="button">Agent filter</button> });
		const slot = screen.getByRole("button", {
			name: "Agent filter",
		}).parentElement;
		expect(slot?.nextElementSibling).toContainElement(
			screen.getByRole("button", { name: "Log a unit activity" }),
		);
	});
});
