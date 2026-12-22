import type { OfflineShellState, Platform } from "../pwa/pwa.ts";

export type CheckState = "ok" | "warn" | "fail";

export interface ReadinessCheck {
	id: string;
	label: string;
	state: CheckState;
	detail: string;
}

export function overallReadiness(checks: ReadinessCheck[]): CheckState {
	if (checks.some((check) => check.state === "fail")) return "fail";
	if (checks.some((check) => check.state === "warn")) return "warn";
	return "ok";
}

export function appFilesCheck(shell: OfflineShellState): ReadinessCheck {
	const label = "App saved on this device";
	switch (shell.kind) {
		case "ready":
			return shell.cached >= shell.expected
				? { id: "app", label, state: "ok", detail: "Opens without signal." }
				: {
						id: "app",
						label,
						state: "fail",
						detail: `Only ${shell.cached} of ${shell.expected} files saved. Stay online until this finishes.`,
					};
		case "installing":
			return {
				id: "app",
				label,
				state: "fail",
				detail: "Saving now. Stay online until this finishes.",
			};
		case "development":
			return {
				id: "app",
				label,
				state: "warn",
				detail: "Offline saving is off in development builds.",
			};
		case "unsupported":
			return {
				id: "app",
				label,
				state: "fail",
				detail:
					"This browser can't save the app for offline use. Use Safari on iPhone or Chrome on Android.",
			};
		case "failed":
			return {
				id: "app",
				label,
				state: "fail",
				detail: `Saving failed: ${shell.message}. Reload the page while online to try again.`,
			};
	}
}

export function homeScreenCheck(
	standalone: boolean,
	platform: Platform,
): ReadinessCheck {
	const label = "Added to home screen";
	if (standalone) {
		return {
			id: "install",
			label,
			state: "ok",
			detail: "Running as an installed app.",
		};
	}
	return {
		id: "install",
		label,
		state: "warn",
		detail:
			platform === "ios"
				? "Without this, Safari may clear the app's saved data after 7 days without a visit."
				: "Recommended: it opens faster and keeps the app's data safer.",
	};
}

export function storageCheck(
	persisted: boolean | null,
	standalone: boolean,
): ReadinessCheck {
	const label = "Storage protected";
	if (persisted) {
		return {
			id: "storage",
			label,
			state: "ok",
			detail: "The browser won't clear saved times to free up space.",
		};
	}
	return {
		id: "storage",
		label,
		// Installed apps get durable storage on every major browser even without the grant.
		state: standalone ? "ok" : "warn",
		detail: standalone
			? "Installed apps keep their data."
			: "The browser may clear saved data when the device runs low on space.",
	};
}

export function deviceAccessCheck(
	status: "none" | "ok" | "expiring" | "expired" | "revoked",
	expiresAt: string | null,
	formatDate: (iso: string) => string,
): ReadinessCheck {
	const label = "Station access on this device";
	switch (status) {
		case "ok":
			return {
				id: "device",
				label,
				state: "ok",
				detail: `Records without signing in until ${formatDate(expiresAt ?? "")}.`,
			};
		case "expiring":
			return {
				id: "device",
				label,
				state: "warn",
				detail: `Ends ${formatDate(expiresAt ?? "")}. Ask the organizer to extend it if the race runs past then.`,
			};
		case "expired":
			return {
				id: "device",
				label,
				state: "fail",
				detail:
					"Access has ended. Times recorded now stay on this device until someone signs in.",
			};
		case "revoked":
			return {
				id: "device",
				label,
				state: "fail",
				detail:
					"The organizer removed this device. Times recorded now stay on this device until someone signs in.",
			};
		case "none":
			return {
				id: "device",
				label,
				state: "fail",
				detail: "Set this device up for your station while you have signal.",
			};
	}
}

// Rosters and course data rarely change mid-race, but an hour is long enough to miss late entries.
const STALE_PACK_MS = 60 * 60 * 1000;

export function eventDataCheck(
	pack: { fetchedAt: string; entrantCount: number } | null,
	error: string | null,
	now: number,
	formatTime: (iso: string) => string,
): ReadinessCheck {
	const label = "Event data downloaded";
	if (!pack) {
		return {
			id: "event-data",
			label,
			state: "fail",
			detail: error
				? `Download failed: ${error}`
				: "Runners and course details download once this device has signal.",
		};
	}
	const summary = `${pack.entrantCount} runners, downloaded ${formatTime(pack.fetchedAt)}.`;
	if (now - new Date(pack.fetchedAt).getTime() > STALE_PACK_MS) {
		return {
			id: "event-data",
			label,
			state: "warn",
			detail: `${summary} Connect to check for late changes.`,
		};
	}
	return { id: "event-data", label, state: "ok", detail: summary };
}

export function queuedWritesCheck(
	pending: number,
	authProblem: string | null,
): ReadinessCheck {
	const label = "Times sent to the server";
	if (pending === 0) {
		return {
			id: "queue",
			label,
			state: "ok",
			detail: "Every time recorded here is on the server.",
		};
	}
	const count = pending === 1 ? "1 change is" : `${pending} changes are`;
	if (authProblem) {
		return {
			id: "queue",
			label,
			state: "fail",
			detail: `${count} waiting: ${authProblem}. They're safe on this device and send once someone signs in or the device is set up again.`,
		};
	}
	return {
		id: "queue",
		label,
		state: "warn",
		detail: `${count} waiting to send. They're safe on this device and send by themselves when there's signal.`,
	};
}

export function liveSyncCheck(problem: string | null): ReadinessCheck {
	const label = "Live updates from other stations";
	return problem
		? {
				id: "sync",
				label,
				state: "warn",
				detail: `${problem}. Times from other devices show up again when there's signal.`,
			}
		: {
				id: "sync",
				label,
				state: "ok",
				detail: "Times from other devices show up here as they're recorded.",
			};
}

export function clockCheck(
	offsetMs: number | null,
	warnAboveMs: number,
): ReadinessCheck {
	const label = "Device clock";
	if (offsetMs === null) {
		return {
			id: "clock",
			label,
			state: "warn",
			detail: "Not checked yet. It's checked the next time there's signal.",
		};
	}
	const seconds = Math.round(Math.abs(offsetMs) / 1000);
	if (Math.abs(offsetMs) <= warnAboveMs) {
		return {
			id: "clock",
			label,
			state: "ok",
			detail: "Matches the server's time.",
		};
	}
	// A positive offset means the server is ahead, so the device is behind.
	const direction = offsetMs > 0 ? "slow" : "fast";
	return {
		id: "clock",
		label,
		state: "warn",
		detail: `This device's clock is ${seconds}s ${direction}. Times use the device clock, so set it to automatic in the device's settings.`,
	};
}
