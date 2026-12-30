export interface NoticeMarkProps {
	/** what the mark means, read after the label it sits beside and shown on hover */
	label: string;
}

/** a soft amber (!) beside a label: something is waiting, not an alarm */
export function NoticeMark({ label }: NoticeMarkProps) {
	return (
		<span
			title={label}
			className="grid size-4 shrink-0 place-items-center rounded-full border border-notice-ring bg-notice-fill text-tab font-bold text-notice-mark"
		>
			<span aria-hidden="true">!</span>
			{/* the comma parts it from the label in the link's accessible name */}
			<span className="sr-only">, {label}</span>
		</span>
	);
}
