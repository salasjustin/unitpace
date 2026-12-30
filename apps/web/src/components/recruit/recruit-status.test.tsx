// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { RECRUITMENT_STEPS } from "@/activity/funnels";
import type { MyJourney } from "@/recruit/my-journey.server";
import {
	atExamFee,
	awaitingCoding,
	coded,
	codeTyped,
	examSittingScheduled,
} from "./fixtures";
import { groupExplanations, RecruitStatus } from "./recruit-status";

function show(journey: MyJourney, onSignOut = () => {}) {
	render(<RecruitStatus journey={journey} onSignOut={onSignOut} />);
}

/** a group's own entry in the list, found by its heading */
const group = (name: string | RegExp) => {
	const entry = screen.getByRole("heading", { level: 2, name }).closest("li");
	if (entry === null) throw new Error(`no list entry holds ${name}`);
	return entry;
};

/** an amount, a currency or a way to pay; none of them is the page's to say */
const MONEY_OR_CHANNEL =
	/₱|\d+\s*(php|pesos?)|gcash|maya|bpi|bdo|bank|transfer|via /i;

describe("RecruitStatus", () => {
	it("folds each done group to the day it was done", () => {
		show(atExamFee);
		expect(group("Application")).toHaveTextContent("done 6 Apr");
		expect(
			within(group("Application")).queryByRole("list"),
		).not.toBeInTheDocument();
	});

	it("opens the current group with its items, marking where they are", () => {
		show(atExamFee);
		const items = within(
			screen.getByRole("list", { name: "Exam" }),
		).getAllByRole("listitem");
		expect(items.map((item) => item.textContent)).toEqual([
			"Registration formDone 10 Apr",
			"Official receiptDone 11 Apr",
			"Exam feeDue",
			"Registered for the examNot yet",
			"Exam sittingNot yet",
		]);
		expect(items.filter((item) => item.hasAttribute("aria-current"))).toEqual([
			items[2],
		]);
		expect(items[2]).toHaveAttribute("aria-current", "step");
	});

	it("reads a scheduled item as its session's day and time, place and link", () => {
		show(
			examSittingScheduled({
				on: "2026-05-02",
				startsAt: "14:00",
				place: "Makati",
				meetingLink: "https://meet.example/abc",
			}),
		);
		const items = within(
			screen.getByRole("list", { name: "Exam" }),
		).getAllByRole("listitem");
		expect(items.map((item) => item.textContent)).toEqual([
			"Registration formDone 10 Apr",
			"Official receiptDone 11 Apr",
			"Exam feeDue",
			"Registered for the examNot yet",
			"Exam sittingOn Sat 2 May, 2:00 PMMakatihttps://meet.example/abc (opens in a new tab)",
		]);
		const link = within(items[4] as HTMLElement).getByRole("link", {
			name: "https://meet.example/abc (opens in a new tab)",
		});
		expect(link).toHaveAttribute("href", "https://meet.example/abc");
		expect(link).toHaveAttribute("target", "_blank");
	});

	it("reads a session with no time, place or link as its day alone", () => {
		show(
			examSittingScheduled({
				on: "2026-05-02",
				startsAt: null,
				place: null,
				meetingLink: null,
			}),
		);
		expect(screen.getByText("Exam sitting").closest("li")).toHaveTextContent(
			/^Exam sittingOn Sat 2 May$/,
		);
	});

	it("marks the scheduled exam sitting as current after registration", () => {
		const journey = examSittingScheduled({
			on: "2026-05-02",
			startsAt: "09:30",
			place: "Makati",
			meetingLink: null,
		});
		const exam = journey.groups.find((group) => group.id === "exam");
		if (exam?.state !== "current") throw new Error("expected the exam open");
		show({
			...journey,
			groups: journey.groups.map((group) =>
				group === exam
					? {
							...exam,
							done: 4,
							items: exam.items.map((item) =>
								item.name === "Exam sitting"
									? { ...item, state: "current" as const }
									: item.state === "done"
										? item
										: { ...item, state: "done" as const, doneOn: "2026-04-12" },
							),
						}
					: group,
			),
		});
		const list = within(screen.getByRole("list", { name: "Exam" }));
		const current = list.getByRole("listitem", { current: "step" });
		expect(within(current).getByText("Exam sitting")).toBeVisible();
		const when = within(current).getByText("Sat 2 May").parentElement;
		expect(when).toHaveTextContent(/^On Sat 2 May, 9:30 AM$/);
	});

	it("says of the session when and where and nothing more", () => {
		show(
			examSittingScheduled({
				on: "2026-05-02",
				startsAt: "14:00",
				place: "Makati",
				meetingLink: null,
			}),
		);
		// the one mention of any session on the page: no batch, no count, nobody else in it
		expect(screen.getAllByRole("time")).toHaveLength(1);
		expect(screen.getByText("Sat 2 May").parentElement).toHaveTextContent(
			/^On Sat 2 May, 2:00 PM$/,
		);
		expect(screen.getByText("Makati")).toBeInTheDocument();
	});

	it("names how a done career preview was reached, and its day", () => {
		show(atExamFee);
		const heading = screen.getByRole("heading", {
			level: 2,
			name: "Career preview session",
		});
		// the way and the day are elements of their own: no dot, no comma between them
		expect(within(heading).getByText("session")).toBeVisible();
		expect(group(/^Career preview/)).not.toHaveTextContent(/[·,]/);
		expect(group(/^Career preview/)).toHaveTextContent(/done 28 Mar$/);
	});

	it("reads a table top the same way", () => {
		show({
			...atExamFee,
			groups: atExamFee.groups.map((group) =>
				group.id === "career-preview" && group.state === "done"
					? { ...group, via: "table-top" as const, doneOn: "2026-10-03" }
					: group,
			),
		});
		screen.getByRole("heading", {
			level: 2,
			name: "Career preview table top",
		});
		expect(group(/^Career preview/)).toHaveTextContent(/done 3 Oct$/);
	});

	it("names a career preview with no way recorded by its name, its day beside it", () => {
		show({
			...atExamFee,
			groups: atExamFee.groups.map((group) =>
				group.id === "career-preview" && group.state === "done"
					? { ...group, via: undefined, doneOn: "2026-09-26" }
					: group,
			),
		});
		screen.getByRole("heading", { level: 2, name: "Career preview" });
		expect(group(/^Career preview/)).toHaveTextContent(/done 26 Sep$/);
	});

	it("names the exam route in the open exam group's heading", () => {
		show(atExamFee);
		screen.getByRole("heading", {
			level: 2,
			name: "Exam, IIAP Online Traditional",
		});
	});

	it("leaves the route out of the heading until one is named", () => {
		show({ ...atExamFee, examRoute: null });
		screen.getByRole("heading", { level: 2, name: "Exam" });
	});

	it("lists the groups ahead with how many of their items are done", () => {
		show(atExamFee);
		expect(group("MTM debriefing")).toHaveTextContent("0 of 2");
		expect(group("BTC")).toHaveTextContent("0 of 1");
	});

	it("says more steps follow only when groups lie past the last shown", () => {
		show(atExamFee);
		screen.getByText(
			"More steps follow. Each one shows here as you get close.",
		);
	});

	it("draws no more line when every group is shown", () => {
		show(codeTyped);
		expect(screen.queryByText(/More steps follow/)).not.toBeInTheDocument();
	});

	it.each([
		["at the exam fee", atExamFee],
		["awaiting coding", awaitingCoding],
		["with a code typed", codeTyped],
		["coded", coded],
	])("names no amount and no way to pay, %s", (_, journey) => {
		show(journey);
		expect(document.body.textContent).not.toMatch(MONEY_OR_CHANNEL);
	});

	it("reads the coding pair as coming from Pru Life UK until each is done", () => {
		show(awaitingCoding);
		const items = within(
			screen.getByRole("list", { name: "Coding" }),
		).getAllByRole("listitem");
		expect(items.map((item) => item.textContent)).toEqual([
			"Date codedFrom Pru Life UK",
			"Agent codeFrom Pru Life UK",
		]);
	});

	it("shows the agent code itself once it is done", () => {
		show(codeTyped);
		const items = within(
			screen.getByRole("list", { name: "Coding" }),
		).getAllByRole("listitem");
		expect(items.map((item) => item.textContent)).toEqual([
			"Date codedFrom Pru Life UK",
			"Agent code70123456",
		]);
	});

	it("folds a finished journey to the day coded", () => {
		show(coded);
		expect(group("Coding")).toHaveTextContent("coded 3 Jun");
		expect(screen.queryByRole("list", { name: "Coding" })).toBeNull();
	});

	it("holds a plain line for every group", () => {
		expect(Object.keys(groupExplanations).sort()).toEqual(
			RECRUITMENT_STEPS.map((step) => step.id).sort(),
		);
		show(coded);
		for (const step of RECRUITMENT_STEPS) {
			expect(group(new RegExp(`^${step.name}`))).toHaveTextContent(
				groupExplanations[step.id],
			);
		}
	});

	it("explains the group that is open", () => {
		show(atExamFee);
		expect(group(/^Exam/)).toHaveTextContent(groupExplanations.exam);
	});

	it("signs out", async () => {
		const user = userEvent.setup();
		const onSignOut = vi.fn();
		show(atExamFee, onSignOut);
		await user.click(screen.getByRole("button", { name: "Sign out" }));
		expect(onSignOut).toHaveBeenCalledOnce();
	});
});
