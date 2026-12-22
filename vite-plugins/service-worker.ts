import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import type { Plugin } from "vite";

export const FIELD_SHELL_DOCUMENTS = ["/field", "/field/ready"];

async function listFiles(dir: string): Promise<string[]> {
	const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
	const nested = await Promise.all(
		entries.map((entry) => {
			const path = join(dir, entry.name);
			return entry.isDirectory() ? listFiles(path) : [path];
		}),
	);
	return nested.flat();
}

/**
 * Emits /sw.js into the client build with every client asset and public file
 * listed for precaching. The build id changes on every build, so browsers see a
 * changed worker and offer the update.
 */
export function serviceWorker(buildId: string): Plugin {
	return {
		name: "chekkpoint:service-worker",
		apply: "build",
		applyToEnvironment: (environment) => environment.name === "client",
		async generateBundle(_options, bundle) {
			const publicDir = this.environment.config.publicDir;
			const publicFiles = publicDir
				? (await listFiles(publicDir)).map(
						(file) => `/${relative(publicDir, file).split(sep).join("/")}`,
					)
				: [];
			const precache = [
				...Object.keys(bundle).map((file) => `/${file}`),
				...publicFiles,
			].filter((path) => !path.endsWith(".map"));

			const template = await readFile(
				new URL("../src/pwa/service-worker.js", import.meta.url),
				"utf8",
			);
			const prelude = [
				`const BUILD_ID = ${JSON.stringify(buildId)};`,
				`const PRECACHE = ${JSON.stringify(precache)};`,
				`const SHELL_DOCUMENTS = ${JSON.stringify(FIELD_SHELL_DOCUMENTS)};`,
			].join("\n");

			this.emitFile({
				type: "asset",
				fileName: "sw.js",
				source: `${prelude}\n${template}`,
			});
		},
	};
}
