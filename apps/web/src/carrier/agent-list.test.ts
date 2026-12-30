import { describe, expect, it } from "vitest";
import { AGENT_LIST_HEADINGS, prismSheet } from "@/testing/prism-sheet";
import { readAgentList } from "./agent-list";
import type { Row } from "./read-workbook";

/** an agent who has left, in the column order prism writes */
const TERMINATED: Row = [
	"ANA LUISA SANTOS",
	"70100002",
	new Date("1993-02-26T00:00:00.000Z"),
	new Date("2021-09-07T00:00:00.000Z"),
	new Date("2024-12-26T00:00:00.000Z"),
	"09150000000",
];

const agentList = (rows: readonly Row[]) =>
	prismSheet({
		title: "AGENT LIST",
		// agent list zero-pads the day where nap does not, so the line is parsed, never matched
		coverage: "November 05, 2020 to September 18, 2026",
		headings: AGENT_LIST_HEADINGS,
		rows,
	});

describe("readAgentList", () => {
	it("reads the coverage window off row 2, where agent list pads the day", () => {
		const read = readAgentList(agentList([TERMINATED]));
		expect(read.ok && read.header.coverage).toEqual({
			from: "2020-11-05",
			to: "2026-09-18",
		});
	});

	it("keeps the dates and drops birthday and contacts", () => {
		const read = readAgentList(agentList([TERMINATED]));
		expect(read.ok && read.rows[0]).toEqual({
			agentName: "Ana Luisa Santos",
			agentCode: "70100002",
			dateAppointed: "2021-09-07",
			dateTerminated: "2024-12-26",
		});
	});

	it("reads an empty date terminated as null, not as a date", () => {
		const serving: Row = [...TERMINATED];
		serving[4] = null;
		const read = readAgentList(agentList([serving]));
		expect(read.ok && read.rows[0]?.dateTerminated).toBeNull();
	});
});
