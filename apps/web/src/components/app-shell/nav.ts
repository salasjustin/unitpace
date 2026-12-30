import type { SeatRole } from "@/db/schema";

/** Which set of screens the signed-in person is looking at. An admin gets `um`. */
export type RoleView = "agent" | "leader" | "um";

export type NavItemId =
	| "home"
	| "clients"
	| "activity"
	| "production"
	| "recruits"
	| "my-team"
	| "profile"
	| "team"
	| "challenges"
	| "unit-production"
	| "plans"
	| "sales"
	| "recruitment"
	| "activities"
	| "reports"
	| "persistency"
	| "requirements"
	| "dates"
	| "custom-data";

export type NavItem = {
	id: NavItemId;
	label: string;
	to: string;
};

/** a run of items under a heading that is not itself a screen */
export type NavGroup = { heading: string; items: NavItem[] };

export type NavEntry = NavItem | NavGroup;

export const isNavGroup = (entry: NavEntry): entry is NavGroup =>
	"heading" in entry;

/** every item in a list, group members in place of their group */
export const navItemsOf = (entries: NavEntry[]): NavItem[] =>
	entries.flatMap((entry) => (isNavGroup(entry) ? entry.items : [entry]));

export type PhoneNav =
	/** agent and leader: bottom tab bar, avatar in the top bar opens Profile; `profileRows` render on the Profile page */
	| { kind: "tabs"; tabs: NavItem[]; avatar: NavItem; profileRows: NavItem[] }
	/** um: no phone design, so the desktop list moves into a drawer */
	| { kind: "drawer"; items: NavEntry[] };

export type Nav = {
	desktop: NavEntry[];
	phone: PhoneNav;
	/**
	 * where the name chip in the header goes. an agent's own screens are behind Profile; a um has no
	 * profile row in her nav, so the chip is the way to the day she counts for herself
	 */
	identity: NavItem;
	/**
	 * where the unit's name and mark go: Production for a um or an admin on any screen, agent screens
	 * included, and null for an agent, whose role the um area refuses
	 */
	brand: NavItem | null;
};

const item = {
	home: { id: "home", label: "Home", to: "/agent" },
	clients: { id: "clients", label: "Clients", to: "/agent/clients" },
	activity: { id: "activity", label: "Activity", to: "/agent/activity" },
	production: {
		id: "production",
		label: "Production",
		to: "/agent/production",
	},
	recruits: { id: "recruits", label: "Recruits", to: "/agent/recruits" },
	myTeam: { id: "my-team", label: "My team", to: "/agent/my-team" },
	profile: { id: "profile", label: "Profile", to: "/agent/profile" },
	reports: { id: "reports", label: "Reports", to: "/update/reports" },
	persistency: {
		id: "persistency",
		label: "Persistency",
		to: "/update/persistency",
	},
	requirements: {
		id: "requirements",
		label: "Recruit requirements",
		to: "/update/requirements",
	},
	dates: { id: "dates", label: "Exam & briefing dates", to: "/update/dates" },
	customData: {
		id: "custom-data",
		label: "Custom data",
		to: "/update/custom-data",
	},
	team: { id: "team", label: "Team", to: "/team" },
	challenges: { id: "challenges", label: "Challenges", to: "/challenges" },
	unitProduction: { id: "unit-production", label: "Production", to: "/" },
	plans: { id: "plans", label: "Plans", to: "/plans" },
	sales: { id: "sales", label: "Sales", to: "/sales" },
	recruitment: { id: "recruitment", label: "Recruitment", to: "/recruitment" },
	activities: { id: "activities", label: "Activities", to: "/activities" },
} as const satisfies Record<string, NavItem>;

/** spec/product.md §2 */
export function navFor(view: RoleView, role: SeatRole): Nav {
	// the view is the area being browsed, so it can't answer this: a um counting her own day browses
	// the agent area and still owns the um one
	const brand = role === "agent" ? null : item.unitProduction;

	switch (view) {
		case "agent":
			return {
				desktop: [
					item.home,
					item.activity,
					item.clients,
					item.recruits,
					item.production,
				],
				phone: {
					kind: "tabs",
					tabs: [
						item.home,
						item.activity,
						item.clients,
						item.recruits,
						item.production,
					],
					avatar: item.profile,
					profileRows: [],
				},
				identity: item.profile,
				brand,
			};
		case "leader":
			return {
				desktop: [
					item.home,
					item.activity,
					item.clients,
					item.recruits,
					item.production,
					item.myTeam,
				],
				phone: {
					kind: "tabs",
					tabs: [
						item.home,
						item.activity,
						item.clients,
						item.recruits,
						item.production,
					],
					avatar: item.profile,
					profileRows: [item.myTeam],
				},
				identity: item.profile,
				brand,
			};
		case "um": {
			const items: NavEntry[] = [
				item.unitProduction,
				item.team,
				item.challenges,
				item.plans,
				item.sales,
				item.recruitment,
				item.activities,
				{
					heading: "Admin",
					items: [
						item.reports,
						item.persistency,
						item.requirements,
						item.dates,
						item.customData,
					],
				},
			];
			return {
				desktop: items,
				phone: { kind: "drawer", items },
				identity: item.home,
				brand,
			};
		}
	}
}

/**
 * the rows the phone nav parks on the Profile page, and the one decision about who leads: empty for
 * an agent nobody reports to, and empty for the um, whose phone nav is a drawer carrying everything
 */
export function profileRowsFor(view: RoleView, role: SeatRole): NavItem[] {
	const { phone } = navFor(view, role);
	return phone.kind === "tabs" ? phone.profileRows : [];
}

const landingPaths = new Set<string>([item.home.to, item.unitProduction.to]);

/**
 * whether the item owns its own path and nothing below it. the seat passes this to its router, whose
 * Link marks itself the current page on a prefix match of its own and would otherwise light Home up
 * on every screen beneath it.
 */
export const matchesExactly = (target: NavItem) => landingPaths.has(target.to);

/** A landing item matches its own path only; any other item also owns the paths beneath it. */
export function isActive(target: NavItem, currentPath: string): boolean {
	const path =
		currentPath.length > 1 ? currentPath.replace(/\/+$/, "") : currentPath;
	if (path === target.to) return true;
	return !landingPaths.has(target.to) && path.startsWith(`${target.to}/`);
}

/** First letters of the first and last words: "Divina Grace Espino" → "DE". */
export function initialsOf(displayName: string): string {
	const words = displayName.trim().split(/\s+/).filter(Boolean);
	const first = words[0]?.[0] ?? "";
	const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : "";
	return (first + last).toLocaleUpperCase();
}
