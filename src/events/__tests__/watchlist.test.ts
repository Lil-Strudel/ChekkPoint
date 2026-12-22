import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	readFollowedBibs,
	toggleBib,
	watchlistKey,
	writeFollowedBibs,
} from "../watchlist.ts";

function memoryStorage() {
	const store = new Map<string, string>();
	return {
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => void store.set(key, value),
	};
}

describe("watchlist", () => {
	it("toggles a bib in and out, keeping order", () => {
		assert.deepEqual(toggleBib([], "101"), ["101"]);
		assert.deepEqual(toggleBib(["101"], "204"), ["101", "204"]);
		assert.deepEqual(toggleBib(["101", "204"], "101"), ["204"]);
	});

	it("round-trips through storage per event group", () => {
		const storage = memoryStorage();
		writeFollowedBibs(storage, "race-a", ["101"]);
		writeFollowedBibs(storage, "race-b", ["202"]);
		assert.deepEqual(readFollowedBibs(storage, "race-a"), ["101"]);
		assert.deepEqual(readFollowedBibs(storage, "race-b"), ["202"]);
		assert.deepEqual(readFollowedBibs(storage, "race-c"), []);
	});

	it("ignores corrupt or foreign stored values", () => {
		const storage = memoryStorage();
		storage.setItem(watchlistKey("broken"), "INVALID_JSON{{[");
		assert.deepEqual(readFollowedBibs(storage, "broken"), []);
		storage.setItem(watchlistKey("mixed"), JSON.stringify(["7", 8, null]));
		assert.deepEqual(readFollowedBibs(storage, "mixed"), ["7"]);
		storage.setItem(watchlistKey("object"), JSON.stringify({ bib: "7" }));
		assert.deepEqual(readFollowedBibs(storage, "object"), []);
	});

	it("survives a storage that refuses writes", () => {
		writeFollowedBibs(
			{
				setItem: () => {
					throw new Error("QuotaExceededError");
				},
			},
			"race-a",
			["101"],
		);
	});
});
