import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { safeRedirect } from "../redirect.ts";

describe("safeRedirect", () => {
	it("keeps same-origin paths", () => {
		assert.equal(safeRedirect("/orgs/acme?tab=staff"), "/orgs/acme?tab=staff");
	});

	it("falls back for other origins and non-paths", () => {
		for (const target of [
			"//evil.example",
			"/\\evil.example",
			"https://evil.example",
			"javascript:alert(1)",
			"",
			undefined,
			42,
		]) {
			assert.equal(safeRedirect(target), "/orgs");
		}
	});
});
