import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	appFilesCheck,
	homeScreenCheck,
	overallReadiness,
	storageCheck,
} from "../readiness.ts";

describe("field readiness", () => {
	it("is ready only once every app file is cached", () => {
		assert.equal(
			appFilesCheck({ kind: "ready", buildId: "x", cached: 10, expected: 10 })
				.state,
			"ok",
		);
		assert.equal(
			appFilesCheck({ kind: "ready", buildId: "x", cached: 9, expected: 10 })
				.state,
			"fail",
		);
		assert.equal(appFilesCheck({ kind: "installing" }).state, "fail");
		assert.equal(appFilesCheck({ kind: "unsupported" }).state, "fail");
	});

	it("warns about home screen install, with the Safari eviction reason on iOS", () => {
		assert.equal(homeScreenCheck(true, "ios").state, "ok");
		const ios = homeScreenCheck(false, "ios");
		assert.equal(ios.state, "warn");
		assert.match(ios.detail, /7 days/);
	});

	it("treats installed apps as having durable storage", () => {
		assert.equal(storageCheck(false, true).state, "ok");
		assert.equal(storageCheck(false, false).state, "warn");
		assert.equal(storageCheck(true, false).state, "ok");
	});

	it("rolls up to the worst state", () => {
		const ok = homeScreenCheck(true, "android");
		const warn = homeScreenCheck(false, "android");
		const fail = appFilesCheck({ kind: "installing" });
		assert.equal(overallReadiness([ok]), "ok");
		assert.equal(overallReadiness([ok, warn]), "warn");
		assert.equal(overallReadiness([ok, warn, fail]), "fail");
	});
});
