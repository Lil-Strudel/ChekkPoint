import { FetchError, snakeCamelMapper } from "@electric-sql/client";
import {
	BrowserCollectionCoordinator,
	createBrowserWASQLitePersistence,
	openBrowserWASQLiteOPFSDatabase,
	persistedCollectionOptions,
} from "@tanstack/browser-db-sqlite-persistence";
import type { PendingMutation, Transaction } from "@tanstack/db";
import {
	type ElectricCollectionUtils,
	electricCollectionOptions,
} from "@tanstack/electric-db-collection";
import {
	BroadcastChannelLeader,
	IndexedDBAdapter,
	NonRetriableError,
	startOfflineExecutor,
	WebLocksLeader,
} from "@tanstack/offline-transactions";
import { createCollection } from "@tanstack/solid-db";
import { createSignal } from "solid-js";
import * as z from "zod";
import { clockSample } from "./clock";
import { getDeviceToken } from "./device-token";
import {
	recordFieldDrop,
	recordFieldPunch,
	voidFieldPunchFn,
} from "./field-data.functions";
import {
	FIELD_REJECTED_PREFIX,
	fieldDropInput,
	fieldPunchInput,
	voidPunchInput,
} from "./field-data.shared";
import { FIELD_AUTH_ERROR_PATTERN } from "./field-device.shared";

export type PunchStatus =
	"unprocessed" | "matched" | "duplicate_subordinate" | "rejected_invalid";

export type FieldPunch = {
	id: string;
	eventGroupId: string;
	competitorNumber: string;
	timingPointCode: string;
	subSplitKind: "in" | "out" | "point";
	recordedTimeUtc: string;
	source: string;
	sourceDeviceId: string | null;
	recordedByPersonId: string | null;
	sourceOperator: string | null;
	withPacer: boolean;
	clientPunchId: string | null;
	status: PunchStatus;
	auditNote: string | null;
	createdAt: string;
};

export type FieldEntrantState = {
	id: string;
	eventId: string;
	competitorNumber: string;
	status: string;
	scheduledStartTime: string | null;
	actualStartTime: string | null;
	droppedSplitId: string | null;
	dropReason: string | null;
};

export interface WriteProblem {
	id: string;
	summary: string;
	message: string;
	at: string;
}

const DATABASE_NAME = "chekkpoint-field.sqlite";
const OUTBOX_NAME = "chekkpoint-field-outbox";
// While a device's access is being sorted out, don't hammer the server.
const AUTH_RETRY_DELAY_MS = 30_000;

const [pendingWrites, setPendingWrites] = createSignal(0);
const [isOutboxLeader, setIsOutboxLeader] = createSignal(true);
const [authProblem, setAuthProblem] = createSignal<string | null>(null);
const [syncProblem, setSyncProblem] = createSignal<string | null>(null);
const [writeProblems, setWriteProblems] = createSignal<WriteProblem[]>([]);
const [activeFieldDb, setActiveFieldDb] = createSignal<FieldDb | null>(null);

export {
	activeFieldDb,
	authProblem,
	isOutboxLeader,
	pendingWrites,
	syncProblem,
	writeProblems,
};

export function dismissWriteProblem(id: string) {
	setWriteProblems((problems) => problems.filter((p) => p.id !== id));
}

function shapeOptions(path: string, eventGroupId: string) {
	const url = new URL(path, window.location.origin);
	url.searchParams.set("eventGroupId", eventGroupId);
	return {
		url: url.href,
		columnMapper: snakeCamelMapper(),
		headers: {
			Authorization: () => {
				const token = getDeviceToken();
				return token ? `Bearer ${token}` : "";
			},
		},
		// Never give up: the device may regain access or signal at any moment.
		onError: async (error: Error) => {
			if (
				error instanceof FetchError &&
				(error.status === 401 || error.status === 403)
			) {
				setSyncProblem(error.text || "This device can't sync right now");
				await new Promise((resolve) =>
					setTimeout(resolve, AUTH_RETRY_DELAY_MS),
				);
			} else {
				setSyncProblem("Live updates paused");
			}
			return {};
		},
	};
}

function punchOptions(eventGroupId: string) {
	return electricCollectionOptions<FieldPunch>({
		id: `field_punches:${eventGroupId}`,
		getKey: (row) => row.id,
		shapeOptions: shapeOptions("/api/shapes/field/punches", eventGroupId),
	});
}

function entrantOptions(eventGroupId: string) {
	return electricCollectionOptions<FieldEntrantState>({
		id: `field_entrants:${eventGroupId}`,
		getKey: (row) => row.id,
		shapeOptions: shapeOptions("/api/shapes/field/entrants", eventGroupId),
	});
}

async function openCollections(eventGroupId: string) {
	try {
		const database = await openBrowserWASQLiteOPFSDatabase({
			databaseName: DATABASE_NAME,
		});
		const coordinator = new BrowserCollectionCoordinator({
			dbName: "chekkpoint-field",
		});
		const close = async () => {
			coordinator.dispose();
			await database.close?.();
		};
		try {
			const persistence = createBrowserWASQLitePersistence({
				database,
				coordinator,
			});
			const punches = createCollection(
				// TSchema can't be inferred from the Electric options.
				persistedCollectionOptions<
					FieldPunch,
					string | number,
					never,
					ElectricCollectionUtils<FieldPunch>
				>({ ...punchOptions(eventGroupId), persistence, schemaVersion: 1 }),
			);
			const entrants = createCollection(
				persistedCollectionOptions<
					FieldEntrantState,
					string | number,
					never,
					ElectricCollectionUtils<FieldEntrantState>
				>({ ...entrantOptions(eventGroupId), persistence, schemaVersion: 1 }),
			);
			return { punches, entrants, close, persisted: true };
		} catch (err) {
			await close();
			throw err;
		}
	} catch (err) {
		console.warn("OPFS persistence unavailable, using memory only", err);
		return {
			punches: createCollection(punchOptions(eventGroupId)),
			entrants: createCollection(entrantOptions(eventGroupId)),
			close: async () => {},
			persisted: false,
		};
	}
}

function classifyFailure(err: unknown, summary: string): never {
	const message = err instanceof Error ? err.message : String(err);
	if (FIELD_AUTH_ERROR_PATTERN.test(message)) {
		setAuthProblem(message);
		throw err;
	}
	if (message.startsWith(FIELD_REJECTED_PREFIX)) {
		const problem = {
			id: crypto.randomUUID(),
			summary,
			message: message.slice(FIELD_REJECTED_PREFIX.length),
			at: new Date().toISOString(),
		};
		setWriteProblems((problems) => [problem, ...problems].slice(0, 20));
		throw new NonRetriableError(problem.message);
	}
	throw err;
}

function reject(summary: string, error: z.ZodError): never {
	return classifyFailure(
		new Error(`${FIELD_REJECTED_PREFIX}${z.prettifyError(error)}`),
		summary,
	);
}

const punchSummary = (row: FieldPunch) =>
	`Bib ${row.competitorNumber} ${row.subSplitKind.toUpperCase()}`;

interface PunchMetadata {
	reason?: string;
	deviceClockOffsetMs?: number;
}

interface DropMetadata {
	timingPointId?: string;
	dropKind: "dnf" | "retired";
	dropReason: string;
	dropLocationDescription?: string;
	recordedTimeUtc: string;
}

async function init(eventGroupId: string) {
	const { punches, entrants, close, persisted } =
		await openCollections(eventGroupId);

	// The write has committed: a slow echo must not fail and replay it.
	const awaitSynced = (
		utils: { awaitTxId: (txid: number) => Promise<boolean> },
		txid: number | null,
	) =>
		txid === null
			? Promise.resolve()
			: utils.awaitTxId(txid).then(
					() => {},
					(err) => console.warn("Committed write not yet synced", err),
				);

	const savePunches = async (
		transaction: Transaction,
		mutations: PendingMutation[],
	) => {
		const metadata = (transaction.metadata ?? {}) as PunchMetadata;
		// A correction voids the old time before recording the new one.
		const ordered = [...mutations].sort(
			(a, b) => Number(a.type === "insert") - Number(b.type === "insert"),
		);
		for (const mutation of ordered) {
			const row = mutation.modified as FieldPunch;
			const summary = punchSummary(row);
			let txid: number | null;
			if (mutation.type === "insert") {
				const parsed = fieldPunchInput.safeParse({
					eventGroupId: row.eventGroupId,
					competitorNumber: row.competitorNumber,
					timingPointCode: row.timingPointCode,
					subSplitKind: row.subSplitKind,
					recordedTimeUtc: row.recordedTimeUtc,
					source: "mobile_offline_app",
					clientPunchId: row.id,
					sourceOperator: row.sourceOperator ?? undefined,
					deviceClockOffsetMs: metadata.deviceClockOffsetMs,
					withPacer: row.withPacer,
				});
				if (!parsed.success) reject(summary, parsed.error);
				try {
					({ txid } = await recordFieldPunch({ data: parsed.data }));
				} catch (err) {
					classifyFailure(err, summary);
				}
			} else if (row.status === "rejected_invalid") {
				const parsed = voidPunchInput.safeParse({
					eventGroupId: row.eventGroupId,
					punchId: row.id,
					reason: metadata.reason ?? "Recorded by mistake",
					sourceOperator: row.sourceOperator ?? undefined,
				});
				if (!parsed.success) reject(`Undo ${summary}`, parsed.error);
				try {
					({ txid } = await voidFieldPunchFn({ data: parsed.data }));
				} catch (err) {
					classifyFailure(err, `Undo ${summary}`);
				}
			} else {
				continue;
			}
			setAuthProblem(null);
			await awaitSynced(punches.utils, txid);
		}
	};

	const executor = startOfflineExecutor({
		collections: { punches, entrants },
		storage: new IndexedDBAdapter(OUTBOX_NAME),
		leaderElection:
			"locks" in navigator
				? new WebLocksLeader(OUTBOX_NAME)
				: new BroadcastChannelLeader(OUTBOX_NAME),
		onLeadershipChange: setIsOutboxLeader,
		// Permanent failures throw NonRetriableError and never get here; a lost
		// signal or lapsed access must keep the punch queued until it can go.
		shouldRetry: () => true,
		mutationFns: {
			savePunches: ({ transaction }) =>
				savePunches(transaction, transaction.mutations),
			saveDrop: async ({ transaction }) => {
				const metadata = transaction.metadata as unknown as DropMetadata;
				for (const mutation of transaction.mutations) {
					const row = mutation.modified as FieldEntrantState;
					const summary = `Drop bib ${row.competitorNumber}`;
					const parsed = fieldDropInput.safeParse({
						eventGroupId,
						entrantId: row.id,
						...metadata,
					});
					if (!parsed.success) reject(summary, parsed.error);
					let txid: number;
					try {
						({ txid } = await recordFieldDrop({ data: parsed.data }));
					} catch (err) {
						classifyFailure(err, summary);
					}
					setAuthProblem(null);
					await awaitSynced(entrants.utils, txid);
				}
			},
		},
	});
	await executor.waitForInit();
	setIsOutboxLeader(executor.isOfflineEnabled);

	const countPending = () => setPendingWrites(executor.getPendingCount());
	const pendingTimer = setInterval(countPending, 1000);
	countPending();

	const commit = (
		mutationFnName: "savePunches" | "saveDrop",
		metadata: PunchMetadata | DropMetadata,
		mutate: () => void,
	) => {
		const tx = executor.createOfflineTransaction({
			mutationFnName,
			metadata: { ...metadata },
		});
		tx.mutate(mutate);
		const done = tx.commit();
		countPending();
		return done;
	};

	const clockOffset = () => clockSample()?.offsetMs;

	function recordPunch(input: {
		competitorNumber: string;
		timingPointCode: string;
		subSplitKind: FieldPunch["subSplitKind"];
		recordedAt: Date;
		sourceOperator: string | null;
		withPacer?: boolean;
	}) {
		const id = crypto.randomUUID();
		const now = new Date().toISOString();
		const done = commit(
			"savePunches",
			{ deviceClockOffsetMs: clockOffset() },
			() => {
				punches.insert(newPunch(id, now, input));
			},
		);
		return { id, done };
	}

	function newPunch(
		id: string,
		now: string,
		input: Parameters<typeof recordPunch>[0],
	): FieldPunch {
		return {
			id,
			eventGroupId,
			competitorNumber: input.competitorNumber.trim(),
			timingPointCode: input.timingPointCode,
			subSplitKind: input.subSplitKind,
			recordedTimeUtc: input.recordedAt.toISOString(),
			source: "mobile_offline_app",
			sourceDeviceId: null,
			recordedByPersonId: null,
			sourceOperator: input.sourceOperator,
			withPacer: input.withPacer ?? false,
			clientPunchId: id,
			status: "unprocessed",
			auditNote: null,
			createdAt: now,
		};
	}

	function voidPunch(punchId: string, reason: string, operator: string | null) {
		return commit("savePunches", { reason }, () => {
			punches.update(punchId, (draft) => {
				draft.status = "rejected_invalid";
				draft.sourceOperator = operator ?? draft.sourceOperator;
			});
		});
	}

	/** Replaces a punch with a corrected copy; the original stays on record, voided. */
	function correctPunch(
		punchId: string,
		changes: Partial<
			Pick<
				Parameters<typeof recordPunch>[0],
				"competitorNumber" | "subSplitKind" | "recordedAt"
			>
		>,
		reason: string,
		operator: string | null,
	) {
		const original = punches.get(punchId);
		if (!original) throw new Error("That time is no longer on this device");
		const id = crypto.randomUUID();
		const done = commit(
			"savePunches",
			{ reason, deviceClockOffsetMs: clockOffset() },
			() => {
				punches.update(punchId, (draft) => {
					draft.status = "rejected_invalid";
				});
				punches.insert(
					newPunch(id, new Date().toISOString(), {
						competitorNumber:
							changes.competitorNumber ?? original.competitorNumber,
						timingPointCode: original.timingPointCode,
						subSplitKind: changes.subSplitKind ?? original.subSplitKind,
						recordedAt:
							changes.recordedAt ?? new Date(original.recordedTimeUtc),
						sourceOperator: operator,
						withPacer: original.withPacer,
					}),
				);
			},
		);
		return { id, done };
	}

	function recordDrop(input: {
		entrantId: string;
		dropKind: "dnf" | "retired";
		timingPointId?: string;
		dropReason: string;
		dropLocationDescription?: string;
	}) {
		if (!entrants.has(input.entrantId)) {
			throw new Error("The runner list hasn't finished syncing to this device");
		}
		const { entrantId, ...rest } = input;
		return commit(
			"saveDrop",
			{ ...rest, recordedTimeUtc: new Date().toISOString() },
			() => {
				entrants.update(entrantId, (draft) => {
					draft.status = input.dropKind;
					draft.dropReason = input.dropReason;
				});
			},
		);
	}

	const dispose = async () => {
		clearInterval(pendingTimer);
		executor.dispose();
		await punches.cleanup();
		await entrants.cleanup();
		await close();
	};

	return {
		eventGroupId,
		punches,
		entrants,
		executor,
		persisted,
		recordPunch,
		voidPunch,
		correctPunch,
		recordDrop,
		dispose,
	};
}

export type FieldDb = Awaited<ReturnType<typeof init>>;

let open:
	| { eventGroupId: string; db: Promise<FieldDb>; token: object }
	| undefined;

async function openReplacing(
	previous: typeof open,
	eventGroupId: string,
	isCurrent: () => boolean,
) {
	setActiveFieldDb(null);
	await (await previous?.db.catch(() => undefined))?.dispose();
	const ready = await init(eventGroupId);
	if (isCurrent()) setActiveFieldDb(ready);
	return ready;
}

export function getFieldDb(eventGroupId: string) {
	if (open?.eventGroupId !== eventGroupId) {
		const token = {};
		const db = openReplacing(open, eventGroupId, () => open?.token === token);
		open = { eventGroupId, db, token };
		db.catch(() => {
			if (open?.token === token) open = undefined;
		});
	}
	return open.db;
}

/** Drops this device's synced rows and queued writes, when its access is removed. */
export async function clearFieldData() {
	const closing = open;
	open = undefined;
	setActiveFieldDb(null);
	const db = await closing?.db.catch(() => undefined);
	if (db) {
		await db.executor.clearOutbox();
		await db.dispose();
	}
	setPendingWrites(0);
	setWriteProblems([]);
	indexedDB.deleteDatabase(OUTBOX_NAME);
	const root = await navigator.storage?.getDirectory?.();
	for (const name of [DATABASE_NAME, `${DATABASE_NAME}-journal`]) {
		await root?.removeEntry(name).catch(() => {});
	}
}

// A page restored from the back/forward cache holds a disposed database:
// release OPFS on the way out and reload on the way back.
if (typeof window !== "undefined") {
	window.addEventListener("pagehide", (event) => {
		if (!event.persisted || !open) return;
		const closing = open;
		open = undefined;
		void closing.db.then((db) => db.dispose()).catch(() => {});
		window.addEventListener(
			"pageshow",
			(restored) => {
				if (restored.persisted) window.location.reload();
			},
			{ once: true },
		);
	});
}

// OPFS handles are exclusive; release them before HMR.
if (import.meta.hot) {
	import.meta.hot.dispose(async () => {
		await (await open?.db)?.dispose();
	});
}
