import { createFileRoute } from "@tanstack/solid-router";
import { loadViewer } from "../../../auth/session.server";
import { proxyShape } from "../../../electric/proxy";

export const Route = createFileRoute("/api/shapes/hello-world")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const viewer = await loadViewer();
				if (viewer?.user.role !== "admin") {
					return new Response("Forbidden", { status: 403 });
				}
				return proxyShape(request, "hello_world");
			},
		},
	},
});
