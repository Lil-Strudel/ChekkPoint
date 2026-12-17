import type { ComponentProps } from "solid-js";
import { splitProps } from "solid-js";
import { cn } from "~/lib/utils";

export type LabelProps = ComponentProps<"label"> & { for: string };

export const Label = (props: LabelProps) => {
	const [local, others] = splitProps(props, ["class", "for", "children"]);

	return (
		<label
			for={local.for}
			data-slot="label"
			class={cn("text-sm font-medium select-none", local.class)}
			{...others}
		>
			{local.children}
		</label>
	);
};
