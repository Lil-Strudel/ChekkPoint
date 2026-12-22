import * as z from "zod";

/** Messages the field outbox treats as "keep the write queued until access is restored". */
export const FIELD_AUTH_ERRORS = {
	signInRequired: "Sign in required",
	deviceExpired: "Device access expired",
	deviceRevoked: "Device access revoked",
} as const;

export const FIELD_AUTH_ERROR_PATTERN = new RegExp(
	Object.values(FIELD_AUTH_ERRORS).join("|"),
	"i",
);

export const deviceLabel = z.string().trim().min(1).max(80);

export const prepareDeviceInput = z.object({
	eventGroupId: z.uuid(),
	label: deviceLabel,
});

export const joinStationInput = z.object({
	code: z.string().min(10).max(200),
	label: deviceLabel,
});

export const stationPin = z
	.string()
	.regex(/^\d{4,8}$/, "Use 4 to 8 digits")
	.optional();

export const createJoinLinkInput = z.object({
	eventGroupId: z.uuid(),
	label: z.string().trim().min(1).max(80),
	timingPointIds: z.array(z.uuid()).min(1),
	pin: stationPin,
});

export const eventGroupIdInput = z.object({ eventGroupId: z.uuid() });

export const revokeInput = z.object({ eventGroupId: z.uuid(), id: z.uuid() });

export interface FieldStation {
	id: string;
	code: string;
	name: string;
}

export interface DeviceGrantInfo {
	grantId: string;
	kind: "personal" | "station";
	label: string;
	eventGroup: {
		id: string;
		name: string;
		slug: string;
		organizationName: string;
		organizationSlug: string;
		timeZone: string;
		startDate: string;
		endDate: string;
	};
	stations: FieldStation[];
	expiresAt: string;
	/** Who the device belongs to (personal grants): the default operator. */
	person: { id: string; name: string } | null;
	/** A station PIN, checked on the device when the operator changes. */
	pin: { salt: string; hash: string } | null;
}

export interface PreparedDevice {
	token: string;
	grant: DeviceGrantInfo;
}

/** Both the server (storing the hash) and the device (checking it offline) use this. */
export async function hashStationPin(salt: string, pin: string) {
	const bytes = new TextEncoder().encode(`${salt}:${pin}`);
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return Array.from(new Uint8Array(digest), (b) =>
		b.toString(16).padStart(2, "0"),
	).join("");
}
