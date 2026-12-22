import {
	createMemo,
	createSignal,
	For,
	type JSX,
	onCleanup,
	Show,
} from "solid-js";
import { Button } from "~/components/ui/button";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "~/components/ui/sheet";
import { CLOCK_DRIFT_WARNING_MS, clockSample } from "~/field-ops/clock";
import { device, deviceLoaded, grantStatus } from "~/field-ops/device-state";
import { eventPack, eventPackError } from "~/field-ops/event-pack";
import { authProblem, pendingWrites, syncProblem } from "~/field-ops/field-db";
import {
	appFilesCheck,
	type CheckState,
	clockCheck,
	deviceAccessCheck,
	eventDataCheck,
	homeScreenCheck,
	liveSyncCheck,
	overallReadiness,
	queuedWritesCheck,
	type ReadinessCheck,
	storageCheck,
} from "~/field-ops/readiness";
import { cn } from "~/lib/utils";
import {
	APP_BUILD_ID,
	APP_BUILT_AT,
	detectPlatform,
	isStandalone,
	isStoragePersisted,
	offlineShell,
	storageEstimate,
} from "~/pwa/pwa";
import { formatGrantDate } from "./FieldDeviceDetails";
import { FieldInstallHelp } from "./FieldInstallHelp";

export function useFieldReadiness(
	extraChecks: () => ReadinessCheck[] = () => [],
) {
	const platform = detectPlatform();
	const [now, setNow] = createSignal(Date.now());
	const minuteTimer = setInterval(() => setNow(Date.now()), 60_000);
	onCleanup(() => clearInterval(minuteTimer));
	const packSummary = () => {
		const pack = eventPack();
		return pack
			? { fetchedAt: pack.fetchedAt, entrantCount: pack.entrants.length }
			: null;
	};
	const checks = createMemo(() => [
		appFilesCheck(offlineShell()),
		homeScreenCheck(isStandalone(), platform),
		storageCheck(isStoragePersisted(), isStandalone()),
		...(deviceLoaded()
			? [
					deviceAccessCheck(
						grantStatus(device()),
						device()?.grant.expiresAt ?? null,
						formatGrantDate,
					),
				]
			: []),
		...(device()
			? [
					eventDataCheck(
						packSummary(),
						eventPackError(),
						now(),
						formatGrantDate,
					),
					queuedWritesCheck(pendingWrites(), authProblem()),
					liveSyncCheck(syncProblem()),
					clockCheck(clockSample()?.offsetMs ?? null, CLOCK_DRIFT_WARNING_MS),
				]
			: []),
		...extraChecks(),
	]);
	const overall = createMemo(() => overallReadiness(checks()));
	return { checks, overall };
}

const STATE_DOT: Record<CheckState, string> = {
	ok: "bg-forest",
	warn: "bg-clay",
	fail: "bg-destructive",
};

const OVERALL_LABEL: Record<CheckState, string> = {
	ok: "Ready offline",
	warn: "Check setup",
	fail: "Not ready offline",
};

const STATE_WORD: Record<CheckState, string> = {
	ok: "Done",
	warn: "Recommended",
	fail: "Needed",
};

export function StatusDot(props: { state: CheckState; class?: string }) {
	return (
		<span
			aria-hidden="true"
			class={cn(
				"inline-block size-2.5 shrink-0 rounded-full",
				STATE_DOT[props.state],
				props.class,
			)}
		/>
	);
}

export function ReadinessList(props: { checks: ReadinessCheck[] }) {
	return (
		<ul class="divide-y divide-border">
			<For each={props.checks}>
				{(check) => (
					<li class="flex items-start gap-3 py-3">
						<StatusDot state={check.state} class="mt-1.5" />
						<div class="min-w-0 flex-1">
							<div class="flex items-baseline justify-between gap-2">
								<span class="text-sm font-semibold text-foreground">
									{check.label}
								</span>
								<span class="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
									{STATE_WORD[check.state]}
								</span>
							</div>
							<p class="text-xs text-muted-foreground">{check.detail}</p>
						</div>
					</li>
				)}
			</For>
		</ul>
	);
}

function formatBytes(bytes: number) {
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AppVersion() {
	return (
		<dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs tabular-nums">
			<dt class="text-muted-foreground">Version</dt>
			<dd class="text-foreground">{APP_BUILD_ID}</dd>
			<dt class="text-muted-foreground">Built</dt>
			<dd class="text-foreground">{APP_BUILT_AT.toLocaleString()}</dd>
			<Show when={storageEstimate()}>
				{(estimate) => (
					<>
						<dt class="text-muted-foreground">Storage used</dt>
						<dd class="text-foreground">
							{formatBytes(estimate().usage)} of {formatBytes(estimate().quota)}
						</dd>
					</>
				)}
			</Show>
		</dl>
	);
}

export function ReadinessPill(props: {
	checks: ReadinessCheck[];
	overall: CheckState;
	children?: JSX.Element;
}) {
	const [open, setOpen] = createSignal(false);
	return (
		<>
			<Button
				variant="outline"
				size="sm"
				class="gap-2"
				onClick={() => setOpen(true)}
				aria-label={`${OVERALL_LABEL[props.overall]}. Show offline status.`}
			>
				<StatusDot state={props.overall} />
				<span>{OVERALL_LABEL[props.overall]}</span>
			</Button>
			<Sheet open={open()} onOpenChange={setOpen}>
				<SheetContent class="flex w-full flex-col gap-5 overflow-y-auto sm:max-w-md">
					<SheetHeader>
						<SheetTitle class="font-display text-2xl font-normal">
							Offline status
						</SheetTitle>
						<SheetDescription>
							Everything here should be green before you lose signal.
						</SheetDescription>
					</SheetHeader>
					<ReadinessList checks={props.checks} />
					{props.children}
					<Show when={!isStandalone()}>
						<FieldInstallHelp />
					</Show>
					<AppVersion />
				</SheetContent>
			</Sheet>
		</>
	);
}
