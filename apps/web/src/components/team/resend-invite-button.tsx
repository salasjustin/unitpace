import { useId, useState } from "react";
import { FieldMessage } from "@/components/form/field-message";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type ResendOutcome =
	| { ok: true }
	| { ok: false; reason: "not_invited" | "forbidden" | "email_failed" };

const unsent = "The invite didn't send. Try again.";

const refusal: Record<Extract<ResendOutcome, { ok: false }>["reason"], string> =
	{
		not_invited: "This seat has no open invite to resend.",
		forbidden: "You can't resend this invite.",
		email_failed: unsent,
	};

type Phase =
	| { kind: "idle" }
	| { kind: "sending" }
	| { kind: "sent" }
	| { kind: "failed"; message: string };

export function ResendInviteButton({
	onResend,
	look = "button",
	className,
}: {
	onResend: () => Promise<ResendOutcome>;
	/** the card's full-width outline button, or a compact text press set in a line of text */
	look?: "button" | "text";
	className?: string;
}) {
	const [phase, setPhase] = useState<Phase>({ kind: "idle" });
	const errorId = useId();
	const sending = phase.kind === "sending";

	const resend = async () => {
		if (sending) return;
		setPhase({ kind: "sending" });
		try {
			const outcome = await onResend();
			setPhase(
				outcome.ok
					? { kind: "sent" }
					: { kind: "failed", message: refusal[outcome.reason] },
			);
		} catch {
			setPhase({ kind: "failed", message: unsent });
		}
	};

	const press = {
		type: "button",
		"aria-disabled": sending,
		"aria-describedby": phase.kind === "failed" ? errorId : undefined,
		onClick: resend,
		children: sending
			? "Sending…"
			: phase.kind === "sent"
				? "Invite sent"
				: "Resend invite",
	} as const;
	const refused =
		phase.kind === "failed" ? (
			<FieldMessage id={errorId}>{phase.message}</FieldMessage>
		) : null;

	if (look === "text")
		return (
			<div className={cn("flex flex-wrap items-baseline gap-x-3", className)}>
				<button
					{...press}
					className="rounded-md text-caption font-medium text-foreground outline-none hover:text-(--slate-600) focus-visible:shadow-(--ring-focus)"
				/>
				{refused}
			</div>
		);
	return (
		<div className={cn("flex flex-col gap-1.5", className)}>
			<Button
				{...press}
				variant="outline"
				className="h-10 w-full border-input px-4.5"
			/>
			{refused}
		</div>
	);
}
