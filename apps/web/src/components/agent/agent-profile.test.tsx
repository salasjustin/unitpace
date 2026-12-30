// @vitest-environment jsdom
import "@/testing/dom";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { RenderLink } from "@/components/app-shell/app-shell";
import { profileRowsFor } from "@/components/app-shell/nav";
import { type AgentProfileProps, AgentProfileScreen } from "./agent-profile";

const renderLink: RenderLink = ({ to, exact, children, ...props }) => (
	<a data-exact={exact} href={to} {...props}>
		{children}
	</a>
);

const divina: AgentProfileProps["seat"] = {
	id: "seat-1",
	name: "Divina",
	email: "dgespino@example.com",
	role: "agent",
	status: "active",
	agentCode: "70180042",
	image: null,
};

function mount(overrides: Partial<AgentProfileProps> = {}) {
	const props: AgentProfileProps = {
		seat: divina,
		profile: {
			mobile: "0917 555 0123",
			providers: [{ provider: "google", linked: true }],
			record: {
				agentCode: "70180042",
				name: "Divina Grace Espino",
				appointmentDate: "2023-08-05",
			},
			asOf: "2026-09-15",
		},
		profileRows: [],
		renderLink,
		today: "2026-09-20",
		onSaveDetails: vi.fn(async () => ({ ok: true }) as const),
		onConnect: vi.fn(async () => {}),
		onDisconnect: vi.fn(async () => {}),
		onSignOut: vi.fn(),
		onSavePhoto: vi.fn(async () => ({ ok: true }) as const),
		...overrides,
	};
	render(<AgentProfileScreen {...props} />);
	return props;
}

const displayName = () => screen.getByLabelText("Display name");
const mobile = () => screen.getByLabelText("Mobile");
const save = () => screen.getByRole("button", { name: "Save details" });

describe("AgentProfileScreen", () => {
	it("names the person, their role word and their code, not the unit everyone shares", () => {
		mount();
		expect(
			screen.getByRole("heading", { level: 1, name: "Divina" }),
		).toBeVisible();
		expect(screen.getByText("Agent")).toBeVisible();
		expect(screen.queryByText("North Unit")).toBeNull();
		// the header and the record block each carry the code
		expect(screen.getAllByText("70180042")).toHaveLength(2);
	});

	it("is where a leader reaches My team: the phone tab bar has no room for it", () => {
		mount({ profileRows: profileRowsFor("leader", "agent") });
		const rows = screen.getByRole("navigation", { name: "More screens" });
		expect(within(rows).getByRole("link", { name: "My team" })).toHaveAttribute(
			"href",
			"/agent/my-team",
		);
	});

	it("gives an agent nobody reports to no My team row", () => {
		mount({ profileRows: profileRowsFor("agent", "agent") });
		expect(
			screen.queryByRole("navigation", { name: "More screens" }),
		).toBeNull();
		expect(screen.queryByRole("link", { name: "My team" })).toBeNull();
	});

	it("opens on the seat's name and the stored mobile, and saves both", async () => {
		const user = userEvent.setup();
		const { onSaveDetails } = mount();
		expect(displayName()).toHaveValue("Divina");
		expect(mobile()).toHaveValue("0917 555 0123");
		expect(screen.getByText("dgespino@example.com")).toBeVisible();

		await user.clear(displayName());
		await user.type(displayName(), "Divina Grace");
		await user.click(save());

		expect(onSaveDetails).toHaveBeenCalledExactlyOnceWith({
			displayName: "Divina Grace",
			mobile: "0917 555 0123",
		});
	});

	it("opens on an empty box for a seat with no mobile, and saves one", async () => {
		const user = userEvent.setup();
		const { onSaveDetails } = mount({
			profile: {
				mobile: null,
				providers: [{ provider: "google", linked: true }],
				record: null,
				asOf: null,
			},
		});
		expect(mobile()).toHaveValue("");

		await user.type(mobile(), "0917 555 0123");
		await user.click(save());

		expect(onSaveDetails).toHaveBeenCalledExactlyOnceWith({
			displayName: "Divina",
			mobile: "0917 555 0123",
		});
	});

	it("refuses a blank display name before anything is sent", async () => {
		const user = userEvent.setup();
		const { onSaveDetails } = mount();
		await user.clear(displayName());
		await user.click(save());

		expect(displayName()).toHaveAccessibleDescription("Required");
		expect(displayName()).toHaveAttribute("aria-invalid", "true");
		expect(onSaveDetails).not.toHaveBeenCalled();
	});

	it("says when a save comes back refused and leaves what was typed alone", async () => {
		const user = userEvent.setup();
		mount({
			onSaveDetails: vi.fn(async () => ({
				ok: false,
				reason: "forbidden",
			})) as AgentProfileProps["onSaveDetails"],
		});
		await user.clear(displayName());
		await user.type(displayName(), "Divina Grace");
		await user.click(save());

		expect(save()).toHaveAccessibleDescription(
			"You can't change these details.",
		);
		expect(displayName()).toHaveValue("Divina Grace");
	});

	it("offers to connect an unlinked provider", async () => {
		const user = userEvent.setup();
		const { onConnect } = mount({
			profile: {
				mobile: null,
				providers: [{ provider: "google", linked: false }],
				record: null,
				asOf: null,
			},
		});
		expect(screen.getByText("Not connected")).toBeVisible();

		await user.click(screen.getByRole("button", { name: "Connect Google" }));
		expect(onConnect).toHaveBeenCalledExactlyOnceWith("google");
	});

	it("disconnects a linked provider and says nothing when it lands", async () => {
		const user = userEvent.setup();
		const { onDisconnect } = mount();
		expect(screen.getByText("Connected")).toBeVisible();

		await user.click(screen.getByRole("button", { name: "Disconnect Google" }));
		expect(onDisconnect).toHaveBeenCalledExactlyOnceWith("google");
		expect(
			screen.getByRole("button", { name: "Disconnect Google" }),
		).not.toHaveAccessibleDescription();
	});

	it("marks the row busy while a connect is in flight", async () => {
		const user = userEvent.setup();
		let land = () => {};
		mount({
			profile: {
				mobile: null,
				providers: [{ provider: "google", linked: false }],
				record: null,
				asOf: null,
			},
			onConnect: vi.fn(
				() =>
					new Promise<void>((resolve) => {
						land = resolve;
					}),
			),
		});

		await user.click(screen.getByRole("button", { name: "Connect Google" }));
		const pending = screen.getByRole("button", { name: "Connecting…" });
		expect(pending).toHaveAttribute("aria-busy", "true");
		expect(pending).toHaveAttribute("aria-disabled", "true");

		await act(async () => land());
		expect(
			screen.getByRole("button", { name: "Connect Google" }),
		).toHaveAttribute("aria-busy", "false");
	});

	it("draws no sign-in section when there is no provider to link", () => {
		mount({
			profile: { mobile: null, providers: [], record: null, asOf: null },
		});
		expect(screen.queryByText("Sign in with")).not.toBeInTheDocument();
		expect(
			screen.queryByRole("list", { name: "Sign in with" }),
		).not.toBeInTheDocument();
	});

	it("says when a disconnect throws", async () => {
		const user = userEvent.setup();
		mount({
			onDisconnect: vi.fn(async () => {
				throw new Error("unlink refused");
			}),
		});
		await user.click(screen.getByRole("button", { name: "Disconnect Google" }));

		expect(
			screen.getByRole("button", { name: "Disconnect Google" }),
		).toHaveAccessibleDescription("The connection didn't change. Try again.");
	});

	it("reads the record the carrier reported", () => {
		mount();
		expect(screen.getByText("Divina Grace Espino")).toBeVisible();
		expect(screen.getByText("5 Aug 2023")).toBeVisible();
		expect(screen.getByText("3yr")).toBeVisible();
		expect(
			screen.getByText(
				"As of 15 Sep. If something here is wrong, ask your unit manager.",
			),
		).toBeVisible();
	});

	it("says the code is unreported where the carrier has never named it", () => {
		mount({
			profile: {
				mobile: null,
				providers: [],
				record: null,
				asOf: null,
			},
		});
		expect(
			screen.getByText("Pru hasn't reported this code yet."),
		).toBeVisible();
		// the code row still draws, from the seat; only the carrier's three fields are missing
		expect(screen.getByText("Agent code")).toBeVisible();
		expect(screen.queryByText("Agent name")).not.toBeInTheDocument();
		expect(
			screen.getByText("If something here is wrong, ask your unit manager."),
		).toBeVisible();
	});

	it("reads a record missing its name and its appointment date", () => {
		mount({
			profile: {
				mobile: null,
				providers: [],
				record: { agentCode: "70180042", name: null, appointmentDate: null },
				asOf: "2026-09-15",
			},
		});
		expect(screen.getByText("No name")).toBeVisible();
		expect(screen.getByText("No date")).toBeVisible();
		expect(screen.getByText("Not known")).toBeVisible();
	});

	it("explains a seat that has no agent code at all", () => {
		mount({
			seat: {
				id: "seat-2",
				name: "Rosa",
				email: "rosa@example.com",
				role: "admin",
				status: "active",
				agentCode: null,
				image: null,
			},
			profile: { mobile: null, providers: [], record: null, asOf: null },
		});
		expect(screen.getByText("Admin")).toBeVisible();
		expect(
			screen.getByText(
				"This seat has no agent code, so Pru reports nothing for it.",
			),
		).toBeVisible();
	});

	it("signs out on the press", async () => {
		const user = userEvent.setup();
		const { onSignOut } = mount();
		await user.click(screen.getByRole("button", { name: "Sign out" }));
		expect(onSignOut).toHaveBeenCalledOnce();
	});

	it("puts the avatar beside the name as the Change photo control", () => {
		mount();
		expect(
			screen.getByRole("button", { name: "Change photo" }),
		).toHaveTextContent("D");
	});

	it("offers no Remove photo: the avatar only replaces", () => {
		mount({ seat: { ...divina, image: "/api/photos/seat-1/a.webp" } });
		expect(screen.queryByRole("button", { name: "Remove photo" })).toBeNull();
	});

	it("signs out from a plain row, with no Account card around it", () => {
		mount();
		expect(screen.queryByText("Account")).toBeNull();
		expect(screen.queryByText(/on this device only/)).toBeNull();
		expect(screen.getByRole("button", { name: "Sign out" })).toHaveClass(
			"md:hidden",
		);
	});
});
