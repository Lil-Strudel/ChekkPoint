import type { JSX } from "solid-js";
import { children, Show } from "solid-js";
import { Alert, AlertDescription } from "~/components/ui/alert";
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

export function AuthDivider() {
	return (
		<div class="my-5 flex items-center gap-3 text-xs text-muted-foreground sm:my-6">
			<span class="h-px flex-1 bg-border" />
			or
			<span class="h-px flex-1 bg-border" />
		</div>
	);
}

export function AuthFeedback(props: { notice?: string; error?: string }) {
	return (
		<>
			<Show when={props.notice}>
				<Alert variant="info" class="mt-5">
					<AlertDescription>{props.notice}</AlertDescription>
				</Alert>
			</Show>
			<Show when={props.error}>
				<Alert variant="destructive" class="mt-5">
					<AlertDescription>{props.error}</AlertDescription>
				</Alert>
			</Show>
		</>
	);
}

export function GoogleIcon() {
	return (
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path
				fill="currentColor"
				d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1a6.18 6.18 0 0 1 0-12.36c1.76 0 2.94.75 3.62 1.4l2.46-2.37A9.6 9.6 0 0 0 12 2.4a9.6 9.6 0 1 0 0 19.2c5.54 0 9.21-3.9 9.21-9.38 0-.63-.07-1.11-.16-1.12Z"
			/>
		</svg>
	);
}
