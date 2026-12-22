import {
	createEffect,
	createSignal,
	createUniqueId,
	For,
	Show,
} from "solid-js";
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
import { NativeSelect } from "~/components/ui/native-select";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import type { FieldBoard } from "~/field-ops/use-field-board";
import type { FieldActions } from "./FieldEntryScreen";

const REASONS = [
	{ id: "voluntary", label: "Chose to stop" },
	{ id: "injury", label: "Injury" },
	{ id: "medical", label: "Medical" },
	{ id: "cutoff", label: "Missed a cutoff" },
	{ id: "other", label: "Other" },
];

/** Report a runner who stopped here, or who withdrew out on the course. */
export function FieldDropDialog(props: {
	open: boolean;
	bib: string;
	onClose: () => void;
	board: FieldBoard;
	actions: FieldActions;
}) {
	const [bib, setBib] = createSignal("");
	const [kind, setKind] = createSignal<"dnf" | "retired">("dnf");
	const [reason, setReason] = createSignal("voluntary");
	const [location, setLocation] = createSignal("");
	const [error, setError] = createSignal<string>();
	const reasonId = createUniqueId();

	createEffect(() => {
		if (!props.open) return;
		setBib(props.bib);
		setKind("dnf");
		setReason("voluntary");
		setLocation("");
		setError(undefined);
	});

	const runner = () => props.board.rowsByBib().get(bib().trim());

	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		const row = runner();
		if (!row) return setError(`No runner with bib ${bib()}`);
		try {
			props.actions.drop(row, {
				dropKind: kind(),
				dropReason: reason(),
				dropLocationDescription:
					kind() === "retired" ? location().trim() : undefined,
			});
			props.onClose();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		}
	};

	return (
		<Dialog open={props.open} onOpenChange={(open) => !open && props.onClose()}>
			<DialogContent class="max-w-md">
				<DialogHeader>
					<DialogTitle>Report a drop</DialogTitle>
					<DialogDescription>
						Race control is told as soon as this device has signal.
					</DialogDescription>
				</DialogHeader>
				<form class="space-y-4" onSubmit={submit}>
					<FormField
						label="Bib"
						type="tel"
						value={bib()}
						onChange={setBib}
						required
					/>
					<Show when={bib().trim()}>
						<p class="-mt-2 text-sm text-muted-foreground">
							<Show when={runner()} fallback={`No runner with bib ${bib()}.`}>
								{(row) =>
									`${row().entrant.firstName} ${row().entrant.lastName}`
								}
							</Show>
						</p>
					</Show>
					<ToggleGroup
						class="grid grid-cols-2 gap-2"
						value={kind()}
						onChange={(value) => value && setKind(value as "dnf" | "retired")}
						variant="outline"
					>
						<ToggleGroupItem
							value="dnf"
							tone="subtle"
							class="h-auto flex-col items-start whitespace-normal p-3 text-left"
						>
							<span class="font-semibold text-foreground">Stopped here</span>
							<span class="text-xs text-muted-foreground">
								In our care at this station
							</span>
						</ToggleGroupItem>
						<ToggleGroupItem
							value="retired"
							tone="subtle"
							class="h-auto flex-col items-start whitespace-normal p-3 text-left"
						>
							<span class="font-semibold text-foreground">
								Withdrew on course
							</span>
							<span class="text-xs text-muted-foreground">
								Between stations, not here
							</span>
						</ToggleGroupItem>
					</ToggleGroup>
					<div class="space-y-1.5">
						<label for={reasonId} class="text-sm font-semibold text-foreground">
							Reason
						</label>
						<NativeSelect
							id={reasonId}
							value={reason()}
							onChange={(e) => setReason(e.currentTarget.value)}
						>
							<For each={REASONS}>
								{(option) => <option value={option.id}>{option.label}</option>}
							</For>
						</NativeSelect>
					</div>
					<Show when={kind() === "retired"}>
						<FormField
							label="Last known location"
							value={location()}
							onChange={setLocation}
							placeholder="e.g. 2 miles past the ridge, got a ride out"
						/>
					</Show>
					<ActionError error={error()} />
					<DialogFooter>
						<Button variant="ghost" type="button" onClick={props.onClose}>
							Cancel
						</Button>
						<Button type="submit" variant="destructive" disabled={!runner()}>
							Report drop
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
