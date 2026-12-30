// runs Cloudflare `cf` D1 commands against the database id configured in cloudflare.config.ts.
// keeps the database id in one place and bridges local vs remote execution:
//   - `cf d1 migrations apply <id> [--local] --dir migrations`
//   - `cf d1 raw <id> --local --batch:file <json>` (local Miniflare executes one statement per batch item)
//   - `cf d1 raw <id> --sql:file <sql>` (remote D1 accepts multi-statement SQL directly)
//
// usage:
//   node scripts/d1.mjs migrate --local|--remote
//   node scripts/d1.mjs exec --local|--remote <sql-file>
//   node scripts/d1.mjs query --local <sql>
//   node scripts/d1.mjs check-remote

import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import cloudflareConfig, { D1_DATABASE_ID } from "../cloudflare.config.ts";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// placeholder UUID from cloudflare.config.ts; refused on remote commands
const UNCONFIGURED_D1_DATABASE_ID = "00000000-0000-4000-8000-000000000000";
const D1_ID_RE =
	/^(?:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|[0-9a-f]{32})$/i;

export function configuredD1DatabaseId() {
	const dbBinding =
		typeof cloudflareConfig === "object" &&
		cloudflareConfig &&
		"worker" in cloudflareConfig &&
		typeof cloudflareConfig.worker === "object" &&
		cloudflareConfig.worker &&
		"env" in cloudflareConfig.worker
			? cloudflareConfig.worker.env?.DB
			: undefined;
	const id =
		dbBinding && typeof dbBinding === "object" && "id" in dbBinding
			? dbBinding.id
			: undefined;
	return typeof id === "string" && id.length > 0 ? id : D1_DATABASE_ID;
}

function assertRemoteDatabaseId(databaseId) {
	if (databaseId === UNCONFIGURED_D1_DATABASE_ID) {
		console.error(
			"refusing to run against remote D1 with the placeholder database ID.\n" +
				"replace the default UUID in apps/web/cloudflare.config.ts with your `cf d1 create` uuid, " +
				"or set CLOUDFLARE_D1_DATABASE_ID.",
		);
		process.exit(2);
	}
	if (!D1_ID_RE.test(databaseId)) {
		console.error(
			`refusing to run against remote D1 with invalid database ID: ${JSON.stringify(databaseId)}.`,
		);
		process.exit(2);
	}
}

function runCf(args, { capture = false, nonInteractive = false } = {}) {
	return execFileSync("pnpm", ["exec", "cf", ...args], {
		cwd: appRoot,
		encoding: "utf8",
		stdio: capture
			? ["ignore", "pipe", "pipe"]
			: nonInteractive
				? ["ignore", "inherit", "inherit"]
				: "inherit",
	});
}

/** splits a SQL file into executable statements, stripping `--` and `/* * /` comments outside quotes */
export function splitSqlStatements(sql) {
	const statements = [];
	let current = "";
	let quote = null;

	for (let i = 0; i < sql.length; i++) {
		const ch = sql[i];
		const next = sql[i + 1];

		if (quote) {
			current += ch;
			if (quote === "[") {
				if (ch === "]") quote = null;
			} else if (ch === quote) {
				if (next === quote) {
					current += next;
					i++;
				} else {
					quote = null;
				}
			}
			continue;
		}

		if (ch === "-" && next === "-") {
			while (i < sql.length && sql[i] !== "\n") i++;
			if (i < sql.length) current += "\n";
			continue;
		}
		if (ch === "/" && next === "*") {
			i += 2;
			while (i < sql.length && !(sql[i] === "*" && sql[i + 1] === "/")) i++;
			if (i < sql.length) i++;
			current += " ";
			continue;
		}
		if (ch === "'" || ch === '"' || ch === "`" || ch === "[") {
			quote = ch;
			current += ch;
			continue;
		}
		if (ch === ";") {
			const trimmed = current.trim();
			if (trimmed.length > 0) statements.push(`${trimmed};`);
			current = "";
			continue;
		}
		current += ch;
	}

	const trailing = current.trim();
	if (trailing.length > 0) statements.push(trailing);
	return statements;
}

/** maps `cf d1 raw` JSON stdout (columns + row arrays) into plain row objects */
export function parseRawD1Rows(rawJson) {
	const parsed = JSON.parse(rawJson);
	const first = Array.isArray(parsed) ? parsed[0] : parsed?.result?.[0];
	const columns = first?.results?.columns ?? [];
	const rows = first?.results?.rows ?? [];
	return rows.map((row) =>
		Object.fromEntries(columns.map((col, idx) => [col, row[idx]])),
	);
}

/** runs one SQL statement against local D1 and returns rows as plain objects */
export function runLocalD1Query(sql) {
	const databaseId = configuredD1DatabaseId();
	const out = runCf(["d1", "raw", databaseId, "--local", "--sql", sql], {
		capture: true,
	});
	return parseRawD1Rows(out);
}

function execSqlFile(filePath, { local }) {
	const databaseId = configuredD1DatabaseId();
	const resolvedFile = resolve(process.cwd(), filePath);
	if (!local) {
		assertRemoteDatabaseId(databaseId);
		runCf(["d1", "raw", databaseId, "--sql:file", resolvedFile]);
		return;
	}
	const statements = splitSqlStatements(readFileSync(resolvedFile, "utf8"));
	if (statements.length === 0) return;
	const batchPath = join(tmpdir(), `unitpace-d1-batch-${randomUUID()}.json`);
	try {
		writeFileSync(
			batchPath,
			JSON.stringify(statements.map((sql) => ({ sql }))),
			"utf8",
		);
		runCf(["d1", "raw", databaseId, "--local", "--batch:file", batchPath]);
	} finally {
		rmSync(batchPath, { force: true });
	}
}

function migrate({ local }) {
	const databaseId = configuredD1DatabaseId();
	if (!local) assertRemoteDatabaseId(databaseId);
	runCf(
		[
			"d1",
			"migrations",
			"apply",
			databaseId,
			...(local ? ["--local"] : []),
			"--dir",
			"migrations",
		],
		{ nonInteractive: local },
	);
}

if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(process.argv[1]).href
) {
	const [command, target, arg] = process.argv.slice(2);
	if (command === "check-remote") {
		assertRemoteDatabaseId(configuredD1DatabaseId());
	} else if (
		command === "migrate" &&
		(target === "--local" || target === "--remote")
	) {
		migrate({ local: target === "--local" });
	} else if (
		command === "exec" &&
		(target === "--local" || target === "--remote") &&
		arg
	) {
		execSqlFile(arg, { local: target === "--local" });
	} else if (command === "query" && target === "--local" && arg) {
		console.log(JSON.stringify(runLocalD1Query(arg)));
	} else {
		console.error(
			"usage:\n" +
				"  node scripts/d1.mjs migrate --local|--remote\n" +
				"  node scripts/d1.mjs exec --local|--remote <sql-file>\n" +
				"  node scripts/d1.mjs query --local <sql>\n" +
				"  node scripts/d1.mjs check-remote",
		);
		process.exit(2);
	}
}
