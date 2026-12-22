import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	on,
	onCleanup,
} from "solid-js";
import {
	type BoardEntrantState,
	buildRunnerBoard,
	type PunchKind,
} from "./eta";
import type { EventPack } from "./field-data.shared";
import { type FieldDb, type FieldPunch, pendingWrites } from "./field-db";
import type { FieldStation } from "./field-device.shared";

// ETAs and "here for" times only need minute precision.
const TICK_MS = 15_000;

export type RecentPunch = FieldPunch & { $hasPendingWrites?: boolean };

interface RowSource<T> {
	readonly toArray: T[];
	startSyncImmediate: () => void;
	subscribeChanges: (
		callback: () => void,
		options: { includeInitialState: boolean },
	) => { unsubscribe: () => void };
}

/**
 * Whatever rows the collection holds right now, saved or queued. A live query
 * would wait for the server to confirm it's up to date, which never happens
 * without signal.
 */
function useCollectionRows<T>(source: Accessor<RowSource<T>>) {
	const [rows, setRows] = createSignal<T[]>([]);
	createEffect(() => {
		const collection = source();
		const refresh = () => setRows(collection.toArray);
		collection.startSyncImmediate();
		const subscription = collection.subscribeChanges(refresh, {
			includeInitialState: true,
		});
		refresh();
		// A write that finishes without changing the row still clears its pending mark.
		createEffect(on(pendingWrites, refresh, { defer: true }));
		onCleanup(() => subscription.unsubscribe());
	});
	return rows;
}

export function useFieldBoard(props: {
	db: Accessor<FieldDb>;
	pack: Accessor<EventPack>;
	station: Accessor<FieldStation>;
}) {
	const punchesQuery = useCollectionRows<RecentPunch>(() => props.db().punches);
	const entrantsQuery = useCollectionRows(() => props.db().entrants);

	const [now, setNow] = createSignal(Date.now());
	const timer = setInterval(() => setNow(Date.now()), TICK_MS);
	onCleanup(() => clearInterval(timer));

	const states = createMemo(
		() =>
			new Map<string, BoardEntrantState>(
				entrantsQuery().map((entrant) => [entrant.id, entrant]),
			),
	);

	const rows = createMemo(() =>
		buildRunnerBoard({
			now: now(),
			stationCode: props.station().code,
			events: props.pack().events,
			entrants: props.pack().entrants,
			states: states(),
			punches: punchesQuery(),
		}),
	);

	const rowsByBib = createMemo(
		() => new Map(rows().map((row) => [row.bib, row])),
	);

	const recent = createMemo(() => {
		const code = props.station().code.toUpperCase();
		return punchesQuery()
			.filter((punch) => punch.timingPointCode.toUpperCase() === code)
			.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
	});

	/** Every kind this station records on any course, for bibs not on the roster. */
	const stationKinds = createMemo<PunchKind[]>(() => {
		const code = props.station().code.toUpperCase();
		let bitmap = 0;
		for (const event of props.pack().events) {
			for (const split of event.splits) {
				if (split.timingPointCode.toUpperCase() === code)
					bitmap |= split.subSplitBitmap;
			}
		}
		const kinds: PunchKind[] = [];
		if (bitmap & 1) kinds.push("in");
		if (bitmap & 2) kinds.push("out");
		return kinds.length > 0 ? kinds : ["in"];
	});

	return {
		now,
		rows,
		rowsByBib,
		recent,
		stationKinds,
		punchesQuery,
		entrantsQuery,
	};
}

export type FieldBoard = ReturnType<typeof useFieldBoard>;
