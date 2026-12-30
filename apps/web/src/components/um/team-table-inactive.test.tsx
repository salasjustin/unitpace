// @vitest-environment jsdom
import "@/testing/dom";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { TeamMember, UnitTeam } from "@/team/members";
import { TeamTable } from "./team-table";

const member = (
	over: Partial<TeamMember> & { id: string; name: string },
): TeamMember => ({
	agentCode: over.id,
	status: "active",
	joined: "2024-01-15",
	invitedOn: null,
	delistedOn: null,
	inactiveSince: null,
	directs: [],
	...over,
});

const mia = member({ id: "70106921", name: "Mia Tan", joined: "2026-08-03" });
// Karina is tagged inactive: she leaves the tree, Mia is drawn under Teresita
const karina = member({
	id: "70106412",
	name: "Karina Villamor",
	joined: "2024-11-18",
	inactiveSince: "2026-12-01",
	directs: [mia],
});
const teresita = member({
	id: "70106114",
	name: "Teresita Fajardo",
	joined: "2024-02-12",
	directs: [karina],
});
const divina = member({
	id: "70105843",
	name: "Divina Grace Espino",
	joined: "2023-08-05",
});
const lorna = member({
	id: "70104001",
	name: "Lorna Aquino",
	joined: "2018-02-03",
	inactiveSince: "2026-11-12",
});

const team: UnitTeam = {
	directs: [divina, lorna, teresita],
	manager: { name: "Alex Sandoval", agentCode: "70100000" },
};

let renderResult: ReturnType<typeof render>;

function mount(over: Partial<React.ComponentProps<typeof TeamTable>> = {}) {
	const props = {
		team,
		today: "2026-12-06",
		onOpenAgent: vi.fn(),
		onSetInactive: vi.fn(async () => null),
		onSort: vi.fn(),
		...over,
	};
	renderResult = render(<TeamTable {...props} />);
	return props;
}

const activeTree = () =>
	within(screen.getByRole("table", { name: "Direct agents" }));
const namesInTree = () =>
	activeTree()
		.getAllByRole("row")
		.slice(1)
		.map((row) => row.querySelectorAll("td")[0]?.textContent);

describe("TeamTable with inactive agents", () => {
	it("draws the active tree on top and the inactive agents below, newest tag first", () => {
		mount();

		// no inactive agent in the tree, and Mia sits under Teresita rather than under Karina
		expect(namesInTree()).toEqual([
			"DEDivina Grace Espino",
			"TFTeresita Fajardo",
		]);
		expect(
			screen.getByRole("button", {
				name: "Show the 1 in Teresita Fajardo's downline",
			}),
		).toBeVisible();

		const list = within(screen.getByRole("table", { name: "Inactive agents" }));
		expect(list.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(
			["Name", "Agent code", "Joined", "Inactive since", "Actions"],
		);
		const rows = list.getAllByRole("row").slice(1);
		expect(
			rows.map((row) => row.querySelectorAll("td")[0]?.textContent),
		).toEqual(["KVKarina Villamor", "LALorna Aquino"]);
		expect(rows[0]).toHaveTextContent("1 Dec 2026");
		expect(screen.getByRole("heading", { name: "Inactive" })).toBeVisible();
		expect(screen.getByText("2 agents")).toBeVisible();
	});

	it("says No join date on a phone row, as the table says No date, for an agent with none", () => {
		mount({
			team: { ...team, directs: [divina, { ...lorna, joined: null }] },
		});

		const row = within(
			screen.getByRole("list", { name: "Inactive agents" }),
		).getByRole("listitem");
		expect(row).toHaveTextContent("No join date");
		expect(
			within(
				screen.getByRole("table", { name: "Inactive agents" }),
			).getAllByRole("row")[1],
		).toHaveTextContent("No date");
	});

	it("draws no Inactive section while nobody is tagged", () => {
		mount({ team: { ...team, directs: [divina] } });
		expect(screen.queryByRole("heading", { name: "Inactive" })).toBeNull();
		expect(screen.queryByRole("table", { name: "Inactive agents" })).toBeNull();
	});

	it("takes the tag off with Mark active, no confirmation in between", async () => {
		const user = userEvent.setup();
		const { onSetInactive } = mount();

		await user.click(
			screen.getAllByRole("button", {
				name: "Mark active Lorna Aquino",
			})[0] as HTMLElement,
		);

		expect(onSetInactive).toHaveBeenCalledWith(
			expect.objectContaining({ agentCode: lorna.agentCode }),
			false,
		);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("asks before Mark inactive, naming who their directs fall under, and writes on confirm", async () => {
		const user = userEvent.setup();
		const { onSetInactive } = mount();

		await user.click(
			screen.getByRole("button", { name: "Mark Teresita Fajardo inactive" }),
		);
		const dialog = screen.getByRole("dialog", {
			name: "Mark Teresita Fajardo inactive?",
		});
		expect(onSetInactive).not.toHaveBeenCalled();
		expect(dialog).toHaveTextContent(
			"Teresita stops counting as part of the active team.",
		);
		// Mia is Teresita's one active direct once Karina is off the tree
		expect(dialog).toHaveTextContent(
			"Their 1 direct is listed under Alex Sandoval.",
		);

		await user.click(
			within(dialog).getByRole("button", { name: "Mark inactive" }),
		);
		expect(onSetInactive).toHaveBeenCalledWith(
			expect.objectContaining({ agentCode: teresita.agentCode }),
			true,
		);
	});

	it("walks away from the confirmation with nothing written", async () => {
		const user = userEvent.setup();
		const { onSetInactive } = mount();

		await user.click(
			screen.getByRole("button", { name: "Mark Divina Grace Espino inactive" }),
		);
		await user.click(screen.getByRole("button", { name: "Cancel" }));

		expect(onSetInactive).not.toHaveBeenCalled();
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("draws no Mark inactive press, and no Inactive list, without a way to write the tag", () => {
		mount({ onSetInactive: undefined });
		expect(screen.queryByRole("button", { name: /inactive$/ })).toBeNull();
		expect(screen.queryByRole("heading", { name: "Inactive" })).toBeNull();
	});

	it("sorts each level on the heading pressed and marks the column", async () => {
		const user = userEvent.setup();
		const { onSort } = mount({ sort: { key: "joined", direction: "desc" } });

		expect(namesInTree()).toEqual([
			"TFTeresita Fajardo",
			"DEDivina Grace Espino",
		]);
		expect(
			activeTree().getByRole("columnheader", { name: "Joined" }),
		).toHaveAttribute("aria-sort", "descending");
		expect(
			activeTree().getByRole("columnheader", { name: "Manpower" }),
		).not.toHaveAttribute("aria-sort");

		await user.click(screen.getByRole("button", { name: "Manpower" }));
		expect(onSort).toHaveBeenCalledWith("manpower");
	});

	it("sorts on Manpower, the larger downline first when descending", () => {
		mount({ sort: { key: "manpower", direction: "desc" } });
		expect(namesInTree()).toEqual([
			"TFTeresita Fajardo",
			"DEDivina Grace Espino",
		]);
	});

	it("finds an inactive agent by the search, and counts only the tree's matches", async () => {
		const user = userEvent.setup();
		mount();

		await user.type(
			screen.getByRole("textbox", { name: "Search the team" }),
			"lorna",
		);

		// the count answers the tree, which says no one matches; the Inactive list below shows Lorna
		expect(screen.getByRole("status")).toHaveTextContent("0 matches");
		expect(
			activeTree().getByText("No one matches that search."),
		).toBeInTheDocument();
		const list = within(screen.getByRole("table", { name: "Inactive agents" }));
		expect(list.getAllByRole("row")).toHaveLength(2);
	});
});

/** a write held open until the test settles it */
function heldWrite() {
	let settle: (refusal: string | null) => void = () => {};
	const write = vi.fn(
		() =>
			new Promise<string | null>((resolve) => {
				settle = resolve;
			}),
	);
	return { write, settle: (refusal: string | null) => settle(refusal) };
}

const markActiveIn = (name: string) =>
	within(screen.getByRole("table", { name: "Inactive agents" })).getByRole(
		"button",
		{ name: new RegExp(`^(Mark active|Marking…) ${name}$`) },
	);

describe("TeamTable, Mark active on the Inactive list", () => {
	it("holds the press while its write is in flight, so a second press writes nothing", async () => {
		const user = userEvent.setup();
		const { write, settle } = heldWrite();
		mount({ onSetInactive: write });

		await user.click(markActiveIn("Lorna Aquino"));
		await user.click(markActiveIn("Lorna Aquino"));
		await user.click(markActiveIn("Karina Villamor"));

		expect(write).toHaveBeenCalledTimes(1);
		expect(markActiveIn("Lorna Aquino")).toHaveTextContent("Marking…");
		expect(markActiveIn("Lorna Aquino")).toHaveAttribute(
			"aria-disabled",
			"true",
		);
		// the other rows are held too, and look it; the pressed one says Marking instead
		expect(markActiveIn("Karina Villamor")).toHaveAttribute(
			"aria-disabled",
			"true",
		);
		expect(markActiveIn("Karina Villamor")).toHaveClass(
			"opacity-(--overlay-disabled)",
		);
		expect(markActiveIn("Lorna Aquino")).not.toHaveClass(
			"opacity-(--overlay-disabled)",
		);
		await act(async () => settle(null));
		expect(markActiveIn("Karina Villamor")).not.toHaveClass(
			"opacity-(--overlay-disabled)",
		);
	});

	it("draws a refusal beside the press that earned it", async () => {
		const user = userEvent.setup();
		mount({
			onSetInactive: vi.fn(async () => "That agent has left the unit."),
		});

		await user.click(markActiveIn("Lorna Aquino"));

		const press = markActiveIn("Lorna Aquino");
		expect(
			await within(press.closest("td") as HTMLElement).findByText(
				"That agent has left the unit.",
			),
		).toBeInTheDocument();
		expect(press).toHaveAccessibleDescription("That agent has left the unit.");
		expect(press).toHaveAttribute("aria-disabled", "false");
	});

	it("says a write that threw didn't save", async () => {
		const user = userEvent.setup();
		mount({
			onSetInactive: vi.fn(async () => {
				throw new Error("offline");
			}),
		});

		await user.click(markActiveIn("Lorna Aquino"));

		expect(
			await within(
				markActiveIn("Lorna Aquino").closest("td") as HTMLElement,
			).findByText("That didn’t save. Try again."),
		).toBeInTheDocument();
	});

	it("lands focus on the Inactive heading once the row leaves, and says so", async () => {
		const user = userEvent.setup();
		const props = mount();
		const { rerender } = renderResult;

		await user.click(markActiveIn("Lorna Aquino"));
		rerender(
			<TeamTable
				{...props}
				team={{
					...team,
					directs: [divina, { ...lorna, inactiveSince: null }, teresita],
				}}
			/>,
		);

		await waitFor(() =>
			expect(screen.getByRole("heading", { name: "Inactive" })).toHaveFocus(),
		);
		expect(screen.getByText("Lorna Aquino is active again.")).toHaveAttribute(
			"aria-live",
			"polite",
		);
	});

	it("lands focus on the search once the last inactive agent leaves the list", async () => {
		const user = userEvent.setup();
		const solo = { ...team, directs: [divina, lorna] };
		const props = mount({ team: solo });
		const { rerender } = renderResult;

		await user.click(markActiveIn("Lorna Aquino"));
		rerender(
			<TeamTable
				{...props}
				team={{ ...solo, directs: [divina, { ...lorna, inactiveSince: null }] }}
			/>,
		);

		await waitFor(() =>
			expect(
				screen.getByRole("textbox", { name: "Search the team" }),
			).toHaveFocus(),
		);
		expect(screen.queryByRole("heading", { name: "Inactive" })).toBeNull();
	});
});

describe("TeamTable, Mark inactive confirmed", () => {
	it("lands focus on the Inactive heading once the agent has moved there, and says so", async () => {
		const user = userEvent.setup();
		const props = mount();
		const { rerender } = renderResult;

		await user.click(
			screen.getByRole("button", { name: "Mark Divina Grace Espino inactive" }),
		);
		await user.click(
			within(screen.getByRole("dialog")).getByRole("button", {
				name: "Mark inactive",
			}),
		);
		rerender(
			<TeamTable
				{...props}
				team={{
					...team,
					directs: [
						{ ...divina, inactiveSince: "2026-12-06" },
						lorna,
						teresita,
					],
				}}
			/>,
		);

		await waitFor(() =>
			expect(screen.getByRole("heading", { name: "Inactive" })).toHaveFocus(),
		);
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(
			screen.getByText("Divina Grace Espino moved to Inactive."),
		).toBeInTheDocument();
	});

	it("lands focus on the search, and says nothing, when the search hides the agent it moved", async () => {
		const user = userEvent.setup();
		const props = mount();
		const { rerender } = renderResult;

		// Teresita is drawn only because Mia, under her, matches
		await user.type(
			screen.getByRole("textbox", { name: "Search the team" }),
			"mia",
		);
		await user.click(
			screen.getByRole("button", { name: "Mark Teresita Fajardo inactive" }),
		);
		await user.click(
			within(screen.getByRole("dialog")).getByRole("button", {
				name: "Mark inactive",
			}),
		);
		rerender(
			<TeamTable
				{...props}
				team={{
					...team,
					directs: [
						divina,
						lorna,
						{ ...teresita, inactiveSince: "2026-12-06" },
					],
				}}
			/>,
		);

		await waitFor(() =>
			expect(
				screen.getByRole("textbox", { name: "Search the team" }),
			).toHaveFocus(),
		);
		expect(
			screen.queryByText("Teresita Fajardo moved to Inactive."),
		).toBeNull();
	});

	it("names the upline and counts the directs the table draws, Show delisted on or off", async () => {
		const user = userEvent.setup();
		const leaf = (id: string, name: string) => member({ id, name });
		// Eve is delisted: hidden, her two directs go up to the um's level and Dan is Cara's one drawn
		// direct; shown, Eve is drawn beside Dan
		const eve = member({
			id: "70107005",
			name: "Eve Santos",
			status: "closed",
			delistedOn: "2026-09-01",
			directs: [leaf("70107006", "Fay Ramos"), leaf("70107007", "Gil Reyes")],
		});
		const cara = member({
			id: "70107003",
			name: "Cara Dizon",
			directs: [leaf("70107004", "Dan Cruz"), eve],
		});
		// Bea is delisted with Cara under her
		const bea = member({
			id: "70107002",
			name: "Bea Lim",
			status: "closed",
			delistedOn: "2026-09-01",
			directs: [cara],
		});
		mount({ team: { ...team, directs: [bea] } });
		const ask = async () => {
			await user.click(
				screen.getByRole("button", { name: "Mark Cara Dizon inactive" }),
			);
			return screen.getByRole("dialog", { name: "Mark Cara Dizon inactive?" });
		};

		expect(await ask()).toHaveTextContent(
			"Their 1 direct is listed under Alex Sandoval.",
		);
		await user.click(screen.getByRole("button", { name: "Cancel" }));

		await user.click(screen.getByRole("button", { name: "Filter status" }));
		await user.click(screen.getByRole("checkbox", { name: "Show delisted" }));
		await user.keyboard("{Escape}");
		// Bea's row is drawn now: open it to reach Cara
		await user.click(
			screen.getByRole("button", { name: "Show the 4 in Bea Lim's downline" }),
		);

		expect(await ask()).toHaveTextContent(
			"Their 2 directs are listed under Bea Lim.",
		);
	});
});
