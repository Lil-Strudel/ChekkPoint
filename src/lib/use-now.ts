import { type Accessor, createSignal, onCleanup, onMount } from "solid-js";

/**
 * The current time, ticking every `intervalMs`. The timer starts on mount so
 * server rendering never leaves an interval running in the server process.
 */
export function useNow(intervalMs = 1000): Accessor<Date> {
	const [now, setNow] = createSignal(new Date());
	onMount(() => {
		setNow(new Date());
		const timer = setInterval(() => setNow(new Date()), intervalMs);
		onCleanup(() => clearInterval(timer));
	});
	return now;
}
