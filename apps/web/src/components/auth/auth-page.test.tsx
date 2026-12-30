// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuthPage } from "./auth-page";

describe("AuthPage brand", () => {
	it("names the unit alone beside its mark, with no product line", () => {
		const { container } = render(
			<AuthPage unitName="North Unit" unitMarkSrc="/icon-192.png">
				<p>Card</p>
			</AuthPage>,
		);
		expect(screen.getByText("North Unit")).toBeInTheDocument();
		expect(container.querySelector('img[src="/icon-192.png"]')).toHaveAttribute(
			"alt",
			"",
		);
		expect(screen.queryByText(/performance system/i)).toBeNull();
	});
});
