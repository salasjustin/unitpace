import { generate } from "lean-qr";
import { toSvgPath } from "lean-qr/extras/svg";

/** the margin a scanner needs clear around the code, in modules */
const QUIET_ZONE = 4;

/** a qr code as the pieces of an svg: the view box, quiet zone included, and the dark modules' outline */
export interface QrDrawing {
	viewBox: string;
	path: string;
}

/**
 * an agent's qr code, to draw as `<svg viewBox><path d /></svg>` over a light surface: the quiet
 * zone is inside the view box but unpainted. built in the browser on the agent's own page, since
 * in the worker it would spend cpu the free plan caps at 10 ms a call
 */
export function qrCode(url: string): QrDrawing {
	const code = generate(url);
	const side = code.size + 2 * QUIET_ZONE;
	return {
		viewBox: `${-QUIET_ZONE} ${-QUIET_ZONE} ${side} ${side}`,
		path: toSvgPath(code),
	};
}
