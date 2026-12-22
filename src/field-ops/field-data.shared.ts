import * as z from "zod";
import { isoInstant } from "../lib/time-schemas.ts";
import {
	recordStationSplitInput,
	reportRunnerDropInput,
	subSplitKindSchema,
} from "./field-ops.shared.ts";

/** Marks a write the server will never accept, so the device stops retrying it. */
export const FIELD_REJECTED_PREFIX = "Rejected: ";

export const eventPackInput = z.object({ eventGroupId: z.uuid() });

export const fieldPunchInput = recordStationSplitInput.extend({
	clientPunchId: z.uuid(),
});
export type FieldPunchInput = z.infer<typeof fieldPunchInput>;

export const voidPunchInput = z.object({
	eventGroupId: z.uuid(),
	punchId: z.uuid(),
	reason: z.string().trim().min(1).max(200),
	sourceOperator: z.string().trim().max(100).optional(),
});
export type VoidPunchInput = z.infer<typeof voidPunchInput>;

export const fieldDropInput = reportRunnerDropInput;

export interface PackSplit {
	id: string;
	timingPointId: string;
	timingPointCode: string;
	name: string;
	sequenceOrder: number;
	distanceFromStartMeters: number;
	subSplitBitmap: number;
	cutoffDurationSeconds: number | null;
}

export interface PackEvent {
	id: string;
	name: string;
	courseId: string;
	lapsRequired: number;
	scheduledStart: string;
	actualStart: string | null;
	courseDistanceMeters: number;
	splits: PackSplit[];
}

export interface PackEntrant {
	id: string;
	eventId: string;
	bib: string;
	firstName: string;
	lastName: string;
	gender: string | null;
	division: string;
	/** Historical projection per course split id, as ISO times. */
	projectedArrivals: Record<string, string>;
}

/**
 * Everything the field app needs that changes rarely during a race. Live data
 * (punches, entrant status) comes through Electric instead.
 */
export interface EventPack {
	fetchedAt: string;
	eventGroup: {
		id: string;
		name: string;
		timeZone: string;
		discipline: string;
	};
	stations: Array<{ id: string; code: string; name: string }>;
	events: PackEvent[];
	entrants: PackEntrant[];
	staff: Array<{ personId: string; name: string }>;
}

export const logbookEntry = z.object({
	id: z.uuid(),
	stationCode: z.string().trim().min(1).max(40),
	competitorNumber: z.string().trim().min(1).max(20),
	subSplitKind: subSplitKindSchema,
	recordedTimeUtc: isoInstant,
	operator: z.string().trim().min(1).max(100),
});
export type LogbookEntry = z.infer<typeof logbookEntry>;

export const uploadLogbookInput = z.object({
	eventGroupId: z.uuid(),
	entries: z.array(logbookEntry).min(1).max(500),
});

export const reviewLogbookInput = z.object({
	rawEventId: z.uuid(),
	decision: z.enum(["accept", "reject"]),
});

const normalize = (text: string) =>
	text.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** A volunteer types the station from memory; use the real code when only one fits. */
export function resolveTypedStation(
	typed: string,
	stations: Array<{ code: string; name: string }>,
) {
	const wanted = normalize(typed);
	if (!wanted) return null;
	const exact = stations.find((s) => normalize(s.code) === wanted);
	if (exact) return exact.code;
	const candidates = stations.filter(
		(s) =>
			normalize(s.code).includes(wanted) || normalize(s.name).includes(wanted),
	);
	return candidates.length === 1 ? candidates[0].code : null;
}
