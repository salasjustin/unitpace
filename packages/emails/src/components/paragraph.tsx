import type { PropsWithChildren } from "react";
import { Text } from "react-email";
import { color, space, text } from "../theme";

export function Paragraph({ children }: PropsWithChildren) {
	return (
		<Text
			style={{
				...text.p,
				margin: `0 0 ${space.s16}`,
				color: color.textPrimary,
			}}
		>
			{children}
		</Text>
	);
}
