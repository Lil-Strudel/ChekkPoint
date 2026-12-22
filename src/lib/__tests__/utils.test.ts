import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cn } from "../utils.ts";

describe("cn", () => {
	it("keeps the custom text size next to a text colour", () => {
		assert.equal(cn("text-2xs", "text-foreground"), "text-2xs text-foreground");
	});

	it("lets a later size or shadow replace the custom theme value", () => {
		assert.equal(cn("text-2xs", "text-sm"), "text-sm");
		assert.equal(cn("shadow-glass", "shadow-none"), "shadow-none");
		assert.equal(
			cn("backdrop-blur-glass", "backdrop-blur-sm"),
			"backdrop-blur-sm",
		);
	});
});
