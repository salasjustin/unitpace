// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Sheet, SheetTitle } from "@/components/ui/sheet";
import { BottomSheetContent } from "./bottom-sheet";

function renderOpen(compactWhenShort?: boolean) {
	render(
		<Sheet open>
			<BottomSheetContent
				aria-describedby={undefined}
				compactWhenShort={compactWhenShort}
			>
				<SheetTitle>Log activity</SheetTitle>
			</BottomSheetContent>
		</Sheet>,
	);
	return screen.getByRole("dialog", { name: "Log activity" });
}

describe("BottomSheetContent", () => {
	it("is a bottom sheet on a phone and a centred modal from md up", () => {
		const sheet = renderOpen();
		expect(sheet).toHaveAttribute("data-side", "bottom");
		expect(sheet).toHaveClass(
			"rounded-t-(--radius-sheet)",
			"max-w-(--dialog-w)",
			"md:top-1/2",
			"md:bottom-auto!",
			"md:-translate-y-1/2",
			"md:rounded-(--radius-md)",
			"md:slide-in-from-bottom-0!",
		);
		const grabBar = sheet.querySelector("[aria-hidden=true]");
		expect(grabBar).toHaveClass("md:hidden");
		expect(grabBar).not.toHaveClass("short:hidden");
	});

	it("gives a short viewport's room to the content when asked", () => {
		const sheet = renderOpen(true);
		expect(sheet).toHaveClass("short:pb-5");
		expect(sheet.querySelector("[aria-hidden=true]")).toHaveClass(
			"short:hidden",
		);
	});
});
