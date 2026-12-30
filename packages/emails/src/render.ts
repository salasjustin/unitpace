import type { ReactNode } from "react";
import { render, toPlainText } from "react-email";

export interface Email {
	node: ReactNode;
	subject: string;
}

export interface RenderedEmail {
	subject: string;
	html: string;
	text: string;
}

/** html and its plain-text twin from one react render */
export async function renderEmail({
	node,
	subject,
}: Email): Promise<RenderedEmail> {
	const html = await render(node);
	return { subject, html, text: toPlainText(html) };
}
