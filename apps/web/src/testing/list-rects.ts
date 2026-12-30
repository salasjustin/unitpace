import { vi } from "vitest";

const ROW = 48;

/**
 * jsdom lays nothing out, so every rect is zero and dnd-kit's keyboard sensor finds no row below
 * or above the one it lifted. this stacks each list item by its place among its siblings
 */
export function stackListItems() {
	return vi
		.spyOn(HTMLElement.prototype, "getBoundingClientRect")
		.mockImplementation(function (this: HTMLElement) {
			const at =
				this.tagName === "LI" && this.parentElement
					? Array.prototype.indexOf.call(this.parentElement.children, this)
					: 0;
			const top = at * ROW;
			const height = this.tagName === "LI" ? ROW : 0;
			return {
				x: 0,
				y: top,
				top,
				left: 0,
				width: 320,
				height,
				right: 320,
				bottom: top + height,
				toJSON: () => ({}),
			};
		});
}
