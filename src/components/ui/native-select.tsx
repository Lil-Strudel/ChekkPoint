import type { ComponentProps } from "solid-js";
import { splitProps } from "solid-js";
import { cn } from "~/lib/utils";
import { fieldBase } from "./field-styles";

export type NativeSelectProps = ComponentProps<"select">;

/**
 * A styled native <select>, for compact inline pickers and field devices where
 * the platform picker beats a custom listbox. Forms with a visible label use FormSelect.
 */
export const NativeSelect = (props: NativeSelectProps) => {
	const [local, others] = splitProps(props, ["class"]);

	return (
		<select
			data-slot="native-select"
			class={cn(fieldBase, "h-9 cursor-pointer px-3 py-1.5", local.class)}
			{...others}
		/>
	);
};
