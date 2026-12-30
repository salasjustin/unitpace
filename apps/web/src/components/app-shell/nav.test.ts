import { describe, expect, it } from "vitest";
import {
	initialsOf,
	isActive,
	isNavGroup,
	matchesExactly,
	type NavEntry,
	type NavItem,
	navFor,
	navItemsOf,
	profileRowsFor,
} from "./nav";

const labels = (entries: NavEntry[]) => navItemsOf(entries).map((i) => i.label);
const paths = (entries: NavEntry[]) => navItemsOf(entries).map((i) => i.to);

describe("navFor agent", () => {
	const nav = navFor("agent", "agent");

	it("puts Home, Activity, Clients, Recruits and Production in the sidebar, Profile behind the name chip", () => {
		expect(labels(nav.desktop)).toEqual([
			"Home",
			"Activity",
			"Clients",
			"Recruits",
			"Production",
		]);
		expect(paths(nav.desktop)).toEqual([
			"/agent",
			"/agent/activity",
			"/agent/clients",
			"/agent/recruits",
			"/agent/production",
		]);
	});

	it("tabs Home, Activity, Clients, Recruits and Production on phone, Profile behind the avatar", () => {
		expect(nav.phone).toEqual({
			kind: "tabs",
			tabs: [
				{ id: "home", label: "Home", to: "/agent" },
				{ id: "activity", label: "Activity", to: "/agent/activity" },
				{ id: "clients", label: "Clients", to: "/agent/clients" },
				{ id: "recruits", label: "Recruits", to: "/agent/recruits" },
				{
					id: "production",
					label: "Production",
					to: "/agent/production",
				},
			],
			avatar: { id: "profile", label: "Profile", to: "/agent/profile" },
			profileRows: [],
		});
	});

	it("sends the name chip to Profile", () => {
		expect(nav.identity.to).toBe("/agent/profile");
	});

	it("leaves the unit mark inert: the agent has no um screen to land on", () => {
		expect(nav.brand).toBeNull();
	});

	it("has no My team anywhere", () => {
		const all = JSON.stringify(nav);
		expect(all).not.toContain("my-team");
	});
});

describe("navFor leader", () => {
	const nav = navFor("leader", "agent");

	it("adds My team to the foot of the agent sidebar", () => {
		expect(labels(nav.desktop)).toEqual([
			"Home",
			"Activity",
			"Clients",
			"Recruits",
			"Production",
			"My team",
		]);
		expect(navItemsOf(nav.desktop)[5]?.to).toBe("/agent/my-team");
	});

	it("hands the Profile page its rows, and hands one to nobody else", () => {
		expect(profileRowsFor("leader", "agent")).toEqual([
			{ id: "my-team", label: "My team", to: "/agent/my-team" },
		]);
		expect(profileRowsFor("agent", "agent")).toEqual([]);
		// the um's phone nav is a drawer holding every screen, so nothing is parked on a profile
		expect(profileRowsFor("um", "um")).toEqual([]);
	});

	it("keeps the agent tab bar and puts My team as a row on Profile", () => {
		if (nav.phone.kind !== "tabs") throw new Error("expected tabs");
		expect(nav.phone.tabs).toEqual(
			(navFor("agent", "agent").phone as { tabs: NavItem[] }).tabs,
		);
		expect(nav.phone.avatar.id).toBe("profile");
		expect(nav.phone.profileRows).toEqual([
			{ id: "my-team", label: "My team", to: "/agent/my-team" },
		]);
	});
});

describe("navFor um", () => {
	const nav = navFor("um", "um");

	it("lists the seven UM screens in order, Production first, then the Admin group, for a um and for an admin", () => {
		for (const role of ["um", "admin"] as const) {
			const { desktop } = navFor("um", role);
			expect(labels(desktop)).toEqual([
				"Production",
				"Team",
				"Challenges",
				"Plans",
				"Sales",
				"Recruitment",
				"Activities",
				"Reports",
				"Persistency",
				"Recruit requirements",
				"Exam & briefing dates",
				"Custom data",
			]);
			expect(paths(desktop)).toEqual([
				"/",
				"/team",
				"/challenges",
				"/plans",
				"/sales",
				"/recruitment",
				"/activities",
				"/update/reports",
				"/update/persistency",
				"/update/requirements",
				"/update/dates",
				"/update/custom-data",
			]);
		}
	});

	it("groups the five admin screens under Admin, last, and no Update item", () => {
		for (const role of ["um", "admin"] as const) {
			const { desktop } = navFor("um", role);
			expect(desktop.filter(isNavGroup)).toHaveLength(1);
			expect(desktop.at(-1)).toEqual({
				heading: "Admin",
				items: [
					{ id: "reports", label: "Reports", to: "/update/reports" },
					{
						id: "persistency",
						label: "Persistency",
						to: "/update/persistency",
					},
					{
						id: "requirements",
						label: "Recruit requirements",
						to: "/update/requirements",
					},
					{
						id: "dates",
						label: "Exam & briefing dates",
						to: "/update/dates",
					},
					{
						id: "custom-data",
						label: "Custom data",
						to: "/update/custom-data",
					},
				],
			});
			expect(labels(desktop)).not.toContain("Update");
		}
	});

	it("gives the agent and the leader no group", () => {
		expect(navFor("agent", "agent").desktop.some(isNavGroup)).toBe(false);
		expect(navFor("leader", "agent").desktop.some(isNavGroup)).toBe(false);
	});

	it("moves the same list into a drawer on phone", () => {
		expect(nav.phone).toEqual({ kind: "drawer", items: nav.desktop });
	});

	it("sends the name chip to the UM's own counting screen", () => {
		expect(nav.identity.to).toBe("/agent");
	});

	it("sends the unit mark to Production", () => {
		expect(nav.brand).toEqual({
			id: "unit-production",
			label: "Production",
			to: "/",
		});
	});

	// the boards are inside the um's and the admin's own screens; the entry is the agents'
	it("has no Production entry, for a um or for an admin", () => {
		expect(JSON.stringify(nav)).not.toContain("/agent/production");
		expect(JSON.stringify(navFor("um", "admin"))).not.toContain(
			"/agent/production",
		);
	});

	it("keeps the agent screens out of the sidebar; the chip is the way in", () => {
		const agentPaths = paths(navFor("leader", "agent").desktop);
		expect(
			agentPaths.every((p) => p === "/agent" || p.startsWith("/agent/")),
		).toBe(true);
		expect(paths(nav.desktop).filter((p) => p.startsWith("/agent"))).toEqual(
			[],
		);
	});
});

// the unit's recruit list sits on Recruitment; an agent's own recruits are a screen of her own
describe("Recruits in the nav", () => {
	it("gives the agent and the leader their own Recruits, and the um none", () => {
		for (const view of ["agent", "leader"] as const) {
			const nav = navFor(view, "agent");
			if (nav.phone.kind !== "tabs") throw new Error("expected tabs");
			expect(nav.phone.tabs).toContainEqual({
				id: "recruits",
				label: "Recruits",
				to: "/agent/recruits",
			});
			expect(paths(nav.desktop)).toContain("/agent/recruits");
		}
		for (const role of ["um", "admin"] as const) {
			expect(JSON.stringify(navFor("um", role))).not.toContain("recruits");
		}
	});
});

// the role decides the mark alone; the two matching-role cases sit in the per-view blocks above
describe("navFor brand across the area being browsed", () => {
	it("keeps the unit mark a way home for a um counting her own day", () => {
		expect(navFor("agent", "um").brand?.to).toBe("/");
	});

	it("keeps the unit mark a way home for an admin on an agent screen", () => {
		expect(navFor("agent", "admin").brand?.to).toBe("/");
	});
});

describe("isActive", () => {
	const [home, activity] = navFor("agent", "agent").desktop as [
		NavItem,
		NavItem,
	];
	const umNav = navItemsOf(navFor("um", "um").desktop);
	const byId = (id: string) => umNav.find((i) => i.id === id) as NavItem;
	const [production, team] = umNav as [NavItem, NavItem];
	const activities = byId("activities");
	const [reports, persistency, requirements, dates] = [
		byId("reports"),
		byId("persistency"),
		byId("requirements"),
		byId("dates"),
	];

	it("matches a landing item on its own path only", () => {
		expect(isActive(home, "/agent")).toBe(true);
		expect(isActive(home, "/agent/activity")).toBe(false);
		expect(isActive(production, "/")).toBe(true);
		expect(isActive(production, "/team")).toBe(false);
	});

	it("lights Activities on its own page", () => {
		expect(isActive(activities, "/activities")).toBe(true);
		expect(isActive(production, "/activities")).toBe(false);
	});

	it("keeps Activities lit on its categories page", () => {
		expect(isActive(activities, "/activities/categories")).toBe(true);
		expect(matchesExactly(activities)).toBe(false);
	});

	it("matches an item on its path, a trailing slash, and paths beneath it", () => {
		expect(isActive(activity, "/agent/activity")).toBe(true);
		expect(isActive(activity, "/agent/activity/")).toBe(true);
		expect(isActive(team, "/team/agent-42")).toBe(true);
	});

	it("does not match a sibling that shares a prefix", () => {
		expect(isActive(reports, "/update/reportsx")).toBe(false);
	});

	it("lights each Admin item on its own path alone", () => {
		const admin = [reports, persistency, requirements, dates];
		for (const lit of admin) {
			for (const item of admin) {
				expect(isActive(item, lit.to)).toBe(item === lit);
			}
		}
		expect(admin.some((item) => isActive(item, "/update"))).toBe(false);
	});
});

describe("initialsOf", () => {
	it.each([
		["Divina Grace Espino", "DE"],
		["Alex Sandoval", "AS"],
		["  teresita  ", "T"],
		["Andrea San Pedro", "AP"],
		["", ""],
	])("%j → %j", (name, expected) => {
		expect(initialsOf(name)).toBe(expected);
	});
});

describe("matchesExactly", () => {
	const [home, activity] = navFor("agent", "agent").desktop as [
		NavItem,
		NavItem,
	];
	const umNav = navItemsOf(navFor("um", "um").desktop);
	const [production] = umNav as [NavItem];
	const reports = umNav.find((i) => i.id === "reports") as NavItem;

	// the router lights a link on a prefix of its own path, so only a landing item may be left to it
	it("holds the two landing screens to their own path", () => {
		expect(matchesExactly(home)).toBe(true);
		expect(matchesExactly(production)).toBe(true);
	});

	it("lets every other screen own what sits beneath it", () => {
		expect(matchesExactly(activity)).toBe(false);
		expect(matchesExactly(reports)).toBe(false);
	});

	it("agrees with isActive on a screen below a landing one", () => {
		expect(isActive(home, "/agent/activity")).toBe(false);
		expect(isActive(activity, "/agent/activity")).toBe(true);
	});
});

// only the agent who logged a client sees them, and a client list names no agent: the um's own
// clients are behind the chip into the agent area, and no nav of hers reaches an agent's list
describe("the Clients tab", () => {
	it("is in the agent's and the leader's nav and in neither the um's nor the admin's", () => {
		expect(paths(navFor("agent", "agent").desktop)).toContain("/agent/clients");
		expect(paths(navFor("leader", "agent").desktop)).toContain(
			"/agent/clients",
		);
		expect(JSON.stringify(navFor("um", "um"))).not.toContain("clients");
		expect(JSON.stringify(navFor("um", "admin"))).not.toContain("clients");
	});

	it("owns the client screens beneath it, so a client's own page keeps the tab lit", () => {
		const clients = navFor("agent", "agent").desktop[2] as NavItem;
		expect(matchesExactly(clients)).toBe(false);
		expect(isActive(clients, "/agent/clients/8f2a")).toBe(true);
	});
});
