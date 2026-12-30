export const unitNameFrom = (raw: string | undefined): string =>
	raw?.trim() || "unitpace";

// markSrc is a served path, not an import: brand-sync copies the icons into public/ before dev and build
export const unit = {
	name: unitNameFrom(import.meta.env.VITE_UNIT_NAME),
	markSrc: "/mark.svg",
};
