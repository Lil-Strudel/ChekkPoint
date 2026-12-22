import { createServerFn } from "@tanstack/solid-start";
import { fieldAuthMiddleware } from "./field-auth.middleware";
import {
	getEventPack,
	markRejections,
	voidFieldPunch,
} from "./field-data.server";
import {
	eventPackInput,
	fieldDropInput,
	fieldPunchInput,
	voidPunchInput,
} from "./field-data.shared";
import { recordStationSplit, reportRunnerDrop } from "./field-ops.server";

export const getFieldEventPack = createServerFn({ method: "GET" })
	.middleware([fieldAuthMiddleware])
	.validator(eventPackInput)
	.handler(({ context, data }) =>
		getEventPack(context.actor, data.eventGroupId),
	);

export const recordFieldPunch = createServerFn({ method: "POST" })
	.middleware([fieldAuthMiddleware])
	.validator(fieldPunchInput)
	.handler(({ context, data }) =>
		markRejections(() => recordStationSplit(context.actor, data)),
	);

export const voidFieldPunchFn = createServerFn({ method: "POST" })
	.middleware([fieldAuthMiddleware])
	.validator(voidPunchInput)
	.handler(({ context, data }) =>
		markRejections(() => voidFieldPunch(context.actor, data)),
	);

export const recordFieldDrop = createServerFn({ method: "POST" })
	.middleware([fieldAuthMiddleware])
	.validator(fieldDropInput)
	.handler(({ context, data }) =>
		markRejections(() => reportRunnerDrop(context.actor, data)),
	);
