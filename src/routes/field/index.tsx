import { createFileRoute, Link } from "@tanstack/solid-router";
import { FieldInstallHelp } from "~/components/FieldInstallHelp";
import { ReadinessList, useFieldReadiness } from "~/components/FieldReadiness";
import { buttonVariants } from "~/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "~/components/ui/card";

export const Route = createFileRoute("/field/")({
	component: FieldHome,
});

function FieldHome() {
	const readiness = useFieldReadiness();

	return (
		<main class="mx-auto flex w-full max-w-xl flex-col gap-6 p-4 sm:p-6">
			<Card>
				<CardHeader>
					<CardTitle>Get ready for race day</CardTitle>
					<CardDescription>
						Do this while you still have signal. Once everything is green, this
						device records times with no connection at all.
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
			<FieldInstallHelp />
		</main>
	);
}
