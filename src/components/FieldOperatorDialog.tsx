import { createSignal, For, Show } from "solid-js";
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
import {
	checkStationPin,
	device,
	type FieldOperator,
	setOperator,
} from "~/field-ops/device-state";

/**
 * Shift change on a shared device. Works offline: names come from the synced
 * staff list or are typed, and the station PIN is checked on the device.
 */
export function FieldOperatorDialog(props: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	staff: FieldOperator[];
	required?: boolean;
}) {
	const [name, setName] = createSignal("");
	const [pin, setPin] = createSignal("");
	const [error, setError] = createSignal<string>();
	const hasPin = () => Boolean(device()?.grant.pin);

	const save = async (operator: FieldOperator) => {
		setError(undefined);
		if (hasPin() && !(await checkStationPin(pin()))) {
			setError("That PIN doesn't match this station's PIN.");
			return;
		}
		await setOperator(operator);
		setName("");
		setPin("");
		props.onOpenChange(false);
	};

	const submitTyped = (event: Event) => {
		event.preventDefault();
		const typed = name().trim();
		if (!typed) return;
		const known = props.staff.find(
			(person) => person.name.toLowerCase() === typed.toLowerCase(),
		);
		void save(known ?? { name: typed, personId: null });
	};

	return (
		<Dialog
			open={props.open}
			onOpenChange={(open) => {
				if (!open && props.required && !device()?.operator) return;
				props.onOpenChange(open);
			}}
		>
			<DialogContent class="max-w-md">
				<DialogHeader>
					<DialogTitle>Who's recording?</DialogTitle>
					<DialogDescription>
						Times you record are marked with your name, so race control knows
						who to ask about them.
					</DialogDescription>
				</DialogHeader>
				<form onSubmit={submitTyped} class="space-y-4">
					<Show when={hasPin()}>
						<FormField
							label="Station PIN"
							type="tel"
							value={pin()}
							onChange={setPin}
							description="Ask your station captain."
							required
						/>
					</Show>
					<Show when={props.staff.length > 0}>
						<div class="space-y-2">
							<p class="text-sm font-semibold text-foreground">
								Pick your name
							</p>
							<div class="flex flex-wrap gap-2">
								<For each={props.staff}>
									{(person) => (
										<Button
											type="button"
											variant="outline"
											size="sm"
											onClick={() => void save(person)}
										>
											{person.name}
										</Button>
									)}
								</For>
							</div>
						</div>
					</Show>
					<FormField
						label={props.staff.length > 0 ? "Or type your name" : "Your name"}
						value={name()}
						onChange={setName}
						placeholder="First and last name"
					/>
					<ActionError error={error()} />
					<DialogFooter>
						<Button type="submit" disabled={!name().trim()}>
							Start recording
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
