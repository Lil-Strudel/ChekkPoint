import { createMiddleware } from "@tanstack/solid-start";
import { setResponseHeader } from "@tanstack/solid-start/server";
import { clockMeasuringFetch, SERVER_TIME_HEADER } from "./clock";
import { getDeviceToken } from "./device-token";
import { loadFieldActor } from "./field-device.server";

/** Authenticates with this device's grant when it has one, else the session. */
export const fieldAuthMiddleware = createMiddleware({ type: "function" })
	.client(async ({ next }) => {
		const token = getDeviceToken();
		return next({
			headers: token ? { Authorization: `Bearer ${token}` } : undefined,
			fetch: clockMeasuringFetch(),
		});
	})
	.server(async ({ next }) => {
		setResponseHeader(SERVER_TIME_HEADER, String(Date.now()));
		const actor = await loadFieldActor();
		return next({ context: { actor } });
	});
