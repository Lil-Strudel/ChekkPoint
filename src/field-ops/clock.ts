import { createSignal } from "solid-js";

export const SERVER_TIME_HEADER = "x-server-time";
// Beyond this, times recorded on the device are noticeably wrong.
export const CLOCK_DRIFT_WARNING_MS = 5000;
// A slow round trip makes the midpoint estimate too uncertain to use.
const MAX_ROUND_TRIP_MS = 4000;
const STORAGE_KEY = "chekkpoint:clock-offset";

interface ClockSample {
	/** Server time minus device time. */
	offsetMs: number;
	measuredAt: string;
}

function readStored(): ClockSample | null {
	try {
		const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
		return raw ? (JSON.parse(raw) as ClockSample) : null;
	} catch {
		return null;
	}
}

const [clockSample, setClockSample] = createSignal<ClockSample | null>(
	readStored(),
);

export { clockSample };

export function estimateOffset(
	sentAt: number,
	receivedAt: number,
	serverTime: number,
) {
	if (receivedAt - sentAt > MAX_ROUND_TRIP_MS) return null;
	return Math.round(serverTime - (sentAt + receivedAt) / 2);
}

export function recordClockSample(offsetMs: number) {
	const sample = { offsetMs, measuredAt: new Date().toISOString() };
	setClockSample(sample);
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(sample));
	} catch {
		// Storage disabled: the in-memory sample still drives the warning.
	}
}

/** Wraps fetch to learn the device clock's offset from every field server response. */
export function clockMeasuringFetch(base: typeof fetch = fetch): typeof fetch {
	return async (input, init) => {
		const sentAt = Date.now();
		const response = await base(input, init);
		const header = response.headers.get(SERVER_TIME_HEADER);
		if (header) {
			const offset = estimateOffset(sentAt, Date.now(), Number(header));
			if (offset !== null) recordClockSample(offset);
		}
		return response;
	};
}
