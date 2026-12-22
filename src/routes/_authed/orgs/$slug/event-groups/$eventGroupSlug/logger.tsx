import { createFileRoute, redirect } from "@tanstack/solid-router";

// Old logger links and bookmarks lead to the field app, which picks the station itself.
export const Route = createFileRoute(
	"/_authed/orgs/$slug/event-groups/$eventGroupSlug/logger",
)({
	beforeLoad: () => {
		throw redirect({ to: "/field" });
	},
});
