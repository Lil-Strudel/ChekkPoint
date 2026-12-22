import { Link, useRouteContext } from "@tanstack/solid-router";
import { Show } from "solid-js";
import { authClient } from "~/auth/client";
import type { Viewer } from "~/auth/session.server";
import { Button, buttonVariants } from "~/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { removeUnownedPunchOutboxes } from "~/field-ops/punch-outbox";

function displayName(viewer: Viewer) {
	const person = viewer.person;
	if (person) return `${person.firstName} ${person.lastName}`.trim();
	return viewer.user.name || viewer.user.email;
}

export default function UserMenu() {
	const context = useRouteContext({ from: "__root__" });
	// A full reload drops in-memory collections and caches so nothing from this
	// session survives for the next person on a shared device.
	const signOut = async () => {
		await authClient.signOut();
		removeUnownedPunchOutboxes();
		const { clearHelloData } = await import("~/db/collections/hello");
		await clearHelloData().catch(() => {});
		window.location.assign("/");
	};

	return (
		<Show
			when={context().viewer}
			fallback={
				<Link
					to="/sign-in"
					class={buttonVariants({ variant: "pill", size: "pill" })}
				>
					Sign in
				</Link>
			}
		>
			{(viewer) => (
				<DropdownMenu>
					<DropdownMenuTrigger as={Button} variant="outline" size="pill">
						{displayName(viewer())}
					</DropdownMenuTrigger>
					<DropdownMenuContent>
						<DropdownMenuLabel class="font-normal text-muted-foreground">
							{viewer().user.email}
						</DropdownMenuLabel>
						<DropdownMenuItem as={Link} to="/orgs">
							Organizations
						</DropdownMenuItem>
						<DropdownMenuItem as={Link} to="/account">
							Account
						</DropdownMenuItem>
						<DropdownMenuSeparator />
						<DropdownMenuItem onSelect={signOut}>Sign out</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			)}
		</Show>
	);
}
