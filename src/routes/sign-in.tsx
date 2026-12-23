import {
	createFileRoute,
	Link,
	redirect,
	useRouter,
} from "@tanstack/solid-router";
import { createSignal, Match, onMount, Show, Switch } from "solid-js";
import * as z from "zod";
import { createAuthAction } from "~/auth/auth-action";
import { authClient } from "~/auth/client";
import { safeRedirect } from "~/auth/redirect";
import { getAuthOptions } from "~/auth/session.functions";
import {
	AuthDivider,
	AuthFeedback,
	AuthLayout,
	authFieldClass,
	authLinkClass,
	GoogleIcon,
} from "~/components/AuthLayout";
import { EmailCodeStep } from "~/components/EmailCodeStep";
import { Button } from "~/components/ui/button";
import {
	TextField,
	TextFieldInput,
	TextFieldLabel,
} from "~/components/ui/text-field";
import { pageHead } from "~/lib/head";
import { cn } from "~/lib/utils";

export const Route = createFileRoute("/sign-in")({
	head: () => pageHead("Sign in"),
	validateSearch: z.object({
		redirect: z.string().optional().catch(undefined),
	}),
	beforeLoad: ({ context, search }) => {
		if (context.viewer) throw redirect({ href: safeRedirect(search.redirect) });
	},
	loader: () => getAuthOptions(),
	component: SignIn,
});

type Pending = "code" | "verify" | "link" | "password" | "passkey" | "google";

function SignIn() {
	const router = useRouter();
	const search = Route.useSearch();
	const target = () => safeRedirect(search().redirect);
	const options = Route.useLoaderData();
	const { pending, error, notice, setNotice, clear, run } =
		createAuthAction<Pending>();

	const [email, setEmail] = createSignal("");
	const [password, setPassword] = createSignal("");
	const [usePassword, setUsePassword] = createSignal(false);
	const [codeSent, setCodeSent] = createSignal(false);

	const finish = async () => {
		await router.invalidate();
		await router.navigate({ href: target() });
	};

	const requestCode = () =>
		run("code", () =>
			authClient.emailOtp.sendVerificationOtp({
				email: email(),
				type: "sign-in",
			}),
		);

	const submitEmail = async (e: SubmitEvent) => {
		e.preventDefault();
		if (usePassword()) {
			const ok = await run("password", () =>
				authClient.signIn.email({ email: email(), password: password() }),
			);
			if (ok) await finish();
			return;
		}
		if (await requestCode()) setCodeSent(true);
	};

	const verifyCode = async (otp: string) => {
		const ok = await run("verify", () =>
			authClient.signIn.emailOtp({ email: email(), otp }),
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
				callbackURL: target(),
			}),
		);
		if (ok) setNotice(`We sent a sign-in link to ${email()}.`);
	};

	const changeEmail = () => {
		clear();
		setCodeSent(false);
	};

	const signInWithPasskey = async () => {
		if (await run("passkey", () => authClient.signIn.passkey())) await finish();
	};

	const signInWithGoogle = () =>
		run("google", () =>
			authClient.signIn.social({
				provider: "google",
				callbackURL: target(),
			}),
		);

	// Conditional mediation lists saved passkeys in the email field's autofill.
	// It stays silent on failure: the browser cancels it whenever another
	// sign-in starts, and that is not an error the person caused.
	onMount(async () => {
		const available =
			await window.PublicKeyCredential?.isConditionalMediationAvailable?.();
		if (!available) return;
		const { error } = await authClient.signIn.passkey({ autoFill: true });
		if (!error) await finish();
	});

	return (
		<AuthLayout
			title="Sign in"
			description="Volunteers, race directors and racers all sign in here."
			footer={
				<>
					New here?{" "}
					<Link to="/sign-up" class={authLinkClass}>
						Create an account
					</Link>
				</>
			}
		>
			<Switch>
				<Match when={!codeSent()}>
					<form class="grid gap-4" onSubmit={submitEmail}>
						<TextField value={email()} onChange={setEmail} required>
							<TextFieldLabel>Email</TextFieldLabel>
							<TextFieldInput
								type="email"
								autocomplete="email webauthn"
								autocapitalize="none"
								spellcheck={false}
								placeholder="you@example.com"
								class={authFieldClass}
							/>
						</TextField>

						<Show when={usePassword()}>
							<TextField value={password()} onChange={setPassword} required>
								<div class="flex items-baseline justify-between gap-4">
									<TextFieldLabel>Password</TextFieldLabel>
									<Link
										to="/forgot-password"
										class="text-sm text-primary underline-offset-4 hover:underline"
									>
										Forgot it?
									</Link>
								</div>
								<TextFieldInput
									ref={(el: HTMLInputElement) =>
										queueMicrotask(() => el.focus())
									}
									type="password"
									autocomplete="current-password"
									class={authFieldClass}
								/>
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
								<Match when={pending() === "password"}>Signing in…</Match>
								<Match when={usePassword()}>Sign in</Match>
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
								: "Use a password instead"}
						</Button>
					</form>

					<AuthDivider />

					<div class={cn("grid gap-3", options().google && "grid-cols-2")}>
						<Show when={options().google}>
							<Button
								variant="outline"
								size="lg"
								class="w-full px-4"
								aria-label="Continue with Google"
								disabled={!!pending()}
								onClick={signInWithGoogle}
							>
								<GoogleIcon />
								Google
							</Button>
						</Show>
						<Button
							variant="outline"
							size="lg"
							class="w-full px-4"
							aria-label="Sign in with a passkey"
							disabled={!!pending()}
							onClick={signInWithPasskey}
						>
							<PasskeyIcon />
							Passkey
						</Button>
					</div>
				</Match>

				<Match when={codeSent()}>
					<EmailCodeStep
						email={email()}
						busy={!!pending()}
						verifying={pending() === "verify"}
						submitLabel="Sign in"
						onVerify={verifyCode}
						onResend={resendCode}
						onSendLink={sendMagicLink}
						onChangeEmail={changeEmail}
					/>
				</Match>
			</Switch>

			<AuthFeedback notice={notice()} error={error()} />
		</AuthLayout>
	);
}

function PasskeyIcon() {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="1.75"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<circle cx="9" cy="7.5" r="3.5" />
			<path d="M3 20a6 6 0 0 1 9.5-4.9" />
			<circle cx="17.5" cy="13.5" r="2.5" />
			<path d="M17.5 16v5l1.5-1.5M17.5 19l1.5-1" />
		</svg>
	);
}
