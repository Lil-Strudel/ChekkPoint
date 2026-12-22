import { createSignal } from "solid-js";
import { createIdbStore } from "~/lib/idb-kv";
import { getFieldEventPack } from "./field-data.functions";
import type { EventPack } from "./field-data.shared";

const REFRESH_INTERVAL_MS = 5 * 60 * 1000;

const store = createIdbStore("chekkpoint-field-pack");
const [eventPack, setEventPack] = createSignal<EventPack | null>(null);
const [eventPackError, setEventPackError] = createSignal<string | null>(null);
const [eventPackLoading, setEventPackLoading] = createSignal(false);

export { eventPack, eventPackError, eventPackLoading };

const packKey = (eventGroupId: string) => `pack:${eventGroupId}`;

export async function refreshEventPack(eventGroupId: string) {
	setEventPackLoading(true);
	try {
		const pack = await getFieldEventPack({ data: { eventGroupId } });
		await store.set(packKey(eventGroupId), pack);
		setEventPack(pack);
		setEventPackError(null);
	} catch (err) {
		setEventPackError(
			err instanceof Error ? err.message : "Couldn't download event data",
		);
	} finally {
		setEventPackLoading(false);
	}
}

/** Shows the saved pack at once, then keeps it fresh while there's signal. */
export function startEventPackSync(eventGroupId: string) {
	let stopped = false;
	void store.get<EventPack>(packKey(eventGroupId)).then((saved) => {
		if (!stopped && saved && eventPack()?.eventGroup.id !== eventGroupId) {
			setEventPack(saved);
		}
		if (!stopped && navigator.onLine) void refreshEventPack(eventGroupId);
	});
	const refresh = () => {
		if (navigator.onLine) void refreshEventPack(eventGroupId);
	};
	const timer = setInterval(refresh, REFRESH_INTERVAL_MS);
	window.addEventListener("online", refresh);
	return () => {
		stopped = true;
		clearInterval(timer);
		window.removeEventListener("online", refresh);
	};
}

export async function clearEventPacks() {
	setEventPack(null);
	await store.clear();
}
