import type { PolymorphicProps } from "@kobalte/core/polymorphic";
import * as ToggleGroupPrimitive from "@kobalte/core/toggle-group";
import type { VariantProps } from "class-variance-authority";
import type { JSX, ValidComponent } from "solid-js";
import { createContext, splitProps, useContext } from "solid-js";
import { cn } from "~/lib/utils";
import { toggleVariants } from "./toggle";

type ToggleGroupStyle = VariantProps<typeof toggleVariants>;

const ToggleGroupContext = createContext<ToggleGroupStyle>({});

export type ToggleGroupProps<T extends ValidComponent = "div"> =
	ToggleGroupPrimitive.ToggleGroupRootProps<T> &
		ToggleGroupStyle & {
			class?: string | undefined;
			children?: JSX.Element;
		};

export const ToggleGroup = <T extends ValidComponent = "div">(
	props: PolymorphicProps<T, ToggleGroupProps<T>>,
) => {
	const [local, others] = splitProps(props as ToggleGroupProps, [
		"class",
		"children",
		"size",
		"variant",
		"tone",
	]);

	return (
		<ToggleGroupPrimitive.Root
			data-slot="toggle-group"
			class={cn("flex items-center gap-1", local.class)}
			{...others}
		>
			<ToggleGroupContext.Provider
				value={{
					get size() {
						return local.size;
					},
					get variant() {
						return local.variant;
					},
					get tone() {
						return local.tone;
					},
				}}
			>
				{local.children}
			</ToggleGroupContext.Provider>
		</ToggleGroupPrimitive.Root>
	);
};

export type ToggleGroupItemProps<T extends ValidComponent = "button"> =
	ToggleGroupPrimitive.ToggleGroupItemProps<T> &
		ToggleGroupStyle & { class?: string | undefined };

export const ToggleGroupItem = <T extends ValidComponent = "button">(
	props: PolymorphicProps<T, ToggleGroupItemProps<T>>,
) => {
	const [local, others] = splitProps(props as ToggleGroupItemProps, [
		"class",
		"size",
		"variant",
		"tone",
	]);
	const group = useContext(ToggleGroupContext);
	return (
		<ToggleGroupPrimitive.Item
			data-slot="toggle-group-item"
			class={cn(
				toggleVariants({
					size: local.size ?? group.size,
					variant: local.variant ?? group.variant,
					tone: local.tone ?? group.tone,
				}),
				local.class,
			)}
			{...others}
		/>
	);
};
