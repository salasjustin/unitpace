import { describe, expect, test } from "vite-plus/test";
import {
	fillSeatInvite,
	fillSessionCancelled,
	fillSessionInvite,
	fillSessionMoved,
	fillSignIn,
	fillStepDone,
} from "./fill";
import { generate, staleTemplates } from "./generate";
import * as prerendered from "./prerendered.gen";
import { renderEmail } from "./render";
import * as seatInvite from "./templates/seat-invite";
import * as sessionCancelled from "./templates/session-cancelled";
import * as sessionInvite from "./templates/session-invite";
import * as sessionMoved from "./templates/session-moved";
import * as signIn from "./templates/sign-in";
import * as stepDone from "./templates/step-done";

// every character react escapes, a `$&` replacement pattern, and another slot's placeholder
const hostile = `Ana & "Jo" <O'Neil> $& {{link}}`;

describe("fill matches a live render", () => {
	test("seat invite", async () => {
		const data: seatInvite.IData = {
			unitName: "North <Unit> & Co",
			senderName: hostile,
			name: hostile,
			link: `https://pru.example.com/claim?token=a&b="c'<d>`,
			expiresInDays: 1,
		};
		expect(fillSeatInvite(data)).toStrictEqual(
			await renderEmail(seatInvite.template(data)),
		);
	});

	test("sign in", async () => {
		const data: signIn.IData = {
			unitName: "North Unit",
			senderName: hostile,
			code: "482913",
			link: "https://pru.example.com/sign-in/email?email=o%27neil%40example.com&code=482913",
			expiresInMinutes: 15,
		};
		expect(fillSignIn(data)).toStrictEqual(
			await renderEmail(signIn.template(data)),
		);
	});

	test("step done", async () => {
		const data: stepDone.IData = {
			unitName: "North Unit",
			senderName: hostile,
			cleared: hostile,
			next: { step: hostile, item: hostile, kind: "task" },
			link: `https://pru.example.com/recruit?a=b&c="d'<e>`,
		};
		expect(fillStepDone(data)).toStrictEqual(
			await renderEmail(stepDone.template(data)),
		);
	});

	test("session invite, moved and cancelled", async () => {
		const data: sessionInvite.IData = {
			unitName: "North Unit",
			senderName: hostile,
			item: hostile,
			heldOn: "2026-10-03",
			startsAt: "14:00",
			place: hostile,
			meetingLink: `https://meet.example.test/j?a=b&c="d'<e>`,
			link: `https://pru.example.com/recruit?a=b&c="d'<e>`,
		};
		expect(fillSessionInvite(data)).toStrictEqual(
			await renderEmail(sessionInvite.template(data)),
		);
		expect(fillSessionMoved(data)).toStrictEqual(
			await renderEmail(sessionMoved.template(data)),
		);
		expect(fillSessionCancelled(data)).toStrictEqual(
			await renderEmail(sessionCancelled.template(data)),
		);
		const untimed = { ...data, startsAt: null };
		expect(fillSessionInvite(untimed)).toStrictEqual(
			await renderEmail(sessionInvite.template(untimed)),
		);
		expect(fillSessionCancelled(untimed)).toStrictEqual(
			await renderEmail(sessionCancelled.template(untimed)),
		);
	});
});

describe("prerendered.gen.ts", () => {
	test("matches the templates; run `pnpm --filter emails generate` if not", async () => {
		expect(staleTemplates(prerendered, await generate())).toEqual([]);
	});

	test("the guard names a template whose strings drifted", async () => {
		const fresh = await generate();
		const drifted = {
			...fresh,
			signIn: { ...fresh.signIn, html: fresh.signIn.html.replace("Or", "Or,") },
		};
		expect(staleTemplates(drifted, fresh)).toEqual(["signIn"]);
		const { seatInvite: _, ...missing } = fresh;
		expect(staleTemplates(missing, fresh)).toEqual(["seatInvite"]);
	});
});
