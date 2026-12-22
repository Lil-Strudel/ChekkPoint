import { createServerFn } from "@tanstack/solid-start";
import { reviewLogbookPunch } from "../audit/audit.server";
import { authMiddleware } from "../auth/middleware";
import { fieldAuthMiddleware } from "./field-auth.middleware";
import {
	getEventPack,
	markRejections,
	uploadLogbook,
	voidFieldPunch,
} from "./field-data.server";
import {
	eventPackInput,
	fieldDropInput,
	fieldPunchInput,
	reviewLogbookInput,
	uploadLogbookInput,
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

export const uploadFieldLogbook = createServerFn({ method: "POST" })
	.middleware([fieldAuthMiddleware])
	.validator(uploadLogbookInput)
	.handler(({ context, data }) => uploadLogbook(context.actor, data));

export const reviewLogbookPunchFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(reviewLogbookInput)
	.handler(({ context, data }) => reviewLogbookPunch(context.viewer, data));
