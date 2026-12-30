import { describe, expect, it } from "vitest";
import {
	napImportInput,
	policiesIssuedImportInput,
	saveChoicesInput,
} from "./import-inputs";

const HEADER = {
	pullerCode: "70100001",
	pullerName: "REYES, MARIA CLARA",
	branch: "MAKATI",
	coverage: { from: "2026-01-01", to: "2026-09-18" },
};

const NAP_ROW = {
	policyNumber: "10000001",
	accountType: "IS",
	contractTypeCode: "RLP",
	transactionDate: "2026-09-04",
	agentCode: "70100001",
	agentName: "REYES, MARIA CLARA",
	api: 60000,
	ccCredit: 1,
};

describe("napImportInput", () => {
	it("takes the header, kept rows and product pairs the browser parser produces", () => {
		const payload = {
			header: HEADER,
			rows: [NAP_ROW],
			products: [{ contractTypeCode: "RLP", fullName: "PRULife Your Term" }],
		};

		expect(napImportInput.parse(payload)).toEqual(payload);
	});

	it("refuses a row carrying a column the browser drops, rather than stripping it", () => {
		const leaked = {
			header: HEADER,
			rows: [{ ...NAP_ROW, clientName: "DELA CRUZ, JUAN SANTOS" }],
			products: [],
		};

		expect(napImportInput.safeParse(leaked).success).toBe(false);
	});

	it("refuses a transaction date that is not a manila calendar day", () => {
		const payload = {
			header: HEADER,
			rows: [{ ...NAP_ROW, transactionDate: "04 SEP 2026" }],
			products: [],
		};

		expect(napImportInput.safeParse(payload).success).toBe(false);
	});
});

describe("policiesIssuedImportInput", () => {
	it("takes the two columns the report contributes", () => {
		const payload = {
			header: HEADER,
			rows: [
				{ policyNumber: "10000001", modalPremium: 5000, sumAssured: 600000 },
			],
		};

		expect(policiesIssuedImportInput.parse(payload)).toEqual(payload);
	});

	it("refuses the cross-check's half, which never leaves the browser", () => {
		const leaked = {
			header: HEADER,
			rows: [
				{
					policyNumber: "10000001",
					modalPremium: 5000,
					sumAssured: 600000,
					firstIssueDate: "2026-04-29",
				},
			],
		};

		expect(policiesIssuedImportInput.safeParse(leaked).success).toBe(false);
	});
});

describe("saveChoicesInput", () => {
	const CHOICES = {
		agents: [{ agentCode: "70100002", name: "SANTOS, ANA MARIE" }],
		plans: [{ contractTypeCode: "RLP", fullName: "PRULife Your Term" }],
	};

	it("takes what the two tick lists answered", () => {
		expect(saveChoicesInput.parse(CHOICES)).toEqual(CHOICES);
	});

	it("refuses a chosen agent carrying dates, which the agent list alone sets", () => {
		const dated = {
			...CHOICES,
			agents: [{ ...CHOICES.agents[0], dateAppointed: "2022-03-01" }],
		};

		expect(saveChoicesInput.safeParse(dated).success).toBe(false);
	});

	it("refuses a file sent beside them, which has an endpoint of its own", () => {
		const carried = {
			...CHOICES,
			nap: { header: HEADER, rows: [NAP_ROW], products: [] },
		};

		expect(saveChoicesInput.safeParse(carried).success).toBe(false);
	});
});
