import {
	matchPunches,
	occurrencesFor,
	type PunchKind,
} from "../field-ops/eta.ts";
import type { PackSplit } from "../field-ops/field-data.shared.ts";

export interface ScorablePunch {
	id: string;
	timingPointCode: string;
	subSplitKind: PunchKind;
	recordedTimeUtc: Date;
}

export interface ScoredSplitDraft {
	courseSplitId: string;
	lap: number;
	subSplitKind: PunchKind;
	absoluteTimeUtc: Date;
	elapsedSeconds: number;
	dwellSeconds: number | null;
	segmentPaceSecondsPerKm: number | null;
	dataStatus: "valid" | "bad";
	governingRawEventId: string;
}

const KIND_ORDER: PunchKind[] = ["in", "point", "out"];

/**
 * Turns one entrant's valid punches into scored splits. A station the course
 * visits more than once (an out-and-back, or every lap) is matched visit by
 * visit, the same way the field app places punches, so each pass scores
 * against its own split.
 */
export function scorePunches(input: {
	splits: PackSplit[];
	lapsRequired: number;
	courseDistanceMeters: number;
	startTime: Date;
	punches: ScorablePunch[];
}): ScoredSplitDraft[] {
	const occurrences = occurrencesFor(input);
	const { visits } = matchPunches(
		occurrences,
		input.punches.map((p) => ({
			id: p.id,
			competitorNumber: "",
			timingPointCode: p.timingPointCode,
			subSplitKind: p.subSplitKind,
			recordedTimeUtc: p.recordedTimeUtc.toISOString(),
			status: "matched",
		})),
	);

	const governing = [...visits.values()]
		.flatMap((visit) =>
			KIND_ORDER.flatMap((kind) => {
				const stamp = visit[kind];
				return stamp
					? [{ visit, kind, stamp, occurrence: occurrences[visit.occurrence] }]
					: [];
			}),
		)
		.sort(
			(a, b) =>
				a.stamp.at - b.stamp.at ||
				a.occurrence.index - b.occurrence.index ||
				KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind),
		);

	const start = input.startTime.getTime();
	let lastDistance = 0;
	let lastElapsed = 0;
	return governing.map(({ visit, kind, stamp, occurrence }) => {
		const elapsedSeconds = (stamp.at - start) / 1000;
		const dwellSeconds =
			kind === "out" && visit.in
				? Math.max(0, Math.round((stamp.at - visit.in.at) / 1000))
				: null;

		let segmentPaceSecondsPerKm: number | null = null;
		if (occurrence.distance > lastDistance && elapsedSeconds > lastElapsed) {
			segmentPaceSecondsPerKm =
				(elapsedSeconds - lastElapsed) /
				((occurrence.distance - lastDistance) / 1000);
		}
		lastDistance = occurrence.distance;
		lastElapsed = elapsedSeconds;

		return {
			courseSplitId: visit.split.id,
			lap: visit.lap + 1,
			subSplitKind: kind,
			absoluteTimeUtc: new Date(stamp.at),
			elapsedSeconds,
			dwellSeconds,
			segmentPaceSecondsPerKm,
			dataStatus: elapsedSeconds < 0 ? "bad" : "valid",
			governingRawEventId: stamp.punchId,
		};
	});
}
