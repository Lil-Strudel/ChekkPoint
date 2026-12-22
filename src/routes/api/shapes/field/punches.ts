import { createFileRoute } from "@tanstack/solid-router";
import { proxyFieldPunches } from "../../../../field-ops/field-shapes.server";

export const Route = createFileRoute("/api/shapes/field/punches")({
	server: {
		handlers: {
			GET: ({ request }) => proxyFieldPunches(request),
		},
	},
});
