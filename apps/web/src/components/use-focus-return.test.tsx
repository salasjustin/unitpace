// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Dialog } from "radix-ui";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFocusReturn } from "./use-focus-return";

function Opener() {
	const [open, setOpen] = useState(false);
	useFocusReturn(open);
	return (
		<>
			<button onClick={() => setOpen(true)} type="button">
				Open
			</button>
			<Dialog.Root onOpenChange={setOpen} open={open}>
				<Dialog.Portal>
					<Dialog.Content aria-describedby={undefined}>
						<Dialog.Title>Rename</Dialog.Title>
						<button type="button">Inside</button>
					</Dialog.Content>
				</Dialog.Portal>
			</Dialog.Root>
		</>
	);
}

/**
 * radix keeps a closing content on the page until its exit animation ends. jsdom runs none, so a
 * closed dialog reports one here, and the content lingers as it does in a browser
 */
function animateTheExit() {
	const real = window.getComputedStyle;
	vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
		const style = real(element, pseudo);
		if (element.getAttribute("role") !== "dialog") return style;
		return new Proxy(style, {
			get(target, key) {
				if (key === "animationName")
					return element.getAttribute("data-state") === "closed"
						? "exit"
						: "none";
				const value = Reflect.get(target, key);
				return typeof value === "function" ? value.bind(target) : value;
			},
		});
	});
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("useFocusReturn", () => {
	it.each([
		["leaves as it closes", false],
		["lingers while its exit plays", true],
	])(
		"hands focus back to the opener of a dialog that %s",
		async (_, lingers) => {
			if (lingers) animateTheExit();
			const user = userEvent.setup();
			render(<Opener />);

			await user.click(screen.getByRole("button", { name: "Open" }));
			expect(screen.getByRole("button", { name: "Inside" })).toHaveFocus();
			await user.keyboard("{Escape}");

			if (lingers)
				expect(screen.getByRole("dialog", { hidden: true })).toHaveAttribute(
					"data-state",
					"closed",
				);
			expect(
				screen.getByRole("button", { name: "Open", hidden: true }),
			).toHaveFocus();
		},
	);
});
