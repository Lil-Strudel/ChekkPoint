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

const storageKey = (eventGroupId: string) =>
	`chekkpoint:logger-punches:${eventGroupId}`;

export function loadPunches(eventGroupId: string): LocalPunch[] {
	try {
		const raw = localStorage.getItem(storageKey(eventGroupId));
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

export function savePunches(eventGroupId: string, punches: LocalPunch[]) {
	try {
		localStorage.setItem(storageKey(eventGroupId), JSON.stringify(punches));
	} catch {
		// Storage can be full or disabled (private mode); the in-memory list still works.
	}
}

/** Newest first. Unsent punches are never dropped, however many there are. */
export function trimPunches(punches: LocalPunch[]): LocalPunch[] {
	let sentKept = 0;
	return punches.filter((p) => !p.synced || sentKept++ < SENT_PUNCHES_KEPT);
}
