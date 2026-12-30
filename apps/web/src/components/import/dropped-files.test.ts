import { describe, expect, it } from "vitest";
import {
	coverageSpread,
	dateDisagreements,
	policiesIssuedPayload,
	unreportedByNap,
} from "./dropped-files";
import { agentList, issued, nap } from "./fixtures";

describe("dateDisagreements", () => {
	it("measures against the earliest transaction, which is the policy's issue credit", () => {
		const sales = nap({
			rows: [
				{ policyNumber: "10000015", transactionDate: "2026-11-22" },
				{ policyNumber: "10000015", transactionDate: "2026-09-04" },
			],
		});
		const details = issued({
			rows: [{ policyNumber: "10000015", firstIssueDate: "2026-09-04" }],
		});

		expect(dateDisagreements(sales, details)).toEqual([]);
	});

	it("names the policy and both dates when the two files disagree", () => {
		const sales = nap({
			rows: [{ policyNumber: "10000015", transactionDate: "2026-09-04" }],
		});
		const details = issued({
			rows: [{ policyNumber: "10000015", firstIssueDate: "2026-09-06" }],
		});

		expect(dateDisagreements(sales, details)).toEqual([
			{
				policyNumber: "10000015",
				firstIssueDate: "2026-09-06",
				transactionDate: "2026-09-04",
			},
		]);
	});

	it("says nothing about a policy nap has not reported at all", () => {
		const sales = nap({ rows: [] });
		const details = issued({
			rows: [{ policyNumber: "10000015", firstIssueDate: "2026-09-06" }],
		});

		expect(dateDisagreements(sales, details)).toEqual([]);
	});
});

describe("unreportedByNap", () => {
	it("names a policy policies issued lists that nap carries no row for", () => {
		const sales = nap({
			rows: [{ policyNumber: "10000015", transactionDate: "2026-09-04" }],
		});
		const details = issued({
			rows: [
				{ policyNumber: "10000015", firstIssueDate: "2026-09-04" },
				{ policyNumber: "10000018", firstIssueDate: "2026-09-06" },
			],
		});

		expect(unreportedByNap(sales, details)).toEqual([
			{ policyNumber: "10000018", firstIssueDate: "2026-09-06" },
		]);
	});

	it("says nothing about a policy nap carries on a date the two disagree about", () => {
		const sales = nap({
			rows: [{ policyNumber: "10000015", transactionDate: "2026-09-04" }],
		});
		const details = issued({
			rows: [{ policyNumber: "10000015", firstIssueDate: "2026-09-06" }],
		});

		// that one is the other finding: the exports were pulled over different windows
		expect(unreportedByNap(sales, details)).toEqual([]);
	});

	it("names a policy once however many rows policies issued lists it on", () => {
		const details = issued({
			rows: [
				{ policyNumber: "10000018", firstIssueDate: "2026-09-06" },
				{ policyNumber: "10000018", firstIssueDate: "2026-09-06" },
			],
		});

		expect(unreportedByNap(nap({ rows: [] }), details)).toEqual([
			{ policyNumber: "10000018", firstIssueDate: "2026-09-06" },
		]);
	});
});

describe("coverageSpread", () => {
	it("finds no difference where every file covers the same window", () => {
		expect(coverageSpread([nap(), issued()])).toEqual({
			differ: false,
			overlap: { from: "2026-01-01", to: "2026-09-15" },
		});
	});

	it("narrows to the span every file covers once the windows differ", () => {
		const spread = coverageSpread([
			nap({ coverage: { from: "2026-01-01", to: "2026-09-15" } }),
			issued({ coverage: { from: "2026-03-01", to: "2026-08-31" } }),
			agentList({ coverage: { from: "2026-02-01", to: "2026-12-31" } }),
		]);

		expect(spread).toEqual({
			differ: true,
			overlap: { from: "2026-03-01", to: "2026-08-31" },
		});
	});

	it("reports no overlap at all where the windows miss each other", () => {
		expect(
			coverageSpread([
				nap({ coverage: { from: "2026-01-01", to: "2026-03-31" } }),
				issued({ coverage: { from: "2026-04-01", to: "2026-06-30" } }),
			]),
		).toEqual({ differ: true, overlap: null });
	});

	it("takes one file's own window as the span it covers", () => {
		expect(coverageSpread([nap()])).toEqual({
			differ: false,
			overlap: { from: "2026-01-01", to: "2026-09-15" },
		});
	});
});

describe("policiesIssuedPayload", () => {
	it("keeps the figures and drops the half the cross-check reads", () => {
		const payload = policiesIssuedPayload(
			issued({
				rows: [{ policyNumber: "10000015", firstIssueDate: "2026-09-06" }],
			}),
		);

		expect(payload.rows).toEqual([
			{ policyNumber: "10000015", modalPremium: 1500, sumAssured: 500_000 },
		]);
		expect(JSON.stringify(payload)).not.toContain("2026-09-06");
	});
});
