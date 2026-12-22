import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { httpUrlOrNull } from "../safe-url.ts";

describe("httpUrlOrNull", () => {
	it("keeps http and https URLs", () => {
		assert.equal(
			httpUrlOrNull("https://example.com/a.gpx"),
			"https://example.com/a.gpx",
		);
		assert.equal(httpUrlOrNull("http://example.com"), "http://example.com");
	});

	it("drops script and data URLs", () => {
		assert.equal(httpUrlOrNull("javascript:alert(1)"), null);
		assert.equal(httpUrlOrNull("JaVaScRiPt:alert(1)"), null);
		assert.equal(httpUrlOrNull("data:text/html,<script>1</script>"), null);
	});

	it("drops empty and unparseable values", () => {
		assert.equal(httpUrlOrNull(null), null);
		assert.equal(httpUrlOrNull(""), null);
		assert.equal(httpUrlOrNull("not a url"), null);
	});
});
