import { Show } from "solid-js";
import { Button } from "~/components/ui/button";
import { applyUpdate, updateAvailable } from "~/pwa/pwa";

/**
 * Offers a new version without ever reloading on its own: a reload mid-arrival
 * would cost the volunteer a runner. Updating waits until nothing is queued.
 */
export function FieldUpdateBanner(props: { pendingWrites: number }) {
	return (
		<Show when={updateAvailable()}>
			<div
				role="status"
				class="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-info px-4 py-2 text-sm text-info-foreground"
			>
				<span>
					A new version of ChekkPoint is ready.
					<Show when={props.pendingWrites > 0}>
						{" "}
						Update once your {props.pendingWrites} waiting{" "}
						{props.pendingWrites === 1 ? "time has" : "times have"} synced.
					</Show>
				</span>
				<Button
					size="sm"
					disabled={props.pendingWrites > 0}
					onClick={applyUpdate}
				>
					Update now
				</Button>
			</div>
		</Show>
	);
}
