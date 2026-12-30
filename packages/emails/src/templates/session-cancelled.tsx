import { ActionButton } from "../components/action-button";
import { Layout } from "../components/layout";
import { Paragraph } from "../components/paragraph";
import {
	type SessionData,
	type SessionView,
	sessionCancelledSubject,
	sessionView,
} from "../views";

export type IData = SessionData;

function Jsx({ unitName, senderName, item, whenShort, link }: SessionView) {
	return (
		<Layout unitName={unitName} senderName={senderName}>
			<Paragraph>
				Your {item} on {whenShort} is cancelled.
			</Paragraph>
			<ActionButton href={link} label="See where you are" />
			<Paragraph>If it asks, sign in with this email address.</Paragraph>
		</Layout>
	);
}

export const fromView = (view: SessionView) => ({
	node: <Jsx {...view} />,
	subject: sessionCancelledSubject(view),
});

export const template = (data: IData) => fromView(sessionView(data));
