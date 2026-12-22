import "@tanstack/solid-start/server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { loadSplitsByCode, rebuildEntrantSplits } from "../audit/audit.server";
import { canRecordAt } from "../auth/event-group-permissions";
import { ForbiddenError } from "../auth/permissions.server";
import { db } from "../db";
import {
	courseSplits,
	courses,
	entrantHistoricalProjections,
	entrants,
	eventGroupStaff,
	eventGroups,
	events,
	people,
	rawTimingEvents,
	timingPoints,
} from "../db/schema";
import {
	type EventPack,
	FIELD_REJECTED_PREFIX,
	type LogbookEntry,
	resolveTypedStation,
	type VoidPunchInput,
} from "./field-data.shared";
import {
	type FieldActor,
	getActorAccess,
	listEventGroupStations,
} from "./field-device.server";

/** A write that can't succeed however often it is retried. */
export class FieldRejection extends Error {}

const PERMANENT_MESSAGES = new Set([
	"Event group not found",
	"Entrant not found",
]);

/** Tells the device which failures are permanent; everything else it retries. */
export async function markRejections<T>(write: () => Promise<T>) {
	try {
		return await write();
	} catch (err) {
		if (
			err instanceof ForbiddenError ||
			err instanceof FieldRejection ||
			(err instanceof Error && PERMANENT_MESSAGES.has(err.message))
		) {
			throw new Error(`${FIELD_REJECTED_PREFIX}${err.message}`);
		}
		throw err;
	}
}

async function requireAccess(actor: FieldActor, eventGroupId: string) {
	const access = await getActorAccess(actor, eventGroupId);
	if (!access) {
		throw new ForbiddenError("This device can't record at this event");
	}
	return access;
}

export async function getEventPack(
	actor: FieldActor,
	eventGroupId: string,
): Promise<EventPack> {
	await requireAccess(actor, eventGroupId);
	const [group] = await db
		.select({
			id: eventGroups.id,
			name: eventGroups.name,
			timeZone: eventGroups.timeZone,
			discipline: eventGroups.discipline,
		})
		.from(eventGroups)
		.where(eq(eventGroups.id, eventGroupId));
	if (!group) throw new Error("Event group not found");

	const eventRows = await db
		.select({
			id: events.id,
			name: events.name,
			courseId: events.courseId,
			lapsRequired: events.lapsRequired,
			scheduledStart: events.scheduledStart,
			actualStart: events.actualStart,
			courseDistanceMeters: courses.distanceMeters,
		})
		.from(events)
		.innerJoin(courses, eq(courses.id, events.courseId))
		.where(eq(events.eventGroupId, eventGroupId))
		.orderBy(asc(events.scheduledStart));

	const courseIds = [...new Set(eventRows.map((e) => e.courseId))];
	const splitRows =
		courseIds.length > 0
			? await db
					.select({
						id: courseSplits.id,
						courseId: courseSplits.courseId,
						timingPointId: courseSplits.timingPointId,
						timingPointCode: timingPoints.code,
						name: courseSplits.name,
						sequenceOrder: courseSplits.sequenceOrder,
						distanceFromStartMeters: courseSplits.distanceFromStartMeters,
						subSplitBitmap: courseSplits.subSplitBitmap,
						cutoffDurationSeconds: courseSplits.cutoffDurationSeconds,
					})
					.from(courseSplits)
					.innerJoin(
						timingPoints,
						eq(timingPoints.id, courseSplits.timingPointId),
					)
					.where(inArray(courseSplits.courseId, courseIds))
					.orderBy(asc(courseSplits.sequenceOrder))
			: [];

	const eventIds = eventRows.map((e) => e.id);
	const entrantRows =
		eventIds.length > 0
			? await db
					.select({
						id: entrants.id,
						eventId: entrants.eventId,
						bib: entrants.competitorNumber,
						division: entrants.division,
						firstName: people.firstName,
						lastName: people.lastName,
						gender: people.gender,
						projectedArrivalTimes:
							entrantHistoricalProjections.projectedArrivalTimes,
					})
					.from(entrants)
					.innerJoin(people, eq(people.id, entrants.personId))
					.leftJoin(
						entrantHistoricalProjections,
						eq(entrantHistoricalProjections.entrantId, entrants.id),
					)
					.where(inArray(entrants.eventId, eventIds))
			: [];

	const staffRows = await db
		.select({
			personId: people.id,
			firstName: people.firstName,
			lastName: people.lastName,
		})
		.from(eventGroupStaff)
		.innerJoin(people, eq(people.id, eventGroupStaff.personId))
		.where(eq(eventGroupStaff.eventGroupId, eventGroupId))
		.orderBy(asc(people.firstName));

	return {
		fetchedAt: new Date().toISOString(),
		eventGroup: group,
		stations: await listEventGroupStations(eventGroupId),
		events: eventRows.map((event) => ({
			...event,
			scheduledStart: event.scheduledStart.toISOString(),
			actualStart: event.actualStart?.toISOString() ?? null,
			splits: splitRows
				.filter((split) => split.courseId === event.courseId)
				.map(({ courseId: _courseId, ...split }) => split),
		})),
		entrants: entrantRows.map(({ projectedArrivalTimes, ...entrant }) => ({
			...entrant,
			projectedArrivals: Object.fromEntries(
				Object.entries(projectedArrivalTimes ?? {}).map(
					([splitId, projection]) => [splitId, projection.projectedTimeUtc],
				),
			),
		})),
		staff: staffRows.map((row) => ({
			personId: row.personId,
			name: `${row.firstName} ${row.lastName}`.trim(),
		})),
	};
}

/**
 * Voids a punch recorded in the field and re-derives the runner's splits. The
 * raw ledger keeps the row, marked rejected, with who voided it and why.
 */
export async function voidFieldPunch(actor: FieldActor, input: VoidPunchInput) {
	const access = await requireAccess(actor, input.eventGroupId);
	const [punch] = await db
		.select()
		.from(rawTimingEvents)
		.where(
			and(
				eq(rawTimingEvents.id, input.punchId),
				eq(rawTimingEvents.eventGroupId, input.eventGroupId),
			),
		);
	if (!punch) throw new FieldRejection("That time isn't on the server");

	const [tp] = await db
		.select({ id: timingPoints.id })
		.from(timingPoints)
		.innerJoin(
			eventGroups,
			eq(eventGroups.organizationId, timingPoints.organizationId),
		)
		.where(
			and(
				eq(eventGroups.id, input.eventGroupId),
				eq(timingPoints.code, punch.timingPointCode),
			),
		);
	if (!tp || !canRecordAt(access, tp.id)) {
		throw new ForbiddenError("You can only fix times at your own station");
	}
	const sameDevice =
		actor.kind === "grant" && punch.sourceDeviceId === actor.grant.id;
	const samePerson =
		actor.personId !== null && punch.recordedByPersonId === actor.personId;
	const lead =
		access.staffRoles.includes("checkpoint_captain") ||
		access.staffRoles.includes("official") ||
		access.orgRoles.length > 0;
	if (!sameDevice && !samePerson && !lead) {
		throw new ForbiddenError(
			"Only the person or device that recorded this time, or a captain, can fix it",
		);
	}

	const voidedBy =
		input.sourceOperator ??
		(actor.kind === "grant" ? actor.grant.label : "staff");
	const note = `Voided in the field by ${voidedBy}: ${input.reason}`;

	return db.transaction(async (tx) => {
		if (punch.status !== "rejected_invalid") {
			await tx
				.update(rawTimingEvents)
				.set({ status: "rejected_invalid", auditNote: note })
				.where(eq(rawTimingEvents.id, punch.id));
		}
		const [row] = await tx
			.select({ entrant: entrants, event: events })
			.from(entrants)
			.innerJoin(events, eq(events.id, entrants.eventId))
			.where(
				and(
					eq(events.eventGroupId, input.eventGroupId),
					eq(entrants.competitorNumber, punch.competitorNumber),
				),
			);
		if (row) {
			await rebuildEntrantSplits(tx, {
				eventRow: row.event,
				entrant: row.entrant,
				splitByCode: await loadSplitsByCode(row.event.courseId),
				personId:
					actor.personId ??
					(actor.kind === "grant" ? actor.grant.createdByPersonId : null),
				changeReason: note,
			});
		}
		const result = await tx.execute<{ txid: string }>(
			sql`select pg_current_xact_id()::xid::text as txid`,
		);
		return { txid: Number(result.rows[0].txid) };
	});
}

/** The event's entrant ids for shape scoping; Electric shapes can't join. */
export async function fieldShapeScope(actor: FieldActor, eventGroupId: string) {
	await requireAccess(actor, eventGroupId);
	const rows = await db
		.select({ id: events.id })
		.from(events)
		.where(eq(events.eventGroupId, eventGroupId));
	return rows.map((row) => row.id);
}

/**
 * Takes times from an offline logbook, recorded before this device had any
 * access. They wait as pending_review for an official, so an unverified
 * device can never change results on its own.
 */
export async function uploadLogbook(
	actor: FieldActor,
	input: { eventGroupId: string; entries: LogbookEntry[] },
) {
	await requireAccess(actor, input.eventGroupId);
	const stations = await listEventGroupStations(input.eventGroupId);
	const uploadedBy =
		actor.kind === "grant"
			? `device ${actor.grant.label}`
			: "a signed-in volunteer";
	const inserted = await db
		.insert(rawTimingEvents)
		.values(
			input.entries.map((entry) => ({
				eventGroupId: input.eventGroupId,
				competitorNumber: entry.competitorNumber,
				timingPointCode:
					resolveTypedStation(entry.stationCode, stations) ??
					entry.stationCode.toUpperCase(),
				subSplitKind: entry.subSplitKind,
				recordedTimeUtc: new Date(entry.recordedTimeUtc),
				source: "mobile_offline_app" as const,
				sourceDeviceId: actor.kind === "grant" ? actor.grant.id : null,
				recordedByPersonId: null,
				sourceOperator: entry.operator,
				clientPunchId: entry.id,
				rawPayload: {
					unverifiedLogbook: true,
					uploadedBy,
					typedStation: entry.stationCode,
				},
				status: "pending_review" as const,
				auditNote: `Offline logbook kept by ${entry.operator}; needs review`,
			})),
		)
		.onConflictDoNothing({
			target: [rawTimingEvents.eventGroupId, rawTimingEvents.clientPunchId],
		})
		.returning({ id: rawTimingEvents.id });
	return { received: input.entries.length, added: inserted.length };
}
