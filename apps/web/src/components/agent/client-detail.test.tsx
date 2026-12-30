// @vitest-environment jsdom
import "@/testing/dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { Occupation } from "@/activity/catalogue.server";
import type { ClientPage } from "@/clients/clients.server";
import type { HelperChoice } from "@/team/helper-choices";
import { ClientDetail, type ClientDetailProps } from "./client-detail";

// the router is the route seat's; the page only has to name where its way back goes
vi.mock("@tanstack/react-router", () => ({
	Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
		<a href={to} {...props}>
			{children}
		</a>
	),
}));

const OCCUPATIONS: Occupation[] = [
	{ id: "doctor", name: "Doctor" },
	{ id: "nurse", name: "Nurse" },
];

const UM: HelperChoice = { agentCode: "0022222", name: "Katrina Uy" };

/** past the grace days, so the open month runs 1–14 April */
const TODAY = "2026-04-14";

const CLIENT: ClientPage = {
	id: "4b0c1e2f-8a7d-4c3b-9e15-6d2a7f0b3c48",
	alias: "Dr. Mango",
	occupation: "Doctor",
	occupationId: "doctor",
	occupationOther: null,
	warmth: "warm",
	referrerAlias: "Ate Liza",
	scheduledOn: "2026-04-08",
	status: "scheduled",
	moves: [],
	next: ["presented", "closed", "submitted"],
	occupations: OCCUPATIONS,
	um: UM,
};

const PRESENTED = {
	activityId: "3f1a8c26-5b4e-4a2f-9d77-2c1f6b0e8a91",
	step: "presented",
	date: "2026-04-09",
	helpedBy: "0022222",
	correctable: true,
} as const;

type Writes = Pick<
	ClientDetailProps,
	"onPresent" | "onMove" | "onSaveDetails" | "onCorrectMove" | "onRemoveMove"
>;

const saves = (): Writes => ({
	onPresent: vi.fn(async () => ({ ok: true }) as const),
	onMove: vi.fn(async () => ({ ok: true }) as const),
	onSaveDetails: vi.fn(async () => ({ ok: true }) as const),
	onCorrectMove: vi.fn(async () => ({ ok: true }) as const),
	onRemoveMove: vi.fn(async () => ({ ok: true }) as const),
});

function mount(over: Partial<ClientPage> = {}, writes: Partial<Writes> = {}) {
	const user = userEvent.setup();
	const all = { ...saves(), ...writes };
	render(
		<ClientDetail client={{ ...CLIENT, ...over }} today={TODAY} {...all} />,
	);
	return { user, ...all };
}

const press = (name: string | RegExp) => screen.getByRole("button", { name });
const date = () => screen.getByLabelText("Date");
const save = () => screen.getByRole("button", { name: "Save" });
const withUm = () => screen.getByRole("checkbox", { name: /^With UM/ });

describe("ClientDetail", () => {
	it("offers every step the client has not reached, each on its own", () => {
		mount();

		press("Presentation");
		press("Close");
		press("Submit");
	});

	it("records one dated move per press, and nothing behind it", async () => {
		const onMove = vi.fn(async () => ({ ok: true }) as const);
		const { user } = mount({}, { onMove });

		await user.click(press("Submit"));
		fireEvent.change(date(), { target: { value: "2026-04-11" } });
		await user.click(save());

		expect(onMove).toHaveBeenCalledTimes(1);
		expect(onMove).toHaveBeenCalledWith({
			step: "submitted",
			date: "2026-04-11",
		});
	});

	it("dates Close on the day the agent picks, not on the day they pressed", async () => {
		const onMove = vi.fn(async () => ({ ok: true }) as const);
		const { user } = mount({}, { onMove });

		await user.click(press("Close"));
		fireEvent.change(date(), { target: { value: "2026-04-10" } });
		await user.click(save());

		expect(onMove).toHaveBeenCalledWith({ step: "closed", date: "2026-04-10" });
	});

	it("takes the day, whether the um was there and the client's details at a presentation", async () => {
		const onPresent = vi.fn(async () => ({ ok: true }) as const);
		const { user } = mount({}, { onPresent });

		await user.click(press("Presentation"));
		fireEvent.change(date(), { target: { value: "2026-04-09" } });
		await user.click(withUm());
		await user.click(screen.getByRole("radio", { name: "Nurse" }));
		await user.click(save());

		expect(onPresent).toHaveBeenCalledWith({
			date: "2026-04-09",
			helpedBy: "0022222",
			details: {
				alias: "Dr. Mango",
				occupationId: "nurse",
				occupationOther: undefined,
				warmth: "warm",
				referrerAlias: "Ate Liza",
			},
		});
	});

	it("names the um the tick credits", async () => {
		const { user } = mount();

		await user.click(press("Presentation"));

		expect(withUm()).toHaveAccessibleName("With UM Katrina Uy");
		expect(withUm()).not.toBeChecked();
	});

	it("draws no tick where there is no um to credit", async () => {
		const { user } = mount({ um: null });

		await user.click(press("Presentation"));

		expect(screen.queryByRole("checkbox")).toBeNull();
	});

	it("credits nobody where the agent leaves the tick alone", async () => {
		const onPresent = vi.fn(async () => ({ ok: true }) as const);
		const { user } = mount({}, { onPresent });

		await user.click(press("Presentation"));
		await user.click(save());

		expect(onPresent).toHaveBeenCalledWith(
			expect.objectContaining({ date: TODAY, helpedBy: undefined }),
		);
	});

	it("warns against a real name at the box the alias is typed in", async () => {
		const { user } = mount();

		await user.click(press("Presentation"));

		const alias = screen.getByLabelText("Client");
		expect(alias).toHaveValue("Dr. Mango");
		expect(alias).toHaveAccessibleDescription(
			/Never put your client's real name/,
		);
	});

	it("opens the details from the pencil beside the heading", async () => {
		const { user } = mount();

		const heading = screen.getByRole("heading", { level: 1 });
		const pencil = press("Edit details");
		expect(pencil.parentElement).toBe(heading.parentElement);
		await user.click(pencil);
		expect(screen.getByLabelText("Client")).toHaveValue(CLIENT.alias);
	});

	it("carries the same warning on the edit the details have of their own", async () => {
		const { user, onSaveDetails } = mount();

		await user.click(press("Edit details"));
		const alias = screen.getByLabelText("Client");
		expect(alias).toHaveAccessibleDescription(
			/Never put your client's real name/,
		);

		await user.clear(alias);
		await user.type(alias, "Doc from the gym");
		await user.click(save());

		expect(onSaveDetails).toHaveBeenCalledWith(
			expect.objectContaining({ alias: "Doc from the gym" }),
		);
	});

	it("offers a correction on a move the open month still holds", async () => {
		const onCorrectMove = vi.fn(async () => ({ ok: true }) as const);
		const { user } = mount(
			{
				moves: [PRESENTED],
				next: ["closed", "submitted"],
				status: "presented",
			},
			{ onCorrectMove },
		);

		// the value is the control: the day it happened is what opens the fix
		screen.getByText("Thu, 9 Apr");
		screen.getByText("with Katrina Uy");
		await user.click(press(/^Correct Presented/));
		fireEvent.change(date(), { target: { value: "2026-04-10" } });
		await user.click(save());

		expect(onCorrectMove).toHaveBeenCalledWith({
			activityId: PRESENTED.activityId,
			date: "2026-04-10",
			helpedBy: "0022222",
		});
	});

	it("starts a correction ticked where the um was tagged, and unticking clears it", async () => {
		const onCorrectMove = vi.fn(async () => ({ ok: true }) as const);
		const { user } = mount(
			{ moves: [PRESENTED], next: ["closed", "submitted"] },
			{ onCorrectMove },
		);

		await user.click(press(/^Correct Presented/));
		expect(withUm()).toBeChecked();
		await user.click(withUm());
		await user.click(save());

		expect(onCorrectMove).toHaveBeenCalledWith({
			activityId: PRESENTED.activityId,
			date: PRESENTED.date,
			helpedBy: undefined,
		});
	});

	it("starts an older tag of another agent unticked, so saving clears it", async () => {
		const onCorrectMove = vi.fn(async () => ({ ok: true }) as const);
		const { user } = mount(
			{
				moves: [{ ...PRESENTED, helpedBy: "0011111" }],
				next: ["closed", "submitted"],
			},
			{ onCorrectMove },
		);

		await user.click(press(/^Correct Presented/));
		expect(withUm()).not.toBeChecked();
		await user.click(save());

		expect(onCorrectMove).toHaveBeenCalledWith({
			activityId: PRESENTED.activityId,
			date: PRESENTED.date,
			helpedBy: undefined,
		});
	});

	it("takes a step pressed by mistake back off, so it can be pressed again", async () => {
		const onRemoveMove = vi.fn(async () => ({ ok: true }) as const);
		const { user } = mount(
			{
				moves: [PRESENTED],
				next: ["closed", "submitted"],
				status: "presented",
			},
			{ onRemoveMove },
		);

		await user.click(press(/^Correct Presented/));
		expect(press("Remove presented")).toHaveAttribute(
			"data-variant",
			"destructive",
		);
		await user.click(press("Remove presented"));

		expect(onRemoveMove).toHaveBeenCalledWith(PRESENTED.activityId);
	});

	it("reads a move whose month has closed as the record it is, with nothing to press", () => {
		mount({
			moves: [{ ...PRESENTED, correctable: false }],
			next: ["closed", "submitted"],
			status: "presented",
		});

		screen.getByText("Thu, 9 Apr");
		expect(
			screen.queryByRole("button", { name: /^Correct Presented/ }),
		).toBeNull();
		// the steps still to come are unaffected by a move nobody may fix
		press("Close");
	});

	it("puts a finished step's day on its own line, and who helped on the next", () => {
		mount({ moves: [PRESENTED], next: ["closed", "submitted"] });

		const line = screen.getByText("Presented").parentElement as HTMLElement;
		const correcting = within(line).getByRole("button", {
			name: /^Correct Presented/,
		});
		within(correcting).getByText("Thu, 9 Apr");
		screen.getByText("with Katrina Uy");
		expect(within(line).queryByText("with Katrina Uy")).toBeNull();
		expect(line.textContent).not.toMatch(/·/);
	});

	it("keeps the day on the step's line when the month has closed on it", () => {
		mount({
			moves: [{ ...PRESENTED, correctable: false }],
			next: ["closed", "submitted"],
		});

		const line = screen.getByText("Presented").parentElement as HTMLElement;
		within(line).getByText("Thu, 9 Apr");
		expect(within(line).queryByText("with Katrina Uy")).toBeNull();
	});

	it("falls back to the code for a tag that is not the current um's", () => {
		mount({
			moves: [{ ...PRESENTED, helpedBy: "0099999" }],
			next: ["closed", "submitted"],
		});

		screen.getByText("with 0099999");
	});

	it("draws a refusal the day caused at the day, and puts the focus back in it", async () => {
		const onMove = vi.fn(
			async () => ({ ok: false, reason: "month_closed" }) as const,
		);
		const { user } = mount({}, { onMove });

		await user.click(press("Close"));
		await user.click(save());

		expect(date()).toHaveAttribute("aria-invalid", "true");
		expect(date()).toHaveAccessibleDescription(/That month is closed\./);
		expect(date()).toHaveFocus();
	});

	it("draws a refusal the tag caused at the tick, and puts the focus on it", async () => {
		const onPresent = vi.fn(
			async () => ({ ok: false, reason: "not_the_um" }) as const,
		);
		const { user } = mount({}, { onPresent });

		await user.click(press("Presentation"));
		await user.click(withUm());
		await user.click(save());

		expect(withUm()).toHaveAccessibleDescription(
			"That isn't the unit's UM any more. Reload and try again.",
		);
		expect(withUm()).toHaveFocus();
		expect(date()).not.toHaveAttribute("aria-invalid");
	});

	it("draws a refusal no control on the sheet carries beside the press", async () => {
		const onMove = vi.fn(
			async () => ({ ok: false, reason: "step_already_recorded" }) as const,
		);
		const { user } = mount({}, { onMove });

		await user.click(press("Submit"));
		await user.click(save());

		expect(save()).toHaveAccessibleDescription(/already recorded/);
		expect(date()).not.toHaveAttribute("aria-invalid");
	});

	it("leaves the sheet open on a refusal, and closes it on a save", async () => {
		const onMove = vi
			.fn<ClientDetailProps["onMove"]>()
			.mockResolvedValueOnce({ ok: false, reason: "future_day" })
			.mockResolvedValueOnce({ ok: true });
		const { user } = mount({}, { onMove });

		await user.click(press("Close"));
		await user.click(save());
		screen.getByRole("dialog");

		await user.click(save());
		expect(screen.queryByRole("dialog")).toBeNull();
		// the press survived the write, so focus comes back to the step it was made on
		expect(press("Close")).toHaveFocus();
	});

	it("says nothing of Issued anywhere on the client, whatever they have reached", async () => {
		const { user } = mount({
			moves: [
				PRESENTED,
				{
					activityId: "8c2d5e14-9b36-4f7a-8e21-5a0c3d9f7b62",
					step: "closed",
					date: "2026-04-10",
					helpedBy: null,
					correctable: true,
				},
			],
			next: ["submitted"],
			status: "closed",
		});

		expect(document.body.textContent).not.toMatch(/issued/i);
		// and the last step offers a submission, with nothing past it
		await user.click(press("Submit"));
		expect(document.body.textContent).not.toMatch(/issued/i);
	});

	it("leads with the booked meeting, and points the way back to the list", () => {
		mount();

		expect(screen.getByRole("link", { name: "Clients" })).toHaveAttribute(
			"href",
			"/agent/clients",
		);
		// the crumb names the page for navigation; the heading below it is the page's one h1
		expect(
			within(screen.getByRole("navigation", { name: "breadcrumb" })).getByText(
				"Dr. Mango",
			),
		).toHaveAttribute("aria-current", "page");
		expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
		screen.getByRole("heading", { level: 1, name: "Dr. Mango" });
		screen.getByText("Doctor");
		screen.getByText("Warm");
		screen.getByText("Referred by Ate Liza");
		within(screen.getByRole("list", { name: "Steps" })).getByText("Wed, 8 Apr");
	});
});
