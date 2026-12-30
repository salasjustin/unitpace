// packages/brand/tokens.css as literals: email clients ignore css variables.
// keys are the token names, so a value here greps back to its line there.
export const color = {
	textPrimary: "#0f172a",
	textMuted: "#64748b",
	textOnSolid: "#ffffff",
	surfacePage: "#ffffff",
	surfaceSolid: "#0f172a",
	surfaceSubtle: "#f1f5f9",
	borderDefault: "#e2e8f0",
} as const;

export const font = {
	sans: '"Red Hat Text", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
	mono: '"Red Hat Mono", Menlo, ui-monospace, "SF Mono", Consolas, monospace',
} as const;

export const text = {
	p: { fontSize: "16px", lineHeight: "28px", fontWeight: 400 },
	brandLg: { fontSize: "16px", lineHeight: "22px", fontWeight: 600 },
	control: { fontSize: "14px", lineHeight: "24px", fontWeight: 500 },
	note: { fontSize: "13px", lineHeight: "18px", fontWeight: 400 },
	codeEntry: {
		fontSize: "16px",
		lineHeight: "24px",
		fontWeight: 500,
		letterSpacing: "0.12em",
	},
} as const;

export const space = {
	s8: "8px",
	s12: "12px",
	s16: "16px",
	s24: "24px",
} as const;

export const radius = { md: "6px" } as const;

export const size = { authW: "420px" } as const;
