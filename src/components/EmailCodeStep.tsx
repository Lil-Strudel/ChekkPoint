import { createSignal } from "solid-js";
import { AuthStepHeading } from "~/components/AuthLayout";
import { Button } from "~/components/ui/button";
import {
	TextField,
	TextFieldInput,
	TextFieldLabel,
} from "~/components/ui/text-field";

const CODE_LENGTH = 6;

export function EmailCodeStep(props: {
	email: string;
	busy: boolean;
	verifying: boolean;
	submitLabel: string;
	onVerify: (otp: string) => void;
	onResend: () => Promise<boolean>;
	onSendLink: () => void;
	onChangeEmail: () => void;
}) {
	const [otp, setOtp] = createSignal("");
	let form: HTMLFormElement | undefined;

	const changeCode = (value: string) => {
		const digits = value.replace(/\D/g, "").slice(0, CODE_LENGTH);
		setOtp(digits);
		if (digits.length === CODE_LENGTH && !props.busy) form?.requestSubmit();
	};

	const resend = async () => {
		if (await props.onResend()) setOtp("");
	};

	return (
		<form
			ref={form}
			class="grid gap-5"
			onSubmit={(e) => {
				e.preventDefault();
				props.onVerify(otp());
			}}
		>
			<AuthStepHeading title="Check your email">
				<p class="m-0">We sent a {CODE_LENGTH}-digit code to</p>
				<div class="flex flex-wrap items-center justify-center gap-x-2">
					<span class="break-all font-semibold text-foreground">
						{props.email}
					</span>
					<Button
						type="button"
						variant="link"
						class="h-auto p-0"
						onClick={props.onChangeEmail}
					>
						Change
					</Button>
				</div>
			</AuthStepHeading>

			<TextField value={otp()} onChange={changeCode} required>
				<TextFieldLabel class="sr-only">
					{CODE_LENGTH}-digit code
				</TextFieldLabel>
				<TextFieldInput
					ref={(el: HTMLInputElement) => queueMicrotask(() => el.focus())}
					inputmode="numeric"
					autocomplete="one-time-code"
					pattern={`[0-9]{${CODE_LENGTH}}`}
					maxLength={CODE_LENGTH}
					placeholder={"0".repeat(CODE_LENGTH)}
					class="h-16 text-center font-display text-4xl lining-nums tabular-nums tracking-widest placeholder:text-muted-foreground/40"
				/>
			</TextField>

			<Button type="submit" size="lg" class="w-full" disabled={props.busy}>
				{props.verifying ? "Checking code…" : props.submitLabel}
			</Button>

			<div class="flex flex-wrap items-center justify-center gap-x-1 text-sm text-muted-foreground">
				Didn't get it?
				<Button
					type="button"
					variant="link"
					class="h-auto p-1"
					disabled={props.busy}
					onClick={resend}
				>
					Resend code
				</Button>
				or
				<Button
					type="button"
					variant="link"
					class="h-auto p-1"
					disabled={props.busy}
					onClick={props.onSendLink}
				>
					send a link
				</Button>
			</div>
		</form>
	);
}
