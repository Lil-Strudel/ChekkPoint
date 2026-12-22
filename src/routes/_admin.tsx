import { createFileRoute, notFound, redirect } from "@tanstack/solid-router";

export const Route = createFileRoute("/_admin")({
	beforeLoad: ({ context, location }) => {
		if (!context.viewer) {
			throw redirect({ to: "/sign-in", search: { redirect: location.href } });
		}
		if (context.viewer.user.role !== "admin") throw notFound();
	},
});
