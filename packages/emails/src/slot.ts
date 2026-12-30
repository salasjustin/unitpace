/** the placeholder a slot renders as; braces and word characters pass react escaping and html-to-text unchanged */
export const slot = (key: string) => `{{${key}}}`;

export const SLOT_PATTERN = /\{\{(\w+)\}\}/g;
