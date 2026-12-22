import { createSignal } from "solid-js";
import { createIdbStore } from "~/lib/idb-kv";
import { device } from "./device-state";
import type { PunchKind } from "./eta";
import { uploadFieldLogbook } from "./field-data.functions";
import type { LogbookEntry } from "./field-data.shared";

/**
 * A paper-log substitute for a device that was never set up: times stay on the
 * device until it gets access, then go to race control as unverified.
 */
export interface Logbook {
	stationCode: string;
	operator: string;
	startedAt: string;
	entries: LogbookEntry[];
}

const store = createIdbStore("chekkpoint-field-logbook");
const KEY = "logbook";
const [logbook, setLogbook] = createSignal<Logbook | null>(null);
const [logbookUploading, setLogbookUploading] = createSignal(false);
const [logbookUploadError, setLogbookUploadError] = createSignal<string | null>(
	null,
);

export { logbook, logbookUploadError, logbookUploading };

async function save(next: Logbook | null) {
	setLogbook(next);
	if (next) await store.set(KEY, next);
	else await store.delete(KEY);
}

export async function loadLogbook() {
	setLogbook((await store.get<Logbook>(KEY)) ?? null);
}

export function startLogbook(stationCode: string, operator: string) {
	return save({
		stationCode: stationCode.trim().toUpperCase(),
		operator: operator.trim(),
		startedAt: new Date().toISOString(),
		entries: logbook()?.entries ?? [],
	});
}

export function recordInLogbook(bib: string, kind: PunchKind) {
	const current = logbook();
	if (!current) return;
	const entry: LogbookEntry = {
		id: crypto.randomUUID(),
		stationCode: current.stationCode,
		competitorNumber: bib.trim(),
		subSplitKind: kind,
		recordedTimeUtc: new Date().toISOString(),
		operator: current.operator,
	};
	return save({ ...current, entries: [entry, ...current.entries] });
}

export function removeFromLogbook(id: string) {
	const current = logbook();
	if (!current) return;
	return save({
		...current,
		entries: current.entries.filter((e) => e.id !== id),
	});
}

/** Ends an empty logbook; one with unsent times can't be closed by accident. */
export function closeLogbook() {
	if ((logbook()?.entries.length ?? 0) > 0) return;
	return save(null);
}

/** Sends waiting times once this device has access. Safe to call often. */
export async function uploadLogbookIfReady() {
	const current = logbook();
	const eventGroupId = device()?.grant.eventGroup.id;
	if (!current || current.entries.length === 0 || !eventGroupId) return;
	if (!navigator.onLine || logbookUploading()) return;
	setLogbookUploading(true);
	try {
		const sent = current.entries;
		await uploadFieldLogbook({ data: { eventGroupId, entries: sent } });
		const sentIds = new Set(sent.map((e) => e.id));
		const latest = logbook() ?? current;
		const remaining = latest.entries.filter((e) => !sentIds.has(e.id));
		await save(remaining.length > 0 ? { ...latest, entries: remaining } : null);
		setLogbookUploadError(null);
		return sent.length;
	} catch (err) {
		setLogbookUploadError(err instanceof Error ? err.message : String(err));
	} finally {
		setLogbookUploading(false);
	}
}
