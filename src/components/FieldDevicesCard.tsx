import { createResource, createSignal, For, Show } from "solid-js";
import { renderSVG } from "uqr";
import ActionError from "~/components/ActionError";
import FormField from "~/components/FormField";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "~/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "~/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import {
	createStationLink,
	getFieldDevices,
	revokeFieldDevice,
	revokeStationLink,
} from "~/field-ops/field-device.functions";

function errorMessage(err: unknown) {
	return err instanceof Error ? err.message : String(err);
}

function formatWhen(value: Date | string | null) {
	if (!value) return "never";
	return new Date(value).toLocaleString(undefined, {
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
	});
}

/** Organizer view: station links for shared devices, and every device that can record. */
export function FieldDevicesCard(props: {
	eventGroupId: string;
	canManage: boolean;
}) {
	const [data, { refetch }] = createResource(
		() => (props.canManage ? props.eventGroupId : undefined),
		(eventGroupId) => getFieldDevices({ data: { eventGroupId } }),
	);
	const stationName = (id: string) =>
		data()?.stations.find((s) => s.id === id)?.code ?? "removed";

	const [createOpen, setCreateOpen] = createSignal(false);
	const [label, setLabel] = createSignal("");
	const [stationIds, setStationIds] = createSignal<string[]>([]);
	const [pin, setPin] = createSignal("");
	const [error, setError] = createSignal<string>();
	const [busy, setBusy] = createSignal(false);
	const [created, setCreated] = createSignal<{ label: string; url: string }>();
	const [copied, setCopied] = createSignal(false);

	const create = async (event: Event) => {
		event.preventDefault();
		setBusy(true);
		setError(undefined);
		try {
			const { code } = await createStationLink({
				data: {
					eventGroupId: props.eventGroupId,
					label: label(),
					timingPointIds: stationIds(),
					pin: pin() || undefined,
				},
			});
			const url = new URL("/field", window.location.origin);
			url.searchParams.set("join", code);
			setCreated({ label: label(), url: url.href });
			setCreateOpen(false);
			setLabel("");
			setStationIds([]);
			setPin("");
			await refetch();
		} catch (err) {
			setError(errorMessage(err));
		} finally {
			setBusy(false);
		}
	};

	const copy = async (url: string) => {
		await navigator.clipboard.writeText(url);
		setCopied(true);
		setTimeout(() => setCopied(false), 2500);
	};

	const revokeLink = async (id: string) => {
		await revokeStationLink({ data: { eventGroupId: props.eventGroupId, id } });
		await refetch();
	};

	const revokeDevice = async (id: string) => {
		await revokeFieldDevice({ data: { eventGroupId: props.eventGroupId, id } });
		await refetch();
	};

	return (
		<Show when={props.canManage}>
			<Card>
				<CardHeader class="flex flex-row items-start justify-between gap-4 space-y-0">
					<div>
						<CardTitle class="font-display text-lg font-normal">
							Field devices
						</CardTitle>
						<CardDescription>
							Staff set up their own phones at /field while signed in. For a
							shared station tablet, create a station link and open it on the
							tablet.
						</CardDescription>
					</div>
					<Button size="sm" onClick={() => setCreateOpen(true)}>
						New station link
					</Button>
				</CardHeader>
				<CardContent class="space-y-5">
					<ActionError
						error={data.error ? errorMessage(data.error) : undefined}
					/>
					<section class="space-y-2">
						<h4 class="page-label">Station links</h4>
						<Show
							when={(data()?.links.length ?? 0) > 0}
							fallback={
								<p class="text-xs text-muted-foreground">No station links.</p>
							}
						>
							<ul class="divide-y divide-border rounded-lg border border-border">
								<For each={data()?.links}>
									{(link) => (
										<li class="flex items-center justify-between gap-3 px-3 py-2 text-xs">
											<div class="min-w-0">
												<p class="font-semibold text-foreground">
													{link.label}
												</p>
												<p class="text-muted-foreground">
													{link.timingPointIds.map(stationName).join(", ")}
													{link.hasPin ? " · PIN" : ""} · until{" "}
													{formatWhen(link.expiresAt)}
												</p>
											</div>
											<Button
												variant="destructive-ghost"
												size="xs"
												onClick={() => void revokeLink(link.id)}
											>
												Revoke
											</Button>
										</li>
									)}
								</For>
							</ul>
						</Show>
					</section>
					<section class="space-y-2">
						<h4 class="page-label">Devices that can record</h4>
						<Show
							when={(data()?.devices.length ?? 0) > 0}
							fallback={
								<p class="text-xs text-muted-foreground">
									No devices set up yet.
								</p>
							}
						>
							<ul class="divide-y divide-border rounded-lg border border-border">
								<For each={data()?.devices}>
									{(item) => (
										<li class="flex items-center justify-between gap-3 px-3 py-2 text-xs">
											<div class="min-w-0">
												<p class="flex items-center gap-2 font-semibold text-foreground">
													{item.label}
													<Badge
														variant={item.kind === "station" ? "clay" : "sage"}
														class="text-2xs"
													>
														{item.kind === "station" ? "Station" : "Personal"}
													</Badge>
												</p>
												<p class="text-muted-foreground">
													{item.personName ? `${item.personName} · ` : ""}
													{item.timingPointIds.map(stationName).join(", ")} ·
													last seen {formatWhen(item.lastSeenAt)}
												</p>
											</div>
											<Button
												variant="destructive-ghost"
												size="xs"
												onClick={() => void revokeDevice(item.id)}
											>
												Revoke
											</Button>
										</li>
									)}
								</For>
							</ul>
						</Show>
					</section>
				</CardContent>
			</Card>

			<Dialog open={createOpen()} onOpenChange={setCreateOpen}>
				<DialogContent class="max-w-md">
					<DialogHeader>
						<DialogTitle>New station link</DialogTitle>
						<DialogDescription>
							Any device that opens this link can record at the stations you
							pick, until the event ends. Revoke it here if it leaks.
						</DialogDescription>
					</DialogHeader>
					<form onSubmit={create} class="space-y-4">
						<FormField
							label="Name"
							value={label()}
							onChange={setLabel}
							placeholder="Twin Lakes crew"
							required
						/>
						<fieldset class="space-y-2">
							<legend class="text-sm font-semibold text-foreground">
								Stations
							</legend>
							<ToggleGroup
								multiple
								class="flex flex-wrap justify-start gap-2"
								value={stationIds()}
								onChange={setStationIds}
								variant="outline"
								size="sm"
							>
								<For each={data()?.stations}>
									{(station) => (
										<ToggleGroupItem value={station.id}>
											{station.name}
										</ToggleGroupItem>
									)}
								</For>
							</ToggleGroup>
						</fieldset>
						<FormField
							label="Station PIN (optional)"
							type="tel"
							value={pin()}
							onChange={setPin}
							description="4 to 8 digits. Asked when the person recording changes."
						/>
						<ActionError error={error()} />
						<DialogFooter>
							<Button
								type="submit"
								disabled={
									busy() || !label().trim() || stationIds().length === 0
								}
							>
								{busy() ? "Creating…" : "Create link"}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>

			<Dialog
				open={Boolean(created())}
				onOpenChange={(open) => !open && setCreated(undefined)}
			>
				<DialogContent class="max-w-md">
					<Show when={created()}>
						{(link) => (
							<>
								<DialogHeader>
									<DialogTitle>{link().label}</DialogTitle>
									<DialogDescription>
										Scan this on the station device, or send it the link. It's
										shown only once: copy it or print this screen now.
									</DialogDescription>
								</DialogHeader>
								<div
									class="mx-auto w-64 rounded-lg bg-surface-strong p-3"
									innerHTML={renderSVG(link().url, { border: 1 })}
								/>
								<p class="break-all rounded-sm bg-muted p-2 text-2xs text-foreground">
									{link().url}
								</p>
								<DialogFooter>
									<Button onClick={() => void copy(link().url)}>
										{copied() ? "Copied" : "Copy link"}
									</Button>
								</DialogFooter>
							</>
						)}
					</Show>
				</DialogContent>
			</Dialog>
		</Show>
	);
}
