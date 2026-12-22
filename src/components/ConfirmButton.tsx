import { createSignal, Show } from "solid-js";
import { Button } from "~/components/ui/button";

export default function ConfirmButton(props: {
	label: string;
	confirmLabel?: string;
	pending?: boolean;
	onConfirm: () => void;
}) {
	const [confirming, setConfirming] = createSignal(false);
	let trigger: HTMLButtonElement | undefined;

	// Each state swap unmounts the focused button; hand focus to its
	// replacement so keyboard users aren't dropped back to <body>.
	const cancel = () => {
		setConfirming(false);
		trigger?.focus();
	};

	return (
		<span class="inline-flex flex-wrap gap-2">
			<Show
				when={confirming()}
				fallback={
					<Button
						ref={trigger}
						variant="ghost"
						size="sm"
						onClick={() => setConfirming(true)}
					>
						{props.label}
					</Button>
				}
			>
				<Button
					ref={(el: HTMLButtonElement) => queueMicrotask(() => el.focus())}
					variant="destructive"
					size="sm"
					disabled={props.pending}
					onClick={() => {
						cancel();
						props.onConfirm();
					}}
				>
					{props.confirmLabel ?? `${props.label} for good`}
				</Button>
				<Button variant="ghost" size="sm" onClick={cancel}>
					Keep it
				</Button>
			</Show>
		</span>
	);
}
