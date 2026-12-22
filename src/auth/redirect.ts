export function safeRedirect(target: unknown) {
	if (typeof target !== "string" || !target.startsWith("/")) return "/orgs";
	// "//host" and "/\\host" are protocol-relative URLs to another origin.
	if (target.startsWith("//") || target.startsWith("/\\")) return "/orgs";
	return target;
}
