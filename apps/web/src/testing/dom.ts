import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// vitest runs without globals, so rtl registers neither its cleanup nor the act flag on its own
(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(cleanup);

// jsdom has no ResizeObserver; radix measures with it (radio group's hidden form input)
globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
};

// jsdom has no scrollIntoView; cmdk keeps its highlighted item on screen with it
Element.prototype.scrollIntoView ??= () => {};

// jsdom has no pointer capture; radix's select asks the pointerdown target for it before opening
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};

// jsdom has no matchMedia; every query reads as unmatched, the phone's layout
window.matchMedia ??= (query: string) =>
	({
		matches: false,
		media: query,
		onchange: null,
		addEventListener() {},
		removeEventListener() {},
		addListener() {},
		removeListener() {},
		dispatchEvent: () => false,
	}) satisfies MediaQueryList;
