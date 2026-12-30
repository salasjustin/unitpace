import { readFileSync } from "node:fs";
import { join } from "node:path";
import { __unstable__loadDesignSystem } from "@tailwindcss/node";
import { beforeAll, describe, expect, it } from "vitest";

const stylesDir = import.meta.dirname;

describe("edge-fade", () => {
	let css: string;
	let short: number;
	beforeAll(async () => {
		const design = await __unstable__loadDesignSystem(
			readFileSync(join(stylesDir, "app.css"), "utf8"),
			{ base: stylesDir },
		);
		css = design.candidatesToCss(["edge-fade"])[0] ?? "";
		short = css.indexOf("@media (height");
	});

	it("narrows its band where a short viewport caps the scrollport", () => {
		// 32px is a quarter of the 127-185px a short sheet leaves, so the first row past the fold
		// sat wholly inside the band and read as unreachable
		expect(short).toBeGreaterThan(-1);
		expect(css.slice(short)).toContain("var(--space-16)");
	});

	it("leaves the band every taller viewport paints where it was", () => {
		expect(css.slice(0, short)).toContain("var(--space-32)");
		expect(css.slice(0, short)).not.toContain("var(--space-16)");
	});

	it("keeps the narrowed band scroll-aware", () => {
		// nested inside the rule the data attributes guard rather than carrying a selector of its
		// own: an edge with nothing past it is masked at neither width
		expect(css.slice(0, short)).toContain(
			":is([data-fade-start], [data-fade-end])",
		);
		expect(css.slice(short)).not.toContain("data-fade-start");
	});
});
