import { createServerFn } from "@tanstack/solid-start";
import * as z from "zod";
import { adminMiddleware } from "../auth/middleware";
import { fetchCollectionRows } from "./manage-db.server";
import { ALL_COLLECTION_KEYS } from "./schema-metadata";

export const getCollectionRows = createServerFn({ method: "GET" })
	.middleware([adminMiddleware])
	.validator(
		z.object({
			collection: z.enum(ALL_COLLECTION_KEYS),
			limit: z.number().int().min(1).max(100).default(50),
		}),
	)
	.handler(async ({ data }) => {
		return fetchCollectionRows(data.collection, data.limit);
	});
