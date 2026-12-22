type ReadableStorage = Pick<Storage, "getItem">;
type WritableStorage = Pick<Storage, "setItem">;

export function watchlistKey(eventGroupSlug: string) {
	return `chekkpoint:following:${eventGroupSlug}`;
}

export function readFollowedBibs(
	storage: ReadableStorage,
	eventGroupSlug: string,
): string[] {
	try {
		const parsed: unknown = JSON.parse(
			storage.getItem(watchlistKey(eventGroupSlug)) ?? "[]",
		);
		return Array.isArray(parsed)
			? parsed.filter((bib): bib is string => typeof bib === "string")
			: [];
	} catch {
		return [];
	}
}

export function writeFollowedBibs(
	storage: WritableStorage,
	eventGroupSlug: string,
	bibs: readonly string[],
) {
	try {
		storage.setItem(watchlistKey(eventGroupSlug), JSON.stringify(bibs));
	} catch {
		// Storage can be full or disabled (private mode); following still works for this visit.
	}
}

export function toggleBib(bibs: readonly string[], bib: string): string[] {
	return bibs.includes(bib) ? bibs.filter((b) => b !== bib) : [...bibs, bib];
}
