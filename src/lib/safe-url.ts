/** Returns the URL only if it is http(s), so stored values can't inject `javascript:` links. */
export function httpUrlOrNull(url: string | null | undefined): string | null {
	if (!url) return null;
	try {
		const { protocol } = new URL(url);
		return protocol === "http:" || protocol === "https:" ? url : null;
	} catch {
		return null;
	}
}
