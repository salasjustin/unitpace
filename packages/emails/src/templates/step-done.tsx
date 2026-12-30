import { ActionButton } from "../components/action-button";
import { Layout } from "../components/layout";
import { Paragraph } from "../components/paragraph";
import {
	type StepDoneData,
	type StepDoneView,
	stepDoneSubject,
	stepDoneView,
} from "../views";

export type IData = StepDoneData;

function Jsx({ unitName, senderName, cleared, next, link }: StepDoneView) {
	return (
		<Layout unitName={unitName} senderName={senderName}>
			<Paragraph>Your {cleared} step is done.</Paragraph>
			<Paragraph>{next}</Paragraph>
			<ActionButton href={link} label="See where you are" />
			<Paragraph>If it asks, sign in with this email address.</Paragraph>
		</Layout>
	);
}

export const fromView = (view: StepDoneView) => ({
	node: <Jsx {...view} />,
	subject: stepDoneSubject(view),
});

export const template = (data: IData) => fromView(stepDoneView(data));
