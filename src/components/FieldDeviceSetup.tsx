import { Link } from "@tanstack/solid-router";
import {
	createResource,
	createSignal,
	For,
	Match,
	Show,
	Switch,
} from "solid-js";
import { getViewer } from "~/auth/session.functions";
import ActionError from "~/components/ActionError";
import FormField from "~/components/FormField";
import { Button, buttonVariants } from "~/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "~/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { adoptPreparedDevice } from "~/field-ops/device-state";
import {
	getPreparableEventGroups,
	joinStationWithLink,
	prepareThisDevice,
} from "~/field-ops/field-device.functions";
import { detectPlatform } from "~/pwa/pwa";

function defaultDeviceLabel() {
	const platform = detectPlatform();
	const tablet =
		/iPad|Tablet/.test(navigator.userAgent) ||
		(platform === "ios" &&
			navigator.maxTouchPoints > 1 &&
			!/iPhone/.test(navigator.userAgent));
	if (platform === "desktop") return "Computer";
	if (tablet) return "Tablet";
	return platform === "ios" ? "iPhone" : "Android phone";
}

function errorMessage(err: unknown) {
	return err instanceof Error ? err.message : String(err);
}

function formatDates(startIso: string, endIso: string) {
	const options: Intl.DateTimeFormatOptions = {
		month: "short",
		day: "numeric",
	};
	const start = new Date(startIso).toLocaleDateString(undefined, options);
	const end = new Date(endIso).toLocaleDateString(undefined, options);
	return start === end ? start : `${start} – ${end}`;
}

/** A signed-in staff member prepares their own phone for their stations. */
export function PersonalDeviceSetup() {
	const [viewer] = createResource(() =>
		navigator.onLine ? getViewer().catch(() => null) : Promise.resolve(null),
	);
	const [groups] = createResource(
		() => viewer() ?? undefined,
		() => getPreparableEventGroups(),
	);
	const [eventGroupId, setEventGroupId] = createSignal<string>("");
	const [label, setLabel] = createSignal(defaultDeviceLabel());
	const [error, setError] = createSignal<string>();
	const [busy, setBusy] = createSignal(false);

	const prepare = async (event: Event) => {
		event.preventDefault();
		if (!eventGroupId()) return;
		setBusy(true);
		setError(undefined);
		try {
			await adoptPreparedDevice(
				await prepareThisDevice({
					data: { eventGroupId: eventGroupId(), label: label() },
				}),
			);
		} catch (err) {
			setError(errorMessage(err));
		} finally {
			setBusy(false);
		}
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>Set up your phone</CardTitle>
				<CardDescription>
					For volunteers with a ChekkPoint account. After this, the phone
					records at your stations all race weekend without signing in again.
				</CardDescription>
			</CardHeader>
			<CardContent>
				<Switch>
					<Match when={!navigator.onLine}>
						<p class="text-sm text-muted-foreground">
							You're offline. Set up needs signal once; do it before you head
							out.
						</p>
					</Match>
					<Match when={viewer.loading}>
						<p class="text-sm text-muted-foreground">Checking sign-in…</p>
					</Match>
					<Match when={!viewer()}>
						<Link
							to="/sign-in"
							search={{ redirect: "/field" }}
							class={buttonVariants({ class: "w-full" })}
						>
							Sign in to set up
						</Link>
					</Match>
					<Match when={groups.loading}>
						<p class="text-sm text-muted-foreground">Finding your events…</p>
					</Match>
					<Match when={groups.error}>
						<ActionError error={errorMessage(groups.error)} />
					</Match>
					<Match when={groups()?.length === 0}>
						<p class="text-sm text-muted-foreground">
							Signed in as {viewer()?.user.name}, but you aren't assigned to a
							station at any upcoming event. Ask the race organizer to add you
							to their staff.
						</p>
					</Match>
					<Match when={groups()}>
						{(list) => (
							<form onSubmit={prepare} class="space-y-4">
								<fieldset class="space-y-2">
									<legend class="text-sm font-semibold text-foreground">
										Which event?
									</legend>
									<ToggleGroup
										class="grid grid-cols-1 gap-2"
										value={eventGroupId()}
										onChange={(value) => setEventGroupId(value ?? "")}
										variant="outline"
									>
										<For each={list()}>
											{(group) => (
												<ToggleGroupItem
													value={group.id}
													tone="subtle"
													class="h-auto flex-col items-start justify-start whitespace-normal p-3 text-left"
												>
													<span class="font-semibold text-foreground">
														{group.name}
													</span>
													<span class="text-xs text-muted-foreground">
														{group.organizationName} ·{" "}
														{formatDates(group.startDate, group.endDate)}
													</span>
													<span class="text-xs text-muted-foreground">
														{group.stations.map((s) => s.name).join(", ")}
													</span>
												</ToggleGroupItem>
											)}
										</For>
									</ToggleGroup>
								</fieldset>
								<FormField
									label="Name this device"
									value={label()}
									onChange={setLabel}
									description="Shown to the organizer, so they can tell devices apart."
									required
								/>
								<ActionError error={error()} />
								<Button
									type="submit"
									class="w-full"
									disabled={busy() || !eventGroupId()}
								>
									{busy() ? "Setting up…" : "Set up this device"}
								</Button>
							</form>
						)}
					</Match>
				</Switch>
			</CardContent>
		</Card>
	);
}

/** A shared station device joins through a link or QR code from the organizer. */
export function JoinStationSetup(props: { code: string; onDone: () => void }) {
	const [label, setLabel] = createSignal(defaultDeviceLabel());
	const [error, setError] = createSignal<string>();
	const [busy, setBusy] = createSignal(false);

	const join = async (event: Event) => {
		event.preventDefault();
		setBusy(true);
		setError(undefined);
		try {
			await adoptPreparedDevice(
				await joinStationWithLink({
					data: { code: props.code, label: label() },
				}),
			);
			props.onDone();
		} catch (err) {
			setError(errorMessage(err));
		} finally {
			setBusy(false);
		}
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>Join a station</CardTitle>
				<CardDescription>
					This link sets the device up for a station. Anyone using it can record
					times there, so keep the device with the station crew.
				</CardDescription>
			</CardHeader>
			<CardContent>
				<Show
					when={navigator.onLine}
					fallback={
						<p class="text-sm text-muted-foreground">
							You're offline. Open this link again once you have signal.
						</p>
					}
				>
					<form onSubmit={join} class="space-y-4">
						<FormField
							label="Name this device"
							value={label()}
							onChange={setLabel}
							description="For example: Twin Lakes tablet."
							required
						/>
						<ActionError error={error()} />
						<Button type="submit" class="w-full" disabled={busy()}>
							{busy() ? "Joining…" : "Join station"}
						</Button>
					</form>
				</Show>
			</CardContent>
		</Card>
	);
}

export function StationLinkHelp() {
	return (
		<Card>
			<CardHeader>
				<CardTitle>Using a shared station device?</CardTitle>
				<CardDescription>
					Open the station link or scan the QR code the race organizer gave you.
					No account needed.
				</CardDescription>
			</CardHeader>
			<CardContent>
				<Link to="/field/ready" class={buttonVariants({ variant: "outline" })}>
					Read the setup guide
				</Link>
			</CardContent>
		</Card>
	);
}
