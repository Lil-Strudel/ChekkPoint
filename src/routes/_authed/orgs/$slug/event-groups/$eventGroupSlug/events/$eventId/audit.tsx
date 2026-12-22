import { createFileRoute } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import type * as z from "zod";
import {
	certifyOfficialResultsFn,
	confirmScoredSplitFn,
	createTimeAllowanceFn,
	deleteScoredSplitFn,
	deleteTimeAllowanceFn,
	editScoredSplitFn,
	establishDropsFn,
	exportResultsFn,
	getForensicWorkstation,
	insertScoredSplitFn,
	reassignRawTimingEventFn,
	rebuildSplitsFn,
} from "~/audit/audit.functions";
import type {
	editScoredSplitInput,
	insertScoredSplitInput,
} from "~/audit/audit.shared";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { NativeSelect } from "~/components/ui/native-select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "~/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";

export const Route = createFileRoute(
	"/_authed/orgs/$slug/event-groups/$eventGroupSlug/events/$eventId/audit",
)({
	loader: ({ params }) =>
		getForensicWorkstation({
			data: {
				slug: params.slug,
				eventGroupSlug: params.eventGroupSlug,
				eventId: params.eventId,
			},
		}),
	component: ForensicAuditPage,
});

type ScoredSplit = Awaited<
	ReturnType<typeof getForensicWorkstation>
>["scoredSplits"][number];
type EditableDataStatus = NonNullable<
	z.infer<typeof editScoredSplitInput>["dataStatus"]
>;
type SubSplitKind = z.infer<typeof insertScoredSplitInput>["subSplitKind"];

function ForensicAuditPage() {
	const initialData = Route.useLoaderData();
	const params = Route.useParams();

	const [data, setData] = createSignal(initialData());
	const [activeTab, setActiveTab] = createSignal<"forensic" | "closeout">(
		"forensic",
	);
	const [selectedEntrantId, setSelectedEntrantId] = createSignal<string>(
		initialData().selectedEntrant?.id ?? "",
	);
	const [inspectorView, setInspectorView] = createSignal<
		"splits" | "raw" | "allowances" | "audit"
	>("splits");

	// Search & Queue Filter
	const [searchQuery, setSearchQuery] = createSignal("");
	const [queueFilter, setQueueFilter] = createSignal<
		| "all"
		| "bad_split"
		| "questionable_split"
		| "flagged_discrepancy"
		| "unaccounted_drop"
	>("all");

	// Modals State
	const [isEditSplitOpen, setIsEditSplitOpen] = createSignal(false);
	const [editingSplit, setEditingSplit] = createSignal<ScoredSplit | null>(
		null,
	);
	const [editElapsedSeconds, setEditElapsedSeconds] = createSignal("");
	const [editDataStatus, setEditDataStatus] =
		createSignal<EditableDataStatus>("valid");
	const [editChangeReason, setEditChangeReason] = createSignal("");

	const [isInsertSplitOpen, setIsInsertSplitOpen] = createSignal(false);
	const [insertCourseSplitId, setInsertCourseSplitId] = createSignal("");
	const [insertSubSplitKind, setInsertSubSplitKind] =
		createSignal<SubSplitKind>("point");
	const [insertElapsedSeconds, setInsertElapsedSeconds] = createSignal("");
	const [insertTimeOfDay, setInsertTimeOfDay] = createSignal("");
	const [insertChangeReason, setInsertChangeReason] = createSignal("");

	const [isGrantAllowanceOpen, setIsGrantAllowanceOpen] = createSignal(false);
	const [allowanceSplitId, setAllowanceSplitId] = createSignal("");
	const [allowanceReason, setAllowanceReason] = createSignal("medical_hold");
	const [allowanceDurationSeconds, setAllowanceDurationSeconds] =
		createSignal("2700");
	const [allowanceNotes, setAllowanceNotes] = createSignal("");

	const [isRebuildOpen, setIsRebuildOpen] = createSignal(false);
	const [rebuildScope, setRebuildScope] = createSignal<"runner" | "event">(
		"runner",
	);
	const [rebuildChangeReason, setRebuildChangeReason] = createSignal("");

	const [actionError, setActionError] = createSignal<string | null>(null);
	const [isSubmitting, setIsSubmitting] = createSignal(false);

	// Refresh workstation data
	const refreshData = async (newSelectedId?: string) => {
		try {
			const res = await getForensicWorkstation({
				data: {
					slug: params().slug,
					eventGroupSlug: params().eventGroupSlug,
					eventId: params().eventId,
					selectedEntrantId: newSelectedId ?? selectedEntrantId(),
				},
			});
			setData(res);
			if (newSelectedId) {
				setSelectedEntrantId(newSelectedId);
			} else if (res.selectedEntrant?.id) {
				setSelectedEntrantId(res.selectedEntrant.id);
			}
		} catch (err) {
			console.error("Failed to refresh workstation data:", err);
		}
	};

	// Select runner
	const handleSelectRunner = async (entrantId: string) => {
		setSelectedEntrantId(entrantId);
		await refreshData(entrantId);
	};

	// Filtered problem queue
	const filteredQueue = () => {
		const q = searchQuery().trim().toLowerCase();
		const k = queueFilter();
		return data().problemQueue.filter((item) => {
			if (k !== "all" && !item.issues.some((i) => i.kind === k)) return false;
			if (q) {
				const hay =
					`${item.bibNumber} ${item.athleteName} ${item.division}`.toLowerCase();
				if (!hay.includes(q)) return false;
			}
			return true;
		});
	};

	// All entrants for bib quick search
	const filteredRoster = () => {
		const q = searchQuery().trim().toLowerCase();
		if (!q) return [];
		return data().roster.filter((r) => {
			const hay = `${r.bibNumber} ${r.displayName} ${r.division}`.toLowerCase();
			return hay.includes(q);
		});
	};

	// --------------------------------------------------------------------------
	// ACTION HANDLERS
	// --------------------------------------------------------------------------

	const handleConfirmSplit = async (splitTimeId: string) => {
		try {
			setIsSubmitting(true);
			await confirmScoredSplitFn({
				data: {
					splitTimeId,
					changeReason: "Verified by timing steward on workstation",
				},
			});
			await refreshData();
		} catch (err) {
			setActionError(
				err instanceof Error ? err.message : "Failed to confirm split",
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	const openEditSplitModal = (split: ScoredSplit) => {
		setEditingSplit(split);
		setEditElapsedSeconds(String(split.elapsedSeconds));
		setEditDataStatus(split.dataStatus);
		setEditChangeReason("");
		setActionError(null);
		setIsEditSplitOpen(true);
	};

	const handleSaveSplitEdit = async () => {
		const split = editingSplit();
		if (!split) return;
		if (!editChangeReason().trim() || editChangeReason().trim().length < 3) {
			setActionError("Change reason must be at least 3 characters");
			return;
		}

		try {
			setIsSubmitting(true);
			await editScoredSplitFn({
				data: {
					splitTimeId: split.id,
					elapsedSeconds: Number(editElapsedSeconds()),
					dataStatus: editDataStatus(),
					changeReason: editChangeReason().trim(),
				},
			});
			setIsEditSplitOpen(false);
			await refreshData();
		} catch (err) {
			setActionError(
				err instanceof Error ? err.message : "Failed to edit split",
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleDeleteSplit = async (splitTimeId: string) => {
		const reason = window.prompt(
			"Mandatory change reason for deleting this split:",
		);
		if (!reason || reason.trim().length < 3) {
			alert("Change reason must be at least 3 characters");
			return;
		}

		try {
			setIsSubmitting(true);
			await deleteScoredSplitFn({
				data: { splitTimeId, changeReason: reason.trim() },
			});
			await refreshData();
		} catch (err) {
			alert(err instanceof Error ? err.message : "Failed to delete split");
		} finally {
			setIsSubmitting(false);
		}
	};

	const openInsertSplitModal = () => {
		setInsertCourseSplitId(data().courseSplits[0]?.id ?? "");
		setInsertSubSplitKind("point");
		setInsertElapsedSeconds("");
		setInsertTimeOfDay(new Date().toISOString());
		setInsertChangeReason("");
		setActionError(null);
		setIsInsertSplitOpen(true);
	};

	const handleSaveInsertSplit = async () => {
		const entrant = data().selectedEntrant;
		if (!entrant) return;
		if (
			!insertChangeReason().trim() ||
			insertChangeReason().trim().length < 3
		) {
			setActionError("Change reason must be at least 3 characters");
			return;
		}

		try {
			setIsSubmitting(true);
			await insertScoredSplitFn({
				data: {
					entrantId: entrant.id,
					courseSplitId: insertCourseSplitId(),
					lap: 1,
					subSplitKind: insertSubSplitKind(),
					absoluteTimeUtc: insertTimeOfDay() || new Date().toISOString(),
					elapsedSeconds: Number(insertElapsedSeconds()) || 0,
					changeReason: insertChangeReason().trim(),
				},
			});
			setIsInsertSplitOpen(false);
			await refreshData();
		} catch (err) {
			setActionError(
				err instanceof Error ? err.message : "Failed to insert split",
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	const handlePromoteRawEvent = async (rawEventId: string) => {
		const reason = window.prompt(
			"Mandatory change reason for promoting raw event to matched:",
			"Alternate timing mat pulse verified",
		);
		if (!reason || reason.trim().length < 3) {
			alert("Change reason must be at least 3 characters");
			return;
		}

		try {
			setIsSubmitting(true);
			await reassignRawTimingEventFn({
				data: {
					eventId: params().eventId,
					rawEventId,
					promoteToMatched: true,
					changeReason: reason.trim(),
				},
			});
			await refreshData();
		} catch (err) {
			alert(err instanceof Error ? err.message : "Failed to promote raw event");
		} finally {
			setIsSubmitting(false);
		}
	};

	const openGrantAllowanceModal = () => {
		setAllowanceSplitId(data().courseSplits[0]?.id ?? "");
		setAllowanceReason("medical_hold");
		setAllowanceDurationSeconds("2700");
		setAllowanceNotes("");
		setActionError(null);
		setIsGrantAllowanceOpen(true);
	};

	const handleSaveGrantAllowance = async () => {
		const entrant = data().selectedEntrant;
		if (!entrant) return;
		const dur = Number(allowanceDurationSeconds());
		if (dur <= 0) {
			setActionError("Duration must be greater than zero");
			return;
		}

		try {
			setIsSubmitting(true);
			const now = new Date();
			const start = new Date(now.getTime() - dur * 1000);

			await createTimeAllowanceFn({
				data: {
					entrantId: entrant.id,
					splitId: allowanceSplitId(),
					startTime: start.toISOString(),
					endTime: now.toISOString(),
					durationSeconds: dur,
					reason: allowanceReason(),
					notes: allowanceNotes() || undefined,
				},
			});
			setIsGrantAllowanceOpen(false);
			await refreshData();
		} catch (err) {
			setActionError(
				err instanceof Error ? err.message : "Failed to grant time allowance",
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleDeleteAllowance = async (allowanceId: string) => {
		if (!confirm("Are you sure you want to revoke this time allowance?"))
			return;
		try {
			setIsSubmitting(true);
			await deleteTimeAllowanceFn({ data: { allowanceId } });
			await refreshData();
		} catch (err) {
			alert(
				err instanceof Error ? err.message : "Failed to revoke time allowance",
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	const openRebuildModal = (scope: "runner" | "event") => {
		setRebuildScope(scope);
		setRebuildChangeReason("");
		setActionError(null);
		setIsRebuildOpen(true);
	};

	const handleExecuteRebuild = async () => {
		if (
			!rebuildChangeReason().trim() ||
			rebuildChangeReason().trim().length < 3
		) {
			setActionError("Change reason must be at least 3 characters");
			return;
		}

		try {
			setIsSubmitting(true);
			const scope = rebuildScope();
			const entrantId =
				scope === "runner" ? data().selectedEntrant?.id : undefined;

			await rebuildSplitsFn({
				data: {
					eventId: params().eventId,
					entrantId,
					changeReason: rebuildChangeReason().trim(),
				},
			});
			setIsRebuildOpen(false);
			await refreshData();
			alert(
				"Splits successfully re-evaluated and projected from raw timing stream.",
			);
		} catch (err) {
			setActionError(
				err instanceof Error ? err.message : "Failed to rebuild splits",
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	// Post-race closeout sweeps & certification
	const handleEstablishDrops = async () => {
		if (
			!confirm(
				"Sweep remaining in-progress and unaccounted retired entrants to DNF status?",
			)
		) {
			return;
		}

		try {
			setIsSubmitting(true);
			const res = await establishDropsFn({
				data: { eventId: params().eventId, defaultStatus: "dnf" },
			});
			await refreshData();
			alert(`Successfully swept ${res.sweptCount} entrant(s) to DNF.`);
		} catch (err) {
			alert(err instanceof Error ? err.message : "Failed to establish drops");
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleCertifyResults = async () => {
		if (
			!confirm(
				"Certify official results? This will lock all splits to confirmed, append race history, and update career intelligence rollups.",
			)
		) {
			return;
		}

		try {
			setIsSubmitting(true);
			await certifyOfficialResultsFn({
				data: { eventId: params().eventId },
			});
			await refreshData();
			alert("Official results certified! Race standings are locked.");
		} catch (err) {
			alert(err instanceof Error ? err.message : "Failed to certify results");
		} finally {
			setIsSubmitting(false);
		}
	};

	// CSV Export trigger
	const handleExport = async (format: "ultrasignup" | "itra" | "standard") => {
		try {
			setIsSubmitting(true);
			const res = await exportResultsFn({
				data: { eventId: params().eventId, format },
			});

			const blob = new Blob([res.csv], { type: "text/csv;charset=utf-8;" });
			const url = URL.createObjectURL(blob);
			const link = document.createElement("a");
			link.setAttribute("href", url);
			link.setAttribute("download", res.filename);
			document.body.appendChild(link);
			link.click();
			document.body.removeChild(link);
		} catch (err) {
			alert(
				err instanceof Error ? err.message : "Failed to generate CSV export",
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	return (
		<div class="flex flex-col gap-6 p-6">
			{/* Top Bar with Mode Switcher */}
			<div class="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
				<div class="flex items-center gap-2">
					<ToggleGroup
						value={activeTab()}
						onChange={(v) => {
							if (v === "forensic" || v === "closeout") setActiveTab(v);
						}}
						variant="outline"
						size="sm"
					>
						<ToggleGroupItem value="forensic" class="font-semibold">
							🔍 Split-Pane Forensic Workstation
						</ToggleGroupItem>
						<ToggleGroupItem value="closeout" class="font-semibold">
							📋 Post-Race Closeout & Official Exports
						</ToggleGroupItem>
					</ToggleGroup>
				</div>

				<div class="flex items-center gap-3 text-xs tabular-nums">
					<div class="flex items-center gap-1.5">
						<span class="text-muted-foreground">Problem Efforts:</span>
						<Badge
							variant={data().problemQueue.length > 0 ? "clay" : "forest"}
							class="text-2xs"
						>
							{data().problemQueue.length}
						</Badge>
					</div>

					<div class="flex items-center gap-1.5">
						<span class="text-muted-foreground">Ready to Certify:</span>
						<Badge
							variant={data().readiness.readyToCertify ? "forest" : "outline"}
							class="text-2xs"
						>
							{data().readiness.readyToCertify ? "YES" : "NO"}
						</Badge>
					</div>
				</div>
			</div>

			{/* ================================================================= */}
			{/* MODE 1: SPLIT-PANE FORENSIC WORKSTATION                           */}
			{/* ================================================================= */}
			<Show when={activeTab() === "forensic"}>
				<div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
					{/* Left Pane: Problem Efforts & Discrepancies Queue */}
					<div class="lg:col-span-4 flex flex-col gap-4">
						<Card class="p-4 flex flex-col gap-3">
							<div class="flex items-center justify-between">
								<h3 class="text-sm font-bold text-foreground">
									Problem Efforts & Queue
								</h3>
								<span class="text-xs tabular-nums text-muted-foreground">
									{filteredQueue().length} of {data().problemQueue.length}
								</span>
							</div>

							<Input
								type="search"
								placeholder="Search bib # or name..."
								value={searchQuery()}
								onInput={(e) => setSearchQuery(e.currentTarget.value)}
								class="text-xs h-8"
							/>

							{/* Queue Filter Badges */}
							<div class="flex flex-wrap gap-1.5 text-2xs">
								<ToggleGroup
									class="flex-wrap gap-1.5"
									value={queueFilter()}
									onChange={(v) => {
										if (
											v === "all" ||
											v === "bad_split" ||
											v === "questionable_split" ||
											v === "flagged_discrepancy" ||
											v === "unaccounted_drop"
										)
											setQueueFilter(v);
									}}
									variant="outline"
									size="xs"
								>
									<ToggleGroupItem value="all" class="font-medium">
										All ({data().problemQueue.length})
									</ToggleGroupItem>
									<ToggleGroupItem
										value="bad_split"
										tone="destructive"
										class="font-medium"
									>
										Bad ({data().readiness.badSplitsCount})
									</ToggleGroupItem>
									<ToggleGroupItem
										value="questionable_split"
										tone="clay"
										class="font-medium"
									>
										Questionable ({data().readiness.questionableSplitsCount})
									</ToggleGroupItem>
									<ToggleGroupItem
										value="flagged_discrepancy"
										tone="deep"
										class="font-medium"
									>
										Discrepancy
									</ToggleGroupItem>
									<ToggleGroupItem
										value="unaccounted_drop"
										tone="ink"
										class="font-medium"
									>
										Unaccounted ({data().readiness.unaccountedRetiredCount})
									</ToggleGroupItem>
								</ToggleGroup>
							</div>

							{/* Search Roster Dropdown if Searching */}
							<Show when={searchQuery().trim() && filteredRoster().length > 0}>
								<div class="border border-border rounded-lg p-2 bg-muted/40 max-h-36 overflow-y-auto">
									<div class="text-2xs font-semibold text-muted-foreground mb-1 uppercase tracking-wider">
										Quick Inspect Any Competitor:
									</div>
									<For each={filteredRoster()}>
										{(r) => (
											<button
												type="button"
												onClick={() => handleSelectRunner(r.id)}
												class="w-full text-left px-2 py-1 text-xs rounded hover:bg-forest/10 flex items-center justify-between"
											>
												<span class="font-bold tabular-nums">
													#{r.bibNumber} {r.displayName}
												</span>
												<Badge variant="outline" class="text-2xs">
													{r.status}
												</Badge>
											</button>
										)}
									</For>
								</div>
							</Show>

							{/* Problem Efforts List */}
							<div class="flex flex-col gap-2 max-h-[620px] overflow-y-auto pr-1">
								<Show
									when={filteredQueue().length > 0}
									fallback={
										<div class="p-6 text-center text-xs text-muted-foreground">
											No problem efforts matching the selected filter.
										</div>
									}
								>
									<For each={filteredQueue()}>
										{(item) => {
											const isSelected = item.entrantId === selectedEntrantId();
											return (
												<button
													type="button"
													onClick={() => handleSelectRunner(item.entrantId)}
													class={`w-full text-left p-3 rounded-lg border text-xs cursor-pointer ${
														isSelected
															? "border-forest bg-forest/10 ring-1 ring-forest"
															: "border-border bg-card/40 hover:bg-card hover:border-foreground/40"
													}`}
												>
													<div class="flex items-center justify-between mb-1.5">
														<div class="flex items-center gap-1.5 font-bold">
															<span class="text-forest tabular-nums">
																#{item.bibNumber}
															</span>
															<span class="text-foreground truncate max-w-[140px]">
																{item.athleteName}
															</span>
														</div>
														<Badge variant="outline" class="text-2xs">
															{item.status}
														</Badge>
													</div>

													<div class="flex flex-wrap gap-1 mb-2">
														<For each={item.issues}>
															{(iss) => (
																<Badge
																	variant={
																		iss.kind === "bad_split"
																			? "clay"
																			: iss.kind === "questionable_split"
																				? "clay"
																				: "outline"
																	}
																	class="text-2xs py-0 px-1"
																>
																	{iss.label}
																</Badge>
															)}
														</For>
													</div>

													<div class="flex items-center justify-between text-2xs text-muted-foreground tabular-nums">
														<span>{item.lastSplitName}</span>
														<span>{item.lastElapsedFormatted}</span>
													</div>
												</button>
											);
										}}
									</For>
								</Show>
							</div>
						</Card>
					</div>

					{/* Right Pane: Selected Runner Split Timeline & Raw Event Inspector */}
					<div class="lg:col-span-8 flex flex-col gap-4">
						<Show
							when={data().selectedEntrant}
							fallback={
								<Card class="p-12 text-center text-muted-foreground">
									Select a competitor from the queue on the left to inspect
									splits and raw timing telemetry.
								</Card>
							}
						>
							{(entrant) => (
								<>
									{/* Competitor Hero Bar */}
									<Card class="p-4 flex flex-wrap items-center justify-between gap-4 bg-card/60">
										<div>
											<div class="flex items-center gap-2 mb-1">
												<span class="text-xl font-bold text-forest tabular-nums">
													#{entrant().bibNumber}
												</span>
												<h2 class="text-lg font-bold text-foreground">
													{entrant().displayName}
												</h2>
												<Badge variant="outline" class="text-xs">
													{entrant().division}
												</Badge>
												<Badge variant="clay" class="text-xs">
													{entrant().status}
												</Badge>
											</div>
											<div class="text-xs text-muted-foreground tabular-nums">
												Start Time:{" "}
												{entrant().actualStartTime ?? "Scheduled Gun Start"}
											</div>
										</div>

										<div class="flex flex-wrap items-center gap-2">
											<Button
												size="sm"
												variant="outline"
												onClick={openInsertSplitModal}
												class="text-xs"
											>
												+ Insert Split
											</Button>
											<Button
												size="sm"
												variant="outline"
												onClick={openGrantAllowanceModal}
												class="text-xs"
											>
												+ Time Allowance
											</Button>
											<Button
												size="sm"
												variant="default"
												onClick={() => openRebuildModal("runner")}
												class="text-xs font-semibold"
											>
												⚡ Rebuild Splits
											</Button>
										</div>
									</Card>

									{/* Inspector Sub-Tabs */}
									<div class="flex items-center gap-2 border-b border-border pb-1 text-xs font-semibold">
										<ToggleGroup
											value={inspectorView()}
											onChange={(v) => {
												if (
													v === "splits" ||
													v === "raw" ||
													v === "allowances" ||
													v === "audit"
												)
													setInspectorView(v);
											}}
											variant="outline"
										>
											<ToggleGroupItem value="splits">
												Course Splits ({data().scoredSplits.length})
											</ToggleGroupItem>
											<ToggleGroupItem value="raw">
												Raw Timing Pulses ({data().rawTimingEvents.length})
											</ToggleGroupItem>
											<ToggleGroupItem value="allowances">
												Time Allowances ({data().timeAllowances.length})
											</ToggleGroupItem>
											<ToggleGroupItem value="audit">
												Audit Ledger ({data().auditLog.length})
											</ToggleGroupItem>
										</ToggleGroup>
									</div>

									{/* SUB-VIEW 1: COURSE SPLITS */}
									<Show when={inspectorView() === "splits"}>
										<Card class="overflow-x-auto">
											<Table>
												<TableHeader>
													<TableRow>
														<TableHead class="w-12">Seq</TableHead>
														<TableHead>Station / Split</TableHead>
														<TableHead>Time of Day</TableHead>
														<TableHead>Elapsed</TableHead>
														<TableHead>Pace</TableHead>
														<TableHead>Dwell</TableHead>
														<TableHead>Status</TableHead>
														<TableHead class="text-right">Actions</TableHead>
													</TableRow>
												</TableHeader>
												<TableBody>
													<For each={data().scoredSplits}>
														{(sp) => (
															<TableRow>
																<TableCell class="tabular-nums text-muted-foreground">
																	{sp.sequenceOrder}
																</TableCell>
																<TableCell class="font-bold text-foreground">
																	<div>{sp.splitName}</div>
																	<div class="text-2xs text-muted-foreground tabular-nums">
																		{sp.subSplitKind.toUpperCase()} · Lap{" "}
																		{sp.lap}
																	</div>
																</TableCell>
																<TableCell class="tabular-nums text-xs">
																	{sp.timeOfDayFormatted}
																</TableCell>
																<TableCell class="font-bold tabular-nums">
																	{sp.elapsedFormatted}
																</TableCell>
																<TableCell class="tabular-nums text-xs">
																	{sp.paceFormatted}
																</TableCell>
																<TableCell class="tabular-nums text-xs">
																	{sp.dwellFormatted}
																</TableCell>
																<TableCell>
																	<Badge
																		variant={
																			sp.dataStatus === "confirmed"
																				? "forest"
																				: sp.dataStatus === "bad"
																					? "clay"
																					: sp.dataStatus === "questionable"
																						? "clay"
																						: "outline"
																		}
																		class="text-2xs"
																	>
																		{sp.dataStatus}
																	</Badge>
																</TableCell>
																<TableCell class="text-right">
																	<div class="flex items-center justify-end gap-1.5">
																		<Show when={sp.dataStatus !== "confirmed"}>
																			<Button
																				size="xs"
																				variant="default"
																				onClick={() =>
																					handleConfirmSplit(sp.id)
																				}
																			>
																				Confirm
																			</Button>
																		</Show>
																		<Button
																			size="xs"
																			variant="outline"
																			onClick={() => openEditSplitModal(sp)}
																		>
																			Edit
																		</Button>
																		<Button
																			size="xs"
																			variant="destructive"
																			onClick={() => handleDeleteSplit(sp.id)}
																		>
																			Delete
																		</Button>
																	</div>
																</TableCell>
															</TableRow>
														)}
													</For>
												</TableBody>
											</Table>
										</Card>
									</Show>

									{/* SUB-VIEW 2: RAW TIMING PULSES */}
									<Show when={inspectorView() === "raw"}>
										<Card class="overflow-x-auto">
											<Table>
												<TableHeader>
													<TableRow>
														<TableHead>Point Code</TableHead>
														<TableHead>Kind</TableHead>
														<TableHead>Recorded UTC</TableHead>
														<TableHead>Source / Device</TableHead>
														<TableHead>Status</TableHead>
														<TableHead>Audit Note</TableHead>
														<TableHead class="text-right">Action</TableHead>
													</TableRow>
												</TableHeader>
												<TableBody>
													<For each={data().rawTimingEvents}>
														{(raw) => (
															<TableRow>
																<TableCell class="font-bold text-forest tabular-nums">
																	{raw.timingPointCode}
																</TableCell>
																<TableCell class="uppercase text-xs tabular-nums">
																	{raw.subSplitKind}
																</TableCell>
																<TableCell class="tabular-nums text-xs">
																	{raw.recordedTimeUtc
																		.replace("T", " ")
																		.substring(0, 19)}
																</TableCell>
																<TableCell class="text-xs text-muted-foreground">
																	{raw.source} ({raw.sourceDeviceId || "direct"}
																	)
																</TableCell>
																<TableCell>
																	<Badge
																		variant={
																			raw.status === "matched"
																				? "forest"
																				: raw.status === "flagged_discrepancy"
																					? "clay"
																					: "outline"
																		}
																		class="text-2xs"
																	>
																		{raw.status}
																	</Badge>
																</TableCell>
																<TableCell class="text-xs text-muted-foreground truncate max-w-[150px]">
																	{raw.auditNote || "—"}
																</TableCell>
																<TableCell class="text-right">
																	<Show when={raw.status !== "matched"}>
																		<Button
																			size="xs"
																			variant="outline"
																			onClick={() =>
																				handlePromoteRawEvent(raw.id)
																			}
																		>
																			Promote to Matched
																		</Button>
																	</Show>
																</TableCell>
															</TableRow>
														)}
													</For>
												</TableBody>
											</Table>
										</Card>
									</Show>

									{/* SUB-VIEW 3: TIME ALLOWANCES */}
									<Show when={inspectorView() === "allowances"}>
										<Card class="overflow-x-auto">
											<Table>
												<TableHeader>
													<TableRow>
														<TableHead>Checkpoint</TableHead>
														<TableHead>Reason</TableHead>
														<TableHead>Duration</TableHead>
														<TableHead>Authorized By</TableHead>
														<TableHead>Notes</TableHead>
														<TableHead class="text-right">Action</TableHead>
													</TableRow>
												</TableHeader>
												<TableBody>
													<For each={data().timeAllowances}>
														{(al) => (
															<TableRow>
																<TableCell class="font-bold">
																	{al.splitName}
																</TableCell>
																<TableCell>
																	<Badge variant="outline" class="text-xs">
																		{al.reason}
																	</Badge>
																</TableCell>
																<TableCell class="font-bold tabular-nums text-forest">
																	+{Math.floor(al.durationSeconds / 60)}m{" "}
																	{al.durationSeconds % 60}s
																</TableCell>
																<TableCell class="text-xs">
																	{al.authorizedByName}
																</TableCell>
																<TableCell class="text-xs text-muted-foreground">
																	{al.notes || "—"}
																</TableCell>
																<TableCell class="text-right">
																	<Button
																		size="xs"
																		variant="destructive"
																		onClick={() => handleDeleteAllowance(al.id)}
																	>
																		Revoke
																	</Button>
																</TableCell>
															</TableRow>
														)}
													</For>
												</TableBody>
											</Table>
										</Card>
									</Show>

									{/* SUB-VIEW 4: AUDIT LEDGER */}
									<Show when={inspectorView() === "audit"}>
										<Card class="overflow-x-auto">
											<Table>
												<TableHeader>
													<TableRow>
														<TableHead>Action</TableHead>
														<TableHead>Changed By</TableHead>
														<TableHead>Reason</TableHead>
														<TableHead class="text-right">Timestamp</TableHead>
													</TableRow>
												</TableHeader>
												<TableBody>
													<For each={data().auditLog}>
														{(au) => (
															<TableRow>
																<TableCell>
																	<Badge
																		variant={
																			au.action === "CONFIRMED"
																				? "forest"
																				: au.action === "REBUILT"
																					? "clay"
																					: "outline"
																		}
																		class="text-2xs tabular-nums"
																	>
																		{au.action}
																	</Badge>
																</TableCell>
																<TableCell class="font-medium text-xs">
																	{au.changedByName}
																</TableCell>
																<TableCell class="text-xs text-foreground font-semibold">
																	{au.changeReason}
																</TableCell>
																<TableCell class="text-right tabular-nums text-xs text-muted-foreground">
																	{au.createdAt
																		.replace("T", " ")
																		.substring(0, 19)}
																</TableCell>
															</TableRow>
														)}
													</For>
												</TableBody>
											</Table>
										</Card>
									</Show>
								</>
							)}
						</Show>
					</div>
				</div>
			</Show>

			{/* ================================================================= */}
			{/* MODE 2: POST-RACE CLOSEOUT & OFFICIAL EXPORTS                     */}
			{/* ================================================================= */}
			<Show when={activeTab() === "closeout"}>
				<div class="grid grid-cols-1 md:grid-cols-3 gap-6">
					{/* Card 1: Readiness Checklist */}
					<Card class="p-6 flex flex-col gap-4 border-forest/30">
						<h3 class="text-base font-bold text-foreground">
							1. Closeout Readiness Checklist
						</h3>
						<p class="text-xs text-muted-foreground">
							Verifies all competitors are safely off the course and split
							anomalies are resolved before certification.
						</p>

						<div class="flex flex-col gap-2.5 text-xs tabular-nums">
							<div class="flex items-center justify-between p-2 rounded bg-muted/40">
								<span>In-Progress on Course:</span>
								<Badge
									variant={
										data().readiness.inProgressCount === 0 ? "forest" : "clay"
									}
								>
									{data().readiness.inProgressCount}
								</Badge>
							</div>

							<div class="flex items-center justify-between p-2 rounded bg-muted/40">
								<span>Bad / Questionable Splits:</span>
								<Badge
									variant={
										data().readiness.problemSplitsCount === 0
											? "forest"
											: "clay"
									}
								>
									{data().readiness.problemSplitsCount}
								</Badge>
							</div>

							<div class="flex items-center justify-between p-2 rounded bg-muted/40">
								<span>Unaccounted Retired Entrants:</span>
								<Badge
									variant={
										data().readiness.unaccountedRetiredCount === 0
											? "forest"
											: "clay"
									}
								>
									{data().readiness.unaccountedRetiredCount}
								</Badge>
							</div>

							<div class="flex items-center justify-between p-2 rounded bg-muted/40">
								<span>Official Finishers:</span>
								<span class="font-bold text-foreground">
									{data().readiness.finishersCount}
								</span>
							</div>

							<div class="flex items-center justify-between p-2 rounded bg-muted/40">
								<span>Total DNF Drops:</span>
								<span class="font-bold text-foreground">
									{data().readiness.dnfCount}
								</span>
							</div>
						</div>
					</Card>

					{/* Card 2: 1-Click Operations */}
					<Card class="p-6 flex flex-col gap-4 border-forest/30">
						<h3 class="text-base font-bold text-foreground">
							2. Sweep Drops & Certification
						</h3>
						<p class="text-xs text-muted-foreground">
							Sweep remaining active runners to DNF status and seal official
							results into athlete career histories.
						</p>

						<div class="flex flex-col gap-3 mt-auto">
							<Button
								variant="outline"
								onClick={handleEstablishDrops}
								disabled={isSubmitting()}
								class="text-xs font-semibold w-full"
							>
								Sweep In-Progress & Retired to DNF
							</Button>

							<Button
								variant="default"
								onClick={handleCertifyResults}
								disabled={isSubmitting() || !data().readiness.readyToCertify}
								class="text-xs font-semibold w-full"
							>
								Certify Official Results
							</Button>

							<Button
								variant="outline"
								onClick={() => openRebuildModal("event")}
								disabled={isSubmitting()}
								class="text-xs font-semibold w-full"
							>
								⚡ Rebuild Entire Sub-Event Splits
							</Button>
						</div>
					</Card>

					{/* Card 3: Multi-Format CSV Exports */}
					<Card class="p-6 flex flex-col gap-4 border-forest/30">
						<h3 class="text-base font-bold text-foreground">
							3. Multi-Format RFC 4180 Exports
						</h3>
						<p class="text-xs text-muted-foreground">
							Download compliant official results packages ready for federation
							submission and publishing.
						</p>

						<div class="flex flex-col gap-3 mt-auto">
							<Button
								variant="outline"
								onClick={() => handleExport("ultrasignup")}
								disabled={isSubmitting()}
								class="text-xs font-semibold w-full flex items-center justify-between"
							>
								<span>UltraSignup CSV</span>
								<span class="text-muted-foreground">↓</span>
							</Button>

							<Button
								variant="outline"
								onClick={() => handleExport("itra")}
								disabled={isSubmitting()}
								class="text-xs font-semibold w-full flex items-center justify-between"
							>
								<span>ITRA / UTMB CSV</span>
								<span class="text-muted-foreground">↓</span>
							</Button>

							<Button
								variant="outline"
								onClick={() => handleExport("standard")}
								disabled={isSubmitting()}
								class="text-xs font-semibold w-full flex items-center justify-between"
							>
								<span>Standard ChekkPoint CSV</span>
								<span class="text-muted-foreground">↓</span>
							</Button>
						</div>
					</Card>
				</div>
			</Show>

			{/* ================================================================= */}
			{/* MODALS & DIALOGS                                                  */}
			{/* ================================================================= */}

			{/* 1. Edit Scored Split Modal */}
			<Dialog open={isEditSplitOpen()} onOpenChange={setIsEditSplitOpen}>
				<DialogContent class="sm:max-w-md">
					<DialogHeader>
						<DialogTitle>Edit Scored Split</DialogTitle>
						<DialogDescription>
							Modify split duration or verification status. A mandatory change
							reason will be written to the immutable audit ledger.
						</DialogDescription>
					</DialogHeader>

					<div class="flex flex-col gap-3 py-2 text-xs">
						<Show when={actionError()}>
							<div class="p-2 rounded bg-clay/20 text-clay font-medium text-xs">
								{actionError()}
							</div>
						</Show>

						<div class="flex flex-col gap-1">
							<Label for="audit-elapsed-seconds-2">Elapsed Seconds</Label>
							<Input
								id="audit-elapsed-seconds-2"
								type="number"
								value={editElapsedSeconds()}
								onInput={(e) => setEditElapsedSeconds(e.currentTarget.value)}
								class="text-xs tabular-nums"
							/>
						</div>

						<div class="flex flex-col gap-1">
							<Label for="audit-data-status">Data Status</Label>
							<NativeSelect
								id="audit-data-status"
								value={editDataStatus()}
								onChange={(e) =>
									setEditDataStatus(e.currentTarget.value as EditableDataStatus)
								}
							>
								<option value="valid">Valid</option>
								<option value="confirmed">Confirmed</option>
								<option value="questionable">Questionable</option>
								<option value="bad">Bad</option>
								<option value="provisional">Provisional</option>
							</NativeSelect>
						</div>

						<div class="flex flex-col gap-1">
							<Label for="audit-mandatory-change-reason-2">
								Mandatory Change Reason *
							</Label>
							<Input
								id="audit-mandatory-change-reason-2"
								type="text"
								placeholder="e.g. Verified with backup chute log"
								value={editChangeReason()}
								onInput={(e) => setEditChangeReason(e.currentTarget.value)}
								class="text-xs"
							/>
						</div>
					</div>

					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => setIsEditSplitOpen(false)}
							class="text-xs"
						>
							Cancel
						</Button>
						<Button
							variant="default"
							onClick={handleSaveSplitEdit}
							disabled={isSubmitting()}
							class="text-xs font-semibold"
						>
							Save & Audit
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* 2. Insert Manual Split Modal */}
			<Dialog open={isInsertSplitOpen()} onOpenChange={setIsInsertSplitOpen}>
				<DialogContent class="sm:max-w-md">
					<DialogHeader>
						<DialogTitle>Insert Manual Split</DialogTitle>
						<DialogDescription>
							Manually insert a recorded checkpoint split for this competitor.
						</DialogDescription>
					</DialogHeader>

					<div class="flex flex-col gap-3 py-2 text-xs">
						<Show when={actionError()}>
							<div class="p-2 rounded bg-clay/20 text-clay font-medium text-xs">
								{actionError()}
							</div>
						</Show>

						<div class="flex flex-col gap-1">
							<Label for="audit-course-checkpoint">Course Checkpoint</Label>
							<NativeSelect
								id="audit-course-checkpoint"
								value={insertCourseSplitId()}
								onChange={(e) => setInsertCourseSplitId(e.currentTarget.value)}
							>
								<For each={data().courseSplits}>
									{(cs) => <option value={cs.id}>{cs.name}</option>}
								</For>
							</NativeSelect>
						</div>

						<div class="flex flex-col gap-1">
							<Label for="audit-sub-split-kind">Sub Split Kind</Label>
							<NativeSelect
								id="audit-sub-split-kind"
								value={insertSubSplitKind()}
								onChange={(e) =>
									setInsertSubSplitKind(e.currentTarget.value as SubSplitKind)
								}
							>
								<option value="point">POINT</option>
								<option value="in">IN (Arrival)</option>
								<option value="out">OUT (Departure)</option>
							</NativeSelect>
						</div>

						<div class="flex flex-col gap-1">
							<Label for="audit-elapsed-seconds">Elapsed Seconds</Label>
							<Input
								id="audit-elapsed-seconds"
								type="number"
								placeholder="e.g. 5400"
								value={insertElapsedSeconds()}
								onInput={(e) => setInsertElapsedSeconds(e.currentTarget.value)}
								class="text-xs tabular-nums"
							/>
						</div>

						<div class="flex flex-col gap-1">
							<Label for="audit-mandatory-change-reason">
								Mandatory Change Reason *
							</Label>
							<Input
								id="audit-mandatory-change-reason"
								type="text"
								placeholder="e.g. Transcribed from paper volunteer chute sheet"
								value={insertChangeReason()}
								onInput={(e) => setInsertChangeReason(e.currentTarget.value)}
								class="text-xs"
							/>
						</div>
					</div>

					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => setIsInsertSplitOpen(false)}
							class="text-xs"
						>
							Cancel
						</Button>
						<Button
							variant="default"
							onClick={handleSaveInsertSplit}
							disabled={isSubmitting()}
							class="text-xs font-semibold"
						>
							Insert Split
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* 3. Grant Time Allowance Modal */}
			<Dialog
				open={isGrantAllowanceOpen()}
				onOpenChange={setIsGrantAllowanceOpen}
			>
				<DialogContent class="sm:max-w-md">
					<DialogHeader>
						<DialogTitle>Grant Time Allowance</DialogTitle>
						<DialogDescription>
							Credit net elapsed time and extend aid station cutoffs for
							authorized holds.
						</DialogDescription>
					</DialogHeader>

					<div class="flex flex-col gap-3 py-2 text-xs">
						<Show when={actionError()}>
							<div class="p-2 rounded bg-clay/20 text-clay font-medium text-xs">
								{actionError()}
							</div>
						</Show>

						<div class="flex flex-col gap-1">
							<Label for="audit-checkpoint-station">Checkpoint Station</Label>
							<NativeSelect
								id="audit-checkpoint-station"
								value={allowanceSplitId()}
								onChange={(e) => setAllowanceSplitId(e.currentTarget.value)}
							>
								<For each={data().courseSplits}>
									{(cs) => <option value={cs.id}>{cs.name}</option>}
								</For>
							</NativeSelect>
						</div>

						<div class="flex flex-col gap-1">
							<Label for="audit-hold-reason">Hold Reason</Label>
							<NativeSelect
								id="audit-hold-reason"
								value={allowanceReason()}
								onChange={(e) => setAllowanceReason(e.currentTarget.value)}
							>
								<option value="medical_hold">Medical Evaluation Hold</option>
								<option value="hazard_hold">
									Severe Weather / Trail Hazard Hold
								</option>
								<option value="gear_check">
									Mandatory Gear Inspection Hold
								</option>
							</NativeSelect>
						</div>

						<div class="flex flex-col gap-1">
							<Label for="audit-duration">Duration (Seconds)</Label>
							<Input
								id="audit-duration"
								type="number"
								value={allowanceDurationSeconds()}
								onInput={(e) =>
									setAllowanceDurationSeconds(e.currentTarget.value)
								}
								class="text-xs tabular-nums"
							/>
						</div>

						<div class="flex flex-col gap-1">
							<Label for="audit-operational-notes">Operational Notes</Label>
							<Input
								id="audit-operational-notes"
								type="text"
								placeholder="e.g. Physician approved 45-min hydration hold"
								value={allowanceNotes()}
								onInput={(e) => setAllowanceNotes(e.currentTarget.value)}
								class="text-xs"
							/>
						</div>
					</div>

					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => setIsGrantAllowanceOpen(false)}
							class="text-xs"
						>
							Cancel
						</Button>
						<Button
							variant="default"
							onClick={handleSaveGrantAllowance}
							disabled={isSubmitting()}
							class="text-xs font-semibold"
						>
							Grant Allowance
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* 4. Rebuild Splits Confirmation Modal */}
			<Dialog open={isRebuildOpen()} onOpenChange={setIsRebuildOpen}>
				<DialogContent class="sm:max-w-md">
					<DialogHeader>
						<DialogTitle>
							{rebuildScope() === "runner"
								? `Rebuild Splits: #${data().selectedEntrant?.bibNumber}`
								: "Rebuild Entire Sub-Event Splits"}
						</DialogTitle>
						<DialogDescription>
							Replays all raw timing pulses in chronological order to
							deterministically recalculate elapsed times, paces, and dwell
							metrics.
						</DialogDescription>
					</DialogHeader>

					<div class="flex flex-col gap-3 py-2 text-xs">
						<Show when={actionError()}>
							<div class="p-2 rounded bg-clay/20 text-clay font-medium text-xs">
								{actionError()}
							</div>
						</Show>

						<div class="flex flex-col gap-1">
							<Label for="audit-mandatory-rebuild-reason">
								Mandatory Rebuild Reason *
							</Label>
							<Input
								id="audit-mandatory-rebuild-reason"
								type="text"
								placeholder="e.g. Replaying raw timing stream post RFID clock sync"
								value={rebuildChangeReason()}
								onInput={(e) => setRebuildChangeReason(e.currentTarget.value)}
								class="text-xs"
							/>
						</div>
					</div>

					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => setIsRebuildOpen(false)}
							class="text-xs"
						>
							Cancel
						</Button>
						<Button
							variant="default"
							onClick={handleExecuteRebuild}
							disabled={isSubmitting()}
							class="text-xs font-semibold"
						>
							Execute Deterministic Rebuild
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
