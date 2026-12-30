import type { UseFormRegisterReturn } from "react-hook-form";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** one number box with its unit inside the right-hand padding; the unit is drawn, never announced */
export function NumberField({
	id,
	label,
	unit,
	registration,
	error,
	help,
	placeholder,
	className,
}: {
	id: string;
	label: string;
	unit: string;
	registration: UseFormRegisterReturn;
	error?: string;
	help?: string;
	/** the number the box falls back to while it is empty, drawn as the placeholder */
	placeholder?: string;
	className?: string;
}) {
	const describedBy =
		[error ? `${id}-error` : null, help ? `${id}-help` : null]
			.filter(Boolean)
			.join(" ") || undefined;

	return (
		<Field className={cn("gap-1.5", className)}>
			<FieldLabel htmlFor={id}>
				{/* the role sits on a child: the vendored label's cn would drop it */}
				<span className="text-note font-medium">{label}</span>
			</FieldLabel>
			<div className="relative flex items-center">
				<Input
					{...registration}
					aria-describedby={describedBy}
					aria-invalid={error ? true : undefined}
					autoComplete="off"
					className={cn("h-10 pr-11 pl-3", invalidControl)}
					id={id}
					inputMode="numeric"
					placeholder={placeholder}
				/>
				<span
					aria-hidden="true"
					className="absolute right-3 text-note font-regular text-muted-foreground"
				>
					{unit}
				</span>
			</div>
			{error ? <FieldMessage id={`${id}-error`}>{error}</FieldMessage> : null}
			{help ? (
				<FieldDescription id={`${id}-help`}>
					{/* the role sits on a child: the vendored description's cn would drop it */}
					<span className="text-caption font-regular">{help}</span>
				</FieldDescription>
			) : null}
		</Field>
	);
}
