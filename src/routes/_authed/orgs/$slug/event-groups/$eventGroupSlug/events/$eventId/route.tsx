import {
	createFileRoute,
	getRouteApi,
	Link,
	Outlet,
	useLocation,
	useNavigate,
	useRouter,
} from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import {
	editSubEventFn,
	getSubEventOverview,
	removeSubEventFn,
} from "~/race-control/race-control.functions";

const eventGroupRoute = getRouteApi(
	"/_authed/orgs/$slug/event-groups/$eventGroupSlug",
);

export const Route = createFileRoute(
	"/_authed/orgs/$slug/event-groups/$eventGroupSlug/events/$eventId",
)({
	loader: ({ params }) =>
		getSubEventOverview({
			data: {
				slug: params.slug,
				eventGroupSlug: params.eventGroupSlug,
				eventId: params.eventId,
			},
		}),
	component: SubEventShellLayout,
	notFoundComponent: SubEventNotFound,
});

function SubEventShellLayout() {
	const data = Route.useLoaderData();
	const params = Route.useParams();
	const location = useLocation();

	const event = () => data().event;
	const eventGroup = () => data().eventGroup;
	const custody = () => data().custody;
	const courses = () => eventGroupRoute.useLoaderData()().organizationCourses;
	const router = useRouter();
	const navigate = useNavigate();

	const [editOpen, setEditOpen] = createSignal(false);
	const [name, setName] = createSignal("");
	const [courseId, setCourseId] = createSignal("");
	const [scheduledStart, setScheduledStart] = createSignal("");
	const [lapsRequired, setLapsRequired] = createSignal(1);
	const [saving, setSaving] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);

	const openEdit = () => {
		setName(event().name);
		setCourseId(event().courseId);
		setScheduledStart(event().scheduledStartLocal);
		setLapsRequired(event().lapsRequired);
		setError(null);
		setEditOpen(true);
	};

	const handleSave = async (e: Event) => {
		e.preventDefault();
		setSaving(true);
		setError(null);
		try {
			await editSubEventFn({
				data: {
					eventId: event().id,
					name: name().trim(),
					courseId: courseId(),
					lapsRequired: lapsRequired(),
					scheduledStart: scheduledStart(),
				},
			});
			setEditOpen(false);
			await router.invalidate();
		} catch (err: unknown) {
			setError(err instanceof Error ? err.message : "Failed to save.");
		} finally {
			setSaving(false);
		}
	};

	const handleDelete = async () => {
		if (!confirm(`Delete ${event().name}? This cannot be undone.`)) return;
		try {
			await removeSubEventFn({ data: { eventId: event().id } });
			await navigate({
				to: "/orgs/$slug/event-groups/$eventGroupSlug",
				params: {
					slug: params().slug,
					eventGroupSlug: params().eventGroupSlug,
				},
			});
			await router.invalidate();
		} catch (err: unknown) {
			alert(err instanceof Error ? err.message : "Failed to delete.");
		}
	};

	const basePath = () =>
		`/orgs/${params().slug}/event-groups/${params().eventGroupSlug}/events/${params().eventId}`;

	const isOverviewActive = () => {
		const path = location().pathname;
		return path === basePath() || path === `${basePath()}/`;
	};

	const isCourseActive = () => location().pathname.endsWith("/course");
	const isEntrantsActive = () => location().pathname.endsWith("/entrants");
	const isSarActive = () => location().pathname.endsWith("/sar");
	const isAuditActive = () => location().pathname.endsWith("/audit");

	return (
		<div class="flex flex-col min-h-full w-full bg-background text-foreground">
			{/* Sub-Event Header Strip */}
			<div class="border-b border-border bg-card/15 px-6 py-4">
				<div class="flex flex-wrap items-center justify-between gap-3">
					<div>
						<div class="flex items-center gap-2 text-xs text-muted-foreground mb-1">
							<Link
								to="/orgs/$slug/event-groups/$eventGroupSlug"
								params={{
									slug: params().slug,
									eventGroupSlug: params().eventGroupSlug,
								}}
								class="hover:text-foreground hover:underline font-medium"
							>
								← {eventGroup().name}
							</Link>
							<span>/</span>
							<span class="text-foreground font-semibold">{event().name}</span>
						</div>

						<div class="flex items-center gap-3">
							<h2 class="text-xl font-bold font-serif text-foreground">
								{event().name}
							</h2>
							<Badge
								variant={event().actualStartIso ? "clay" : "forest"}
								class="text-xs"
							>
								{event().actualStartIso ? "Racing Now" : "Pre-Race"}
							</Badge>
						</div>
					</div>

					<div class="flex items-center gap-4 text-xs font-mono tabular-nums text-muted-foreground">
						<div>
							Field:{" "}
							<span class="font-bold text-foreground">{custody().total}</span>
						</div>
						<div>
							Checked In:{" "}
							<span class="font-bold text-forest">{custody().checkedIn}</span>
						</div>
						<div>
							On Course:{" "}
							<span class="font-bold text-primary">{custody().inProgress}</span>
						</div>
						<Show when={data().access.canEditSubEvent}>
							<div class="flex items-center gap-2 font-sans">
								<Button size="sm" variant="outline" onClick={openEdit}>
									Edit
								</Button>
								<Button size="sm" variant="ghost" onClick={handleDelete}>
									Delete
								</Button>
							</div>
						</Show>
					</div>
				</div>

				{/* Contextual 5-Tab Bar */}
				<nav
					aria-label="Sub-Event sections"
					class="mt-4 flex items-center gap-2 border-b border-border/80 pb-0 text-xs font-semibold overflow-x-auto"
				>
					<Link
						to="/orgs/$slug/event-groups/$eventGroupSlug/events/$eventId"
						params={{
							slug: params().slug,
							eventGroupSlug: params().eventGroupSlug,
							eventId: params().eventId,
						}}
						class={`px-3 pb-2.5 transition-colors cursor-pointer ${
							isOverviewActive()
								? "text-foreground border-b-2 border-forest font-bold"
								: "text-muted-foreground hover:text-foreground"
						}`}
					>
						Overview & Gun Start
					</Link>

					<Link
						to="/orgs/$slug/event-groups/$eventGroupSlug/events/$eventId/course"
						params={{
							slug: params().slug,
							eventGroupSlug: params().eventGroupSlug,
							eventId: params().eventId,
						}}
						class={`px-3 pb-2.5 transition-colors cursor-pointer ${
							isCourseActive()
								? "text-foreground border-b-2 border-forest font-bold"
								: "text-muted-foreground hover:text-foreground"
						}`}
					>
						Course & Cutoffs
					</Link>

					<Link
						to="/orgs/$slug/event-groups/$eventGroupSlug/events/$eventId/entrants"
						params={{
							slug: params().slug,
							eventGroupSlug: params().eventGroupSlug,
							eventId: params().eventId,
						}}
						class={`px-3 pb-2.5 transition-colors cursor-pointer ${
							isEntrantsActive()
								? "text-foreground border-b-2 border-forest font-bold"
								: "text-muted-foreground hover:text-foreground"
						}`}
					>
						Entrants & Check-In Desk
					</Link>

					<Link
						to="/orgs/$slug/event-groups/$eventGroupSlug/events/$eventId/sar"
						params={{
							slug: params().slug,
							eventGroupSlug: params().eventGroupSlug,
							eventId: params().eventId,
						}}
						class={`px-3 pb-2.5 transition-colors cursor-pointer ${
							isSarActive()
								? "text-foreground border-b-2 border-forest font-bold"
								: "text-muted-foreground hover:text-foreground"
						}`}
					>
						Live Progress & SAR
					</Link>

					<Link
						to="/orgs/$slug/event-groups/$eventGroupSlug/events/$eventId/audit"
						params={{
							slug: params().slug,
							eventGroupSlug: params().eventGroupSlug,
							eventId: params().eventId,
						}}
						class={`px-3 pb-2.5 transition-colors cursor-pointer ${
							isAuditActive()
								? "text-foreground border-b-2 border-forest font-bold"
								: "text-muted-foreground hover:text-foreground"
						}`}
					>
						Results, Audit & Exports
					</Link>
				</nav>
			</div>

			<div class="flex-1 w-full">
				<Dialog open={editOpen()} onOpenChange={setEditOpen}>
					<DialogContent class="max-w-md">
						<DialogHeader>
							<DialogTitle>Edit Sub-Event</DialogTitle>
							<DialogDescription>
								Times are in {eventGroup().timeZone}. Use Gun Start to record
								the actual start.
							</DialogDescription>
						</DialogHeader>
						<form onSubmit={handleSave} class="space-y-4 py-2">
							<Show when={error()}>
								<div class="rounded-lg bg-destructive/10 p-2 text-xs text-destructive">
									{error()}
								</div>
							</Show>
							<div class="space-y-1">
								<label
									for="edit-sub-event-name"
									class="text-xs font-semibold text-foreground"
								>
									Name
								</label>
								<Input
									id="edit-sub-event-name"
									value={name()}
									onInput={(e) => setName(e.currentTarget.value)}
									required
								/>
							</div>
							<div class="space-y-1">
								<label
									for="edit-sub-event-course"
									class="text-xs font-semibold text-foreground"
								>
									Course
								</label>
								<select
									id="edit-sub-event-course"
									value={courseId()}
									onChange={(e) => setCourseId(e.currentTarget.value)}
									class="w-full rounded-md border border-input bg-surface px-3 py-2 text-sm shadow-xs focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
									required
								>
									<For each={courses()}>
										{(c) => (
											<option value={c.id} selected={c.id === courseId()}>
												{c.name} ({(c.distanceMeters / 1000).toFixed(1)} km)
											</option>
										)}
									</For>
								</select>
							</div>
							<div class="grid grid-cols-2 gap-3">
								<div class="space-y-1">
									<label
										for="edit-sub-event-start"
										class="text-xs font-semibold text-foreground"
									>
										Scheduled Start
									</label>
									<Input
										id="edit-sub-event-start"
										type="datetime-local"
										value={scheduledStart()}
										onInput={(e) => setScheduledStart(e.currentTarget.value)}
										required
									/>
								</div>
								<div class="space-y-1">
									<label
										for="edit-sub-event-laps"
										class="text-xs font-semibold text-foreground"
									>
										Laps Required
									</label>
									<Input
										id="edit-sub-event-laps"
										type="number"
										min="1"
										value={lapsRequired()}
										onInput={(e) =>
											setLapsRequired(parseInt(e.currentTarget.value, 10) || 1)
										}
										required
									/>
								</div>
							</div>
							<DialogFooter>
								<Button
									type="button"
									variant="outline"
									onClick={() => setEditOpen(false)}
									disabled={saving()}
								>
									Cancel
								</Button>
								<Button type="submit" disabled={saving()}>
									{saving() ? "Saving..." : "Save"}
								</Button>
							</DialogFooter>
						</form>
					</DialogContent>
				</Dialog>
				<Outlet />
			</div>
		</div>
	);
}

function SubEventNotFound() {
	return (
		<main class="page-wrap pb-24 pt-16">
			<p class="page-label">Sub-Event Workspace</p>
			<h1 class="page-title">Sub-Event Not Found</h1>
			<p class="page-sub">
				This sub-event distance does not exist or you lack credentials.
			</p>
		</main>
	);
}
