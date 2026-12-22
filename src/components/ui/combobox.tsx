import * as ComboboxPrimitive from "@kobalte/core/combobox";
import type { PolymorphicProps } from "@kobalte/core/polymorphic";
import type { JSX, ValidComponent } from "solid-js";
import { Show, splitProps } from "solid-js";
import { cn } from "~/lib/utils";
import { fieldBase } from "./field-styles";

export const Combobox = ComboboxPrimitive.Root;
export const ComboboxItemLabel = ComboboxPrimitive.ItemLabel;
export const ComboboxItemDescription = ComboboxPrimitive.ItemDescription;
export const ComboboxHiddenSelect = ComboboxPrimitive.HiddenSelect;

export type ComboboxItemProps<T extends ValidComponent = "li"> =
	ComboboxPrimitive.ComboboxItemProps<T> & {
		class?: string | undefined;
	};

export const ComboboxItem = <T extends ValidComponent = "li">(
	props: PolymorphicProps<T, ComboboxItemProps<T>>,
) => {
	const [local, others] = splitProps(props as ComboboxItemProps, ["class"]);
	return (
		<ComboboxPrimitive.Item
			data-slot="combobox-item"
			class={cn(
				"relative flex cursor-pointer select-none items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-sm outline-hidden data-[disabled]:pointer-events-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:opacity-50",
				local.class,
			)}
			{...others}
		/>
	);
};

export type ComboboxItemIndicatorProps<T extends ValidComponent = "div"> =
	ComboboxPrimitive.ComboboxItemIndicatorProps<T> & {
		children?: JSX.Element;
	};

export const ComboboxItemIndicator = <T extends ValidComponent = "div">(
	props: PolymorphicProps<T, ComboboxItemIndicatorProps<T>>,
) => {
	const [local, others] = splitProps(props as ComboboxItemIndicatorProps, [
		"children",
	]);
	return (
		<ComboboxPrimitive.ItemIndicator {...others}>
			<Show
				when={local.children}
				fallback={
					<svg
						xmlns="http://www.w3.org/2000/svg"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
						class="size-4"
						aria-hidden="true"
					>
						<path d="M5 12l5 5l10 -10" />
					</svg>
				}
			>
				{(children) => children()}
			</Show>
		</ComboboxPrimitive.ItemIndicator>
	);
};

export type ComboboxSectionProps<T extends ValidComponent = "li"> =
	ComboboxPrimitive.ComboboxSectionProps<T> & { class?: string | undefined };

export const ComboboxSection = <T extends ValidComponent = "li">(
	props: PolymorphicProps<T, ComboboxSectionProps<T>>,
) => {
	const [local, others] = splitProps(props as ComboboxSectionProps, ["class"]);
	return (
		<ComboboxPrimitive.Section
			data-slot="combobox-section"
			class={cn(
				"overflow-hidden px-2 pt-2 pb-1 text-xs font-bold uppercase tracking-widest text-forest",
				local.class,
			)}
			{...others}
		/>
	);
};

export type ComboboxControlProps<
	U,
	T extends ValidComponent = "div",
> = ComboboxPrimitive.ComboboxControlProps<U, T> & {
	class?: string | undefined;
};

export const ComboboxControl = <T, U extends ValidComponent = "div">(
	props: PolymorphicProps<U, ComboboxControlProps<T>>,
) => {
	const [local, others] = splitProps(props as ComboboxControlProps<T>, [
		"class",
	]);
	return (
		<ComboboxPrimitive.Control
			data-slot="combobox-control"
			class={cn(
				fieldBase,
				"flex h-9 items-center px-3 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/40",
				local.class,
			)}
			{...others}
		/>
	);
};

export type ComboboxInputProps<T extends ValidComponent = "input"> =
	ComboboxPrimitive.ComboboxInputProps<T> & { class?: string | undefined };

export const ComboboxInput = <T extends ValidComponent = "input">(
	props: PolymorphicProps<T, ComboboxInputProps<T>>,
) => {
	const [local, others] = splitProps(props as ComboboxInputProps, ["class"]);
	return (
		<ComboboxPrimitive.Input
			data-slot="combobox-input"
			class={cn(
				"flex size-full bg-transparent text-sm outline-hidden placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50",
				local.class,
			)}
			{...others}
		/>
	);
};

export type ComboboxTriggerProps<T extends ValidComponent = "button"> =
	ComboboxPrimitive.ComboboxTriggerProps<T> & {
		class?: string | undefined;
		children?: JSX.Element;
	};

export const ComboboxTrigger = <T extends ValidComponent = "button">(
	props: PolymorphicProps<T, ComboboxTriggerProps<T>>,
) => {
	const [local, others] = splitProps(props as ComboboxTriggerProps, [
		"class",
		"children",
	]);
	return (
		<ComboboxPrimitive.Trigger
			data-slot="combobox-trigger"
			class={cn("size-4 opacity-50", local.class)}
			{...others}
		>
			<ComboboxPrimitive.Icon>
				<Show
					when={local.children}
					fallback={
						<svg
							xmlns="http://www.w3.org/2000/svg"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
							class="size-4"
							aria-hidden="true"
						>
							<path d="M8 9l4 -4l4 4" />
							<path d="M16 15l-4 4l-4 -4" />
						</svg>
					}
				>
					{(children) => children()}
				</Show>
			</ComboboxPrimitive.Icon>
		</ComboboxPrimitive.Trigger>
	);
};

export type ComboboxContentProps<T extends ValidComponent = "div"> =
	ComboboxPrimitive.ComboboxContentProps<T> & { class?: string | undefined };

export const ComboboxContent = <T extends ValidComponent = "div">(
	props: PolymorphicProps<T, ComboboxContentProps<T>>,
) => {
	const [local, others] = splitProps(props as ComboboxContentProps, ["class"]);
	return (
		<ComboboxPrimitive.Portal>
			<ComboboxPrimitive.Content
				data-slot="combobox-content"
				class={cn(
					"relative z-50 min-w-32 overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-glass animate-in fade-in-80",
					local.class,
				)}
				{...others}
			>
				<ComboboxPrimitive.Listbox class="m-0 max-h-96 overflow-y-auto p-2" />
			</ComboboxPrimitive.Content>
		</ComboboxPrimitive.Portal>
	);
};
