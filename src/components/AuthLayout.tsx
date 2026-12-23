import type { JSX } from "solid-js";
import { children, Show } from "solid-js";
import { Card } from "~/components/ui/card";

// 16px text keeps iOS Safari from zooming into the field on focus.
export const authFieldClass = "h-11 text-base";

export const authLinkClass =
	"font-semibold text-primary underline-offset-4 hover:underline";

export const AUTH_PATHS = [
	"/sign-in",
	"/sign-up",
	"/forgot-password",
	"/reset-password",
];

export function AuthLayout(props: {
	title: string;
	description?: string;
	footer?: JSX.Element;
	children: JSX.Element;
}) {
	const footer = children(() => props.footer);

	return (
		<main class="page-wrap flex justify-center pb-16 pt-6 sm:pb-24 sm:pt-14">
			<div class="w-full max-w-md">
				<div class="mb-6 grid justify-items-center text-center sm:mb-8">
					<h1 class="page-title text-balance">{props.title}</h1>
					<Show when={props.description}>
						<p class="page-sub m-0 text-balance">{props.description}</p>
					</Show>
				</div>

				<Card class="p-5 sm:p-8">{props.children}</Card>

				<Show when={footer()}>
					<p class="text-scrim mx-auto mb-0 mt-6 w-fit text-center text-sm text-muted-foreground">
						{footer()}
					</p>
				</Show>
			</div>
		</main>
	);
}

export function AuthStepHeading(props: {
	title: string;
	children?: JSX.Element;
}) {
	const body = children(() => props.children);

	return (
		<div class="grid gap-1.5 text-center">
			<h2 class="m-0 font-display text-2xl font-normal">{props.title}</h2>
			<Show when={body()}>
				<div class="text-sm text-muted-foreground">{body()}</div>
			</Show>
		</div>
	);
}
