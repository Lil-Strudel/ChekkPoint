import { createSignal, For, Show } from "solid-js";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { chooseStation, device, forgetDevice } from "~/field-ops/device-state";

export function formatGrantDate(iso: string) {
	return new Date(iso).toLocaleString(undefined, {
		weekday: "short",
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
	});
}

/** The device's event, stations, operator and a way to remove its access. */
export function FieldDeviceDetails(props: {
	pendingWrites: number;
	onChangeOperator: () => void;
}) {
	const [confirming, setConfirming] = createSignal(false);

	return (
		<Show when={device()}>
			{(stored) => (
				<section class="space-y-3 rounded-lg border border-border bg-surface p-4 text-sm">
					<div class="flex items-start justify-between gap-2">
						<div>
							<p class="font-semibold text-foreground">
								{stored().grant.eventGroup.name}
							</p>
							<p class="text-xs text-muted-foreground">
								{stored().grant.label} ·{" "}
								{stored().grant.kind === "station"
									? "Shared station device"
									: "Personal device"}
							</p>
						</div>
						<Badge variant="sage">
							{stored().grant.stations.length === 1
								? stored().grant.stations[0].code
								: `${stored().grant.stations.length} stations`}
						</Badge>
					</div>
					<dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
						<dt class="text-muted-foreground">Recording as</dt>
						<dd class="flex items-center justify-between gap-2 text-foreground">
							<span>{stored().operator?.name ?? "Not set"}</span>
							<Button variant="link" size="xs" onClick={props.onChangeOperator}>
								Change
							</Button>
						</dd>
						<dt class="text-muted-foreground">Access until</dt>
						<dd class="text-foreground">
							{formatGrantDate(stored().grant.expiresAt)}
						</dd>
					</dl>
					<div class="border-t border-border pt-3">
						<Show
							when={confirming()}
							fallback={
								<Button
									variant="destructive-ghost"
									size="sm"
									disabled={props.pendingWrites > 0}
									onClick={() => setConfirming(true)}
								>
									Remove this device's access
								</Button>
							}
						>
							<p class="mb-2 text-xs text-muted-foreground">
								The device stops recording for {stored().grant.eventGroup.name}{" "}
								until it's set up again.
							</p>
							<div class="flex gap-2">
								<Button
									variant="destructive"
									size="sm"
									onClick={() => void forgetDevice()}
								>
									Remove access
								</Button>
								<Button
									variant="outline"
									size="sm"
									onClick={() => setConfirming(false)}
								>
									Keep it
								</Button>
							</div>
						</Show>
						<Show when={props.pendingWrites > 0}>
							<p class="mt-1 text-xs text-muted-foreground">
								Available once every waiting time has synced.
							</p>
						</Show>
					</div>
				</section>
			)}
		</Show>
	);
}

/** Pick which of the device's stations this screen records for. */
export function FieldStationPicker() {
	return (
		<Show when={device()}>
			{(stored) => (
				<section class="space-y-3">
					<h2 class="font-display text-2xl font-normal text-foreground">
						Which station are you at?
					</h2>
					<ToggleGroup
						class="grid grid-cols-1 gap-2"
						value={stored().stationId ?? ""}
						onChange={(value) => {
							if (value) void chooseStation(value);
						}}
						variant="outline"
					>
						<For each={stored().grant.stations}>
							{(station) => (
								<ToggleGroupItem
									value={station.id}
									tone="subtle"
									class="h-auto justify-between p-4 text-left"
								>
									<span class="font-semibold text-foreground">
										{station.name}
									</span>
									<Badge variant="outline" class="tabular-nums">
										{station.code}
									</Badge>
								</ToggleGroupItem>
							)}
						</For>
					</ToggleGroup>
				</section>
			)}
		</Show>
	);
}
