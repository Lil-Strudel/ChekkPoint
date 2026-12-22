import "@tanstack/solid-start/server-only";
import * as z from "zod";
import { ForbiddenError } from "../auth/permissions.server";
import { proxyShape } from "../electric/proxy";
import { fieldShapeScope } from "./field-data.server";
import { loadFieldActor } from "./field-device.server";

export const PUNCH_COLUMNS = [
	"id",
	"event_group_id",
	"competitor_number",
	"timing_point_code",
	"sub_split_kind",
	"recorded_time_utc",
	"source",
	"source_device_id",
	"recorded_by_person_id",
	"source_operator",
	"with_pacer",
	"client_punch_id",
	"status",
	"audit_note",
	"created_at",
];

// No medical, contact or emergency columns: shared station devices hold this.
export const ENTRANT_COLUMNS = [
	"id",
	"event_id",
	"competitor_number",
	"status",
	"scheduled_start_time",
	"actual_start_time",
	"dropped_split_id",
	"drop_reason",
];

const NO_EVENT = "00000000-0000-0000-0000-000000000000";

async function authorize(request: Request) {
	const eventGroupId = z
		.uuid()
		.safeParse(new URL(request.url).searchParams.get("eventGroupId"));
	if (!eventGroupId.success) {
		return { error: new Response("eventGroupId required", { status: 400 }) };
	}
	try {
		const actor = await loadFieldActor();
		const eventIds = await fieldShapeScope(actor, eventGroupId.data);
		return { eventGroupId: eventGroupId.data, eventIds };
	} catch (err) {
		const status = err instanceof ForbiddenError ? 403 : 401;
		const message = err instanceof Error ? err.message : "Unauthorized";
		return { error: new Response(message, { status }) };
	}
}

export async function proxyFieldPunches(request: Request) {
	const scope = await authorize(request);
	if ("error" in scope) return scope.error;
	return proxyShape(request, "raw_timing_events", {
		where: "event_group_id = $1",
		params: [scope.eventGroupId],
		columns: PUNCH_COLUMNS,
	});
}

export async function proxyFieldEntrants(request: Request) {
	const scope = await authorize(request);
	if ("error" in scope) return scope.error;
	const eventIds = scope.eventIds.length > 0 ? scope.eventIds : [NO_EVENT];
	return proxyShape(request, "entrants", {
		where: `event_id IN (${eventIds.map((_, i) => `$${i + 1}`).join(", ")})`,
		params: eventIds,
		columns: ENTRANT_COLUMNS,
	});
}
