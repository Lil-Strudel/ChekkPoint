import { createFileRoute, Link } from "@tanstack/solid-router";
import { createSignal, Show } from "solid-js";
import { authClient } from "~/auth/client";
import {
	AuthLayout,
	AuthStepHeading,
	authFieldClass,
	authLinkClass,
} from "~/components/AuthLayout";
import { Button } from "~/components/ui/button";
import {
	TextField,
	TextFieldInput,
	TextFieldLabel,
} from "~/components/ui/text-field";
import { pageHead } from "~/lib/head";

export const Route = createFileRoute("/forgot-password")({
	head: () => pageHead("Forgot password"),
	component: ForgotPassword,
});

function ForgotPassword() {
	const [email, setEmail] = createSignal("");
	const [pending, setPending] = createSignal(false);
	const [sent, setSent] = createSignal(false);

	const submit = async (e: SubmitEvent) => {
		e.preventDefault();
		setPending(true);
		await authClient.requestPasswordReset({
			email: email(),
			redirectTo: "/reset-password",
		});
		setPending(false);
		setSent(true);
	};

	return (
		<AuthLayout
			title="Reset your password"
			description="Enter your email and we'll send you a link to choose a new one."
			footer={
				<>
					Remembered it?{" "}
					<Link to="/sign-in" class={authLinkClass}>
						Back to sign in
					</Link>
				</>
			}
		>
			<Show
				when={!sent()}
				fallback={
					<AuthStepHeading title="Check your email">
						<p class="m-0">
							If an account exists for{" "}
							<span class="break-all font-semibold text-foreground">
								{email()}
							</span>
							, a reset link is on its way.
						</p>
					</AuthStepHeading>
				}
			>
				<form class="grid gap-4" onSubmit={submit}>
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
					<Button
						type="submit"
						size="lg"
						class="mt-1 w-full"
						disabled={pending()}
					>
						{pending() ? "Sending link…" : "Send reset link"}
					</Button>
				</form>
			</Show>
		</AuthLayout>
	);
}
