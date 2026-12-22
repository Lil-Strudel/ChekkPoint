import { cva, type VariantProps } from "class-variance-authority";
import type { JSX } from "solid-js";
import { Show, splitProps } from "solid-js";
import { cn } from "~/lib/utils";

export const statTileVariants = cva("rounded-xl border p-3 shadow-xs", {
	variants: {
		tone: {
			neutral: "border-border bg-card text-foreground",
			forest: "border-forest/30 bg-forest/5 text-forest",
			clay: "border-clay/30 bg-clay/5 text-clay",
			destructive: "border-destructive/30 bg-destructive/5 text-destructive",
		},
	},
	defaultVariants: { tone: "neutral" },
});

export type StatTileProps = VariantProps<typeof statTileVariants> & {
	label: string;
	value: JSX.Element;
	hint?: JSX.Element;
	class?: string;
};

/** A labelled headline number, as in the custody bars on race-control pages. */
export const StatTile = (props: StatTileProps) => {
	const [local] = splitProps(props, [
		"label",
		"value",
		"hint",
		"tone",
		"class",
	]);

	return (
		<div
			data-slot="stat-tile"
			class={cn(statTileVariants({ tone: local.tone }), local.class)}
		>
			<div class="text-2xs font-medium uppercase tracking-wider">
				{local.label}
			</div>
			<div class="mt-1 font-display text-3xl font-normal leading-none tabular-nums">
				{local.value}
			</div>
			<Show when={local.hint}>
				<div class="mt-1 text-2xs text-muted-foreground">{local.hint}</div>
			</Show>
		</div>
	);
};
