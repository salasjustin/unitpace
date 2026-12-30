import { ActionButton } from "../components/action-button";
import { Layout } from "../components/layout";
import { Paragraph } from "../components/paragraph";
import {
	type SessionData,
	type SessionView,
	sessionInviteSubject,
	sessionView,
} from "../views";

export type IData = SessionData;

function Jsx({ unitName, senderName, item, when, where, link }: SessionView) {
	return (
		<Layout unitName={unitName} senderName={senderName}>
			<Paragraph>
				You're down for {item} on {when}.
			</Paragraph>
			<Paragraph>{where}</Paragraph>
			<ActionButton href={link} label="See where you are" />
			<Paragraph>If it asks, sign in with this email address.</Paragraph>
		</Layout>
	);
}

export const fromView = (view: SessionView) => ({
	node: <Jsx {...view} />,
	subject: sessionInviteSubject(view),
});

export const template = (data: IData) => fromView(sessionView(data));
