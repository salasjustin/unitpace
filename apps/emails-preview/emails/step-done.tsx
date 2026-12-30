import { stepDone } from "emails";

const { node } = stepDone.template({
	unitName: "North Unit",
	senderName: "North Unit",
	cleared: "Exam",
	next: { step: "MTM debriefing", item: "Paid", kind: "payment" },
	link: "https://pru.example.com/recruit",
});

export default () => node;
