import { type LucideIcon, MailIcon, UserXIcon } from "lucide-react";
import type { ReactNode } from "react";
import { shortDayLabel } from "@/components/agent/format";
import { cn } from "@/lib/utils";
import { type CloseOutcome, CloseSeatButton } from "./close-seat-dialog";
import { ResendInviteButton, type ResendOutcome } from "./resend-invite-button";

/** a seat that still has sign-in to end: who it belongs to, and the write that ends it */
type Closable = {
	/** named in the confirmation; absent, it says *This agent* */
	agentName?: string;
	onClose: () => Promise<CloseOutcome>;
};

export type AgentSignInCardProps = {
	email: string;
	className?: string;
} & (
	| ({ status: "active" } & Closable)
	| ({
			status: "invited";
			/** yyyy-mm-dd */
			invitedOn: string;
			/** the seat was saved but its invite email never went out */
			unsent?: boolean;
			onResend: () => Promise<ResendOutcome>;
	  } & Closable)
	| { status: "closed" }
);

/** agent detail: the seat's sign-in email, and the invite while it is unopened */
export function AgentSignInCard(props: AgentSignInCardProps) {
	return (
		<section
			className={cn(
				"flex flex-col gap-3.5 rounded-md bg-card p-5.5 shadow-(--ring-default)",
				props.className,
			)}
		>
			<h2 className="font-display text-h4">Sign-in</h2>
			<Detail label="Sign-in email">
				<span className="block truncate">{props.email}</span>
			</Detail>
			{props.status === "invited" ? (
				<>
					<Note
						detail={
							<>
								{props.unsent ? "Added" : "Invited"}{" "}
								{shortDayLabel(props.invitedOn)}
								{props.unsent ? ". Resend invite sends it." : null}
							</>
						}
						icon={MailIcon}
						title={props.unsent ? "Invite email not sent" : "Invite not opened"}
					/>
					<ResendInviteButton onResend={props.onResend} />
				</>
			) : null}
			{props.status === "closed" ? (
				<Note
					detail="Sign-in has ended."
					icon={UserXIcon}
					title="Seat closed"
				/>
			) : (
				<CloseSeatButton agentName={props.agentName} onClose={props.onClose} />
			)}
		</section>
	);
}

/** the standing of the seat, under its email: what is waiting, or what has ended */
function Note({
	icon: Icon,
	title,
	detail,
}: {
	icon: LucideIcon;
	title: string;
	detail: ReactNode;
}) {
	return (
		<div className="flex items-start gap-2.5 rounded-md bg-(--surface-muted) px-3.5 py-3 shadow-(--ring-default)">
			<Icon aria-hidden="true" className="mt-px size-4 shrink-0" />
			<div className="flex min-w-0 flex-1 flex-col gap-0.5">
				<span className="text-note font-semibold">{title}</span>
				<span className="text-caption font-regular text-muted-foreground">
					{detail}
				</span>
			</div>
		</div>
	);
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex min-w-0 flex-col gap-1.5">
			<span className="text-note font-medium">{label}</span>
			<div className="text-control font-regular">{children}</div>
		</div>
	);
}
