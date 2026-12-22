import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	FIELD_AUTH_ERROR_PATTERN,
	FIELD_AUTH_ERRORS,
	hashStationPin,
	joinStationInput,
	stationPin,
} from "../field-device.shared.ts";
import { deviceAccessCheck } from "../readiness.ts";

describe("field device access", () => {
	it("recognizes every auth failure the server sends, and nothing else", () => {
		for (const message of Object.values(FIELD_AUTH_ERRORS)) {
			assert.match(`Error: ${message}`, FIELD_AUTH_ERROR_PATTERN);
		}
		assert.doesNotMatch("Entrant not found", FIELD_AUTH_ERROR_PATTERN);
	});

	it("hashes a station PIN the same way every time, salted per link", async () => {
		const first = await hashStationPin("link-a", "1234");
		assert.equal(first, await hashStationPin("link-a", "1234"));
		assert.notEqual(first, await hashStationPin("link-b", "1234"));
		assert.notEqual(first, await hashStationPin("link-a", "1235"));
	});

	it("accepts only 4 to 8 digit PINs", () => {
		assert.equal(stationPin.safeParse("0042").success, true);
		assert.equal(stationPin.safeParse("123").success, false);
		assert.equal(stationPin.safeParse("12a4").success, false);
	});

	it("rejects join codes that are obviously not codes", () => {
		assert.equal(
			joinStationInput.safeParse({ code: "x", label: "Tablet" }).success,
			false,
		);
	});

	it("reports device access as a readiness check", () => {
		const date = (iso: string) => iso.slice(0, 10);
		assert.equal(
			deviceAccessCheck("ok", "2027-01-01T00:00:00Z", date).state,
			"ok",
		);
		assert.equal(
			deviceAccessCheck("expiring", "2027-01-01T00:00:00Z", date).state,
			"warn",
		);
		for (const status of ["none", "expired", "revoked"] as const) {
			assert.equal(deviceAccessCheck(status, null, date).state, "fail");
		}
	});
});

describe("offline logbook stations", () => {
	const stations = [
		{ code: "BRIGHTON_LODGE", name: "Brighton Alpine Lodge" },
		{ code: "LAMBS_CANYON", name: "Lambs Canyon Aid" },
		{ code: "LAMBS_EXIT", name: "Lambs Canyon Exit" },
	];

	it("matches what a volunteer types to the station's real code", async () => {
		const { resolveTypedStation } = await import("../field-data.shared.ts");
		assert.equal(resolveTypedStation("brighton", stations), "BRIGHTON_LODGE");
		assert.equal(
			resolveTypedStation("Brighton Lodge", stations),
			"BRIGHTON_LODGE",
		);
		assert.equal(resolveTypedStation("lambs-canyon", stations), "LAMBS_CANYON");
	});

	it("leaves ambiguous or unknown names for an official to sort out", async () => {
		const { resolveTypedStation } = await import("../field-data.shared.ts");
		assert.equal(resolveTypedStation("lambs", stations), null);
		assert.equal(resolveTypedStation("summit", stations), null);
	});
});
