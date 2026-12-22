import type { RunnerRow } from "./eta";

export const RUNNER_SORTS = [
	{ id: "next", label: "Next expected" },
	{ id: "overdue", label: "Overdue first" },
	{ id: "cutoff", label: "Near cutoff" },
	{ id: "longest", label: "Longest in station" },
	{ id: "bib", label: "Bib" },
	{ id: "name", label: "Name" },
	{ id: "recent", label: "Recently recorded" },
] as const;
export type RunnerSort = (typeof RUNNER_SORTS)[number]["id"];

export const STATUS_FILTERS = [
	{ id: "all", label: "All" },
	{ id: "expected", label: "Expected" },
	{ id: "in_station", label: "In station" },
	{ id: "departed", label: "Departed" },
	{ id: "dropped", label: "Dropped" },
] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number]["id"];

export interface RunnerFilters {
	status: StatusFilter;
	eventId: string | null;
	gender: string | null;
	bibFrom: number | null;
	bibTo: number | null;
	search: string;
}

export const DEFAULT_FILTERS: RunnerFilters = {
	status: "all",
	eventId: null,
	gender: null,
	bibFrom: null,
	bibTo: null,
	search: "",
};

const bibCollator = new Intl.Collator(undefined, { numeric: true });

export const compareBibs = (a: string, b: string) => bibCollator.compare(a, b);

function matchesStatus(row: RunnerRow, status: StatusFilter) {
	switch (status) {
		case "all":
			return true;
		case "expected":
			return row.state === "expected" || row.state === "not_started";
		default:
			return row.state === status;
	}
}

function matchesSearch(row: RunnerRow, search: string) {
	const term = search.trim().toLowerCase();
	if (!term) return true;
	if (/^\d+$/.test(term)) return row.bib.startsWith(term);
	const name = `${row.entrant.firstName} ${row.entrant.lastName}`.toLowerCase();
	return name.includes(term) || row.bib.toLowerCase().startsWith(term);
}

function inBibRange(row: RunnerRow, from: number | null, to: number | null) {
	if (from === null && to === null) return true;
	const bib = Number(row.bib);
	if (!Number.isFinite(bib)) return false;
	return (from === null || bib >= from) && (to === null || bib <= to);
}

export function filterRunners(rows: RunnerRow[], filters: RunnerFilters) {
	const searching = filters.search.trim() !== "";
	return rows.filter(
		(row) =>
			// Runners whose course skips this station only matter when looked up.
			(row.state !== "not_on_course" || searching) &&
			matchesStatus(row, filters.status) &&
			(filters.eventId === null || row.entrant.eventId === filters.eventId) &&
			(filters.gender === null || row.entrant.gender === filters.gender) &&
			inBibRange(row, filters.bibFrom, filters.bibTo) &&
			matchesSearch(row, filters.search),
	);
}

type Key = (row: RunnerRow) => number | null;

/** Rows with a key first, ascending; the rest after, by bib. */
function byKey(rows: RunnerRow[], key: Key) {
	return [...rows].sort((a, b) => {
		const ka = key(a);
		const kb = key(b);
		if (ka !== null && kb !== null && ka !== kb) return ka - kb;
		if (ka === null && kb !== null) return 1;
		if (kb === null && ka !== null) return -1;
		return compareBibs(a.bib, b.bib);
	});
}

const ACTIVE = new Set(["in_station", "expected"]);

export interface SortedRunners {
	primary: RunnerRow[];
	/** Runners unlikely to need a tap soon, shown collapsed. */
	later: RunnerRow[];
}

export function sortRunners(
	rows: RunnerRow[],
	sort: RunnerSort,
	now: number,
): SortedRunners {
	switch (sort) {
		case "next": {
			const inStation = byKey(
				rows.filter((r) => r.state === "in_station"),
				(r) => r.cutoffAt ?? r.inSince,
			);
			const expected = byKey(
				rows.filter((r) => r.state === "expected"),
				(r) => r.eta?.at ?? null,
			);
			const later = byKey(
				rows.filter((r) => !ACTIVE.has(r.state)),
				(r) => (r.state === "not_started" ? 0 : 1),
			);
			return { primary: [...inStation, ...expected], later };
		}
		case "overdue":
			return {
				primary: byKey(rows, (r) =>
					r.overdueMs === null ? null : -r.overdueMs,
				),
				later: [],
			};
		case "cutoff":
			return {
				primary: byKey(rows, (r) =>
					r.cutoffAt !== null && ACTIVE.has(r.state) ? r.cutoffAt - now : null,
				),
				later: [],
			};
		case "longest":
			return { primary: byKey(rows, (r) => r.inSince), later: [] };
		case "bib":
			return { primary: byKey(rows, () => null), later: [] };
		case "name":
			return {
				primary: [...rows].sort(
					(a, b) =>
						a.entrant.lastName.localeCompare(b.entrant.lastName) ||
						a.entrant.firstName.localeCompare(b.entrant.firstName) ||
						compareBibs(a.bib, b.bib),
				),
				later: [],
			};
		case "recent":
			return {
				primary: byKey(rows, (r) =>
					r.lastRecordedHereAt === null ? null : -r.lastRecordedHereAt,
				),
				later: [],
			};
	}
}
