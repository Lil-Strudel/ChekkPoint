import type { StaffRole } from "../db/schema.ts";
import { type OrgRole, orgRolesCan } from "./access.ts";

export type EventGroupAccess = {
	organizationId: string;
	orgRoles: OrgRole[];
	staffRoles: StaffRole[];
	timingPointIds: string[];
};

export function canManageStaff(access: EventGroupAccess) {
	return orgRolesCan(access.orgRoles, "staff", "assign");
}

export function canRecordAt(access: EventGroupAccess, timingPointId: string) {
	if (orgRolesCan(access.orgRoles, "timing", "record")) return true;
	if (access.staffRoles.includes("official")) return true;
	const stationed =
		access.staffRoles.includes("volunteer") ||
		access.staffRoles.includes("checkpoint_captain");
	return stationed && access.timingPointIds.includes(timingPointId);
}

export function canReportDropAt(
	access: EventGroupAccess,
	timingPointId?: string,
) {
	if (timingPointId) return canRecordAt(access, timingPointId);
	return (
		orgRolesCan(access.orgRoles, "timing", "record") ||
		access.staffRoles.includes("official") ||
		access.staffRoles.includes("checkpoint_captain")
	);
}

export function canCheckInEntrants(access: EventGroupAccess) {
	return (
		orgRolesCan(access.orgRoles, "entrant", "update") ||
		orgRolesCan(access.orgRoles, "timing", "record") ||
		access.staffRoles.includes("official") ||
		access.staffRoles.includes("checkpoint_captain")
	);
}

const RESULT_STATUSES: readonly string[] = ["finished", "dq"];

export function canSetEntrantStatus(access: EventGroupAccess, status: string) {
	if (!RESULT_STATUSES.includes(status)) return true;
	return (
		orgRolesCan(access.orgRoles, "timing", "confirm") ||
		access.staffRoles.includes("official")
	);
}
