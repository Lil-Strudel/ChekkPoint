import "@tanstack/solid-start/server-only";
import { ELECTRIC_PROTOCOL_QUERY_PARAMS } from "@electric-sql/client";
import { env } from "../env";

export interface ShapeScope {
	where?: string;
	params?: string[];
	columns?: string[];
}

// Only protocol params come from the client; the server picks the table and scope.
export async function proxyShape(
	request: Request,
	table: string,
	scope: ShapeScope = {},
) {
	const url = new URL(request.url);
	const origin = new URL("/v1/shape", env.ELECTRIC_URL);

	url.searchParams.forEach((value, key) => {
		if (ELECTRIC_PROTOCOL_QUERY_PARAMS.includes(key)) {
			origin.searchParams.set(key, value);
		}
	});
	origin.searchParams.set("table", table);
	if (scope.where) origin.searchParams.set("where", scope.where);
	scope.params?.forEach((value, index) => {
		origin.searchParams.set(`params[${index + 1}]`, value);
	});
	if (scope.columns)
		origin.searchParams.set("columns", scope.columns.join(","));
	if (env.ELECTRIC_SECRET) {
		origin.searchParams.set("secret", env.ELECTRIC_SECRET);
	}

	let response: Response;
	try {
		response = await fetch(origin, { signal: request.signal });
	} catch {
		return new Response("Electric unavailable", { status: 502 });
	}

	// fetch() already decompressed the body.
	const headers = new Headers(response.headers);
	headers.delete("content-encoding");
	headers.delete("content-length");
	// Shapes are per-session: never let a shared cache serve one user's rows to another.
	headers.set("cache-control", "private, no-store");
	headers.append("vary", "Cookie");

	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}
