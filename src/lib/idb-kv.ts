/** A minimal IndexedDB key-value store for small, durable device settings. */
export function createIdbStore(databaseName: string, storeName = "kv") {
	let opening: Promise<IDBDatabase> | undefined;

	const open = () => {
		opening ??= new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open(databaseName, 1);
			request.onupgradeneeded = () =>
				request.result.createObjectStore(storeName);
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => {
				opening = undefined;
				reject(request.error);
			};
		});
		return opening;
	};

	const run = async <T>(
		mode: IDBTransactionMode,
		action: (store: IDBObjectStore) => IDBRequest<T>,
	) => {
		const database = await open();
		return new Promise<T>((resolve, reject) => {
			const transaction = database.transaction(storeName, mode);
			const request = action(transaction.objectStore(storeName));
			transaction.oncomplete = () => resolve(request.result);
			transaction.onerror = () => reject(transaction.error);
			transaction.onabort = () => reject(transaction.error);
		});
	};

	return {
		get: <T>(key: string) =>
			run<T | undefined>("readonly", (store) => store.get(key)),
		set: (key: string, value: unknown) =>
			run("readwrite", (store) => store.put(value, key)).then(() => {}),
		delete: (key: string) =>
			run("readwrite", (store) => store.delete(key)).then(() => {}),
		clear: () => run("readwrite", (store) => store.clear()).then(() => {}),
	};
}
