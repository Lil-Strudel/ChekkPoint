import "@tanstack/solid-start/server-only";
import { createClient } from "redis";
import { env } from "../env";

const client = createClient({
	url: env.REDIS_URL,
	socket: {
		connectTimeout: 1500,
		reconnectStrategy: (retries) => Math.min(2 ** retries * 100, 5000),
	},
}).on("error", (err) => console.error("Redis Client Error", err));

let connecting: Promise<typeof client> | undefined;

// Connect once on first use and reuse the client for every request after that.
export function getRedis() {
	if (connecting && !client.isOpen) connecting = undefined;
	connecting ??= client.connect().catch((err) => {
		connecting = undefined;
		throw err;
	});
	return connecting;
}
