import { ToggleGroup } from "radix-ui";
import { type Ref, useRef, useState } from "react";
import type { Occupation } from "@/activity/catalogue.server";
import type { ClientStep } from "@/activity/funnels";
import { rowClient } from "@/challenge/challenge-inputs";
import type { RowClient } from "@/challenge/row-clients.server";
import { choicePill } from "@/components/form/choice-pill";
import { FieldMessage } from "@/components/form/field-message";
import { type ChallengeRefusal, challengeRefusal } from "./challenge-refusals";

/** a row that pays for any client */
export const NO_CLIENT: RowClient = {
	occupationId: null,
	reachedStep: null,
	neverStep: null,
	idleDays: null,
};

/** what a row sends: null where nothing narrows its clients, which the write stores as no row at all */
export const clientToSend = (client: RowClient): RowClient | null =>
	Object.values(client).every((value) => value === null) ? null : client;

/** the endpoint's own rule on the pair: a never step at or before the one got as far as matches nobody */
export function neverStepError(client: RowClient): string | null {
	const parsed = rowClient.safeParse(client);
	if (parsed.success) return null;
	return (
		parsed.error.issues.find((issue) => issue.path[0] === "neverStep")
			?.message ?? null
	);
}

/**
 * a dialog's client conditions: the picks, the pair's own check a submit runs first, and the write's
 * two refusals of them, each held beside the control it names. the props spread onto the two
 * field components
 */
export function useClientConditions(initial: RowClient | null) {
	const [client, setClient] = useState(initial ?? NO_CLIENT);
	const [neverError, setNeverError] = useState<string | null>(null);
	const [occupationRefusal, setOccupationRefusal] = useState<string | null>(
		null,
	);
	const [clientRefusal, setClientRefusal] = useState<string | null>(null);
	const neverRef = useRef<HTMLDivElement>(null);

	const change = (next: RowClient) => {
		setClient(next);
		setClientRefusal(null);
		if (next.occupationId !== client.occupationId) setOccupationRefusal(null);
		// marked once a submit found it; from then on it clears the moment the pair reads right
		if (neverError !== null) setNeverError(neverStepError(next));
	};

	return {
		client,
		/** the submit's first pass: false, with the pair marked and its pills focused, where it fails */
		passes: () => {
			const never = neverStepError(client);
			if (never === null) return true;
			setNeverError(never);
			neverRef.current
				?.querySelector<HTMLElement>("[aria-checked=true]")
				?.focus();
			return false;
		},
		/** a write's refusal drawn beside the conditions; false for a reason they do not carry */
		refused: (refusal: ChallengeRefusal) => {
			if (refusal.reason === "unknown_occupation") {
				setOccupationRefusal(challengeRefusal(refusal));
				return true;
			}
			if (refusal.reason === "client_not_on_client_step") {
				setClientRefusal(challengeRefusal(refusal));
				return true;
			}
			return false;
		},
		/** back to any client, as a base that draws no conditions leaves them */
		clear: () => {
			setClient(NO_CLIENT);
			setNeverError(null);
			setOccupationRefusal(null);
			setClientRefusal(null);
		},
		occupationProps: {
			value: client.occupationId,
			onChange: (occupationId: string | null) =>
				change({ ...client, occupationId }),
			refusal: occupationRefusal,
		},
		historyProps: {
			client,
			onChange: change,
			neverError,
			neverRef,
			refusal: clientRefusal,
		},
	};
}

// no catalogue id carries an underscore, so the pick for *any* cannot collide with an occupation
const ANY = "_any";

interface Choice<V> {
	value: V | null;
	label: string;
}

const REACHED: Choice<ClientStep>[] = [
	{ value: null, label: "Any step" },
	{ value: "presented", label: "Presented" },
	{ value: "closed", label: "Closed" },
];

const NEVER: Choice<ClientStep>[] = [
	{ value: null, label: "Doesn’t matter" },
	{ value: "closed", label: "Closed" },
	{ value: "submitted", label: "Submitted" },
];

/** the board's *over a month* and *over two months*, as the days the row stores */
const IDLE: Choice<number>[] = [
	{ value: null, label: "Any time" },
	{ value: 30, label: "Over a month" },
	{ value: 60, label: "Over two months" },
];

/** one condition as a row of pills, one pick always held: its *any* pill is the null */
function ChoiceRow<V extends string | number>({
	id,
	label,
	choices,
	value,
	onChange,
	error,
	groupRef,
}: {
	id: string;
	label: string;
	choices: Choice<V>[];
	value: V | null;
	onChange: (value: V | null) => void;
	/** the refusal drawn under the pills, which the group points at */
	error?: string | null;
	groupRef?: Ref<HTMLDivElement>;
}) {
	const keyOf = (one: V | null) => (one === null ? ANY : String(one));
	return (
		<div className="flex flex-col gap-1.5">
			<span className="text-note font-medium" id={`${id}-label`}>
				{label}
			</span>
			<ToggleGroup.Root
				aria-describedby={error ? `${id}-error` : undefined}
				aria-labelledby={`${id}-label`}
				className="flex flex-wrap gap-1.5"
				onValueChange={(next) => {
					// radix clears a single group when its checked item is pressed again; a pick stays
					if (next === "") return;
					const picked = choices.find((one) => keyOf(one.value) === next);
					if (picked) onChange(picked.value);
				}}
				ref={groupRef}
				type="single"
				value={keyOf(value)}
			>
				{choices.map((one) => (
					<ToggleGroup.Item
						className={choicePill}
						key={keyOf(one.value)}
						value={keyOf(one.value)}
					>
						{one.label}
					</ToggleGroup.Item>
				))}
			</ToggleGroup.Root>
			{/* mounted and never hidden: a region that appears holding its text is read by nobody */}
			<div className="empty:sr-only" role="alert">
				{error ? <FieldMessage id={`${id}-error`}>{error}</FieldMessage> : null}
			</div>
		</div>
	);
}

/** the client's occupation off the unit's list, drawn among the row's details */
export function OccupationField({
	idBase,
	occupations,
	value,
	onChange,
	refusal,
}: {
	idBase: string;
	/** the unit's list, in its own order */
	occupations: readonly Occupation[];
	value: string | null;
	onChange: (occupationId: string | null) => void;
	/** the write's refusal of the pick, drawn under it */
	refusal?: string | null;
}) {
	return (
		<ChoiceRow
			choices={[
				{ value: null, label: "Any occupation" },
				...occupations.map((one) => ({ value: one.id, label: one.name })),
			]}
			error={refusal}
			id={`${idBase}-client-occupation`}
			label="Occupation of the client"
			onChange={onChange}
			value={value}
		/>
	);
}

/**
 * which of the unit's clients a client-step row pays for, by their history as it stood the day the
 * challenge starts: how far they got, what never happened, and how long they have been quiet
 */
export function ClientHistoryFields({
	idBase,
	client,
	onChange,
	neverError,
	refusal,
	neverRef,
}: {
	idBase: string;
	client: RowClient;
	onChange: (client: RowClient) => void;
	/** the never step refused against the step got as far as */
	neverError?: string | null;
	/** the write's refusal of the conditions as a whole */
	refusal?: string | null;
	/** the *But never* pills, which a refused submit focuses */
	neverRef?: Ref<HTMLDivElement>;
}) {
	const id = (part: string) => `${idBase}-client-${part}`;
	return (
		<fieldset
			aria-describedby={[id("help"), refusal ? id("refusal") : null]
				.filter(Boolean)
				.join(" ")}
			aria-labelledby={id("head")}
			className="flex min-w-0 flex-col gap-4"
		>
			<div className="flex flex-wrap items-baseline gap-x-2.5">
				<span className="font-display text-h4" id={id("head")}>
					Only clients who
				</span>
				<span className="text-note text-muted-foreground" id={id("help")}>
					read from what the unit logged before the challenge starts
				</span>
			</div>
			<ChoiceRow
				choices={REACHED}
				id={id("reached")}
				label="Got as far as"
				onChange={(reachedStep) => onChange({ ...client, reachedStep })}
				value={client.reachedStep}
			/>
			<ChoiceRow
				choices={NEVER}
				error={neverError}
				groupRef={neverRef}
				id={id("never")}
				label="But never"
				onChange={(neverStep) => onChange({ ...client, neverStep })}
				value={client.neverStep}
			/>
			<ChoiceRow
				choices={IDLE}
				id={id("idle")}
				label="And it has been"
				onChange={(idleDays) => onChange({ ...client, idleDays })}
				value={client.idleDays}
			/>
			<div className="empty:sr-only" role="alert">
				{refusal ? (
					<FieldMessage id={id("refusal")}>{refusal}</FieldMessage>
				) : null}
			</div>
		</fieldset>
	);
}
