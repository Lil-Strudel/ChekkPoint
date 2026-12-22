import * as z from "zod";
import {
	recordStationSplitInput,
	reportRunnerDropInput,
} from "./field-ops.shared";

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
