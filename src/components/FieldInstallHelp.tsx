import { For, Match, Show, Switch } from "solid-js";
import { AlertDescription, AlertTitle, Callout } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import {
	canPromptInstall,
	detectPlatform,
	isStandalone,
	isStoragePersisted,
	promptInstall,
	requestPersistentStorage,
} from "~/pwa/pwa";

function ShareIcon() {
	return (
		<svg
			aria-hidden="true"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			class="inline size-4 align-text-bottom"
		>
			<path d="M12 3v12" />
			<path d="m8 7 4-4 4 4" />
			<path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
		</svg>
	);
}

function Steps(props: { steps: string[] }) {
	return (
		<ol class="list-decimal space-y-1 pl-5 text-sm text-foreground">
			<For each={props.steps}>{(step) => <li>{step}</li>}</For>
		</ol>
	);
}

export function FieldInstallHelp() {
	const platform = detectPlatform();

	return (
		<Show when={!isStandalone()}>
			<section class="space-y-3 rounded-lg border border-border bg-surface p-4">
				<h3 class="font-display text-xl font-normal text-foreground">
					Add to your home screen
				</h3>
				<Switch>
					<Match when={canPromptInstall()}>
						<p class="text-sm text-muted-foreground">
							Installs ChekkPoint Field like an app. It opens from your home
							screen, even without signal.
						</p>
						<Button onClick={() => void promptInstall()}>Install app</Button>
					</Match>
					<Match when={platform === "ios"}>
						<div class="space-y-2">
							<p class="text-sm text-foreground">
								In Safari, tap Share <ShareIcon /> at the bottom of the screen
								(top right on iPad).
							</p>
							<Steps
								steps={[
									"Scroll down and tap Add to Home Screen.",
									"Tap Add.",
									"Open ChekkPoint from your home screen from now on.",
								]}
							/>
						</div>
						<Callout variant="warning">
							<AlertTitle>Why this matters on iPhone</AlertTitle>
							<AlertDescription>
								Safari can clear a website's saved data after 7 days without a
								visit. Installed apps keep theirs.
							</AlertDescription>
						</Callout>
					</Match>
					<Match when={platform === "android"}>
						<Steps
							steps={[
								"In Chrome, tap the menu (three dots, top right).",
								"Tap Install app or Add to Home screen.",
								"Open ChekkPoint from your home screen from now on.",
							]}
						/>
					</Match>
					<Match when={platform === "desktop"}>
						<Steps
							steps={[
								"In Chrome or Edge, click the install icon at the right end of the address bar.",
								"Click Install.",
							]}
						/>
					</Match>
				</Switch>
				<Show when={isStoragePersisted() === false}>
					<div class="flex items-center justify-between gap-3 border-t border-border pt-3">
						<p class="text-xs text-muted-foreground">
							Not installing? Ask the browser to keep this app's data.
						</p>
						<Button
							variant="outline"
							size="sm"
							onClick={() => void requestPersistentStorage()}
						>
							Protect storage
						</Button>
					</div>
				</Show>
			</section>
		</Show>
	);
}
