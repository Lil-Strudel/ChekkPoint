import { createFileRoute, Link, Outlet } from "@tanstack/solid-router";
import { createEffect, createSignal, onCleanup, onMount, Show } from "solid-js";
import { FieldDeviceDetails } from "~/components/FieldDeviceDetails";
import { FieldOperatorDialog } from "~/components/FieldOperatorDialog";
import { ReadinessPill, useFieldReadiness } from "~/components/FieldReadiness";
import { FieldSyncNotices } from "~/components/FieldSyncNotices";
import { FieldUpdateBanner } from "~/components/FieldUpdateBanner";
import { Button } from "~/components/ui/button";
import { showToast, Toaster } from "~/components/ui/toast";
import {
	device,
	loadDevice,
	refreshDeviceGrant,
} from "~/field-ops/device-state";
import { eventPack, startEventPackSync } from "~/field-ops/event-pack";
import { getFieldDb, pendingWrites } from "~/field-ops/field-db";
import {
	loadLogbook,
	logbook,
	uploadLogbookIfReady,
} from "~/field-ops/logbook";
import { startPwa } from "~/pwa/pwa";

export const Route = createFileRoute("/field")({
	ssr: false,
	staticData: { hideChrome: true },
	head: () => ({ meta: [{ title: "ChekkPoint Field" }] }),
	component: FieldLayout,
});

function FieldLayout() {
	const [operatorOpen, setOperatorOpen] = createSignal(false);

	onMount(() => {
		startPwa();
		void loadDevice().then(refreshDeviceGrant);
		void loadLogbook();
		const onOnline = () => {
			void refreshDeviceGrant();
			void uploadLogbookIfReady();
		};
		window.addEventListener("online", onOnline);
		onCleanup(() => window.removeEventListener("online", onOnline));
	});

	createEffect(() => {
		if (!device() || !logbook()?.entries.length) return;
		void uploadLogbookIfReady().then((sent) => {
			if (sent) {
				showToast({
					title: `Sent ${sent} logbook ${sent === 1 ? "time" : "times"}`,
					description: "Race control checks them before they count.",
					variant: "success",
				});
			}
		});
	});

	createEffect(() => {
		const eventGroupId = device()?.grant.eventGroup.id;
		if (!eventGroupId) return;
		onCleanup(startEventPackSync(eventGroupId));
		void getFieldDb(eventGroupId).catch((err) => {
			console.error("Couldn't open this device's saved times", err);
		});
	});

	const readiness = useFieldReadiness();

	const needsOperator = () => Boolean(device() && !device()?.operator);

	return (
		<div class="flex h-dvh flex-col overflow-hidden">
			<FieldUpdateBanner pendingWrites={pendingWrites()} />
			<FieldSyncNotices />
			<header class="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4">
				<Link to="/field" class="flex items-center gap-2 text-foreground">
					<svg class="h-5 w-6" viewBox="0 0 38 30" aria-hidden="true">
						<path d="M0 30 L13 6 L21 20 L26 12 L38 30 Z" fill="currentColor" />
						<circle cx="22" cy="4" r="3" fill="var(--clay)" />
					</svg>
					<span class="font-display text-xl">Field</span>
				</Link>
				<div class="flex items-center gap-2">
					<Show when={device()?.operator}>
						{(operator) => (
							<Button
								variant="ghost"
								size="sm"
								class="hidden sm:inline-flex"
								onClick={() => setOperatorOpen(true)}
							>
								{operator().name}
							</Button>
						)}
					</Show>
					<ReadinessPill
						checks={readiness.checks()}
						overall={readiness.overall()}
					>
						<FieldDeviceDetails
							pendingWrites={pendingWrites()}
							onChangeOperator={() => setOperatorOpen(true)}
						/>
					</ReadinessPill>
				</div>
			</header>
			<div class="flex-1 overflow-y-auto">
				<Outlet />
			</div>
			<Toaster class="bottom-14" />
			<FieldOperatorDialog
				open={operatorOpen() || needsOperator()}
				onOpenChange={setOperatorOpen}
				staff={eventPack()?.staff ?? []}
				required={needsOperator()}
			/>
		</div>
	);
}
