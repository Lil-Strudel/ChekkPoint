import {
	createFileRoute,
	Link,
	redirect,
	useRouter,
} from "@tanstack/solid-router";
import { createSignal, Match, Show, Switch } from "solid-js";
import { createAuthAction } from "~/auth/auth-action";
import { authClient } from "~/auth/client";
import { getAuthOptions } from "~/auth/session.functions";
import {
	AuthDivider,
	AuthFeedback,
	AuthLayout,
	AuthStepHeading,
	authFieldClass,
	authLinkClass,
	GoogleIcon,
} from "~/components/AuthLayout";
import { EmailCodeStep } from "~/components/EmailCodeStep";
import { Button } from "~/components/ui/button";
import {
	TextField,
	TextFieldDescription,
	TextFieldInput,
	TextFieldLabel,
} from "~/components/ui/text-field";
import { pageHead } from "~/lib/head";

const AFTER_SIGN_UP = "/orgs";

export const Route = createFileRoute("/sign-up")({
	head: () => pageHead("Create an account"),
	beforeLoad: ({ context }) => {
		if (context.viewer) throw redirect({ to: AFTER_SIGN_UP });
	},
	loader: () => getAuthOptions(),
	component: SignUp,
});

type Pending = "code" | "verify" | "link" | "password" | "google";

// The email-code and link endpoints create the account on first use, and the
// name is only applied then, so an existing account just signs in unchanged.
function SignUp() {
	const router = useRouter();
	const options = Route.useLoaderData();
	const { pending, error, notice, setNotice, clear, run } =
		createAuthAction<Pending>();

	const [name, setName] = createSignal("");
	const [email, setEmail] = createSignal("");
	const [password, setPassword] = createSignal("");
	const [usePassword, setUsePassword] = createSignal(false);
	const [step, setStep] = createSignal<"details" | "code" | "verify-link">(
		"details",
	);

	const finish = async () => {
		await router.invalidate();
		await router.navigate({ href: AFTER_SIGN_UP });
	};

	const requestCode = () =>
		run("code", () =>
			authClient.emailOtp.sendVerificationOtp({
				email: email(),
				type: "sign-in",
			}),
		);

	const submitDetails = async (e: SubmitEvent) => {
		e.preventDefault();
		if (usePassword()) {
			const ok = await run("password", () =>
				authClient.signUp.email({
					name: name(),
					email: email(),
					password: password(),
					callbackURL: AFTER_SIGN_UP,
				}),
			);
			if (ok) setStep("verify-link");
			return;
		}
		if (await requestCode()) setStep("code");
	};

	const verifyCode = async (otp: string) => {
		const ok = await run("verify", () =>
			authClient.signIn.emailOtp({ email: email(), otp, name: name() }),
		);
		if (ok) await finish();
	};

	const resendCode = async () => {
		const ok = await requestCode();
		if (ok) setNotice(`We sent a new code to ${email()}.`);
		return ok;
	};

	const sendMagicLink = async () => {
		const ok = await run("link", () =>
			authClient.signIn.magicLink({
				email: email(),
				name: name(),
				callbackURL: AFTER_SIGN_UP,
			}),
		);
		if (ok) setNotice(`We sent a sign-up link to ${email()}.`);
	};

	const signUpWithGoogle = () =>
		run("google", () =>
			authClient.signIn.social({
				provider: "google",
				callbackURL: AFTER_SIGN_UP,
			}),
		);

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
			<Switch>
				<Match when={step() === "details"}>
					<form class="grid gap-4" onSubmit={submitDetails}>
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

						<Show when={usePassword()}>
							<TextField value={password()} onChange={setPassword} required>
								<TextFieldLabel>Password</TextFieldLabel>
								<TextFieldInput
									ref={(el: HTMLInputElement) =>
										queueMicrotask(() => el.focus())
									}
									type="password"
									autocomplete="new-password"
									minLength={8}
									class={authFieldClass}
								/>
								<TextFieldDescription>
									At least 8 characters.
								</TextFieldDescription>
							</TextField>
						</Show>

						<Button
							type="submit"
							size="lg"
							class="mt-1 w-full"
							disabled={!!pending()}
						>
							<Switch fallback="Email me a code">
								<Match when={pending() === "code"}>Sending code…</Match>
								<Match when={pending() === "password"}>Creating account…</Match>
								<Match when={usePassword()}>Create account</Match>
							</Switch>
						</Button>

						<Button
							type="button"
							variant="link"
							class="h-auto justify-self-center p-1"
							onClick={() => {
								clear();
								setUsePassword(!usePassword());
							}}
						>
							{usePassword()
								? "Email me a code instead"
								: "Set a password instead"}
						</Button>
					</form>

					<Show when={options().google}>
						<AuthDivider />
						<Button
							variant="outline"
							size="lg"
							class="w-full"
							disabled={!!pending()}
							onClick={signUpWithGoogle}
						>
							<GoogleIcon />
							Continue with Google
						</Button>
					</Show>
				</Match>

				<Match when={step() === "code"}>
					<EmailCodeStep
						email={email()}
						busy={!!pending()}
						verifying={pending() === "verify"}
						submitLabel="Create account"
						onVerify={verifyCode}
						onResend={resendCode}
						onSendLink={sendMagicLink}
						onChangeEmail={() => {
							clear();
							setStep("details");
						}}
					/>
				</Match>

				<Match when={step() === "verify-link"}>
					<AuthStepHeading title="Check your email">
						<p class="m-0">
							We sent a verification link to{" "}
							<span class="break-all font-semibold text-foreground">
								{email()}
							</span>
							. Open it to finish signing up.
						</p>
					</AuthStepHeading>
				</Match>
			</Switch>

			<AuthFeedback notice={notice()} error={error()} />
		</AuthLayout>
	);
}
