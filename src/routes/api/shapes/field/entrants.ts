import { createFileRoute } from "@tanstack/solid-router";
import { proxyFieldEntrants } from "../../../../field-ops/field-shapes.server";

export const Route = createFileRoute("/api/shapes/field/entrants")({
	server: {
		handlers: {
			GET: ({ request }) => proxyFieldEntrants(request),
		},
	},
});
