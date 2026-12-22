import "@tanstack/solid-start/server-only";
import { createEnv } from "@t3-oss/env-core";
import * as z from "zod";

const REQUIRED_IN_PRODUCTION = ["SMTP_URL", "ELECTRIC_SECRET"] as const;

const PAIRED = [
	["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
	["STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET"],
] as const;

export const env = createEnv({
	server: {
		// Vite sets development for `vite dev`; a bare `node` server is production.
		NODE_ENV: z
			.enum(["development", "test", "production"])
			.default("production"),
		DATABASE_URL: z.url(),
		REDIS_URL: z.url(),
		ELECTRIC_URL: z.url(),
		ELECTRIC_SECRET: z.string().optional(),
		BETTER_AUTH_SECRET: z.string().min(32),
		BETTER_AUTH_URL: z.url(),
		SMTP_URL: z.url().optional(),
		EMAIL_FROM: z.string().default("ChekkPoint <no-reply@chekkpoint.local>"),
		GOOGLE_CLIENT_ID: z.string().optional(),
		GOOGLE_CLIENT_SECRET: z.string().optional(),
		STRAVA_CLIENT_ID: z.string().optional(),
		STRAVA_CLIENT_SECRET: z.string().optional(),
	},
	createFinalSchema: (shape) =>
		z.object(shape).superRefine((values, ctx) => {
			if (values.NODE_ENV === "production") {
				for (const key of REQUIRED_IN_PRODUCTION) {
					if (!values[key]) {
						ctx.addIssue({
							code: "custom",
							path: [key],
							message: `${key} is required in production`,
						});
					}
				}
			}
			for (const [id, secret] of PAIRED) {
				if (Boolean(values[id]) !== Boolean(values[secret])) {
					ctx.addIssue({
						code: "custom",
						path: [values[id] ? secret : id],
						message: `${id} and ${secret} must be set together`,
					});
				}
			}
		}),
	runtimeEnv: process.env,
	emptyStringAsUndefined: true,
});
