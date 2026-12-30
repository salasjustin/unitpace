// @vitest-environment jsdom
import "@/testing/dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ExamRoute } from "@/activity/exam-routes";
import type { RecruitmentGroup } from "@/activity/funnels";
import type { ConvertRecruitResult } from "@/auth/recruit-conversion.server";
import type { JourneyItemKind } from "@/db/schema";
import type {
	LinkRecruitResult,
	RemoveRecruitResult,
	SameAsChoice,
} from "@/recruit/off-app.server";
import type {
	ItemProgress,
	ItemSession,
	RecruitJourneyGroup,
	RecruitPage,
} from "@/recruit/recruit-record.server";
import { facebookUrl, RecruitDetail } from "./recruit-detail";

const TODAY = "2026-09-24";
const IIAP: ExamRoute[] = ["iiap-online-trad", "iiap-offsite-trad"];

type Spec = [
	id: string,
	name: string,
	kind: JourneyItemKind,
	extra?: { note?: string; routes?: ExamRoute[] },
];

// the journey as migration 0001_furnish_the_catalogue_and_journey furnishes it
const JOURNEY: [RecruitmentGroup, string, Spec[]][] = [
	[
		"career-preview",
		"Career preview",
		[["career-preview-attended", "Career preview", "dated"]],
	],
	[
		"application",
		"Application",
		[
			["application-e-licensing-form", "E-Licensing detail form", "tick"],
			["application-valid-id", "Proof of valid ID", "tick"],
			["application-tin", "Proof of TIN", "tick"],
			["application-sss", "Proof of SSS", "tick"],
		],
	],
	[
		"exam",
		"Exam",
		[
			["exam-registration-form", "Registration form", "tick"],
			["exam-valid-id", "Valid government ID", "tick"],
			["exam-atd-form", "Authority to Deduct form", "tick"],
			[
				"exam-form-0930-photo-signature",
				"Photo and e-signature on Form 0930",
				"tick",
				{ note: "IIAP routes", routes: IIAP },
			],
			["exam-photo", "1x1 or passport photo", "tick"],
			[
				"exam-pru-review-certificate",
				"PRU Review certificate",
				"tick",
				{ note: "IIAP routes", routes: IIAP },
			],
			[
				"exam-iiap-registration-file",
				"IIAP registration file",
				"tick",
				{ note: "IIAP routes", routes: IIAP },
			],
			["exam-official-receipt", "Official receipt", "tick"],
			["exam-fee", "Exam fee", "payment"],
			["exam-registered", "Registered for the exam", "tick"],
			["exam-sitting", "Exam sitting", "dated"],
			["exam-results", "Results", "tick"],
		],
	],
	[
		"mtm-debriefing",
		"MTM debriefing",
		[
			["mtm-debriefing-paid", "Paid", "payment"],
			["mtm-debriefing-attended", "Debriefing", "dated"],
		],
	],
	["btc", "BTC", [["btc-paid", "Paid", "payment"]]],
	["licensing", "Licensing", [["licensing-paid", "Paid", "payment"]]],
	[
		"rop-1",
		"ROP 1",
		[
			["rop-1-ilt-1", "ILT 1", "dated"],
			["rop-1-ilt-2", "ILT 2", "dated"],
		],
	],
	[
		"coding",
		"Coding",
		[
			["coding-date-coded", "Date coded", "coded-on"],
			["coding-agent-code", "Agent code", "agent-code"],
		],
	],
];

const ALL_ITEMS = JOURNEY.flatMap(([, , items]) => items);

/** the first `doneCount` items in order done, each on a day of september */
function pageWith({
	doneCount,
	examRoute = null,
	receipts = {},
	sessions = {},
	via = {},
}: {
	doneCount: number;
	examRoute?: ExamRoute | null;
	receipts?: Record<string, string>;
	sessions?: Record<string, ItemSession>;
	via?: Record<string, ItemProgress["via"]>;
}): RecruitPage {
	let at = 0;
	const groups: RecruitJourneyGroup[] = JOURNEY.map(([id, name, items]) => ({
		id,
		name,
		items: items.map(([itemId, itemName, kind, extra]) => {
			const done = at < doneCount;
			const progress: ItemProgress | null = done
				? {
						doneOn: `2026-09-${String(at + 1).padStart(2, "0")}`,
						receiptNumber: receipts[itemId] ?? null,
						via: via[itemId] ?? null,
					}
				: null;
			at += 1;
			return {
				id: itemId,
				name: itemName,
				kind,
				note: extra?.note ?? null,
				routes: extra?.routes ?? [],
				done,
				progress,
				session: done ? null : (sessions[itemId] ?? null),
			};
		}),
	}));
	return {
		id: "r-jun",
		name: "Jun Dela Peña",
		email: "jun@example.test",
		onApp: true,
		signedIn: true,
		isAgent: false,
		invitedBy: { agentCode: "70098765", name: "Divina Grace Espino" },
		via: "link",
		signedUpOn: "2026-08-28",
		examRoute,
		agentCode: null,
		codedOn: null,
		facebook: "facebook.com/jun.delapena",
		currentGroup: "exam",
		nextItem: { id: "exam-official-receipt", name: "Official receipt" },
		done: doneCount,
		total: 25,
		groups,
	};
}

// career preview and application done, and the first seven of exam
const WORKING = pageWith({ doneCount: 12 });

/** added by hand by an agent, nothing done yet */
const ADDED: RecruitPage = {
	...pageWith({ doneCount: 0 }),
	id: "r-rose",
	name: "Rose Lim",
	email: null,
	onApp: false,
	signedIn: false,
	via: "added",
	facebook: null,
	currentGroup: "career-preview",
	nextItem: { id: "career-preview-attended", name: "Career preview" },
};

/** signed up, with the career preview still to do */
const NEW_SIGN_UP: RecruitPage = {
	...pageWith({ doneCount: 0 }),
	currentGroup: "career-preview",
	nextItem: { id: "career-preview-attended", name: "Career preview" },
};

const SAME_AS: SameAsChoice[] = [
	{ id: "r-june", name: "June Dela Pena", signedUpOn: "2026-08-20" },
	{ id: "r-jd", name: "JD Pena", signedUpOn: "2026-08-25" },
];

function mount(recruit: RecruitPage = WORKING, sameAs: SameAsChoice[] = []) {
	const writes = {
		onTick: vi.fn(async () => ({ ok: true as const, completedGroup: null })),
		onUntick: vi.fn(async () => ({ ok: true as const })),
		onSetRoute: vi.fn(async () => ({ ok: true as const })),
		onSetAgentCode: vi.fn(async () => ({ ok: true as const })),
		onMakeAgent: vi.fn(
			async (): Promise<ConvertRecruitResult> => ({
				ok: true,
				seatId: "u-jun",
			}),
		),
		onRemove: vi.fn(async (): Promise<RemoveRecruitResult> => ({ ok: true })),
		onLink: vi.fn(async (): Promise<LinkRecruitResult> => ({ ok: true })),
	};
	const user = userEvent.setup();
	const page = (shown: RecruitPage) => (
		<RecruitDetail
			backLink={<a href="/recruitment">Recruitment</a>}
			recruit={shown}
			sameAs={sameAs}
			today={TODAY}
			{...writes}
		/>
	);
	const { rerender } = render(page(recruit));
	return {
		user,
		...writes,
		reread: (shown: RecruitPage) => rerender(page(shown)),
	};
}

const groupButton = (name: string) =>
	screen.getByRole("button", { name: new RegExp(`^${name}, `) });

const rowOf = (control: HTMLElement) => {
	const row = control.closest("li");
	if (row === null) throw new Error("no row holds the control");
	return row;
};

describe("RecruitDetail", () => {
	it("says who the recruit is, and what ticking a step does", () => {
		mount();
		expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
		expect(
			screen.getByRole("heading", { level: 1, name: "Jun Dela Peña" }),
		).toBeInTheDocument();
		expect(
			within(screen.getByRole("navigation", { name: "breadcrumb" })).getByText(
				"Jun Dela Peña",
			),
		).toHaveAttribute("aria-current", "page");
		expect(screen.getByRole("link", { name: "Recruitment" })).toHaveAttribute(
			"href",
			"/recruitment",
		);
		const facebook = screen.getByRole("link", {
			name: "facebook.com/jun.delapena (opens in a new tab)",
		});
		expect(facebook).toHaveAttribute(
			"href",
			"https://facebook.com/jun.delapena",
		);
		expect(screen.getByText("Divina Grace Espino")).toBeInTheDocument();
		expect(
			screen.getByText("Ticking a step emails Jun what’s next."),
		).toBeInTheDocument();
	});

	it("folds the done groups and opens the one the recruit is on", () => {
		mount();
		expect(groupButton("Career preview")).toHaveAttribute(
			"aria-expanded",
			"false",
		);
		expect(groupButton("Application")).toHaveAttribute(
			"aria-expanded",
			"false",
		);
		expect(groupButton("Application")).toHaveAccessibleName(
			"Application, done 5 Sep",
		);
		expect(groupButton("Exam")).toHaveAttribute("aria-expanded", "true");
		expect(groupButton("BTC")).toHaveAttribute("aria-expanded", "false");
		expect(
			screen.getByRole("checkbox", { name: "Results" }),
		).toBeInTheDocument();
		expect(screen.queryByRole("checkbox", { name: "Proof of TIN" })).toBeNull();
	});

	it("opens a folded group on a press, and every group at once", async () => {
		const { user } = mount();
		await user.click(groupButton("Application"));
		expect(
			screen.getByRole("checkbox", { name: "Proof of TIN" }),
		).toBeChecked();

		await user.click(screen.getByRole("button", { name: "Open all" }));
		for (const [, name] of ALL_ITEMS) {
			expect(screen.getAllByText(name).length).toBeGreaterThan(0);
		}
		// the crumb trail above is a list too, and none of its items is a step
		const steps = screen
			.getAllByRole("listitem")
			.filter((item) => item.closest("nav") === null);
		expect(steps).toHaveLength(25);

		await user.click(screen.getByRole("button", { name: "Fold" }));
		expect(groupButton("Application")).toHaveAttribute(
			"aria-expanded",
			"false",
		);
		expect(groupButton("Exam")).toHaveAttribute("aria-expanded", "true");
	});

	it("marks the items held to another route, and leaves them out of the count", () => {
		mount(pageWith({ doneCount: 10, examRoute: "ic-online" }));
		const certificate = rowOf(
			screen.getByRole("checkbox", { name: /^PRU Review certificate/ }),
		);
		expect(certificate).toHaveTextContent("not on IC Online Trad/Variable");
		expect(
			rowOf(screen.getByRole("checkbox", { name: "Valid government ID" })),
		).not.toHaveTextContent("not on");
		// items 6 to 10 of the journey are the exam's first five, one of them off the route
		expect(groupButton("Exam")).toHaveAccessibleName("Exam, 4 of 9");
	});

	it("ticks a plain item on today, and unticks one done", async () => {
		const { user, onTick, onUntick } = mount();
		await user.click(
			screen.getByRole("checkbox", { name: "Official receipt" }),
		);
		expect(onTick).toHaveBeenCalledWith({
			recruitId: "r-jun",
			itemId: "exam-official-receipt",
		});

		await user.click(
			screen.getByRole("checkbox", { name: "Authority to Deduct form" }),
		);
		expect(onUntick).toHaveBeenCalledWith({
			recruitId: "r-jun",
			itemId: "exam-atd-form",
		});
	});

	it("marks a dated item done on the date given, and holds it without one", async () => {
		const { user, onTick } = mount();
		const sitting = screen.getByRole("checkbox", { name: "Exam sitting" });

		await user.click(sitting);
		expect(onTick).not.toHaveBeenCalled();
		const row = rowOf(sitting);
		expect(within(row).getByText("Pick the date first.")).toBeInTheDocument();
		expect(within(row).getByLabelText("Date, Exam sitting")).toHaveAttribute(
			"aria-invalid",
			"true",
		);

		fireEvent.change(within(row).getByLabelText("Date, Exam sitting"), {
			target: { value: "2026-09-20" },
		});
		await user.click(sitting);
		expect(onTick).toHaveBeenCalledWith({
			recruitId: "r-jun",
			itemId: "exam-sitting",
			doneOn: "2026-09-20",
		});
	});

	describe("a dated item with a session", () => {
		const scheduled = (place: string | null) =>
			pageWith({
				doneCount: 12,
				sessions: {
					"exam-sitting": {
						sessionId: "s-oct",
						heldOn: "2026-10-02",
						startsAt: null,
						place,
						meetingLink: null,
					},
				},
			});

		it("reads its day and place, and still takes a date typed", async () => {
			const { user, onTick } = mount(scheduled("Makati"));
			const sitting = screen.getByRole("checkbox", { name: "Exam sitting" });
			expect(sitting).toHaveAccessibleDescription("On 2 Oct Makati");
			const row = rowOf(sitting);
			expect(within(row).getByText("Makati")).toBeInTheDocument();

			fireEvent.change(within(row).getByLabelText("Date, Exam sitting"), {
				target: { value: "2026-09-20" },
			});
			await user.click(sitting);
			expect(onTick).toHaveBeenCalledWith({
				recruitId: "r-jun",
				itemId: "exam-sitting",
				doneOn: "2026-09-20",
			});
		});

		it("reads its day and time, its place and its link a line each", () => {
			mount(
				pageWith({
					doneCount: 12,
					sessions: {
						"exam-sitting": {
							sessionId: "s-oct",
							heldOn: "2026-10-02",
							startsAt: "14:00",
							place: "Makati",
							meetingLink: "https://meet.example/abc",
						},
					},
				}),
			);
			const row = rowOf(screen.getByRole("checkbox", { name: "Exam sitting" }));
			const when = within(row).getByText("2 Oct").parentElement;
			const place = within(row).getByText("Makati");
			const link = within(row).getByRole("link", {
				name: "https://meet.example/abc (opens in a new tab)",
			});
			expect(link).toHaveAttribute("target", "_blank");
			expect(when).toHaveTextContent(/^On 2 Oct, 2:00 PM$/);
			// siblings in one column, none of them holding another
			const lines = [when, place, link];
			for (const line of lines)
				expect(line?.parentElement).toBe(when?.parentElement);
			expect(when?.parentElement).not.toHaveTextContent(/PM,|Makati,/);
		});

		it("reads its day alone when no place is named", () => {
			mount(scheduled(null));
			expect(
				screen.getByRole("checkbox", { name: "Exam sitting" }),
			).toHaveAccessibleDescription("On 2 Oct");
		});

		it("keeps a refusal beside the session in what the box says", async () => {
			const { user } = mount(scheduled("Makati"));
			const sitting = screen.getByRole("checkbox", { name: "Exam sitting" });
			await user.click(sitting);
			expect(sitting).toHaveAccessibleDescription(
				"On 2 Oct Makati Pick the date first.",
			);
		});

		it("reads nothing more without one", () => {
			mount();
			const sitting = screen.getByRole("checkbox", { name: "Exam sitting" });
			expect(sitting).not.toHaveAttribute("aria-describedby");
			expect(rowOf(sitting)).not.toHaveTextContent(/\bOn \d/);
		});
	});

	it("records a payment only with both its date paid and its OR number", async () => {
		const { user, onTick } = mount();
		const fee = screen.getByRole("checkbox", { name: "Exam fee" });
		const row = rowOf(fee);

		await user.click(fee);
		expect(
			within(row).getByText(
				"Pick the date paid and enter the OR number first.",
			),
		).toBeInTheDocument();

		fireEvent.change(within(row).getByLabelText("Date paid, Exam fee"), {
			target: { value: "2026-09-11" },
		});
		await user.click(fee);
		expect(
			within(row).getByText("Enter the OR number first."),
		).toBeInTheDocument();
		expect(within(row).getByLabelText("OR number, Exam fee")).toHaveFocus();
		expect(onTick).not.toHaveBeenCalled();

		await user.type(
			within(row).getByLabelText("OR number, Exam fee"),
			" 0041187 ",
		);
		await user.click(fee);
		expect(onTick).toHaveBeenCalledWith({
			recruitId: "r-jun",
			itemId: "exam-fee",
			doneOn: "2026-09-11",
			receiptNumber: "0041187",
		});
	});

	it("shows a paid item's date and receipt number, and nothing else", async () => {
		const { user } = mount(
			pageWith({ doneCount: 21, receipts: { "exam-fee": "0041187" } }),
		);
		await user.click(screen.getByRole("button", { name: "Open all" }));
		const fee = rowOf(screen.getByRole("checkbox", { name: "Exam fee" }));
		expect(fee).toHaveTextContent("14 Sep");
		expect(fee).toHaveTextContent("OR 0041187");
		expect(within(fee).queryByRole("textbox")).toBeNull();
	});

	it("words each refusal beside the control that met it", async () => {
		const { user, onTick, onUntick } = mount();
		onTick.mockResolvedValueOnce({
			ok: false,
			reason: "future_day",
		} as never);
		const sitting = screen.getByRole("checkbox", { name: "Exam sitting" });
		fireEvent.change(
			within(rowOf(sitting)).getByLabelText("Date, Exam sitting"),
			{ target: { value: "2026-09-24" } },
		);
		await user.click(sitting);
		expect(
			within(rowOf(sitting)).getByText("Pick today or an earlier day."),
		).toBeInTheDocument();
		expect(sitting).toHaveAccessibleDescription(
			"Pick today or an earlier day.",
		);

		onUntick.mockRejectedValueOnce(new Error("offline"));
		const atd = screen.getByRole("checkbox", {
			name: "Authority to Deduct form",
		});
		await user.click(atd);
		expect(
			within(rowOf(atd)).getByText("That didn’t save. Try again."),
		).toBeInTheDocument();
	});

	it("refuses a day after today before sending it", async () => {
		const { user, onTick } = mount();
		const sitting = screen.getByRole("checkbox", { name: "Exam sitting" });
		fireEvent.change(
			within(rowOf(sitting)).getByLabelText("Date, Exam sitting"),
			{ target: { value: "2026-09-25" } },
		);
		await user.click(sitting);
		expect(onTick).not.toHaveBeenCalled();
		expect(
			within(rowOf(sitting)).getByText("Pick today or an earlier day."),
		).toBeInTheDocument();
	});

	it("names the recruit's exam route through the picker", async () => {
		const { user, onSetRoute } = mount();
		const picker = screen.getByRole("combobox", { name: "Exam route" });
		expect(picker).toHaveTextContent("Choose a route");
		// from the keyboard: radix reads a mouse press's pointerup off pageX/pageY, which jsdom leaves unset
		picker.focus();
		await user.keyboard("{Enter}");
		expect(
			screen.getAllByRole("option").map((option) => option.textContent),
		).toEqual([
			"IIAP Online Traditional",
			"IIAP Offsite Traditional",
			"IC Online Trad/Variable",
			"IC Offsite Trad/Variable",
			"No route",
		]);
		await user.click(
			screen.getByRole("option", { name: "IC Offsite Trad/Variable" }),
		);
		expect(onSetRoute).toHaveBeenCalledWith({
			recruitId: "r-jun",
			route: "ic-offsite",
		});
	});

	it("reads date coded from the import, and waits for it until then", async () => {
		const { user } = mount();
		await user.click(groupButton("Coding"));
		expect(screen.queryByRole("checkbox", { name: "Date coded" })).toBeNull();
		expect(
			screen.getByText("waiting for the Agent List import"),
		).toBeInTheDocument();
	});

	describe("agent code", () => {
		const openCoding = async () => {
			const mounted = mount();
			await mounted.user.click(groupButton("Coding"));
			const box = screen.getByRole("textbox", { name: "Agent code" });
			await mounted.user.type(box, "70123456");
			await mounted.user.click(screen.getByRole("button", { name: "Save" }));
			return { ...mounted, box };
		};

		it("saves the code typed", async () => {
			const { onSetAgentCode } = await openCoding();
			expect(onSetAgentCode).toHaveBeenCalledWith({
				recruitId: "r-jun",
				agentCode: "70123456",
			});
		});

		it("names the recruit already holding the code", async () => {
			const { user, onSetAgentCode, box } = await openCoding();
			onSetAgentCode.mockResolvedValueOnce({
				ok: false,
				reason: "agent_code_taken",
				holder: { id: "r-liza", name: "Liza Ramos" },
			} as never);
			await user.type(box, "7");
			await user.click(screen.getByRole("button", { name: "Save" }));
			expect(
				within(rowOf(box)).getByText("Liza Ramos already has this agent code."),
			).toBeInTheDocument();
			expect(box).toHaveAttribute("aria-invalid", "true");
		});

		it("names the seat a code already belongs to", async () => {
			const { user, onSetAgentCode, box } = await openCoding();
			onSetAgentCode.mockResolvedValueOnce({
				ok: false,
				reason: "agent_code_is_a_seat",
				seat: { name: "Divina Grace Espino" },
			} as never);
			await user.type(box, "7");
			await user.click(screen.getByRole("button", { name: "Save" }));
			expect(
				within(rowOf(box)).getByText(
					"This is Divina Grace Espino’s agent code: they’re already in the unit.",
				),
			).toBeInTheDocument();
		});
	});

	describe("make them an agent", () => {
		// every item done: date coded carries the import's day, the code is typed
		const CODED: RecruitPage = {
			...pageWith({ doneCount: 25 }),
			currentGroup: "done",
			agentCode: "70123456",
			codedOn: "2026-09-25",
		};
		const TITLE = "Make Jun Dela Peña an agent?";
		const makeButton = () =>
			screen.queryByRole("button", { name: "Make them an agent" });

		const openDialog = async () => {
			const mounted = mount(CODED);
			const press = makeButton();
			if (press === null) throw new Error("no make them an agent press");
			await mounted.user.click(press);
			return {
				...mounted,
				press,
				dialog: screen.getByRole("dialog", { name: TITLE }),
			};
		};

		it("offers it for a coded recruit who has signed in", () => {
			mount(CODED);
			expect(makeButton()).toBeInTheDocument();
			expect(screen.queryByText(/is an agent now/)).toBeNull();
		});

		it("says the code isn't in the import yet, in the coding group, and offers nothing", async () => {
			const { user } = mount();
			expect(makeButton()).toBeNull();
			await user.click(groupButton("Coding"));
			expect(
				screen.getByText(
					"Once the Agent List import carries their code, you can make them an agent.",
				),
			).toBeInTheDocument();
		});

		it("says a coded recruit must sign in first, and offers nothing", async () => {
			const { user } = mount({ ...CODED, signedIn: false });
			expect(makeButton()).toBeNull();
			expect(
				screen.getByText(
					"They need to sign in once before they can become an agent.",
				),
			).toBeInTheDocument();
			await user.click(groupButton("Coding"));
			expect(
				screen.queryByText(/Once the Agent List import carries their code/),
			).toBeNull();
		});

		it("asks before it acts, saying what stays", async () => {
			const { dialog } = await openDialog();
			expect(dialog).toHaveAccessibleDescription(
				"They keep their login and sign in to the agent screens from now on. Their recruit record stays.",
			);
			expect(
				within(dialog).getByRole("button", { name: "Not yet" }),
			).toBeInTheDocument();
		});

		it("makes them an agent on the confirm, and lands focus on the line saying so", async () => {
			const { user, dialog, onMakeAgent, reread } = await openDialog();
			// the page is read again before the conversion answers
			onMakeAgent.mockImplementationOnce(async () => {
				reread({ ...CODED, isAgent: true });
				return { ok: true, seatId: "u-jun" };
			});
			await user.click(
				within(dialog).getByRole("button", { name: "Make them an agent" }),
			);
			expect(onMakeAgent).toHaveBeenCalledWith({ recruitId: "r-jun" });
			expect(screen.queryByRole("dialog")).toBeNull();
			expect(screen.getByText("Jun is an agent now.")).toHaveFocus();
			expect(makeButton()).toBeNull();
		});

		it("leaves them a recruit on Not yet, focus back on the press", async () => {
			const { user, dialog, onMakeAgent, press } = await openDialog();
			await user.click(within(dialog).getByRole("button", { name: "Not yet" }));
			expect(onMakeAgent).not.toHaveBeenCalled();
			expect(screen.queryByRole("dialog")).toBeNull();
			expect(press).toHaveFocus();
		});

		it.each<[Extract<ConvertRecruitResult, { ok: false }>["reason"], string]>([
			[
				"agent_seat",
				"Only the unit manager or the admin makes a recruit an agent.",
			],
			[
				"unknown_recruit",
				"This recruit is no longer on the list. Reload the page.",
			],
			[
				"already_a_seat",
				"They’re already an agent. Reload the page to see it.",
			],
			[
				"not_signed_in",
				"They need to sign in once before they can become an agent.",
			],
			[
				"not_coded",
				"Once the Agent List import carries their code, you can make them an agent.",
			],
			[
				"code_on_a_seat",
				"Someone already in the unit has this agent code. Check the code under Coding.",
			],
		])(
			"words a %s refusal in the dialog, and keeps it open",
			async (reason, words) => {
				const { user, dialog, onMakeAgent } = await openDialog();
				onMakeAgent.mockResolvedValueOnce({ ok: false, reason });
				const confirm = within(dialog).getByRole("button", {
					name: "Make them an agent",
				});
				await user.click(confirm);
				expect(within(dialog).getByText(words)).toBeInTheDocument();
				expect(confirm).toHaveAccessibleDescription(words);
				expect(screen.getByRole("dialog", { name: TITLE })).toBeInTheDocument();
			},
		);

		it("once an agent, says so and shows their code as text", async () => {
			const { user } = mount({ ...CODED, isAgent: true });
			expect(screen.getByText("Jun is an agent now.")).toBeInTheDocument();
			expect(makeButton()).toBeNull();
			await user.click(groupButton("Coding"));
			const coding = screen.getByRole("list", { name: "Coding" });
			expect(within(coding).queryByRole("textbox")).toBeNull();
			expect(within(coding).queryByRole("button")).toBeNull();
			expect(within(coding).getByText("70123456")).toBeInTheDocument();
		});
	});

	it("names no fee, amount or payment channel, even with every group open", async () => {
		const { user } = mount(
			pageWith({ doneCount: 21, receipts: { "exam-fee": "0041187" } }),
		);
		await user.click(screen.getByRole("button", { name: "Open all" }));
		expect(document.body.textContent).not.toMatch(
			/₱|amount|gcash|bpi|bank|paid via/i,
		);
	});
});

describe("a record added by hand", () => {
	it("says they are not on the app, with no email and no email promise", () => {
		mount(ADDED);
		expect(screen.getByText("not on the app")).toBeInTheDocument();
		expect(screen.queryByText("hasn’t signed in yet")).toBeNull();
		expect(screen.queryByText("Email")).toBeNull();
		expect(screen.queryByText(/emails/)).toBeNull();
		expect(screen.getByText("added by hand")).toBeInTheDocument();
		expect(screen.getByText("Added")).toBeInTheDocument();
	});

	it("reads how a done career preview was reached beside its day", async () => {
		const { user } = mount(
			pageWith({
				doneCount: 12,
				via: { "career-preview-attended": "table-top" },
			}),
		);
		await user.click(groupButton("Career preview"));
		const box = screen.getByRole("checkbox", { name: "Career preview" });
		expect(rowOf(box)).toHaveTextContent("table top, 1 Sep");
	});

	it("hands focus back to Remove when the confirm is cancelled", async () => {
		const { user } = mount(ADDED);
		await user.click(screen.getByRole("button", { name: "Remove" }));
		await user.click(
			within(screen.getByRole("dialog")).getByRole("button", {
				name: "Cancel",
			}),
		);
		expect(screen.getByRole("button", { name: "Remove" })).toHaveFocus();
	});

	it("removes one with nothing done once confirmed", async () => {
		const { user, onRemove } = mount(ADDED);
		await user.click(screen.getByRole("button", { name: "Remove" }));
		const dialog = within(
			screen.getByRole("dialog", { name: "Remove Rose Lim?" }),
		);
		dialog.getByText(
			"Takes Rose Lim off the recruits list, and out of any session they’re down for.",
		);
		await user.click(dialog.getByRole("button", { name: "Remove" }));
		expect(onRemove).toHaveBeenCalledExactlyOnceWith({ recruitId: "r-rose" });
	});

	it.each([
		["on_app", "They’re on the app now, so their record stays."],
		["has_progress", "They have a step done, so their record stays."],
	] as const)(
		"words a refused remove, %s, beside its press",
		async (reason, wording) => {
			const { user, onRemove } = mount(ADDED);
			onRemove.mockResolvedValueOnce({ ok: false, reason });
			await user.click(screen.getByRole("button", { name: "Remove" }));
			await user.click(
				within(screen.getByRole("dialog")).getByRole("button", {
					name: "Remove",
				}),
			);
			expect(screen.getByText(wording)).toBeInTheDocument();
		},
	);

	it("offers no remove once a step is done, or on a sign-up", () => {
		mount({ ...pageWith({ doneCount: 1 }), onApp: false, email: null });
		expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
		mount();
		expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
	});
});

describe("same person as…", () => {
	const picker = () => screen.getByRole("combobox", { name: /Same person as/ });

	async function openPicker(user: ReturnType<typeof userEvent.setup>) {
		// from the keyboard: radix reads a mouse press's pointerup off pageX/pageY, which jsdom leaves unset
		picker().focus();
		await user.keyboard("{Enter}");
	}

	it("is not offered on a sign-up with no record to link", () => {
		mount(NEW_SIGN_UP, []);
		expect(
			screen.queryByRole("combobox", { name: /Same person as/ }),
		).toBeNull();
	});

	it("is not offered on a record added by hand", () => {
		mount(ADDED, SAME_AS);
		expect(
			screen.queryByRole("combobox", { name: /Same person as/ }),
		).toBeNull();
	});

	it("is not offered once the career preview is done", () => {
		mount(WORKING, SAME_AS);
		expect(
			screen.queryByRole("combobox", { name: /Same person as/ }),
		).toBeNull();
	});

	it("names its list, each record by name and day added", async () => {
		const { user } = mount(NEW_SIGN_UP, SAME_AS);
		await openPicker(user);
		expect(
			screen.getByRole("listbox", { name: "Same person as…" }),
		).toBeInTheDocument();
		expect(
			screen.getAllByRole("option").map((option) => option.textContent),
		).toEqual(["June Dela Pena added 20 Aug", "JD Pena added 25 Aug"]);
	});

	it("links the record picked by keyboard once confirmed", async () => {
		const { user, onLink } = mount(NEW_SIGN_UP, SAME_AS);
		await openPicker(user);
		await user.keyboard("{Enter}");
		const dialog = await screen.findByRole("dialog", {
			name: "Same person as June Dela Pena?",
		});
		// the keystroke that picked is spent before the confirm opens
		expect(dialog).toBeInTheDocument();
		await user.click(within(dialog).getByRole("button", { name: "Link" }));
		expect(onLink).toHaveBeenCalledExactlyOnceWith({
			signUpId: "r-jun",
			offAppId: "r-june",
		});
	});

	it("hands focus back to the picker when the confirm is cancelled", async () => {
		const { user, onLink } = mount(NEW_SIGN_UP, SAME_AS);
		await openPicker(user);
		await user.keyboard("{Enter}");
		const dialog = await screen.findByRole("dialog");
		await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(picker()).toHaveFocus();
		expect(onLink).not.toHaveBeenCalled();
	});

	it("words a refused link beside its press", async () => {
		const { user, onLink } = mount(NEW_SIGN_UP, SAME_AS);
		onLink.mockResolvedValueOnce({ ok: false, reason: "different_inviter" });
		await openPicker(user);
		await user.keyboard("{ArrowDown}{Enter}");
		const dialog = await screen.findByRole("dialog", {
			name: "Same person as JD Pena?",
		});
		await user.click(within(dialog).getByRole("button", { name: "Link" }));
		expect(
			screen.getByText("Different agents invited these two. Reload the page."),
		).toBeInTheDocument();
	});
});

describe("facebookUrl", () => {
	it("keeps an address, completes a bare host and a handle, and never leaves https", () => {
		expect(facebookUrl("https://facebook.com/jun")).toBe(
			"https://facebook.com/jun",
		);
		expect(facebookUrl("www.facebook.com/jun")).toBe(
			"https://www.facebook.com/jun",
		);
		expect(facebookUrl("@jun.delapena")).toBe(
			"https://www.facebook.com/jun.delapena",
		);
		expect(facebookUrl("javascript:alert(1)")).toBe(
			"https://www.facebook.com/javascript%3Aalert(1)",
		);
	});
});
