import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { elevationProfilePaths } from "../elevation-profile.ts";

describe("elevationProfilePaths", () => {
	it("returns empty paths for an empty profile", () => {
		assert.deepEqual(elevationProfilePaths([]), {
			pathD: "",
			fillPathD: "",
			markers: [],
		});
	});

	it("spans the padded width and closes the fill along the baseline", () => {
		const { pathD, fillPathD, markers } = elevationProfilePaths([
			{ distanceKm: 0, elevationMeters: 1000, name: "Start" },
			{ distanceKm: 10, elevationMeters: 1500, name: "Summit" },
		]);
		assert.equal(markers[0].x, 24);
		assert.equal(markers[1].x, 576);
		assert.ok(markers[1].y < markers[0].y, "higher ground draws higher");
		assert.equal(markers[1].name, "Summit");
		assert.ok(pathD.startsWith("M 24 "));
		assert.ok(fillPathD.endsWith("L 576 120 L 24 120 Z"));
	});

	it("handles a flat single point without dividing by zero", () => {
		const { markers } = elevationProfilePaths([
			{ distanceKm: 0, elevationMeters: 0 },
		]);
		assert.ok(Number.isFinite(markers[0].x));
		assert.ok(Number.isFinite(markers[0].y));
	});
});
