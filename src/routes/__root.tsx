import ebGaramondFont from "@fontsource/eb-garamond/files/eb-garamond-latin-400-normal.woff2?url";
import manropeFont from "@fontsource/manrope/files/manrope-latin-400-normal.woff2?url";
import {
	createRootRoute,
	HeadContent,
	Link,
	Scripts,
	useRouter,
	useRouterState,
} from "@tanstack/solid-router";
import { type JSX, Suspense } from "solid-js";
import { HydrationScript } from "solid-js/web";
import { getViewer } from "../auth/session.functions";
import Footer from "../components/Footer";
import Header from "../components/Header";
import { Button, buttonVariants } from "../components/ui/button";
import { SITE_DESCRIPTION, SITE_NAME } from "../lib/head";
import styleCss from "../styles.css?url";

export const Route = createRootRoute({
	beforeLoad: async ({ location }) => {
		// The field app is cached for offline use, so its document must not carry
		// whoever was signed in when it was cached; it loads its own identity.
		if (isFieldPath(location.pathname)) return { viewer: null };
		return { viewer: await loadViewerOrNullOffline() };
	},
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{ name: "viewport", content: "width=device-width, initial-scale=1" },
			{ title: SITE_NAME },
			{ name: "description", content: SITE_DESCRIPTION },
			{ name: "theme-color", content: "#f4f1ea" },
			{ name: "mobile-web-app-capable", content: "yes" },
			{ name: "apple-mobile-web-app-capable", content: "yes" },
			{ name: "apple-mobile-web-app-title", content: "ChekkPoint" },
			{ name: "apple-mobile-web-app-status-bar-style", content: "default" },
		],
		links: [
			{
				rel: "preload",
				href: ebGaramondFont,
				as: "font",
				type: "font/woff2",
				crossorigin: "anonymous",
			},
			{
				rel: "preload",
				href: manropeFont,
				as: "font",
				type: "font/woff2",
				crossorigin: "anonymous",
			},
			{ rel: "stylesheet", href: styleCss },
			{ rel: "manifest", href: "/manifest.webmanifest" },
			{ rel: "icon", href: "/icons/icon.svg", type: "image/svg+xml" },
			{ rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" },
		],
	}),
	shellComponent: RootComponent,
	errorComponent: RootError,
	notFoundComponent: RootNotFound,
	onCatch: (error) => console.error(error),
});

function isFieldPath(pathname: string) {
	return pathname === "/field" || pathname.startsWith("/field/");
}

async function loadViewerOrNullOffline() {
	try {
		return await getViewer();
	} catch (err) {
		// A failed fetch in the browser means no network: treat it as signed out
		// rather than showing the error page.
		if (typeof window !== "undefined" && err instanceof TypeError) return null;
		throw err;
	}
}

function RootComponent(props: { children: JSX.Element }) {
	const hideChrome = useRouterState({
		select: (state) =>
			state.matches.some((match) => match.staticData.hideChrome),
	});

	return (
		<html lang="en">
			<head>
				<HydrationScript />
			</head>
			<body>
				<HeadContent />
				<Suspense>
					{!hideChrome() && <Header />}
					{props.children}
					{!hideChrome() && <Footer />}
				</Suspense>
				<Scripts />
			</body>
		</html>
	);
}

function RootError() {
	const router = useRouter();

	return (
		<main class="page-wrap pb-24 pt-16">
			<p class="page-label">Error</p>
			<h1 class="page-title">Something went wrong</h1>
			<p class="page-sub">This page didn't load. Try again in a moment.</p>
			<Button variant="outline" onClick={() => router.invalidate()}>
				Try again
			</Button>
		</main>
	);
}

function RootNotFound() {
	return (
		<main class="page-wrap pb-24 pt-16">
			<p class="page-label">Not found</p>
			<h1 class="page-title">Nothing here</h1>
			<p class="page-sub">There's no page at this address.</p>
			<Link to="/" class={buttonVariants({ variant: "outline" })}>
				Home
			</Link>
		</main>
	);
}
