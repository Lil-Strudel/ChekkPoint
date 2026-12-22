import { createEffect, createSignal, For, Show } from "solid-js";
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
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import type { PunchKind } from "~/field-ops/eta";
import { KIND_LABEL } from "~/field-ops/field-display";
import type { FieldBoard } from "~/field-ops/use-field-board";
import { utcToZonedLocal, zonedLocalToUtc } from "~/lib/zoned-time";
import type { FieldActions } from "./FieldEntryScreen";
import { TIME_PATTERN } from "./FieldPunchDialog";

/** Copy times from a paper log, in the race's time zone. Stays open for the next line. */
export function FieldPaperEntryDialog(props: {
	open: boolean;
	onClose: () => void;
	board: FieldBoard;
	actions: FieldActions;
	timeZone: string;
}) {
	const [bib, setBib] = createSignal("");
	const [time, setTime] = createSignal("");
	const [date, setDate] = createSignal("");
	const [kind, setKind] = createSignal<PunchKind>("in");
	const [error, setError] = createSignal<string>();
	const [saved, setSaved] = createSignal<string>();

	createEffect(() => {
		if (!props.open) return;
		setDate(utcToZonedLocal(new Date(), props.timeZone).slice(0, 10));
		setKind(props.board.stationKinds()[0]);
		setBib("");
		setTime("");
		setError(undefined);
		setSaved(undefined);
	});

	const runner = () => props.board.rowsByBib().get(bib().trim());

	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		setError(undefined);
		if (!TIME_PATTERN.test(time().trim())) {
			return setError("Enter the time as HH:MM or HH:MM:SS, 24-hour.");
		}
		const at = zonedLocalToUtc(`${date()}T${time().trim()}`, props.timeZone);
		if (Number.isNaN(at.getTime())) return setError("Check the date.");
		if (at.getTime() > Date.now() + 60_000) {
			return setError("That time is in the future. Check the date and time.");
		}
		props.actions.record(bib().trim(), kind(), at, { quiet: true });
		setSaved(
			`Saved bib ${bib().trim()} ${KIND_LABEL[kind()]} ${time().trim()}`,
		);
		setBib("");
		setTime("");
	};

	return (
		<Dialog open={props.open} onOpenChange={(open) => !open && props.onClose()}>
			<DialogContent class="max-w-md">
				<DialogHeader>
					<DialogTitle>Enter times from paper</DialogTitle>
					<DialogDescription>
						For times written down when the device wasn't used. Race time zone:{" "}
						{props.timeZone}.
					</DialogDescription>
				</DialogHeader>
				<form class="space-y-4" onSubmit={submit}>
					<div class="grid grid-cols-2 gap-3">
						<FormField
							label="Bib"
							type="tel"
							value={bib()}
							onChange={setBib}
							required
						/>
						<FormField
							label="Time"
							value={time()}
							onChange={setTime}
							placeholder="14:05:30"
							required
						/>
					</div>
					<Show when={bib().trim()}>
						<p class="-mt-2 text-sm text-muted-foreground">
							<Show
								when={runner()}
								fallback={`No runner with bib ${bib()}. It can still be recorded.`}
							>
								{(row) =>
									`${row().entrant.firstName} ${row().entrant.lastName}`
								}
							</Show>
						</p>
					</Show>
					<Show when={props.board.stationKinds().length > 1}>
						<ToggleGroup
							class="grid auto-cols-fr grid-flow-col gap-2"
							value={kind()}
							onChange={(value) => value && setKind(value as PunchKind)}
							variant="outline"
						>
							<For each={props.board.stationKinds()}>
								{(option) => (
									<ToggleGroupItem value={option}>
										{KIND_LABEL[option]}
									</ToggleGroupItem>
								)}
							</For>
						</ToggleGroup>
					</Show>
					<FormField
						label="Date"
						type="date"
						value={date()}
						onChange={setDate}
						required
					/>
					<ActionError error={error()} />
					<Show when={saved()}>
						<p
							role="status"
							class="text-sm font-semibold text-success-foreground"
						>
							{saved()}
						</p>
					</Show>
					<DialogFooter>
						<Button variant="ghost" type="button" onClick={props.onClose}>
							Done
						</Button>
						<Button type="submit" disabled={!bib().trim() || !time().trim()}>
							Save and next
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
