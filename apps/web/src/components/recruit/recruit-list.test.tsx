// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { RecruitRow } from "@/recruit/recruit-record.server";
import { RecruitList, summaryOf } from "./recruit-list";

const TODAY = "2026-09-24";

const recruit = (over: Partial<RecruitRow> & { id: string; name: string }) =>
	({
		email: `${over.id}@example.test`,
		onApp: true,
		signedIn: true,
		invitedBy: { agentCode: "70098765", name: "Divina Grace Espino" },
		via: "link",
		signedUpOn: "2026-09-02",
		examRoute: null,
		agentCode: null,
		codedOn: null,
		currentGroup: "exam",
		nextItem: { id: "exam-results", name: "Results" },
		done: 16,
		total: 25,
		...over,
	}) satisfies RecruitRow;

const JUN = recruit({ id: "r-jun", name: "Jun Dela Peña" });
const PAOLO = recruit({
	id: "r-paolo",
	name: "Paolo Reyes",
	signedIn: false,
	via: "qr",
	invitedBy: { agentCode: "70011223", name: "Katrina Peralta" },
	currentGroup: "application",
	nextItem: { id: "application-tin", name: "Proof of TIN" },
	done: 3,
});
const MARK = recruit({
	id: "r-mark",
	name: "Mark Villanueva",
	agentCode: "70123456",
	codedOn: "2026-09-01",
	currentGroup: "done",
	nextItem: null,
	done: 25,
});

const mount = (recruits: RecruitRow[] = [JUN, PAOLO, MARK]) =>
	render(
		<RecruitList
			recruitLink={(row) => <a href={`/recruitment/${row.id}`}>{row.name}</a>}
			recruits={recruits}
			today={TODAY}
		/>,
	);

const rowOf = (name: string) => {
	const link = screen.getByRole("link", { name });
	const row = link.closest("li");
	if (row === null) throw new Error(`no row holds ${name}`);
	return row;
};

const names = () =>
	within(screen.getByRole("list", { name: "Recruits" }))
		.getAllByRole("link")
		.map((link) => link.textContent);

describe("RecruitList", () => {
	it("opens each recruit's page from their row", () => {
		mount();
		expect(screen.getByRole("link", { name: "Jun Dela Peña" })).toHaveAttribute(
			"href",
			"/recruitment/r-jun",
		);
		expect(screen.getByRole("link", { name: "Paolo Reyes" })).toHaveAttribute(
			"href",
			"/recruitment/r-paolo",
		);
	});

	it("marks a recruit who hasn't signed in, and only them", () => {
		mount();
		expect(rowOf("Paolo Reyes")).toHaveTextContent("hasn’t signed in yet");
		expect(rowOf("Jun Dela Peña")).not.toHaveTextContent("signed in");
	});

	it("marks a recruit added by hand as not on the app, with no email line", () => {
		const ana = recruit({
			id: "r-ana",
			name: "Ana Cruz",
			email: null,
			onApp: false,
			signedIn: false,
			via: "added",
		});
		mount([ana, JUN]);
		const row = rowOf("Ana Cruz");
		expect(row).toHaveTextContent("not on the app");
		expect(row).not.toHaveTextContent("signed in");
		expect(row).not.toHaveTextContent("@");
		expect(row).toHaveTextContent("added by hand");
		expect(row).toHaveTextContent("Added 2 Sep");
		expect(row).not.toHaveTextContent("Signed up");
		expect(rowOf("Jun Dela Peña")).toHaveTextContent("Signed up 2 Sep");
		expect(rowOf("Jun Dela Peña")).not.toHaveTextContent("not on the app");
	});

	it("reads what the caller gives for Now at, and draws its press on each row", async () => {
		const user = userEvent.setup();
		const pressed: string[] = [];
		render(
			<RecruitList
				nowAt={(row) => `${row.nextItem?.name} · Sat 4 Oct`}
				recruits={[JUN, PAOLO]}
				rowAction={(row) =>
					row.id === JUN.id ? (
						<button onClick={() => pressed.push(row.id)} type="button">
							Log it, {row.name}
						</button>
					) : null
				}
				showInviter={false}
				today={TODAY}
			/>,
		);
		const jun = screen.getByText("Jun Dela Peña").closest("li");
		expect(jun).toHaveTextContent("Now at Results · Sat 4 Oct");
		await user.click(
			screen.getByRole("button", { name: "Log it, Jun Dela Peña" }),
		);
		expect(pressed).toEqual([JUN.id]);
		expect(screen.getAllByRole("button", { name: /^Log it/ })).toHaveLength(1);
	});

	it("draws the list's own press beside the summary, and on the empty list", () => {
		const { rerender } = render(
			<RecruitList
				action={<button type="button">Add recruit</button>}
				recruits={[JUN]}
				today={TODAY}
			/>,
		);
		screen.getByRole("button", { name: "Add recruit" });
		rerender(
			<RecruitList
				action={<button type="button">Add recruit</button>}
				recruits={[]}
				today={TODAY}
			/>,
		);
		screen.getByRole("button", { name: "Add recruit" });
		screen.getByText(/No recruits yet/);
	});

	it("names who invited them and how they came", () => {
		mount();
		const paolo = rowOf("Paolo Reyes");
		expect(paolo).toHaveTextContent("Invited by Katrina Peralta");
		expect(paolo).toHaveTextContent("via their QR");
		expect(rowOf("Jun Dela Peña")).toHaveTextContent("via their link");
	});

	it("says where an uncoded recruit is now, and how much is done", () => {
		mount();
		const paolo = rowOf("Paolo Reyes");
		expect(paolo).toHaveTextContent("Now at Proof of TIN");
		expect(paolo).toHaveTextContent("Application");
		expect(paolo).toHaveTextContent("3 of 25 done");
	});

	it("shows a coded recruit as coded, with the day they were appointed", () => {
		mount();
		const mark = rowOf("Mark Villanueva");
		expect(mark).toHaveTextContent("Coded");
		expect(mark).toHaveTextContent("appointed 1 Sep");
	});

	it("sums up who is in progress and who was coded this month", () => {
		mount();
		expect(
			screen.getByText("2 in progress, 1 coded this month"),
		).toBeInTheDocument();
		expect(summaryOf([JUN], TODAY)).toBe("1 in progress");
		expect(summaryOf([{ ...MARK, codedOn: "2026-08-30" }], TODAY)).toBe(
			"1 coded",
		);
	});

	it("keeps the order the recruits arrive in until the sort is pressed", () => {
		mount([PAOLO, MARK, JUN]);
		expect(names()).toEqual([
			"Paolo Reyes",
			"Mark Villanueva",
			"Jun Dela Peña",
		]);
		expect(screen.queryByRole("radiogroup")).toBeNull();
	});

	it("sorts by progress most first, then least first, counting coded as done", async () => {
		const user = userEvent.setup();
		// coded but short of every item: still the most progress
		const coded = { ...MARK, done: 20 };
		mount([PAOLO, coded, JUN]);

		const sort = screen.getByRole("button", {
			name: "Progress, unsorted. Sort most first",
		});
		expect(sort).toHaveAttribute("aria-pressed", "false");

		await user.click(sort);
		expect(names()).toEqual([
			"Mark Villanueva",
			"Jun Dela Peña",
			"Paolo Reyes",
		]);
		expect(sort).toHaveAccessibleName("Progress, most first. Sort least first");
		expect(sort).toHaveAttribute("aria-pressed", "true");

		await user.click(sort);
		expect(names()).toEqual([
			"Paolo Reyes",
			"Jun Dela Peña",
			"Mark Villanueva",
		]);
		expect(sort).toHaveAccessibleName("Progress, least first. Sort most first");

		await user.click(sort);
		expect(names()).toEqual([
			"Mark Villanueva",
			"Jun Dela Peña",
			"Paolo Reyes",
		]);
	});

	it("keeps arrival order between recruits level on progress", async () => {
		const user = userEvent.setup();
		const ana = recruit({ id: "r-ana", name: "Ana Cruz" });
		mount([JUN, PAOLO, ana]);
		await user.click(screen.getByRole("button", { name: /^Progress/ }));
		expect(names()).toEqual(["Jun Dela Peña", "Ana Cruz", "Paolo Reyes"]);
	});

	it("has one quiet line and no sort before there are recruits", () => {
		mount([]);
		expect(screen.getByText("No recruits yet.")).toBeInTheDocument();
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("names no fee, amount or payment channel", () => {
		const { container } = mount();
		expect(container.textContent).not.toMatch(
			/₱|amount|gcash|bpi|bank|paid via/i,
		);
	});
});

describe("RecruitList without links or the inviter", () => {
	const mountPlain = () =>
		render(
			<RecruitList
				recruits={[JUN, PAOLO, MARK]}
				showInviter={false}
				today={TODAY}
			/>,
		);

	const plainRow = (name: string) => {
		const row = screen.getByText(name).closest("li");
		if (row === null) throw new Error(`no row holds ${name}`);
		return row;
	};

	it("renders each row as content, opening nothing and pointing nowhere", () => {
		const { container } = mountPlain();
		expect(screen.queryByRole("link")).toBeNull();
		expect(container.querySelector(".lucide-chevron-right")).toBeNull();
		expect(
			within(screen.getByRole("list", { name: "Recruits" })).getAllByRole(
				"listitem",
			),
		).toHaveLength(3);
	});

	it("still shows email, stage and progress", () => {
		mountPlain();
		const paolo = plainRow("Paolo Reyes");
		expect(paolo).toHaveTextContent("r-paolo@example.test");
		expect(paolo).toHaveTextContent("Now at Proof of TIN");
		expect(paolo).toHaveTextContent("3 of 25 done");
		expect(paolo).toHaveTextContent("hasn’t signed in yet");
		expect(plainRow("Mark Villanueva")).toHaveTextContent("appointed 1 Sep");
	});

	it("leaves out who invited them, keeping how they came", () => {
		const { container } = mountPlain();
		expect(container).not.toHaveTextContent(/invited by/i);
		expect(container).not.toHaveTextContent("Katrina Peralta");
		expect(plainRow("Paolo Reyes")).toHaveTextContent("via QR");
		expect(plainRow("Jun Dela Peña")).toHaveTextContent("via link");
	});

	it("still sorts by progress", async () => {
		const user = userEvent.setup();
		mountPlain();
		await user.click(screen.getByRole("button", { name: /^Progress/ }));
		expect(
			within(screen.getByRole("list", { name: "Recruits" }))
				.getAllByRole("listitem")
				.map((row) => row.querySelector(".font-semibold")?.textContent),
		).toEqual(["Mark Villanueva", "Jun Dela Peña", "Paolo Reyes"]);
	});
});
