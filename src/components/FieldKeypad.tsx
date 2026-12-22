import { For } from "solid-js";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { cn } from "~/lib/utils";

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** An on-screen number pad, so typing a bib never opens the phone keyboard. */
export function FieldKeypad(props: {
	value: string;
	onChange: (value: string) => void;
	class?: string;
}) {
	const press = (digit: string) => {
		if (props.value.length < 8) props.onChange(props.value + digit);
	};
	return (
		<div class={cn("grid grid-cols-3 gap-2", props.class)}>
			<For each={DIGITS}>
				{(digit) => (
					<Button
						variant="outline"
						size="lg"
						class="h-14 text-2xl"
						onClick={() => press(digit)}
					>
						{digit}
					</Button>
				)}
			</For>
			<Button
				variant="ghost"
				size="lg"
				class="h-14"
				disabled={!props.value}
				onClick={() => props.onChange("")}
			>
				Clear
			</Button>
			<Button
				variant="outline"
				size="lg"
				class="h-14 text-2xl"
				onClick={() => press("0")}
			>
				0
			</Button>
			<Button
				variant="ghost"
				size="lg"
				class="h-14"
				aria-label="Delete last digit"
				disabled={!props.value}
				onClick={() => props.onChange(props.value.slice(0, -1))}
			>
				<svg
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
					class="size-6"
					aria-hidden="true"
				>
					<path d="M20 5H9l-6 7 6 7h11a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1Z" />
					<path d="m12 9 6 6M18 9l-6 6" />
				</svg>
			</Button>
		</div>
	);
}

/** Shows the bib being typed; a hardware keyboard can type into it too. */
export function BibDisplay(props: {
	value: string;
	onChange: (value: string) => void;
	onEnter?: () => void;
	label?: string;
}) {
	return (
		<Input
			aria-label={props.label ?? "Bib number"}
			inputMode="none"
			autocomplete="off"
			placeholder="Bib"
			value={props.value}
			onInput={(event) =>
				props.onChange(event.currentTarget.value.replace(/\D/g, "").slice(0, 8))
			}
			onKeyDown={(event) => {
				if (event.key === "Enter") props.onEnter?.();
			}}
			class="h-16 text-center font-display text-4xl tabular-nums"
		/>
	);
}
