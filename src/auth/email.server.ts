import "@tanstack/solid-start/server-only";
import { createTransport } from "nodemailer";
import { env } from "../env";

type Email = { to: string; subject: string; text: string };

// Nodemailer waits up to 10 minutes on a silent server by default.
const SMTP_TIMEOUTS_MS = {
	connectionTimeout: "10000",
	greetingTimeout: "10000",
	socketTimeout: "20000",
};

function withTimeouts(smtpUrl: string) {
	const url = new URL(smtpUrl);
	for (const [key, value] of Object.entries(SMTP_TIMEOUTS_MS)) {
		if (!url.searchParams.has(key)) url.searchParams.set(key, value);
	}
	return url.toString();
}

const transport = env.SMTP_URL
	? createTransport(withTimeouts(env.SMTP_URL))
	: undefined;

async function deliver({ to, subject, text }: Email) {
	if (!transport) {
		// Bodies carry sign-in codes and reset links; only print them where logs
		// are local.
		if (env.NODE_ENV === "production") {
			console.warn(`[email] SMTP_URL unset; not sent: "${subject}" to ${to}`);
		} else {
			console.info(
				`\n[email] to: ${to}\n[email] subject: ${subject}\n${text}\n`,
			);
		}
		return;
	}
	await transport.sendMail({ from: env.EMAIL_FROM, to, subject, text });
}

/**
 * Sends without making the caller wait: awaiting delivery would let response
 * times reveal whether an account exists (e.g. password reset).
 */
export function sendEmail(email: Email) {
	void deliver(email).catch((err) =>
		console.error(`Failed to send "${email.subject}" to ${email.to}`, err),
	);
}
