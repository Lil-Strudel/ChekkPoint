import { useRouter } from "@tanstack/solid-router";
import { onCleanup, onMount } from "solid-js";

/**
 * Re-runs the active route loaders on an interval. Skips a tick while the tab
 * is hidden, a dialog or popover is open, or a form field has focus: lists
 * re-render with fresh rows, which would close an open sheet or drop input.
 */
export function useAutoRefresh(intervalMs: number) {
	const router = useRouter();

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
			void router.invalidate();
		}, intervalMs);
		onCleanup(() => clearInterval(timer));
	});
}
