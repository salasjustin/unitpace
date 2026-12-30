import { zodResolver } from "@hookform/resolvers/zod";
import { LogOutIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { type UseFormRegisterReturn, useForm } from "react-hook-form";
import type * as z from "zod";
import type { Seat } from "@/auth/seats.server";
import {
	ProfileNavRows,
	type RenderLink,
} from "@/components/app-shell/app-shell";
import type { NavItem } from "@/components/app-shell/nav";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import {
	CardSave,
	SaveForm,
	saveHeld,
	useSaveConfirmation,
} from "@/components/form/save";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { SeatRole } from "@/db/schema";
import { cn } from "@/lib/utils";
import type {
	AgentProfile,
	AgentRecord,
	LinkableProvider,
	ProviderLink,
} from "@/profile/agent-profile.server";
import { agentDetailsInput } from "@/profile/profile-inputs";
import { longDayLabel, shortDayLabel, tenureLabel } from "./format";
import { ProfilePhoto, type SavePhoto } from "./profile-photo";

type DetailsFormInput = z.input<typeof agentDetailsInput>;
/** the pair as the server takes it: a trimmed name, and null where the box was emptied */
export type AgentDetailsValues = z.output<typeof agentDetailsInput>;

/** the seat is checked again on the way in, so a save can still come back refused */
export type SaveDetailsOutcome =
	| { ok: true }
	| { ok: false; reason: "forbidden" };

export interface AgentProfileProps {
	seat: Seat;
	profile: AgentProfile;
	/**
	 * the phone nav's own rows (`profileRowsFor`), parked here because the tab bar has no room for them.
	 * empty for a seat nobody reports to, and the sidebar lists them from `md` up
	 */
	profileRows: NavItem[];
	/** the seat's router Link, as the shell takes it: a row is a navigation, not a page load */
	renderLink: RenderLink;
	/** manila yyyy-mm-dd; the tenure is read against it, never against a clock in here */
	today: string;
	onSaveDetails: (values: AgentDetailsValues) => Promise<SaveDetailsOutcome>;
	/** hands the seat off to the provider, so a resolved call is usually a departing page */
	onConnect: (provider: LinkableProvider) => Promise<void>;
	onDisconnect: (provider: LinkableProvider) => Promise<void>;
	onSignOut: () => void;
	onSavePhoto: SavePhoto;
	className?: string;
}

// the only map in the repo covers the two invitable roles and is private to its own dialog
const roleWord: Record<SeatRole, string> = {
	um: "Unit manager",
	admin: "Admin",
	agent: "Agent",
};

const providerLabel: Record<LinkableProvider, string> = {
	google: "Google",
};

const SAVE_FAILED = "The details didn't save. Try again.";
const SAVE_FORBIDDEN = "You can't change these details.";
const CONNECTION_FAILED = "The connection didn't change. Try again.";

/** the agent's own screen, reached from the avatar (spec/product.md §3, Profile) */
export function AgentProfileScreen({
	seat,
	profile,
	profileRows,
	renderLink,
	today,
	onSaveDetails,
	onConnect,
	onDisconnect,
	onSignOut,
	onSavePhoto,
	className,
}: AgentProfileProps) {
	return (
		<div className={cn("flex flex-col gap-5", className)}>
			<ProfileHeader onSavePhoto={onSavePhoto} seat={seat} />
			<ProfileNavRows
				className="md:hidden"
				renderLink={renderLink}
				rows={profileRows}
			/>
			{/* the cards keep to two thirds of the width from lg, and stack full width below it */}
			<div className="grid gap-5 lg:grid-cols-3">
				<div className="flex flex-col gap-5 lg:col-span-2">
					<DetailsCard
						email={seat.email}
						mobile={profile.mobile}
						name={seat.name}
						onConnect={onConnect}
						onDisconnect={onDisconnect}
						onSave={onSaveDetails}
						providers={profile.providers}
					/>
					<RecordCard
						agentCode={seat.agentCode}
						asOf={profile.asOf}
						record={profile.record}
						today={today}
					/>
				</div>
			</div>
			{/* from md the sidebar carries Sign out */}
			<Button
				className="h-11 justify-start px-2.5 text-muted-foreground md:hidden"
				onClick={onSignOut}
				type="button"
				variant="ghost"
			>
				<LogOutIcon aria-hidden="true" data-icon="inline-start" />
				{/* the role sits on a child: the vendored button's cn would drop it beside a colour */}
				<span className="text-ui">Sign out</span>
			</Button>
		</div>
	);
}

function ProfileHeader({
	seat,
	onSavePhoto,
}: {
	seat: Seat;
	onSavePhoto: SavePhoto;
}) {
	return (
		<div className="flex flex-col gap-1.5">
			<div className="flex items-center gap-4">
				<ProfilePhoto
					image={seat.image}
					name={seat.name}
					onSavePhoto={onSavePhoto}
				/>
				<h1 className="min-w-0 font-display text-h3 md:text-h2">{seat.name}</h1>
			</div>
			<p className="flex flex-wrap items-center gap-2.5 text-subtle text-muted-foreground">
				<span>{roleWord[seat.role]}</span>
				{seat.agentCode === null ? null : (
					<>
						<Dot />
						<span className="font-mono text-code text-(--slate-600)">
							{seat.agentCode}
						</span>
					</>
				)}
			</p>
		</div>
	);
}

function Dot() {
	return (
		<span aria-hidden="true" className="text-(--slate-300)">
			&middot;
		</span>
	);
}

function ProfileCard({
	title,
	titleId,
	className,
	children,
}: {
	title: string;
	titleId: string;
	className?: string;
	children: ReactNode;
}) {
	return (
		<section
			aria-labelledby={titleId}
			className={cn(
				"flex flex-col gap-4.5 rounded-md bg-card p-4 shadow-(--ring-default) md:p-6",
				className,
			)}
		>
			<h2 className="font-display text-h4" id={titleId}>
				{title}
			</h2>
			{children}
		</section>
	);
}

function DetailsCard({
	name,
	mobile,
	email,
	providers,
	onSave,
	onConnect,
	onDisconnect,
}: {
	name: string;
	mobile: string | null;
	email: string;
	providers: ProviderLink[];
	onSave: AgentProfileProps["onSaveDetails"];
	onConnect: AgentProfileProps["onConnect"];
	onDisconnect: AgentProfileProps["onDisconnect"];
}) {
	return (
		<ProfileCard title="Your details" titleId="profile-details-title">
			<DetailsForm email={email} mobile={mobile} name={name} onSave={onSave} />
			<Connections
				onConnect={onConnect}
				onDisconnect={onDisconnect}
				providers={providers}
			/>
		</ProfileCard>
	);
}

function DetailsForm({
	name,
	mobile,
	email,
	onSave,
}: {
	name: string;
	mobile: string | null;
	email: string;
	onSave: AgentProfileProps["onSaveDetails"];
}) {
	const saved = useSaveConfirmation();
	const { register, handleSubmit, reset, setError, clearErrors, formState } =
		useForm<DetailsFormInput, unknown, AgentDetailsValues>({
			resolver: zodResolver(agentDetailsInput),
			// a seat who has never typed a number opens on an empty box, not on a null the input warns about
			defaultValues: { displayName: name, mobile: mobile ?? "" },
		});
	const { errors, isSubmitting } = formState;
	const held = saveHeld(formState);

	const save = handleSubmit(async (values) => {
		clearErrors("root");
		const outcome = await onSave(values).catch(() => null);
		if (!outcome) {
			setError("root", { message: SAVE_FAILED });
			return;
		}
		if (!outcome.ok) {
			setError("root", { message: SAVE_FORBIDDEN });
			return;
		}
		// what was saved is the new baseline, so Save goes quiet again until the next edit
		reset({ displayName: values.displayName, mobile: values.mobile ?? "" });
		saved.confirm();
	});

	return (
		<SaveForm held={held} onEdit={saved.clear} onSubmit={save}>
			<FieldGroup className="gap-4.5">
				<div className="grid gap-4.5 md:grid-cols-2">
					<TextField
						autoComplete="name"
						error={errors.displayName?.message}
						id="profile-name"
						label="Display name"
						registration={register("displayName")}
					/>
					{/* free-form, so nothing here can refuse it */}
					<TextField
						autoComplete="tel"
						id="profile-mobile"
						label="Mobile"
						registration={register("mobile")}
						type="tel"
					/>
				</div>
				<div className="flex flex-col gap-1.5">
					<span className="text-ui">Email</span>
					<p className="text-subtle break-words">{email}</p>
				</div>
			</FieldGroup>
			<CardSave
				errorId="profile-details-error"
				held={held}
				label="Save details"
				refusal={errors.root?.message}
				saved={saved.showing}
				saving={isSubmitting}
			/>
		</SaveForm>
	);
}

function TextField({
	id,
	label,
	registration,
	error,
	autoComplete,
	type,
}: {
	id: string;
	label: string;
	registration: UseFormRegisterReturn;
	error?: string;
	autoComplete: string;
	type?: "tel";
}) {
	return (
		<Field className="gap-1.5">
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<Input
				{...registration}
				aria-describedby={error ? `${id}-error` : undefined}
				aria-invalid={error ? true : undefined}
				autoComplete={autoComplete}
				className={cn("h-12 px-3 md:h-10", invalidControl)}
				id={id}
				type={type}
			/>
			{error ? <FieldMessage id={`${id}-error`}>{error}</FieldMessage> : null}
		</Field>
	);
}

/**
 * one row per linkable provider, linked or not (spec/product.md §3: *linked Google*). the
 * artboard's profile-url box is stale — nothing on this screen stores a url
 */
function Connections({
	providers,
	onConnect,
	onDisconnect,
}: {
	providers: ProviderLink[];
	onConnect: AgentProfileProps["onConnect"];
	onDisconnect: AgentProfileProps["onDisconnect"];
}) {
	if (providers.length === 0) return null;
	return (
		<div className="flex flex-col gap-3">
			<h3 className="text-ui" id="profile-connections-title">
				Sign in with
			</h3>
			<ul
				aria-labelledby="profile-connections-title"
				className="flex flex-col gap-3"
			>
				{providers.map((link) => (
					<ProviderRow
						key={link.provider}
						link={link}
						onConnect={onConnect}
						onDisconnect={onDisconnect}
					/>
				))}
			</ul>
		</div>
	);
}

type ChangePhase =
	| { kind: "idle" }
	| { kind: "working" }
	| { kind: "failed"; message: string };

function ProviderRow({
	link,
	onConnect,
	onDisconnect,
}: {
	link: ProviderLink;
	onConnect: AgentProfileProps["onConnect"];
	onDisconnect: AgentProfileProps["onDisconnect"];
}) {
	const [phase, setPhase] = useState<ChangePhase>({ kind: "idle" });
	const errorId = useId();
	const working = phase.kind === "working";
	const label = providerLabel[link.provider];

	const change = async () => {
		if (working) return;
		setPhase({ kind: "working" });
		try {
			await (link.linked ? onDisconnect : onConnect)(link.provider);
			// the row reads its linked state off the next read, so a landed change settles back to idle
			setPhase({ kind: "idle" });
		} catch {
			setPhase({ kind: "failed", message: CONNECTION_FAILED });
		}
	};

	return (
		<li className="flex flex-col gap-1.5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<span className="flex flex-col">
					<span className="text-ui">{label}</span>
					<span className="text-note text-muted-foreground">
						{link.linked ? "Connected" : "Not connected"}
					</span>
				</span>
				<Button
					aria-describedby={phase.kind === "failed" ? errorId : undefined}
					aria-busy={working}
					aria-disabled={working}
					className="h-10 border-input px-4.5"
					onClick={change}
					type="button"
					variant="outline"
				>
					{working
						? link.linked
							? "Disconnecting…"
							: "Connecting…"
						: link.linked
							? `Disconnect ${label}`
							: `Connect ${label}`}
				</Button>
			</div>
			{phase.kind === "failed" ? (
				<FieldMessage id={errorId}>{phase.message}</FieldMessage>
			) : null}
		</li>
	);
}

/**
 * the carrier's own reading of the seat. every field can be missing, and so can the whole record —
 * the closing sentence points at the unit manager, so an absence is explained rather than an error
 */
function RecordCard({
	agentCode,
	record,
	asOf,
	today,
}: {
	agentCode: string | null;
	record: AgentRecord | null;
	asOf: string | null;
	today: string;
}) {
	const code = record?.agentCode ?? agentCode;

	return (
		<ProfileCard
			className="gap-2"
			title="Agent record"
			titleId="profile-record-title"
		>
			{code === null ? (
				<p className="text-subtle text-muted-foreground">
					This seat has no agent code, so Pru reports nothing for it.
				</p>
			) : (
				<dl className="flex flex-col">
					{record === null ? null : (
						<RecordRow label="Agent name">
							{record.name ?? <Absent>No name</Absent>}
						</RecordRow>
					)}
					<RecordRow label="Agent code">
						<span className="font-mono text-code">{code}</span>
					</RecordRow>
					{record === null ? null : (
						<>
							<RecordRow label="Date Appointed">
								{record.appointmentDate === null ? (
									<Absent>No date</Absent>
								) : (
									longDayLabel(record.appointmentDate)
								)}
							</RecordRow>
							<RecordRow label="Tenure">
								{record.appointmentDate === null ? (
									<Absent>Not known</Absent>
								) : (
									tenureLabel(record.appointmentDate, today)
								)}
							</RecordRow>
						</>
					)}
				</dl>
			)}
			{code !== null && record === null ? (
				<p className="text-subtle text-muted-foreground">
					Pru hasn't reported this code yet.
				</p>
			) : null}
			<p className="text-caption font-regular text-muted-foreground">
				{asOf === null ? null : `As of ${shortDayLabel(asOf)}. `}
				If something here is wrong, ask your unit manager.
			</p>
		</ProfileCard>
	);
}

function RecordRow({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) {
	return (
		<div className="flex gap-3 py-2.5 not-last:shadow-(--divider-bottom)">
			<dt className="flex-1 text-subtle text-muted-foreground">{label}</dt>
			<dd className="min-w-0 text-right text-ui break-words">{children}</dd>
		</div>
	);
}

function Absent({ children }: { children: string }) {
	return <span className="text-muted-foreground">{children}</span>;
}
