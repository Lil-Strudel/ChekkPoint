import { useNavigate } from "@tanstack/solid-router";
import { createSignal, onCleanup, Show } from "solid-js";
import { Badge } from "~/components/ui/badge";
import {
	Combobox,
	ComboboxContent,
	ComboboxControl,
	ComboboxInput,
	ComboboxItem,
	ComboboxItemDescription,
	ComboboxItemLabel,
	ComboboxSection,
} from "~/components/ui/combobox";
import { searchPublicOmnibox } from "~/public/public.functions";
import { formatDistanceMiles } from "~/public/public.shared";

type OmniboxResult = Awaited<ReturnType<typeof searchPublicOmnibox>>;

interface OmniboxOption {
	id: string;
	label: string;
	sublabel: string;
	href: string;
	live?: boolean;
}

interface OmniboxGroup {
	label: string;
	options: OmniboxOption[];
}

function groupResults(r: OmniboxResult | null): OmniboxGroup[] {
	if (!r) return [];
	const groups: OmniboxGroup[] = [
		{
			label: "Events",
			options: r.events.map((ev) => ({
				id: `event-${ev.id}`,
				label: ev.name,
				sublabel: ev.location,
				href: `/events/${ev.slug}`,
				live: ev.temporalState === "live",
			})),
		},
		{
			label: "Athletes",
			options: r.athletes.map((ath) => ({
				id: `athlete-${ath.id}`,
				label: ath.displayName,
				sublabel: ath.cityState,
				href: `/athletes/${ath.id}`,
			})),
		},
		{
			label: "Courses",
			options: r.courses.map((c) => ({
				id: `course-${c.id}`,
				label: c.name,
				sublabel: formatDistanceMiles(c.distanceMeters),
				href: `/courses/${c.id}`,
			})),
		},
		{
			label: "Organizers",
			options: r.organizers.map((org) => ({
				id: `organizer-${org.id}`,
				label: org.name,
				sublabel: org.location,
				href: `/organizers/${org.slug}`,
			})),
		},
	];
	return groups.filter((g) => g.options.length > 0);
}

export default function OmniboxSearch(props: { placeholder?: string }) {
	const navigate = useNavigate();
	const [query, setQuery] = createSignal("");
	const [loading, setLoading] = createSignal(false);
	const [results, setResults] = createSignal<OmniboxResult | null>(null);

	let debounceTimer: ReturnType<typeof setTimeout> | undefined;
	onCleanup(() => clearTimeout(debounceTimer));

	const runSearch = async (q: string) => {
		setLoading(true);
		try {
			setResults(await searchPublicOmnibox({ data: { query: q } }));
		} catch {
			// A failed keystroke search keeps the previous suggestions.
		} finally {
			setLoading(false);
		}
	};

	const handleInput = (value: string) => {
		setQuery(value);
		clearTimeout(debounceTimer);
		debounceTimer = setTimeout(() => void runSearch(value), 140);
	};

	const searchAllEvents = (e: SubmitEvent) => {
		e.preventDefault();
		const q = query().trim();
		void navigate({ to: "/events", search: q ? { q } : {} });
	};

	return (
		<form class="w-full max-w-xl" onSubmit={searchAllEvents}>
			<Combobox<OmniboxOption, OmniboxGroup>
				options={groupResults(results())}
				optionValue="id"
				optionTextValue="label"
				optionLabel="label"
				optionGroupChildren="options"
				// The server already ranks matches; Kobalte's own filter would hide them.
				defaultFilter={() => true}
				triggerMode="focus"
				value={null}
				onInputChange={handleInput}
				onOpenChange={(open) => {
					if (open && !results()) void runSearch(query());
				}}
				onChange={(option) => {
					if (option) void navigate({ to: option.href });
				}}
				placeholder={
					props.placeholder ??
					"Search events, athletes, courses, or organizers…"
				}
				sectionComponent={(section) => (
					<ComboboxSection>{section.section.rawValue.label}</ComboboxSection>
				)}
				itemComponent={(item) => (
					<ComboboxItem item={item.item}>
						<div class="min-w-0">
							<ComboboxItemLabel class="block truncate font-semibold text-foreground">
								{item.item.rawValue.label}
							</ComboboxItemLabel>
							<ComboboxItemDescription class="block text-xs text-muted-foreground tabular-nums">
								{item.item.rawValue.sublabel}
							</ComboboxItemDescription>
						</div>
						<Show when={item.item.rawValue.live}>
							<Badge variant="clay">Live</Badge>
						</Show>
					</ComboboxItem>
				)}
			>
				<ComboboxControl
					aria-label="Search events, athletes, courses, or organizers"
					class="h-11 rounded-2xl bg-card pl-4 pr-3 shadow-glass"
				>
					<ComboboxInput type="search" class="text-base" />
					<Show when={loading()}>
						<span class="text-xs text-muted-foreground" aria-hidden="true">
							…
						</span>
					</Show>
				</ComboboxControl>
				<ComboboxContent />
			</Combobox>
		</form>
	);
}
