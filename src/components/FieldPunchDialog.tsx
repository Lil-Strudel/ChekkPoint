import { createEffect, createSignal, For, Match, Show, Switch } from "solid-js";
import ActionError from "~/components/ActionError";
import FormField from "~/components/FormField";
import { Button } from "~/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "~/components/ui/dialog";
import type { PunchKind } from "~/field-ops/eta";
import { KIND_LABEL } from "~/field-ops/field-display";
import type { FieldBoard } from "~/field-ops/use-field-board";
import { utcToZonedLocal, zonedLocalToUtc } from "~/lib/zoned-time";
import type { FieldActions } from "./FieldEntryScreen";

type Mode = "menu" | "bib" | "time";

export const TIME_PATTERN = /^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

function timeOfDay(iso: string, timeZone: string) {
	return new Intl.DateTimeFormat("en-GB", {
		timeZone,
		hourCycle: "h23",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
	}).format(new Date(iso));
}

/** Undo, fix or repeat one recorded time. Fixes keep the original on record, voided. */
export function FieldPunchDialog(props: {
	punchId: string | null;
	onClose: () => void;
	board: FieldBoard;
	actions: FieldActions;
	timeZone: string;
}) {
	const [mode, setMode] = createSignal<Mode>("menu");
	const [bib, setBib] = createSignal("");
	const [time, setTime] = createSignal("");
	const [error, setError] = createSignal<string>();

	const punch = () =>
		props.board.punchesQuery().find((p) => p.id === props.punchId);
	const runner = () => {
		const bibNumber = punch()?.competitorNumber;
		return bibNumber ? props.board.rowsByBib().get(bibNumber) : undefined;
	};
	const kinds = (): PunchKind[] => {
		const own = runner()?.kinds ?? [];
		return own.length > 0 ? own : props.board.stationKinds();
	};

	createEffect(() => {
		const current = punch();
		if (!props.punchId || !current) return;
		setMode("menu");
		setError(undefined);
		setBib(current.competitorNumber);
		setTime(timeOfDay(current.recordedTimeUtc, props.timeZone));
	});

	const run = (action: () => void) => {
		try {
			action();
			props.onClose();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		}
	};

	const fixedTime = () => {
		const current = punch();
		if (!current || !TIME_PATTERN.test(time().trim())) return null;
		const date = utcToZonedLocal(
			new Date(current.recordedTimeUtc),
			props.timeZone,
		).slice(0, 10);
		const at = zonedLocalToUtc(`${date}T${time().trim()}`, props.timeZone);
		return Number.isNaN(at.getTime()) ? null : at;
	};

	return (
		<Dialog
			open={props.punchId !== null}
			onOpenChange={(open) => !open && props.onClose()}
		>
			<DialogContent class="max-w-md">
				<Show when={punch()}>
					{(current) => (
						<>
							<DialogHeader>
								<DialogTitle>
									Bib {current().competitorNumber}{" "}
									{KIND_LABEL[current().subSplitKind]}{" "}
									{props.actions.clockSeconds(current().recordedTimeUtc)}
								</DialogTitle>
								<DialogDescription>
									<Show when={runner()} fallback="Not on the runner list.">
										{(row) =>
											`${row().entrant.firstName} ${row().entrant.lastName}`
										}
									</Show>
									<Show when={current().sourceOperator}>
										{(name) => <> · recorded by {name()}</>}
									</Show>
									<Show when={current().$hasPendingWrites}>
										{" "}
										· not sent yet
									</Show>
								</DialogDescription>
							</DialogHeader>
							<Switch>
								<Match when={current().status === "rejected_invalid"}>
									<p class="text-sm text-muted-foreground">
										This time was undone. It stays in the record, marked void.
									</p>
								</Match>
								<Match when={mode() === "menu"}>
									<div class="grid grid-cols-2 gap-2">
										<Button variant="outline" onClick={() => setMode("bib")}>
											Fix bib
										</Button>
										<Button variant="outline" onClick={() => setMode("time")}>
											Fix time
										</Button>
										<For
											each={kinds().filter((k) => k !== current().subSplitKind)}
										>
											{(kind) => (
												<Button
													variant="outline"
													onClick={() =>
														run(() =>
															props.actions.correct(current().id, {
																subSplitKind: kind,
															}),
														)
													}
												>
													Change to {KIND_LABEL[kind]}
												</Button>
											)}
										</For>
										<Button
											variant="outline"
											onClick={() =>
												run(() =>
													props.actions.record(
														current().competitorNumber,
														current().subSplitKind,
													),
												)
											}
										>
											Record another now
										</Button>
										<Button
											variant="destructive"
											class="col-span-2"
											onClick={() =>
												run(() => props.actions.undo(current().id))
											}
										>
											Undo this time
										</Button>
									</div>
								</Match>
								<Match when={mode() === "bib"}>
									<form
										class="space-y-3"
										onSubmit={(event) => {
											event.preventDefault();
											run(() =>
												props.actions.correct(current().id, {
													competitorNumber: bib().trim(),
												}),
											);
										}}
									>
										<FormField
											label="Correct bib"
											type="tel"
											value={bib()}
											onChange={setBib}
											required
										/>
										<DialogFooter>
											<Button
												variant="ghost"
												type="button"
												onClick={() => setMode("menu")}
											>
												Back
											</Button>
											<Button
												type="submit"
												disabled={
													!bib().trim() ||
													bib().trim() === current().competitorNumber
												}
											>
												Save bib
											</Button>
										</DialogFooter>
									</form>
								</Match>
								<Match when={mode() === "time"}>
									<form
										class="space-y-3"
										onSubmit={(event) => {
											event.preventDefault();
											const at = fixedTime();
											if (!at) return setError("Enter a time like 14:05:30");
											run(() =>
												props.actions.correct(current().id, { recordedAt: at }),
											);
										}}
									>
										<FormField
											label="Correct time"
											type="text"
											value={time()}
											onChange={setTime}
											placeholder="HH:MM:SS"
											description="Time of day at the race, 24-hour."
											required
										/>
										<DialogFooter>
											<Button
												variant="ghost"
												type="button"
												onClick={() => setMode("menu")}
											>
												Back
											</Button>
											<Button type="submit">Save time</Button>
										</DialogFooter>
									</form>
								</Match>
							</Switch>
							<ActionError error={error()} />
						</>
					)}
				</Show>
			</DialogContent>
		</Dialog>
	);
}
