import { Match, Switch } from "solid-js";
import ActionError from "~/components/ActionError";
import { Button } from "~/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "~/components/ui/card";
import { device } from "~/field-ops/device-state";
import {
	eventPack,
	eventPackError,
	eventPackLoading,
	refreshEventPack,
} from "~/field-ops/event-pack";
import { activeFieldDb } from "~/field-ops/field-db";
import type { FieldStation } from "~/field-ops/field-device.shared";
import { FieldEntryScreen } from "./FieldEntryScreen";

/** The entry screen once this device's saved times and runner list are open. */
export function FieldStationScreen(props: { station: FieldStation }) {
	const eventGroupId = () => device()?.grant.eventGroup.id;
	const pack = () => {
		const current = eventPack();
		return current && current.eventGroup.id === eventGroupId() ? current : null;
	};
	return (
		<Switch>
			<Match when={activeFieldDb()?.eventGroupId === eventGroupId() && pack()}>
				<FieldEntryScreen
					// biome-ignore lint/style/noNonNullAssertion: guarded by the Match above
					db={activeFieldDb()!}
					// biome-ignore lint/style/noNonNullAssertion: guarded by the Match above
					pack={pack()!}
					station={props.station}
				/>
			</Match>
			<Match when={!pack()}>
				<main class="mx-auto w-full max-w-xl p-4 sm:p-6">
					<Card>
						<CardHeader>
							<CardTitle>Downloading the runner list</CardTitle>
							<CardDescription>
								This needs signal once. After that, {props.station.name} works
								with none.
							</CardDescription>
						</CardHeader>
						<CardContent class="space-y-3">
							<ActionError error={eventPackError() ?? undefined} />
							<Button
								disabled={eventPackLoading() || !eventGroupId()}
								onClick={() => {
									const id = eventGroupId();
									if (id) void refreshEventPack(id);
								}}
							>
								{eventPackLoading() ? "Downloading…" : "Try again"}
							</Button>
						</CardContent>
					</Card>
				</main>
			</Match>
			<Match when={true}>
				<p class="p-8 text-center text-sm text-muted-foreground">
					Opening saved times…
				</p>
			</Match>
		</Switch>
	);
}
