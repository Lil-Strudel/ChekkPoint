import type { SubSplitKind } from "./field-ops.shared";

export interface LocalPunch {
	id: string;
	stationCode: string;
	bibNumber: string;
	subSplitKind: SubSplitKind;
	withPacer: boolean;
	recordedTimeUtc: Date;
	synced: boolean;
	error?: string;
}

const SENT_PUNCHES_KEPT = 50;

const KEY_PREFIX = "chekkpoint:logger-punches:";

// Keyed by user so a shared device never replays one volunteer's punches
// under the next volunteer's session.
const storageKey = (userId: string, eventGroupId: string) =>
	`${KEY_PREFIX}${userId}:${eventGroupId}`;

export function loadPunches(
	userId: string,
	eventGroupId: string,
): LocalPunch[] {
	try {
		const raw = localStorage.getItem(storageKey(userId, eventGroupId));
		if (!raw) return [];
		const stored: Array<
			Omit<LocalPunch, "recordedTimeUtc"> & { recordedTimeUtc: string }
		> = JSON.parse(raw);
		return stored.map((p) => ({
			...p,
			recordedTimeUtc: new Date(p.recordedTimeUtc),
		}));
	} catch {
		return [];
	}
}

export function savePunches(
	userId: string,
	eventGroupId: string,
	punches: LocalPunch[],
) {
	try {
		localStorage.setItem(
			storageKey(userId, eventGroupId),
			JSON.stringify(punches),
		);
	} catch {
		// Storage can be full or disabled (private mode); the in-memory list still works.
	}
}

/** Newest first. Unsent punches are never dropped, however many there are. */
export function trimPunches(punches: LocalPunch[]): LocalPunch[] {
	let sentKept = 0;
	return punches.filter((p) => !p.synced || sentKept++ < SENT_PUNCHES_KEPT);
}

/** Removes outboxes saved before they were keyed by user: their owner is unknown. */
export function removeUnownedPunchOutboxes() {
	try {
		const unowned = Object.keys(localStorage).filter(
			(key) =>
				key.startsWith(KEY_PREFIX) &&
				!key.slice(KEY_PREFIX.length).includes(":"),
		);
		for (const key of unowned) localStorage.removeItem(key);
	} catch {
		// Storage disabled: nothing was saved.
	}
}
