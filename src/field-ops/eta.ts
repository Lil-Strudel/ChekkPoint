import type { PackEntrant, PackEvent, PackSplit } from "./field-data.shared";

const SUB_SPLIT_IN = 1;
const SUB_SPLIT_OUT = 2;
const MINUTE = 60_000;
// Past the far edge of the ETA band by this much, a runner counts as overdue.
const OVERDUE_GRACE_MS = 5 * MINUTE;
const MIN_BAND_MS = 3 * MINUTE;
// A second tap this soon after the first is the same arrival, not a new lap.
const REPEAT_WINDOW_MS = 2 * MINUTE;

export type PunchKind = "in" | "out" | "point";

export interface BoardPunch {
	id: string;
	competitorNumber: string;
	timingPointCode: string;
	subSplitKind: PunchKind;
	recordedTimeUtc: string;
	status: string;
}

export interface BoardEntrantState {
	id: string;
	status: string;
	actualStartTime: string | null;
	scheduledStartTime: string | null;
}

export type RunnerState =
	| "in_station"
	| "expected"
	| "not_started"
	| "departed"
	| "dropped"
	| "not_on_course";

/** Where each ETA came from, most trustworthy first. */
export type EtaSource =
	| "relative_pace"
	| "own_pace"
	| "field_split"
	| "projection"
	| "field_pace"
	| "cutoff";

export interface Eta {
	at: number;
	low: number;
	high: number;
	source: EtaSource;
}

export interface Visit {
	occurrence: number;
	split: PackSplit;
	lap: number;
	in?: Stamp;
	out?: Stamp;
	point?: Stamp;
}

export interface Stamp {
	punchId: string;
	at: number;
}

export interface RunnerRow {
	entrant: PackEntrant;
	bib: string;
	status: string;
	state: RunnerState;
	startAt: number | null;
	/** This station's visit the buttons act on: current, next, or last. */
	visit: Visit | null;
	/** Kinds the buttons offer for that visit, from the course config. */
	kinds: PunchKind[];
	lastSeen: { splitName: string; lap: number; at: number } | null;
	eta: Eta | null;
	overdueMs: number | null;
	cutoffAt: number | null;
	inSince: number | null;
	/** The runner went past this station with no time recorded here. */
	missedHere: boolean;
	lastRecordedHereAt: number | null;
}

export interface Occurrence {
	index: number;
	lap: number;
	split: PackSplit;
	distance: number;
}

interface Matched {
	visits: Map<number, Visit>;
	position: number;
}

const DROPPED = new Set(["dnf", "retired", "dns", "dq", "otl"]);
const IGNORED_PUNCHES = new Set([
	"rejected_invalid",
	"duplicate_subordinate",
	"pending_review",
]);

export function kindsForSplit(split: PackSplit): PunchKind[] {
	const kinds: PunchKind[] = [];
	if (split.subSplitBitmap & SUB_SPLIT_IN) kinds.push("in");
	if (split.subSplitBitmap & SUB_SPLIT_OUT) kinds.push("out");
	return kinds.length > 0 ? kinds : ["in"];
}

export function occurrencesFor(
	event: Pick<PackEvent, "splits" | "lapsRequired" | "courseDistanceMeters">,
): Occurrence[] {
	const splits = [...event.splits].sort(
		(a, b) => a.sequenceOrder - b.sequenceOrder,
	);
	const laps = Math.max(1, event.lapsRequired);
	const result: Occurrence[] = [];
	for (let lap = 0; lap < laps; lap++) {
		for (const split of splits) {
			result.push({
				index: result.length,
				lap,
				split,
				distance:
					lap * event.courseDistanceMeters + split.distanceFromStartMeters,
			});
		}
	}
	return result;
}

/**
 * Assigns punches, in time order, to the course's split visits. A station
 * visited more than once (out-and-back, laps) gets the next unfilled visit.
 */
export function matchPunches(
	occurrences: Occurrence[],
	punches: BoardPunch[],
): Matched {
	const visits = new Map<number, Visit>();
	let position = -1;
	const sorted = [...punches].sort(
		(a, b) => Date.parse(a.recordedTimeUtc) - Date.parse(b.recordedTimeUtc),
	);
	const code = (o: Occurrence) => o.split.timingPointCode.toUpperCase();
	const visitAt = (o: Occurrence) => {
		let visit = visits.get(o.index);
		if (!visit) {
			visit = { occurrence: o.index, split: o.split, lap: o.lap };
			visits.set(o.index, visit);
		}
		return visit;
	};
	for (const punch of sorted) {
		const punchCode = punch.timingPointCode.toUpperCase();
		const kind = punch.subSplitKind;
		const stamp = { punchId: punch.id, at: Date.parse(punch.recordedTimeUtc) };
		const current = position >= 0 ? occurrences[position] : undefined;
		if (current && code(current) === punchCode) {
			const visit = visitAt(current);
			const existing = visit[kind];
			if (!existing) {
				visit[kind] = stamp;
				continue;
			}
			const stillThere =
				kindsForSplit(current.split).includes("out") && !visit.out;
			if (
				kind === "out" ||
				stillThere ||
				stamp.at - existing.at < REPEAT_WINDOW_MS
			) {
				continue;
			}
		}
		const ahead = occurrences.find(
			(o) => o.index > position && code(o) === punchCode,
		);
		if (ahead) {
			visitAt(ahead)[kind] = stamp;
			position = ahead.index;
			continue;
		}
		// A late transcription for an earlier visit fills it without moving on.
		const earlier = [...occurrences]
			.reverse()
			.find(
				(o) =>
					o.index < position &&
					code(o) === punchCode &&
					!visits.get(o.index)?.[kind],
			);
		if (earlier) visitAt(earlier)[kind] = stamp;
	}
	return { visits, position };
}

function arriveAt(visit: Visit | undefined) {
	return visit?.in?.at ?? visit?.point?.at ?? visit?.out?.at;
}

function departAt(visit: Visit | undefined) {
	return visit?.out?.at ?? visit?.point?.at ?? visit?.in?.at;
}

function median(values: number[]) {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const BAND: Record<EtaSource, number> = {
	relative_pace: 0.1,
	own_pace: 0.2,
	field_split: 0.15,
	projection: 0.25,
	field_pace: 0.3,
	cutoff: 0.5,
};

function band(source: EtaSource, from: number, at: number): Eta {
	const spread = Math.max(MIN_BAND_MS, (at - from) * BAND[source]);
	return { at, low: at - spread, high: at + spread, source };
}

interface EventModel {
	event: PackEvent;
	occurrences: Occurrence[];
	runners: Array<{ startAt: number | null; matched: Matched }>;
}

function startFor(state: BoardEntrantState | undefined, event: PackEvent) {
	const iso =
		state?.actualStartTime ??
		state?.scheduledStartTime ??
		event.actualStart ??
		event.scheduledStart;
	return iso ? Date.parse(iso) : null;
}

/** Median time other runners took from one visit to another. */
function fieldSegment(model: EventModel, from: number, to: number) {
	const durations: number[] = [];
	for (const runner of model.runners) {
		const start =
			from < 0 ? runner.startAt : departAt(runner.matched.visits.get(from));
		const end = arriveAt(runner.matched.visits.get(to));
		if (start != null && end != null && end > start)
			durations.push(end - start);
	}
	return median(durations);
}

/** Median elapsed time per meter across the field, to each runner's last visit. */
function fieldPace(model: EventModel) {
	const paces: number[] = [];
	for (const runner of model.runners) {
		const last = runner.matched.visits.get(runner.matched.position);
		const at = arriveAt(last);
		const distance = model.occurrences[runner.matched.position]?.distance ?? 0;
		if (
			runner.startAt != null &&
			at != null &&
			distance > 0 &&
			at > runner.startAt
		) {
			paces.push((at - runner.startAt) / distance);
		}
	}
	return median(paces);
}

function predict(
	model: EventModel,
	runner: { startAt: number | null; matched: Matched },
	entrant: PackEntrant,
	target: Occurrence,
	cache: Map<string, number | null>,
): Eta | null {
	const { startAt, matched } = runner;
	const lastOccurrence = model.occurrences[matched.position];
	const lastVisit = matched.visits.get(matched.position);
	const lastAt = departAt(lastVisit);
	const remaining = target.distance - (lastOccurrence?.distance ?? 0);
	const memo = (key: string, compute: () => number | null) => {
		if (!cache.has(key)) cache.set(key, compute());
		return cache.get(key) ?? null;
	};

	if (lastOccurrence && lastAt != null && startAt != null && lastAt > startAt) {
		const segment = memo(
			`${model.event.id}:${lastOccurrence.index}:${target.index}`,
			() => fieldSegment(model, lastOccurrence.index, target.index),
		);
		const fieldToHere = memo(
			`${model.event.id}:-1:${lastOccurrence.index}`,
			() => fieldSegment(model, -1, lastOccurrence.index),
		);
		const ownToHere = (arriveAt(lastVisit) ?? lastAt) - startAt;
		if (segment != null && fieldToHere) {
			const ratio = Math.min(2, Math.max(0.5, ownToHere / fieldToHere));
			return band("relative_pace", lastAt, lastAt + segment * ratio);
		}
		if (lastOccurrence.distance > 0 && remaining > 0) {
			const pace = ownToHere / lastOccurrence.distance;
			return band("own_pace", lastAt, lastAt + pace * remaining);
		}
	}
	if (startAt == null) return null;
	if (!lastOccurrence) {
		const fromStart = memo(`${model.event.id}:-1:${target.index}`, () =>
			fieldSegment(model, -1, target.index),
		);
		if (fromStart != null) {
			return band("field_split", startAt, startAt + fromStart);
		}
	}
	const projected =
		target.lap === 0 ? entrant.projectedArrivals[target.split.id] : undefined;
	if (projected) return band("projection", startAt, Date.parse(projected));
	const pace = memo(`${model.event.id}:pace`, () => fieldPace(model));
	if (pace != null && target.distance > 0) {
		return band("field_pace", startAt, startAt + pace * target.distance);
	}
	if (target.split.cutoffDurationSeconds && target.lap === 0) {
		// Most finishers come through well inside the cutoff; three quarters is a rough middle.
		const guess = startAt + target.split.cutoffDurationSeconds * 1000 * 0.75;
		return band("cutoff", startAt, guess);
	}
	return null;
}

export interface BoardInput {
	now: number;
	stationCode: string;
	events: PackEvent[];
	entrants: PackEntrant[];
	states: ReadonlyMap<string, BoardEntrantState>;
	punches: BoardPunch[];
}

/** Everything the entry list shows for each runner at one station. */
export function buildRunnerBoard(input: BoardInput): RunnerRow[] {
	const stationCode = input.stationCode.toUpperCase();
	const punchesByBib = new Map<string, BoardPunch[]>();
	for (const punch of input.punches) {
		if (IGNORED_PUNCHES.has(punch.status)) continue;
		const list = punchesByBib.get(punch.competitorNumber) ?? [];
		list.push(punch);
		punchesByBib.set(punch.competitorNumber, list);
	}

	const models = new Map<string, EventModel>();
	const runnerOf = new Map<
		string,
		{ startAt: number | null; matched: Matched }
	>();
	for (const event of input.events) {
		models.set(event.id, {
			event,
			occurrences: occurrencesFor(event),
			runners: [],
		});
	}
	for (const entrant of input.entrants) {
		const model = models.get(entrant.eventId);
		if (!model) continue;
		const runner = {
			startAt: startFor(input.states.get(entrant.id), model.event),
			matched: matchPunches(
				model.occurrences,
				punchesByBib.get(entrant.bib) ?? [],
			),
		};
		model.runners.push(runner);
		runnerOf.set(entrant.id, runner);
	}

	const cache = new Map<string, number | null>();
	const rows: RunnerRow[] = [];
	for (const entrant of input.entrants) {
		const model = models.get(entrant.eventId);
		const runner = runnerOf.get(entrant.id);
		if (!model || !runner) continue;
		rows.push(rowFor(input, stationCode, model, runner, entrant, cache));
	}
	return rows;
}

function rowFor(
	input: BoardInput,
	stationCode: string,
	model: EventModel,
	runner: { startAt: number | null; matched: Matched },
	entrant: PackEntrant,
	cache: Map<string, number | null>,
): RunnerRow {
	const state = input.states.get(entrant.id);
	const status = state?.status ?? "registered";
	const { matched, startAt } = runner;
	const here = model.occurrences.filter(
		(o) => o.split.timingPointCode.toUpperCase() === stationCode,
	);
	const lastVisit = matched.visits.get(matched.position);
	const lastOccurrence = model.occurrences[matched.position];
	const lastSeenAt = departAt(lastVisit);
	const recordedHere = here
		.map((o) => matched.visits.get(o.index))
		.flatMap((v) => (v ? [v.in?.at, v.out?.at, v.point?.at] : []))
		.filter((at): at is number => at != null);

	const base = {
		entrant,
		bib: entrant.bib,
		status,
		startAt,
		lastSeen:
			lastOccurrence && lastSeenAt != null
				? {
						splitName: lastOccurrence.split.name,
						lap: lastOccurrence.lap,
						at: lastSeenAt,
					}
				: null,
		lastRecordedHereAt:
			recordedHere.length > 0 ? Math.max(...recordedHere) : null,
		eta: null,
		overdueMs: null,
		cutoffAt: null,
		inSince: null,
		missedHere: false,
	};
	const visitFor = (o: Occurrence): Visit =>
		matched.visits.get(o.index) ?? {
			occurrence: o.index,
			split: o.split,
			lap: o.lap,
		};
	const cutoffFor = (o: Occurrence) =>
		o.split.cutoffDurationSeconds && startAt != null && o.lap === 0
			? startAt + o.split.cutoffDurationSeconds * 1000
			: null;

	if (here.length === 0) {
		return { ...base, state: "not_on_course", visit: null, kinds: [] };
	}

	const current =
		lastOccurrence && here.includes(lastOccurrence) ? lastOccurrence : null;
	if (current && !DROPPED.has(status)) {
		const visit = visitFor(current);
		const kinds = kindsForSplit(current.split);
		const awaitingOut =
			kinds.includes("out") && !visit.out && Boolean(visit.in);
		if (awaitingOut) {
			return {
				...base,
				state: "in_station",
				visit,
				kinds,
				inSince: visit.in?.at ?? null,
				cutoffAt: cutoffFor(current),
			};
		}
	}

	const next = here.find((o) => o.index > matched.position);
	const previous = [...here].reverse().find((o) => o.index <= matched.position);

	if (DROPPED.has(status) || status === "finished" || !next) {
		const shown = previous ?? here[here.length - 1];
		const visit = visitFor(shown);
		const reached = previous !== undefined;
		return {
			...base,
			state: DROPPED.has(status) ? "dropped" : "departed",
			visit,
			kinds: kindsForSplit(shown.split),
			missedHere: reached && !arriveAt(matched.visits.get(shown.index)),
		};
	}

	const eta = predict(model, runner, entrant, next, cache);
	const notStarted =
		matched.position < 0 && startAt != null && startAt > input.now;
	const overdueMs =
		eta && !notStarted && input.now > eta.high + OVERDUE_GRACE_MS
			? input.now - eta.at
			: null;
	return {
		...base,
		state: notStarted ? "not_started" : "expected",
		visit: visitFor(next),
		kinds: kindsForSplit(next.split),
		eta,
		overdueMs,
		cutoffAt: cutoffFor(next),
	};
}
