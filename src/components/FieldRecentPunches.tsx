import { For, Show } from "solid-js";
import { Button } from "~/components/ui/button";
import type { FieldBoard } from "~/field-ops/use-field-board";
import { cn } from "~/lib/utils";
import type { FieldActions } from "./FieldEntryScreen";

const SHOWN = 12;

/** The latest times at this station, newest first; tap one to fix it. */
export function FieldRecentPunches(props: {
	board: FieldBoard;
	actions: FieldActions;
}) {
	return (
		<div class="shrink-0 border-t border-border bg-card px-2 py-1.5">
			<Show
				when={props.board.recent().length > 0}
				fallback={
					<p class="px-2 py-1.5 text-xs text-muted-foreground">
						Times recorded here show up in this strip. Tap one to fix it.
					</p>
				}
			>
				<ul class="flex gap-1.5 overflow-x-auto" aria-label="Recent times">
					<For each={props.board.recent().slice(0, SHOWN)}>
						{(punch) => {
							const voided = () => punch.status === "rejected_invalid";
							return (
								<li class="shrink-0">
									<Button
										variant="outline"
										size="sm"
										class={cn(
											"h-auto flex-col items-start gap-0 px-2.5 py-1 tabular-nums",
											voided() && "line-through opacity-60",
										)}
										aria-label={`Bib ${punch.competitorNumber} ${punch.subSplitKind} at ${props.actions.clockSeconds(punch.recordedTimeUtc)}${punch.$hasPendingWrites ? ", not sent yet" : ""}${voided() ? ", undone" : ""}`}
										onClick={() => props.actions.openPunch(punch.id)}
									>
										<span class="flex items-center gap-1.5 text-sm font-semibold text-foreground">
											<span
												aria-hidden="true"
												class={cn(
													"size-2 rounded-full",
													punch.$hasPendingWrites ? "bg-clay" : "bg-forest",
												)}
											/>
											{punch.competitorNumber}
											<span class="text-2xs uppercase text-muted-foreground">
												{punch.subSplitKind}
											</span>
										</span>
										<span class="text-2xs text-muted-foreground">
											{props.actions.clockSeconds(punch.recordedTimeUtc)}
										</span>
									</Button>
								</li>
							);
						}}
					</For>
				</ul>
			</Show>
		</div>
	);
}
