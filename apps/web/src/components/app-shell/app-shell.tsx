import {
	CalendarDaysIcon,
	ChartColumnIcon,
	ChevronRightIcon,
	ClipboardCheckIcon,
	ContactRoundIcon,
	DatabaseIcon,
	FileSpreadsheetIcon,
	FlagIcon,
	HandCoinsIcon,
	HistoryIcon,
	HouseIcon,
	ListChecksIcon,
	LogOutIcon,
	type LucideIcon,
	MenuIcon,
	PercentIcon,
	ShieldIcon,
	UserPlusIcon,
	UsersIcon,
} from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { NoticeMark } from "@/components/notice-mark";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
	Sheet,
	SheetContent,
	SheetHeader,
	SheetTitle,
	SheetTrigger,
} from "@/components/ui/sheet";
import type { SeatRole } from "@/db/schema";
import { cn } from "@/lib/utils";
import {
	initialsOf,
	isActive,
	isNavGroup,
	matchesExactly,
	type NavEntry,
	type NavGroup,
	type NavItem,
	type NavItemId,
	navFor,
	type RoleView,
} from "./nav";

export type ShellLinkProps = {
	to: string;
	/** the link owns its path alone: the seat's router must not treat the paths below it as current */
	exact: boolean;
	className: string;
	children: ReactNode;
	"aria-current"?: "page";
	"aria-label"?: string;
	onClick?: () => void;
};

/** Renders every link in the shell; the route seat passes its router's Link here. */
export type RenderLink = (props: ShellLinkProps) => ReactNode;

export type ShellUser = {
	displayName: string;
	avatarUrl?: string | null;
};

type AppShellCommon = {
	currentPath: string;
	unitName: string;
	/** served path of the unit's mark image, which carries its own background */
	unitMarkSrc: string;
	user: ShellUser;
	onSignOut: () => void;
	renderLink: RenderLink;
	children: ReactNode;
	className?: string;
};

export type AppShellProps = AppShellCommon & {
	view: RoleView;
	/** the visitor's own role, which decides the brand mark independently of the area she's browsing */
	role: SeatRole;
	/**
	 * a soft (!) beside a nav item, keyed by item, valued with what it means; drawn in the side nav
	 * and the phone menu, not the agent's tab bar
	 */
	notices?: NavNotices;
};

export type NavNotices = Partial<Record<NavItemId, string>>;

export const navIcons: Record<Exclude<NavItemId, "profile">, LucideIcon> = {
	home: HouseIcon,
	// a person on a card, not the group `my-team` and `team` wear: a client is the agent's own
	clients: ContactRoundIcon,
	activity: HistoryIcon,
	// a column chart, not a trophy: the page is issued sales and the promotion gates, figures rather than a win
	production: ChartColumnIcon,
	// the um's Recruitment mark: the same people, seen from the agent who brought them in
	recruits: UserPlusIcon,
	"my-team": UsersIcon,
	team: UsersIcon,
	challenges: FlagIcon,
	"unit-production": ChartColumnIcon,
	plans: ShieldIcon,
	sales: HandCoinsIcon,
	recruitment: UserPlusIcon,
	activities: ListChecksIcon,
	reports: FileSpreadsheetIcon,
	persistency: PercentIcon,
	requirements: ClipboardCheckIcon,
	dates: CalendarDaysIcon,
	"custom-data": DatabaseIcon,
};

const focusRing = "outline-none focus-visible:shadow-(--ring-focus)";

export function AppShell(props: AppShellProps) {
	const { view, role, currentPath, user, renderLink, children, className } =
		props;
	const nav = navFor(view, role);

	return (
		<div
			className={cn("flex min-h-dvh flex-col bg-(--surface-muted)", className)}
		>
			<header className="hidden items-center gap-4 border-b border-border bg-card px-6 py-4 md:flex">
				<Brand
					unitName={props.unitName}
					unitMarkSrc={props.unitMarkSrc}
					to={nav.brand}
					renderLink={renderLink}
				/>
				<Identity user={user} to={nav.identity} renderLink={renderLink} />
			</header>

			{nav.phone.kind === "tabs" ? (
				<header className="flex items-center justify-between border-b border-border bg-card py-4 pr-3 pl-5 md:hidden">
					<UnitMark src={props.unitMarkSrc} name={props.unitName} />
					{renderLink({
						to: nav.phone.avatar.to,
						exact: matchesExactly(nav.phone.avatar),
						"aria-label": nav.phone.avatar.label,
						"aria-current": isActive(nav.phone.avatar, currentPath)
							? "page"
							: undefined,
						className: cn(
							"grid size-11 place-items-center rounded-full no-underline",
							focusRing,
						),
						children: <UserAvatar user={user} size={32} />,
					})}
				</header>
			) : (
				<UmPhoneHeader
					items={nav.phone.items}
					currentPath={currentPath}
					unitName={props.unitName}
					unitMarkSrc={props.unitMarkSrc}
					user={user}
					notices={props.notices}
					onSignOut={props.onSignOut}
					renderLink={renderLink}
				/>
			)}

			<div className="flex flex-1">
				<nav
					aria-label="Main"
					className="hidden w-(--menu-w) shrink-0 border-r border-border bg-card px-4 py-6 md:flex"
				>
					<NavList
						entries={nav.desktop}
						currentPath={currentPath}
						user={user}
						notices={props.notices}
						renderLink={renderLink}
						onSignOut={props.onSignOut}
					/>
				</nav>
				<main className="min-w-0 flex-1 px-5 py-4 md:px-9 md:pt-8 md:pb-12">
					{children}
				</main>
			</div>

			{nav.phone.kind === "tabs" ? (
				<nav
					aria-label="Main"
					className="sticky bottom-0 border-t border-border bg-card px-4 pt-2.5 pb-6 md:hidden"
				>
					<ul className="flex gap-1.5">
						{nav.phone.tabs.map((tab) => (
							<li key={tab.id} className="flex flex-1">
								{renderLink({
									to: tab.to,
									exact: matchesExactly(tab),
									"aria-current": isActive(tab, currentPath)
										? "page"
										: undefined,
									className: cn(
										"flex h-(--tab-h) flex-1 flex-col items-center justify-center gap-(--space-3) rounded-lg text-tab text-(--text-placeholder) no-underline hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-foreground [&_svg]:size-4.5",
										focusRing,
									),
									children: (
										<>
											<ItemMark item={tab} user={user} />
											{tab.label}
										</>
									),
								})}
							</li>
						))}
					</ul>
				</nav>
			) : null}
		</div>
	);
}

function Brand({
	unitName,
	unitMarkSrc,
	to,
	renderLink,
}: {
	unitName: string;
	unitMarkSrc: string;
	to: NavItem | null;
	renderLink: RenderLink;
}) {
	const frame = "mr-auto flex min-w-0 items-center gap-2.5";
	const content = (
		<>
			{/* silent: the unit's name reads beside it, and is the link's aria-label */}
			<UnitMark src={unitMarkSrc} />
			<span className="min-w-0 truncate text-brand">{unitName}</span>
		</>
	);

	// an agent has nowhere to go from here: the um area refuses her, so the mark is not a link for her
	if (!to) return <div className={frame}>{content}</div>;
	return renderLink({
		to: to.to,
		exact: matchesExactly(to),
		"aria-label": unitName,
		className: cn(frame, "rounded-md text-foreground no-underline", focusRing),
		children: content,
	});
}

/** `name` only where the mark stands alone; a name already reading beside it makes the mark decorative */
function UnitMark({ src, name }: { src: string; name?: string }) {
	return (
		<img src={src} alt={name ?? ""} className="size-8 shrink-0 rounded-md" />
	);
}

function Identity({
	user,
	to,
	renderLink,
}: {
	user: ShellUser;
	to: NavItem;
	renderLink: RenderLink;
}) {
	const pill =
		"flex min-w-0 max-w-(--field-w) items-center gap-2 rounded-pill bg-card py-(--space-3) pr-2.5 pl-(--space-3) text-caption text-foreground no-underline shadow-(--ring-default)";

	return renderLink({
		to: to.to,
		exact: matchesExactly(to),
		className: cn(pill, "hover:text-foreground hover:bg-accent", focusRing),
		children: (
			<>
				<UserAvatar user={user} size={24} />
				<span className="truncate">{user.displayName}</span>
			</>
		),
	});
}

type NavLinkProps = {
	currentPath: string;
	user: ShellUser;
	notices?: NavNotices;
	renderLink: RenderLink;
	onNavigate?: () => void;
};

const navRow = cn(
	"flex items-center gap-2.5 rounded-md px-2.5 py-(--space-9) text-ui text-muted-foreground no-underline hover:bg-accent hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-foreground [&_svg]:size-(--control-icon) [&_svg]:text-muted-foreground hover:[&_svg]:text-foreground aria-[current=page]:[&_svg]:text-foreground",
	focusRing,
);

/** `onSignOut` puts Sign out at the foot of the list: the desktop sidebar only, the phone drawer has its own */
function NavList({
	entries,
	onSignOut,
	...linkProps
}: NavLinkProps & { entries: NavEntry[]; onSignOut?: () => void }) {
	return (
		<ul className="flex flex-1 flex-col gap-0.5">
			{entries.map((entry) =>
				isNavGroup(entry) ? (
					<NavGroupEntry key={entry.heading} group={entry} {...linkProps} />
				) : (
					<li key={entry.id}>
						<NavLink item={entry} {...linkProps} />
					</li>
				),
			)}
			{onSignOut ? (
				<li className="mt-auto">
					<button
						type="button"
						className={cn(navRow, "w-full")}
						onClick={onSignOut}
					>
						<LogOutIcon aria-hidden="true" className="shrink-0" />
						<span className="truncate">Sign out</span>
					</button>
				</li>
			) : null}
		</ul>
	);
}

function NavGroupEntry({
	group,
	...linkProps
}: NavLinkProps & { group: NavGroup }) {
	const headingId = useId();
	return (
		<li className="mt-6">
			<p
				id={headingId}
				className="px-2.5 pb-1 text-caption text-muted-foreground"
			>
				{group.heading}
			</p>
			<ul aria-labelledby={headingId} className="flex flex-col gap-0.5">
				{group.items.map((item) => (
					<li key={item.id}>
						<NavLink item={item} {...linkProps} />
					</li>
				))}
			</ul>
		</li>
	);
}

function NavLink({
	item,
	currentPath,
	user,
	notices,
	renderLink,
	onNavigate,
}: NavLinkProps & { item: NavItem }) {
	const notice = notices?.[item.id];
	return renderLink({
		to: item.to,
		exact: matchesExactly(item),
		onClick: onNavigate,
		"aria-current": isActive(item, currentPath) ? "page" : undefined,
		className: navRow,
		children: (
			<>
				<ItemMark item={item} user={user} />
				<span className="truncate">{item.label}</span>
				{notice ? <NoticeMark label={notice} /> : null}
			</>
		),
	});
}

/**
 * the phone nav's `profileRows`, drawn where the nav parks them: the screens the tab bar has
 * no room for. the Profile screen places it and hides it from `md` up, where the sidebar lists them
 */
export function ProfileNavRows({
	rows,
	renderLink,
	className,
}: {
	rows: NavItem[];
	renderLink: RenderLink;
	className?: string;
}) {
	if (rows.length === 0) return null;

	return (
		<nav aria-label="More screens" className={className}>
			<ul className="overflow-hidden rounded-md bg-card frame">
				{rows.map((row) => {
					// the avatar stands in for Profile in the shell's nav, and these rows sit on that page
					const Icon = row.id === "profile" ? null : navIcons[row.id];
					return (
						<li className="not-last:shadow-(--divider-bottom)" key={row.id}>
							{renderLink({
								to: row.to,
								exact: matchesExactly(row),
								className: cn(
									"flex items-center gap-2.5 px-5 py-3 text-ui text-foreground no-underline hover:bg-accent hover:text-foreground",
									focusRing,
								),
								children: (
									<>
										{Icon ? (
											<Icon
												aria-hidden="true"
												className="size-(--control-icon) shrink-0 text-muted-foreground"
											/>
										) : null}
										<span className="flex-1 truncate">{row.label}</span>
										<ChevronRightIcon
											aria-hidden="true"
											className="size-3.5 shrink-0 text-muted-foreground"
										/>
									</>
								),
							})}
						</li>
					);
				})}
			</ul>
		</nav>
	);
}

function ItemMark({ item, user }: { item: NavItem; user: ShellUser }) {
	if (item.id === "profile") return <UserAvatar user={user} size={20} />;
	const Icon = navIcons[item.id];
	return <Icon aria-hidden="true" className="shrink-0" />;
}

function UmPhoneHeader({
	items,
	currentPath,
	unitName,
	unitMarkSrc,
	user,
	notices,
	onSignOut,
	renderLink,
}: {
	items: NavEntry[];
	currentPath: string;
	unitName: string;
	unitMarkSrc: string;
	user: ShellUser;
	notices?: NavNotices;
	onSignOut: () => void;
	renderLink: RenderLink;
}) {
	// keyed to the path it opened on, so any navigation (a link here, or back) closes it
	const [openOnPath, setOpenOnPath] = useState<string | null>(null);
	const close = () => setOpenOnPath(null);

	return (
		<header className="flex items-center gap-2 border-b border-border bg-card px-2 py-1 md:hidden">
			<Sheet
				open={openOnPath === currentPath}
				onOpenChange={(open) => setOpenOnPath(open ? currentPath : null)}
			>
				<SheetTrigger asChild>
					<Button variant="ghost" size="icon" className="size-11">
						<MenuIcon />
						<span className="sr-only">Menu</span>
					</Button>
				</SheetTrigger>
				<SheetContent side="left" className="w-(--menu-w) gap-0">
					<SheetHeader>
						<SheetTitle className="truncate pr-8">{unitName}</SheetTitle>
					</SheetHeader>
					<nav aria-label="Main" className="flex flex-1 flex-col px-4">
						<NavList
							entries={items}
							currentPath={currentPath}
							user={user}
							notices={notices}
							renderLink={renderLink}
							onNavigate={close}
						/>
					</nav>
					<div className="flex flex-col items-start gap-2 border-t border-border p-4">
						<span className="flex max-w-full min-w-0 items-center gap-2 text-shortcut">
							<UserAvatar user={user} size={24} />
							<span className="truncate">{user.displayName}</span>
						</span>
						<Button
							variant="ghost"
							size="sm"
							className="-ml-2.5 px-2.5 text-muted-foreground"
							onClick={onSignOut}
						>
							<LogOutIcon data-icon="inline-start" />
							Sign out
						</Button>
					</div>
				</SheetContent>
			</Sheet>
			<UnitMark src={unitMarkSrc} />
			<p className="min-w-0 truncate text-ui font-semibold">{unitName}</p>
		</header>
	);
}

function UserAvatar({ user, size }: { user: ShellUser; size: 20 | 24 | 32 }) {
	return (
		<Avatar
			className={cn(
				"shrink-0",
				size === 20 && "size-5",
				size === 24 && "size-6",
				size === 32 && "size-8",
			)}
		>
			{user.avatarUrl ? <AvatarImage src={user.avatarUrl} alt="" /> : null}
			<AvatarFallback
				aria-hidden="true"
				className="bg-(--slate-200) text-(--slate-700)"
			>
				{/* the role sits on a child: the vendored fallback's cn would drop it beside a colour */}
				<span
					className={cn(
						size === 20 && "text-initials-20",
						size === 24 && "text-initials-24",
						size === 32 && "text-initials-32",
					)}
				>
					{initialsOf(user.displayName)}
				</span>
			</AvatarFallback>
		</Avatar>
	);
}
