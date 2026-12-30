import { describe, expect, test } from "vite-plus/test";
import { renderEmail } from "../render";
import * as seatInvite from "./seat-invite";
import * as sessionCancelled from "./session-cancelled";
import * as sessionInvite from "./session-invite";
import * as sessionMoved from "./session-moved";
import * as signIn from "./sign-in";
import * as stepDone from "./step-done";

const escapeAttr = (s: string) => s.replaceAll("&", "&amp;");

describe("seat invite", () => {
	const data: seatInvite.IData = {
		unitName: "North Unit",
		senderName: "unitpace",
		name: "Maria Santos",
		link: "https://pru.example.com/claim?token=tok_7f3a9c",
		expiresInDays: 7,
	};

	test("html and text carry the claim link", async () => {
		const { subject, html, text } = await renderEmail(
			seatInvite.template(data),
		);
		expect(subject).toBe("Claim your seat");
		expect(html).toContain(`href="${escapeAttr(data.link)}"`);
		expect(text).toContain(data.link);
		expect(text).toContain("stops working in 7 days");
		expect(text).toContain("North Unit");
	});
});

describe("sign in", () => {
	const data: signIn.IData = {
		unitName: "North Unit",
		senderName: "unitpace",
		code: "482913",
		link: "https://pru.example.com/sign-in/email?email=maria%40example.com&code=482913",
		expiresInMinutes: 15,
	};

	test("html and text carry the code and the link", async () => {
		const { subject, html, text } = await renderEmail(signIn.template(data));
		expect(subject).toBe("Your sign-in code: 482913");
		expect(html).toContain(`>${data.code}<`);
		expect(html).toContain(`href="${escapeAttr(data.link)}"`);
		expect(text).toContain(data.code);
		expect(text).toContain(data.link);
		expect(text).toContain("stop working in 15 minutes");
	});
});

describe("step done", () => {
	const data: stepDone.IData = {
		unitName: "North Unit",
		senderName: "unitpace",
		cleared: "Application",
		next: { step: "Exam", item: "Registration form", kind: "task" },
		link: "https://pru.example.com/recruit",
	};

	test("names the step just cleared, what is next and the link to the recruit's page", async () => {
		const { subject, html, text } = await renderEmail(stepDone.template(data));
		expect(subject).toBe("Your Application step is done");
		expect(text).toContain("Your Application step is done.");
		expect(text).toContain("Next: Registration form, in Exam.");
		expect(html).toContain(`href="${data.link}"`);
		expect(text).toContain(data.link);
	});

	test("words a payment as due, the step naming it", async () => {
		const { text } = await renderEmail(
			stepDone.template({
				...data,
				cleared: "Exam",
				next: { step: "MTM debriefing", item: "Paid", kind: "payment" },
			}),
		);
		expect(text).toContain("Next: the MTM debriefing fee is due.");
	});

	test("says Pru Life UK gives the coding pair, and says so once nothing is left", async () => {
		const coding = await renderEmail(
			stepDone.template({
				...data,
				cleared: "ROP 1",
				next: { step: "Coding", item: "Date coded", kind: "from-carrier" },
			}),
		);
		const last = await renderEmail(
			stepDone.template({ ...data, cleared: "ROP 1", next: null }),
		);
		expect(coding.text).toContain(
			"Next: Coding, which comes from Pru Life UK.",
		);
		expect(last.text).toContain("Every step is done.");
	});

	test("names no amount and no way to pay, whatever comes next", async () => {
		const nexts: stepDone.IData["next"][] = [
			{ step: "Exam", item: "Exam fee", kind: "payment" },
			{ step: "Exam", item: "Registration form", kind: "task" },
			{ step: "Coding", item: "Date coded", kind: "from-carrier" },
			null,
		];
		for (const next of nexts) {
			const { subject, text } = await renderEmail(
				stepDone.template({ ...data, next }),
			);
			for (const said of [subject, text]) {
				expect(said).not.toMatch(NO_AMOUNT_OR_CHANNEL);
			}
		}
	});
});

describe("session emails", () => {
	const data: sessionInvite.IData = {
		unitName: "North Unit",
		senderName: "unitpace",
		item: "Career preview",
		heldOn: "2026-10-03",
		startsAt: "14:00",
		place: "Makati office",
		meetingLink: null,
		link: "https://pru.example.com/recruit",
	};
	const online = {
		...data,
		place: null,
		meetingLink: "https://meet.example.test/abc",
	};

	test("an invite names the item, the day, a 12-hour time, the place and the recruit's page", async () => {
		const { subject, html, text } = await renderEmail(
			sessionInvite.template(data),
		);
		expect(subject).toBe("Career preview: Saturday 3 October, 2:00 PM");
		expect(text).toContain(
			"You're down for Career preview on Saturday 3 October, 2:00 PM, Manila time.",
		);
		expect(text).toContain("At Makati office.");
		expect(html).toContain(`href="${data.link}"`);
		expect(text).toContain(data.link);
	});

	test("words a link, and a place beside one, and a morning time", async () => {
		const linkOnly = await renderEmail(
			sessionInvite.template({ ...online, startsAt: "09:05" }),
		);
		const both = await renderEmail(
			sessionInvite.template({ ...online, place: "Makati office" }),
		);
		expect(linkOnly.text).toContain("Saturday 3 October, 9:05 AM");
		expect(linkOnly.text).toContain("Online: https://meet.example.test/abc");
		expect(both.text).toContain(
			"At Makati office, or online: https://meet.example.test/abc",
		);
	});

	test("a change says the session moved and gives it as it now stands", async () => {
		const { subject, text } = await renderEmail(
			sessionMoved.template({ ...data, startsAt: "12:30" }),
		);
		expect(subject).toBe(
			"Career preview changed: Saturday 3 October, 12:30 PM",
		);
		expect(text).toContain(
			"Your Career preview has changed. It is now on Saturday 3 October, 12:30 PM, Manila time.",
		);
		expect(text).toContain("At Makati office.");
		expect(text).toContain(data.link);
	});

	test("a session with no start time gives its day alone, in each of the three", async () => {
		const untimed = { ...data, startsAt: null };
		const invite = await renderEmail(sessionInvite.template(untimed));
		const moved = await renderEmail(sessionMoved.template(untimed));
		const cancelled = await renderEmail(sessionCancelled.template(untimed));

		expect(invite.subject).toBe("Career preview: Saturday 3 October");
		expect(invite.text).toContain(
			"You're down for Career preview on Saturday 3 October.",
		);
		expect(moved.subject).toBe("Career preview changed: Saturday 3 October");
		expect(moved.text).toContain(
			"Your Career preview has changed. It is now on Saturday 3 October.",
		);
		expect(cancelled.text).toContain(
			"Your Career preview on Saturday 3 October is cancelled.",
		);
		for (const said of [invite.text, moved.text, cancelled.text]) {
			expect(said).not.toMatch(/Manila time|AM|PM/);
		}
	});

	test("a cancellation names what is off and when it was", async () => {
		const { subject, text } = await renderEmail(
			sessionCancelled.template(online),
		);
		expect(subject).toBe("Career preview cancelled: Saturday 3 October");
		expect(text).toContain(
			"Your Career preview on Saturday 3 October, 2:00 PM is cancelled.",
		);
		expect(text).not.toContain("meet.example.test");
		expect(text).toContain(data.link);
	});
});

/** a peso sign or amount, or a way to pay */
const NO_AMOUNT_OR_CHANNEL =
	/₱|\bphp\b|\d[\d,.]*\s*(pesos?|php)\b|\b(gcash|maya|bpi|bdo|bank|via|transfer)\b/i;
