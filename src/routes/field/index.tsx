import { createFileRoute, Link, useNavigate } from "@tanstack/solid-router";
import { createSignal, Match, Show, Switch } from "solid-js";
import * as z from "zod";
import { FieldStationPicker } from "~/components/FieldDeviceDetails";
import {
	JoinStationSetup,
	PersonalDeviceSetup,
	StationLinkHelp,
} from "~/components/FieldDeviceSetup";
import { FieldInstallHelp } from "~/components/FieldInstallHelp";
import {
	FieldLogbookScreen,
	FieldLogbookStart,
} from "~/components/FieldLogbook";
import { ReadinessList, useFieldReadiness } from "~/components/FieldReadiness";
import { FieldStationScreen } from "~/components/FieldStationScreen";
import { Button, buttonVariants } from "~/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "~/components/ui/card";
import { device, deviceLoaded } from "~/field-ops/device-state";
import { logbook } from "~/field-ops/logbook";

export const Route = createFileRoute("/field/")({
	validateSearch: z.object({
		join: z.string().optional().catch(undefined),
	}),
	component: FieldHome,
});

function FieldHome() {
	const search = Route.useSearch();
	const navigate = useNavigate();
	const readiness = useFieldReadiness();
	const station = () =>
		device()?.grant.stations.find((s) => s.id === device()?.stationId);
	const clearJoin = () =>
		void navigate({ to: "/field", search: {}, replace: true });

	const [settingUp, setSettingUp] = createSignal(false);
	const recording = () => deviceLoaded() && !search().join && station();

	return (
		<Show
			when={recording()}
			fallback={
				<main class="mx-auto flex w-full max-w-xl flex-col gap-6 p-4 sm:p-6">
					<Switch>
						<Match when={!deviceLoaded()}>{null}</Match>
						<Match when={search().join && !device()}>
							<JoinStationSetup code={search().join ?? ""} onDone={clearJoin} />
						</Match>
						<Match when={search().join && device()}>
							<Card>
								<CardHeader>
									<CardTitle>This device is already set up</CardTitle>
									<CardDescription>
										It records for {device()?.grant.eventGroup.name}. To use the
										new station link instead, remove this device's access from
										the status panel first.
									</CardDescription>
								</CardHeader>
								<CardContent>
									<Link
										to="/field"
										search={{}}
										class={buttonVariants({ variant: "outline" })}
									>
										Keep the current setup
									</Link>
								</CardContent>
							</Card>
						</Match>
						<Match when={!device() && logbook() && !settingUp()}>
							<FieldLogbookScreen />
							<Button variant="outline" onClick={() => setSettingUp(true)}>
								I have signal: set up this device
							</Button>
						</Match>
						<Match when={!device()}>
							<Card>
								<CardHeader>
									<CardTitle>Get ready for race day</CardTitle>
									<CardDescription>
										Do this while you still have signal. Once everything is
										green, this device records times with no connection at all.
									</CardDescription>
								</CardHeader>
								<CardContent class="space-y-4">
									<ReadinessList checks={readiness.checks()} />
									<Link
										to="/field/ready"
										class={buttonVariants({ variant: "outline" })}
									>
										Step-by-step guide
									</Link>
								</CardContent>
							</Card>
							<PersonalDeviceSetup />
							<StationLinkHelp />
							<Show when={logbook()} fallback={<FieldLogbookStart />}>
								<Button variant="outline" onClick={() => setSettingUp(false)}>
									Back to the offline logbook
								</Button>
							</Show>
							<FieldInstallHelp />
						</Match>
						<Match when={!station()}>
							<FieldStationPicker />
						</Match>
					</Switch>
				</main>
			}
		>
			{(current) => <FieldStationScreen station={current()} />}
		</Show>
	);
}
