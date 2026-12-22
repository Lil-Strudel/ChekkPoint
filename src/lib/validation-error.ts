type Issue = {
	message: string;
	path?: Array<PropertyKey | { key: PropertyKey }>;
};

function isIssueList(value: unknown): value is Issue[] {
	return (
		Array.isArray(value) &&
		value.length > 0 &&
		value.every(
			(issue) =>
				typeof issue === "object" &&
				issue !== null &&
				typeof issue.message === "string",
		)
	);
}

function formatPath(path: Issue["path"]) {
	if (!path?.length) return "";
	const keys = path.map((segment) =>
		typeof segment === "object" ? segment.key : segment,
	);
	return `${keys.map(String).join(".")}: `;
}

/**
 * TanStack Start reports a failed input validator as an Error whose message is
 * the JSON issue list. Turns that into one sentence a user can read; any other
 * error is returned unchanged.
 */
export function readableValidationError(err: unknown): unknown {
	if (!(err instanceof Error) || !err.message.trimStart().startsWith("[")) {
		return err;
	}
	let issues: unknown;
	try {
		issues = JSON.parse(err.message);
	} catch {
		return err;
	}
	if (!isIssueList(issues)) return err;
	return new Error(
		issues
			.map((issue) => `${formatPath(issue.path)}${issue.message}`)
			.join("; "),
	);
}
