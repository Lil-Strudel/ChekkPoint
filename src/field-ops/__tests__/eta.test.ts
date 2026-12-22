import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	type BoardEntrantState,
	type BoardPunch,
	buildRunnerBoard,
	type RunnerRow,
} from "../eta.ts";
import type {
	PackEntrant,
	PackEvent,
	PackSplit,
} from "../field-data.shared.ts";

const START = Date.parse("2026-06-20T06:00:00Z");
const HOUR = 3_600_000;
const MINUTE = 60_000;

function split(
	code: string,
	sequenceOrder: number,
	km: number,
	extra: Partial<PackSplit> = {},
): PackSplit {
	return {
		id: `${code}-${sequenceOrder}`,
		timingPointId: `tp-${code}`,
		timingPointCode: code,
		name: `${code} ${sequenceOrder}`,
		sequenceOrder,
		distanceFromStartMeters: km * 1000,
		subSplitBitmap: 3,
		cutoffDurationSeconds: null,
		...extra,
	};
}

function event(splits: PackSplit[], extra: Partial<PackEvent> = {}): PackEvent {
	return {
		id: "event-1",
		name: "100K",
		courseId: "course-1",
		lapsRequired: 1,
		scheduledStart: new Date(START).toISOString(),
		actualStart: null,
		courseDistanceMeters: 100_000,
		splits,
		...extra,
	};
}

function entrant(bib: string, extra: Partial<PackEntrant> = {}): PackEntrant {
	return {
		id: `entrant-${bib}`,
		eventId: "event-1",
		bib,
		firstName: "Runner",
		lastName: bib,
		gender: null,
		division: "Open",
		projectedArrivals: {},
		...extra,
	};
}

let punchCount = 0;
function punch(
	bib: string,
	code: string,
	kind: BoardPunch["subSplitKind"],
	at: number,
	status = "matched",
): BoardPunch {
	punchCount += 1;
	return {
		id: `punch-${punchCount}`,
		competitorNumber: bib,
		timingPointCode: code,
		subSplitKind: kind,
		recordedTimeUtc: new Date(at).toISOString(),
		status,
	};
}

function board(input: {
	now: number;
	station: string;
	events: PackEvent[];
	entrants: PackEntrant[];
	punches?: BoardPunch[];
	states?: Record<string, Partial<BoardEntrantState>>;
}): Map<string, RunnerRow> {
	const states = new Map<string, BoardEntrantState>();
	for (const e of input.entrants) {
		states.set(e.id, {
			id: e.id,
			status: "in_progress",
			actualStartTime: null,
			scheduledStartTime: null,
			...input.states?.[e.bib],
		});
	}
	const rows = buildRunnerBoard({
		now: input.now,
		stationCode: input.station,
		events: input.events,
		entrants: input.entrants,
		states,
		punches: input.punches ?? [],
	});
	return new Map(rows.map((row) => [row.bib, row]));
}

describe("runner board", () => {
	const course = event([
		split("START", 1, 0, { subSplitBitmap: 2 }),
		split("A", 2, 20),
		split("B", 3, 40),
		split("FINISH", 4, 100, { subSplitBitmap: 1 }),
	]);

	it("predicts from the field when a runner has no times yet", () => {
		const rows = board({
			now: START + 2 * HOUR,
			station: "A",
			events: [course],
			entrants: [entrant("1"), entrant("2"), entrant("3")],
			punches: [
				punch("1", "A", "in", START + 2 * HOUR),
				punch("2", "A", "in", START + 3 * HOUR),
			],
		});
		const row = rows.get("3");
		assert.equal(row?.state, "expected");
		assert.equal(row?.eta?.source, "field_split");
		assert.equal(row?.eta?.at, START + 2.5 * HOUR);
	});

	it("scales the field's segment time by how fast the runner has been", () => {
		const rows = board({
			now: START + 4 * HOUR,
			station: "B",
			events: [course],
			entrants: [entrant("fast"), entrant("other"), entrant("slow")],
			punches: [
				punch("other", "A", "out", START + 2 * HOUR),
				punch("other", "B", "in", START + 4 * HOUR),
				punch("fast", "A", "in", START + 1 * HOUR),
				punch("fast", "A", "out", START + 1 * HOUR),
				punch("slow", "A", "in", START + 4 * HOUR),
				punch("slow", "A", "out", START + 4 * HOUR),
			],
		});
		// Median to A is 2h; "fast" took 1h, so half the field's 2h segment.
		assert.equal(rows.get("fast")?.eta?.source, "relative_pace");
		assert.equal(rows.get("fast")?.eta?.at, START + 2 * HOUR);
		// Twice the field's time to A, so twice its segment time.
		assert.equal(rows.get("slow")?.eta?.at, START + 8 * HOUR);
	});

	it("falls back to the runner's own pace when nobody has done the segment", () => {
		const rows = board({
			now: START + 2 * HOUR,
			station: "B",
			events: [course],
			entrants: [entrant("1")],
			punches: [punch("1", "A", "out", START + 2 * HOUR)],
		});
		assert.equal(rows.get("1")?.eta?.source, "own_pace");
		assert.equal(rows.get("1")?.eta?.at, START + 4 * HOUR);
	});

	it("uses the historical projection before the race has data", () => {
		const projected = new Date(START + 3 * HOUR).toISOString();
		const rows = board({
			now: START + 10 * MINUTE,
			station: "A",
			events: [course],
			entrants: [entrant("1", { projectedArrivals: { "A-2": projected } })],
		});
		assert.equal(rows.get("1")?.eta?.source, "projection");
		assert.equal(rows.get("1")?.eta?.at, START + 3 * HOUR);
	});

	it("has no ETA when there is nothing to go on", () => {
		const rows = board({
			now: START + 10 * MINUTE,
			station: "A",
			events: [course],
			entrants: [entrant("1")],
		});
		assert.equal(rows.get("1")?.state, "expected");
		assert.equal(rows.get("1")?.eta, null);
		assert.equal(rows.get("1")?.overdueMs, null);
	});

	it("guesses from the cutoff as a last resort", () => {
		const withCutoff = event([
			split("START", 1, 0, { subSplitBitmap: 2 }),
			split("A", 2, 20, { cutoffDurationSeconds: 4 * 3600 }),
		]);
		const rows = board({
			now: START,
			station: "A",
			events: [withCutoff],
			entrants: [entrant("1")],
		});
		assert.equal(rows.get("1")?.eta?.source, "cutoff");
		assert.equal(rows.get("1")?.eta?.at, START + 3 * HOUR);
		assert.equal(rows.get("1")?.cutoffAt, START + 4 * HOUR);
	});

	it("marks runners overdue once well past their window", () => {
		const rows = board({
			now: START + 5 * HOUR,
			station: "B",
			events: [course],
			entrants: [entrant("1")],
			punches: [punch("1", "A", "out", START + 2 * HOUR)],
		});
		const row = rows.get("1");
		assert.ok(row?.overdueMs && row.overdueMs >= HOUR - MINUTE);
	});

	it("knows who is in the station and since when", () => {
		const rows = board({
			now: START + 3 * HOUR,
			station: "A",
			events: [course],
			entrants: [entrant("1"), entrant("2")],
			punches: [
				punch("1", "A", "in", START + 2 * HOUR),
				punch("2", "A", "in", START + 2 * HOUR),
				punch("2", "A", "out", START + 2.2 * HOUR),
			],
		});
		assert.equal(rows.get("1")?.state, "in_station");
		assert.equal(rows.get("1")?.inSince, START + 2 * HOUR);
		assert.equal(rows.get("2")?.state, "departed");
		assert.ok(rows.get("2")?.visit?.out);
	});

	it("notices a runner who went past without a time here", () => {
		const rows = board({
			now: START + 5 * HOUR,
			station: "A",
			events: [course],
			entrants: [entrant("1")],
			punches: [punch("1", "B", "in", START + 4 * HOUR)],
		});
		assert.equal(rows.get("1")?.state, "departed");
		assert.equal(rows.get("1")?.missedHere, true);
	});

	it("ignores voided times", () => {
		const rows = board({
			now: START + 3 * HOUR,
			station: "A",
			events: [course],
			entrants: [entrant("1")],
			punches: [punch("1", "A", "in", START + 2 * HOUR, "rejected_invalid")],
		});
		assert.equal(rows.get("1")?.state, "expected");
	});

	it("puts dropped runners aside", () => {
		const rows = board({
			now: START + 3 * HOUR,
			station: "A",
			events: [course],
			entrants: [entrant("1")],
			states: { "1": { status: "dnf" } },
		});
		assert.equal(rows.get("1")?.state, "dropped");
	});

	it("waits for runners whose start is still ahead", () => {
		const rows = board({
			now: START - HOUR,
			station: "A",
			events: [course],
			entrants: [entrant("1")],
		});
		assert.equal(rows.get("1")?.state, "not_started");
	});

	it("says when a station isn't on the runner's course", () => {
		const rows = board({
			now: START,
			station: "ELSEWHERE",
			events: [course],
			entrants: [entrant("1")],
		});
		assert.equal(rows.get("1")?.state, "not_on_course");
		assert.deepEqual(rows.get("1")?.kinds, []);
	});

	it("offers only the buttons the course has at this station", () => {
		const rows = board({
			now: START,
			station: "FINISH",
			events: [course],
			entrants: [entrant("1")],
		});
		assert.deepEqual(rows.get("1")?.kinds, ["in"]);
	});
});

describe("stations visited more than once", () => {
	const outAndBack = event([
		split("START", 1, 0, { subSplitBitmap: 2 }),
		split("RIDGE", 2, 15),
		split("TURN", 3, 30),
		split("RIDGE", 4, 45),
		split("FINISH", 5, 60, { subSplitBitmap: 1 }),
	]);

	it("expects the return visit after the outbound one", () => {
		const rows = board({
			now: START + 3 * HOUR,
			station: "RIDGE",
			events: [outAndBack],
			entrants: [entrant("1")],
			punches: [
				punch("1", "RIDGE", "in", START + HOUR),
				punch("1", "RIDGE", "out", START + HOUR + 5 * MINUTE),
				punch("1", "TURN", "in", START + 2 * HOUR),
			],
		});
		const row = rows.get("1");
		assert.equal(row?.state, "expected");
		assert.equal(row?.visit?.split.sequenceOrder, 4);
		assert.equal(row?.visit?.in, undefined);
	});

	it("files a return-trip time under the second visit", () => {
		const rows = board({
			now: START + 4 * HOUR,
			station: "RIDGE",
			events: [outAndBack],
			entrants: [entrant("1")],
			punches: [
				punch("1", "RIDGE", "in", START + HOUR),
				punch("1", "RIDGE", "out", START + HOUR + 5 * MINUTE),
				punch("1", "RIDGE", "in", START + 3 * HOUR),
			],
		});
		const row = rows.get("1");
		assert.equal(row?.state, "in_station");
		assert.equal(row?.visit?.split.sequenceOrder, 4);
		assert.equal(row?.inSince, START + 3 * HOUR);
	});

	it("treats a quick second tap as the same arrival", () => {
		const looped = event(
			[
				split("START", 1, 0, { subSplitBitmap: 2 }),
				split("LAP", 2, 10, { subSplitBitmap: 1 }),
			],
			{
				lapsRequired: 3,
				courseDistanceMeters: 10_000,
			},
		);
		const rows = board({
			now: START + 2 * HOUR,
			station: "LAP",
			events: [looped],
			entrants: [entrant("1")],
			punches: [
				punch("1", "LAP", "in", START + HOUR),
				punch("1", "LAP", "in", START + HOUR + 20_000),
			],
		});
		assert.equal(rows.get("1")?.visit?.lap, 1);
		assert.equal(rows.get("1")?.state, "expected");
	});

	it("counts laps", () => {
		const looped = event(
			[
				split("START", 1, 0, { subSplitBitmap: 2 }),
				split("LAP", 2, 10, { subSplitBitmap: 1 }),
			],
			{
				lapsRequired: 3,
				courseDistanceMeters: 10_000,
			},
		);
		const rows = board({
			now: START + 3 * HOUR,
			station: "LAP",
			events: [looped],
			entrants: [entrant("1")],
			punches: [
				punch("1", "LAP", "in", START + HOUR),
				punch("1", "LAP", "in", START + 2 * HOUR),
			],
		});
		const row = rows.get("1");
		assert.equal(row?.visit?.lap, 2);
		assert.equal(row?.eta?.source, "own_pace");
		assert.equal(row?.eta?.at, START + 3 * HOUR);
	});
});
