import { createFileRoute, Link } from "@tanstack/solid-router";
import { createSignal, Match, Show, Switch } from "solid-js";
import * as z from "zod";
import { authClient } from "~/auth/client";
import {
	AuthLayout,
	AuthStepHeading,
	authFieldClass,
} from "~/components/AuthLayout";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button, buttonVariants } from "~/components/ui/button";
import {
	TextField,
	TextFieldDescription,
	TextFieldInput,
	TextFieldLabel,
} from "~/components/ui/text-field";
import { pageHead } from "~/lib/head";
import { cn } from "~/lib/utils";

export const Route = createFileRoute("/reset-password")({
	head: () => pageHead("Reset password"),
	validateSearch: z.object({
		token: z.string().optional().catch(undefined),
	}),
	component: ResetPassword,
});

function ResetPassword() {
	const search = Route.useSearch();
	const [password, setPassword] = createSignal("");
	const [error, setError] = createSignal<string>();
	const [pending, setPending] = createSignal(false);
	const [done, setDone] = createSignal(false);

	const submit = async (e: SubmitEvent) => {
		e.preventDefault();
		const token = search().token;
		if (!token) return;
		setError(undefined);
		setPending(true);
		const { error } = await authClient.resetPassword({
			newPassword: password(),
			token,
		});
		setPending(false);
		if (error) setError(error.message ?? "Could not reset your password");
		else setDone(true);
	};

	const fullWidthLink = cn(buttonVariants({ size: "lg" }), "w-full");

	return (
		<AuthLayout title="Choose a new password">
			<Switch>
				<Match when={done()}>
					<div class="grid gap-5">
						<AuthStepHeading title="Password updated">
							<p class="m-0">Sign in with your new password.</p>
						</AuthStepHeading>
						<Link to="/sign-in" class={fullWidthLink}>
							Sign in
						</Link>
					</div>
				</Match>
				<Match when={!search().token}>
					<div class="grid gap-5">
						<AuthStepHeading title="This link is incomplete">
							<p class="m-0">
								It's missing its reset token. Request a new link and open it
								straight from the email.
							</p>
						</AuthStepHeading>
						<Link to="/forgot-password" class={fullWidthLink}>
							Send a new link
						</Link>
					</div>
				</Match>
				<Match when={true}>
					<form class="grid gap-4" onSubmit={submit}>
						<TextField value={password()} onChange={setPassword} required>
							<TextFieldLabel>New password</TextFieldLabel>
							<TextFieldInput
								type="password"
								autocomplete="new-password"
								minLength={8}
								class={authFieldClass}
							/>
							<TextFieldDescription>
								At least 8 characters.
							</TextFieldDescription>
						</TextField>
						<Button
							type="submit"
							size="lg"
							class="mt-1 w-full"
							disabled={pending()}
						>
							{pending() ? "Updating…" : "Update password"}
						</Button>
					</form>
					<Show when={error()}>
						<Alert variant="destructive" class="mt-5">
							<AlertDescription>{error()}</AlertDescription>
						</Alert>
					</Show>
				</Match>
			</Switch>
		</AuthLayout>
	);
}
