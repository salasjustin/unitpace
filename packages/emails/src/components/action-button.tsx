import { Button } from "react-email";
import { color, radius, space, text } from "../theme";

export interface ActionButtonProps {
	href: string;
	label: string;
}

export function ActionButton({ href, label }: ActionButtonProps) {
	return (
		<Button
			href={href}
			style={{
				...text.control,
				display: "inline-block",
				// 24px line + 8px above and below: --control-h (40px)
				padding: `${space.s8} ${space.s16}`,
				margin: `0 0 ${space.s16}`,
				borderRadius: radius.md,
				backgroundColor: color.surfaceSolid,
				color: color.textOnSolid,
				textDecoration: "none",
			}}
		>
			{label}
		</Button>
	);
}
