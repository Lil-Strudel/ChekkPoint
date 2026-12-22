import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// drizzle-kit runs outside Vite, so read process.env directly rather than src/env.ts.
// Same precedence as the app (Nitro): .env.local overrides .env.
config({ path: [".env.local", ".env"], quiet: true });
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set (add it to .env)");

export default defineConfig({
	out: "./drizzle",
	schema: "./src/db/schema.ts",
	dialect: "postgresql",
	dbCredentials: { url },
});
