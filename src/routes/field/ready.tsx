import { createFileRoute, Link } from "@tanstack/solid-router";
import type { JSX } from "solid-js";
import { FieldInstallHelp } from "~/components/FieldInstallHelp";
import {
	AppVersion,
	ReadinessList,
	useFieldReadiness,
} from "~/components/FieldReadiness";
import { buttonVariants } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";

export const Route = createFileRoute("/field/ready")({
	head: () => ({
		meta: [{ title: "Get ready for race day · ChekkPoint Field" }],
	}),
	component: FieldReadyGuide,
});

function Step(props: { number: number; title: string; children: JSX.Element }) {
	return (
		<Card>
			<CardHeader>
				<p class="page-label">Step {props.number}</p>
				<CardTitle>{props.title}</CardTitle>
			</CardHeader>
			<CardContent class="space-y-3 text-sm text-foreground">
				{props.children}
			</CardContent>
		</Card>
	);
}

function FieldReadyGuide() {
	const readiness = useFieldReadiness();

	return (
		<main class="mx-auto flex w-full max-w-xl flex-col gap-6 p-4 sm:p-6">
			<div>
				<h1 class="font-display text-4xl font-normal text-foreground">
					Get ready for race day
				</h1>
				<p class="mt-2 text-sm text-muted-foreground">
					Aid stations often have no signal. Do these steps at home, on the
					device you'll bring, and the app will work all day without a
					connection.
				</p>
			</div>

			<Step number={1} title="Use the device you'll bring">
				<p>
					Open this page on that phone or tablet, not on a computer you'll leave
					behind. Keep it charged and bring a battery pack.
				</p>
			</Step>

			<Step number={2} title="Add the app to your home screen">
				<FieldInstallHelp />
				<p class="text-muted-foreground">
					Already installed? Open ChekkPoint from your home screen and continue
					there.
				</p>
			</Step>

			<Step number={3} title="Check the status is green">
				<ReadinessList checks={readiness.checks()} />
				<p class="text-muted-foreground">
					The status button at the top right of every screen shows the same
					list.
				</p>
			</Step>

			<Step number={4} title="Know your version">
				<p class="text-muted-foreground">
					If someone at race control asks which version you're on, it's here and
					in the status panel.
				</p>
				<AppVersion />
			</Step>

			<Link to="/field" class={buttonVariants()}>
				Done
			</Link>
		</main>
	);
}
