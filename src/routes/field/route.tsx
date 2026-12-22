import { createFileRoute, Link, Outlet } from "@tanstack/solid-router";
import { onMount } from "solid-js";
import { ReadinessPill, useFieldReadiness } from "~/components/FieldReadiness";
import { FieldUpdateBanner } from "~/components/FieldUpdateBanner";
import { startPwa } from "~/pwa/pwa";

export const Route = createFileRoute("/field")({
	ssr: false,
	staticData: { hideChrome: true },
	head: () => ({ meta: [{ title: "ChekkPoint Field" }] }),
	component: FieldLayout,
});

function FieldLayout() {
	onMount(startPwa);
	const readiness = useFieldReadiness();

	return (
		<div class="flex h-dvh flex-col overflow-hidden">
			<FieldUpdateBanner pendingWrites={0} />
			<header class="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4">
				<Link to="/field" class="flex items-center gap-2 text-foreground">
					<svg class="h-5 w-6" viewBox="0 0 38 30" aria-hidden="true">
						<path d="M0 30 L13 6 L21 20 L26 12 L38 30 Z" fill="currentColor" />
						<circle cx="22" cy="4" r="3" fill="var(--clay)" />
					</svg>
					<span class="font-display text-xl">Field</span>
				</Link>
				<ReadinessPill
					checks={readiness.checks()}
					overall={readiness.overall()}
				/>
			</header>
			<div class="flex-1 overflow-y-auto">
				<Outlet />
			</div>
		</div>
	);
}
