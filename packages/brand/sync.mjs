#!/usr/bin/env node
// copies the brand files into an app's served directory. the copies are build output,
// gitignored in the app: committing them is the second copy this package exists to remove.
//
// usage: brand-sync <dest-dir> [--tokens]
//   --tokens also copies tokens.css, for an app with no bundler to resolve the package specifier.

import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const args = process.argv.slice(2);
const dest = args.find((a) => !a.startsWith("--"));
const withTokens = args.includes("--tokens");

if (!dest) {
	console.error("brand-sync: a destination directory is required");
	process.exit(1);
}

const sources = readdirSync(join(here, "icons")).map((name) =>
	join(here, "icons", name),
);
if (withTokens) sources.push(join(here, "tokens.css"));

mkdirSync(dest, { recursive: true });
for (const source of sources)
	copyFileSync(source, join(dest, basename(source)));
console.log(`brand-sync: ${sources.length} files -> ${dest}`);
