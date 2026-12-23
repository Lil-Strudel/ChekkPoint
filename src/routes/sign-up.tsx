import { createFileRoute, Link, redirect } from "@tanstack/solid-router";
import { createSignal, Show } from "solid-js";
import { authClient } from "~/auth/client";
import {
	AuthLayout,
	AuthStepHeading,
	authFieldClass,
	authLinkClass,
} from "~/components/AuthLayout";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import {
	TextField,
	TextFieldDescription,
	TextFieldInput,
	TextFieldLabel,
} from "~/components/ui/text-field";
import { pageHead } from "~/lib/head";

export const Route = createFileRoute("/sign-up")({
	head: () => pageHead("Create an account"),
	beforeLoad: ({ context }) => {
		if (context.viewer) throw redirect({ to: "/orgs" });
	},
	component: SignUp,
});

function SignUp() {
	const [name, setName] = createSignal("");
	const [email, setEmail] = createSignal("");
	const [password, setPassword] = createSignal("");
	const [error, setError] = createSignal<string>();
	const [pending, setPending] = createSignal(false);
	const [sent, setSent] = createSignal(false);

	const submit = async (e: SubmitEvent) => {
		e.preventDefault();
		setError(undefined);
		setPending(true);
		const { error } = await authClient.signUp.email({
			name: name(),
			email: email(),
			password: password(),
			callbackURL: "/orgs",
		});
		setPending(false);
		if (error) setError(error.message ?? "Could not create your account");
		else setSent(true);
	};

	return (
		<AuthLayout
			title="Create an account"
			description="Already added as a racer or volunteer? Use that same email and we'll connect your account to it."
			footer={
				<>
					Already have an account?{" "}
					<Link to="/sign-in" class={authLinkClass}>
						Sign in
					</Link>
				</>
			}
		>
			<Show
				when={!sent()}
				fallback={
					<AuthStepHeading title="Check your email">
						<p class="m-0">
							We sent a verification link to{" "}
							<span class="break-all font-semibold text-foreground">
								{email()}
							</span>
							. Open it to finish signing up.
						</p>
					</AuthStepHeading>
				}
			>
				<form class="grid gap-4" onSubmit={submit}>
					<TextField value={name()} onChange={setName} required>
						<TextFieldLabel>Full name</TextFieldLabel>
						<TextFieldInput autocomplete="name" class={authFieldClass} />
					</TextField>
					<TextField value={email()} onChange={setEmail} required>
						<TextFieldLabel>Email</TextFieldLabel>
						<TextFieldInput
							type="email"
							autocomplete="email"
							autocapitalize="none"
							spellcheck={false}
							placeholder="you@example.com"
							class={authFieldClass}
						/>
					</TextField>
					<TextField value={password()} onChange={setPassword} required>
						<TextFieldLabel>Password</TextFieldLabel>
						<TextFieldInput
							type="password"
							autocomplete="new-password"
							minLength={8}
							class={authFieldClass}
						/>
						<TextFieldDescription>At least 8 characters.</TextFieldDescription>
					</TextField>
					<Button
						type="submit"
						size="lg"
						class="mt-1 w-full"
						disabled={pending()}
					>
						{pending() ? "Creating account…" : "Create account"}
					</Button>
				</form>
				<Show when={error()}>
					<Alert variant="destructive" class="mt-5">
						<AlertDescription>{error()}</AlertDescription>
					</Alert>
				</Show>
			</Show>
		</AuthLayout>
	);
}
