import type { PolymorphicProps } from "@kobalte/core/polymorphic";
import * as ToggleButtonPrimitive from "@kobalte/core/toggle-button";
import { cva, type VariantProps } from "class-variance-authority";
import type { ValidComponent } from "solid-js";
import { splitProps } from "solid-js";
import { cn } from "~/lib/utils";

export const toggleVariants = cva(
	"inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50",
	{
		variants: {
			variant: {
				default:
					"bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
				outline:
					"border border-border bg-muted text-muted-foreground shadow-xs hover:text-foreground",
			},
			size: {
				default: "h-9 px-3",
				sm: "h-8 px-2.5 text-xs",
				xs: "h-6 px-2 text-2xs font-medium",
				lg: "h-12 px-4",
			},
			tone: {
				primary:
					"data-[pressed]:border-primary data-[pressed]:bg-primary data-[pressed]:text-primary-foreground",
				clay: "data-[pressed]:border-clay data-[pressed]:bg-clay data-[pressed]:text-primary-foreground",
				destructive:
					"data-[pressed]:border-destructive data-[pressed]:bg-destructive data-[pressed]:text-destructive-foreground",
				ink: "data-[pressed]:border-ink data-[pressed]:bg-ink data-[pressed]:text-paper",
				subtle:
					"data-[pressed]:border-forest data-[pressed]:bg-forest/10 data-[pressed]:text-foreground",
				"subtle-destructive":
					"data-[pressed]:border-destructive data-[pressed]:bg-destructive/10 data-[pressed]:text-foreground",
				deep: "data-[pressed]:border-forest-deep data-[pressed]:bg-forest-deep data-[pressed]:text-primary-foreground",
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
			tone: "primary",
		},
	},
);

export type ToggleProps<T extends ValidComponent = "button"> =
	ToggleButtonPrimitive.ToggleButtonRootProps<T> &
		VariantProps<typeof toggleVariants> & { class?: string | undefined };

export const Toggle = <T extends ValidComponent = "button">(
	props: PolymorphicProps<T, ToggleProps<T>>,
) => {
	const [local, others] = splitProps(props as ToggleProps, [
		"class",
		"variant",
		"size",
		"tone",
	]);
	return (
		<ToggleButtonPrimitive.Root
			data-slot="toggle"
			class={cn(
				toggleVariants({
					variant: local.variant,
					size: local.size,
					tone: local.tone,
				}),
				local.class,
			)}
			{...others}
		/>
	);
};
