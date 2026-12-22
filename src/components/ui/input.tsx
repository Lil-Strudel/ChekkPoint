import type { ComponentProps } from "solid-js";
import { splitProps } from "solid-js";
import { cn } from "~/lib/utils";
import { singleLineField } from "./field-styles";

export type InputProps = ComponentProps<"input">;

export const Input = (props: InputProps) => {
	const [local, others] = splitProps(props, ["class", "type"]);

	return (
		<input
			type={local.type ?? "text"}
			data-slot="input"
			class={cn(singleLineField, local.class)}
			{...others}
		/>
	);
};
