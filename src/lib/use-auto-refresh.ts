import { useMatch, useRouter } from "@tanstack/solid-router";
import { onCleanup, onMount } from "solid-js";

/**
 * Re-runs the calling route's loader on an interval (not its parents', which
 * rarely change and would refetch layout data every tick). Skips a tick while the tab
 * is hidden, a dialog or popover is open, or a form field has focus: lists
 * re-render with fresh rows, which would close an open sheet or drop input.
 */
export function useAutoRefresh(intervalMs: number) {
	const router = useRouter();
	const match = useMatch({ strict: false });

	onMount(() => {
		const timer = setInterval(() => {
			if (document.visibilityState !== "visible") return;
			if (document.querySelector('[role="dialog"], [role="alertdialog"]'))
				return;
			if (
				document.activeElement?.matches(
					"input, textarea, select, [contenteditable]",
				)
			) {
				return;
			}
			const matchId = match().id;
			void router.invalidate({ filter: (m) => m.id === matchId });
		}, intervalMs);
		onCleanup(() => clearInterval(timer));
	});
}
