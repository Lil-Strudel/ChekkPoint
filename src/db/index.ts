import "@tanstack/solid-start/server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../env";

const pool = new Pool({
	connectionString: env.DATABASE_URL,
	connectionTimeoutMillis: 5000,
	idleTimeoutMillis: 30_000,
});

// An idle client's error is emitted on the pool; unhandled, it crashes the process.
pool.on("error", (err) => console.error("Postgres pool error", err));

export const db = drizzle({ client: pool });

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
