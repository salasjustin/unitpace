import { PlusIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";
import { FieldMessage } from "@/components/form/field-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { capReach } from "./rows";

/** one number box in the sentence: what it registers, what it holds, and why it was refused */
interface SentenceBox {
	registration: UseFormRegisterReturn;
	value: string;
	error?: string;
}

type Ceiling = "daily" | "total";

const CEILING: Record<
	Ceiling,
	{ pill: string; name: string; tail: string; per: "day" | "all" }
> = {
	daily: {
		pill: "Max a day",
		name: "Max points a day",
		tail: "pts a day",
		per: "day",
	},
	total: {
		pill: "Max in total",
		name: "Max points in total",
		tail: "pts in total",
		per: "all",
	},
};

// through cn so the conformance gate sees these class names; a bare string const is invisible to it.
// a blank in the sentence: only the input's bottom edge drawn. focus thickens it to the ring colour
// over a muted fill, so a refused blank, red whether focused or not, still shows focus by the fill.
// the input's shadow-xs stays: shadow-none is a colour literal to the gate, and at 1px down it only
// softens the rule
const numberBlank = cn(
	"h-10 w-12 rounded-none border-0 border-b px-1 text-center",
	"placeholder:text-(--text-placeholder)",
	"focus-visible:border-b-2 focus-visible:bg-muted focus-visible:ring-0",
	"aria-invalid:border-b-2 aria-invalid:ring-0",
);

// the catalogue's dashed add pill: an outline laid inside the edge, and a 44px hit area however
// small the drawn box
const addPill = cn(
	"relative inline-flex items-center gap-0.5 rounded-pill px-2 py-0.5 text-caption",
	"outline-1 outline-input -outline-offset-1 outline-dashed",
	"after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2",
	"hover:bg-muted focus-visible:shadow-(--ring-focus)",
);

/**
 * a row's points as one sentence — `3 pts every 1 FB post` — and its two ceilings, each behind
 * a press until it is wanted. a ceiling holding a value opens with its line showing; its remove
 * empties the box, so a closed ceiling is never sent
 */
export function PointsSentence({
	idBase,
	name,
	pointsEach,
	forEveryN,
	dailyCap,
	totalCap,
	onClearCap,
}: {
	idBase: string;
	/** what the row pays for, closing the sentence; null while nothing is picked */
	name: string | null;
	pointsEach: SentenceBox;
	forEveryN: SentenceBox;
	dailyCap: SentenceBox;
	totalCap: SentenceBox;
	onClearCap: (ceiling: Ceiling) => void;
}) {
	const id = (part: string) => `${idBase}-${part}`;
	const [opened, setOpened] = useState<ReadonlySet<Ceiling>>(new Set());
	// the press that just opened or closed a line, whose other half takes focus once it is drawn
	const [moved, setMoved] = useState<{
		ceiling: Ceiling;
		to: "box" | "pill";
	}>();
	const boxes = useRef<Partial<Record<Ceiling, HTMLInputElement | null>>>({});
	const pills = useRef<Partial<Record<Ceiling, HTMLButtonElement | null>>>({});
	const caps = { daily: dailyCap, total: totalCap };
	const shown = (ceiling: Ceiling) =>
		opened.has(ceiling) || caps[ceiling].value.trim() !== "";

	useEffect(() => {
		if (moved === undefined) return;
		(moved.to === "box" ? boxes : pills).current[moved.ceiling]?.focus();
	}, [moved]);

	const open = (ceiling: Ceiling) => {
		setOpened((now) => new Set(now).add(ceiling));
		setMoved({ ceiling, to: "box" });
	};
	const close = (ceiling: Ceiling) => {
		setOpened((now) => {
			const next = new Set(now);
			next.delete(ceiling);
			return next;
		});
		onClearCap(ceiling);
		setMoved({ ceiling, to: "pill" });
	};

	const reach = { pointsEach: pointsEach.value, forEveryN: forEveryN.value };
	const closed = (["daily", "total"] as const).filter(
		(ceiling) => !shown(ceiling),
	);

	return (
		<fieldset className="flex flex-col gap-3">
			<legend className="pb-3 font-display text-h4">Points</legend>
			<div className="flex flex-col gap-1.5">
				<div className="flex flex-wrap items-center gap-2 text-ui">
					<SentenceInput
						box={pointsEach}
						id={id("points")}
						label="Points each"
						placeholder="5"
					/>
					<span className="whitespace-nowrap">pts every</span>
					<SentenceInput
						box={forEveryN}
						id={id("every")}
						label="For every"
						placeholder="1"
					/>
					{name === null ? null : (
						<span className="font-semibold break-words">{name}</span>
					)}
				</div>
				{pointsEach.error ? (
					<FieldMessage id={`${id("points")}-error`}>
						{pointsEach.error}
					</FieldMessage>
				) : null}
				{forEveryN.error ? (
					<FieldMessage id={`${id("every")}-error`}>
						{forEveryN.error}
					</FieldMessage>
				) : null}
			</div>

			{(["daily", "total"] as const).map((ceiling) => {
				if (!shown(ceiling)) return null;
				const box = caps[ceiling];
				const boxId = id(ceiling);
				const help = capReach(
					{ ...reach, cap: box.value },
					CEILING[ceiling].per,
				);
				return (
					<div className="flex flex-col gap-1.5" key={ceiling}>
						<div className="flex flex-wrap items-center gap-2 text-ui">
							<span>Max</span>
							<SentenceInput
								box={box}
								help={help ? `${boxId}-help` : undefined}
								id={boxId}
								label={CEILING[ceiling].name}
								onBox={(element) => {
									boxes.current[ceiling] = element;
								}}
							/>
							<span>{CEILING[ceiling].tail}</span>
							<Button
								aria-label={`Remove ${CEILING[ceiling].pill.toLowerCase()}`}
								className="size-11 text-muted-foreground pointer-fine:size-9"
								onClick={() => close(ceiling)}
								size="icon"
								type="button"
								variant="ghost"
							>
								<XIcon aria-hidden="true" className="size-4" />
							</Button>
						</div>
						{box.error ? (
							<FieldMessage id={`${boxId}-error`}>{box.error}</FieldMessage>
						) : null}
						{help ? (
							<p
								className="text-caption text-muted-foreground"
								id={`${boxId}-help`}
							>
								{help}
							</p>
						) : null}
					</div>
				);
			})}

			{closed.length === 0 ? null : (
				<div className="flex flex-wrap gap-2">
					{closed.map((ceiling) => (
						<button
							aria-label={`Add ${CEILING[ceiling].pill.toLowerCase()}`}
							className={addPill}
							key={ceiling}
							onClick={() => open(ceiling)}
							ref={(element) => {
								pills.current[ceiling] = element;
							}}
							type="button"
						>
							<PlusIcon aria-hidden="true" className="size-3" />
							{CEILING[ceiling].pill}
						</button>
					))}
				</div>
			)}
		</fieldset>
	);
}

/** a number box inside the sentence, named for its part of it since the words around it are no label */
function SentenceInput({
	box,
	id,
	label,
	placeholder,
	help,
	onBox,
}: {
	box: SentenceBox;
	id: string;
	label: string;
	placeholder?: string;
	/** the id of the line under the box that says what it comes to */
	help?: string;
	onBox?: (element: HTMLInputElement | null) => void;
}) {
	const { ref, ...registration } = box.registration;
	const describedBy =
		[box.error ? `${id}-error` : null, help ?? null]
			.filter(Boolean)
			.join(" ") || undefined;
	return (
		<Input
			{...registration}
			aria-describedby={describedBy}
			aria-invalid={box.error ? true : undefined}
			aria-label={label}
			autoComplete="off"
			className={numberBlank}
			id={id}
			inputMode="numeric"
			placeholder={placeholder}
			ref={(element) => {
				ref(element);
				onBox?.(element);
			}}
		/>
	);
}
