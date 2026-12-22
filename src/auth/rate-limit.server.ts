import "@tanstack/solid-start/server-only";
import type { BetterAuthRateLimitOptions } from "better-auth";
import { getRedis } from "../redis";

type RateLimitStorage = NonNullable<
	BetterAuthRateLimitOptions["customStorage"]
>;

// Increment and expiry in one script so concurrent requests can't all pass a stale count.
const CONSUME = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then redis.call("EXPIRE", KEYS[1], ARGV[1]) end
if count > tonumber(ARGV[2]) then return redis.call("TTL", KEYS[1]) end
return -1
`;

/** Shared across instances and deploys, unlike Better Auth's in-memory default. */
export const redisRateLimitStorage: RateLimitStorage = {
	async consume(key, { window, max }) {
		try {
			const redis = await getRedis();
			const retryAfter = Number(
				await redis.eval(CONSUME, {
					keys: [`auth-rate-limit:${key}`],
					arguments: [String(window), String(max)],
				}),
			);
			return retryAfter < 0
				? { allowed: true, retryAfter: null }
				: { allowed: false, retryAfter: Math.max(retryAfter, 1) };
		} catch (err) {
			// A Redis outage should degrade to no rate limiting, not lock everyone out.
			console.error("Auth rate limit unavailable", err);
			return { allowed: true, retryAfter: null };
		}
	},
};
