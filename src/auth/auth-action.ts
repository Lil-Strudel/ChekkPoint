import { createSignal } from "solid-js";

type AuthResult = { error: { code?: string; message?: string } | null };

const FRIENDLY_ERRORS: Record<string, string> = {
	INVALID_OTP: "That code isn't right. Check it and try again.",
	OTP_EXPIRED: "That code has expired. Resend it to get a new one.",
	TOO_MANY_ATTEMPTS: "Too many wrong codes. Resend it to get a new one.",
};

export function createAuthAction<Kind extends string>() {
	const [pending, setPending] = createSignal<Kind>();
	const [error, setError] = createSignal<string>();
	const [notice, setNotice] = createSignal<string>();

	const clear = () => {
		setError(undefined);
		setNotice(undefined);
	};

	const run = async (kind: Kind, action: () => Promise<AuthResult>) => {
		clear();
		setPending(() => kind);
		const { error } = await action();
		setPending(undefined);
		if (error) {
			const friendly = error.code ? FRIENDLY_ERRORS[error.code] : undefined;
			setError(friendly ?? error.message ?? "Something went wrong");
		}
		return !error;
	};

	return { pending, error, notice, setNotice, clear, run };
}
