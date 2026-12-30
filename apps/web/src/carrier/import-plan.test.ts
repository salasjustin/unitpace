import { describe, expect, it } from "vitest";
import { type EarlierPull, planNapImport, type Seat } from "./import-plan";
import type { NapRow } from "./nap";

const CODE = "70100001";
const OTHER = "70100002";

const row = (
	over: Partial<NapRow> &
		Pick<NapRow, "policyNumber" | "transactionDate" | "agentCode">,
): NapRow => ({
	accountType: "IS",
	contractTypeCode: "RLP",
	agentName: "REYES, MARIA CLARA",
	api: 60000,
	ccCredit: 1,
	...over,
});

const seat = (
	agentCode: string,
	appointmentDate: string | null = "2020-11-05",
	terminationDate: string | null = null,
): Seat => ({ agentCode, appointmentDate, terminationDate });

/** an earlier pull over this year so far, naming the codes it reached */
const coveredThrough = (to: string, ...agentCodes: string[]): EarlierPull => ({
	coverage: { from: "2026-01-01", to },
	agentCodes,
});

describe("planNapImport", () => {
	it("refuses a pull older than the newest stored pull of the same coverage year", () => {
		const plan = planNapImport({
			coverage: { from: "2026-01-01", to: "2026-09-11" },
			rows: [],
			seats: [],
			stored: [],
			earlier: [
				{
					coverage: { from: "2026-01-01", to: "2026-09-18" },
					agentCodes: [CODE],
				},
			],
		});
		expect(plan).toEqual({
			ok: false,
			reason: "stale-pull",
			pullDate: "2026-09-11",
			newest: "2026-09-18",
		});
	});

	it("adds a row the store has never seen", () => {
		const fresh = row({
			policyNumber: "10000001",
			transactionDate: "2026-09-04",
			agentCode: CODE,
		});
		const plan = planNapImport({
			coverage: { from: "2026-09-01", to: "2026-09-18" },
			rows: [fresh],
			seats: [seat(CODE)],
			stored: [],
			earlier: [],
		});
		expect(plan).toEqual({
			ok: true,
			add: [fresh],
			update: [],
			remove: [],
			frozen: [],
			unknownAgentCodes: [],
			coveredAgentCodes: [CODE],
		});
	});

	it("updates a row whose api and case credit moved", () => {
		const held = row({
			policyNumber: "10000001",
			transactionDate: "2026-09-04",
			agentCode: CODE,
		});
		const corrected = { ...held, api: 48000, ccCredit: 0 };
		const plan = planNapImport({
			coverage: { from: "2026-09-01", to: "2026-09-18" },
			rows: [corrected],
			seats: [seat(CODE)],
			stored: [held],
			earlier: [],
		});
		expect(plan).toMatchObject({ add: [], update: [corrected], remove: [] });
	});

	it("removes a stored open-month row the file no longer carries", () => {
		const withdrawn = row({
			policyNumber: "10000001",
			transactionDate: "2026-09-04",
			agentCode: CODE,
		});
		const plan = planNapImport({
			coverage: { from: "2026-09-01", to: "2026-09-18" },
			rows: [],
			seats: [seat(CODE)],
			stored: [withdrawn],
			earlier: [],
		});
		expect(plan).toMatchObject({
			add: [],
			update: [],
			remove: [{ policyNumber: "10000001", transactionDate: "2026-09-04" }],
		});
	});

	it("distinguishes two rows of one policy by transaction date", () => {
		const issued = row({
			policyNumber: "10000001",
			transactionDate: "2026-09-04",
			agentCode: CODE,
		});
		const lapsed = row({
			policyNumber: "10000001",
			transactionDate: "2026-09-11",
			agentCode: CODE,
			accountType: "LA",
			api: -60000,
			ccCredit: -1,
		});
		const plan = planNapImport({
			coverage: { from: "2026-09-01", to: "2026-09-18" },
			rows: [issued, lapsed],
			seats: [seat(CODE)],
			stored: [issued],
			earlier: [],
		});
		expect(plan).toMatchObject({ add: [lapsed], update: [], remove: [] });
	});

	it("keeps the stored rows of an agent neither holding an active seat nor named in the file", () => {
		const departed = row({
			policyNumber: "10000099",
			transactionDate: "2026-09-04",
			agentCode: OTHER,
		});
		const plan = planNapImport({
			coverage: { from: "2026-09-01", to: "2026-09-18" },
			rows: [],
			seats: [seat(OTHER, "2020-11-05", "2026-06-30")],
			stored: [departed],
			earlier: [],
		});
		expect(plan).toMatchObject({ add: [], update: [], remove: [] });
	});

	it("keeps the stored rows of a seat whose appointment date is unknown", () => {
		const uncoded = row({
			policyNumber: "10000099",
			transactionDate: "2026-09-04",
			agentCode: OTHER,
		});
		const plan = planNapImport({
			coverage: { from: "2026-09-01", to: "2026-09-18" },
			rows: [],
			seats: [seat(OTHER, null)],
			stored: [uncoded],
			earlier: [],
		});
		expect(plan).toMatchObject({ add: [], update: [], remove: [] });
	});

	it("leaves rows dated before the coverage window untouched", () => {
		const earlierYear = row({
			policyNumber: "10000050",
			transactionDate: "2025-05-04",
			agentCode: CODE,
		});
		const plan = planNapImport({
			coverage: { from: "2026-09-01", to: "2026-09-18" },
			rows: [],
			seats: [seat(CODE)],
			stored: [earlierYear],
			earlier: [],
		});
		expect(plan).toMatchObject({ add: [], update: [], remove: [] });
	});

	it("names a closed month an earlier pull covered whose rows the file disagrees with", () => {
		const held = row({
			policyNumber: "10000060",
			transactionDate: "2026-07-04",
			agentCode: CODE,
		});
		const withdrawn = row({
			policyNumber: "10000061",
			transactionDate: "2026-07-11",
			agentCode: CODE,
		});
		const plan = planNapImport({
			coverage: { from: "2026-01-01", to: "2026-09-18" },
			rows: [{ ...held, api: 48000 }],
			seats: [seat(CODE)],
			stored: [held, withdrawn],
			earlier: [coveredThrough("2026-09-11", CODE)],
		});
		expect(plan).toMatchObject({
			add: [],
			update: [],
			remove: [],
			frozen: [
				{
					month: "2026-07",
					agentCode: CODE,
					policyNumbers: ["10000060", "10000061"],
				},
			],
		});
	});

	it("counts a closed month covered with no rows for that agent as covered, so a late credit to it is named", () => {
		const lateCredit = row({
			policyNumber: "10000060",
			transactionDate: "2026-07-04",
			agentCode: CODE,
		});
		const plan = planNapImport({
			coverage: { from: "2026-01-01", to: "2026-09-18" },
			rows: [lateCredit],
			seats: [seat(CODE)],
			stored: [],
			earlier: [coveredThrough("2026-09-11", CODE)],
		});
		expect(plan).toMatchObject({
			add: [],
			frozen: [
				{ month: "2026-07", agentCode: CODE, policyNumbers: ["10000060"] },
			],
		});
	});

	it("carries the file's figures and no stored side for a policy a frozen month has never held", () => {
		const lateCredit = row({
			policyNumber: "10000060",
			transactionDate: "2026-07-04",
			agentCode: CODE,
			api: 48000,
			ccCredit: 1,
		});
		const plan = planNapImport({
			coverage: { from: "2026-01-01", to: "2026-09-18" },
			rows: [lateCredit],
			seats: [seat(CODE)],
			stored: [],
			earlier: [coveredThrough("2026-09-11", CODE)],
		});
		expect(plan).toMatchObject({
			frozen: [
				{
					disagreements: [
						{
							policyNumber: "10000060",
							transactionDate: "2026-07-04",
							kind: "add",
							stored: null,
							inFile: { api: 48000, ccCredit: 1 },
						},
					],
				},
			],
		});
	});

	it("carries both sides' figures for a frozen-month policy whose figures moved", () => {
		const held = row({
			policyNumber: "10000060",
			transactionDate: "2026-07-04",
			agentCode: CODE,
			api: 60000,
			ccCredit: 1,
		});
		const plan = planNapImport({
			coverage: { from: "2026-01-01", to: "2026-09-18" },
			rows: [{ ...held, api: 48000, ccCredit: 0 }],
			seats: [seat(CODE)],
			stored: [held],
			earlier: [coveredThrough("2026-09-11", CODE)],
		});
		expect(plan).toMatchObject({
			frozen: [
				{
					disagreements: [
						{
							policyNumber: "10000060",
							transactionDate: "2026-07-04",
							kind: "update",
							stored: { api: 60000, ccCredit: 1 },
							inFile: { api: 48000, ccCredit: 0 },
						},
					],
				},
			],
		});
	});

	it("carries the stored figures and no file side for a frozen-month policy the file no longer carries", () => {
		const withdrawn = row({
			policyNumber: "10000061",
			transactionDate: "2026-07-11",
			agentCode: CODE,
			api: 0,
			ccCredit: 0,
		});
		const plan = planNapImport({
			coverage: { from: "2026-01-01", to: "2026-09-18" },
			rows: [],
			seats: [seat(CODE)],
			stored: [withdrawn],
			earlier: [coveredThrough("2026-09-11", CODE)],
		});
		expect(plan).toMatchObject({
			frozen: [
				{
					disagreements: [
						{
							policyNumber: "10000061",
							transactionDate: "2026-07-11",
							kind: "remove",
							stored: { api: 0, ccCredit: 0 },
							inFile: null,
						},
					],
				},
			],
		});
	});

	it("lists every disagreeing policy of one frozen month under that month's single entry", () => {
		const moved = row({
			policyNumber: "10000060",
			transactionDate: "2026-07-04",
			agentCode: CODE,
			api: 60000,
		});
		const withdrawn = row({
			policyNumber: "10000061",
			transactionDate: "2026-07-11",
			agentCode: CODE,
			api: 9200,
		});
		const late = row({
			policyNumber: "10000062",
			transactionDate: "2026-07-18",
			agentCode: CODE,
			api: 18000,
		});
		const plan = planNapImport({
			coverage: { from: "2026-01-01", to: "2026-09-18" },
			rows: [{ ...moved, api: 48000 }, late],
			seats: [seat(CODE)],
			stored: [moved, withdrawn],
			earlier: [coveredThrough("2026-09-11", CODE)],
		});
		expect(plan).toMatchObject({
			frozen: [
				{
					month: "2026-07",
					agentCode: CODE,
					policyNumbers: ["10000060", "10000062", "10000061"],
					disagreements: [
						{
							policyNumber: "10000060",
							kind: "update",
							stored: { api: 60000, ccCredit: 1 },
							inFile: { api: 48000, ccCredit: 1 },
						},
						{
							policyNumber: "10000062",
							kind: "add",
							stored: null,
							inFile: { api: 18000, ccCredit: 1 },
						},
						{
							policyNumber: "10000061",
							kind: "remove",
							stored: { api: 9200, ccCredit: 1 },
							inFile: null,
						},
					],
				},
			],
		});
	});

	it("keeps a frozen month's two rows of one policy apart, naming the policy once", () => {
		const issued = row({
			policyNumber: "10000060",
			transactionDate: "2026-07-04",
			agentCode: CODE,
			api: 60000,
			ccCredit: 1,
		});
		const lapsed = row({
			policyNumber: "10000060",
			transactionDate: "2026-07-25",
			agentCode: CODE,
			accountType: "LA",
			api: -60000,
			ccCredit: -1,
		});
		const plan = planNapImport({
			coverage: { from: "2026-01-01", to: "2026-09-18" },
			rows: [issued, lapsed],
			seats: [seat(CODE)],
			stored: [],
			earlier: [coveredThrough("2026-09-11", CODE)],
		});
		expect(plan).toMatchObject({
			frozen: [
				{
					policyNumbers: ["10000060"],
					disagreements: [
						{
							policyNumber: "10000060",
							transactionDate: "2026-07-04",
							kind: "add",
							inFile: { api: 60000, ccCredit: 1 },
						},
						{
							policyNumber: "10000060",
							transactionDate: "2026-07-25",
							kind: "add",
							inFile: { api: -60000, ccCredit: -1 },
						},
					],
				},
			],
		});
	});

	it("fills a closed month no earlier pull covered for that agent, with no warning", () => {
		const lastYear = row({
			policyNumber: "10000060",
			transactionDate: "2026-07-04",
			agentCode: CODE,
		});
		const plan = planNapImport({
			coverage: { from: "2026-01-01", to: "2026-09-18" },
			rows: [lastYear],
			seats: [seat(CODE)],
			stored: [],
			earlier: [coveredThrough("2026-09-11", OTHER)],
		});
		expect(plan).toMatchObject({ add: [lastYear], frozen: [] });
	});

	it("treats the pull date's month and the one before it as open, and the month before those as closed", () => {
		const september = row({
			policyNumber: "10000080",
			transactionDate: "2026-09-04",
			agentCode: CODE,
		});
		const august = row({
			policyNumber: "10000070",
			transactionDate: "2026-08-04",
			agentCode: CODE,
		});
		const july = row({
			policyNumber: "10000060",
			transactionDate: "2026-07-04",
			agentCode: CODE,
		});
		const plan = planNapImport({
			coverage: { from: "2026-01-01", to: "2026-09-18" },
			rows: [september, august, july],
			seats: [seat(CODE)],
			stored: [],
			earlier: [coveredThrough("2026-09-11", CODE)],
		});
		expect(plan).toMatchObject({
			add: [september, august],
			frozen: [
				{ month: "2026-07", agentCode: CODE, policyNumbers: ["10000060"] },
			],
		});
	});

	it("plans in a row whose agent code matches no seat, and reports the code", () => {
		const unseated = row({
			policyNumber: "10000090",
			transactionDate: "2026-09-04",
			agentCode: "70100003",
		});
		const plan = planNapImport({
			coverage: { from: "2026-09-01", to: "2026-09-18" },
			rows: [unseated],
			seats: [seat(CODE)],
			stored: [],
			earlier: [],
		});
		expect(plan).toMatchObject({
			add: [unseated],
			unknownAgentCodes: ["70100003"],
		});
	});

	it("takes a re-import of the newest pull itself and plans nothing at all", () => {
		const september = row({
			policyNumber: "10000080",
			transactionDate: "2026-09-04",
			agentCode: CODE,
		});
		const july = row({
			policyNumber: "10000060",
			transactionDate: "2026-07-04",
			agentCode: CODE,
		});
		const plan = planNapImport({
			coverage: { from: "2026-01-01", to: "2026-09-18" },
			rows: [september, july],
			seats: [seat(CODE)],
			stored: [september, july],
			earlier: [coveredThrough("2026-09-18", CODE)],
		});
		expect(plan).toEqual({
			ok: true,
			add: [],
			update: [],
			remove: [],
			frozen: [],
			unknownAgentCodes: [],
			coveredAgentCodes: [CODE],
		});
	});

	it("names the codes the file speaks for: its rows', plus every seat active at the pull date", () => {
		const unseated = row({
			policyNumber: "10000090",
			transactionDate: "2026-09-04",
			agentCode: "70100003",
		});
		const plan = planNapImport({
			coverage: { from: "2026-09-01", to: "2026-09-18" },
			rows: [unseated],
			seats: [seat(CODE), seat(OTHER, "2020-11-05", "2026-06-30")],
			stored: [],
			earlier: [],
		});
		expect(plan).toMatchObject({ coveredAgentCodes: ["70100003", CODE] });
	});

	it("takes a pull covering an earlier year however old it is", () => {
		const lastMay = row({
			policyNumber: "10000050",
			transactionDate: "2025-05-04",
			agentCode: CODE,
		});
		const plan = planNapImport({
			coverage: { from: "2025-01-01", to: "2025-12-31" },
			rows: [lastMay],
			seats: [seat(CODE)],
			stored: [],
			earlier: [coveredThrough("2026-09-18", CODE)],
		});
		expect(plan).toMatchObject({ add: [lastMay], frozen: [] });
	});
});
