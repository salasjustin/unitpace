import { sessionCancelled } from "emails";

const { node } = sessionCancelled.template({
	unitName: "North Unit",
	senderName: "North Unit",
	item: "Career preview",
	heldOn: "2026-10-03",
	startsAt: "14:00",
	place: "Makati office",
	meetingLink: "https://meet.google.com/abc-defg-hij",
	link: "https://pru.example.com/recruit",
});

export default () => node;
