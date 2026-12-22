import { createSignal } from "solid-js";

export const APP_BUILD_ID = __APP_BUILD_ID__;
export const APP_BUILT_AT = new Date(__APP_BUILT_AT__);

export type OfflineShellState =
	| { kind: "unsupported" }
	| { kind: "development" }
	| { kind: "installing" }
	| { kind: "ready"; buildId: string; cached: number; expected: number }
	| { kind: "failed"; message: string };

export type Platform = "ios" | "android" | "desktop";

interface BeforeInstallPromptEvent extends Event {
	prompt: () => Promise<void>;
	userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const [shell, setShell] = createSignal<OfflineShellState>({
	kind: "installing",
});
const [updateWaiting, setUpdateWaiting] = createSignal(false);
const [installPrompt, setInstallPrompt] =
	createSignal<BeforeInstallPromptEvent | null>(null);
const [standalone, setStandalone] = createSignal(false);
const [storagePersisted, setStoragePersisted] = createSignal<boolean | null>(
	null,
);
const [storageUsage, setStorageUsage] = createSignal<{
	usage: number;
	quota: number;
} | null>(null);

export const offlineShell = shell;
export const updateAvailable = updateWaiting;
export const canPromptInstall = () => installPrompt() !== null;
export const isStandalone = standalone;
export const isStoragePersisted = storagePersisted;
export const storageEstimate = storageUsage;

const UPDATE_CHECK_MS = 30 * 60_000;

let registration: ServiceWorkerRegistration | undefined;
let started = false;

export function detectPlatform(): Platform {
	const ua = navigator.userAgent;
	// iPadOS reports itself as a Mac; touch support gives it away.
	if (
		/iPhone|iPad|iPod/.test(ua) ||
		(/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
	) {
		return "ios";
	}
	if (/Android/.test(ua)) return "android";
	return "desktop";
}

function askWorkerStatus(worker: ServiceWorker) {
	return new Promise<{ buildId: string; cached: number; expected: number }>(
		(resolve, reject) => {
			const channel = new MessageChannel();
			const timeout = setTimeout(
				() => reject(new Error("Service worker did not answer")),
				5000,
			);
			channel.port1.onmessage = (event) => {
				clearTimeout(timeout);
				resolve(event.data);
			};
			worker.postMessage({ type: "STATUS" }, [channel.port2]);
		},
	);
}

export async function refreshShellStatus() {
	const worker = registration?.active;
	if (!worker) return;
	try {
		const status = await askWorkerStatus(worker);
		setShell({ kind: "ready", ...status });
	} catch (err) {
		setShell({
			kind: "failed",
			message: err instanceof Error ? err.message : String(err),
		});
	}
}

function watchForUpdates(reg: ServiceWorkerRegistration) {
	const noteWaiting = () => {
		// The first install has no controller yet; only a replacement is an update.
		setUpdateWaiting(
			Boolean(reg.waiting && navigator.serviceWorker.controller),
		);
	};
	noteWaiting();
	reg.addEventListener("updatefound", () => {
		const incoming = reg.installing;
		incoming?.addEventListener("statechange", () => {
			if (incoming.state === "installed") noteWaiting();
			if (incoming.state === "activated") void refreshShellStatus();
			if (incoming.state === "redundant" && !reg.active) {
				setShell({
					kind: "failed",
					message: "Saving the app on this device failed",
				});
			}
		});
	});
	const check = () => {
		if (navigator.onLine) void reg.update().catch(() => {});
	};
	setInterval(check, UPDATE_CHECK_MS);
	window.addEventListener("online", check);
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "visible") check();
	});
}

async function registerWorker() {
	if (!("serviceWorker" in navigator)) {
		setShell({ kind: "unsupported" });
		return;
	}
	if (import.meta.env.DEV) {
		setShell({ kind: "development" });
		return;
	}
	try {
		registration = await navigator.serviceWorker.register("/sw.js", {
			scope: "/",
		});
		watchForUpdates(registration);
		await navigator.serviceWorker.ready;
		await refreshShellStatus();
	} catch (err) {
		setShell({
			kind: "failed",
			message: err instanceof Error ? err.message : String(err),
		});
	}
}

async function refreshStorage() {
	if (!navigator.storage) return;
	setStoragePersisted((await navigator.storage.persisted?.()) ?? false);
	const estimate = await navigator.storage.estimate?.();
	if (estimate?.quota) {
		setStorageUsage({ usage: estimate.usage ?? 0, quota: estimate.quota });
	}
}

/** Asks the browser not to clear this site's data under storage pressure. */
export async function requestPersistentStorage() {
	const granted = (await navigator.storage?.persist?.()) ?? false;
	setStoragePersisted(granted);
	return granted;
}

export async function promptInstall() {
	const prompt = installPrompt();
	if (!prompt) return false;
	await prompt.prompt();
	const choice = await prompt.userChoice;
	setInstallPrompt(null);
	return choice.outcome === "accepted";
}

/**
 * Switches to the waiting version. The caller must make sure nothing is still
 * waiting to sync: the page reloads once the new worker takes over.
 */
export function applyUpdate() {
	const waiting = registration?.waiting;
	if (!waiting) return;
	navigator.serviceWorker.addEventListener(
		"controllerchange",
		() => window.location.reload(),
		{ once: true },
	);
	waiting.postMessage({ type: "SKIP_WAITING" });
}

export function startPwa() {
	if (started || typeof window === "undefined") return;
	started = true;

	const standaloneQuery = window.matchMedia("(display-mode: standalone)");
	const readStandalone = () =>
		setStandalone(
			standaloneQuery.matches ||
				(navigator as Navigator & { standalone?: boolean }).standalone === true,
		);
	readStandalone();
	standaloneQuery.addEventListener("change", readStandalone);

	window.addEventListener("beforeinstallprompt", (event) => {
		event.preventDefault();
		setInstallPrompt(event as BeforeInstallPromptEvent);
	});
	window.addEventListener("appinstalled", () => {
		setInstallPrompt(null);
		readStandalone();
	});

	void registerWorker();
	void refreshStorage();
}
