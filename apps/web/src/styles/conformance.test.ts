import { beforeAll, describe, expect, it } from "vitest";
import {
	classNamesIn,
	type Finding,
	findConformanceIssues,
	offSystemValues,
} from "./conformance";

describe("classNamesIn", () => {
	it("reads className literals and cn/cva strings, skipping object keys", () => {
		const source = `
			<a className="flex gap-2" />
			cn("p-4", open && "bg-accent", { "not-a-class": true })
			cva("h-9", { variants: { size: { "icon-xs": "size-6" } } })
		`;
		expect(classNamesIn(source)).toEqual([
			"flex",
			"gap-2",
			"p-4",
			"bg-accent",
			"h-9",
			"size-6",
		]);
	});
});

describe("offSystemValues", () => {
	const declared = new Set(["--surface-muted"]);
	const lengths = new Set([0, 4, 16]);

	it("passes token references and on-scale spacing", () => {
		const css =
			".a { background-color: var(--surface-muted); padding: calc(var(--spacing) * 4); margin: var(--spacing); }";
		expect(offSystemValues(css, declared, lengths)).toEqual([]);
	});

	it("flags off-scale spacing, literals, durations, alpha steps and stock theme vars", () => {
		const css = `.b { padding: calc(var(--spacing) * 5); width: 13px; color: #ff0000;
			transition-duration: 150ms; background-color: color-mix(in oklab, var(--surface-muted) 90%, transparent);
			font-size: var(--text-sm); }`;
		expect(offSystemValues(css, declared, lengths)).toEqual([
			"spacing 20px",
			"length 13px",
			"colour literal #ff0000",
			"duration 150ms",
			"colour step 90%",
			"--text-sm is not a token",
		]);
	});
});

describe("design-system conformance", () => {
	let issues: { names: Finding[]; values: Finding[] };
	beforeAll(async () => {
		issues = await findConformanceIssues();
	});

	it("every class a component writes generates css", () => {
		expect(issues.names).toEqual([]);
	});

	it("app components spend only token-file values", () => {
		expect(issues.values).toEqual([]);
	});
});
