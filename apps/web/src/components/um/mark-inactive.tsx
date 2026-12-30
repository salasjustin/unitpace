import { useId, useState } from "react";
import { cn } from "@/lib/utils";
import { drawnTree, type TeamMember } from "@/team/members";
import { ConfirmDialog, SAVE_FAILED } from "./confirm-dialog";

/** writes the tag; resolves to a refusal to show beside the press, or null once it is done */
export type SetInactive = (
	member: TeamMember,
	inactive: boolean,
) => Promise<string | null>;

/** where the team table's tag sits when the agent has nobody above them: the um */
export interface UplineName {
	name: string;
}

const firstName = (name: string) => name.split(/\s+/)[0] ?? name;

/** what a polite live region says once a tag has landed */
export const taggedNotice = (name: string, inactive: boolean) =>
	inactive ? `${name} moved to Inactive.` : `${name} is active again.`;

export type TagPhase =
	| { kind: "idle" }
	| { kind: "acting"; agentCode: string }
	/** `inactive` is the tag that was asked for: once the member carries it, the refusal is stale */
	| { kind: "refused"; agentCode: string; inactive: boolean; message: string };

/**
 * a tag written straight from a press, no dialog between: one write at a time, its refusal or a
 * thrown failure kept for the member that pressed. resolves true once the tag is written
 */
export function useTagPress(onSet: SetInactive | undefined) {
	const [phase, setPhase] = useState<TagPhase>({ kind: "idle" });
	const press = async (member: TeamMember, inactive: boolean) => {
		if (!onSet || phase.kind === "acting") return false;
		const { agentCode } = member;
		setPhase({ kind: "acting", agentCode });
		try {
			const refusal = await onSet(member, inactive);
			if (refusal === null) {
				setPhase({ kind: "idle" });
				return true;
			}
			setPhase({ kind: "refused", agentCode, inactive, message: refusal });
		} catch {
			setPhase({ kind: "refused", agentCode, inactive, message: SAVE_FAILED });
		}
		return false;
	};
	return { phase, press };
}

/** *Mark inactive*'s confirmation: what leaves the active team, who their directs fall under, what stays */
export function MarkInactiveDialog({
	member,
	upline,
	showDelisted = false,
	onAct,
	onOpenChange,
	focusAfterDone,
}: {
	member: TeamMember;
	/** who their directs are drawn under once they are off the tree */
	upline: UplineName | null;
	/** the team table's *Show delisted*: a delisted direct is drawn, and counted, while it is on */
	showDelisted?: boolean;
	onAct: SetInactive;
	onOpenChange: (open: boolean) => void;
	/** where focus goes once the tag is written, for a caller whose press leaves with the agent */
	focusAfterDone?: () => void;
}) {
	// the directs the table will draw under their upline: an inactive direct is itself off the tree,
	// and so is a delisted one unless shown, its own directs coming up in its place
	const directs = drawnTree(member.directs, { showDelisted }).length;
	return (
		<ConfirmDialog
			confirmLabel="Mark inactive"
			confirmingLabel="Marking…"
			description={`${firstName(member.name)} stops counting as part of the active team. Their sign-in stays open.`}
			focusAfterDone={focusAfterDone}
			onAct={() => onAct(member, true)}
			onOpenChange={onOpenChange}
			points={[
				"Active counts, manpower, targets and Home rankings leave them out from today.",
				...(directs > 0 && upline
					? [
							`Their ${directs} ${directs === 1 ? "direct is" : "directs are"} listed under ${upline.name}.`,
						]
					: []),
				"Past production stays in Production. Mark active brings them back.",
			]}
			title={`Mark ${member.name} inactive?`}
			tone="plain"
		/>
	);
}

/**
 * the agent page's press beside *Close seat*: *Mark inactive* behind its confirmation, or *Mark
 * active* straight away for an agent already tagged
 */
export function InactiveToggle({
	member,
	upline,
	onSet,
	className,
}: {
	member: TeamMember;
	upline: UplineName | null;
	onSet: SetInactive;
	className?: string;
}) {
	const [asking, setAsking] = useState(false);
	const [notice, setNotice] = useState("");
	const { phase, press } = useTagPress(onSet);
	const refusalId = useId();
	const inactive = member.inactiveSince !== null;
	const acting = phase.kind === "acting";
	// a refusal for the tag the member now carries answers a question nobody is asking any more, and
	// one for another agent belongs to a page the router has swapped out from under this press
	const refusal =
		phase.kind === "refused" &&
		phase.agentCode === member.agentCode &&
		phase.inactive !== inactive
			? phase.message
			: null;
	return (
		<>
			<button
				aria-busy={acting}
				aria-describedby={refusal ? refusalId : undefined}
				aria-disabled={acting}
				className={cn(
					"relative h-7 shrink-0 rounded-md text-note font-medium outline-none after:absolute after:-inset-x-2 after:-inset-y-2 focus-visible:shadow-(--ring-focus)",
					className,
				)}
				onClick={async () => {
					if (!inactive) return setAsking(true);
					setNotice("");
					if (await press(member, false))
						setNotice(taggedNotice(member.name, false));
				}}
				type="button"
			>
				{acting ? "Marking…" : inactive ? "Mark active" : "Mark inactive"}
			</button>
			{/* its own line under the presses, and no width of its own: in the agent page header a
			    sentence-wide auto column would crush the name beside it */}
			{refusal ? (
				<span
					className="basis-full text-note text-destructive contain-inline-size"
					id={refusalId}
					role="alert"
				>
					{refusal}
				</span>
			) : null}
			{/* the label flips on a press that keeps focus, and nothing tells a reader that; this does */}
			<span aria-live="polite" className="sr-only">
				{notice}
			</span>
			{asking ? (
				<MarkInactiveDialog
					member={member}
					onAct={async (marked) => {
						setNotice("");
						const refusal = await onSet(marked, true);
						if (refusal === null) setNotice(taggedNotice(marked.name, true));
						return refusal;
					}}
					onOpenChange={setAsking}
					upline={upline}
				/>
			) : null}
		</>
	);
}
