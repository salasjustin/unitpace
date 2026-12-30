import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseRawD1Rows, splitSqlStatements } from "../../scripts/d1.mjs";

const d1Script = fileURLToPath(
	new URL("../../scripts/d1.mjs", import.meta.url),
);
const seedScript = fileURLToPath(
	new URL("../../scripts/seed-demo.mjs", import.meta.url),
);

function runNode(
	scriptPath: string,
	args: string[],
	envOverrides: Record<string, string | undefined> = {},
): { status: number; stdout: string; stderr: string } {
	const env = { ...process.env };
	for (const [key, value] of Object.entries(envOverrides)) {
		if (value === undefined) delete env[key];
		else env[key] = value;
	}
	try {
		const stdout = execFileSync(process.execPath, [scriptPath, ...args], {
			encoding: "utf8",
			stdio: ["ignore", "pipe", "pipe"],
			env,
		});
		return { status: 0, stdout, stderr: "" };
	} catch (error) {
		const failed = error as {
			status?: number;
			stdout?: string;
			stderr?: string;
		};
		return {
			status: failed.status ?? 1,
			stdout: failed.stdout ?? "",
			stderr: failed.stderr ?? "",
		};
	}
}

describe("splitSqlStatements", () => {
	it("splits semicolon-delimited statements and strips full-line comments", () => {
		const sql = [
			"-- header comment; ignored",
			"PRAGMA defer_foreign_keys = on;",
			"",
			"DELETE FROM client WHERE id = 'a';",
			"INSERT INTO client (id) VALUES ('b')",
		].join("\n");

		expect(splitSqlStatements(sql)).toEqual([
			"PRAGMA defer_foreign_keys = on;",
			"DELETE FROM client WHERE id = 'a';",
			"INSERT INTO client (id) VALUES ('b')",
		]);
	});

	it("preserves newlines after inline -- comments so tokens never fuse", () => {
		const sql = "SELECT 1--inline note\nFROM user;";

		expect(splitSqlStatements(sql)).toEqual(["SELECT 1\nFROM user;"]);
	});

	it("keeps semicolons and comment markers inside quoted literals and identifiers", () => {
		const sql = [
			`INSERT INTO "user" (name) VALUES ('O''Brien; -- not a comment /* nope */');`,
			"SELECT `col;1`, [col;2] FROM t /* block; comment */ WHERE x = 1;",
		].join("\n");

		expect(splitSqlStatements(sql)).toEqual([
			`INSERT INTO "user" (name) VALUES ('O''Brien; -- not a comment /* nope */');`,
			"SELECT `col;1`, [col;2] FROM t   WHERE x = 1;",
		]);
	});

	it("returns an empty array for whitespace and comments only", () => {
		expect(
			splitSqlStatements("-- only a comment\n/* and a block */\n"),
		).toEqual([]);
	});

	it("splits seed-demo.mjs output into executable SQL statements", () => {
		const seeded = runNode(seedScript, ["2026-09-18"]);
		expect(seeded.status).toBe(0);
		const statements = splitSqlStatements(seeded.stdout);

		expect(statements[0]).toBe("PRAGMA defer_foreign_keys = on;");
		expect(statements.length).toBeGreaterThan(50);
		expect(statements.every((s) => !s.startsWith("--"))).toBe(true);
	});
});

describe("parseRawD1Rows", () => {
	it("maps array-envelope cf d1 raw output into row objects", () => {
		const json = JSON.stringify([
			{
				success: true,
				results: {
					columns: ["id", "email", "role"],
					rows: [
						["u1", "um@example.invalid", "um"],
						["u2", "agent@example.invalid", "agent"],
					],
				},
			},
		]);

		expect(parseRawD1Rows(json)).toEqual([
			{ id: "u1", email: "um@example.invalid", role: "um" },
			{ id: "u2", email: "agent@example.invalid", role: "agent" },
		]);
	});

	it("supports { result: [...] } envelopes and empty results", () => {
		const envelope = JSON.stringify({
			success: true,
			result: [{ results: { columns: ["email"], rows: [["a@b.invalid"]] } }],
		});
		const empty = JSON.stringify([
			{ success: true, results: { columns: [], rows: [] } },
		]);

		expect(parseRawD1Rows(envelope)).toEqual([{ email: "a@b.invalid" }]);
		expect(parseRawD1Rows(empty)).toEqual([]);
	});
});

describe("scripts/d1.mjs CLI guards", () => {
	it("refuses remote commands when CLOUDFLARE_D1_DATABASE_ID is unset or empty", () => {
		for (const envValue of [undefined, ""]) {
			const migrate = runNode(d1Script, ["migrate", "--remote"], {
				CLOUDFLARE_D1_DATABASE_ID: envValue,
			});
			expect(migrate.status).toBe(2);
			expect(migrate.stderr).toContain("placeholder database ID");

			const check = runNode(d1Script, ["check-remote"], {
				CLOUDFLARE_D1_DATABASE_ID: envValue,
			});
			expect(check.status).toBe(2);
		}
	});

	it("accepts check-remote when CLOUDFLARE_D1_DATABASE_ID is a valid non-placeholder UUID", () => {
		const result = runNode(d1Script, ["check-remote"], {
			CLOUDFLARE_D1_DATABASE_ID: "11111111-2222-4333-8444-555555555555",
		});

		expect(result.status).toBe(0);
	});

	it("rejects malformed CLOUDFLARE_D1_DATABASE_ID values", () => {
		const result = runNode(d1Script, ["check-remote"], {
			CLOUDFLARE_D1_DATABASE_ID: "not-a-uuid",
		});

		expect(result.status).not.toBe(0);
		expect(result.stderr).toContain("Invalid CLOUDFLARE_D1_DATABASE_ID");
	});

	it("exits 2 with usage text on invalid CLI arguments", () => {
		const result = runNode(d1Script, ["unknown"]);

		expect(result.status).toBe(2);
		expect(result.stderr).toContain("usage:");
	});
});
