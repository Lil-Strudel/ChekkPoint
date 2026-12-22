import { createServerFn } from "@tanstack/solid-start";
import { authMiddleware } from "../auth/middleware";
import { sessionActor } from "./field-device.server";
import {
	getAllStationsCustodyData,
	getEntrantEmergencyDossier,
	getFieldLoggerData,
	getNetControlSarData,
	getRawTimingStreamData,
	getStationCrossCheckData,
	ingestMt63RadioBlock,
	recordQuickStationAction,
	recordStationSplit,
	reportRunnerDrop,
	simulateHardwarePulse,
} from "./field-ops.server";
import {
	emergencyDossierInput,
	eventGroupSlugParams,
	ingestMt63RadioBlockInput,
	quickActionSplitInput,
	rawStreamParams,
	recordStationSplitInput,
	reportRunnerDropInput,
	sarParams,
	simulateTestPulseInput,
	stationParams,
} from "./field-ops.shared";

export const getAllStationsCustody = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(eventGroupSlugParams)
	.handler(({ context, data }) =>
		getAllStationsCustodyData(context.viewer, data.slug, data.eventGroupSlug),
	);

export const getFieldLogger = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(eventGroupSlugParams)
	.handler(({ context, data }) =>
		getFieldLoggerData(context.viewer, data.slug, data.eventGroupSlug),
	);

export const getStationCrossCheck = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(stationParams)
	.handler(({ context, data }) =>
		getStationCrossCheckData(
			context.viewer,
			data.slug,
			data.eventGroupSlug,
			data.timingPointId,
		),
	);

export const getNetControlSar = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(sarParams)
	.handler(({ context, data }) =>
		getNetControlSarData(
			context.viewer,
			data.slug,
			data.eventGroupSlug,
			data.eventId,
		),
	);

export const getEmergencyDossier = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(emergencyDossierInput)
	.handler(async ({ context, data }) => {
		return getEntrantEmergencyDossier(
			context.viewer,
			data.eventGroupId,
			data.entrantId,
		);
	});

export const getRawTimingStream = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(rawStreamParams)
	.handler(({ context, data }) =>
		getRawTimingStreamData(context.viewer, data.slug, data.eventGroupSlug, {
			status: data.status,
			limit: data.limit,
			offset: data.offset,
		}),
	);

export const recordSplit = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(recordStationSplitInput)
	.handler(({ context, data }) =>
		recordStationSplit(sessionActor(context.viewer), data),
	);

export const recordQuickAction = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(quickActionSplitInput)
	.handler(({ context, data }) =>
		recordQuickStationAction(context.viewer, data),
	);

export const recordDrop = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(reportRunnerDropInput)
	.handler(({ context, data }) =>
		reportRunnerDrop(sessionActor(context.viewer), data),
	);

export const ingestMt63Block = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(ingestMt63RadioBlockInput)
	.handler(({ context, data }) => ingestMt63RadioBlock(context.viewer, data));

export const simulatePulse = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(simulateTestPulseInput)
	.handler(({ context, data }) => simulateHardwarePulse(context.viewer, data));
