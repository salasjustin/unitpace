import type { PropsWithChildren } from "react";
import { Body, Container, Head, Hr, Html, Section, Text } from "react-email";
import { color, font, size, space, text } from "../theme";

export interface LayoutProps extends PropsWithChildren {
	unitName: string;
	senderName: string;
}

export function Layout({ unitName, senderName, children }: LayoutProps) {
	return (
		<Html lang="en">
			<Head>
				<title>{unitName}</title>
			</Head>
			<Body
				style={{
					margin: 0,
					fontFamily: font.sans,
					backgroundColor: color.surfacePage,
					// explicit ink: clients that force dark mode invert inherited text
					// while still honouring an explicit background
					color: color.textPrimary,
				}}
			>
				<Container
					style={{
						maxWidth: size.authW,
						padding: `${space.s24} ${space.s16}`,
					}}
				>
					<Text
						style={{
							...text.brandLg,
							margin: `0 0 ${space.s24}`,
							color: color.textPrimary,
						}}
					>
						{unitName}
					</Text>
					<Section>{children}</Section>
					<Hr
						style={{
							margin: `${space.s24} 0 ${space.s16}`,
							borderTop: `1px solid ${color.borderDefault}`,
						}}
					/>
					<Text style={{ ...text.note, margin: 0, color: color.textMuted }}>
						Sent by {senderName}
					</Text>
				</Container>
			</Body>
		</Html>
	);
}
