import { describe, expect, it } from "vitest";
import {
	chosen,
	newAgents,
	newProducts,
	stage,
	stagedReads,
	unstage,
} from "./draft";
import { agentList, context, file, issued, nap } from "./fixtures";

describe("stage", () => {
	it("holds each of the three reads under its own report", () => {
		const draft = stage(
			stage(stage(null, nap(), file()), agentList(), file()),
			issued(),
			file(),
		);

		expect(Object.keys(draft.staged).sort()).toEqual([
			"AGENT_LIST",
			"NAP",
			"POLICIES_ISSUED",
		]);
		expect(stagedReads(draft).map((read) => read.report)).toEqual([
			"AGENT_LIST",
			"NAP",
			"POLICIES_ISSUED",
		]);
	});

	it("replaces the read a report already held rather than keeping both", () => {
		const first = stage(
			null,
			nap({ rows: [{ policyNumber: "10000001" }] }),
			file(),
		);
		const again = stage(
			first,
			nap({ rows: [{ policyNumber: "10000015" }] }),
			file(),
		);

		expect(again.staged.NAP?.rows.map((row) => row.policyNumber)).toEqual([
			"10000015",
		]);
	});

	it("names the file each report came off, and forgets it when the report goes", () => {
		const draft = stage(null, nap(), file("NAP 15 Sep.xlsx", 62_000));

		expect(draft.files.NAP).toEqual({ name: "NAP 15 Sep.xlsx", size: 62_000 });
		expect(unstage(draft, "NAP").files.NAP).toBeUndefined();
	});

	it("keeps the time the draft was first created", () => {
		const first = stage(null, nap(), file(), "2026-09-15T10:42:00.000Z");
		const later = stage(first, agentList(), file(), "2026-09-15T11:07:00.000Z");

		expect(later.stagedAt).toBe("2026-09-15T10:42:00.000Z");
	});

	it("leaves the other reports where they are when one is taken back off", () => {
		const draft = stage(
			stage(stage(null, nap(), file()), agentList(), file()),
			issued(),
			file(),
		);

		expect(
			stagedReads(unstage(draft, "NAP")).map((read) => read.report),
		).toEqual(["AGENT_LIST", "POLICIES_ISSUED"]);
	});
});

describe("newAgents", () => {
	it("names a code only the nap file carries, with no service dates to show", () => {
		const draft = stage(
			null,
			nap({ rows: [{ agentCode: "70200001", agentName: "SANTOS, RIA" }] }),
			file(),
		);

		expect(newAgents(draft, context())).toStrictEqual([
			{ agentCode: "70200001", name: "SANTOS, RIA", from: "NAP" },
		]);
	});

	it("carries the agent list's own dates for a code only it names", () => {
		const draft = stage(
			null,
			agentList({
				rows: [{ agentCode: "70200002", dateAppointed: "2026-03-03" }],
			}),
			file(),
		);

		expect(newAgents(draft, context())).toEqual([
			{
				agentCode: "70200002",
				name: "VILLAMOR, KARINA",
				from: "AGENT_LIST",
				service: { dateAppointed: "2026-03-03", dateTerminated: null },
			},
		]);
	});

	it("carries a termination date through, which is what marks a leaver in the list", () => {
		const draft = stage(
			null,
			agentList({
				rows: [{ agentCode: "70200003", dateTerminated: "2026-04-30" }],
			}),
			file(),
		);

		expect(newAgents(draft, context())[0]?.service?.dateTerminated).toBe(
			"2026-04-30",
		);
	});

	it("takes the agent list's spelling and its dates for a code both files name", () => {
		const draft = stage(
			stage(
				null,
				nap({ rows: [{ agentCode: "70200004", agentName: "DELA CRUZ, M" }] }),
				file(),
			),
			agentList({
				rows: [{ agentCode: "70200004", agentName: "DELA CRUZ, MARIA" }],
			}),
			file(),
		);

		expect(newAgents(draft, context())).toEqual([
			{
				agentCode: "70200004",
				name: "DELA CRUZ, MARIA",
				from: "AGENT_LIST",
				service: { dateAppointed: "2025-10-01", dateTerminated: null },
			},
		]);
	});

	it("says nothing about a code the roster already holds", () => {
		const draft = stage(
			stage(null, nap({ rows: [{ agentCode: "70180023" }] }), file()),
			agentList({ rows: [{ agentCode: "70180023" }] }),
			file(),
		);

		expect(newAgents(draft, context({ agentCodes: ["70180023"] }))).toEqual([]);
	});
});

describe("newProducts", () => {
	it("counts the pull's rows selling each code it adds", () => {
		const draft = stage(
			null,
			nap({
				rows: [
					{ contractTypeCode: "RLP" },
					{ contractTypeCode: "RLP" },
					{ contractTypeCode: "PIP" },
				],
				products: [
					{ contractTypeCode: "RLP", fullName: "PRULINK ASSURANCE PLUS" },
					{ contractTypeCode: "PIP", fullName: "PRUINVEST PLUS" },
				],
			}),
			file(),
		);

		expect(newProducts(draft, context())).toStrictEqual([
			{
				contractTypeCode: "RLP",
				fullName: "PRULINK ASSURANCE PLUS",
				rowsInPull: 2,
			},
			{ contractTypeCode: "PIP", fullName: "PRUINVEST PLUS", rowsInPull: 1 },
		]);
	});

	it("says nothing about a code the catalogue holds, retired plans included", () => {
		const draft = stage(null, nap(), file());

		// a retired plan is claimed, not missing: `planCodes` carries it and the strip must not
		// offer to add it a second time
		expect(newProducts(draft, context({ planCodes: ["RLP"] }))).toEqual([]);
	});

	it("shows nothing while no nap file is staged", () => {
		expect(newProducts(stage(null, agentList(), file()), context())).toEqual(
			[],
		);
	});
});

describe("chosen", () => {
	it("sends every code the files name that the app does not hold", () => {
		const draft = stage(
			null,
			nap({
				rows: [
					{ agentCode: "70200001", agentName: "SANTOS, RIA" },
					{ agentCode: "70200002", agentName: "REYES, ANA" },
				],
			}),
			file(),
		);

		expect(chosen(draft, context()).agents).toEqual([
			{ agentCode: "70200001", name: "SANTOS, RIA" },
			{ agentCode: "70200002", name: "REYES, ANA" },
		]);
	});

	it("drops a code that has stopped being new since she staged the file", () => {
		const draft = stage(
			null,
			nap({ rows: [{ agentCode: "70200001" }] }),
			file(),
		);

		// some other import claimed the code between her drop and her Save
		expect(chosen(draft, context({ agentCodes: ["70200001"] })).agents).toEqual(
			[],
		);
	});

	it("sends a plan as the strict schema takes it, without the list's row count", () => {
		const draft = stage(
			null,
			nap({
				products: [
					{ contractTypeCode: "RLP", fullName: "PRULINK ASSURANCE PLUS" },
				],
			}),
			file(),
		);

		expect(chosen(draft, context()).plans).toStrictEqual([
			{ contractTypeCode: "RLP", fullName: "PRULINK ASSURANCE PLUS" },
		]);
	});
});
