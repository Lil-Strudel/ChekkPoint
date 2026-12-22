import type { ComponentProps } from "solid-js";
import { splitProps } from "solid-js";
import { cn } from "~/lib/utils";
import { multiLineField } from "./field-styles";

export type TextareaProps = ComponentProps<"textarea">;

export const Textarea = (props: TextareaProps) => {
	const [local, others] = splitProps(props, ["class"]);

	return (
		<textarea
			data-slot="textarea"
			class={cn(multiLineField, local.class)}
			{...others}
		/>
	);
};
