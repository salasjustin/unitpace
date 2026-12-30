import { createCsrfMiddleware, createStart } from "@tanstack/react-start";

const csrfMiddleware = createCsrfMiddleware({
	filter: (ctx) => ctx.handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
	// the spa shell is prerendered once at build: no route's loader may run there,
	// so every loader waits for the browser
	defaultSsr: false,
	requestMiddleware: [csrfMiddleware],
}));
