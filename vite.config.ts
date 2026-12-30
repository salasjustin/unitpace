import { defineConfig } from "vite-plus";

const sharedIgnores = [
	"apps/web/src/routeTree.gen.ts",
	"apps/web/worker-configuration.d.ts",
	"apps/web/migrations/**",
	"apps/web/dist/**",
	"apps/web/.wrangler/**",
	"apps/web/.cloudflare/**",
	"apps/web/.tanstack/**",
	"apps/web/src/components/ui/**",
	"design/**",
	"spec/**",
	".claude/**",
	".vite-hooks/_/**",
];

export default defineConfig({
	defaultPackage: "./apps/web",
	fmt: {
		useTabs: true,
		printWidth: 80,
		singleQuote: false,
		semi: true,
		trailingComma: "all",
		sortPackageJson: false,
		ignorePatterns: [
			...sharedIgnores,
			"apps/web/wrangler.jsonc",
			"README.md",
			"decisions.md",
			"packages/brand/design-system.md",
			"packages/brand/**/*.svg",
		],
	},
	lint: {
		ignorePatterns: sharedIgnores,
		options: {
			typeAware: true,
			typeCheck: true,
		},
		categories: {
			correctness: "error",
		},
		rules: {
			"no-unused-vars": [
				"error",
				{
					argsIgnorePattern: "^_",
					varsIgnorePattern: "^_",
					ignoreRestSiblings: true,
				},
			],
			"typescript/unbound-method": "off",
			"unicorn/no-document-cookie": "error",
		},
		overrides: [
			{
				files: [
					"apps/web/**/*.{ts,tsx}",
					"packages/emails/**/*.{ts,tsx}",
					"apps/emails-preview/**/*.{ts,tsx}",
				],
				plugins: ["react"],
				rules: {
					"react/no-danger": "error",
					// React Compiler is not enabled in this repo
					"react/immutability": "off",
					"react/incompatible-library": "off",
					"react/refs": "off",
					"react/set-state-in-effect": "off",
				},
			},
		],
	},
	staged: {
		"*": "vp check --fix",
		"apps/web/**/*.{ts,tsx}": () => "pnpm --filter web exec tsc --noEmit",
		"packages/emails/**/*.{ts,tsx}": () =>
			"pnpm --filter emails exec tsc --noEmit",
		"apps/emails-preview/**/*.{ts,tsx}": () =>
			"pnpm --filter emails-preview exec tsc --noEmit",
	},
});
