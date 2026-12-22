import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RunnerRow, RunnerState } from "../eta.ts";
import { DEFAULT_FILTERS, filterRunners, sortRunners } from "../runner-list.ts";

function row(
	bib: string,
	state: RunnerState,
	extra: Partial<RunnerRow> = {},
	entrant: Partial<RunnerRow["entrant"]> = {},
): RunnerRow {
	return {
		entrant: {
			id: bib,
			eventId: "100k",
			bib,
			firstName: "Runner",
			lastName: bib,
			gender: "F",
			division: "Open",
			projectedArrivals: {},
			...entrant,
		},
		bib,
		status: "in_progress",
		state,
		startAt: 0,
		visit: null,
		kinds: ["in", "out"],
		lastSeen: null,
		eta: null,
		overdueMs: null,
		cutoffAt: null,
		inSince: null,
		missedHere: false,
		lastRecordedHereAt: null,
		...extra,
	};
}

const eta = (at: number) => ({
	at,
	low: at,
	high: at,
	source: "own_pace" as const,
});
const bibs = (rows: RunnerRow[]) => rows.map((r) => r.bib);

describe("runner list sorting", () => {
	const rows = [
		row("7", "expected", { eta: eta(300) }),
		row("3", "expected", { eta: eta(100) }),
		row("12", "in_station", { inSince: 50 }),
		row("4", "departed"),
		row("9", "expected"),
		row("1", "dropped"),
		row("20", "not_started"),
		row("5", "in_station", { inSince: 80, cutoffAt: 40 }),
	];

	it("puts runners in the station first, then by ETA, and the rest aside", () => {
		const sorted = sortRunners(rows, "next", 0);
		assert.deepEqual(bibs(sorted.primary), ["5", "12", "3", "7", "9"]);
		assert.deepEqual(bibs(sorted.later), ["20", "1", "4"]);
	});

	it("sorts bibs as numbers", () => {
		assert.deepEqual(bibs(sortRunners(rows, "bib", 0).primary), [
			"1",
			"3",
			"4",
			"5",
			"7",
			"9",
			"12",
			"20",
		]);
	});

	it("lists the most overdue first", () => {
		const overdue = [
			row("1", "expected", { overdueMs: 60 }),
			row("2", "expected", { overdueMs: 600 }),
			row("3", "expected"),
		];
		assert.deepEqual(bibs(sortRunners(overdue, "overdue", 0).primary), [
			"2",
			"1",
			"3",
		]);
	});

	it("ranks by time left before the cutoff, ignoring runners already gone", () => {
		const cutoff = [
			row("1", "in_station", { cutoffAt: 900 }),
			row("2", "expected", { cutoffAt: 500 }),
			row("3", "departed", { cutoffAt: 100 }),
		];
		assert.deepEqual(bibs(sortRunners(cutoff, "cutoff", 0).primary), [
			"2",
			"1",
			"3",
		]);
	});

	it("shows the latest recorded here first", () => {
		const recent = [
			row("1", "departed", { lastRecordedHereAt: 10 }),
			row("2", "departed", { lastRecordedHereAt: 30 }),
			row("3", "expected"),
		];
		assert.deepEqual(bibs(sortRunners(recent, "recent", 0).primary), [
			"2",
			"1",
			"3",
		]);
	});
});

describe("runner list filters", () => {
	const rows = [
		row(
			"101",
			"expected",
			{},
			{ firstName: "Ana", lastName: "Silva", gender: "F" },
		),
		row(
			"102",
			"in_station",
			{},
			{ firstName: "Ben", lastName: "Okafor", gender: "M", eventId: "50k" },
		),
		row(
			"210",
			"departed",
			{},
			{ firstName: "Cleo", lastName: "Anand", gender: "F" },
		),
		row("300", "not_on_course"),
	];

	it("matches a bib prefix or part of a name", () => {
		assert.deepEqual(
			bibs(filterRunners(rows, { ...DEFAULT_FILTERS, search: "10" })),
			["101", "102"],
		);
		assert.deepEqual(
			bibs(filterRunners(rows, { ...DEFAULT_FILTERS, search: "ana" })),
			["101", "210"],
		);
	});

	it("hides runners whose course skips this station unless looked up", () => {
		assert.ok(!bibs(filterRunners(rows, DEFAULT_FILTERS)).includes("300"));
		assert.deepEqual(
			bibs(filterRunners(rows, { ...DEFAULT_FILTERS, search: "300" })),
			["300"],
		);
	});

	it("filters by status, race, gender and bib range together", () => {
		assert.deepEqual(
			bibs(filterRunners(rows, { ...DEFAULT_FILTERS, status: "in_station" })),
			["102"],
		);
		assert.deepEqual(
			bibs(filterRunners(rows, { ...DEFAULT_FILTERS, eventId: "50k" })),
			["102"],
		);
		assert.deepEqual(
			bibs(filterRunners(rows, { ...DEFAULT_FILTERS, gender: "F" })),
			["101", "210"],
		);
		assert.deepEqual(
			bibs(
				filterRunners(rows, { ...DEFAULT_FILTERS, bibFrom: 100, bibTo: 199 }),
			),
			["101", "102"],
		);
	});
});

describe("runner status line", () => {
	const clock = (at: number) => new Date(at).toISOString().slice(11, 16);

	it("gives a tight ETA with its band and a loose one as 'about'", async () => {
		const { describeRunner } = await import("../field-display.ts");
		const tight = row("1", "expected", {
			eta: {
				at: 3_600_000,
				low: 3_000_000,
				high: 4_200_000,
				source: "own_pace",
			},
		});
		const loose = row("2", "expected", {
			eta: { at: 3_600_000, low: 0, high: 30_000_000, source: "projection" },
		});
		assert.equal(describeRunner(tight, 0, clock).text, "ETA 01:00 ±10 min");
		assert.equal(describeRunner(loose, 0, clock).text, "ETA about 01:00");
	});

	it("flags runners in the station close to the cutoff", async () => {
		const { describeRunner } = await import("../field-display.ts");
		const line = describeRunner(
			row("1", "in_station", { inSince: 0, cutoffAt: 10 * 60_000 }),
			60_000,
			clock,
		);
		assert.equal(line.tone, "alert");
		assert.match(line.text, /cutoff 00:10/);
	});
});
