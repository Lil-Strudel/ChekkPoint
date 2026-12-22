import { createMemo, For, type JSX, Show } from "solid-js";
import { Button } from "~/components/ui/button";
import { StatTile } from "~/components/ui/stat-tile";
import type { RunnerRow } from "~/field-ops/eta";
import { formatDuration } from "~/field-ops/field-display";
import { compareBibs } from "~/field-ops/runner-list";
import type { FieldBoard } from "~/field-ops/use-field-board";
import type { FieldActions } from "./FieldEntryScreen";

function BibList(props: {
	title: string;
	rows: RunnerRow[];
	empty: string;
	detail: (row: RunnerRow) => string;
	action?: (row: RunnerRow) => JSX.Element;
}) {
	return (
		<section class="space-y-2">
			<h3 class="text-sm font-semibold text-foreground">
				{props.title}{" "}
				<span class="tabular-nums text-muted-foreground">
					{props.rows.length}
				</span>
			</h3>
			<Show
				when={props.rows.length > 0}
				fallback={<p class="text-sm text-muted-foreground">{props.empty}</p>}
			>
				<ul class="divide-y divide-border rounded-xl border border-border bg-card">
					<For each={props.rows}>
						{(row) => (
							<li class="flex items-center gap-3 px-3 py-2 text-sm">
								<span class="w-12 font-display text-lg tabular-nums">
									{row.bib}
								</span>
								<span class="min-w-0 flex-1 truncate">
									{row.entrant.firstName} {row.entrant.lastName}
									<span class="block text-xs text-muted-foreground">
										{props.detail(row)}
									</span>
								</span>
								{props.action?.(row)}
							</li>
						)}
					</For>
				</ul>
			</Show>
		</section>
	);
}

/** This station's tally, to compare with paper logs or the station captain's count. */
export function FieldCrossCheck(props: {
	board: FieldBoard;
	actions: FieldActions;
}) {
	const byBib = (rows: RunnerRow[]) =>
		[...rows].sort((a, b) => compareBibs(a.bib, b.bib));
	const groups = createMemo(() => {
		const rows = props.board.rows().filter((r) => r.state !== "not_on_course");
		return {
			expected: rows.filter(
				(r) => r.state === "expected" || r.state === "not_started",
			),
			inStation: byBib(rows.filter((r) => r.state === "in_station")),
			departed: rows.filter((r) => r.state === "departed" && !r.missedHere),
			missed: byBib(rows.filter((r) => r.missedHere)),
			overdue: [...rows.filter((r) => r.overdueMs !== null)].sort(
				(a, b) => (b.overdueMs ?? 0) - (a.overdueMs ?? 0),
			),
			dropped: byBib(rows.filter((r) => r.state === "dropped")),
		};
	});
	const now = () => props.board.now();

	return (
		<div class="mx-auto w-full max-w-2xl space-y-5 p-4">
			<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
				<StatTile label="Expected" value={groups().expected.length} />
				<StatTile
					label="In station"
					value={groups().inStation.length}
					tone="forest"
				/>
				<StatTile label="Through" value={groups().departed.length} />
				<StatTile label="Dropped" value={groups().dropped.length} tone="clay" />
			</div>
			<BibList
				title="In the station now"
				rows={groups().inStation}
				empty="Nobody is checked in without a departure."
				detail={(row) =>
					row.inSince
						? `Here since ${props.actions.clock(row.inSince)} (${formatDuration(now() - row.inSince)})`
						: "Here"
				}
				action={(row) => (
					<Button
						size="sm"
						variant="outline"
						onClick={() => props.actions.openDrop(row.bib)}
					>
						Drop
					</Button>
				)}
			/>
			<BibList
				title="Overdue"
				rows={groups().overdue}
				empty="Nobody is overdue."
				detail={(row) =>
					`${formatDuration(row.overdueMs ?? 0)} late${row.lastSeen ? ` · last seen ${row.lastSeen.splitName} ${props.actions.clock(row.lastSeen.at)}` : ""}`
				}
			/>
			<BibList
				title="Went past with no time here"
				rows={groups().missed}
				empty="Every runner seen further on has a time here."
				detail={(row) =>
					row.lastSeen
						? `Seen at ${row.lastSeen.splitName} ${props.actions.clock(row.lastSeen.at)}`
						: ""
				}
			/>
			<BibList
				title="Dropped"
				rows={groups().dropped}
				empty="No drops."
				detail={(row) => row.status.toUpperCase()}
			/>
		</div>
	);
}
