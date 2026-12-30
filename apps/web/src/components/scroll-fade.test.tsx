// @vitest-environment jsdom
import "@/testing/dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ScrollFade } from "./scroll-fade";

// jsdom lays nothing out, so the region's scroll metrics are set by hand before the scroll it reports
function scrollTo(
	el: HTMLElement,
	metrics: { scrollTop: number; scrollHeight: number; clientHeight: number },
) {
	Object.defineProperty(el, "scrollHeight", {
		configurable: true,
		value: metrics.scrollHeight,
	});
	Object.defineProperty(el, "clientHeight", {
		configurable: true,
		value: metrics.clientHeight,
	});
	el.scrollTop = metrics.scrollTop;
	fireEvent.scroll(el);
}

function renderUnit() {
	render(
		<ScrollFade aria-label="Who was there">
			<ul>
				<li>Maria Santos</li>
				<li>Jose Reyes</li>
			</ul>
		</ScrollFade>,
	);
	return screen.getByLabelText("Who was there");
}

describe("ScrollFade", () => {
	it("at rest at the top, fades only the bottom edge", () => {
		const region = renderUnit();
		scrollTo(region, { scrollTop: 0, scrollHeight: 900, clientHeight: 300 });
		expect(region).not.toHaveAttribute("data-fade-start");
		expect(region).toHaveAttribute("data-fade-end");
	});

	it("scrolled to the end, fades only the top edge", () => {
		const region = renderUnit();
		scrollTo(region, { scrollTop: 600, scrollHeight: 900, clientHeight: 300 });
		expect(region).toHaveAttribute("data-fade-start");
		expect(region).not.toHaveAttribute("data-fade-end");
	});

	it("shows no fade when the content fits", () => {
		const region = renderUnit();
		// from a faded state, so a fade that never clears cannot pass
		scrollTo(region, { scrollTop: 300, scrollHeight: 900, clientHeight: 300 });
		expect(region).toHaveAttribute("data-fade-start");
		expect(region).toHaveAttribute("data-fade-end");
		scrollTo(region, { scrollTop: 0, scrollHeight: 300, clientHeight: 300 });
		expect(region).not.toHaveAttribute("data-fade-start");
		expect(region).not.toHaveAttribute("data-fade-end");
	});
});
