// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ChallengeClientFilter } from "@/challenge/challenge-clients.server";
import type { ClientListRow } from "@/clients/clients.server";
import { ClientList, type ClientListProps } from "./client-list";

// the router is the route seat's; the row only has to name where it goes
vi.mock("@tanstack/react-router", () => ({
	Link: ({
		to,
		params,
		children,
		...props
	}: {
		to: string;
		params?: Record<string, string>;
		children: ReactNode;
	}) => (
		<a href={fill(to, params)} {...props}>
			{children}
		</a>
	),
}));

const fill = (to: string, params?: Record<string, string>) =>
	Object.entries(params ?? {}).reduce(
		(path, [name, value]) => path.replace(`$${name}`, value),
		to,
	);

// alias is typed nullable by the read's shared rule and is never null on the owner's own list
const CLIENTS: Array<ClientListRow & { alias: string }> = [
	{
		id: "c1",
		alias: "Doc from the gym",
		occupation: "Doctor",
		warmth: "warm",
		scheduledOn: null,
		status: "presented",
		movedOn: "2026-04-09",
	},
	{
		id: "c2",
		alias: "The kuya who sells fish at the basketball court",
		occupation: "Engineer",
		warmth: "cold",
		scheduledOn: "2026-04-11",
		status: "scheduled",
		movedOn: null,
	},
	{
		id: "c3",
		alias: "Teacher Mae",
		occupation: "Teacher",
		warmth: "warm",
		scheduledOn: null,
		status: "closed",
		movedOn: "2026-04-02",
	},
	{
		id: "c4",
		alias: "Ate Bing",
		occupation: "Business owner",
		warmth: "warm",
		scheduledOn: null,
		status: "submitted",
		movedOn: "2026-03-27",
	},
	{
		id: "c5",
		alias: "Nurse Joy",
		occupation: null,
		warmth: null,
		scheduledOn: "2026-04-08",
		status: "scheduled",
		movedOn: null,
	},
];

/** a seat in no running challenge on client history: the list as it has always read */
const unfiltered = {
	challenges: [],
	filter: null,
	onChallenge: () => {},
} satisfies Omit<ClientListProps, "clients">;

const rows = () =>
	within(screen.getByRole("list", { name: "Clients" })).getAllByRole(
		"listitem",
	);

const rowNamed = (alias: string) => {
	const row = rows().find((item) => item.textContent?.includes(alias));
	if (row === undefined) throw new Error(`no row for ${alias}`);
	return row;
};

describe("ClientList", () => {
	it("lists the clients it was given, in the order they arrived", () => {
		render(<ClientList {...unfiltered} clients={CLIENTS} />);

		const listed = rows();
		expect(listed).toHaveLength(CLIENTS.length);
		for (const [at, client] of CLIENTS.entries()) {
			expect(listed[at]).toHaveTextContent(client.alias);
		}
	});

	it("reads out every status a client's path can reach", () => {
		render(<ClientList {...unfiltered} clients={CLIENTS} />);

		within(rowNamed("Doc from the gym")).getByText("Presented");
		within(rowNamed("Nurse Joy")).getByText("Scheduled");
		within(rowNamed("Teacher Mae")).getByText("Closed");
		within(rowNamed("Ate Bing")).getByText("Submitted");
	});

	it("marks off a step for each one a client has behind them", () => {
		render(<ClientList {...unfiltered} clients={CLIENTS} />);

		const behind = (alias: string) =>
			rowNamed(alias).querySelectorAll(".bg-primary").length;
		expect(behind("Nurse Joy")).toBe(0);
		expect(behind("Doc from the gym")).toBe(1);
		expect(behind("Teacher Mae")).toBe(2);
		expect(behind("Ate Bing")).toBe(3);
	});

	it("dates a booked meeting by the booking, and a moved client by their last step", () => {
		render(<ClientList {...unfiltered} clients={CLIENTS} />);

		within(rowNamed("Nurse Joy")).getByText("Wed, 8 Apr");
		within(rowNamed("Doc from the gym")).getByText("Thu, 9 Apr");
		within(rowNamed("Ate Bing")).getByText("Fri, 27 Mar");
	});

	it("opens each client from their own row, by their own id", () => {
		render(<ClientList {...unfiltered} clients={CLIENTS} />);

		const opened = rows().map((row) =>
			within(row).getByRole("link").getAttribute("href"),
		);
		expect(opened).toEqual(
			CLIENTS.map((client) => `/agent/clients/${client.id}`),
		);
	});

	it("names each client's occupation and how well the agent knows them", () => {
		render(<ClientList {...unfiltered} clients={CLIENTS} />);

		const row = rowNamed("Doc from the gym");
		within(row).getByText("Doctor");
		within(row).getByText("Warm");
		// both are the agent's to skip, and a row without them draws neither
		expect(within(rowNamed("Nurse Joy")).queryByText(/Cold|Warm/)).toBeNull();
	});

	it("narrows the list to one status, counting what sits behind each", async () => {
		const user = userEvent.setup();
		render(<ClientList {...unfiltered} clients={CLIENTS} />);

		await user.click(screen.getByRole("radio", { name: "Scheduled 2" }));

		expect(rows().map((row) => row.textContent)).toEqual([
			expect.stringContaining("sells fish"),
			expect.stringContaining("Nurse Joy"),
		]);

		await user.click(screen.getByRole("radio", { name: "All 5" }));
		expect(rows()).toHaveLength(5);
	});

	it("offers no narrowing where every client stands in the same place", () => {
		render(
			<ClientList
				{...unfiltered}
				clients={CLIENTS.filter((client) => client.id === "c5")}
			/>,
		);

		expect(screen.queryByRole("radiogroup")).toBeNull();
		expect(rows()).toHaveLength(1);
	});

	it("says nothing of Issued, a challenge or a points figure", () => {
		const { container } = render(
			<ClientList {...unfiltered} clients={CLIENTS} />,
		);

		expect(container.textContent).not.toMatch(/\bissued\b/i);
		expect(container.textContent).not.toMatch(/\bchallenge/i);
		expect(container.textContent).not.toMatch(/\bpoints?\b/i);
	});

	it("keeps a long alias inside its row rather than widening the list", () => {
		render(<ClientList {...unfiltered} clients={CLIENTS} />);

		// structural: jsdom lays nothing out, so the clip itself is the browser pass's to measure
		const row = rowNamed("sells fish");
		expect(within(row).getByText(/sells fish/)).toHaveClass("truncate");
		expect(
			screen.getByRole("radiogroup").closest(".overflow-x-auto"),
		).not.toBeNull();
	});

	it("points a seat with no clients at the meeting that starts one", () => {
		render(<ClientList {...unfiltered} clients={[]} />);

		screen.getByText("No clients yet");
		expect(screen.queryByRole("list", { name: "Clients" })).toBeNull();
		expect(screen.queryByRole("radiogroup")).toBeNull();
	});
});

const DOCTORS = { id: "ch-doctors", title: "Back to the doctors" };
const KASH = { id: "ch-kash", title: "Rookie K.A.S.H Passport" };

const [doc, , teacher] = CLIENTS as [
	(typeof CLIENTS)[number],
	(typeof CLIENTS)[number],
	(typeof CLIENTS)[number],
];

const doctorsFilter: ChallengeClientFilter = {
	challengeId: DOCTORS.id,
	title: DOCTORS.title,
	clients: [
		{
			...doc,
			rows: [
				{ rowId: "r-sub", step: "submitted", pointsEach: 30, forEveryN: null },
				{ rowId: "r-pre", step: "presented", pointsEach: 10, forEveryN: 3 },
			],
		},
		{
			...teacher,
			rows: [
				{ rowId: "r-sub", step: "submitted", pointsEach: 1, forEveryN: 1 },
			],
		},
	],
};

describe("ClientList, filtered to a challenge", () => {
	it("offers each running challenge beside the statuses", () => {
		render(
			<ClientList
				{...unfiltered}
				challenges={[DOCTORS, KASH]}
				clients={CLIENTS}
			/>,
		);

		const picks = within(
			screen.getByRole("radiogroup", { name: "Which clients" }),
		).getAllByRole("radio");
		expect(picks.map((pick) => pick.textContent)).toEqual([
			"All 5",
			"Back to the doctors",
			"Rookie K.A.S.H Passport",
			"Scheduled 2",
			"Presented 1",
			"Closed 1",
			"Submitted 1",
		]);
		expect(screen.getByRole("radio", { name: "All 5" })).toHaveAttribute(
			"aria-checked",
			"true",
		);
	});

	it("offers a challenge even where every client stands in the same place", () => {
		render(
			<ClientList
				{...unfiltered}
				challenges={[DOCTORS]}
				clients={CLIENTS.filter((client) => client.id === "c5")}
			/>,
		);

		expect(
			within(screen.getByRole("radiogroup")).getAllByRole("radio"),
		).toHaveLength(2);
	});

	it("asks the route for the challenge picked, and for the whole list back", async () => {
		const user = userEvent.setup();
		const onChallenge = vi.fn();
		const { rerender } = render(
			<ClientList
				{...unfiltered}
				challenges={[DOCTORS]}
				clients={CLIENTS}
				onChallenge={onChallenge}
			/>,
		);

		await user.click(
			screen.getByRole("radio", { name: "Back to the doctors" }),
		);
		expect(onChallenge).toHaveBeenLastCalledWith(DOCTORS.id);

		rerender(
			<ClientList
				challenges={[DOCTORS]}
				clients={CLIENTS}
				filter={doctorsFilter}
				onChallenge={onChallenge}
			/>,
		);
		// pressed again, the challenge stays picked rather than dropping to nothing
		await user.click(
			screen.getByRole("radio", { name: "Back to the doctors" }),
		);
		expect(onChallenge).toHaveBeenCalledTimes(1);

		await user.click(screen.getByRole("radio", { name: "All 5" }));
		expect(onChallenge).toHaveBeenLastCalledWith(null);
	});

	it("lists the clients the challenge pays for, each with every row's worth", () => {
		render(
			<ClientList
				challenges={[DOCTORS]}
				clients={CLIENTS}
				filter={doctorsFilter}
				onChallenge={() => {}}
			/>,
		);

		expect(
			screen.getByRole("radio", { name: "Back to the doctors" }),
		).toHaveAttribute("aria-checked", "true");
		expect(rows()).toHaveLength(2);
		within(rowNamed("Doc from the gym")).getByText("30 pts when submitted");
		within(rowNamed("Doc from the gym")).getByText(
			"10 pts per 3 when presented",
		);
		within(rowNamed("Teacher Mae")).getByText("1 pt when submitted");
	});

	it("opens a filtered client on their own plain page", () => {
		render(
			<ClientList
				challenges={[DOCTORS]}
				clients={CLIENTS}
				filter={doctorsFilter}
				onChallenge={() => {}}
			/>,
		);

		for (const row of rows()) {
			const link = within(row).getByRole("link");
			expect(link.getAttribute("href")).toMatch(/^\/agent\/clients\/c\d$/);
			expect(link).not.toHaveAttribute("search");
		}
	});

	it("says so when the challenge pays for none of them", () => {
		render(
			<ClientList
				challenges={[DOCTORS]}
				clients={CLIENTS}
				filter={{ ...doctorsFilter, clients: [] }}
				onChallenge={() => {}}
			/>,
		);

		screen.getByText("None of your clients fits Back to the doctors today.");
		expect(screen.queryByRole("list", { name: "Clients" })).toBeNull();
	});
});
