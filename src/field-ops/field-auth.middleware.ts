import { createMiddleware } from "@tanstack/solid-start";
import { getDeviceToken } from "./device-token";
import { loadFieldActor } from "./field-device.server";

/** Authenticates with this device's grant when it has one, else the session. */
export const fieldAuthMiddleware = createMiddleware({ type: "function" })
	.client(async ({ next }) => {
		const token = getDeviceToken();
		return next(
			token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
		);
	})
	.server(async ({ next }) => {
		const actor = await loadFieldActor();
		return next({ context: { actor } });
	});
