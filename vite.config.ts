import { execSync } from "node:child_process";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/solid-start/plugin/vite";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import solidPlugin from "vite-plugin-solid";
import { serviceWorker } from "./vite-plugins/service-worker";

function gitShortSha() {
	try {
		return execSync("git rev-parse --short HEAD", { stdio: "pipe" })
			.toString()
			.trim();
	} catch {
		return "nogit";
	}
}

export default defineConfig(({ command }) => {
	const builtAt = new Date().toISOString();
	const buildId =
		command === "build"
			? `${gitShortSha()}-${builtAt.replace(/\D/g, "").slice(0, 12)}`
			: "dev";

	return {
		resolve: { tsconfigPaths: true },
		define: {
			__APP_BUILD_ID__: JSON.stringify(buildId),
			__APP_BUILT_AT__: JSON.stringify(builtAt),
		},
		optimizeDeps: {
			// Pre-bundling breaks the OPFS worker's import.meta.url path.
			exclude: ["@tanstack/browser-db-sqlite-persistence"],
		},
		plugins: [
			tanstackStart(),
			nitro(),
			tailwindcss(),
			solidPlugin({ ssr: true }),
			serviceWorker(buildId),
		],
	};
});
