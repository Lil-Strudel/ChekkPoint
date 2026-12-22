import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { Button } from "~/components/ui/button";
import type { PunchKind } from "~/field-ops/eta";
import { KIND_LABEL } from "~/field-ops/field-display";
import type { FieldBoard } from "~/field-ops/use-field-board";
import { cn } from "~/lib/utils";
import { BibPreview } from "./FieldBibEntry";
import type { FieldActions } from "./FieldEntryScreen";
import { BibDisplay, FieldKeypad } from "./FieldKeypad";

interface Stamp {
	id: string;
	kind: PunchKind;
	at: number;
}

const STAMP_LABEL: Record<PunchKind, string> = {
	in: "Arrive",
	out: "Depart",
	point: "Stamp",
};

function loadStamps(key: string): Stamp[] {
	try {
		return JSON.parse(localStorage.getItem(key) ?? "[]") as Stamp[];
	} catch {
		return [];
	}
}

/**
 * Catch the time the instant a runner arrives, and match the bib afterwards:
 * for rushes when bibs are hard to read.
 */
export function FieldStampEntry(props: {
	board: FieldBoard;
	actions: FieldActions;
	stationId: string;
}) {
	const storageKey = () => `chekkpoint:stamps:${props.stationId}`;
	const [stamps, setStamps] = createSignal<Stamp[]>(loadStamps(storageKey()));
	const [selectedId, setSelectedId] = createSignal<string | null>(null);
	const [bib, setBib] = createSignal("");

	createEffect(() => {
		localStorage.setItem(storageKey(), JSON.stringify(stamps()));
	});

	const selected = createMemo(
		() => stamps().find((s) => s.id === selectedId()) ?? stamps()[0],
	);

	const stamp = (kind: PunchKind) => {
		navigator.vibrate?.(20);
		setStamps((list) => [
			...list,
			{ id: crypto.randomUUID(), kind, at: Date.now() },
		]);
	};
	const remove = (id: string) => {
		setStamps((list) => list.filter((s) => s.id !== id));
		if (selectedId() === id) setSelectedId(null);
	};
	const assign = () => {
		const target = selected();
		if (!target || !bib()) return;
		props.actions.record(bib(), target.kind, new Date(target.at));
		remove(target.id);
		setBib("");
	};

	return (
		<div class="mx-auto flex w-full max-w-md flex-col gap-3 p-4">
			<div class="grid auto-cols-fr grid-flow-col gap-2">
				<For each={props.board.stationKinds()}>
					{(kind) => (
						<Button
							size="lg"
							class="h-20 text-2xl"
							variant={kind === "out" ? "secondary" : "default"}
							onClick={() => stamp(kind)}
						>
							{props.board.stationKinds().length === 1
								? "Stamp"
								: STAMP_LABEL[kind]}
						</Button>
					)}
				</For>
			</div>
			<Show
				when={stamps().length > 0}
				fallback={
					<p class="py-2 text-center text-sm text-muted-foreground">
						Tap when a runner arrives, then type their bib to match the time.
					</p>
				}
			>
				<div>
					<p class="mb-1 text-xs font-semibold text-muted-foreground">
						{stamps().length} waiting for a bib. Tap one to match it.
					</p>
					<ul class="flex flex-wrap gap-1.5">
						<For each={stamps()}>
							{(item) => (
								<li class="flex">
									<Button
										size="sm"
										variant={selected()?.id === item.id ? "default" : "outline"}
										class={cn("rounded-r-none tabular-nums")}
										aria-pressed={selected()?.id === item.id}
										onClick={() => setSelectedId(item.id)}
									>
										{KIND_LABEL[item.kind]}{" "}
										{props.actions.clockSeconds(item.at)}
									</Button>
									<Button
										size="sm"
										variant="outline"
										class="rounded-l-none border-l-0 px-2"
										aria-label={`Discard ${KIND_LABEL[item.kind]} stamp at ${props.actions.clockSeconds(item.at)}`}
										onClick={() => remove(item.id)}
									>
										<svg
											viewBox="0 0 24 24"
											fill="none"
											stroke="currentColor"
											stroke-width="2"
											stroke-linecap="round"
											class="size-3.5"
											aria-hidden="true"
										>
											<path d="M18 6 6 18M6 6l12 12" />
										</svg>
									</Button>
								</li>
							)}
						</For>
					</ul>
				</div>
				<BibDisplay value={bib()} onChange={setBib} onEnter={assign} />
				<BibPreview
					bib={bib()}
					board={props.board}
					actions={props.actions}
					onSuggest={setBib}
				/>
				<Button
					size="lg"
					class="h-14 text-lg"
					disabled={!bib() || !selected()}
					onClick={assign}
				>
					<Show when={selected()} fallback="Match bib">
						{(target) => (
							<>
								Bib {bib() || "…"} {KIND_LABEL[target().kind]} at{" "}
								{props.actions.clockSeconds(target().at)}
							</>
						)}
					</Show>
				</Button>
				<FieldKeypad value={bib()} onChange={setBib} />
			</Show>
		</div>
	);
}
