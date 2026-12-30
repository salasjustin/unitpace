import { Text } from "react-email";
import { ActionButton } from "../components/action-button";
import { Layout } from "../components/layout";
import { Paragraph } from "../components/paragraph";
import { color, font, radius, space, text } from "../theme";
import {
	type SignInData,
	type SignInView,
	signInSubject,
	signInView,
} from "../views";

export type IData = SignInData;

function Jsx({ unitName, senderName, code, link, expiresIn }: SignInView) {
	return (
		<Layout unitName={unitName} senderName={senderName}>
			<Paragraph>Your sign-in code is</Paragraph>
			<Text
				style={{
					...text.codeEntry,
					fontFamily: font.mono,
					display: "inline-block",
					margin: `0 0 ${space.s24}`,
					padding: `${space.s8} ${space.s16}`,
					borderRadius: radius.md,
					backgroundColor: color.surfaceSubtle,
					color: color.textPrimary,
				}}
			>
				{code}
			</Text>
			<Paragraph>Or sign in with this link:</Paragraph>
			<ActionButton href={link} label="Sign in" />
			<Paragraph>The code and the link stop working in {expiresIn}.</Paragraph>
		</Layout>
	);
}

export const fromView = (view: SignInView) => ({
	node: <Jsx {...view} />,
	subject: signInSubject(view),
});

export const template = (data: IData) => fromView(signInView(data));
