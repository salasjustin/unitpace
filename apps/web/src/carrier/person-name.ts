const SUFFIXES: Record<string, string> = {
	JR: "Jr.",
	"JR.": "Jr.",
	SR: "Sr.",
	"SR.": "Sr.",
	II: "II",
	III: "III",
	IV: "IV",
	V: "V",
};

const capitalize = (part: string) =>
	part.charAt(0).toLocaleUpperCase() + part.slice(1).toLocaleLowerCase();

// the capture group keeps each hyphen and apostrophe in the split
const capitalizeWord = (word: string) =>
	SUFFIXES[word.toLocaleUpperCase()] ??
	word
		.split(/([-'])/)
		.map(capitalize)
		.join("");

// nap writes `LAST JR., FIRST MIDDLE`; the suffix already trails the last name
const firstNameFirst = (name: string) => {
	const parts = name.split(",");
	return parts.length === 2 ? `${parts[1]} ${parts[0]}` : name;
};

/** a prism caps name as `First Middle Last Jr.`, the order agent list writes it in */
export function personName(raw: string): string {
	return firstNameFirst(raw).trim().split(/\s+/).map(capitalizeWord).join(" ");
}
