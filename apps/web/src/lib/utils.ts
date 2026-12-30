import { createCn } from "cn/config";

// the type roles in src/styles/app.css; unregistered, `text-ui text-foreground` reads as two colours and drops the role
const typeRoles = [
	"h1",
	"h2",
	"h3",
	"h4",
	"p",
	"lead",
	"large",
	"small",
	"subtle",
	"label",
	"ui",
	"control",
	"shortcut",
	"code",
	"mark",
	"brand",
	"caption",
	"tab",
	"note",
	"row-title",
	"count",
	"brand-lg",
	"mark-lg",
	"code-entry",
	"button-lg",
	"initials-20",
	"initials-24",
	"initials-32",
	"initials-40",
];

// app.css's radii past tailwind's stock names; unregistered, a caller's rounded-none leaves rounded-pill standing
const radii = ["pill"];

export const cn = createCn({
	extend: {
		theme: { radius: radii },
		classGroups: { "font-size": [{ text: typeRoles }] },
	},
});
