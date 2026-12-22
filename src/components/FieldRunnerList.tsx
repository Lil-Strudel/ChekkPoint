import { createMemo, createSignal, For, Show } from "solid-js";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "~/components/ui/collapsible";
import { Input } from "~/components/ui/input";
import { NativeSelect } from "~/components/ui/native-select";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import type { PunchKind, RunnerRow } from "~/field-ops/eta";
import { describeRunner, kindButtonLabel } from "~/field-ops/field-display";
import {
	DEFAULT_FILTERS,
	filterRunners,
	RUNNER_SORTS,
	type RunnerFilters,
	type RunnerSort,
	STATUS_FILTERS,
	type StatusFilter,
	sortRunners,
} from "~/field-ops/runner-list";
import type { FieldBoard } from "~/field-ops/use-field-board";
import { cn } from "~/lib/utils";
import { suggestedKind } from "./FieldBibEntry";
import type { FieldActions } from "./FieldEntryScreen";

// Rendering every runner of a big race at once makes phones stutter.
const PAGE_SIZE = 60;
const SORT_KEY = "chekkpoint:field-sort";

function storedSort(): RunnerSort {
	const saved = globalThis.localStorage?.getItem(SORT_KEY);
	return RUNNER_SORTS.some((s) => s.id === saved)
		? (saved as RunnerSort)
		: "next";
}

const TONE_CLASS = {
	neutral: "text-muted-foreground",
	good: "text-success-foreground",
	warn: "text-warning-foreground",
	alert: "font-semibold text-error-foreground",
} as const;

function RunnerRowView(props: {
	row: RunnerRow;
	board: FieldBoard;
	actions: FieldActions;
	flashed: boolean;
}) {
	const line = () =>
		describeRunner(props.row, props.board.now(), props.actions.clock);
	const dimmed = () =>
		props.row.state === "dropped" || props.row.state === "not_on_course";
	return (
		<li
			class={cn(
				"flex items-center gap-3 border-b border-border px-4 py-2.5 transition-colors",
				props.flashed && "bg-success",
				dimmed() && "opacity-60",
			)}
		>
			<div class="w-14 shrink-0 text-center font-display text-2xl tabular-nums text-foreground">
				{props.row.bib}
			</div>
			<div class="min-w-0 flex-1">
				<p class="truncate font-semibold text-foreground">
					{props.row.entrant.firstName} {props.row.entrant.lastName}
				</p>
				<p class={cn("truncate text-xs", TONE_CLASS[line().tone])}>
					{line().text}
				</p>
			</div>
			<div class="flex shrink-0 gap-1.5">
				<For each={props.row.kinds}>
					{(kind) => (
						<KindButton row={props.row} kind={kind} actions={props.actions} />
					)}
				</For>
			</div>
		</li>
	);
}

function KindButton(props: {
	row: RunnerRow;
	kind: PunchKind;
	actions: FieldActions;
}) {
	const stamp = () => props.row.visit?.[props.kind];
	return (
		<Show
			when={stamp()}
			fallback={
				<Button
					class="h-12 min-w-16"
					variant={
						props.kind === suggestedKind(props.row, props.row.kinds)
							? "default"
							: "outline"
					}
					onClick={() => props.actions.record(props.row.bib, props.kind)}
				>
					{kindButtonLabel(props.kind, props.row.kinds)}
				</Button>
			}
		>
			{(recorded) => (
				<Button
					class="h-12 min-w-16 flex-col gap-0 tabular-nums"
					variant="secondary"
					aria-label={`${kindButtonLabel(props.kind, props.row.kinds)} recorded at ${props.actions.clock(recorded().at)}. Fix or record another.`}
					onClick={() => props.actions.openPunch(recorded().punchId)}
				>
					<span class="text-2xs uppercase text-muted-foreground">
						{props.row.kinds.length === 1 ? "Done" : props.kind}
					</span>
					<span>{props.actions.clock(recorded().at)}</span>
				</Button>
			)}
		</Show>
	);
}

/** Every runner with one-tap buttons; finding the bib is the hard part, so it sorts and filters. */
export function FieldRunnerList(props: {
	board: FieldBoard;
	actions: FieldActions;
	flashedBib: string | null;
	events: Array<{ id: string; name: string }>;
}) {
	const [filters, setFilters] = createSignal<RunnerFilters>(DEFAULT_FILTERS);
	const [sort, setSort] = createSignal<RunnerSort>(storedSort());
	const [numericSearch, setNumericSearch] = createSignal(true);
	const [limit, setLimit] = createSignal(PAGE_SIZE);
	const [showLater, setShowLater] = createSignal(false);

	const update = (changes: Partial<RunnerFilters>) => {
		setFilters((current) => ({ ...current, ...changes }));
		setLimit(PAGE_SIZE);
	};
	const chooseSort = (value: RunnerSort) => {
		setSort(value);
		localStorage.setItem(SORT_KEY, value);
	};

	const genders = createMemo(() =>
		[
			...new Set(
				props.board
					.rows()
					.map((r) => r.entrant.gender)
					.filter(Boolean),
			),
		].sort(),
	);
	const sorted = createMemo(() =>
		sortRunners(
			filterRunners(props.board.rows(), filters()),
			sort(),
			props.board.now(),
		),
	);
	const counts = createMemo(() => {
		const all = filterRunners(props.board.rows(), {
			...filters(),
			status: "all",
		});
		const count = (status: StatusFilter) =>
			status === "all"
				? all.length
				: filterRunners(all, { ...DEFAULT_FILTERS, status }).length;
		return Object.fromEntries(STATUS_FILTERS.map((f) => [f.id, count(f.id)]));
	});
	const moreFilters = () =>
		(filters().eventId ? 1 : 0) +
		(filters().gender ? 1 : 0) +
		(filters().bibFrom !== null || filters().bibTo !== null ? 1 : 0);

	const parseBib = (value: string) => {
		const n = Number.parseInt(value, 10);
		return Number.isFinite(n) ? n : null;
	};

	return (
		<div class="flex flex-col">
			<div class="sticky top-0 z-10 space-y-2 border-b border-border bg-background px-4 pt-3 pb-2">
				<div class="flex gap-2">
					<Input
						type="search"
						inputMode={numericSearch() ? "numeric" : "text"}
						placeholder={numericSearch() ? "Find bib" : "Find bib or name"}
						aria-label="Find a runner by bib or name"
						value={filters().search}
						onInput={(event) => update({ search: event.currentTarget.value })}
						class="h-11 text-base"
					/>
					<Button
						variant="outline"
						class="h-11 shrink-0"
						aria-label={numericSearch() ? "Search by name" : "Search by bib"}
						onClick={() => setNumericSearch(!numericSearch())}
					>
						{numericSearch() ? "ABC" : "123"}
					</Button>
				</div>
				<div class="flex items-center gap-2 overflow-x-auto">
					<ToggleGroup
						class="flex shrink-0 gap-1"
						value={filters().status}
						onChange={(value) =>
							update({ status: (value as StatusFilter | null) ?? "all" })
						}
						size="sm"
						variant="outline"
					>
						<For each={STATUS_FILTERS}>
							{(filter) => (
								<ToggleGroupItem
									value={filter.id}
									tone="subtle"
									class="shrink-0"
								>
									{filter.label}
									<span class="ml-1 tabular-nums text-muted-foreground">
										{counts()[filter.id]}
									</span>
								</ToggleGroupItem>
							)}
						</For>
					</ToggleGroup>
				</div>
				<Collapsible>
					<div class="flex items-center gap-2">
						<NativeSelect
							aria-label="Sort runners"
							value={sort()}
							onChange={(event) =>
								chooseSort(event.currentTarget.value as RunnerSort)
							}
							class="h-9 flex-1"
						>
							<For each={RUNNER_SORTS}>
								{(option) => <option value={option.id}>{option.label}</option>}
							</For>
						</NativeSelect>
						<CollapsibleTrigger as={Button} variant="outline" class="shrink-0">
							Filters
							<Show when={moreFilters() > 0}>
								<Badge variant="clay" class="ml-1">
									{moreFilters()}
								</Badge>
							</Show>
						</CollapsibleTrigger>
					</div>
					<CollapsibleContent class="grid grid-cols-2 gap-2 pt-2">
						<Show when={props.events.length > 1}>
							<NativeSelect
								aria-label="Race"
								value={filters().eventId ?? ""}
								onChange={(event) =>
									update({ eventId: event.currentTarget.value || null })
								}
								class="col-span-2"
							>
								<option value="">All races</option>
								<For each={props.events}>
									{(event) => <option value={event.id}>{event.name}</option>}
								</For>
							</NativeSelect>
						</Show>
						<Show when={genders().length > 1}>
							<NativeSelect
								aria-label="Gender"
								value={filters().gender ?? ""}
								onChange={(event) =>
									update({ gender: event.currentTarget.value || null })
								}
								class="col-span-2"
							>
								<option value="">All genders</option>
								<For each={genders()}>
									{(gender) => <option value={gender ?? ""}>{gender}</option>}
								</For>
							</NativeSelect>
						</Show>
						<Input
							inputMode="numeric"
							placeholder="Bib from"
							aria-label="Lowest bib"
							value={filters().bibFrom ?? ""}
							onInput={(event) =>
								update({ bibFrom: parseBib(event.currentTarget.value) })
							}
						/>
						<Input
							inputMode="numeric"
							placeholder="Bib to"
							aria-label="Highest bib"
							value={filters().bibTo ?? ""}
							onInput={(event) =>
								update({ bibTo: parseBib(event.currentTarget.value) })
							}
						/>
						<Show when={moreFilters() > 0}>
							<Button
								variant="ghost"
								size="sm"
								class="col-span-2"
								onClick={() =>
									update({
										eventId: null,
										gender: null,
										bibFrom: null,
										bibTo: null,
									})
								}
							>
								Clear filters
							</Button>
						</Show>
					</CollapsibleContent>
				</Collapsible>
			</div>
			<Show
				when={sorted().primary.length + sorted().later.length > 0}
				fallback={
					<p class="p-8 text-center text-sm text-muted-foreground">
						No runners match. Clear the search or filters, or use Bib mode to
						record a bib that isn't on the list.
					</p>
				}
			>
				<ul>
					<For each={sorted().primary.slice(0, limit())}>
						{(row) => (
							<RunnerRowView
								row={row}
								board={props.board}
								actions={props.actions}
								flashed={props.flashedBib === row.bib}
							/>
						)}
					</For>
				</ul>
				<Show when={sorted().primary.length > limit()}>
					<Button
						variant="ghost"
						class="m-2"
						onClick={() => setLimit(limit() + PAGE_SIZE * 2)}
					>
						Show {Math.min(PAGE_SIZE * 2, sorted().primary.length - limit())}{" "}
						more
					</Button>
				</Show>
				<Show when={sorted().later.length > 0}>
					<Button
						variant="ghost"
						class="m-2 justify-start"
						aria-expanded={showLater()}
						onClick={() => setShowLater(!showLater())}
					>
						{showLater() ? "Hide" : "Show"} {sorted().later.length} not started,
						through or dropped
					</Button>
					<Show when={showLater()}>
						<ul>
							<For each={sorted().later}>
								{(row) => (
									<RunnerRowView
										row={row}
										board={props.board}
										actions={props.actions}
										flashed={props.flashedBib === row.bib}
									/>
								)}
							</For>
						</ul>
					</Show>
				</Show>
			</Show>
		</div>
	);
}
