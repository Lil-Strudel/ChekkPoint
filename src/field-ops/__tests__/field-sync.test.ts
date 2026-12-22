import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estimateOffset } from "../clock.ts";
import { clockCheck, eventDataCheck, queuedWritesCheck } from "../readiness.ts";

const time = (iso: string) => iso.slice(11, 16);

describe("device clock offset", () => {
	it("measures against the midpoint of the round trip", () => {
		assert.equal(estimateOffset(1_000, 1_200, 6_100), 5_000);
	});

	it("ignores a round trip too slow to trust", () => {
		assert.equal(estimateOffset(0, 10_000, 5_000), null);
	});

	it("warns only past the drift limit, and says which way to fix it", () => {
		assert.equal(clockCheck(4_000, 5_000).state, "ok");
		assert.match(clockCheck(12_000, 5_000).detail, /12s slow/);
		assert.match(clockCheck(-7_400, 5_000).detail, /7s fast/);
		assert.equal(clockCheck(null, 5_000).state, "warn");
	});
});

describe("event data readiness", () => {
	const now = Date.parse("2026-12-22T12:00:00Z");

	it("fails without a download and shows why", () => {
		const check = eventDataCheck(null, "Device access expired", now, time);
		assert.equal(check.state, "fail");
		assert.match(check.detail, /Device access expired/);
	});

	it("goes amber once the download is over an hour old", () => {
		const fresh = { fetchedAt: "2026-12-22T11:30:00Z", entrantCount: 312 };
		const stale = { fetchedAt: "2026-12-22T10:30:00Z", entrantCount: 312 };
		assert.equal(eventDataCheck(fresh, null, now, time).state, "ok");
		assert.match(eventDataCheck(fresh, null, now, time).detail, /312 runners/);
		assert.equal(eventDataCheck(stale, null, now, time).state, "warn");
	});
});

describe("queued writes readiness", () => {
	it("is amber while times wait for signal and red when access blocks them", () => {
		assert.equal(queuedWritesCheck(0, null).state, "ok");
		assert.equal(queuedWritesCheck(3, null).state, "warn");
		assert.equal(queuedWritesCheck(1, "Device access expired").state, "fail");
	});
});
