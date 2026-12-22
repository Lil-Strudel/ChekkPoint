import "@tanstack/solid-start/server-only";
import { createHash, randomBytes } from "node:crypto";
import { getRequestHeader, getRequestIP } from "@tanstack/solid-start/server";
import { and, asc, desc, eq, gte, isNull } from "drizzle-orm";
import {
	canManageStaff,
	canRecordAt,
	type EventGroupAccess,
} from "../auth/event-group-permissions";
import {
	ForbiddenError,
	getEventGroupAccess,
} from "../auth/permissions.server";
import { loadViewer, type Viewer } from "../auth/session.server";
import { db } from "../db";
import {
	courseSplits,
	eventGroups,
	events,
	type FieldDeviceGrant,
	fieldDeviceGrants,
	fieldJoinLinks,
	organizations,
	people,
	timingPoints,
} from "../db/schema";
import { getRedis } from "../redis";
import {
	type DeviceGrantInfo,
	FIELD_AUTH_ERRORS,
	type FieldStation,
	hashStationPin,
	type PreparedDevice,
} from "./field-device.shared";

const DEVICE_TOKEN_PREFIX = "ckpd_";
const JOIN_CODE_PREFIX = "ckpj_";
// Long enough to cover a race that runs late, short enough that a lost phone stops working.
const GRANT_GRACE_MS = 2 * 24 * 60 * 60_000;
const LAST_SEEN_THROTTLE_MS = 5 * 60_000;

function newSecret(prefix: string) {
	return `${prefix}${randomBytes(32).toString("base64url")}`;
}

function hashSecret(secret: string) {
	return createHash("sha256").update(secret).digest("hex");
}

/** Who is recording: a signed-in person, or a device holding a grant. */
export type FieldActor =
	| { kind: "session"; viewer: Viewer; personId: string | null }
	| { kind: "grant"; grant: FieldDeviceGrant; personId: string | null };

export function sessionActor(viewer: Viewer): FieldActor {
	return { kind: "session", viewer, personId: viewer.person?.id ?? null };
}

async function resolveGrantToken(token: string) {
	const [grant] = await db
		.select()
		.from(fieldDeviceGrants)
		.where(eq(fieldDeviceGrants.tokenHash, hashSecret(token)));
	if (!grant) throw new Error(FIELD_AUTH_ERRORS.deviceRevoked);
	if (grant.revokedAt) throw new Error(FIELD_AUTH_ERRORS.deviceRevoked);
	if (grant.expiresAt.getTime() <= Date.now()) {
		throw new Error(FIELD_AUTH_ERRORS.deviceExpired);
	}
	if (
		!grant.lastSeenAt ||
		Date.now() - grant.lastSeenAt.getTime() > LAST_SEEN_THROTTLE_MS
	) {
		await db
			.update(fieldDeviceGrants)
			.set({ lastSeenAt: new Date() })
			.where(eq(fieldDeviceGrants.id, grant.id));
	}
	return grant;
}

/**
 * A valid device token wins over the session: the device was prepared for one
 * event group and its writes must be attributed to that device even when
 * someone is also signed in in the same browser.
 */
export async function loadFieldActor(): Promise<FieldActor> {
	const authorization = getRequestHeader("authorization");
	const token = authorization?.match(/^Bearer (ckpd_[\w-]+)$/)?.[1];
	if (token) {
		try {
			const grant = await resolveGrantToken(token);
			return { kind: "grant", grant, personId: grant.personId };
		} catch (err) {
			// An ended or removed grant still lets a signed-in staff member sync
			// what the device recorded; their own access is checked per write.
			const viewer = await loadViewer();
			if (viewer) return sessionActor(viewer);
			throw err;
		}
	}
	const viewer = await loadViewer();
	if (!viewer) throw new Error(FIELD_AUTH_ERRORS.signInRequired);
	return sessionActor(viewer);
}

export async function getActorAccess(
	actor: FieldActor,
	eventGroupId: string,
): Promise<EventGroupAccess | null> {
	if (actor.kind === "session") {
		return getEventGroupAccess(actor.viewer, eventGroupId);
	}
	if (actor.grant.eventGroupId !== eventGroupId) return null;
	const [group] = await db
		.select({ organizationId: eventGroups.organizationId })
		.from(eventGroups)
		.where(eq(eventGroups.id, eventGroupId));
	if (!group) return null;
	return {
		organizationId: group.organizationId,
		orgRoles: [],
		staffRoles: ["volunteer"],
		timingPointIds: actor.grant.timingPointIds,
	};
}

/** Timing points used by the event group's courses, in course order. */
export async function listEventGroupStations(
	eventGroupId: string,
): Promise<FieldStation[]> {
	const rows = await db
		.select({
			id: timingPoints.id,
			code: timingPoints.code,
			name: timingPoints.name,
		})
		.from(courseSplits)
		.innerJoin(events, eq(events.courseId, courseSplits.courseId))
		.innerJoin(timingPoints, eq(timingPoints.id, courseSplits.timingPointId))
		.where(eq(events.eventGroupId, eventGroupId))
		.orderBy(asc(courseSplits.distanceFromStartMeters));
	const seen = new Set<string>();
	return rows.filter((row) => !seen.has(row.id) && seen.add(row.id));
}

async function loadEventGroupSummary(eventGroupId: string) {
	const [row] = await db
		.select({
			id: eventGroups.id,
			name: eventGroups.name,
			slug: eventGroups.slug,
			timeZone: eventGroups.timeZone,
			startDate: eventGroups.startDate,
			endDate: eventGroups.endDate,
			organizationName: organizations.name,
			organizationSlug: organizations.slug,
		})
		.from(eventGroups)
		.innerJoin(organizations, eq(organizations.id, eventGroups.organizationId))
		.where(eq(eventGroups.id, eventGroupId));
	if (!row) throw new Error("Event group not found");
	return row;
}

async function describeGrant(
	grant: FieldDeviceGrant,
	pin: DeviceGrantInfo["pin"],
): Promise<DeviceGrantInfo> {
	const group = await loadEventGroupSummary(grant.eventGroupId);
	const allowed = new Set(grant.timingPointIds);
	const stations = (await listEventGroupStations(grant.eventGroupId)).filter(
		(station) => allowed.has(station.id),
	);
	let person: DeviceGrantInfo["person"] = null;
	if (grant.personId) {
		const [row] = await db
			.select({ firstName: people.firstName, lastName: people.lastName })
			.from(people)
			.where(eq(people.id, grant.personId));
		if (row) {
			person = {
				id: grant.personId,
				name: `${row.firstName} ${row.lastName}`.trim(),
			};
		}
	}
	return {
		grantId: grant.id,
		kind: grant.kind,
		label: grant.label,
		eventGroup: {
			...group,
			startDate: group.startDate.toISOString(),
			endDate: group.endDate.toISOString(),
		},
		stations,
		expiresAt: grant.expiresAt.toISOString(),
		person,
		pin,
	};
}

async function joinLinkPin(joinLinkId: string | null) {
	if (!joinLinkId) return null;
	const [link] = await db
		.select({ id: fieldJoinLinks.id, pinHash: fieldJoinLinks.pinHash })
		.from(fieldJoinLinks)
		.where(eq(fieldJoinLinks.id, joinLinkId));
	return link?.pinHash ? { salt: link.id, hash: link.pinHash } : null;
}

/** Event groups the viewer can record at that haven't finished. */
export async function listPreparableEventGroups(viewer: Viewer) {
	const recent = new Date(Date.now() - GRANT_GRACE_MS);
	const groups = await db
		.select({ id: eventGroups.id })
		.from(eventGroups)
		.where(gte(eventGroups.endDate, recent))
		.orderBy(asc(eventGroups.startDate));
	const result = [];
	for (const { id } of groups) {
		const access = await getEventGroupAccess(viewer, id);
		if (!access) continue;
		const summary = await loadEventGroupSummary(id);
		const stations = (await listEventGroupStations(id)).filter((station) =>
			canRecordAt(access, station.id),
		);
		if (stations.length === 0) continue;
		result.push({
			...summary,
			startDate: summary.startDate.toISOString(),
			endDate: summary.endDate.toISOString(),
			stations,
		});
	}
	return result;
}

export async function prepareDevice(
	viewer: Viewer,
	input: { eventGroupId: string; label: string },
): Promise<PreparedDevice> {
	const access = await getEventGroupAccess(viewer, input.eventGroupId);
	if (!access) throw new ForbiddenError("You aren't staff at this event");
	const stations = (await listEventGroupStations(input.eventGroupId)).filter(
		(station) => canRecordAt(access, station.id),
	);
	if (stations.length === 0) {
		throw new ForbiddenError(
			"You aren't assigned to any station at this event yet. Ask the organizer to assign you.",
		);
	}
	const group = await loadEventGroupSummary(input.eventGroupId);
	const token = newSecret(DEVICE_TOKEN_PREFIX);
	const [grant] = await db
		.insert(fieldDeviceGrants)
		.values({
			eventGroupId: input.eventGroupId,
			kind: "personal",
			label: input.label,
			timingPointIds: stations.map((station) => station.id),
			tokenHash: hashSecret(token),
			personId: viewer.person?.id ?? null,
			createdByPersonId: viewer.person?.id ?? null,
			expiresAt: new Date(group.endDate.getTime() + GRANT_GRACE_MS),
		})
		.returning();
	return { token, grant: await describeGrant(grant, null) };
}

async function consumeJoinAttempt() {
	const ip = getRequestIP({ xForwardedFor: true }) ?? "unknown";
	try {
		const redis = await getRedis();
		const key = `field-join:${ip}`;
		const count = await redis.incr(key);
		if (count === 1) await redis.expire(key, 600);
		return count <= 30;
	} catch {
		// A Redis outage shouldn't stop volunteers joining on race morning.
		return true;
	}
}

export async function joinStation(input: {
	code: string;
	label: string;
}): Promise<PreparedDevice> {
	if (!(await consumeJoinAttempt())) {
		throw new Error("Too many attempts. Wait ten minutes and try again.");
	}
	if (!input.code.startsWith(JOIN_CODE_PREFIX)) {
		throw new Error("This station link isn't valid");
	}
	const [link] = await db
		.select()
		.from(fieldJoinLinks)
		.where(eq(fieldJoinLinks.codeHash, hashSecret(input.code)));
	if (!link || link.revokedAt) {
		throw new Error("This station link isn't valid any more");
	}
	if (link.expiresAt.getTime() <= Date.now()) {
		throw new Error("This station link has expired");
	}
	const token = newSecret(DEVICE_TOKEN_PREFIX);
	const [grant] = await db
		.insert(fieldDeviceGrants)
		.values({
			eventGroupId: link.eventGroupId,
			kind: "station",
			label: input.label,
			timingPointIds: link.timingPointIds,
			tokenHash: hashSecret(token),
			joinLinkId: link.id,
			createdByPersonId: link.createdByPersonId,
			expiresAt: link.expiresAt,
		})
		.returning();
	const pin = link.pinHash ? { salt: link.id, hash: link.pinHash } : null;
	return { token, grant: await describeGrant(grant, pin) };
}

export async function getDeviceGrantInfo(actor: FieldActor) {
	if (actor.kind !== "grant") {
		throw new Error(FIELD_AUTH_ERRORS.deviceRevoked);
	}
	return describeGrant(actor.grant, await joinLinkPin(actor.grant.joinLinkId));
}

export async function forgetDevice(actor: FieldActor) {
	if (actor.kind !== "grant") return;
	await db
		.update(fieldDeviceGrants)
		.set({ revokedAt: new Date() })
		.where(eq(fieldDeviceGrants.id, actor.grant.id));
}

async function requireStaffManager(viewer: Viewer, eventGroupId: string) {
	const access = await getEventGroupAccess(viewer, eventGroupId);
	if (!access || !canManageStaff(access)) throw new ForbiddenError();
	return access;
}

export async function listFieldDevices(viewer: Viewer, eventGroupId: string) {
	await requireStaffManager(viewer, eventGroupId);
	const links = await db
		.select({
			id: fieldJoinLinks.id,
			label: fieldJoinLinks.label,
			timingPointIds: fieldJoinLinks.timingPointIds,
			hasPin: fieldJoinLinks.pinHash,
			expiresAt: fieldJoinLinks.expiresAt,
			createdAt: fieldJoinLinks.createdAt,
		})
		.from(fieldJoinLinks)
		.where(
			and(
				eq(fieldJoinLinks.eventGroupId, eventGroupId),
				isNull(fieldJoinLinks.revokedAt),
			),
		)
		.orderBy(desc(fieldJoinLinks.createdAt));
	const grants = await db
		.select({
			id: fieldDeviceGrants.id,
			kind: fieldDeviceGrants.kind,
			label: fieldDeviceGrants.label,
			timingPointIds: fieldDeviceGrants.timingPointIds,
			personFirstName: people.firstName,
			personLastName: people.lastName,
			expiresAt: fieldDeviceGrants.expiresAt,
			lastSeenAt: fieldDeviceGrants.lastSeenAt,
			createdAt: fieldDeviceGrants.createdAt,
		})
		.from(fieldDeviceGrants)
		.leftJoin(people, eq(people.id, fieldDeviceGrants.personId))
		.where(
			and(
				eq(fieldDeviceGrants.eventGroupId, eventGroupId),
				isNull(fieldDeviceGrants.revokedAt),
			),
		)
		.orderBy(desc(fieldDeviceGrants.createdAt));
	return {
		stations: await listEventGroupStations(eventGroupId),
		links: links.map(({ hasPin, ...link }) => ({
			...link,
			hasPin: Boolean(hasPin),
		})),
		devices: grants.map(({ personFirstName, personLastName, ...grant }) => ({
			...grant,
			personName: personFirstName
				? `${personFirstName} ${personLastName}`.trim()
				: null,
		})),
	};
}

export async function createJoinLink(
	viewer: Viewer,
	input: {
		eventGroupId: string;
		label: string;
		timingPointIds: string[];
		pin?: string;
	},
) {
	await requireStaffManager(viewer, input.eventGroupId);
	const stationIds = new Set(
		(await listEventGroupStations(input.eventGroupId)).map((s) => s.id),
	);
	if (!input.timingPointIds.every((id) => stationIds.has(id))) {
		throw new Error("Pick stations on this event's courses");
	}
	const group = await loadEventGroupSummary(input.eventGroupId);
	const code = newSecret(JOIN_CODE_PREFIX);
	const id = crypto.randomUUID();
	await db.insert(fieldJoinLinks).values({
		id,
		eventGroupId: input.eventGroupId,
		label: input.label,
		timingPointIds: input.timingPointIds,
		codeHash: hashSecret(code),
		pinHash: input.pin ? await hashStationPin(id, input.pin) : null,
		createdByPersonId: viewer.person?.id ?? null,
		expiresAt: new Date(group.endDate.getTime() + GRANT_GRACE_MS),
	});
	return { id, code };
}

export async function revokeJoinLink(
	viewer: Viewer,
	input: { eventGroupId: string; id: string },
) {
	await requireStaffManager(viewer, input.eventGroupId);
	await db
		.update(fieldJoinLinks)
		.set({ revokedAt: new Date() })
		.where(
			and(
				eq(fieldJoinLinks.id, input.id),
				eq(fieldJoinLinks.eventGroupId, input.eventGroupId),
			),
		);
}

export async function revokeDeviceGrant(
	viewer: Viewer,
	input: { eventGroupId: string; id: string },
) {
	await requireStaffManager(viewer, input.eventGroupId);
	await db
		.update(fieldDeviceGrants)
		.set({ revokedAt: new Date() })
		.where(
			and(
				eq(fieldDeviceGrants.id, input.id),
				eq(fieldDeviceGrants.eventGroupId, input.eventGroupId),
			),
		);
}
