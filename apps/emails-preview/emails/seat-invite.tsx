import { seatInvite } from "emails";

const { node } = seatInvite.template({
	unitName: "North Unit",
	senderName: "North Unit",
	name: "Maria Santos",
	link: "https://pru.example.com/claim?token=preview-token",
	expiresInDays: 7,
});

export default () => node;
