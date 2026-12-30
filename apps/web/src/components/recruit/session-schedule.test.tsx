// @vitest-environment jsdom
import "@/testing/dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
	RecruitSession,
	RecruitSessions,
} from "@/recruit/recruit-session.server";
import { SessionSchedule, type SessionScheduleProps } from "./session-schedule";

vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
const toasted = vi.mocked(toast.success);
beforeEach(() => toasted.mockClear());

const TODAY = "2026-09-25";

const ELLA = "recruit-ella";
const BEN = "recruit-ben";
const CARLA = "recruit-carla";
const DAN = "recruit-dan";
const FE = "recruit-fe";
const GIO = "recruit-gio";
const HANA = "recruit-hana";

const examSitting: RecruitSession = {
	id: "session-exam",
	item: { id: "exam-sitting", name: "Exam sitting" },
	heldOn: "2026-10-02",
	startsAt: "14:00",
	place: "Makati",
	meetingLink: "https://meet.example/exam",
	members: [
		{ recruitId: BEN, name: "Ben Reyes", attended: false },
		{ recruitId: ELLA, name: "Ella Cruz", attended: false },
	],
};

const iltToday: RecruitSession = {
	id: "session-ilt",
	item: { id: "ilt-1", name: "ILT 1" },
	heldOn: TODAY,
	startsAt: null,
	place: null,
	meetingLink: null,
	members: [{ recruitId: CARLA, name: "Carla Lim", attended: false }],
};

const debriefing: RecruitSession = {
	id: "session-mtm",
	item: { id: "mtm-debriefing", name: "MTM debriefing" },
	heldOn: "2026-09-10",
	startsAt: "09:30",
	place: "Ortigas",
	meetingLink: null,
	members: [
		{ recruitId: DAN, name: "Dan Uy", attended: false },
		{ recruitId: ELLA, name: "Ella Cruz", attended: true },
	],
};

const sessions: RecruitSessions = {
	upcoming: [iltToday, examSitting],
	past: [debriefing],
	choices: [
		{
			item: { id: "exam-sitting", name: "Exam sitting" },
			owing: [
				{
					recruitId: BEN,
					name: "Ben Reyes",
					onApp: true,
					signedIn: true,
					upcoming: { sessionId: examSitting.id, heldOn: "2026-10-02" },
				},
				{
					recruitId: ELLA,
					name: "Ella Cruz",
					onApp: true,
					signedIn: true,
					upcoming: { sessionId: examSitting.id, heldOn: "2026-10-02" },
				},
				{
					recruitId: FE,
					name: "Fe Santos",
					onApp: true,
					signedIn: false,
					upcoming: null,
				},
				{
					recruitId: HANA,
					name: "Hana Ocampo",
					onApp: false,
					signedIn: false,
					upcoming: null,
				},
				{
					recruitId: GIO,
					name: "Gio Tan",
					onApp: true,
					signedIn: true,
					upcoming: { sessionId: "session-other", heldOn: "2026-10-09" },
				},
			],
		},
		{ item: { id: "ilt-1", name: "ILT 1" }, owing: [] },
		{
			item: { id: "career-preview-attended", name: "Career preview" },
			owing: [
				{
					recruitId: HANA,
					name: "Hana Ocampo",
					onApp: false,
					signedIn: false,
					upcoming: null,
				},
			],
		},
	],
};

function show(overrides: Partial<SessionScheduleProps> = {}) {
	const props = {
		sessions,
		today: TODAY,
		onSchedule: vi.fn(async () => ({ ok: true as const, sessionId: "new" })),
		onEdit: vi.fn(async () => ({ ok: true as const })),
		onCancel: vi.fn(async () => ({ ok: true as const })),
		onMarkAttendance: vi.fn(async () => ({ ok: true as const })),
		...overrides,
	} satisfies SessionScheduleProps;
	render(<SessionSchedule {...props} />);
	return { ...props, user: userEvent.setup() };
}

/** a session row, found by its requirement heading */
const row = (name: string) => {
	const entry = screen.getByRole("heading", { level: 3, name }).closest("li");
	if (entry === null) throw new Error(`no row holds ${name}`);
	return entry;
};

const UUID =
	/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const section = (name: string) => screen.getByRole("region", { name });

async function pickRequirement(
	user: ReturnType<typeof userEvent.setup>,
	name: string,
) {
	await user.click(screen.getByRole("combobox", { name: /Requirement/ }));
	await user.click(screen.getByRole("option", { name }));
}

const setDate = (day: string) =>
	fireEvent.change(screen.getByLabelText("Date"), { target: { value: day } });

const setTime = (time: string) =>
	fireEvent.change(screen.getByLabelText("Start time"), {
		target: { value: time },
	});

describe("SessionSchedule", () => {
	it("lists upcoming sessions in the order read, each with its day, place and recruits", () => {
		show();
		const rows = within(section("Upcoming")).getAllByRole("heading", {
			level: 3,
		});
		expect(rows.map((heading) => heading.textContent)).toEqual([
			"ILT 1",
			"Exam sitting",
		]);
		expect(within(row("Exam sitting")).getByText("Fri 2 Oct")).toHaveAttribute(
			"datetime",
			"2026-10-02",
		);
		expect(
			within(row("Exam sitting")).getByText("Fri 2 Oct").parentElement,
		).toHaveTextContent("Fri 2 Oct, 2:00 PM");
		expect(within(row("Exam sitting")).getByText("Makati")).toBeVisible();
		expect(
			within(row("Exam sitting")).getByRole("link", {
				name: "https://meet.example/exam (opens in a new tab)",
			}),
		).toHaveAttribute("target", "_blank");
		expect(row("ILT 1")).toHaveTextContent("Today, Fri 25 Sep");
		expect(
			within(
				within(row("Exam sitting")).getByRole("list", {
					name: /^Recruits in/,
				}),
			)
				.getAllByRole("listitem")
				.map((member) => member.textContent),
		).toEqual(["Ben Reyes", "Ella Cruz"]);
	});

	it("offers edit and cancel on an upcoming session, and attendance only once it is held", () => {
		show();
		const ahead = within(row("Exam sitting"));
		ahead.getByRole("button", { name: "Edit Exam sitting, Fri 2 Oct" });
		expect(
			ahead.getByRole("button", {
				name: "Cancel session Exam sitting, Fri 2 Oct",
			}),
		).toHaveAttribute("data-variant", "destructive");
		expect(ahead.queryByRole("button", { name: /Mark attendance/ })).toBeNull();

		const today = within(row("ILT 1"));
		today.getByRole("button", { name: /^Edit/ });
		today.getByRole("button", { name: /^Cancel session/ });
		today.getByRole("button", { name: /^Mark attendance/ });

		const past = within(row("MTM debriefing"));
		expect(past.queryByRole("button", { name: /^Edit/ })).toBeNull();
		expect(past.queryByRole("button", { name: /^Cancel session/ })).toBeNull();
		past.getByRole("button", { name: /^Mark attendance/ });
	});

	it("shows who attended a session held before today", () => {
		show();
		const members = within(row("MTM debriefing")).getAllByRole("listitem");
		expect(members.map((member) => member.textContent)).toEqual([
			"Dan Uydidn’t attend",
			"Ella Cruzattended",
		]);
	});

	it("reads a session held today as unmarked until someone came", () => {
		show();
		expect(
			within(row("ILT 1")).getByRole("list", { name: /^Recruits in/ }),
		).toHaveTextContent(/^Carla Lim$/);
	});

	it("draws one quiet line for each empty section", () => {
		show({ sessions: { upcoming: [], past: [], choices: sessions.choices } });
		expect(section("Upcoming")).toHaveTextContent("No sessions coming up.");
		expect(section("Past")).toHaveTextContent("No sessions held yet.");
	});

	describe("scheduling", () => {
		it("sends the requirement, the day, the place and the recruits ticked", async () => {
			const { user, onSchedule } = show();
			await user.click(
				screen.getByRole("button", { name: "Schedule a session" }),
			);
			await pickRequirement(user, "Exam sitting");
			setDate("2026-10-16");
			setTime("14:30");
			await user.type(screen.getByLabelText("Place"), "  Makati ");
			await user.type(
				screen.getByLabelText("Meeting link"),
				" https://meet.example/abc ",
			);
			await user.click(screen.getByRole("checkbox", { name: /^Fe Santos/ }));
			await user.click(screen.getByRole("checkbox", { name: /^Ben Reyes/ }));
			await user.click(screen.getByRole("button", { name: "Schedule" }));

			expect(onSchedule).toHaveBeenCalledExactlyOnceWith({
				sessionId: expect.stringMatching(UUID),
				itemId: "exam-sitting",
				heldOn: "2026-10-16",
				startsAt: "14:30",
				place: "Makati",
				meetingLink: "https://meet.example/abc",
				recruitIds: [BEN, FE],
			});
			expect(screen.queryByRole("dialog")).toBeNull();
			expect(toasted).toHaveBeenCalledExactlyOnceWith(
				"Session scheduled for Fri, 16 Oct.",
			);
		});

		it("sends one session id with every press from one open, and a new one from the next open", async () => {
			const onSchedule = vi
				.fn<SessionScheduleProps["onSchedule"]>()
				.mockRejectedValueOnce(new Error("offline"))
				.mockResolvedValue({ ok: true, sessionId: "new" });
			const { user } = show({ onSchedule });
			const schedule = async () => {
				await user.click(
					screen.getByRole("button", { name: "Schedule a session" }),
				);
				await pickRequirement(user, "Exam sitting");
				setDate("2026-10-16");
				await user.click(screen.getByRole("checkbox", { name: /^Fe Santos/ }));
				await user.click(screen.getByRole("button", { name: "Schedule" }));
			};
			await schedule();
			// the first press failed in flight: the dialog stays, and the retry is the same session
			await user.click(screen.getByRole("button", { name: "Schedule" }));
			expect(screen.queryByRole("dialog")).toBeNull();
			await schedule();

			const sent = onSchedule.mock.calls.map(([entry]) => entry.sessionId);
			expect(sent).toHaveLength(3);
			expect(sent[0]).toMatch(UUID);
			expect(sent[1]).toBe(sent[0]);
			expect(sent[2]).toMatch(UUID);
			expect(sent[2]).not.toBe(sent[0]);
		});

		it("sends a blank time, place and link as none", async () => {
			const { user, onSchedule } = show();
			await user.click(
				screen.getByRole("button", { name: "Schedule a session" }),
			);
			await pickRequirement(user, "Exam sitting");
			setDate("2026-10-16");
			await user.click(screen.getByRole("checkbox", { name: /^Fe Santos/ }));
			await user.click(screen.getByRole("button", { name: "Schedule" }));
			expect(onSchedule).toHaveBeenCalledWith(
				expect.objectContaining({
					startsAt: null,
					place: null,
					meetingLink: null,
				}),
			);
		});

		it("marks a recruit down for another session with its day, one who never signed in, and one not on the app", async () => {
			const { user } = show();
			await user.click(
				screen.getByRole("button", { name: "Schedule a session" }),
			);
			await pickRequirement(user, "Exam sitting");
			const list = screen.getByRole("group", { name: "Recruits" });
			expect(
				within(list)
					.getAllByRole("checkbox")
					.map((box) => box.closest("label")?.textContent),
			).toEqual([
				"Ben Reyesdown for Fri, 2 Oct",
				"Ella Cruzdown for Fri, 2 Oct",
				"Fe Santoshasn’t signed in yet",
				"Gio Tandown for Fri, 9 Oct",
				"Hana Ocamponot on the app",
			]);
		});

		it("says so when nobody owes the requirement", async () => {
			const { user } = show();
			await user.click(
				screen.getByRole("button", { name: "Schedule a session" }),
			);
			await pickRequirement(user, "ILT 1");
			screen.getByText("Nobody owes this requirement right now.");
		});

		it("holds a submit missing its fields, marking each and focusing the first", async () => {
			const { user, onSchedule } = show();
			await user.click(
				screen.getByRole("button", { name: "Schedule a session" }),
			);
			await user.click(screen.getByRole("button", { name: "Schedule" }));

			expect(onSchedule).not.toHaveBeenCalled();
			const requirement = screen.getByRole("combobox", {
				name: /Requirement/,
			});
			expect(requirement).toHaveAccessibleDescription("Pick a requirement.");
			expect(requirement).toHaveFocus();
			expect(screen.getByLabelText("Date")).toHaveAccessibleDescription(
				"Pick a date.",
			);
			screen.getByText("Tick at least one recruit.");
		});

		it("names who is already down for a session and moves them on the offer", async () => {
			const onSchedule = vi
				.fn<SessionScheduleProps["onSchedule"]>()
				.mockResolvedValueOnce({
					ok: false,
					reason: "already_scheduled",
					held: [
						{
							recruitId: GIO,
							name: "Gio Tan",
							sessionId: "session-other",
							heldOn: "2026-10-09",
						},
					],
				})
				.mockResolvedValueOnce({ ok: true, sessionId: "new" });
			const { user } = show({ onSchedule });
			await user.click(
				screen.getByRole("button", { name: "Schedule a session" }),
			);
			await pickRequirement(user, "Exam sitting");
			setDate("2026-10-16");
			await user.click(screen.getByRole("checkbox", { name: /^Gio Tan/ }));
			await user.click(screen.getByRole("button", { name: "Schedule" }));

			const list = screen.getByRole("group", { name: "Recruits" });
			expect(list).toHaveAccessibleDescription(
				"Gio Tan is already down for Fri, 9 Oct.",
			);
			await user.click(
				screen.getByRole("button", { name: "Move them to this session" }),
			);
			expect(onSchedule).toHaveBeenLastCalledWith({
				// the refused press and the move are one session
				sessionId: onSchedule.mock.calls[0]?.[0].sessionId,
				itemId: "exam-sitting",
				heldOn: "2026-10-16",
				startsAt: null,
				place: null,
				meetingLink: null,
				recruitIds: [GIO],
				move: true,
			});
			expect(screen.queryByRole("dialog")).toBeNull();
		});

		it("draws a recruit who has done the requirement beside the tick list", async () => {
			const onSchedule = vi.fn<SessionScheduleProps["onSchedule"]>(
				async () => ({
					ok: false,
					reason: "already_done",
					done: [{ recruitId: FE, name: "Fe Santos" }],
				}),
			);
			const { user } = show({ onSchedule });
			await user.click(
				screen.getByRole("button", { name: "Schedule a session" }),
			);
			await pickRequirement(user, "Exam sitting");
			setDate("2026-10-16");
			await user.click(screen.getByRole("checkbox", { name: /^Fe Santos/ }));
			await user.click(screen.getByRole("button", { name: "Schedule" }));
			expect(
				screen.getByRole("group", { name: "Recruits" }),
			).toHaveAccessibleDescription(
				"Fe Santos has done this already. Untick them first.",
			);
			expect(
				screen.queryByRole("button", { name: "Move them to this session" }),
			).toBeNull();
		});

		it("draws a requirement that no longer takes a date at the requirement", async () => {
			const onSchedule = vi.fn<SessionScheduleProps["onSchedule"]>(
				async () => ({ ok: false, reason: "not_dated" }),
			);
			const { user } = show({ onSchedule });
			await user.click(
				screen.getByRole("button", { name: "Schedule a session" }),
			);
			await pickRequirement(user, "Exam sitting");
			setDate("2026-10-16");
			await user.click(screen.getByRole("checkbox", { name: /^Fe Santos/ }));
			await user.click(screen.getByRole("button", { name: "Schedule" }));
			expect(
				screen.getByRole("combobox", { name: /Requirement/ }),
			).toHaveAccessibleDescription(
				"That requirement no longer takes a date. Reload the page, then try again.",
			);
		});

		it.each([
			"meet.example",
			"https://localhost",
			"https://meet",
			"https://10.0.0.1",
		])(
			"holds a link the write would refuse, %s, at the link box",
			async (typed) => {
				const { user, onSchedule } = show();
				await user.click(
					screen.getByRole("button", { name: "Schedule a session" }),
				);
				await pickRequirement(user, "Exam sitting");
				setDate("2026-10-16");
				await user.type(screen.getByLabelText("Meeting link"), typed);
				await user.click(screen.getByRole("checkbox", { name: /^Fe Santos/ }));
				await user.click(screen.getByRole("button", { name: "Schedule" }));

				expect(onSchedule).not.toHaveBeenCalled();
				const link = screen.getByLabelText("Meeting link");
				expect(link).toHaveAccessibleDescription(
					"Enter a link starting http:// or https://.",
				);
				expect(link).toHaveFocus();
			},
		);

		it("holds a career preview missing its time and its place or link, marking all three at once", async () => {
			const { user, onSchedule } = show();
			await user.click(
				screen.getByRole("button", { name: "Schedule a session" }),
			);
			await pickRequirement(user, "Career preview");
			setDate("2026-10-16");
			await user.click(screen.getByRole("checkbox", { name: /^Hana Ocampo/ }));
			await user.click(screen.getByRole("button", { name: "Schedule" }));

			expect(onSchedule).not.toHaveBeenCalled();
			const time = screen.getByLabelText("Start time");
			expect(time).toHaveAccessibleDescription(
				"A career preview needs a start time.",
			);
			expect(time).toHaveFocus();
			const where = "A career preview needs a place, a meeting link, or both.";
			expect(screen.getByLabelText("Place")).toHaveAccessibleDescription(where);
			expect(screen.getByLabelText("Meeting link")).toHaveAccessibleDescription(
				where,
			);

			setTime("14:00");
			expect(time).not.toHaveAttribute("aria-invalid");
			await user.type(
				screen.getByLabelText("Meeting link"),
				"https://meet.example/cp",
			);
			expect(screen.getByLabelText("Place")).not.toHaveAttribute(
				"aria-invalid",
			);
			await user.click(screen.getByRole("button", { name: "Schedule" }));
			expect(onSchedule).toHaveBeenCalledWith(
				expect.objectContaining({
					itemId: "career-preview-attended",
					startsAt: "14:00",
					place: null,
					meetingLink: "https://meet.example/cp",
				}),
			);
		});

		it("asks no time or place of another requirement", async () => {
			const { user, onSchedule } = show();
			await user.click(
				screen.getByRole("button", { name: "Schedule a session" }),
			);
			await pickRequirement(user, "Exam sitting");
			setDate("2026-10-16");
			await user.click(screen.getByRole("checkbox", { name: /^Fe Santos/ }));
			await user.click(screen.getByRole("button", { name: "Schedule" }));
			expect(onSchedule).toHaveBeenCalledOnce();
		});

		it("marks a bad link invalid before focus lands on it", async () => {
			const { user } = show();
			await user.click(
				screen.getByRole("button", { name: "Schedule a session" }),
			);
			await pickRequirement(user, "Exam sitting");
			setDate("2026-10-16");
			const link = screen.getByLabelText("Meeting link");
			await user.type(link, "meet");
			await user.click(screen.getByRole("checkbox", { name: /^Fe Santos/ }));
			const seen: (string | null)[] = [];
			link.addEventListener("focus", () =>
				seen.push(link.getAttribute("aria-invalid")),
			);
			await user.click(screen.getByRole("button", { name: "Schedule" }));
			expect(seen).toEqual(["true"]);
		});

		it("hands focus back to Schedule a session when the form is cancelled", async () => {
			const { user } = show();
			await user.click(
				screen.getByRole("button", { name: "Schedule a session" }),
			);
			await user.click(screen.getByRole("button", { name: "Cancel" }));
			expect(
				screen.getByRole("button", { name: "Schedule a session" }),
			).toHaveFocus();
		});

		it("draws a missing start time at the time box, and focuses it", async () => {
			const onSchedule = vi.fn<SessionScheduleProps["onSchedule"]>(
				async () => ({ ok: false, reason: "starts_at_required" }),
			);
			const { user } = show({ onSchedule });
			await user.click(
				screen.getByRole("button", { name: "Schedule a session" }),
			);
			await pickRequirement(user, "Exam sitting");
			setDate("2026-10-16");
			await user.click(screen.getByRole("checkbox", { name: /^Fe Santos/ }));
			await user.click(screen.getByRole("button", { name: "Schedule" }));

			const time = screen.getByLabelText("Start time");
			expect(time).toHaveAccessibleDescription(
				"A career preview needs a start time.",
			);
			expect(time).toHaveAttribute("aria-invalid", "true");
			expect(time).toHaveFocus();
			expect(screen.getByLabelText("Place")).not.toHaveAttribute(
				"aria-invalid",
			);
		});

		it("draws a missing place or link at both boxes, and focuses the place", async () => {
			const onSchedule = vi.fn<SessionScheduleProps["onSchedule"]>(
				async () => ({ ok: false, reason: "place_or_link_required" }),
			);
			const { user } = show({ onSchedule });
			await user.click(
				screen.getByRole("button", { name: "Schedule a session" }),
			);
			await pickRequirement(user, "Exam sitting");
			setDate("2026-10-16");
			setTime("14:00");
			await user.click(screen.getByRole("checkbox", { name: /^Fe Santos/ }));
			await user.click(screen.getByRole("button", { name: "Schedule" }));

			const wording =
				"A career preview needs a place, a meeting link, or both.";
			const place = screen.getByLabelText("Place");
			expect(place).toHaveAccessibleDescription(wording);
			expect(screen.getByLabelText("Meeting link")).toHaveAccessibleDescription(
				wording,
			);
			expect(place).toHaveFocus();
			expect(screen.getByLabelText("Start time")).not.toHaveAttribute(
				"aria-invalid",
			);

			await user.type(place, "Makati");
			expect(place).not.toHaveAttribute("aria-invalid");
		});
	});

	describe("editing", () => {
		it("opens on the session and sends its day, time, place, link and batch", async () => {
			const { user, onEdit } = show();
			await user.click(
				screen.getByRole("button", { name: "Edit Exam sitting, Fri 2 Oct" }),
			);
			const dialog = within(screen.getByRole("dialog"));
			dialog.getByText("Exam sitting");
			expect(dialog.queryByRole("combobox")).toBeNull();
			expect(dialog.getByLabelText("Date")).toHaveValue("2026-10-02");
			expect(dialog.getByLabelText("Start time")).toHaveValue("14:00");
			expect(dialog.getByLabelText("Meeting link")).toHaveValue(
				"https://meet.example/exam",
			);
			const place = dialog.getByLabelText("Place");
			expect(place).toHaveValue("Makati");
			expect(
				dialog.getByRole("checkbox", { name: /^Ben Reyes/ }),
			).toBeChecked();
			// their own session is not another one to be down for
			expect(
				dialog.getByRole("checkbox", { name: /^Ben Reyes/ }).closest("label"),
			).toHaveTextContent(/^Ben Reyes$/);

			await user.clear(place);
			await user.type(place, "Ortigas");
			await user.click(dialog.getByRole("checkbox", { name: /^Fe Santos/ }));
			await user.click(dialog.getByRole("button", { name: "Save" }));
			expect(onEdit).toHaveBeenCalledExactlyOnceWith({
				sessionId: examSitting.id,
				heldOn: "2026-10-02",
				startsAt: "14:00",
				place: "Ortigas",
				meetingLink: "https://meet.example/exam",
				recruitIds: [BEN, ELLA, FE],
			});
			// an edit shows on its own row, so it reports nothing
			expect(screen.queryByRole("dialog")).toBeNull();
			expect(toasted).not.toHaveBeenCalled();
		});

		it("holds the save until something changed", async () => {
			const { user, onEdit } = show();
			await user.click(
				screen.getByRole("button", { name: "Edit Exam sitting, Fri 2 Oct" }),
			);
			const save = screen.getByRole("button", { name: "Save" });
			expect(save).toHaveAttribute("aria-disabled", "true");
			await user.click(save);
			expect(onEdit).not.toHaveBeenCalled();
		});

		it("draws a session held since the page loaded beside the save", async () => {
			const onEdit = vi.fn<SessionScheduleProps["onEdit"]>(async () => ({
				ok: false,
				reason: "session_past",
			}));
			const { user } = show({ onEdit });
			await user.click(
				screen.getByRole("button", { name: "Edit Exam sitting, Fri 2 Oct" }),
			);
			setDate("2026-10-03");
			await user.click(screen.getByRole("button", { name: "Save" }));
			expect(
				screen.getByRole("button", { name: "Save" }),
			).toHaveAccessibleDescription(
				"This session has been held. Mark attendance instead.",
			);
		});

		it("moves a recruit on the offer with the edit", async () => {
			const onEdit = vi
				.fn<SessionScheduleProps["onEdit"]>()
				.mockResolvedValueOnce({
					ok: false,
					reason: "already_scheduled",
					held: [
						{
							recruitId: GIO,
							name: "Gio Tan",
							sessionId: "session-other",
							heldOn: "2026-10-09",
						},
					],
				})
				.mockResolvedValueOnce({ ok: true });
			const { user } = show({ onEdit });
			await user.click(
				screen.getByRole("button", { name: "Edit Exam sitting, Fri 2 Oct" }),
			);
			await user.click(screen.getByRole("checkbox", { name: /^Gio Tan/ }));
			await user.click(screen.getByRole("button", { name: "Save" }));
			await user.click(
				screen.getByRole("button", { name: "Move them to this session" }),
			);
			expect(onEdit).toHaveBeenLastCalledWith(
				expect.objectContaining({
					sessionId: examSitting.id,
					recruitIds: [BEN, ELLA, GIO],
					move: true,
				}),
			);
		});
	});

	describe("cancelling", () => {
		it("cancels the session once confirmed", async () => {
			const { user, onCancel } = show();
			await user.click(
				screen.getByRole("button", {
					name: "Cancel session Exam sitting, Fri 2 Oct",
				}),
			);
			const dialog = within(screen.getByRole("dialog"));
			dialog.getByText(
				"Exam sitting on Fri 2 Oct goes, and 2 recruits with it. Nothing they have done changes.",
			);
			await user.click(dialog.getByRole("button", { name: "Cancel session" }));
			expect(onCancel).toHaveBeenCalledExactlyOnceWith({
				sessionId: examSitting.id,
			});
		});

		it("draws a refused cancel beside its press", async () => {
			const onCancel = vi.fn<SessionScheduleProps["onCancel"]>(async () => ({
				ok: false,
				reason: "unknown_session",
			}));
			const { user } = show({ onCancel });
			await user.click(
				screen.getByRole("button", {
					name: "Cancel session Exam sitting, Fri 2 Oct",
				}),
			);
			await user.click(
				within(screen.getByRole("dialog")).getByRole("button", {
					name: "Cancel session",
				}),
			);
			expect(
				within(screen.getByRole("dialog")).getByRole("button", {
					name: "Cancel session",
				}),
			).toHaveAccessibleDescription("This session is gone. Reload the page.");
		});
	});

	describe("marking attendance", () => {
		it("hands focus back to the row's Mark attendance when closed", async () => {
			const { user } = show();
			const press = screen.getByRole("button", {
				name: /^Mark attendance MTM/,
			});
			await user.click(press);
			await user.click(screen.getByRole("button", { name: "Cancel" }));
			expect(press).toHaveFocus();
		});

		it("sends the members ticked as having come", async () => {
			const { user, onMarkAttendance } = show();
			await user.click(
				screen.getByRole("button", { name: /^Mark attendance ILT 1/ }),
			);
			await user.click(screen.getByRole("checkbox", { name: "Carla Lim" }));
			await user.click(screen.getByRole("button", { name: "Save" }));
			expect(onMarkAttendance).toHaveBeenCalledExactlyOnceWith({
				sessionId: iltToday.id,
				attended: [CARLA],
			});
		});

		it("keeps a member marked before ticked, and sends them with the rest", async () => {
			const { user, onMarkAttendance } = show();
			await user.click(
				screen.getByRole("button", { name: /^Mark attendance MTM/ }),
			);
			const ella = screen.getByRole("checkbox", { name: /^Ella Cruz/ });
			expect(ella).toBeChecked();
			expect(ella).toBeDisabled();
			await user.click(screen.getByRole("checkbox", { name: "Dan Uy" }));
			await user.click(screen.getByRole("button", { name: "Save" }));
			expect(onMarkAttendance).toHaveBeenCalledWith({
				sessionId: debriefing.id,
				attended: [DAN, ELLA],
			});
		});

		it("draws a refused mark beside its press", async () => {
			const onMarkAttendance = vi.fn<SessionScheduleProps["onMarkAttendance"]>(
				async () => ({ ok: false, reason: "session_not_held" }),
			);
			const { user } = show({ onMarkAttendance });
			await user.click(
				screen.getByRole("button", { name: /^Mark attendance ILT 1/ }),
			);
			await user.click(screen.getByRole("checkbox", { name: "Carla Lim" }));
			await user.click(screen.getByRole("button", { name: "Save" }));
			expect(
				screen.getByRole("button", { name: "Save" }),
			).toHaveAccessibleDescription(
				"This session hasn’t been held yet. Mark attendance on the day or after.",
			);
		});
	});
});
