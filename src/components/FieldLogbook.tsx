import { createSignal, For, Show } from "solid-js";
import ActionError from "~/components/ActionError";
import FormField from "~/components/FormField";
import { Button } from "~/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "~/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import type { PunchKind } from "~/field-ops/eta";
import { clockFormatter, KIND_LABEL } from "~/field-ops/field-display";
import {
	closeLogbook,
	logbook,
	recordInLogbook,
	removeFromLogbook,
	startLogbook,
} from "~/field-ops/logbook";
import { BibDisplay, FieldKeypad } from "./FieldKeypad";

/** The fallback for a volunteer who reached the station without setting up. */
export function FieldLogbookStart() {
	const [station, setStation] = createSignal("");
	const [name, setName] = createSignal("");
	const [error, setError] = createSignal<string>();
	const submit = async (event: SubmitEvent) => {
		event.preventDefault();
		try {
			await startLogbook(station(), name());
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		}
	};
	return (
		<Card>
			<CardHeader>
				<CardTitle>No signal, and this device isn't set up?</CardTitle>
				<CardDescription>
					Keep an offline logbook instead. Times are saved on this device and
					sent to race control as soon as it's set up for the race. An official
					checks them before they count, so keep a paper log too if you can.
				</CardDescription>
			</CardHeader>
			<CardContent>
				<form class="space-y-3" onSubmit={submit}>
					<FormField
						label="Station"
						value={station()}
						onChange={setStation}
						placeholder="Station name or code, e.g. BRIGHTON"
						required
					/>
					<FormField
						label="Your name"
						value={name()}
						onChange={setName}
						placeholder="First and last name"
						required
					/>
					<ActionError error={error()} />
					<Button
						type="submit"
						variant="outline"
						disabled={!station().trim() || !name().trim()}
					>
						Start offline logbook
					</Button>
				</form>
			</CardContent>
		</Card>
	);
}

/** Bib and In/Out with no runner list: everything is checked later by an official. */
export function FieldLogbookScreen() {
	const [bib, setBib] = createSignal("");
	const [kind, setKind] = createSignal<PunchKind>("in");
	const clock = clockFormatter(
		Intl.DateTimeFormat().resolvedOptions().timeZone,
		true,
	);
	const record = () => {
		if (!bib()) return;
		navigator.vibrate?.(40);
		void recordInLogbook(bib(), kind());
		setBib("");
	};
	return (
		<Show when={logbook()}>
			{(book) => (
				<div class="mx-auto flex w-full max-w-md flex-col gap-3 p-4">
					<div
						role="status"
						class="rounded-xl border border-clay/40 bg-warning px-4 py-3 text-sm text-warning-foreground"
					>
						<p class="font-semibold">
							Offline logbook · {book().stationCode} · {book().operator}
						</p>
						<p>
							Not connected to race control. These times stay on this device
							until it's set up for the race: open the station link or sign in
							when you have signal.
						</p>
					</div>
					<BibDisplay value={bib()} onChange={setBib} onEnter={record} />
					<ToggleGroup
						class="grid grid-cols-2 gap-2"
						value={kind()}
						onChange={(value) => value && setKind(value as PunchKind)}
						variant="outline"
						size="lg"
					>
						<ToggleGroupItem value="in">In</ToggleGroupItem>
						<ToggleGroupItem value="out">Out</ToggleGroupItem>
					</ToggleGroup>
					<Button
						size="lg"
						class="h-16 text-xl"
						disabled={!bib()}
						onClick={record}
					>
						Record bib {bib() || "…"} {KIND_LABEL[kind()]}
					</Button>
					<FieldKeypad value={bib()} onChange={setBib} />
					<section class="space-y-2">
						<h2 class="text-sm font-semibold text-foreground">
							{book().entries.length} saved on this device
						</h2>
						<ul class="divide-y divide-border rounded-xl border border-border bg-card">
							<For each={book().entries}>
								{(entry) => (
									<li class="flex items-center gap-3 px-3 py-2 text-sm">
										<span class="w-14 font-display text-lg tabular-nums">
											{entry.competitorNumber}
										</span>
										<span class="flex-1 tabular-nums text-muted-foreground">
											{KIND_LABEL[entry.subSplitKind]}{" "}
											{clock(entry.recordedTimeUtc)}
										</span>
										<Button
											size="sm"
											variant="ghost"
											onClick={() => void removeFromLogbook(entry.id)}
										>
											Delete
										</Button>
									</li>
								)}
							</For>
						</ul>
						<Show when={book().entries.length === 0}>
							<Button
								variant="ghost"
								size="sm"
								onClick={() => void closeLogbook()}
							>
								Close logbook
							</Button>
						</Show>
					</section>
				</div>
			)}
		</Show>
	);
}
