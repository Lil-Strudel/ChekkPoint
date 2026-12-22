import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	canCheckInEntrants,
	canRecordAt,
	canReportDropAt,
	canSetEntrantStatus,
	type EventGroupAccess,
} from "../event-group-permissions.ts";

const station = "a0000000-0000-4000-8000-000000000001";
const otherStation = "a0000000-0000-4000-8000-000000000002";

function access(overrides: Partial<EventGroupAccess>): EventGroupAccess {
	return {
		organizationId: "org",
		orgRoles: [],
		staffRoles: [],
		timingPointIds: [],
		...overrides,
	};
}

describe("event group permissions", () => {
	it("lets a plain org member do nothing operational", () => {
		const member = access({ orgRoles: ["member"] });
		assert.equal(canRecordAt(member, station), false);
		assert.equal(canReportDropAt(member, station), false);
		assert.equal(canReportDropAt(member), false);
		assert.equal(canCheckInEntrants(member), false);
	});

	it("keeps medical staff out of timing and check-in", () => {
		const medic = access({ staffRoles: ["medical"] });
		assert.equal(canRecordAt(medic, station), false);
		assert.equal(canCheckInEntrants(medic), false);
	});

	it("limits volunteers to their assigned station", () => {
		const volunteer = access({
			staffRoles: ["volunteer"],
			timingPointIds: [station],
		});
		assert.equal(canRecordAt(volunteer, station), true);
		assert.equal(canRecordAt(volunteer, otherStation), false);
		assert.equal(canReportDropAt(volunteer, station), true);
		assert.equal(canReportDropAt(volunteer), false);
	});

	it("rejects an unknown timing point for stationed staff", () => {
		const captain = access({
			staffRoles: ["checkpoint_captain"],
			timingPointIds: [station],
		});
		assert.equal(canRecordAt(captain, ""), false);
	});

	it("lets officials and timing stewards record anywhere", () => {
		assert.equal(
			canRecordAt(access({ staffRoles: ["official"] }), otherStation),
			true,
		);
		assert.equal(
			canRecordAt(access({ orgRoles: ["steward"] }), otherStation),
			true,
		);
	});

	it("reserves finished and DQ statuses for timing officials", () => {
		const captain = access({ staffRoles: ["checkpoint_captain"] });
		assert.equal(canSetEntrantStatus(captain, "checked_in"), true);
		assert.equal(canSetEntrantStatus(captain, "dq"), false);
		assert.equal(canSetEntrantStatus(captain, "finished"), false);
		assert.equal(
			canSetEntrantStatus(access({ staffRoles: ["official"] }), "dq"),
			true,
		);
		assert.equal(
			canSetEntrantStatus(access({ orgRoles: ["director"] }), "finished"),
			true,
		);
	});
});
