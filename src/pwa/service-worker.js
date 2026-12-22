/// <reference lib="webworker" />
// The build prepends BUILD_ID, PRECACHE (hashed assets and public files) and
// SHELL_DOCUMENTS (the /field pages), see vite-plugins/service-worker.ts.

const CACHE = `chekkpoint-${BUILD_ID}`;
const ASSET_PATHS = new Set(PRECACHE);
const SHELL_PATHS = new Set(SHELL_DOCUMENTS);

self.addEventListener("install", (event) => {
	event.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE);
			await cache.addAll(PRECACHE);
			// The shell documents reference this build's hashed assets, so they are
			// cached together and never refreshed from the network separately.
			await cache.addAll(
				SHELL_DOCUMENTS.map(
					(path) => new Request(path, { credentials: "omit" }),
				),
			);
		})(),
	);
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		(async () => {
			const names = await caches.keys();
			await Promise.all(
				names
					.filter((name) => name.startsWith("chekkpoint-") && name !== CACHE)
					.map((name) => caches.delete(name)),
			);
			await self.clients.claim();
		})(),
	);
});

self.addEventListener("fetch", (event) => {
	const request = event.request;
	if (request.method !== "GET") return;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;

	if (request.mode === "navigate" && SHELL_PATHS.has(url.pathname)) {
		// Cache first: a volunteer on one bar of signal gets the app instantly, and a
		// new version only arrives through an update the volunteer accepts.
		event.respondWith(
			caches
				.match(url.pathname, { cacheName: CACHE })
				.then((cached) => cached ?? fetch(request)),
		);
		return;
	}

	if (ASSET_PATHS.has(url.pathname)) {
		event.respondWith(
			caches
				.match(url.pathname, { cacheName: CACHE })
				.then((cached) => cached ?? fetch(request)),
		);
	}
});

self.addEventListener("message", (event) => {
	const message = event.data;
	if (message?.type === "SKIP_WAITING") {
		self.skipWaiting();
		return;
	}
	if (message?.type === "STATUS") {
		event.waitUntil(
			(async () => {
				const cache = await caches.open(CACHE);
				const keys = await cache.keys();
				event.ports[0]?.postMessage({
					buildId: BUILD_ID,
					cached: keys.length,
					expected: PRECACHE.length + SHELL_DOCUMENTS.length,
				});
			})(),
		);
	}
});
