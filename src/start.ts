import {
	createCsrfMiddleware,
	createMiddleware,
	createStart,
} from "@tanstack/solid-start";
import { readableValidationError } from "./lib/validation-error";

// Defining a Start instance replaces Start's default CSRF protection, so it is added back here.
const csrfMiddleware = createCsrfMiddleware({
	filter: (ctx) => ctx.handlerType === "serverFn",
});

const readableValidationErrors = createMiddleware({ type: "function" }).server(
	async ({ next }) => {
		try {
			return await next();
		} catch (err) {
			throw readableValidationError(err);
		}
	},
);

export const startInstance = createStart(() => ({
	requestMiddleware: [csrfMiddleware],
	functionMiddleware: [readableValidationErrors],
}));
