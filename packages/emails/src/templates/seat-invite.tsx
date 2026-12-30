import { ActionButton } from "../components/action-button";
import { Layout } from "../components/layout";
import { Paragraph } from "../components/paragraph";
import {
	type SeatInviteData,
	type SeatInviteView,
	seatInviteSubject,
	seatInviteView,
} from "../views";

export type IData = SeatInviteData;

function Jsx({ unitName, senderName, name, link, expiresIn }: SeatInviteView) {
	return (
		<Layout unitName={unitName} senderName={senderName}>
			<Paragraph>Hi {name},</Paragraph>
			<Paragraph>
				You're invited. Open this link to claim your seat and choose how you'll
				sign in (Google or email):
			</Paragraph>
			<ActionButton href={link} label="Claim your seat" />
			<Paragraph>
				The link works once and stops working in {expiresIn}.
			</Paragraph>
		</Layout>
	);
}

export const fromView = (view: SeatInviteView) => ({
	node: <Jsx {...view} />,
	subject: seatInviteSubject(view),
});

export const template = (data: IData) => fromView(seatInviteView(data));
