import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { __unstable__loadDesignSystem } from "@tailwindcss/node";

export type Finding = { file: string; token: string; problem: string };

const srcDir = join(import.meta.dirname, "..");
const stylesDir = import.meta.dirname;
const vendorDir = join(srcDir, "components", "ui");
// through the exports map, not a path across the tree: the gate reads the same file app.css imports
const tokensFile = fileURLToPath(import.meta.resolve("brand/tokens.css"));

/** state markers, not utilities: they generate no css of their own */
const markerClass = /^(group|peer)(\/[\w-]+)?$/;

function tsxFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true, recursive: true })
		.filter((e) => e.isFile() && e.name.endsWith(".tsx"))
		.map((e) => join(e.parentPath, e.name));
}

/** the matching close paren for the "(" at `open`, skipping over string literals */
function closeParen(source: string, open: number): number {
	let depth = 0;
	for (let i = open; i < source.length; i++) {
		const ch = source[i];
		if (ch === '"' || ch === "'" || ch === "`") {
			i = source.indexOf(ch, i + 1);
			if (i === -1) return source.length;
		} else if (ch === "(") depth++;
		else if (ch === ")" && --depth === 0) return i;
	}
	return source.length;
}

/** class names written in `className="…"` or as string literals inside `cn(…)` / `cva(…)`; object keys and comparands skipped */
export function classNamesIn(source: string): string[] {
	const lists: string[] = [];
	for (const m of source.matchAll(/className="([^"]*)"/g))
		lists.push(m[1] ?? "");
	for (const m of source.matchAll(/\b(?:cn|cva)\(/g)) {
		const open = (m.index ?? 0) + m[0].length - 1;
		const body = source
			.slice(open, closeParen(source, open))
			.replace(/defaultVariants:\s*\{[^}]*\}/, "");
		for (const lit of body.matchAll(/"([^"]*)"/g)) {
			const end = (lit.index ?? 0) + lit[0].length;
			const isKey = /^\s*:/.test(body.slice(end));
			const isCompared = /[!=]==\s*$/.test(body.slice(0, lit.index));
			if (!isKey && !isCompared) lists.push(lit[1] ?? "");
		}
	}
	return lists.flatMap((l) => l.split(/\s+/)).filter(Boolean);
}

function declaredProperties(): Set<string> {
	const names = new Set<string>();
	for (const file of [tokensFile, join(stylesDir, "app.css")]) {
		const css = readFileSync(file, "utf8");
		for (const m of css.matchAll(/(--[\w-]+)\s*:/g)) names.add(m[1] ?? "");
	}
	return names;
}

function tokenLengthsPx(): Set<number> {
	const css = readFileSync(tokensFile, "utf8");
	const px = new Set<number>([0]);
	for (const m of css.matchAll(/(-?[\d.]+)px\b/g)) px.add(Number(m[1]));
	return px;
}

/** what a utility's css spends that the token file doesn't hold */
export function offSystemValues(
	css: string,
	declared: Set<string>,
	lengths: Set<number>,
): string[] {
	const problems: string[] = [];
	const declarations = [
		...css.replace(/@property[^{]*\{[^}]*\}/g, "").matchAll(/:\s*([^;{}]+);/g),
	]
		.map((m) => m[1] ?? "")
		.join(";");
	// tailwind writes a 1x step as a bare var(--spacing)
	const spacing = /calc\(var\(--spacing\) \* (-?[\d.]+)\)|var\(--spacing\)/g;
	for (const m of declarations.matchAll(spacing)) {
		const px = Number(m[1] ?? 1) * 4;
		if (!lengths.has(Math.abs(px))) problems.push(`spacing ${px}px`);
	}
	const withoutSpacing = declarations.replace(spacing, "");
	for (const m of withoutSpacing.matchAll(/(-?[\d.]+)(px|rem)\b/g)) {
		const px = Number(m[1]) * (m[2] === "rem" ? 16 : 1);
		if (!lengths.has(Math.abs(px))) problems.push(`length ${m[0]}`);
	}
	for (const m of withoutSpacing.matchAll(
		/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\(/gi,
	))
		problems.push(`colour literal ${m[0]}`);
	for (const m of withoutSpacing.matchAll(/(?<![\w.-])[\d.]+m?s\b/g))
		problems.push(`duration ${m[0]}`);
	for (const m of withoutSpacing.matchAll(/color-mix\([^;]*?(\d+%)/g))
		problems.push(`colour step ${m[1]}`);
	for (const m of withoutSpacing.matchAll(/var\((--[\w-]+)/g)) {
		const name = m[1] ?? "";
		if (!name.startsWith("--tw-") && !declared.has(name))
			problems.push(`${name} is not a token`);
	}
	return problems;
}

// a drag library's live transform is a pointer position, not a design value; it lands here alone
const runtimeStyleFiles = new Set(["components/reorder/sortable.tsx"]);

/**
 * names: every class any component writes must generate css (a name nothing draws paints nothing).
 * values: every class outside the vendored shadcn components must spend only token-file values.
 */
export async function findConformanceIssues(): Promise<{
	names: Finding[];
	values: Finding[];
}> {
	const design = await __unstable__loadDesignSystem(
		readFileSync(join(stylesDir, "app.css"), "utf8"),
		{ base: stylesDir },
	);
	const declared = declaredProperties();
	const lengths = tokenLengthsPx();
	const names: Finding[] = [];
	const values: Finding[] = [];

	for (const path of tsxFiles(srcDir)) {
		const source = readFileSync(path, "utf8");
		const file = relative(srcDir, path);
		const isVendor = path.startsWith(vendorDir);
		const classes = [...new Set(classNamesIn(source))].filter(
			(c) => !markerClass.test(c),
		);
		const css = design.candidatesToCss(classes);

		classes.forEach((token, i) => {
			const out = css[i];
			if (!out) {
				names.push({ file, token, problem: "generates no css" });
				return;
			}
			if (isVendor) return;
			for (const problem of offSystemValues(out, declared, lengths))
				values.push({ file, token, problem });
		});

		if (!isVendor && !runtimeStyleFiles.has(file) && /\bstyle=\{/.test(source))
			values.push({ file, token: "style", problem: "inline style" });
	}
	return { names, values };
}
