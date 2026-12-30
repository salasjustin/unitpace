// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
	HistoryEvent,
	HistoryEventDay,
} from "@/activity/activity-history.server";
import type { CatalogueCategory } from "@/activity/catalogue.server";
import type { RunningChallenge } from "@/challenge/running-challenges.server";
import { ActivityHistory, type ActivityHistoryProps } from "./activity-history";
import type {
	CorrectEventOutcome,
	RemoveEventOutcome,
} from "./history-refusals";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const TODAY = "2026-09-24";

const LOGGABLE: CatalogueCategory[] = [
	{
		id: "advertisement",
		name: "Advertisement",
		activities: [
			{
				id: "post",
				name: "Post",
				recordedBy: "agent",
				defaultPoints: null,
				axes: [
					{
						axis: "where",
						variants: [
							{ id: "fb-wall", name: "FB wall", defaultPoints: null },
							{ id: "fb-story", name: "FB story", defaultPoints: null },
						],
					},
				],
			},
		],
	},
];

const event = (over: Partial<HistoryEvent>): HistoryEvent => ({
	activityIds: ["a1"],
	time: "17:40",
	what: {
		funnelStep: "approached",
		purpose: null,
		clientAlias: null,
		clientId: null,
	},
	cause: { by: "agent" },
	helper: null,
	correctable: false,
	removable: false,
	...over,
});

/** twelve taps on one day, which the read hands over as one line carrying every id */
const FOLDED = event({
	activityIds: Array.from({ length: 12 }, (_, at) => `tap-${at}`),
	time: "17:40",
	correctable: false,
	removable: true,
});

/** the agent's own post, the one line on the page a correction can restate */
const OWN_POST = event({
	activityIds: ["post-1"],
	time: "11:30",
	what: {
		activityTypeId: "post",
		activityName: "Post",
		variantNames: ["FB wall"],
	},
	correctable: true,
	removable: true,
});

/** a colleague tagged the agent: read from the helper's side, and theirs to neither fix nor drop */
const BORROWED = event({
	activityIds: ["helped-1"],
	time: "08:40",
	what: {
		funnelStep: "presented",
		purpose: null,
		clientAlias: null,
		clientId: null,
	},
	cause: { by: "helper", agentCode: "70100100", name: "Renato" },
});

/** the unit ticked the agent in: on their day, and beyond their reach */
const UNIT = event({
	activityIds: ["huddle-1"],
	time: "08:30",
	what: {
		activityTypeId: "huddle",
		activityName: "Morning huddle",
		variantNames: [],
	},
	cause: { by: "unit" },
});

const DAYS: HistoryEventDay[] = [
	{ date: "2026-09-23", events: [FOLDED, OWN_POST, BORROWED, UNIT] },
	{
		date: "2026-09-22",
		events: [
			event({
				activityIds: ["pres-1"],
				time: "14:00",
				what: {
					funnelStep: "presented",
					purpose: null,
					clientAlias: "Tito Rey",
					clientId: "client-1",
				},
				cause: { by: "client_move" },
				helper: { agentCode: "70106412", name: "Katrina" },
			}),
		],
	},
];

const ok: CorrectEventOutcome = {
	ok: true,
	activity: {
		id: "post-1",
		date: "2026-09-23",
		funnelStep: null,
		purpose: null,
		activityTypeId: "post",
		recordedBy: "agent",
		variantIds: ["fb-story"],
		clientId: null,
		helpedBy: null,
		helperCredit: false,
	},
};

const VIEWER = "70180023";

function mount({
	challenges = [],
	days = DAYS,
	hasEarlier = false,
	onCorrect = vi.fn(async (): Promise<CorrectEventOutcome> => ok),
	onRemove = vi.fn(async (): Promise<RemoveEventOutcome> => ({ ok: true })),
	onShowEarlier = vi.fn(async () => {}),
	clientLink,
}: {
	challenges?: RunningChallenge[];
	days?: HistoryEventDay[] | null;
	hasEarlier?: boolean;
	onCorrect?: (...args: never[]) => Promise<CorrectEventOutcome>;
	onRemove?: (...args: never[]) => Promise<RemoveEventOutcome>;
	onShowEarlier?: () => Promise<void>;
	clientLink?: ActivityHistoryProps["clientLink"];
} = {}) {
	render(
		<ActivityHistory
			agentCode={days === null ? null : VIEWER}
			challengeLink={(challenge, props) => (
				<a href={`/agent/challenges/${challenge.id}`} {...props} />
			)}
			challenges={challenges}
			days={days}
			hasEarlier={hasEarlier}
			loggable={LOGGABLE}
			onCorrect={onCorrect as never}
			onRemove={onRemove as never}
			onShowEarlier={onShowEarlier}
			clientLink={clientLink}
			today={TODAY}
		/>,
	);
	return { onCorrect, onRemove, onShowEarlier };
}

/** the open sheet, which is where every control this screen offers lives */
const sheet = () => screen.getByRole("dialog");

describe("ActivityHistory", () => {
	it("heads each day and reads its events in the order it was given them", () => {
		mount();
		const [first, second] = screen.getAllByRole("region");
		expect(
			within(first as HTMLElement).getByRole("heading", { level: 2 }),
		).toHaveTextContent("Wed 23 Sep");
		expect(
			within(second as HTMLElement).getByRole("heading", { level: 2 }),
		).toHaveTextContent("Tue 22 Sep");
		const lines = within(first as HTMLElement)
			.getAllByRole("listitem")
			.map((line) => line.textContent);
		expect(lines).toEqual([
			"17:4012 approaches",
			"11:30PostFB wall",
			"08:40You helped Renato present",
			"08:30Morning huddle",
		]);
	});

	it("names the colleague the agent tagged, and the person a move was on", () => {
		mount();
		expect(screen.getByText("Presented to Tito Rey")).toBeInTheDocument();
		expect(screen.getByText("with Katrina")).toBeInTheDocument();
		// no row names where it came from
		for (const source of ["you", "a client's move", "a colleague's tag"]) {
			expect(screen.queryByText(source)).not.toBeInTheDocument();
		}
	});

	it("reads the worst line as parts, with no separator between any two of them", () => {
		mount({
			days: [
				{
					date: "2026-09-23",
					events: [
						event({
							activityIds: ["post-2", "post-1"],
							time: "11:30",
							what: {
								activityTypeId: "post",
								activityName: "Post",
								variantNames: ["FB wall", "Gratitude"],
							},
							helper: { agentCode: "70106412", name: "Katrina" },
						}),
					],
				},
			],
		});
		const line = screen.getByRole("listitem");
		// the name stands alone, and every other fact is its own element beside it
		for (const part of [
			"11:30",
			"Post",
			"FB wall",
			"Gratitude",
			"with Katrina",
		]) {
			expect(within(line).getByText(part)).toBeInTheDocument();
		}
		// the repeat is a quantity, drawn with the clock and read as a count, not as a clause
		expect(within(line).getByText("2 times")).toBeInTheDocument();
		expect(line.textContent).not.toMatch(/, |·/);
	});

	it("carries no points figure and no total of a day", () => {
		mount();
		expect(screen.queryByText(/point/i)).not.toBeInTheDocument();
		expect(screen.queryByText(/total/i)).not.toBeInTheDocument();
		// the folded line's own count is the read's answer; no day carries a second figure
		expect(screen.getAllByText(/^\d+ approaches$/)).toHaveLength(1);
	});

	it("presses only the lines the record says the agent may reach", () => {
		mount();
		expect(
			screen.getByRole("button", { name: /12 approaches/ }),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /Post/ })).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: /You helped Renato/ }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: /Morning huddle/ }),
		).not.toBeInTheDocument();
	});

	it("offers a folded line taking one off, and no correction", async () => {
		mount();
		await userEvent.click(
			screen.getByRole("button", { name: /12 approaches/ }),
		);
		expect(
			within(sheet()).getByRole("button", { name: "Take one off" }),
		).toBeInTheDocument();
		expect(
			within(sheet()).queryByRole("button", { name: /Save/ }),
		).not.toBeInTheDocument();
	});

	it("asks a single line's own question again and writes the answer", async () => {
		const { onCorrect } = mount();
		await userEvent.click(screen.getByRole("button", { name: /Post/ }));
		const open = sheet();
		expect(
			within(open).getByRole("button", { name: "Take it off" }),
		).toHaveAttribute("data-variant", "destructive");
		await userEvent.click(
			within(open).getByRole("radio", { name: "FB story" }),
		);
		await userEvent.click(
			within(open).getByRole("button", { name: /Save the correction/ }),
		);
		expect(onCorrect).toHaveBeenCalledWith({
			activityId: "post-1",
			date: "2026-09-23",
			what: { activityTypeId: "post", variantIds: ["fb-story"] },
			helpedBy: undefined,
		});
		// the re-read replaces the line, so the sheet closes on the answer that landed
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("asks a lone approach what it was for, opening on the tag it carries", async () => {
		const onCorrect = vi.fn(async (): Promise<CorrectEventOutcome> => ok);
		mount({
			days: [
				{
					date: "2026-09-23",
					events: [
						event({
							activityIds: ["tap-1"],
							what: {
								funnelStep: "approached",
								purpose: "invite",
								clientAlias: null,
								clientId: null,
							},
							correctable: true,
							removable: true,
						}),
					],
				},
			],
			onCorrect,
		});
		await userEvent.click(screen.getByRole("button", { name: /1 approach/ }));
		expect(
			within(sheet()).getByRole("radio", { name: "Invite" }),
		).toBeChecked();
		await userEvent.click(
			within(sheet()).getByRole("radio", { name: "Plain" }),
		);
		await userEvent.click(
			within(sheet()).getByRole("button", { name: /Save the correction/ }),
		);
		expect(onCorrect).toHaveBeenCalledWith({
			activityId: "tap-1",
			date: "2026-09-23",
			// the plain approach carries no tag, and the absence is what says so
			what: { funnelStep: "approached", purpose: undefined },
			helpedBy: undefined,
		});
	});

	it("holds the press back until the question has an answer", async () => {
		const { onCorrect } = mount();
		await userEvent.click(screen.getByRole("button", { name: /Post/ }));
		await userEvent.click(
			within(sheet()).getByRole("button", { name: /Save the correction/ }),
		);
		expect(onCorrect).not.toHaveBeenCalled();
		expect(
			within(sheet()).getByText("Answer every question before you save."),
		).toBeInTheDocument();
	});

	it("words a refused correction at the press that asked for it", async () => {
		const onCorrect = vi.fn(async (): Promise<CorrectEventOutcome> => ({
			ok: false,
			reason: "already_superseded",
		}));
		mount({ onCorrect });
		await userEvent.click(screen.getByRole("button", { name: /Post/ }));
		await userEvent.click(
			within(sheet()).getByRole("radio", { name: "FB story" }),
		);
		await userEvent.click(
			within(sheet()).getByRole("button", { name: /Save the correction/ }),
		);
		expect(
			within(sheet()).getByText(
				"This one has already been corrected. Reload Activity to see it.",
			),
		).toBeInTheDocument();
	});

	it("reports a removal that landed in a toast, the line being gone with it", async () => {
		const { toast } = await import("sonner");
		const { onRemove } = mount();
		await userEvent.click(
			screen.getByRole("button", { name: /12 approaches/ }),
		);
		await userEvent.click(
			within(sheet()).getByRole("button", { name: "Take one off" }),
		);
		// newest first, which is the order the counter already takes taps back in
		expect(onRemove).toHaveBeenCalledWith({ activityId: "tap-0" });
		expect(toast.success).toHaveBeenCalledWith("One taken off.");
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("reports a refused removal in the same place, there being no control left", async () => {
		const { toast } = await import("sonner");
		mount({
			onRemove: vi.fn(async (): Promise<RemoveEventOutcome> => ({
				ok: false,
				reason: "month_closed",
			})),
		});
		await userEvent.click(
			screen.getByRole("button", { name: /12 approaches/ }),
		);
		await userEvent.click(
			within(sheet()).getByRole("button", { name: "Take one off" }),
		);
		expect(toast.error).toHaveBeenCalledWith(
			"That month is closed. You can fix days in this month, and last month's up to the 5th.",
		);
	});

	it("heads today's own day as the day it is", () => {
		mount({ days: [{ date: TODAY, events: [FOLDED] }] });
		expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
			"Today, Thu 24 Sep",
		);
	});

	it("says so where the agent has no events yet", () => {
		mount({ days: [] });
		expect(screen.getByText("No events yet.")).toBeInTheDocument();
	});

	it("says so where the seat carries no agent code and so no day at all", () => {
		mount({ days: null });
		expect(
			screen.getByText("There are no events to show on this seat."),
		).toBeInTheDocument();
	});

	it("draws no earlier-days press while the page is the whole of it", () => {
		mount();
		expect(
			screen.queryByRole("button", { name: "Show earlier days" }),
		).not.toBeInTheDocument();
	});

	it("asks for the page under the last one where an earlier one exists", async () => {
		const { onShowEarlier } = mount({ hasEarlier: true });
		await userEvent.click(
			screen.getByRole("button", { name: "Show earlier days" }),
		);
		expect(onShowEarlier).toHaveBeenCalledTimes(1);
	});

	it("announces when loading earlier days fails in an already-mounted live region", async () => {
		mount({
			hasEarlier: true,
			onShowEarlier: vi.fn(async () => {
				throw new Error("network down");
			}),
		});
		const status = screen.getByRole("status");
		expect(status).toBeEmptyDOMElement();

		await userEvent.click(
			screen.getByRole("button", { name: "Show earlier days" }),
		);

		expect(
			await screen.findByText("That didn't load. Try again."),
		).toBeVisible();
		expect(status).toHaveTextContent("That didn't load. Try again.");
	});
});

describe("ActivityHistory, a line on a client", () => {
	const toClient: NonNullable<ActivityHistoryProps["clientLink"]> = (
		clientId,
		props,
	) => <a href={`/agent/clients/${clientId}`} {...props} />;

	/** the presented line, taken off the day like any line the agent may take off */
	const removablePresented = (): HistoryEventDay[] => [
		{
			date: "2026-09-22",
			events: [
				event({
					activityIds: ["pres-1"],
					time: "14:00",
					what: {
						funnelStep: "presented",
						purpose: null,
						clientAlias: "Tito Rey",
						clientId: "client-1",
					},
					removable: true,
				}),
				FOLDED,
			],
		},
	];

	it("leads to the client where the line has one, and a plain approach nowhere", () => {
		mount({ clientLink: toClient });
		expect(screen.getByRole("link", { name: "Tito Rey" })).toHaveAttribute(
			"href",
			"/agent/clients/client-1",
		);
		expect(screen.getAllByRole("link")).toHaveLength(1);
	});

	it("links the alias alone and leaves the step before it plain", () => {
		mount({ clientLink: toClient });
		const link = screen.getByRole("link", { name: "Tito Rey" });
		const line = link.parentElement as HTMLElement;
		expect(line).toHaveTextContent("Presented to Tito Rey");
		expect(link).not.toHaveTextContent("Presented");
	});

	it("links the whole phrase where it names no one", () => {
		mount({
			clientLink: toClient,
			days: [
				{
					date: "2026-09-22",
					events: [
						event({
							time: "14:00",
							what: {
								funnelStep: "approached",
								purpose: "sell",
								clientAlias: null,
								clientId: "client-2",
							},
						}),
					],
				},
			],
		});
		expect(
			screen.getByRole("link", { name: "1 approach to sell" }),
		).toHaveAttribute("href", "/agent/clients/client-2");
	});

	it("links nothing when the route passes no link", () => {
		mount();
		expect(screen.queryByRole("link")).toBeNull();
	});

	it("keeps the line's press beside the link, never around it", async () => {
		const { onRemove } = mount({
			clientLink: toClient,
			days: removablePresented(),
		});
		const link = screen.getByRole("link", { name: "Tito Rey" });
		expect(link.closest("button")).toBeNull();

		await userEvent.click(
			screen.getByRole("button", { name: "14:00 Presented to Tito Rey" }),
		);
		await userEvent.click(
			within(sheet()).getByRole("button", { name: "Take it off" }),
		);
		expect(onRemove).toHaveBeenCalledWith({ activityId: "pres-1" });
	});
});

/** a running challenge the viewer is in, its field unranked as the read gives it */
const running = (
	over: Partial<RunningChallenge> & Pick<RunningChallenge, "id" | "title">,
): RunningChallenge => ({
	startDate: "2026-09-01",
	endDate: "2026-09-30",
	goal: null,
	prize: null,
	firstDaysFromCoded: null,
	members: [
		{ agentCode: "70180011", name: "Bea Santos", points: 312 },
		{ agentCode: VIEWER, name: "Alex Reyes", points: 268 },
		{ agentCode: "70180031", name: "Carla Dizon", points: 40 },
	],
	...over,
});

const yourChallenges = () =>
	screen.queryByRole("navigation", { name: "Your challenges" });

describe("ActivityHistory, the challenge lines", () => {
	it("heads the screen as Activity", () => {
		mount();
		expect(
			screen.getByRole("heading", { level: 1, name: "Activity" }),
		).toBeInTheDocument();
	});

	it("draws a line per challenge, in the order given, each opening its own page and placing the viewer where no goal is set", () => {
		mount({
			challenges: [
				running({ id: "c-sep", title: "September Running Man" }),
				running({
					id: "c-kash",
					title: "Rookie K.A.S.H Passport",
					endDate: "2026-10-15",
				}),
			],
		});
		const nav = yourChallenges();
		if (nav === null) throw new Error("no challenge lines");
		const links = within(nav).getAllByRole("link");
		expect(
			links.map((link) => [link.getAttribute("href"), link.textContent]),
		).toEqual([
			[
				"/agent/challenges/c-sep",
				"September Running Man2nd with 268 pts, ends 30 Sep",
			],
			[
				"/agent/challenges/c-kash",
				"Rookie K.A.S.H Passport2nd with 268 pts, ends 15 Oct",
			],
		]);
	});

	it("reads the viewer against the goal, not their place", () => {
		mount({
			challenges: [
				running({
					id: "c-each",
					title: "Rookie K.A.S.H Passport",
					endDate: "2026-10-15",
					goal: { points: 300 },
				}),
			],
		});
		expect(
			screen.getByRole("link", { name: /Rookie K\.A\.S\.H Passport/ }),
		).toHaveTextContent("268 of 300 pts, ends 15 Oct");
		expect(screen.queryByText(/2nd/)).toBeNull();
	});

	it("names no place while the viewer has no points, since nobody is ahead of anyone", () => {
		mount({
			challenges: [
				running({
					id: "c-sep",
					title: "September Running Man",
					members: [
						{ agentCode: VIEWER, name: "Alex Reyes", points: 0 },
						{ agentCode: "70180031", name: "Carla Dizon", points: 0 },
					],
				}),
			],
		});
		expect(
			screen.getByRole("link", { name: /September Running Man/ }),
		).toHaveTextContent("September Running ManNo points yet, ends 30 Sep");
	});

	it("keeps the goal form at no points", () => {
		mount({
			challenges: [
				running({
					id: "c-sep",
					title: "September Running Man",
					goal: { points: 10 },
					members: [{ agentCode: VIEWER, name: "Alex Reyes", points: 0 }],
				}),
			],
		});
		expect(
			screen.getByRole("link", { name: /September Running Man/ }),
		).toHaveTextContent("0 of 10 pts, ends 30 Sep");
	});

	it("sits above the first day", () => {
		mount({
			challenges: [running({ id: "c-sep", title: "September Running Man" })],
		});
		const nav = yourChallenges();
		const [firstDay] = screen.getAllByRole("region");
		if (nav === null || firstDay === undefined)
			throw new Error("no challenge lines or no day");
		expect(
			nav.compareDocumentPosition(firstDay) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("draws nothing at all while the agent is in no challenge, and the log still stands", () => {
		mount();
		expect(yourChallenges()).toBeNull();
		expect(screen.queryByRole("link")).toBeNull();
		expect(screen.queryByText(/challenge/i)).toBeNull();
		expect(screen.getAllByRole("region")).toHaveLength(2);
	});

	it("still draws the challenges on a day with no events yet", () => {
		mount({
			days: [],
			challenges: [running({ id: "c-sep", title: "September Running Man" })],
		});
		expect(yourChallenges()).not.toBeNull();
		expect(screen.getByText("No events yet.")).toBeInTheDocument();
	});
});
