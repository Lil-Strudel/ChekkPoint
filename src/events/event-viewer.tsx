import {
	type Accessor,
	createContext,
	createSignal,
	type JSX,
	onCleanup,
	onMount,
	useContext,
} from "solid-js";
import {
	readFollowedBibs,
	toggleBib,
	watchlistKey,
	writeFollowedBibs,
} from "./watchlist";

interface EventViewer {
	followedBibs: Accessor<string[]>;
	isFollowed: (bib: string) => boolean;
	toggleFollow: (bib: string) => void;
	telemetryEntrantId: Accessor<string | null>;
	openTelemetry: (entrantId: string) => void;
	closeTelemetry: () => void;
}

const EventViewerContext = createContext<EventViewer>();

/** A spectator's watchlist and open telemetry sheet for one public event group. */
export function EventViewerProvider(props: {
	eventGroupSlug: string;
	children: JSX.Element;
}) {
	const [followedBibs, setFollowedBibs] = createSignal<string[]>([]);
	const [telemetryEntrantId, setTelemetryEntrantId] = createSignal<
		string | null
	>(null);

	onMount(() => {
		setFollowedBibs(readFollowedBibs(localStorage, props.eventGroupSlug));
		const syncFromOtherTab = (event: StorageEvent) => {
			if (event.key === watchlistKey(props.eventGroupSlug)) {
				setFollowedBibs(readFollowedBibs(localStorage, props.eventGroupSlug));
			}
		};
		window.addEventListener("storage", syncFromOtherTab);
		onCleanup(() => window.removeEventListener("storage", syncFromOtherTab));
	});

	const viewer: EventViewer = {
		followedBibs,
		isFollowed: (bib) => followedBibs().includes(bib),
		toggleFollow: (bib) => {
			const next = toggleBib(followedBibs(), bib);
			setFollowedBibs(next);
			writeFollowedBibs(localStorage, props.eventGroupSlug, next);
		},
		telemetryEntrantId,
		openTelemetry: setTelemetryEntrantId,
		closeTelemetry: () => setTelemetryEntrantId(null),
	};

	return (
		<EventViewerContext.Provider value={viewer}>
			{props.children}
		</EventViewerContext.Provider>
	);
}

export function useEventViewer() {
	const viewer = useContext(EventViewerContext);
	if (!viewer) {
		throw new Error("useEventViewer must be used inside EventViewerProvider");
	}
	return viewer;
}
