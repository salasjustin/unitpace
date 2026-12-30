import { useEffect, useRef, useState } from "react";
import type { ConvertRecruitResult } from "@/auth/recruit-conversion.server";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/um/confirm-dialog";
import { cn } from "@/lib/utils";
import type { RecruitPage } from "@/recruit/recruit-record.server";
import {
	conversionRefusal,
	NOT_ON_APP_YET,
	NOT_SIGNED_IN_YET,
} from "./recruit-refusals";

export interface MakeAgentProps {
	recruit: Pick<
		RecruitPage,
		"id" | "name" | "onApp" | "signedIn" | "codedOn" | "isAgent"
	>;
	/** answers with the conversion's outcome, and re-reads the page before answering once it lands */
	onMakeAgent: (entry: { recruitId: string }) => Promise<ConvertRecruitResult>;
	className?: string;
}

type Phase = "idle" | "confirming" | "cancelled" | "made";

/**
 * a coded recruit's way to an agent seat, and once through it the line saying so. nothing before
 * they are coded: the coding group says what is still missing
 */
export function MakeAgent({ recruit, onMakeAgent, className }: MakeAgentProps) {
	const [phase, setPhase] = useState<Phase>("idle");
	const press = useRef<HTMLButtonElement>(null);
	const madeLine = useRef<HTMLParagraphElement>(null);
	const firstName = recruit.name.split(" ")[0] ?? recruit.name;

	// the dialog has no trigger to hand focus back to, and on a conversion the press itself is gone
	useEffect(() => {
		if (phase === "made" && recruit.isAgent) madeLine.current?.focus();
		if (phase === "cancelled") press.current?.focus();
	}, [phase, recruit.isAgent]);

	const standing = recruit.isAgent ? (
		<p className="text-ui outline-none" ref={madeLine} tabIndex={-1}>
			{firstName} is an agent now.
		</p>
	) : recruit.codedOn === null ? null : recruit.signedIn ? (
		<Button
			className="h-11 px-4 pointer-fine:h-9"
			onClick={() => setPhase("confirming")}
			ref={press}
			type="button"
		>
			Make them an agent
		</Button>
	) : (
		<p className="text-ui text-(--text-subtle)">
			{recruit.onApp ? NOT_SIGNED_IN_YET : NOT_ON_APP_YET}
		</p>
	);
	if (standing === null) return null;

	return (
		<div className={cn("flex flex-col items-start", className)}>
			{standing}
			{phase === "confirming" ? (
				<ConfirmDialog
					cancelLabel="Not yet"
					confirmingLabel="Making them an agent…"
					confirmLabel="Make them an agent"
					description="They keep their login and sign in to the agent screens from now on. Their recruit record stays."
					onAct={async () => {
						const outcome = await onMakeAgent({ recruitId: recruit.id });
						if (!outcome.ok) return conversionRefusal(outcome);
						setPhase("made");
						return null;
					}}
					onOpenChange={(open) => {
						if (!open)
							setPhase((prior) => (prior === "made" ? prior : "cancelled"));
					}}
					title={`Make ${recruit.name} an agent?`}
					tone="plain"
				/>
			) : null}
		</div>
	);
}
