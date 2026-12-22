import { createMemo, createSignal, For, Show } from "solid-js";
import { Button } from "~/components/ui/button";
import type { PunchKind, RunnerRow } from "~/field-ops/eta";
import { describeRunner, kindButtonLabel } from "~/field-ops/field-display";
import type { FieldBoard } from "~/field-ops/use-field-board";
import { getTypoRecommendation } from "~/lib/domain-algorithms";
import { cn } from "~/lib/utils";
import type { FieldActions } from "./FieldEntryScreen";
import { BibDisplay, FieldKeypad } from "./FieldKeypad";

// Two taps of the same bib this close together are almost always a double entry.
const DUPLICATE_WINDOW_MS = 30_000;

export function suggestedKind(row: RunnerRow | undefined, kinds: PunchKind[]) {
	if (row?.state === "in_station" && kinds.includes("out")) return "out";
	return kinds[0];
}

/** Who a typed bib is, and anything the volunteer should double-check. */
export function BibPreview(props: {
	bib: string;
	board: FieldBoard;
	actions: FieldActions;
	onSuggest: (bib: string) => void;
}) {
	const row = () => props.board.rowsByBib().get(props.bib);
	const suggestion = createMemo(() => {
		if (!props.bib || row()) return null;
		const match = getTypoRecommendation(props.bib, [
			...props.board.rowsByBib().keys(),
		]);
		return match && match.recommendedBib !== props.bib
			? match.recommendedBib
			: null;
	});
	const recentRepeat = createMemo(() => {
		// Re-evaluated on the board's tick so the warning clears by itself.
		props.board.now();
		const since = Date.now() - DUPLICATE_WINDOW_MS;
		return props.board
			.recent()
			.find(
				(punch) =>
					punch.competitorNumber === props.bib &&
					punch.status !== "rejected_invalid" &&
					Date.parse(punch.recordedTimeUtc) > since,
			);
	});
	return (
		<div class="min-h-16 space-y-1 text-center" aria-live="polite">
			<Show
				when={row()}
				fallback={
					<Show when={props.bib}>
						<p class="font-semibold text-warning-foreground">
							No runner with bib {props.bib}. It can still be recorded.
						</p>
						<Show when={suggestion()}>
							{(bib) => (
								<Button
									variant="outline"
									size="sm"
									onClick={() => props.onSuggest(bib())}
								>
									Did you mean {bib()}?{" "}
									{props.board.rowsByBib().get(bib())?.entrant.firstName}
								</Button>
							)}
						</Show>
					</Show>
				}
			>
				{(runner) => {
					const line = () =>
						describeRunner(runner(), props.board.now(), props.actions.clock);
					return (
						<>
							<p class="text-lg font-semibold text-foreground">
								{runner().entrant.firstName} {runner().entrant.lastName}
							</p>
							<p
								class={cn(
									"text-sm",
									line().tone === "alert" || line().tone === "warn"
										? "text-warning-foreground"
										: "text-muted-foreground",
								)}
							>
								{line().text}
							</p>
						</>
					);
				}}
			</Show>
			<Show when={recentRepeat()}>
				{(punch) => (
					<p class="text-sm font-semibold text-error-foreground">
						Bib {props.bib} {punch().subSplitKind.toUpperCase()} was recorded at{" "}
						{props.actions.clockSeconds(punch().recordedTimeUtc)}.
					</p>
				)}
			</Show>
		</div>
	);
}

/** Type the bib, then tap In or Out. */
export function FieldBibEntry(props: {
	board: FieldBoard;
	actions: FieldActions;
}) {
	const [bib, setBib] = createSignal("");
	const row = () => props.board.rowsByBib().get(bib());
	const kinds = () => {
		const own = row()?.kinds ?? [];
		return own.length > 0 ? own : props.board.stationKinds();
	};
	const record = (kind: PunchKind) => {
		if (!bib()) return;
		props.actions.record(bib(), kind);
		setBib("");
	};
	return (
		<div class="mx-auto flex w-full max-w-md flex-col gap-3 p-4">
			<BibDisplay
				value={bib()}
				onChange={setBib}
				onEnter={() => record(suggestedKind(row(), kinds()))}
			/>
			<BibPreview
				bib={bib()}
				board={props.board}
				actions={props.actions}
				onSuggest={setBib}
			/>
			<div class="grid auto-cols-fr grid-flow-col gap-2">
				<For each={kinds()}>
					{(kind) => (
						<Button
							size="lg"
							class="h-16 text-xl"
							variant={
								kind === suggestedKind(row(), kinds()) ? "default" : "outline"
							}
							disabled={!bib()}
							onClick={() => record(kind)}
						>
							{kindButtonLabel(kind, kinds())}
						</Button>
					)}
				</For>
			</div>
			<FieldKeypad value={bib()} onChange={setBib} />
		</div>
	);
}
