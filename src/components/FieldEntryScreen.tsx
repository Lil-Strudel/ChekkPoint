import { createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { Button } from "~/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { showToast } from "~/components/ui/toast";
import { chooseStation, device } from "~/field-ops/device-state";
import type { PunchKind, RunnerRow } from "~/field-ops/eta";
import type { EventPack } from "~/field-ops/field-data.shared";
import type { FieldDb } from "~/field-ops/field-db";
import type { FieldStation } from "~/field-ops/field-device.shared";
import { clockFormatter, KIND_LABEL } from "~/field-ops/field-display";
import { useFieldBoard } from "~/field-ops/use-field-board";
import { FieldBibEntry } from "./FieldBibEntry";
import { FieldCrossCheck } from "./FieldCrossCheck";
import { FieldDropDialog } from "./FieldDropDialog";
import { FieldPaperEntryDialog } from "./FieldPaperEntryDialog";
import { FieldPunchDialog } from "./FieldPunchDialog";
import { FieldRecentPunches } from "./FieldRecentPunches";
import { FieldRunnerList } from "./FieldRunnerList";
import { FieldStampEntry } from "./FieldStampEntry";

export interface FieldActions {
	record: (
		bib: string,
		kind: PunchKind,
		at?: Date,
		options?: { quiet?: boolean },
	) => void;
	undo: (punchId: string) => void;
	correct: (
		punchId: string,
		changes: {
			competitorNumber?: string;
			subSplitKind?: PunchKind;
			recordedAt?: Date;
		},
	) => void;
	drop: (
		row: RunnerRow,
		details: {
			dropKind: "dnf" | "retired";
			dropReason: string;
			dropLocationDescription?: string;
		},
	) => void;
	openPunch: (punchId: string) => void;
	openDrop: (bib?: string) => void;
	clock: (at: number | string | Date) => string;
	clockSeconds: (at: number | string | Date) => string;
}

const MODES = [
	{ id: "list", label: "List" },
	{ id: "bib", label: "Bib" },
	{ id: "stamp", label: "Stamp" },
	{ id: "check", label: "Check" },
] as const;
type Mode = (typeof MODES)[number]["id"];
const MODE_KEY = "chekkpoint:field-mode";
const UNDO_WINDOW_MS = 5000;
const FLASH_MS = 1200;

function storedMode(): Mode {
	const saved = globalThis.localStorage?.getItem(MODE_KEY);
	return MODES.some((m) => m.id === saved) ? (saved as Mode) : "list";
}

function LiveClock(props: { format: (at: number) => string }) {
	const [now, setNow] = createSignal(Date.now());
	const timer = setInterval(() => setNow(Date.now()), 1000);
	onCleanup(() => clearInterval(timer));
	return (
		<span
			class="font-display text-xl tabular-nums text-foreground"
			aria-hidden="true"
		>
			{props.format(now())}
		</span>
	);
}

/** Recording at one station: list, bib and stamp entry, plus the station tally. */
export function FieldEntryScreen(props: {
	db: FieldDb;
	pack: EventPack;
	station: FieldStation;
}) {
	const board = useFieldBoard({
		db: () => props.db,
		pack: () => props.pack,
		station: () => props.station,
	});
	const timeZone = () => props.pack.eventGroup.timeZone;
	const minutes = createMemo(() => clockFormatter(timeZone()));
	const seconds = createMemo(() => clockFormatter(timeZone(), true));
	const clock = (at: number | string | Date) => minutes()(at);
	const clockSeconds = (at: number | string | Date) => seconds()(at);
	const operator = () => device()?.operator?.name ?? null;

	const [mode, setMode] = createSignal<Mode>(storedMode());
	const [flashedBib, setFlashedBib] = createSignal<string | null>(null);
	const [openPunchId, setOpenPunchId] = createSignal<string | null>(null);
	const [dropBib, setDropBib] = createSignal<string | null>(null);
	const [paperOpen, setPaperOpen] = createSignal(false);
	let flashTimer: ReturnType<typeof setTimeout> | undefined;

	const chooseMode = (value: string) => {
		setMode(value as Mode);
		localStorage.setItem(MODE_KEY, value);
	};

	const swallow = (done: Promise<unknown>) => {
		// Failures surface through the outbox's own notices.
		done.catch(() => {});
	};

	const actions: FieldActions = {
		record(bib, kind, at, options) {
			const recordedAt = at ?? new Date();
			const { id, done } = props.db.recordPunch({
				competitorNumber: bib,
				timingPointCode: props.station.code,
				subSplitKind: kind,
				recordedAt,
				sourceOperator: operator(),
			});
			swallow(done);
			navigator.vibrate?.(40);
			setFlashedBib(bib);
			clearTimeout(flashTimer);
			flashTimer = setTimeout(() => setFlashedBib(null), FLASH_MS);
			if (options?.quiet) return;
			const runner = board.rowsByBib().get(bib);
			showToast({
				title: `Bib ${bib} ${KIND_LABEL[kind]} ${clockSeconds(recordedAt)}`,
				description: runner
					? `${runner.entrant.firstName} ${runner.entrant.lastName}`
					: "Not on the runner list",
				variant: runner ? "success" : "warning",
				duration: UNDO_WINDOW_MS,
				action: {
					label: "Undo",
					onClick: () => actions.undo(id),
				},
			});
		},
		undo(punchId) {
			swallow(
				props.db.voidPunch(punchId, "Undone by the recorder", operator()),
			);
		},
		correct(punchId, changes) {
			const { done } = props.db.correctPunch(
				punchId,
				changes,
				"Corrected by the recorder",
				operator(),
			);
			swallow(done);
		},
		drop(row, details) {
			swallow(
				props.db.recordDrop({
					entrantId: row.entrant.id,
					// For a withdrawal on course this is where it was reported, which is what lets a volunteer report it.
					timingPointId: props.station.id,
					...details,
				}),
			);
			showToast({
				title: `Bib ${row.bib} reported ${details.dropKind === "dnf" ? "stopped here" : "withdrawn on course"}`,
				variant: "warning",
			});
		},
		openPunch: setOpenPunchId,
		openDrop: (bib) => setDropBib(bib ?? ""),
		clock,
		clockSeconds,
	};

	return (
		<div class="flex h-full min-h-0 flex-col">
			<Tabs
				value={mode()}
				onChange={chooseMode}
				class="flex min-h-0 flex-1 flex-col"
			>
				<div class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-2">
					<div class="min-w-0 flex-1">
						<p class="truncate font-semibold text-foreground">
							{props.station.name}
						</p>
						<p class="text-xs text-muted-foreground">
							{props.station.code}
							<Show when={operator()}>{(name) => <> · {name()}</>}</Show>
						</p>
					</div>
					<LiveClock format={clockSeconds} />
					<DropdownMenu>
						<DropdownMenuTrigger as={Button} variant="outline" size="sm">
							More
						</DropdownMenuTrigger>
						<DropdownMenuContent>
							<DropdownMenuItem onSelect={() => setDropBib("")}>
								Report a drop
							</DropdownMenuItem>
							<DropdownMenuItem onSelect={() => setPaperOpen(true)}>
								Enter times from paper
							</DropdownMenuItem>
							<Show when={(device()?.grant.stations.length ?? 0) > 1}>
								<DropdownMenuItem onSelect={() => void chooseStation("")}>
									Switch station
								</DropdownMenuItem>
							</Show>
						</DropdownMenuContent>
					</DropdownMenu>
					<TabsList class="w-full">
						<For each={MODES}>
							{(m) => <TabsTrigger value={m.id}>{m.label}</TabsTrigger>}
						</For>
					</TabsList>
				</div>
				<TabsContent value="list" class="mt-0 min-h-0 flex-1 overflow-y-auto">
					<FieldRunnerList
						board={board}
						actions={actions}
						flashedBib={flashedBib()}
						events={props.pack.events}
					/>
				</TabsContent>
				<TabsContent value="bib" class="mt-0 min-h-0 flex-1 overflow-y-auto">
					<FieldBibEntry board={board} actions={actions} />
				</TabsContent>
				<TabsContent value="stamp" class="mt-0 min-h-0 flex-1 overflow-y-auto">
					<FieldStampEntry
						board={board}
						actions={actions}
						stationId={props.station.id}
					/>
				</TabsContent>
				<TabsContent value="check" class="mt-0 min-h-0 flex-1 overflow-y-auto">
					<FieldCrossCheck board={board} actions={actions} />
				</TabsContent>
			</Tabs>
			<FieldRecentPunches board={board} actions={actions} />
			<FieldPunchDialog
				punchId={openPunchId()}
				onClose={() => setOpenPunchId(null)}
				board={board}
				actions={actions}
				timeZone={timeZone()}
			/>
			<FieldDropDialog
				open={dropBib() !== null}
				bib={dropBib() ?? ""}
				onClose={() => setDropBib(null)}
				board={board}
				actions={actions}
			/>
			<FieldPaperEntryDialog
				open={paperOpen()}
				onClose={() => setPaperOpen(false)}
				board={board}
				actions={actions}
				timeZone={timeZone()}
			/>
		</div>
	);
}
