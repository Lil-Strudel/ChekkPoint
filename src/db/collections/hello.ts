import { FetchError, snakeCamelMapper } from "@electric-sql/client";
import {
	BrowserCollectionCoordinator,
	createBrowserWASQLitePersistence,
	openBrowserWASQLiteOPFSDatabase,
	persistedCollectionOptions,
} from "@tanstack/browser-db-sqlite-persistence";
import {
	type ElectricCollectionUtils,
	electricCollectionOptions,
} from "@tanstack/electric-db-collection";
import {
	NonRetriableError,
	startOfflineExecutor,
} from "@tanstack/offline-transactions";
import { createCollection } from "@tanstack/solid-db";
import * as z from "zod";
import { createHello, updateHello } from "../hello.functions";
import { type HelloRow, helloInput } from "../hello.shared";

const AUTH_ERROR = /sign in required|platform admin required/i;

function electricOptions() {
	return electricCollectionOptions<HelloRow>({
		id: "hello_world",
		getKey: (row) => row.id,
		shapeOptions: {
			url: new URL("/api/shapes/hello-world", window.location.origin).href,
			columnMapper: snakeCamelMapper(),
			// Returning nothing stops the stream: an expired admin session can't recover
			// by retrying, and the page shows the sync error instead.
			onError: (error) => {
				if (
					error instanceof FetchError &&
					(error.status === 401 || error.status === 403)
				) {
					return;
				}
				return {};
			},
		},
	});
}

const DATABASE_NAME = "chekkpoint.sqlite";
const OUTBOX_DATABASE_NAME = "offline-transactions";

async function openPersistedCollection() {
	const database = await openBrowserWASQLiteOPFSDatabase({
		databaseName: DATABASE_NAME,
	});
	const coordinator = new BrowserCollectionCoordinator({
		dbName: "chekkpoint",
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
		const collection = createCollection(
			// TSchema can't be inferred from the Electric options.
			persistedCollectionOptions<
				HelloRow,
				string | number,
				never,
				ElectricCollectionUtils<HelloRow>
			>({
				...electricOptions(),
				persistence,
				schemaVersion: 1,
			}),
		);
		return { collection, close };
	} catch (err) {
		await close();
		throw err;
	}
}

async function openCollection() {
	try {
		return { ...(await openPersistedCollection()), persisted: true };
	} catch (err) {
		console.warn("OPFS persistence unavailable, using memory only", err);
		const collection = createCollection(electricOptions());
		return { collection, close: async () => {}, persisted: false };
	}
}

async function init() {
	const { collection, close, persisted } = await openCollection();

	const executor = startOfflineExecutor({
		collections: { hello: collection },
		mutationFns: {
			saveHello: async ({ transaction }) => {
				for (const mutation of transaction.mutations) {
					const parsed = helloInput.safeParse(mutation.modified);
					if (!parsed.success) {
						throw new NonRetriableError(z.prettifyError(parsed.error));
					}
					const data = parsed.data;
					let txid: number | null;
					try {
						({ txid } =
							mutation.type === "insert"
								? await createHello({ data })
								: await updateHello({ data }));
					} catch (err) {
						if (err instanceof Error && AUTH_ERROR.test(err.message)) {
							throw new NonRetriableError(err.message);
						}
						throw err;
					}
					// The write has committed; if Electric is slow to echo it, replaying
					// the mutation could overwrite a newer edit, so don't fail on timeout.
					if (txid !== null) {
						await collection.utils.awaitTxId(txid).catch((err) => {
							console.warn("Committed write not yet synced", err);
						});
					}
				}
			},
		},
	});
	await executor.waitForInit();

	const addHello = executor.createOfflineAction({
		mutationFnName: "saveHello",
		onMutate: (message: string) => {
			const now = new Date().toISOString();
			collection.insert({
				id: crypto.randomUUID(),
				message: message.trim(),
				createdAt: now,
				updatedAt: now,
			});
		},
	});

	const editHello = executor.createOfflineAction({
		mutationFnName: "saveHello",
		onMutate: ({ id, message }: { id: string; message: string }) => {
			collection.update(id, (draft) => {
				draft.message = message.trim();
				draft.updatedAt = new Date().toISOString();
			});
		},
	});

	const dispose = async () => {
		executor.dispose();
		await collection.cleanup();
		await close();
	};

	return { collection, executor, persisted, addHello, editHello, dispose };
}

export type HelloDb = Awaited<ReturnType<typeof init>>;

let helloDb: Promise<HelloDb> | undefined;

export function getHelloDb() {
	helloDb ??= init().catch((err) => {
		helloDb = undefined;
		throw err;
	});
	return helloDb;
}

/** Drops this device's synced rows and queued writes, e.g. on sign-out. */
export async function clearHelloData() {
	const open = helloDb;
	helloDb = undefined;
	const db = await open?.catch(() => undefined);
	if (db) {
		await db.executor.clearOutbox();
		await db.dispose();
	}
	indexedDB.deleteDatabase(OUTBOX_DATABASE_NAME);
	const root = await navigator.storage?.getDirectory?.();
	for (const name of [DATABASE_NAME, `${DATABASE_NAME}-journal`]) {
		await root?.removeEntry(name).catch(() => {});
	}
}

// A page restored from the back/forward cache holds a disposed database:
// release OPFS on the way out and reload on the way back.
if (typeof window !== "undefined") {
	window.addEventListener("pagehide", (event) => {
		if (!event.persisted || !helloDb) return;
		const closing = helloDb;
		helloDb = undefined;
		void closing.then((db) => db.dispose()).catch(() => {});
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
		await (await helloDb)?.dispose();
	});
}
