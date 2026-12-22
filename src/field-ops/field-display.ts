import type { PunchKind, RunnerRow } from "./eta";

const MINUTE = 60_000;
const ROUGH_SPREAD_MINUTES = 90;
const ROUGH_SOURCES = new Set(["cutoff", "field_pace"]);

export const KIND_LABEL: Record<PunchKind, string> = {
	in: "In",
	out: "Out",
	point: "Time",
};

/** Button text: a station with one kind just records. */
export function kindButtonLabel(kind: PunchKind, kinds: PunchKind[]) {
	return kinds.length === 1 ? "Record" : KIND_LABEL[kind];
}

export function formatDuration(ms: number) {
	const minutes = Math.max(0, Math.round(ms / MINUTE));
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.floor(minutes / 60);
	return `${hours} h ${String(minutes % 60).padStart(2, "0")}`;
}

export function clockFormatter(timeZone: string, seconds = false) {
	const format = new Intl.DateTimeFormat(undefined, {
		timeZone,
		hourCycle: "h23",
		hour: "2-digit",
		minute: "2-digit",
		second: seconds ? "2-digit" : undefined,
	});
	return (at: number | string | Date) => format.format(new Date(at));
}

export type RowTone = "neutral" | "good" | "warn" | "alert";

const ETA_SOURCE_LABEL = {
	relative_pace: "from their pace vs. the field",
	own_pace: "from their pace",
	field_split: "from the field so far",
	projection: "from past results",
	field_pace: "rough, from the field's pace",
	cutoff: "rough guess from the cutoff",
} as const;

/** The one line under a runner's name that says what to expect. */
export function describeRunner(
	row: RunnerRow,
	now: number,
	clock: (at: number) => string,
): { text: string; tone: RowTone; detail?: string } {
	const seen = row.lastSeen
		? `Last seen ${row.lastSeen.splitName}${row.lastSeen.lap > 0 ? ` (lap ${row.lastSeen.lap + 1})` : ""} ${clock(row.lastSeen.at)}`
		: null;
	switch (row.state) {
		case "in_station": {
			const since = row.inSince ?? now;
			const cutoff =
				row.cutoffAt !== null
					? row.cutoffAt < now
						? ` · past cutoff ${clock(row.cutoffAt)}`
						: ` · cutoff ${clock(row.cutoffAt)}`
					: "";
			return {
				text: `Here since ${clock(since)} (${formatDuration(now - since)})${cutoff}`,
				tone:
					row.cutoffAt !== null && row.cutoffAt - now < 15 * MINUTE
						? "alert"
						: "good",
			};
		}
		case "expected": {
			if (row.overdueMs !== null) {
				return {
					text: `Overdue ${formatDuration(row.overdueMs)}${seen ? ` · ${seen}` : ""}`,
					tone: "alert",
					detail: row.eta ? `Expected about ${clock(row.eta.at)}` : undefined,
				};
			}
			if (!row.eta) {
				return { text: seen ?? "No times yet", tone: "neutral" };
			}
			const spread = Math.round((row.eta.high - row.eta.at) / MINUTE);
			// A band of hours says nothing useful; call it what it is.
			const eta =
				spread > ROUGH_SPREAD_MINUTES || ROUGH_SOURCES.has(row.eta.source)
					? `ETA about ${clock(row.eta.at)}`
					: `ETA ${clock(row.eta.at)} ±${spread} min`;
			return {
				text: seen ? `${eta} · ${seen}` : eta,
				tone: row.eta.low <= now ? "warn" : "neutral",
				detail: ETA_SOURCE_LABEL[row.eta.source],
			};
		}
		case "not_started":
			return {
				text: row.startAt ? `Starts ${clock(row.startAt)}` : "Not started",
				tone: "neutral",
			};
		case "departed":
			if (row.missedHere) {
				return {
					text: `Went past with no time here${seen ? ` · ${seen}` : ""}`,
					tone: "warn",
				};
			}
			return {
				text: row.visit?.out
					? `Left ${clock(row.visit.out.at)}`
					: (seen ?? "Through"),
				tone: "neutral",
			};
		case "dropped":
			return {
				text: `Dropped (${row.status.toUpperCase()})${seen ? ` · ${seen}` : ""}`,
				tone: "neutral",
			};
		case "not_on_course":
			return { text: "This station isn't on their course", tone: "warn" };
	}
}
