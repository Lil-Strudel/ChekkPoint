import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PackSplit } from "../../field-ops/field-data.shared.ts";
import { type ScorablePunch, scorePunches } from "../split-scoring.ts";

const START = new Date("2026-10-02T16:00:00Z");
const MINUTE = 60_000;

function split(
	code: string,
	sequenceOrder: number,
	km: number,
	subSplitBitmap = 3,
): PackSplit {
	return {
		id: `${code}-${sequenceOrder}`,
		timingPointId: `tp-${code}`,
		timingPointCode: code,
		name: `${code} ${sequenceOrder}`,
		sequenceOrder,
		distanceFromStartMeters: km * 1000,
		subSplitBitmap,
		cutoffDurationSeconds: null,
	};
}

let punchCount = 0;
function punch(
	code: string,
	kind: ScorablePunch["subSplitKind"],
	minutes: number,
): ScorablePunch {
	punchCount += 1;
	return {
		id: `punch-${punchCount}`,
		timingPointCode: code,
		subSplitKind: kind,
		recordedTimeUtc: new Date(START.getTime() + minutes * MINUTE),
	};
}

const outAndBack = [
	split("START", 1, 0, 2),
	split("MUELLER", 2, 10),
	split("TURN", 3, 20),
	split("MUELLER", 4, 30),
	split("FINISH", 5, 40, 1),
];

function score(punches: ScorablePunch[], splits = outAndBack, laps = 1) {
	return scorePunches({
		splits,
		lapsRequired: laps,
		courseDistanceMeters: splits.at(-1)?.distanceFromStartMeters ?? 0,
		startTime: START,
		punches,
	});
}

describe("scorePunches", () => {
	it("scores each pass of a station visited twice against its own split", () => {
		const scored = score([
			punch("START", "out", 0),
			punch("MUELLER", "in", 60),
			punch("MUELLER", "out", 65),
			punch("TURN", "in", 120),
			punch("TURN", "out", 122),
			punch("MUELLER", "in", 180),
			punch("MUELLER", "out", 190),
			punch("FINISH", "in", 240),
		]);

		assert.deepEqual(
			scored.map((s) => `${s.courseSplitId}:${s.subSplitKind}`),
			[
				"START-1:out",
				"MUELLER-2:in",
				"MUELLER-2:out",
				"TURN-3:in",
				"TURN-3:out",
				"MUELLER-4:in",
				"MUELLER-4:out",
				"FINISH-5:in",
			],
		);
		const secondPassOut = scored.find(
			(s) => s.courseSplitId === "MUELLER-4" && s.subSplitKind === "out",
		);
		assert.equal(secondPassOut?.dwellSeconds, 600);
		const secondPassIn = scored.find(
			(s) => s.courseSplitId === "MUELLER-4" && s.subSplitKind === "in",
		);
		assert.equal(secondPassIn?.segmentPaceSecondsPerKm, (58 * 60) / 10);
	});

	it("lets the earliest tap govern when an arrival is logged twice", () => {
		const scored = score([
			punch("START", "out", 0),
			punch("MUELLER", "in", 60),
			punch("MUELLER", "in", 61),
			punch("MUELLER", "out", 65),
		]);

		const arrivals = scored.filter(
			(s) => s.courseSplitId === "MUELLER-2" && s.subSplitKind === "in",
		);
		assert.equal(arrivals.length, 1);
		assert.equal(arrivals[0].elapsedSeconds, 3600);
		assert.equal(
			scored.some((s) => s.courseSplitId === "MUELLER-4"),
			false,
		);
	});

	it("numbers laps and paces them on cumulative distance", () => {
		const loop = [split("START", 1, 0, 2), split("LAP", 2, 5, 1)];
		const scored = score(
			[
				punch("START", "out", 0),
				punch("LAP", "in", 30),
				punch("LAP", "in", 62),
				punch("LAP", "in", 96),
			],
			loop,
			3,
		);

		const laps = scored.filter((s) => s.courseSplitId === "LAP-2");
		assert.deepEqual(
			laps.map((s) => s.lap),
			[1, 2, 3],
		);
		assert.equal(laps[2].segmentPaceSecondsPerKm, (34 * 60) / 5);
	});

	it("marks a time before the start bad and ignores stations off the course", () => {
		const arrival = punch("MUELLER", "in", 60);
		const scored = score([
			punch("START", "out", -2),
			punch("ELSEWHERE", "in", 30),
			arrival,
		]);

		assert.equal(scored.length, 2);
		assert.equal(scored[0].dataStatus, "bad");
		assert.equal(scored[1].dataStatus, "valid");
		assert.equal(scored[1].governingRawEventId, arrival.id);
	});
});
