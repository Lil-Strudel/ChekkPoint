import { For, Show } from "solid-js";
import { Button } from "~/components/ui/button";
import { device } from "~/field-ops/device-state";
import {
	authProblem,
	dismissWriteProblem,
	isOutboxLeader,
	pendingWrites,
	writeProblems,
} from "~/field-ops/field-db";
import { logbook, logbookUploadError } from "~/field-ops/logbook";

/**
 * Problems that put recorded times at risk, kept above the entry screen so a
 * volunteer can't miss them.
 */
export function FieldSyncNotices() {
	return (
		<>
			<Show when={!isOutboxLeader()}>
				<div
					role="status"
					class="border-b border-border bg-warning px-4 py-2 text-sm text-warning-foreground"
				>
					ChekkPoint is open in another tab or window. Record times there: times
					recorded here are lost if this tab closes before it has signal.
				</div>
			</Show>
			<Show when={authProblem() && pendingWrites() > 0}>
				<div
					role="status"
					class="border-b border-border bg-error px-4 py-2 text-sm text-error-foreground"
				>
					{pendingWrites()} {pendingWrites() === 1 ? "change" : "changes"} can't
					send: {authProblem()}. They're safe on this device. Ask the organizer
					for a new station link, or sign in.
				</div>
			</Show>
			<Show when={device() && logbook()?.entries.length}>
				<div
					role="status"
					class="border-b border-border bg-warning px-4 py-2 text-sm text-warning-foreground"
				>
					{logbook()?.entries.length} offline logbook{" "}
					{logbook()?.entries.length === 1 ? "time is" : "times are"} waiting to
					send for review.
					<Show when={logbookUploadError()}>{(error) => <> {error()}</>}</Show>
				</div>
			</Show>
			<For each={writeProblems()}>
				{(problem) => (
					<div
						role="status"
						class="flex items-center justify-between gap-2 border-b border-border bg-error px-4 py-2 text-sm text-error-foreground"
					>
						<span>
							<span class="font-semibold">{problem.summary}</span> wasn't saved:{" "}
							{problem.message}
						</span>
						<Button
							size="sm"
							variant="ghost"
							onClick={() => dismissWriteProblem(problem.id)}
						>
							Dismiss
						</Button>
					</div>
				)}
			</For>
		</>
	);
}
