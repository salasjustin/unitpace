import jsQR from "jsqr";
import { expect, it } from "vitest";
import { qrCode } from "./join-qr";

const PIXELS_PER_MODULE = 4;

/**
 * paints the drawing as a scanner would see it: each module inside the view box is dark where a
 * ray to its right crosses the outline an odd number of times. the path is lean-qr's outline of
 * axis-aligned edges on the module grid, M and L commands only
 */
function rasterise({ viewBox, path }: { viewBox: string; path: string }) {
	const [left = 0, top = 0, side = 0] = viewBox.split(" ").map(Number);
	const verticalEdges = path
		.split("Z")
		.filter(Boolean)
		.flatMap((ring) => {
			const points = ring
				.replace(/^M/, "")
				.split("L")
				.map((point) => point.split(" ").map(Number) as [number, number]);
			return points.map((from, i) => [from, points[(i + 1) % points.length]]);
		})
		.filter(([from, to]) => from?.[0] === to?.[0]) as [
		[number, number],
		[number, number],
	][];
	const dark = (x: number, y: number) =>
		verticalEdges.filter(
			([from, to]) =>
				from[0] > x &&
				Math.min(from[1], to[1]) <= y &&
				y < Math.max(from[1], to[1]),
		).length %
			2 ===
		1;
	const width = side * PIXELS_PER_MODULE;
	const rgba = new Uint8ClampedArray(width * width * 4);
	for (let py = 0; py < width; py++)
		for (let px = 0; px < width; px++) {
			const ink = dark(
				left + Math.floor(px / PIXELS_PER_MODULE),
				top + Math.floor(py / PIXELS_PER_MODULE),
			)
				? 0
				: 255;
			rgba.fill(ink, (py * width + px) * 4, (py * width + px) * 4 + 3);
			rgba[(py * width + px) * 4 + 3] = 255;
		}
	return { rgba, width };
}

it.each([
	"https://unit.example/join/q7Vd3kXw9fT2mLpA0bZrYs?via=qr",
	"https://unit.example/join/demo-join-link-71000003?via=qr",
])("draws a code a scanner reads back as %s", (url) => {
	const { rgba, width } = rasterise(qrCode(url));

	expect(jsQR(rgba, width, width)?.data).toBe(url);
});

it("keeps four modules clear on every side, the quiet zone phone scanners need", () => {
	const { viewBox, path } = qrCode(
		"https://unit.example/join/q7Vd3kXw9fT2mLpA0bZrYs?via=qr",
	);
	const [left, top, side = 0] = viewBox.split(" ").map(Number);
	const coordinates = path.match(/\d+/g)?.map(Number) ?? [];

	expect([left, top]).toEqual([-4, -4]);
	expect(Math.min(...coordinates)).toBe(0);
	expect(Math.max(...coordinates)).toBe(side - 8);
});
