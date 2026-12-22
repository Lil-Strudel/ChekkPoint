import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as z from "zod";
import { readableValidationError } from "../validation-error.ts";

async function startValidatorError(schema: z.ZodType, input: unknown) {
	const result = await schema["~standard"].validate(input);
	assert.ok("issues" in result && result.issues);
	return new Error(JSON.stringify(result.issues, undefined, 2));
}

describe("readableValidationError", () => {
	it("turns a Start validator issue list into a sentence", async () => {
		const err = await startValidatorError(
			z.object({ name: z.string().min(2, "Name is too short") }),
			{ name: "a" },
		);
		const readable = readableValidationError(err);
		assert.ok(readable instanceof Error);
		assert.equal(readable.message, "name: Name is too short");
	});

	it("joins several issues", async () => {
		const err = await startValidatorError(
			z.object({ a: z.string(), b: z.number() }),
			{},
		);
		const readable = readableValidationError(err);
		assert.ok(readable instanceof Error);
		assert.match(readable.message, /^a: .+; b: .+$/);
	});

	it("leaves other errors alone", () => {
		const err = new Error("Sign in required");
		assert.equal(readableValidationError(err), err);
		const notIssues = new Error("[1, 2]");
		assert.equal(readableValidationError(notIssues), notIssues);
		assert.equal(readableValidationError("plain"), "plain");
	});
});
