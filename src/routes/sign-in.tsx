import {
	createFileRoute,
	Link,
	redirect,
	useRouter,
} from "@tanstack/solid-router";
import { createSignal, Match, onMount, Show, Switch } from "solid-js";
import * as z from "zod";
import { authClient } from "~/auth/client";
import { safeRedirect } from "~/auth/redirect";
import { getAuthOptions } from "~/auth/session.functions";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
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

const CODE_LENGTH = 6;

// 16px text keeps iOS Safari from zooming into the field on focus.
const fieldClass = "h-11 text-base";

type Pending = "code" | "verify" | "link" | "password" | "passkey" | "google";

function SignIn() {
	const router = useRouter();
	const search = Route.useSearch();
	const target = () => safeRedirect(search().redirect);
	const options = Route.useLoaderData();

	const [email, setEmail] = createSignal("");
	const [password, setPassword] = createSignal("");
	const [otp, setOtp] = createSignal("");
	const [usePassword, setUsePassword] = createSignal(false);
	const [codeSent, setCodeSent] = createSignal(false);
	const [notice, setNotice] = createSignal<string>();
	const [error, setError] = createSignal<string>();
	const [pending, setPending] = createSignal<Pending>();

	let codeForm: HTMLFormElement | undefined;

	const run = async (
		kind: Pending,
		action: () => Promise<{ error: { message?: string } | null }>,
	) => {
		setError(undefined);
		setNotice(undefined);
		setPending(kind);
		const { error } = await action();
		setPending(undefined);
		if (error) setError(error.message ?? "Something went wrong");
		return !error;
	};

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
		if (await requestCode()) {
			setOtp("");
			setCodeSent(true);
		}
	};

	const verifyCode = async (e: SubmitEvent) => {
		e.preventDefault();
		const ok = await run("verify", () =>
			authClient.signIn.emailOtp({ email: email(), otp: otp() }),
		);
		if (ok) await finish();
	};

	const changeCode = (value: string) => {
		const digits = value.replace(/\D/g, "").slice(0, CODE_LENGTH);
		setOtp(digits);
		if (digits.length === CODE_LENGTH && !pending()) codeForm?.requestSubmit();
	};

	const resendCode = async () => {
		if (await requestCode()) {
			setOtp("");
			setNotice(`We sent a new code to ${email()}.`);
		}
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
		setCodeSent(false);
		setError(undefined);
		setNotice(undefined);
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

	const focusOnMount = (el: HTMLElement) => queueMicrotask(() => el.focus());

	return (
		<main class="page-wrap flex justify-center pb-16 pt-6 sm:pb-24 sm:pt-14">
			<div class="w-full max-w-md">
				<div class="mb-6 grid justify-items-center text-center sm:mb-8">
					<h1 class="page-title">Sign in</h1>
					<p class="page-sub m-0 text-balance">
						Volunteers, race directors and racers all sign in here.
					</p>
				</div>

				<Card class="p-5 sm:p-8">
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
										class={fieldClass}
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
											ref={focusOnMount}
											type="password"
											autocomplete="current-password"
											class={fieldClass}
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
										setError(undefined);
										setUsePassword(!usePassword());
									}}
								>
									{usePassword()
										? "Email me a code instead"
										: "Use a password instead"}
								</Button>
							</form>

							<div class="my-5 flex items-center gap-3 text-xs text-muted-foreground sm:my-6">
								<span class="h-px flex-1 bg-border" />
								or
								<span class="h-px flex-1 bg-border" />
							</div>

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
							<form ref={codeForm} class="grid gap-5" onSubmit={verifyCode}>
								<div class="grid gap-1.5 text-center">
									<h2 class="m-0 font-display text-2xl font-normal">
										Check your email
									</h2>
									<p class="m-0 text-sm text-muted-foreground">
										We sent a {CODE_LENGTH}-digit code to
									</p>
									<div class="flex flex-wrap items-center justify-center gap-x-2 text-sm">
										<span class="break-all font-semibold">{email()}</span>
										<Button
											type="button"
											variant="link"
											class="h-auto p-0"
											onClick={changeEmail}
										>
											Change
										</Button>
									</div>
								</div>

								<TextField value={otp()} onChange={changeCode} required>
									<TextFieldLabel class="sr-only">
										{CODE_LENGTH}-digit code
									</TextFieldLabel>
									<TextFieldInput
										ref={focusOnMount}
										inputmode="numeric"
										autocomplete="one-time-code"
										pattern={`[0-9]{${CODE_LENGTH}}`}
										maxLength={CODE_LENGTH}
										placeholder={"0".repeat(CODE_LENGTH)}
										class="h-16 text-center font-display text-4xl lining-nums tabular-nums tracking-widest placeholder:text-muted-foreground/40"
									/>
								</TextField>

								<Button
									type="submit"
									size="lg"
									class="w-full"
									disabled={!!pending()}
								>
									{pending() === "verify" ? "Signing in…" : "Sign in"}
								</Button>

								<div class="flex flex-wrap items-center justify-center gap-x-1 text-sm text-muted-foreground">
									Didn't get it?
									<Button
										type="button"
										variant="link"
										class="h-auto p-1"
										disabled={!!pending()}
										onClick={resendCode}
									>
										Resend code
									</Button>
									or
									<Button
										type="button"
										variant="link"
										class="h-auto p-1"
										disabled={!!pending()}
										onClick={sendMagicLink}
									>
										send a link
									</Button>
								</div>
							</form>
						</Match>
					</Switch>

					<Show when={notice()}>
						<Alert variant="info" class="mt-5">
							<AlertDescription>{notice()}</AlertDescription>
						</Alert>
					</Show>
					<Show when={error()}>
						<Alert variant="destructive" class="mt-5">
							<AlertDescription>{error()}</AlertDescription>
						</Alert>
					</Show>
				</Card>

				<p class="text-scrim mx-auto mb-0 mt-6 w-fit text-sm text-muted-foreground">
					New here?{" "}
					<Link
						to="/sign-up"
						class="font-semibold text-primary underline-offset-4 hover:underline"
					>
						Create an account
					</Link>
				</p>
			</div>
		</main>
	);
}

function GoogleIcon() {
	return (
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path
				fill="currentColor"
				d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1a6.18 6.18 0 0 1 0-12.36c1.76 0 2.94.75 3.62 1.4l2.46-2.37A9.6 9.6 0 0 0 12 2.4a9.6 9.6 0 1 0 0 19.2c5.54 0 9.21-3.9 9.21-9.38 0-.63-.07-1.11-.16-1.12Z"
			/>
		</svg>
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
