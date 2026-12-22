export const SITE_NAME = "ChekkPoint";

export const SITE_DESCRIPTION =
	"Multi-discipline race timing, cutoff tracking, and runner accountability.";

/** Title and description meta for a page's route `head`. */
export function pageHead(title: string, description = SITE_DESCRIPTION) {
	return {
		meta: [
			{ title: `${title} · ${SITE_NAME}` },
			{ name: "description", content: description },
		],
	};
}
