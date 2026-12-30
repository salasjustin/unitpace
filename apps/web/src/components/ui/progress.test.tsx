// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";
import { Progress } from "./progress";

describe("Progress", () => {
	it("reports its value rather than reading as indeterminate", () => {
		render(<Progress aria-label="Issued sales" value={42} />);
		const bar = screen.getByRole("progressbar", { name: "Issued sales" });
		expect(bar).toHaveAttribute("aria-valuenow", "42");
		expect(bar).toHaveAttribute("data-state", "loading");
		expect(bar.firstElementChild).toHaveStyle({
			transform: "translateX(-58%)",
		});
	});

	it("reads complete at its max", () => {
		render(<Progress aria-label="Issued sales" value={100} />);
		expect(screen.getByRole("progressbar")).toHaveAttribute(
			"data-state",
			"complete",
		);
	});

	it("keeps a caller's own value text", () => {
		render(
			<Progress
				aria-label="Issued sales"
				aria-valuetext="42% of the target"
				value={42}
			/>,
		);
		expect(screen.getByRole("progressbar")).toHaveAttribute(
			"aria-valuetext",
			"42% of the target",
		);
	});
});

const rootOf = (className: string) =>
	render(<Progress className={className} value={40} />).container
		.firstElementChild as HTMLElement;

describe("Progress, a caller's radius", () => {
	it("replaces the root's pill with a square", () => {
		const root = rootOf("rounded-none");
		expect(root).toHaveClass("rounded-none");
		expect(root).not.toHaveClass("rounded-pill");
	});

	it("replaces the root's pill with the track's radius", () => {
		const root = rootOf("rounded-(--radius-track)");
		expect(root).toHaveClass("rounded-(--radius-track)");
		expect(root).not.toHaveClass("rounded-pill");
	});

	it("keeps the pill where the caller names no radius", () => {
		expect(rootOf("h-2")).toHaveClass("rounded-pill");
	});
});

describe("cn, the app's radii", () => {
	it("reads rounded-pill as a radius, on either side of the merge", () => {
		expect(cn("rounded-pill", "rounded-none")).toBe("rounded-none");
		expect(cn("rounded-md", "rounded-pill")).toBe("rounded-pill");
		expect(cn("rounded-r-pill", "rounded-r-md")).toBe("rounded-r-md");
	});
});
