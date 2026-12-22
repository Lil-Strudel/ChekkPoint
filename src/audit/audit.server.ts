import "@tanstack/solid-start/server-only";
import { notFound } from "@tanstack/solid-router";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type * as z from "zod";
import type { EventGroupAccess } from "../auth/event-group-permissions";
import { ensurePersonForUser } from "../auth/people.server";
import {
	ForbiddenError,
	getEventGroupAccess,
} from "../auth/permissions.server";
import type { Viewer } from "../auth/session.server";
import { db } from "../db";
import {
	courseSplits,
	courses,
	entrantHistoricalProjections,
	entrants,
	eventGroups,
	events,
	type JsonObject,
	organizations,
	people,
	personHistoricalSummaries,
	personRaceHistory,
	rawTimingEvents,
	scoredSplitTimes,
	splitTimeAudits,
	timeAllowances,
	timingPoints,
} from "../db/schema";
import type { reviewLogbookInput } from "../field-ops/field-data.shared";
import {
	canAuditResults,
	type certifyOfficialResultsInput,
	type confirmScoredSplitInput,
	type createTimeAllowanceInput,
	type deleteScoredSplitInput,
	type deleteTimeAllowanceInput,
	type editScoredSplitInput,
	type establishDropsInput,
	type exportResultsInput,
	formatElapsedHms,
	formatItraCsv,
	formatStandardCsv,
	formatUltraSignupCsv,
	type insertScoredSplitInput,
	type OfficialExportRunner,
	type reassignRawTimingEventInput,
	type rebuildSplitsInput,
	type updateTimeAllowanceInput,
} from "./audit.shared";

// ============================================================================
// PERMISSION HELPERS
// ============================================================================

async function assertAuditPermission(
	viewer: Viewer,
	eventGroupId: string,
): Promise<
	| EventGroupAccess
	| { organizationId: string; orgRoles: string[]; staffRoles: string[] }
> {
	if (viewer.user.role === "admin") {
		return {
			organizationId: "admin",
			orgRoles: ["admin"],
			staffRoles: ["official"],
		};
	}

	const access = await getEventGroupAccess(viewer, eventGroupId);
	if (!access || !canAuditResults(access)) {
		throw new ForbiddenError("Insufficient permissions to audit race results");
	}
	return access;
}

type EntrantPlaces = {
	overallPlace: number | null;
	genderPlace: number | null;
	divisionPlace: number | null;
};

const NO_PLACE: EntrantPlaces = {
	overallPlace: null,
	genderPlace: null,
	divisionPlace: null,
};

/** Places are derived from scored splits on demand; entrants carry no stored place. */
async function rankEventFinishers(
	eventId: string,
	scoreByPenalties: boolean,
): Promise<Map<string, EntrantPlaces>> {
	const finishers = await db
		.select({
			id: entrants.id,
			division: entrants.division,
			gender: people.gender,
		})
		.from(entrants)
		.innerJoin(people, eq(people.id, entrants.personId))
		.where(and(eq(entrants.eventId, eventId), eq(entrants.status, "finished")));

	if (finishers.length === 0) return new Map();

	const totals = await db
		.select({
			entrantId: scoredSplitTimes.entrantId,
			finishSeconds: sql<number>`max(${scoredSplitTimes.elapsedSeconds})`,
			penaltyPoints: sql<number>`coalesce(sum(${scoredSplitTimes.penaltyPoints}), 0)`,
		})
		.from(scoredSplitTimes)
		.where(
			inArray(
				scoredSplitTimes.entrantId,
				finishers.map((f) => f.id),
			),
		)
		.groupBy(scoredSplitTimes.entrantId);
	const totalByEntrant = new Map(totals.map((t) => [t.entrantId, t]));

	const score = (id: string) => {
		const total = totalByEntrant.get(id);
		if (!total) return Number.POSITIVE_INFINITY;
		return Number(scoreByPenalties ? total.penaltyPoints : total.finishSeconds);
	};
	const ranked = [...finishers].sort((a, b) => score(a.id) - score(b.id));

	const places = new Map<string, EntrantPlaces>();
	const genderCounts = new Map<string, number>();
	const divisionCounts = new Map<string, number>();
	ranked.forEach((f, index) => {
		const genderPlace = f.gender ? (genderCounts.get(f.gender) ?? 0) + 1 : null;
		if (f.gender && genderPlace) genderCounts.set(f.gender, genderPlace);
		const divisionPlace = (divisionCounts.get(f.division) ?? 0) + 1;
		divisionCounts.set(f.division, divisionPlace);
		places.set(f.id, { overallPlace: index + 1, genderPlace, divisionPlace });
	});
	return places;
}

function toAuditState(row: object): JsonObject {
	return JSON.parse(JSON.stringify(row));
}

function ageOn(birthdate: string | null, on: Date): number | null {
	if (!birthdate) return null;
	const born = new Date(birthdate);
	if (Number.isNaN(born.getTime())) return null;
	let age = on.getUTCFullYear() - born.getUTCFullYear();
	const birthdayPassed =
		on.getUTCMonth() > born.getUTCMonth() ||
		(on.getUTCMonth() === born.getUTCMonth() &&
			on.getUTCDate() >= born.getUTCDate());
	if (!birthdayPassed) age--;
	return age;
}

function formatDistanceLabel(meters: number | null | undefined): string | null {
	if (!meters) return null;
	const miles = meters / 1609.344;
	if (Math.abs(miles - Math.round(miles)) < 0.05 && miles >= 20) {
		return `${Math.round(miles)}M`;
	}
	return `${Math.round(meters / 100) / 10}K`;
}

// ============================================================================
// 1. QUERIES
// ============================================================================

/**
 * Returns complete data for the Sub-Event Tab 5 Forensic Workstation:
 * - Problem efforts queue (bad, questionable, discrepancy, unaccounted drops)
 * - Roster of entrants for quick bib inspection
 * - Selected competitor's ordered splits & underlying raw timing pulses
 * - Active time allowances & audit log history
 * - Post-race certification readiness metrics
 */
export async function getForensicWorkstationData(
	viewer: Viewer,
	slug: string,
	eventGroupSlug: string,
	eventId: string,
	selectedEntrantId?: string,
) {
	// 1. Load Event, EventGroup, and Organization
	const [eventRow] = await db
		.select()
		.from(events)
		.where(eq(events.id, eventId))
		.limit(1);

	if (!eventRow) throw notFound();

	const [groupRow] = await db
		.select()
		.from(eventGroups)
		.where(eq(eventGroups.id, eventRow.eventGroupId))
		.limit(1);

	if (!groupRow || groupRow.slug !== eventGroupSlug) throw notFound();

	const [orgRow] = await db
		.select()
		.from(organizations)
		.where(eq(organizations.id, groupRow.organizationId))
		.limit(1);

	if (!orgRow || orgRow.slug !== slug) throw notFound();

	// 2. Permission check
	await assertAuditPermission(viewer, groupRow.id);

	const splitsRows = await db
		.select({
			id: courseSplits.id,
			courseId: courseSplits.courseId,
			timingPointId: courseSplits.timingPointId,
			name: courseSplits.name,
			sequenceOrder: courseSplits.sequenceOrder,
			distanceFromStartMeters: courseSplits.distanceFromStartMeters,
			subSplitBitmap: courseSplits.subSplitBitmap,
			cutoffDurationSeconds: courseSplits.cutoffDurationSeconds,
			isSecretCheckpoint: courseSplits.isSecretCheckpoint,
			idealDurationSeconds: courseSplits.tsdIdealDurationSeconds,
			timingPointCode: timingPoints.code,
			timingPointName: timingPoints.name,
			elevationMeters: timingPoints.elevationMeters,
		})
		.from(courseSplits)
		.innerJoin(timingPoints, eq(timingPoints.id, courseSplits.timingPointId))
		.where(eq(courseSplits.courseId, eventRow.courseId))
		.orderBy(asc(courseSplits.sequenceOrder));

	const splitMap = new Map(splitsRows.map((s) => [s.id, s]));

	// 4. Load all Entrants with People in this sub-event
	const entrantsRows = await db
		.select({
			id: entrants.id,
			eventId: entrants.eventId,
			personId: entrants.personId,
			competitorNumber: entrants.competitorNumber,
			gender: people.gender,
			division: entrants.division,
			status: entrants.status,
			actualStartTime: entrants.actualStartTime,
			firstName: people.firstName,
			lastName: people.lastName,
		})
		.from(entrants)
		.innerJoin(people, eq(people.id, entrants.personId))
		.where(eq(entrants.eventId, eventId))
		.orderBy(asc(entrants.competitorNumber));

	const entrantIds = entrantsRows.map((e) => e.id);
	const entrantMap = new Map(entrantsRows.map((e) => [e.id, e]));

	// 5. Load Scored Splits for all entrants in this event
	const allScoredSplits =
		entrantIds.length > 0
			? await db
					.select()
					.from(scoredSplitTimes)
					.where(inArray(scoredSplitTimes.entrantId, entrantIds))
					.orderBy(
						asc(scoredSplitTimes.lap),
						asc(scoredSplitTimes.elapsedSeconds),
					)
			: [];

	// 6. Load Raw Timing Events for this event group
	const rawEventsRows = await db
		.select()
		.from(rawTimingEvents)
		.where(eq(rawTimingEvents.eventGroupId, groupRow.id))
		.orderBy(asc(rawTimingEvents.recordedTimeUtc));

	// Group scored splits and raw events by entrant
	const splitsByEntrant = new Map<string, typeof allScoredSplits>();
	for (const s of allScoredSplits) {
		const list = splitsByEntrant.get(s.entrantId) ?? [];
		list.push(s);
		splitsByEntrant.set(s.entrantId, list);
	}

	const rawByBib = new Map<string, typeof rawEventsRows>();
	for (const r of rawEventsRows) {
		const list = rawByBib.get(r.competitorNumber) ?? [];
		list.push(r);
		rawByBib.set(r.competitorNumber, list);
	}

	// 7. Assemble Problem Efforts Queue
	interface ProblemItem {
		entrantId: string;
		bibNumber: string;
		athleteName: string;
		division: string;
		status: string;
		issues: Array<{
			kind:
				| "bad_split"
				| "questionable_split"
				| "flagged_discrepancy"
				| "unaccounted_drop";
			label: string;
			details: string;
		}>;
		lastSplitName: string;
		lastElapsedFormatted: string;
	}

	const problemQueue: ProblemItem[] = [];

	for (const ent of entrantsRows) {
		const runnerSplits = splitsByEntrant.get(ent.id) ?? [];
		const runnerRaw = rawByBib.get(ent.competitorNumber) ?? [];
		const issues: ProblemItem["issues"] = [];

		// Check for bad splits (negative elapsed, dataStatus = 'bad')
		const bad = runnerSplits.filter(
			(s) => s.dataStatus === "bad" || s.elapsedSeconds < 0,
		);
		if (bad.length > 0) {
			issues.push({
				kind: "bad_split",
				label: "Bad Split",
				details: `${bad.length} split(s) marked bad or negative elapsed`,
			});
		}

		// Check for questionable splits (velocity anomaly, dataStatus = 'questionable')
		const questionable = runnerSplits.filter(
			(s) => s.dataStatus === "questionable",
		);
		if (questionable.length > 0) {
			issues.push({
				kind: "questionable_split",
				label: "Questionable Split",
				details: `${questionable.length} split(s) with velocity or gap anomaly`,
			});
		}

		// Check for raw timing discrepancies
		const discrepancies = runnerRaw.filter(
			(r) => r.status === "flagged_discrepancy",
		);
		if (discrepancies.length > 0) {
			issues.push({
				kind: "flagged_discrepancy",
				label: "Raw Discrepancy",
				details: `${discrepancies.length} raw pulse(s) flagged as discrepancy`,
			});
		}

		// Check for unaccounted drop (retired without a recorded drop point)
		if (ent.status === "retired") {
			const hasStopped = runnerSplits.some((s) => s.stoppedHere);
			if (!hasStopped) {
				issues.push({
					kind: "unaccounted_drop",
					label: "Unaccounted Drop",
					details:
						"Entrant is retired on course with no confirmed drop station",
				});
			}
		}

		if (issues.length > 0) {
			const lastSplit = runnerSplits[runnerSplits.length - 1];
			const lastCourseSplit = lastSplit
				? splitMap.get(lastSplit.courseSplitId)
				: null;

			problemQueue.push({
				entrantId: ent.id,
				bibNumber: ent.competitorNumber,
				athleteName: `${ent.firstName} ${ent.lastName || ""}`.trim(),
				division: ent.division,
				status: ent.status,
				issues,
				lastSplitName: lastCourseSplit?.name ?? "Start",
				lastElapsedFormatted: lastSplit
					? formatElapsedHms(lastSplit.elapsedSeconds)
					: "—",
			});
		}
	}

	// 8. Determine Active Competitor for the Right Pane
	let activeEntrantId = selectedEntrantId;
	if (!activeEntrantId || !entrantMap.has(activeEntrantId)) {
		activeEntrantId =
			problemQueue[0]?.entrantId ?? entrantsRows[0]?.id ?? undefined;
	}

	const activeEntrant = activeEntrantId
		? entrantMap.get(activeEntrantId)
		: null;
	const activeSplits = activeEntrantId
		? (splitsByEntrant.get(activeEntrantId) ?? [])
		: [];
	const activeRaw = activeEntrant
		? (rawByBib.get(activeEntrant.competitorNumber) ?? [])
		: [];

	// Load Time Allowances for active entrant
	const allowancesRows = activeEntrantId
		? await db
				.select({
					id: timeAllowances.id,
					entrantId: timeAllowances.entrantId,
					splitId: timeAllowances.splitId,
					startTime: timeAllowances.startTime,
					endTime: timeAllowances.endTime,
					durationSeconds: timeAllowances.durationSeconds,
					reason: timeAllowances.reason,
					authorizedByPersonId: timeAllowances.authorizedByPersonId,
					notes: timeAllowances.notes,
					createdAt: timeAllowances.createdAt,
					splitName: courseSplits.name,
					authorizerFirstName: people.firstName,
					authorizerLastName: people.lastName,
				})
				.from(timeAllowances)
				.innerJoin(courseSplits, eq(courseSplits.id, timeAllowances.splitId))
				.innerJoin(people, eq(people.id, timeAllowances.authorizedByPersonId))
				.where(eq(timeAllowances.entrantId, activeEntrantId))
				.orderBy(asc(timeAllowances.startTime))
		: [];

	// Load Split Time Audits for active entrant's splits
	const auditsRows = activeEntrant
		? await db
				.select({
					id: splitTimeAudits.id,
					splitTimeId: splitTimeAudits.splitTimeId,
					action: splitTimeAudits.action,
					previousState: splitTimeAudits.previousState,
					newState: splitTimeAudits.newState,
					changedByPersonId: splitTimeAudits.changedByPersonId,
					changeReason: splitTimeAudits.changeReason,
					createdAt: splitTimeAudits.createdAt,
					changerFirstName: people.firstName,
					changerLastName: people.lastName,
				})
				.from(splitTimeAudits)
				.innerJoin(people, eq(people.id, splitTimeAudits.changedByPersonId))
				.where(eq(splitTimeAudits.entrantId, activeEntrant.id))
				.orderBy(desc(splitTimeAudits.createdAt))
		: [];

	// Format active splits with course split metadata
	const formattedSplits = activeSplits.map((s) => {
		const cs = splitMap.get(s.courseSplitId);
		return {
			...s,
			splitName: cs?.name ?? "Unknown Split",
			sequenceOrder: cs?.sequenceOrder ?? 0,
			distanceFromStartMeters: cs?.distanceFromStartMeters ?? 0,
			elevationMeters: cs?.elevationMeters ?? null,
			elapsedFormatted: formatElapsedHms(s.elapsedSeconds),
			dwellFormatted: s.dwellSeconds
				? `${Math.floor(s.dwellSeconds / 60)}m ${s.dwellSeconds % 60}s`
				: "—",
			paceFormatted: s.segmentPaceSecondsPerKm
				? `${Math.floor(s.segmentPaceSecondsPerKm / 60)}:${String(Math.floor(s.segmentPaceSecondsPerKm % 60)).padStart(2, "0")} /km`
				: "—",
			timeOfDayFormatted: s.absoluteTimeUtc.toISOString().substring(11, 19),
		};
	});

	// 9. Post-Race Certification Readiness Checklist
	const inProgressCount = entrantsRows.filter(
		(e) => e.status === "in_progress",
	).length;
	const unaccountedRetiredCount = entrantsRows.filter(
		(e) => e.status === "retired",
	).length;
	const badSplitsCount = allScoredSplits.filter(
		(s) => s.dataStatus === "bad",
	).length;
	const questionableSplitsCount = allScoredSplits.filter(
		(s) => s.dataStatus === "questionable",
	).length;
	const unconfirmedSplitsCount = allScoredSplits.filter(
		(s) => s.dataStatus !== "confirmed",
	).length;
	const finishersCount = entrantsRows.filter(
		(e) => e.status === "finished",
	).length;
	const dnfCount = entrantsRows.filter((e) => e.status === "dnf").length;
	const dnsCount = entrantsRows.filter((e) => e.status === "dns").length;

	const readyToCertify =
		inProgressCount === 0 &&
		badSplitsCount === 0 &&
		questionableSplitsCount === 0;

	return {
		subEvent: {
			id: eventRow.id,
			name: eventRow.name,
			scheduledStart: eventRow.scheduledStart.toISOString(),
			actualStartIso: eventRow.actualStart?.toISOString() ?? null,
		},
		eventGroup: {
			id: groupRow.id,
			name: groupRow.name,
			slug: groupRow.slug,
			discipline: groupRow.discipline,
			timeZone: groupRow.timeZone,
		},
		organization: {
			id: orgRow.id,
			name: orgRow.name,
			slug: orgRow.slug,
		},
		courseSplits: splitsRows,
		roster: entrantsRows.map((e) => ({
			id: e.id,
			bibNumber: e.competitorNumber,
			displayName: `${e.firstName} ${e.lastName || ""}`.trim(),
			status: e.status,
			division: e.division,
		})),
		problemQueue,
		selectedEntrant: activeEntrant
			? {
					id: activeEntrant.id,
					bibNumber: activeEntrant.competitorNumber,
					displayName:
						`${activeEntrant.firstName} ${activeEntrant.lastName || ""}`.trim(),
					status: activeEntrant.status,
					division: activeEntrant.division,
					gender: activeEntrant.gender,
					actualStartTime: activeEntrant.actualStartTime?.toISOString() ?? null,
				}
			: null,
		scoredSplits: formattedSplits,
		rawTimingEvents: activeRaw.map((r) => ({
			id: r.id,
			timingPointCode: r.timingPointCode,
			subSplitKind: r.subSplitKind,
			recordedTimeUtc: r.recordedTimeUtc.toISOString(),
			source: r.source,
			sourceDeviceId: r.sourceDeviceId,
			withPacer: r.withPacer,
			status: r.status,
			auditNote: r.auditNote,
			rawPayload: r.rawPayload,
		})),
		timeAllowances: allowancesRows.map((a) => ({
			id: a.id,
			splitId: a.splitId,
			splitName: a.splitName,
			startTime: a.startTime.toISOString(),
			endTime: a.endTime.toISOString(),
			durationSeconds: a.durationSeconds,
			reason: a.reason,
			notes: a.notes,
			authorizedByName:
				`${a.authorizerFirstName} ${a.authorizerLastName || ""}`.trim(),
			createdAt: a.createdAt.toISOString(),
		})),
		auditLog: auditsRows.map((au) => ({
			id: au.id,
			splitTimeId: au.splitTimeId,
			action: au.action,
			previousState: au.previousState,
			newState: au.newState,
			changeReason: au.changeReason,
			changedByName:
				`${au.changerFirstName} ${au.changerLastName || ""}`.trim(),
			createdAt: au.createdAt.toISOString(),
		})),
		readiness: {
			totalEntrants: entrantsRows.length,
			inProgressCount,
			unaccountedRetiredCount,
			badSplitsCount,
			questionableSplitsCount,
			problemSplitsCount: badSplitsCount + questionableSplitsCount,
			unconfirmedSplitsCount,
			finishersCount,
			dnfCount,
			dnsCount,
			readyToCertify,
		},
	};
}

/**
 * Public Spectator Unified Split & Projection Timeline:
 * - Completed splits (Time of Day, Elapsed, Pace, Dwell, Place, Time Allowances, TSD)
 * - Shaded Earliest - Expected - Latest Projected Arrival Windows
 * - Topographic Elevation Profile coordinates
 * - Strict PII Redaction: NEVER exposes medical notes, allergies, phone, email, rfid, emergency contacts
 * - Suppresses secret checkpoints unless revealed
 */
export async function getPublicEntrantTelemetry(
	slug: string,
	entrantId: string,
) {
	// 1. Fetch entrant with joined person, event, eventGroup, and course
	const [entrantRow] = await db
		.select({
			id: entrants.id,
			eventId: entrants.eventId,
			personId: entrants.personId,
			competitorNumber: entrants.competitorNumber,
			gender: people.gender,
			birthdate: people.birthdate,
			address: people.address,
			division: entrants.division,
			status: entrants.status,
			actualStartTime: entrants.actualStartTime,
			firstName: people.firstName,
			lastName: people.lastName,
		})
		.from(entrants)
		.innerJoin(people, eq(people.id, entrants.personId))
		.where(eq(entrants.id, entrantId))
		.limit(1);

	if (!entrantRow) throw notFound();

	const [eventRow] = await db
		.select()
		.from(events)
		.where(eq(events.id, entrantRow.eventId))
		.limit(1);

	if (!eventRow) throw notFound();

	const [groupRow] = await db
		.select()
		.from(eventGroups)
		.where(eq(eventGroups.id, eventRow.eventGroupId))
		.limit(1);

	if (!groupRow || groupRow.slug !== slug) throw notFound();

	const [courseRow] = await db
		.select()
		.from(courses)
		.where(eq(courses.id, eventRow.courseId))
		.limit(1);

	// 2. Load Course Splits (and filter secret checkpoints if not revealed)
	const rulesConfig = (groupRow.rulesConfig ?? {}) as Record<string, unknown>;
	const revealSecret = Boolean(rulesConfig.revealSecretCheckpoints);

	const splitsRows = await db
		.select({
			id: courseSplits.id,
			courseId: courseSplits.courseId,
			name: courseSplits.name,
			sequenceOrder: courseSplits.sequenceOrder,
			distanceFromStartMeters: courseSplits.distanceFromStartMeters,
			subSplitBitmap: courseSplits.subSplitBitmap,
			cutoffDurationSeconds: courseSplits.cutoffDurationSeconds,
			isSecretCheckpoint: courseSplits.isSecretCheckpoint,
			elevationMeters: timingPoints.elevationMeters,
		})
		.from(courseSplits)
		.innerJoin(timingPoints, eq(timingPoints.id, courseSplits.timingPointId))
		.where(
			and(
				eq(courseSplits.courseId, eventRow.courseId),
				revealSecret ? undefined : eq(courseSplits.isSecretCheckpoint, false),
			),
		)
		.orderBy(asc(courseSplits.sequenceOrder));

	const splitIds = splitsRows.map((s) => s.id);

	// 3. Load Scored Splits for this Entrant
	const scoredRows =
		splitIds.length > 0
			? await db
					.select()
					.from(scoredSplitTimes)
					.where(
						and(
							eq(scoredSplitTimes.entrantId, entrantId),
							inArray(scoredSplitTimes.courseSplitId, splitIds),
						),
					)
					.orderBy(
						asc(scoredSplitTimes.lap),
						asc(scoredSplitTimes.elapsedSeconds),
					)
			: [];

	const scoredBySplitId = new Map(scoredRows.map((s) => [s.courseSplitId, s]));

	// 4. Load Time Allowances for this Entrant
	const allowances = await db
		.select()
		.from(timeAllowances)
		.where(eq(timeAllowances.entrantId, entrantId))
		.orderBy(asc(timeAllowances.startTime));

	const totalAllowanceSeconds = allowances.reduce(
		(sum, a) => sum + a.durationSeconds,
		0,
	);

	// 5. Load Materialized Pacing Projections
	const [projectionRow] = await db
		.select()
		.from(entrantHistoricalProjections)
		.where(eq(entrantHistoricalProjections.entrantId, entrantId))
		.limit(1);

	const projectedArrivals = (projectionRow?.projectedArrivalTimes ??
		{}) as Record<
		string,
		{ secondsFromStart: number; projectedTimeUtc: string }
	>;

	// 6. Build the Unified Split & Projection Timeline
	const timeline = splitsRows.map((sp) => {
		const scored = scoredBySplitId.get(sp.id);

		if (scored) {
			// Credited allowance up to this split
			const splitAllowance = allowances
				.filter((a) => a.startTime <= scored.absoluteTimeUtc)
				.reduce((sum, a) => sum + a.durationSeconds, 0);

			const adjustedElapsedSeconds = Math.max(
				0,
				scored.elapsedSeconds - splitAllowance,
			);

			return {
				splitId: sp.id,
				splitName: sp.name,
				sequenceOrder: sp.sequenceOrder,
				distanceMeters: sp.distanceFromStartMeters,
				elevationMeters: sp.elevationMeters,
				cutoffDurationSeconds: sp.cutoffDurationSeconds,
				status: "completed" as const,
				subSplitKind: scored.subSplitKind,
				absoluteTimeUtc: scored.absoluteTimeUtc.toISOString(),
				timeOfDayFormatted: scored.absoluteTimeUtc
					.toISOString()
					.substring(11, 19),
				elapsedSeconds: scored.elapsedSeconds,
				adjustedElapsedSeconds,
				elapsedFormatted: formatElapsedHms(scored.elapsedSeconds),
				adjustedElapsedFormatted: formatElapsedHms(adjustedElapsedSeconds),
				dwellSeconds: scored.dwellSeconds,
				dwellFormatted: scored.dwellSeconds
					? `${Math.floor(scored.dwellSeconds / 60)}m ${scored.dwellSeconds % 60}s`
					: "—",
				segmentPaceSecondsPerKm: scored.segmentPaceSecondsPerKm,
				paceFormatted: scored.segmentPaceSecondsPerKm
					? `${Math.floor(scored.segmentPaceSecondsPerKm / 60)}:${String(Math.floor(scored.segmentPaceSecondsPerKm % 60)).padStart(2, "0")} /km`
					: "—",
				timeAllowanceSeconds: splitAllowance > 0 ? splitAllowance : null,
				tsdDeviationSeconds: scored.tsdDeviationSeconds,
				dataStatus: scored.dataStatus,
				projectedArrivalSeconds: null,
				projectedArrivalFormatted: null,
				earliestArrivalSeconds: null,
				earliestArrivalFormatted: null,
				latestArrivalSeconds: null,
				latestArrivalFormatted: null,
				cutoffMarginSeconds: null,
				cutoffRisk: false,
			};
		}

		// Projected upcoming split
		const arrivalData = projectedArrivals[sp.id];
		const projectedSec = arrivalData?.secondsFromStart ?? null;

		let earliestSec: number | null = null;
		let latestSec: number | null = null;
		let cutoffMarginSeconds: number | null = null;
		let cutoffRisk = false;

		if (projectedSec !== null) {
			const bandLow = projectionRow?.confidenceBandLowSeconds ?? 900;
			const bandHigh = projectionRow?.confidenceBandHighSeconds ?? 1800;
			earliestSec = Math.max(0, projectedSec - bandLow);
			latestSec = projectedSec + bandHigh;

			if (sp.cutoffDurationSeconds) {
				cutoffMarginSeconds = sp.cutoffDurationSeconds - latestSec;
				cutoffRisk = cutoffMarginSeconds < 1800; // < 30m cutoff buffer
			}
		}

		return {
			splitId: sp.id,
			splitName: sp.name,
			sequenceOrder: sp.sequenceOrder,
			distanceMeters: sp.distanceFromStartMeters,
			elevationMeters: sp.elevationMeters,
			cutoffDurationSeconds: sp.cutoffDurationSeconds,
			status: "projected" as const,
			subSplitKind: null,
			absoluteTimeUtc: null,
			timeOfDayFormatted: null,
			elapsedSeconds: null,
			adjustedElapsedSeconds: null,
			elapsedFormatted: null,
			adjustedElapsedFormatted: null,
			dwellSeconds: null,
			dwellFormatted: null,
			segmentPaceSecondsPerKm: null,
			paceFormatted: null,
			timeAllowanceSeconds: null,
			tsdDeviationSeconds: null,
			dataStatus: null,
			projectedArrivalSeconds: projectedSec,
			projectedArrivalFormatted: formatElapsedHms(projectedSec),
			earliestArrivalSeconds: earliestSec,
			earliestArrivalFormatted: formatElapsedHms(earliestSec),
			latestArrivalSeconds: latestSec,
			latestArrivalFormatted: formatElapsedHms(latestSec),
			cutoffMarginSeconds,
			cutoffRisk,
		};
	});

	// 7. Generate Topographic Elevation Profile Points for SVG Chart
	const elevationProfile = splitsRows.map((sp, idx) => {
		const isCompleted = scoredBySplitId.has(sp.id);
		const isCurrent =
			isCompleted &&
			(idx === splitsRows.length - 1 ||
				!scoredBySplitId.has(splitsRows[idx + 1].id));

		return {
			splitId: sp.id,
			splitName: sp.name,
			sequenceOrder: sp.sequenceOrder,
			distanceKm: Math.round((sp.distanceFromStartMeters / 1000) * 10) / 10,
			elevationMeters: sp.elevationMeters ?? 1500,
			isCompleted,
			isCurrent,
		};
	});

	// City / State string without exact street address
	const cityState =
		[entrantRow.address?.city, entrantRow.address?.state]
			.filter(Boolean)
			.join(", ") ||
		entrantRow.address?.country ||
		"—";
	const places =
		(
			await rankEventFinishers(
				eventRow.id,
				groupRow.discipline === "tsd_regularity",
			)
		).get(entrantRow.id) ?? NO_PLACE;

	// Latest split info
	const lastCompleted = timeline.filter((t) => t.status === "completed").pop();

	return {
		entrant: {
			id: entrantRow.id,
			competitorNumber: entrantRow.competitorNumber,
			bibNumber: entrantRow.competitorNumber,
			displayName:
				`${entrantRow.firstName} ${entrantRow.lastName || ""}`.trim(),
			gender: entrantRow.gender,
			age: ageOn(entrantRow.birthdate, eventRow.scheduledStart),
			division: entrantRow.division,
			status: entrantRow.status,
			cityState,
			overallPlace: places.overallPlace,
			genderPlace: places.genderPlace,
			divisionPlace: places.divisionPlace,
			actualStartTime: entrantRow.actualStartTime?.toISOString() ?? null,
		},
		eventGroup: {
			name: groupRow.name,
			slug: groupRow.slug,
			discipline: groupRow.discipline,
			timeZone: groupRow.timeZone,
			location: groupRow.location,
		},
		event: {
			id: eventRow.id,
			name: eventRow.name,
			distanceLabel: formatDistanceLabel(courseRow?.distanceMeters),
			scheduledStart: eventRow.scheduledStart.toISOString(),
		},
		course: {
			name: courseRow?.name ?? "Course",
			distanceMeters: courseRow?.distanceMeters ?? 0,
			elevationGainMeters: courseRow?.elevationGainMeters ?? 0,
		},
		timeline,
		elevationProfile,
		summary: {
			totalElapsedSeconds: lastCompleted?.elapsedSeconds ?? null,
			totalElapsedFormatted: lastCompleted?.elapsedFormatted ?? "—",
			adjustedElapsedSeconds: lastCompleted?.adjustedElapsedSeconds ?? null,
			adjustedElapsedFormatted: lastCompleted?.adjustedElapsedFormatted ?? "—",
			totalAllowanceSeconds,
			overallPlace: places.overallPlace,
			status: entrantRow.status,
			projectedFinishFormatted: projectionRow?.projectedFinishSeconds
				? formatElapsedHms(projectionRow.projectedFinishSeconds)
				: null,
			safetyBadge: projectionRow?.volunteersSarSafetyBadge ?? null,
		},
	};
}

// ============================================================================
// 2. MUTATIONS
// ============================================================================

/**
 * Updates a scored split time and writes an immutable audit entry into `split_time_audits`.
 */
export async function editScoredSplit(
	viewer: Viewer,
	input: z.infer<typeof editScoredSplitInput>,
) {
	if (!input.changeReason || input.changeReason.trim().length < 3) {
		throw new Error("changeReason must be at least 3 characters");
	}

	const [existing] = await db
		.select()
		.from(scoredSplitTimes)
		.where(eq(scoredSplitTimes.id, input.splitTimeId))
		.limit(1);

	if (!existing) throw notFound();

	// Load entrant to find event group for permission check
	const [entrantRow] = await db
		.select({ eventId: entrants.eventId })
		.from(entrants)
		.where(eq(entrants.id, existing.entrantId))
		.limit(1);

	const [eventRow] = await db
		.select({ eventGroupId: events.eventGroupId })
		.from(events)
		.where(eq(events.id, entrantRow.eventId))
		.limit(1);

	await assertAuditPermission(viewer, eventRow.eventGroupId);
	const personId =
		viewer.person?.id ?? (await ensurePersonForUser(viewer.user));

	const updates: Partial<typeof scoredSplitTimes.$inferInsert> = {
		updatedAt: new Date(),
	};

	if (input.elapsedSeconds !== undefined) {
		updates.elapsedSeconds = input.elapsedSeconds;
	}
	if (input.absoluteTimeUtc !== undefined) {
		updates.absoluteTimeUtc = new Date(input.absoluteTimeUtc);
	}
	if (input.dataStatus !== undefined) {
		updates.dataStatus = input.dataStatus;
	}

	return db.transaction(async (tx) => {
		const [updated] = await tx
			.update(scoredSplitTimes)
			.set(updates)
			.where(eq(scoredSplitTimes.id, input.splitTimeId))
			.returning();

		await tx.insert(splitTimeAudits).values({
			entrantId: existing.entrantId,
			splitTimeId: existing.id,
			action: "UPDATED",
			previousState: toAuditState(existing),
			newState: toAuditState(updated),
			changedByPersonId: personId,
			changeReason: input.changeReason.trim(),
		});

		return updated;
	});
}

/**
 * Inserts a manual split time and writes a `CREATED` entry to `split_time_audits`.
 */
export async function insertScoredSplit(
	viewer: Viewer,
	input: z.infer<typeof insertScoredSplitInput>,
) {
	if (!input.changeReason || input.changeReason.trim().length < 3) {
		throw new Error("changeReason must be at least 3 characters");
	}

	const [entrantRow] = await db
		.select({ eventId: entrants.eventId })
		.from(entrants)
		.where(eq(entrants.id, input.entrantId))
		.limit(1);

	if (!entrantRow) throw notFound();

	const [eventRow] = await db
		.select({ eventGroupId: events.eventGroupId, courseId: events.courseId })
		.from(events)
		.where(eq(events.id, entrantRow.eventId))
		.limit(1);

	await assertAuditPermission(viewer, eventRow.eventGroupId);

	const [split] = await db
		.select({ id: courseSplits.id })
		.from(courseSplits)
		.where(
			and(
				eq(courseSplits.id, input.courseSplitId),
				eq(courseSplits.courseId, eventRow.courseId),
			),
		);
	if (!split) throw new Error("That split is not on this entrant's course");

	const personId =
		viewer.person?.id ?? (await ensurePersonForUser(viewer.user));

	return db.transaction(async (tx) => {
		const [inserted] = await tx
			.insert(scoredSplitTimes)
			.values({
				entrantId: input.entrantId,
				courseSplitId: input.courseSplitId,
				lap: input.lap,
				subSplitKind: input.subSplitKind,
				absoluteTimeUtc: new Date(input.absoluteTimeUtc),
				elapsedSeconds: input.elapsedSeconds,
				dataStatus: "confirmed",
			})
			.returning();

		await tx.insert(splitTimeAudits).values({
			entrantId: inserted.entrantId,
			splitTimeId: inserted.id,
			action: "CREATED",
			previousState: null,
			newState: toAuditState(inserted),
			changedByPersonId: personId,
			changeReason: input.changeReason.trim(),
		});

		return inserted;
	});
}

/**
 * Deletes a scored split time and writes a `DELETED` entry to `split_time_audits`.
 */
export async function deleteScoredSplit(
	viewer: Viewer,
	input: z.infer<typeof deleteScoredSplitInput>,
) {
	if (!input.changeReason || input.changeReason.trim().length < 3) {
		throw new Error("changeReason must be at least 3 characters");
	}

	const [existing] = await db
		.select()
		.from(scoredSplitTimes)
		.where(eq(scoredSplitTimes.id, input.splitTimeId))
		.limit(1);

	if (!existing) throw notFound();

	const [entrantRow] = await db
		.select({ eventId: entrants.eventId })
		.from(entrants)
		.where(eq(entrants.id, existing.entrantId))
		.limit(1);

	const [eventRow] = await db
		.select({ eventGroupId: events.eventGroupId })
		.from(events)
		.where(eq(events.id, entrantRow.eventId))
		.limit(1);

	await assertAuditPermission(viewer, eventRow.eventGroupId);
	const personId =
		viewer.person?.id ?? (await ensurePersonForUser(viewer.user));

	await db.transaction(async (tx) => {
		await tx.insert(splitTimeAudits).values({
			entrantId: existing.entrantId,
			splitTimeId: existing.id,
			action: "DELETED",
			previousState: toAuditState(existing),
			newState: null,
			changedByPersonId: personId,
			changeReason: input.changeReason.trim(),
		});

		await tx
			.delete(scoredSplitTimes)
			.where(eq(scoredSplitTimes.id, input.splitTimeId));
	});

	return { success: true };
}

/**
 * Locks a split to confirmed status (`dataStatus = 'confirmed'`).
 */
export async function confirmScoredSplit(
	viewer: Viewer,
	input: z.infer<typeof confirmScoredSplitInput>,
) {
	return editScoredSplit(viewer, {
		splitTimeId: input.splitTimeId,
		dataStatus: "confirmed",
		changeReason: input.changeReason,
	});
}

/**
 * Reassigns raw timing event:
 * - Promotes alternate pulse to `matched` (demoting previous to `duplicate_subordinate`)
 * - Or reassigns competitor number or lap number
 */
export async function reassignRawTimingEvent(
	viewer: Viewer,
	input: z.infer<typeof reassignRawTimingEventInput>,
) {
	if (!input.changeReason || input.changeReason.trim().length < 3) {
		throw new Error("changeReason must be at least 3 characters");
	}

	const [rawEvent] = await db
		.select()
		.from(rawTimingEvents)
		.where(eq(rawTimingEvents.id, input.rawEventId))
		.limit(1);

	if (!rawEvent) throw notFound();

	await assertAuditPermission(viewer, rawEvent.eventGroupId);

	const updates: Partial<typeof rawTimingEvents.$inferInsert> = {
		auditNote: `${rawEvent.auditNote ? `${rawEvent.auditNote}; ` : ""}${input.changeReason.trim()}`,
	};
	if (input.promoteToMatched) {
		updates.status = "matched";
	}
	if (input.newCompetitorNumber) {
		updates.competitorNumber = input.newCompetitorNumber;
	}

	return db.transaction(async (tx) => {
		if (input.promoteToMatched) {
			await tx
				.update(rawTimingEvents)
				.set({ status: "duplicate_subordinate" })
				.where(
					and(
						eq(rawTimingEvents.eventGroupId, rawEvent.eventGroupId),
						eq(rawTimingEvents.competitorNumber, rawEvent.competitorNumber),
						eq(rawTimingEvents.timingPointCode, rawEvent.timingPointCode),
						eq(rawTimingEvents.subSplitKind, rawEvent.subSplitKind),
						eq(rawTimingEvents.status, "matched"),
					),
				);
		}

		const [updated] = await tx
			.update(rawTimingEvents)
			.set(updates)
			.where(eq(rawTimingEvents.id, input.rawEventId))
			.returning();
		return updated;
	});
}

// ----------------------------------------------------------------------------
// TIME ALLOWANCES CRUD
// ----------------------------------------------------------------------------

export async function createTimeAllowance(
	viewer: Viewer,
	input: z.infer<typeof createTimeAllowanceInput>,
) {
	if (input.durationSeconds <= 0) {
		throw new Error("Duration must be greater than zero");
	}

	const [entrantRow] = await db
		.select({ eventId: entrants.eventId })
		.from(entrants)
		.where(eq(entrants.id, input.entrantId))
		.limit(1);

	if (!entrantRow) throw notFound();

	const [eventRow] = await db
		.select({ eventGroupId: events.eventGroupId })
		.from(events)
		.where(eq(events.id, entrantRow.eventId))
		.limit(1);

	await assertAuditPermission(viewer, eventRow.eventGroupId);
	const personId =
		viewer.person?.id ?? (await ensurePersonForUser(viewer.user));

	const [created] = await db
		.insert(timeAllowances)
		.values({
			entrantId: input.entrantId,
			splitId: input.splitId,
			startTime: new Date(input.startTime),
			endTime: new Date(input.endTime),
			durationSeconds: input.durationSeconds,
			reason: input.reason,
			authorizedByPersonId: personId,
			notes: input.notes ?? null,
		})
		.returning();

	return created;
}

export async function updateTimeAllowance(
	viewer: Viewer,
	input: z.infer<typeof updateTimeAllowanceInput>,
) {
	const [existing] = await db
		.select()
		.from(timeAllowances)
		.where(eq(timeAllowances.id, input.allowanceId))
		.limit(1);

	if (!existing) throw notFound();

	const [entrantRow] = await db
		.select({ eventId: entrants.eventId })
		.from(entrants)
		.where(eq(entrants.id, existing.entrantId))
		.limit(1);

	const [eventRow] = await db
		.select({ eventGroupId: events.eventGroupId })
		.from(events)
		.where(eq(events.id, entrantRow.eventId))
		.limit(1);

	await assertAuditPermission(viewer, eventRow.eventGroupId);

	const updates: Partial<typeof timeAllowances.$inferInsert> = {};
	if (input.startTime) updates.startTime = new Date(input.startTime);
	if (input.endTime) updates.endTime = new Date(input.endTime);
	if (input.durationSeconds !== undefined) {
		if (input.durationSeconds <= 0) {
			throw new Error("Duration must be greater than zero");
		}
		updates.durationSeconds = input.durationSeconds;
	}
	if (input.reason) updates.reason = input.reason;
	if (input.notes !== undefined) updates.notes = input.notes;

	const [updated] = await db
		.update(timeAllowances)
		.set(updates)
		.where(eq(timeAllowances.id, input.allowanceId))
		.returning();

	return updated;
}

export async function deleteTimeAllowance(
	viewer: Viewer,
	input: z.infer<typeof deleteTimeAllowanceInput>,
) {
	const [existing] = await db
		.select()
		.from(timeAllowances)
		.where(eq(timeAllowances.id, input.allowanceId))
		.limit(1);

	if (!existing) throw notFound();

	const [entrantRow] = await db
		.select({ eventId: entrants.eventId })
		.from(entrants)
		.where(eq(entrants.id, existing.entrantId))
		.limit(1);

	const [eventRow] = await db
		.select({ eventGroupId: events.eventGroupId })
		.from(events)
		.where(eq(events.id, entrantRow.eventId))
		.limit(1);

	await assertAuditPermission(viewer, eventRow.eventGroupId);

	await db
		.delete(timeAllowances)
		.where(eq(timeAllowances.id, input.allowanceId));
	return { success: true };
}

// ----------------------------------------------------------------------------
// CQRS REBUILD ENGINE
// ----------------------------------------------------------------------------

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type SplitsByCode = Awaited<ReturnType<typeof loadSplitsByCode>>;

export async function loadSplitsByCode(courseId: string) {
	const splitsRows = await db
		.select({
			id: courseSplits.id,
			courseId: courseSplits.courseId,
			timingPointId: courseSplits.timingPointId,
			name: courseSplits.name,
			sequenceOrder: courseSplits.sequenceOrder,
			distanceFromStartMeters: courseSplits.distanceFromStartMeters,
			timingPointCode: timingPoints.code,
		})
		.from(courseSplits)
		.innerJoin(timingPoints, eq(timingPoints.id, courseSplits.timingPointId))
		.where(eq(courseSplits.courseId, courseId))
		.orderBy(asc(courseSplits.sequenceOrder));

	return new Map(splitsRows.map((s) => [s.timingPointCode.toUpperCase(), s]));
}

/**
 * Replays one entrant's valid raw punches into scored splits, inside the
 * caller's transaction. Without a person to attribute it to, no audit row is
 * written.
 */
export async function rebuildEntrantSplits(
	tx: Transaction,
	input: {
		eventRow: typeof events.$inferSelect;
		entrant: typeof entrants.$inferSelect;
		splitByCode: SplitsByCode;
		personId: string | null;
		changeReason: string;
	},
) {
	const { eventRow, entrant: ent, splitByCode, personId } = input;
	const previousSplits = await tx
		.select({ id: scoredSplitTimes.id })
		.from(scoredSplitTimes)
		.where(eq(scoredSplitTimes.entrantId, ent.id));

	await tx
		.delete(scoredSplitTimes)
		.where(eq(scoredSplitTimes.entrantId, ent.id));

	const rawEvents = await tx
		.select()
		.from(rawTimingEvents)
		.where(
			and(
				eq(rawTimingEvents.eventGroupId, eventRow.eventGroupId),
				eq(rawTimingEvents.competitorNumber, ent.competitorNumber),
				sql`${rawTimingEvents.status} not in ('rejected_invalid', 'duplicate_subordinate', 'pending_review')`,
			),
		)
		.orderBy(asc(rawTimingEvents.recordedTimeUtc));

	const startTime =
		ent.actualStartTime ?? eventRow.actualStart ?? eventRow.scheduledStart;
	const newlyInserted: Array<typeof scoredSplitTimes.$inferSelect> = [];
	const governed = new Set<string>();

	let lastDistance = 0;
	let lastElapsed = 0;

	for (const raw of rawEvents) {
		const cs = splitByCode.get(raw.timingPointCode.toUpperCase());
		if (!cs) continue;
		// The earliest punch governs a split; later ones at the same split are repeats.
		const slot = `${cs.id}:${raw.subSplitKind}`;
		if (governed.has(slot)) continue;
		governed.add(slot);

		const elapsedSeconds =
			(raw.recordedTimeUtc.getTime() - startTime.getTime()) / 1000;
		const dataStatus = elapsedSeconds < 0 ? "bad" : "valid";

		let dwellSeconds: number | null = null;
		if (raw.subSplitKind === "out") {
			const inSplit = newlyInserted.find(
				(s) => s.courseSplitId === cs.id && s.subSplitKind === "in",
			);
			if (inSplit) {
				dwellSeconds = Math.max(
					0,
					Math.round(
						(raw.recordedTimeUtc.getTime() -
							inSplit.absoluteTimeUtc.getTime()) /
							1000,
					),
				);
			}
		}

		let segmentPaceSecondsPerKm: number | null = null;
		if (
			cs.distanceFromStartMeters > lastDistance &&
			elapsedSeconds > lastElapsed
		) {
			const deltaDistKm = (cs.distanceFromStartMeters - lastDistance) / 1000;
			const deltaSec = elapsedSeconds - lastElapsed;
			if (deltaDistKm > 0 && deltaSec > 0) {
				segmentPaceSecondsPerKm = deltaSec / deltaDistKm;
			}
		}

		lastDistance = cs.distanceFromStartMeters;
		lastElapsed = elapsedSeconds;

		const [inserted] = await tx
			.insert(scoredSplitTimes)
			.values({
				entrantId: ent.id,
				courseSplitId: cs.id,
				lap: 1,
				subSplitKind: raw.subSplitKind,
				absoluteTimeUtc: raw.recordedTimeUtc,
				elapsedSeconds,
				dwellSeconds,
				segmentPaceSecondsPerKm,
				dataStatus,
				governingRawEventId: raw.id,
			})
			.returning();

		newlyInserted.push(inserted);
	}

	if (personId) {
		await tx.insert(splitTimeAudits).values({
			entrantId: ent.id,
			splitTimeId: newlyInserted[0]?.id ?? null,
			action: "REBUILT",
			previousState: { count: previousSplits.length },
			newState: { count: newlyInserted.length },
			changedByPersonId: personId,
			changeReason: input.changeReason,
		});
	}

	return newlyInserted.length;
}

/**
 * Deterministic CQRS replay engine:
 * Replays `raw_timing_events` chronologically to derive `scored_split_times`.
 */
export async function rebuildSplits(
	viewer: Viewer,
	input: z.infer<typeof rebuildSplitsInput>,
) {
	if (!input.changeReason || input.changeReason.trim().length < 3) {
		throw new Error("changeReason is mandatory for rebuildSplits");
	}

	const [eventRow] = await db
		.select()
		.from(events)
		.where(eq(events.id, input.eventId))
		.limit(1);

	if (!eventRow) throw notFound();

	await assertAuditPermission(viewer, eventRow.eventGroupId);
	const personId =
		viewer.person?.id ?? (await ensurePersonForUser(viewer.user));

	const splitByCode = await loadSplitsByCode(eventRow.courseId);

	const targetEntrants = await db
		.select()
		.from(entrants)
		.where(
			and(
				eq(entrants.eventId, input.eventId),
				input.entrantId ? eq(entrants.id, input.entrantId) : undefined,
			),
		);

	let totalRebuiltSplits = 0;

	for (const ent of targetEntrants) {
		totalRebuiltSplits += await db.transaction((tx) =>
			rebuildEntrantSplits(tx, {
				eventRow,
				entrant: ent,
				splitByCode,
				personId,
				changeReason: input.changeReason.trim(),
			}),
		);
	}

	return {
		rebuiltEntrantsCount: targetEntrants.length,
		rebuiltSplitsCount: totalRebuiltSplits,
	};
}

// ----------------------------------------------------------------------------
// POST-RACE CLOSEOUT & EXPORTS
// ----------------------------------------------------------------------------

/**
 * Sweeps all remaining `in_progress` or unaccounted `retired` entrants to `dnf` or `dns`.
 */
export async function establishDrops(
	viewer: Viewer,
	input: z.infer<typeof establishDropsInput>,
) {
	const [eventRow] = await db
		.select()
		.from(events)
		.where(eq(events.id, input.eventId))
		.limit(1);

	if (!eventRow) throw notFound();

	await assertAuditPermission(viewer, eventRow.eventGroupId);

	// Find active or retired entrants to sweep
	const candidates = await db
		.select({ id: entrants.id, status: entrants.status })
		.from(entrants)
		.where(
			and(
				eq(entrants.eventId, input.eventId),
				sql`${entrants.status} IN ('in_progress', 'retired')`,
			),
		);

	if (candidates.length === 0) {
		return { sweptCount: 0 };
	}

	const candidateIds = candidates.map((c) => c.id);
	await db
		.update(entrants)
		.set({ status: input.defaultStatus })
		.where(inArray(entrants.id, candidateIds));

	return { sweptCount: candidateIds.length };
}

/**
 * 1-Click "Certify Official Results":
 * - Locks all splits to `confirmed`
 * - Writes `split_time_audits`
 * - Writes completed finishes/DNFs to `person_race_history`
 * - Refreshes `person_historical_summaries`
 */
export async function certifyOfficialResults(
	viewer: Viewer,
	input: z.infer<typeof certifyOfficialResultsInput>,
) {
	const [eventRow] = await db
		.select()
		.from(events)
		.where(eq(events.id, input.eventId))
		.limit(1);

	if (!eventRow) throw notFound();

	const [groupRow] = await db
		.select()
		.from(eventGroups)
		.where(eq(eventGroups.id, eventRow.eventGroupId))
		.limit(1);

	const [courseRow] = await db
		.select()
		.from(courses)
		.where(eq(courses.id, eventRow.courseId))
		.limit(1);

	await assertAuditPermission(viewer, eventRow.eventGroupId);
	const personId =
		viewer.person?.id ?? (await ensurePersonForUser(viewer.user));

	// Load all entrants in event
	const entrantsRows = await db
		.select()
		.from(entrants)
		.where(eq(entrants.eventId, input.eventId));

	const entrantIds = entrantsRows.map((e) => e.id);

	const places = await rankEventFinishers(
		eventRow.id,
		groupRow.discipline === "tsd_regularity",
	);

	// All-or-nothing: a failure part-way must not leave results half-certified.
	await db.transaction(async (tx) => {
		if (entrantIds.length > 0) {
			// 1. Lock all splits to confirmed
			await tx
				.update(scoredSplitTimes)
				.set({ dataStatus: "confirmed", updatedAt: new Date() })
				.where(inArray(scoredSplitTimes.entrantId, entrantIds));

			// 2. Load latest scored split per entrant for finish times
			const allSplits = await tx
				.select()
				.from(scoredSplitTimes)
				.where(inArray(scoredSplitTimes.entrantId, entrantIds))
				.orderBy(asc(scoredSplitTimes.elapsedSeconds));

			const splitByEntrant = new Map<string, typeof allSplits>();
			for (const s of allSplits) {
				const list = splitByEntrant.get(s.entrantId) ?? [];
				list.push(s);
				splitByEntrant.set(s.entrantId, list);
			}

			// Write audit trail for first split
			if (allSplits.length > 0) {
				await tx.insert(splitTimeAudits).values({
					entrantId: allSplits[0].entrantId,
					splitTimeId: allSplits[0].id,
					action: "CONFIRMED",
					previousState: { totalConfirmed: allSplits.length },
					newState: { dataStatus: "confirmed" },
					changedByPersonId: personId,
					changeReason: "Official race results certified by timing steward",
				});
			}

			// 3. Write finishes and DNFs into person_race_history & refresh historical summaries
			const raceName = `${groupRow.name} - ${eventRow.name}`;
			const raceDate = groupRow.startDate.toISOString().substring(0, 10);

			for (const ent of entrantsRows) {
				const runnerSplits = splitByEntrant.get(ent.id) ?? [];
				const lastSplit = runnerSplits[runnerSplits.length - 1];
				const elapsedSec = lastSplit?.elapsedSeconds ?? null;

				const raceStatus =
					ent.status === "finished"
						? ("finished" as const)
						: ent.status === "dnf"
							? ("dnf" as const)
							: ("unknown" as const);

				if (raceStatus === "finished" || raceStatus === "dnf") {
					// Check for existing history entry
					const [existingHist] = await tx
						.select({ id: personRaceHistory.id })
						.from(personRaceHistory)
						.where(
							and(
								eq(personRaceHistory.personId, ent.personId),
								eq(personRaceHistory.raceName, raceName),
								eq(personRaceHistory.raceDate, raceDate),
							),
						)
						.limit(1);

					if (!existingHist) {
						await tx.insert(personRaceHistory).values({
							personId: ent.personId,
							platform: "custom",
							raceName,
							raceDate,
							distanceMeters: courseRow?.distanceMeters ?? null,
							distanceLabel: formatDistanceLabel(courseRow?.distanceMeters),
							elevationGainMeters: courseRow?.elevationGainMeters ?? null,
							elapsedSeconds: elapsedSec ? Math.floor(elapsedSec) : null,
							finishTimeFormatted: formatElapsedHms(elapsedSec),
							overallPlace: places.get(ent.id)?.overallPlace ?? null,
							genderPlace: places.get(ent.id)?.genderPlace ?? null,
							categoryPlace: places.get(ent.id)?.divisionPlace ?? null,
							status: raceStatus,
						});
					}

					// Refresh person_historical_summaries
					const allHist = await tx
						.select()
						.from(personRaceHistory)
						.where(eq(personRaceHistory.personId, ent.personId));

					const totalRaces = allHist.length;
					const totalFinishes = allHist.filter(
						(h) => h.status === "finished",
					).length;
					const totalDnfs = allHist.filter((h) => h.status === "dnf").length;
					const dnfRate = totalRaces > 0 ? totalDnfs / totalRaces : 0;
					const maxDist = Math.max(
						...allHist.map((h) => h.distanceMeters ?? 0),
						0,
					);
					const maxElev = Math.max(
						...allHist.map((h) => h.elevationGainMeters ?? 0),
						0,
					);

					const summary = {
						totalRaces,
						totalFinishes,
						totalDnfs,
						dnfRate,
						maxDistanceMeters: maxDist,
						maxElevationGainMeters: maxElev,
					};
					await tx
						.insert(personHistoricalSummaries)
						.values({ personId: ent.personId, ...summary })
						.onConflictDoUpdate({
							target: personHistoricalSummaries.personId,
							set: summary,
						});
				}
			}
		}
	});

	return {
		success: true,
		certifiedEntrantsCount: entrantsRows.length,
	};
}

/**
 * Serializes race results into UltraSignup, ITRA, or Standard ChekkPoint CSV format.
 */
export async function exportResultsData(
	viewer: Viewer,
	input: z.infer<typeof exportResultsInput>,
) {
	const [eventRow] = await db
		.select()
		.from(events)
		.where(eq(events.id, input.eventId))
		.limit(1);

	if (!eventRow) throw notFound();

	const [groupRow] = await db
		.select()
		.from(eventGroups)
		.where(eq(eventGroups.id, eventRow.eventGroupId))
		.limit(1);

	await assertAuditPermission(viewer, eventRow.eventGroupId);

	// Load entrants with people
	const entrantsRows = await db
		.select({
			id: entrants.id,
			competitorNumber: entrants.competitorNumber,
			gender: people.gender,
			birthdate: people.birthdate,
			address: people.address,
			division: entrants.division,
			status: entrants.status,
			firstName: people.firstName,
			lastName: people.lastName,
		})
		.from(entrants)
		.innerJoin(people, eq(people.id, entrants.personId))
		.where(eq(entrants.eventId, input.eventId))
		.orderBy(asc(entrants.competitorNumber));
	const places = await rankEventFinishers(
		input.eventId,
		groupRow.discipline === "tsd_regularity",
	);
	const placeOf = (id: string) =>
		places.get(id)?.overallPlace ?? Number.POSITIVE_INFINITY;
	entrantsRows.sort((a, b) => placeOf(a.id) - placeOf(b.id));

	const entrantIds = entrantsRows.map((e) => e.id);

	// Load latest scored split per entrant for total time & penalties
	const splits =
		entrantIds.length > 0
			? await db
					.select()
					.from(scoredSplitTimes)
					.where(inArray(scoredSplitTimes.entrantId, entrantIds))
					.orderBy(asc(scoredSplitTimes.elapsedSeconds))
			: [];

	const splitsByEntrant = new Map<string, typeof splits>();
	for (const s of splits) {
		const list = splitsByEntrant.get(s.entrantId) ?? [];
		list.push(s);
		splitsByEntrant.set(s.entrantId, list);
	}

	const exportRunners: OfficialExportRunner[] = entrantsRows.map((ent) => {
		const runnerSplits = splitsByEntrant.get(ent.id) ?? [];
		const lastSplit = runnerSplits[runnerSplits.length - 1];
		const penaltyPoints = runnerSplits.reduce(
			(sum, s) => sum + s.penaltyPoints,
			0,
		);

		return {
			place: places.get(ent.id)?.overallPlace ?? null,
			bib: ent.competitorNumber,
			firstName: ent.firstName,
			lastName: ent.lastName ?? "",
			age: ageOn(ent.birthdate, eventRow.scheduledStart),
			gender: ent.gender,
			birthDate: ent.birthdate,
			nationality: ent.address?.country || "USA",
			city: ent.address?.city ?? null,
			state: ent.address?.state ?? null,
			totalElapsedSeconds: lastSplit?.elapsedSeconds ?? null,
			status: ent.status,
			division: ent.division,
			penaltyPoints: penaltyPoints > 0 ? penaltyPoints : null,
		};
	});

	let csvString = "";
	if (input.format === "ultrasignup") {
		csvString = formatUltraSignupCsv(exportRunners);
	} else if (input.format === "itra") {
		csvString = formatItraCsv(exportRunners);
	} else {
		csvString = formatStandardCsv(exportRunners);
	}

	const filename = `${groupRow.slug}-${eventRow.name.toLowerCase().replace(/\s+/g, "-")}-${input.format}.csv`;

	return {
		csv: csvString,
		filename,
		rowCount: exportRunners.length,
	};
}

/**
 * An official's verdict on a time from an offline logbook. Accepting scores it
 * like any other punch; rejecting keeps it on record, void.
 */
export async function reviewLogbookPunch(
	viewer: Viewer,
	input: z.infer<typeof reviewLogbookInput>,
) {
	const [raw] = await db
		.select()
		.from(rawTimingEvents)
		.where(eq(rawTimingEvents.id, input.rawEventId))
		.limit(1);
	if (!raw) throw notFound();
	await assertAuditPermission(viewer, raw.eventGroupId);
	if (raw.status !== "pending_review") {
		throw new Error("This time has already been reviewed");
	}
	const personId =
		viewer.person?.id ?? (await ensurePersonForUser(viewer.user));
	const reviewer = viewer.user.name || viewer.user.email;
	const note = (verdict: string) =>
		`${raw.auditNote ? `${raw.auditNote}; ` : ""}${verdict} by ${reviewer}`;

	if (input.decision === "reject") {
		await db
			.update(rawTimingEvents)
			.set({
				status: "rejected_invalid",
				auditNote: note("Logbook time rejected"),
			})
			.where(eq(rawTimingEvents.id, raw.id));
		return { status: "rejected_invalid" as const };
	}

	const [row] = await db
		.select({ entrant: entrants, event: events })
		.from(entrants)
		.innerJoin(events, eq(events.id, entrants.eventId))
		.where(
			and(
				eq(events.eventGroupId, raw.eventGroupId),
				eq(entrants.competitorNumber, raw.competitorNumber),
			),
		)
		.limit(1);
	if (!row) {
		throw new Error(
			`No runner has bib ${raw.competitorNumber}, so it can't be accepted. Reject it and add the right bib's time by hand.`,
		);
	}
	const splitByCode = await loadSplitsByCode(row.event.courseId);
	if (!splitByCode.has(raw.timingPointCode.toUpperCase())) {
		throw new Error(
			`${raw.timingPointCode} isn't a station on ${row.event.name}, so it can't be accepted. Reject it and add the time by hand.`,
		);
	}
	await db.transaction(async (tx) => {
		await tx
			.update(rawTimingEvents)
			.set({ status: "matched", auditNote: note("Logbook time accepted") })
			.where(eq(rawTimingEvents.id, raw.id));
		await rebuildEntrantSplits(tx, {
			eventRow: row.event,
			entrant: row.entrant,
			splitByCode,
			personId,
			changeReason: `Accepted logbook time ${raw.timingPointCode} ${raw.subSplitKind}`,
		});
	});
	return { status: "matched" as const };
}
