import { createServerFn } from "@tanstack/solid-start";
import { authMiddleware } from "../auth/middleware";
import { fieldAuthMiddleware } from "./field-auth.middleware";
import {
	createJoinLink,
	forgetDevice,
	getDeviceGrantInfo,
	joinStation,
	listFieldDevices,
	listPreparableEventGroups,
	prepareDevice,
	revokeDeviceGrant,
	revokeJoinLink,
} from "./field-device.server";
import {
	createJoinLinkInput,
	eventGroupIdInput,
	joinStationInput,
	prepareDeviceInput,
	revokeInput,
} from "./field-device.shared";

export const getPreparableEventGroups = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(({ context }) => listPreparableEventGroups(context.viewer));

export const prepareThisDevice = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(prepareDeviceInput)
	.handler(({ context, data }) => prepareDevice(context.viewer, data));

export const joinStationWithLink = createServerFn({ method: "POST" })
	.validator(joinStationInput)
	.handler(({ data }) => joinStation(data));

export const getThisDeviceGrant = createServerFn({ method: "GET" })
	.middleware([fieldAuthMiddleware])
	.handler(({ context }) => getDeviceGrantInfo(context.actor));

export const forgetThisDevice = createServerFn({ method: "POST" })
	.middleware([fieldAuthMiddleware])
	.handler(({ context }) => forgetDevice(context.actor));

export const getFieldDevices = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(eventGroupIdInput)
	.handler(({ context, data }) =>
		listFieldDevices(context.viewer, data.eventGroupId),
	);

export const createStationLink = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(createJoinLinkInput)
	.handler(({ context, data }) => createJoinLink(context.viewer, data));

export const revokeStationLink = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(revokeInput)
	.handler(({ context, data }) => revokeJoinLink(context.viewer, data));

export const revokeFieldDevice = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(revokeInput)
	.handler(({ context, data }) => revokeDeviceGrant(context.viewer, data));
