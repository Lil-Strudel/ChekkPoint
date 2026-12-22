import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import { relations } from "drizzle-orm/_relations";
import {
	type AnyPgColumn,
	boolean,
	doublePrecision,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	primaryKey,
	snakeCase,
	text,
	timestamp,
	uniqueIndex,
	uuid,
	varchar,
} from "drizzle-orm/pg-core";
import { z } from "zod";
import { users } from "./auth-schema";

export * from "./auth-schema";

export type JsonValue =
	string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

// ============================================================================
// 1. DOMAIN ENUMS
// ============================================================================

export const disciplineEnum = pgEnum("discipline", [
	"trail_ultra", // Marathons & Ultras (point-to-point, out-and-back, loops)
	"road_marathon", // Road distance events (waves, net/gun time)
	"backyard_ultra", // Last Person Standing hourly elimination
	"fixed_time_loop", // 6h, 12h, 24h, 48h distance maximization
	"downhill_mtb", // Staggered flying finish, millisecond precision
	"xco_cycling", // Cross-country & gravel mass/wave races
	"tsd_regularity", // Motorsport precision target time delta scoring
]);

export const entrantStatusEnum = pgEnum("entrant_status", [
	"registered", // Signed up, bib/plate assigned
	"checked_in", // Verified at venue, gear inspected
	"dns", // Did Not Start (withdrew before start)
	"in_progress", // Currently active on course
	"finished", // Completed all required splits legally
	"dnf", // Did Not Finish: Dropped at an official checkpoint (in custody)
	"retired", // Retired on Course: Withdrew between checkpoints (unaccounted / SAR alert)
	"dq", // Disqualified by stewards for infractions
	"otl", // Over Time Limit: Cut off by station departure threshold
]);

export const subSplitKindEnum = pgEnum("sub_split_kind", [
	"in", // Arrival / Aid Station Dwell Start
	"out", // Departure / Cutoff Enforcement Line
	"point", // Instantaneous Single Flying Gate / Sector (Downhill MTB, 10K road mat)
]);

export const timingSourceEnum = pgEnum("timing_source", [
	"rfid_transponder", // Automated chip mat (RaceResult, ChronoTrack)
	"optical_photocell", // Laser/optical gate (Downhill MTB)
	"manual_web_entry", // Checkpoint worker Live Entry app
	"mobile_offline_app", // PWA running offline in IndexedDB
	"mt63_ham_radio", // Digital acoustic modem packet over VHF/UHF
	"api_webhook", // External provider ingestion
]);

export const dataStatusEnum = pgEnum("data_status", [
	"provisional", // Newly calculated, pending confirmation
	"valid", // Clean, chronological, plausible velocity
	"questionable", // Pace anomaly or skipped upstream split (flagged for triage)
	"bad", // Mathematically impossible (time before start, negative duration)
	"confirmed", // Manually verified and locked by Timing Director
]);

// Single source of truth for raw pulse ingestion state.
// Replaces redundant boolean flags (like isDisassociated).
export const rawTimingStatusEnum = pgEnum("raw_timing_status", [
	"unprocessed", // Ingested, awaiting worker processing
	"matched", // Successfully bound to an entrant's scored split
	"duplicate_subordinate", // Subordinate hit within the cluster window (e.g. backup device)
	"rejected_invalid", // Flagged as invalid by timer (e.g. false trigger, typo)
	"flagged_discrepancy", // Variance with another hardware source exceeding threshold
]);

export const externalPlatformEnum = pgEnum("external_platform", [
	"ultrasignup",
	"strava",
	"duv",
	"itra",
	"athlinks",
	"custom",
]);

export const profileVerificationStatusEnum = pgEnum(
	"profile_verification_status",
	[
		"unverified",
		"candidate_matched",
		"auto_verified",
		"manual_verified",
		"rejected",
		"conflict",
	],
);

export const scrapeStatusEnum = pgEnum("scrape_status", [
	"pending",
	"queued",
	"in_progress",
	"succeeded",
	"failed",
	"rate_limited",
	"stale",
]);

export const raceHistoryStatusEnum = pgEnum("race_history_status", [
	"finished",
	"dnf",
	"dns",
	"dq",
	"in_progress",
	"unknown",
]);

export const staffRoleEnum = pgEnum("staff_role", [
	"volunteer", // Records times at assigned timing points
	"checkpoint_captain", // Leads assigned timing points; may correct entries made there
	"official", // Event-group-wide timing authority: corrections, allowances, DQs
	"medical", // Sees emergency contacts and safety info
]);

export const experienceTierEnum = pgEnum("experience_tier", [
	"novice",
	"intermediate",
	"veteran",
	"elite",
]);

// ============================================================================
// 2. POLYMORPHIC JSONB TYPES & ZOD SCHEMAS
// ============================================================================

/**
 * Common Address Schema used across people and organizations.
 */
export const AddressSchema = z.object({
	street: z.string().optional(),
	city: z.string().optional(),
	state: z.string().optional(),
	postalCode: z.string().optional(),
	country: z.string().default("US"),
});

/**
 * 1. Solo Competitor (Foot running, solo cycling, solo track sprint)
 * Emergency contacts are modeled via direct reference on the entrants table.
 */
export const SoloCompetitorSchema = z.object({
	kind: z.literal("solo_competitor"),
	medicalNotes: z.string().optional(),
	pacerName: z.string().optional(),
	tShirtSize: z.string().optional(),
});

/**
 * 2. Vehicle Crew (Motorsport TSD Regularity, Rally, Two-person MTB)
 * Emergency contacts are modeled via direct reference on the entrants table.
 */
export const VehicleCrewSchema = z.object({
	kind: z.literal("vehicle_crew"),
	driver: z.object({
		name: z.string(),
		licenseNumber: z.string(),
		phone: z.string().optional(),
	}),
	coDriver: z
		.object({
			name: z.string(),
			licenseNumber: z.string(),
			phone: z.string().optional(),
		})
		.optional(),
	vehicle: z.object({
		make: z.string(),
		model: z.string(),
		year: z.number().int(),
		vehicleClass: z.string(), // e.g. "Historic", "Modern AWD", "SOP"
	}),
});

/**
 * 3. Relay Team (Ekiden, 24-Hour team loops, Multi-runner squads)
 */
export const RelayTeamSchema = z.object({
	kind: z.literal("relay_team"),
	teamName: z.string(),
	captainContact: z.object({
		name: z.string(),
		phone: z.string(),
		email: z.string().optional(),
		address: AddressSchema.optional(),
	}),
	members: z.array(
		z.object({
			legNumber: z.number().int(),
			name: z.string(),
			phone: z.string().optional(),
		}),
	),
});

export const ParticipantDataSchema = z.discriminatedUnion("kind", [
	SoloCompetitorSchema,
	VehicleCrewSchema,
	RelayTeamSchema,
]);

export type ParticipantData = z.infer<typeof ParticipantDataSchema>;

/**
 * Event-level rules configuration.
 * Note: Odometer calibration is intentionally omitted because ChekkPoint is a checkpoint
 * timing platform, not an in-cockpit rally computer.
 */
export const RulesConfigSchema = z.object({
	timeFormat: z
		.enum(["HH:MM:SS", "HH:MM:SS.sss", "MM:SS.sss"])
		.default("HH:MM:SS"),
	displayPrecisionDecimals: z.number().int().min(0).max(3).default(0),
	allowSelfCheckIn: z.boolean().default(false),
	requirePacerRegistration: z.boolean().default(false),

	// TSD Regularity Rally Penalties
	// Early arrival is penalized twice as harshly as late arrival to discourage speeding on public roads.
	earlyPenaltyFactor: z.number().default(2.0),
	latePenaltyFactor: z.number().default(1.0),
	gracePeriodSeconds: z.number().default(0.0), // Window of deviation before penalties accrue

	// Backyard Ultra Specifics
	yardDistanceMiles: z.number().default(4.166667),
	yardTimeLimitSeconds: z.number().default(3600), // 60 minutes
});

export type RulesConfig = z.infer<typeof RulesConfigSchema>;

// ============================================================================
// 3. TABLE DEFINITIONS
// ============================================================================

export const organizations = pgTable("organizations", {
	id: uuid("id").defaultRandom().primaryKey(),
	name: text("name").notNull(),
	slug: text("slug").notNull().unique(),
	logo: text("logo"),
	metadata: text("metadata"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
		.defaultNow()
		.notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
		.defaultNow()
		.$onUpdate(() => new Date())
		.notNull(),
});

/**
 * Organization membership (Better Auth organization plugin `member` model).
 * `role` is a comma-separated list of roles defined in src/auth/access.ts.
 */
export const organizationMembers = pgTable(
	"organization_members",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		organizationId: uuid("organization_id")
			.references(() => organizations.id, { onDelete: "cascade" })
			.notNull(),
		userId: uuid("user_id")
			.references(() => users.id, { onDelete: "cascade" })
			.notNull(),
		role: text("role").default("member").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("organization_members_org_user_idx").on(
			t.organizationId,
			t.userId,
		),
		index("organization_members_user_idx").on(t.userId),
	],
);

/** Pending organization invitations (Better Auth organization plugin `invitation` model). */
export const organizationInvitations = pgTable(
	"organization_invitations",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		organizationId: uuid("organization_id")
			.references(() => organizations.id, { onDelete: "cascade" })
			.notNull(),
		email: text("email").notNull(),
		role: text("role"),
		status: text("status").default("pending").notNull(),
		inviterId: uuid("inviter_id")
			.references(() => users.id, { onDelete: "cascade" })
			.notNull(),
		expiresAt: timestamp("expires_at", {
			withTimezone: true,
			mode: "date",
		}).notNull(),
		createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		index("organization_invitations_org_idx").on(t.organizationId),
		index("organization_invitations_email_idx").on(t.email),
	],
);

/**
 * EventGroup: The fundamental operational boundary.
 * Races occurring on the same day/weekend that share physical infrastructure (volunteers,
 * timing points, and bib space) belong to one EventGroup (e.g. 100M, 50M, 20M).
 * Raw times are ingested at the EventGroup level so field volunteers do not have to guess
 * which specific race distance a passing bib belongs to.
 */
export const eventGroups = pgTable(
	"event_groups",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		organizationId: uuid("organization_id")
			.references(() => organizations.id, { onDelete: "cascade" })
			.notNull(),
		name: text("name").notNull(), // e.g. "Wasatch 100 Weekend 2026"
		slug: text("slug").notNull(),
		discipline: disciplineEnum("discipline").notNull(),
		timeZone: text("time_zone").default("UTC").notNull(), // IANA name, e.g. "America/Denver"
		location: text("location"),
		rulesConfig: jsonb("rules_config").$type<RulesConfig>().notNull(),
		startDate: timestamp("start_date", {
			withTimezone: true,
			mode: "date",
		}).notNull(),
		endDate: timestamp("end_date", {
			withTimezone: true,
			mode: "date",
		}).notNull(),
		createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		index("event_groups_org_idx").on(t.organizationId),
		uniqueIndex("event_groups_slug_unique_idx").on(t.slug),
	],
);

export const courses = pgTable(
	"courses",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		organizationId: uuid("organization_id")
			.references(() => organizations.id, { onDelete: "cascade" })
			.notNull(),
		name: text("name").notNull(),
		distanceMeters: doublePrecision("distance_meters").notNull(),
		elevationGainMeters: integer("elevation_gain_meters"),
		gpxRouteUrl: text("gpx_route_url"),
		copiedFromCourseId: uuid("copied_from_course_id").references(
			(): AnyPgColumn => courses.id,
			{ onDelete: "set null" },
		),
		createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		index("courses_org_idx").on(t.organizationId),
		index("courses_copied_from_idx").on(t.copiedFromCourseId),
	],
);

export const events = pgTable(
	"events",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		eventGroupId: uuid("event_group_id")
			.references(() => eventGroups.id, { onDelete: "cascade" })
			.notNull(),
		courseId: uuid("course_id")
			.references(() => courses.id, { onDelete: "restrict" })
			.notNull(),
		name: text("name").notNull(), // e.g. "100 Mile Championship", "Open Class"
		lapsRequired: integer("laps_required").default(1).notNull(),
		scheduledStart: timestamp("scheduled_start", {
			withTimezone: true,
			mode: "date",
		}).notNull(),
		actualStart: timestamp("actual_start", {
			withTimezone: true,
			mode: "date",
		}),
		createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		index("events_group_idx").on(t.eventGroupId),
		index("events_course_idx").on(t.courseId),
	],
);

/**
 * TimingPoint: Physical location on Earth (e.g. "Twin Lakes Aid Station Tent" at GPS 39.08, -106.38).
 * Distinct from CourseSplit: Volunteers sit at one physical TimingPoint; runners may pass it
 * multiple times on out-and-back or looped courses.
 */
export const timingPoints = pgTable(
	"timing_points",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		organizationId: uuid("organization_id")
			.references(() => organizations.id, { onDelete: "cascade" })
			.notNull(),
		name: text("name").notNull(),
		code: text("code").notNull(), // Short identifier transmitted by hardware, e.g. "TWIN_LAKES"
		latitude: doublePrecision("latitude"),
		longitude: doublePrecision("longitude"),
		elevationMeters: integer("elevation_meters"),
		createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("timing_points_org_code_idx").on(t.organizationId, t.code),
	],
);

/**
 * CourseSplit: Logical milestone along a course at a cumulative distance.
 * On an out-and-back course, two different courseSplits (e.g. "Mile 39.5 Outbound" and "Mile 60.5 Inbound")
 * point to the same physical timingPoint ("TWIN_LAKES").
 */
export const courseSplits = pgTable(
	"course_splits",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		courseId: uuid("course_id")
			.references(() => courses.id, { onDelete: "cascade" })
			.notNull(),
		timingPointId: uuid("timing_point_id")
			.references(() => timingPoints.id, { onDelete: "restrict" })
			.notNull(),
		name: text("name").notNull(), // e.g. "Twin Lakes Inbound"
		sequenceOrder: integer("sequence_order").notNull(), // 1, 2, 3...
		distanceFromStartMeters: doublePrecision(
			"distance_from_start_meters",
		).notNull(),
		subSplitBitmap: integer("sub_split_bitmap").default(1).notNull(), // Bitmask: 1=IN, 2=OUT, 3=IN+OUT
		cutoffDurationSeconds: integer("cutoff_duration_seconds"), // Departure cutoff duration from race start

		// TSD Regularity Target
		tsdIdealDurationSeconds: doublePrecision("tsd_ideal_duration_seconds"),
		isSecretCheckpoint: boolean("is_secret_checkpoint")
			.default(false)
			.notNull(),

		createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("course_splits_order_idx").on(t.courseId, t.sequenceOrder),
		index("course_splits_course_dist_idx").on(
			t.courseId,
			t.distanceFromStartMeters,
		),
	],
);

/**
 * People: Global human identity, with or without a login.
 * Imported racers and emergency contacts may never sign in; `userId` is set once a
 * user with a verified email claims the record. What a person may do is scoped:
 * organization roles live on organization_members, event-group staffing on
 * event_group_staff, and racing on entrants.
 */
export const people = pgTable(
	"people",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		userId: uuid("user_id")
			.unique()
			.references(() => users.id, { onDelete: "set null" }),
		firstName: text("first_name").notNull(),
		lastName: text("last_name").notNull(),
		gender: text("gender"),
		birthdate: text("birthdate"),
		email: text("email"),
		phone: text("phone"),
		address: jsonb("address").$type<z.infer<typeof AddressSchema>>(),
		createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		index("people_email_idx").on(t.email),
		index("people_name_idx").on(t.lastName, t.firstName),
	],
);

/**
 * Event-group staffing. References people rather than users so a director can roster
 * volunteers before they sign up; access follows once their user claims the person.
 */
export const eventGroupStaff = pgTable(
	"event_group_staff",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		eventGroupId: uuid("event_group_id")
			.references(() => eventGroups.id, { onDelete: "cascade" })
			.notNull(),
		personId: uuid("person_id")
			.references(() => people.id, { onDelete: "cascade" })
			.notNull(),
		roles: staffRoleEnum("roles").array().notNull(),
		createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("event_group_staff_group_person_idx").on(
			t.eventGroupId,
			t.personId,
		),
		index("event_group_staff_person_idx").on(t.personId),
	],
);

/** Timing points a volunteer or checkpoint captain is stationed at. */
export const eventGroupStaffTimingPoints = pgTable(
	"event_group_staff_timing_points",
	{
		staffId: uuid("staff_id")
			.references(() => eventGroupStaff.id, { onDelete: "cascade" })
			.notNull(),
		timingPointId: uuid("timing_point_id")
			.references(() => timingPoints.id, { onDelete: "cascade" })
			.notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.staffId, t.timingPointId] }),
		index("event_group_staff_timing_points_tp_idx").on(t.timingPointId),
	],
);

/**
 * Entrants: The scored competitive unit.
 * 'competitorNumber' is abstracted: rendered dynamically as "Bib #" (running),
 * "Plate #" (cycling), or "Car #" (motorsport).
 */
export const entrants = pgTable(
	"entrants",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		eventId: uuid("event_id")
			.references(() => events.id, { onDelete: "cascade" })
			.notNull(),
		personId: uuid("person_id")
			.references(() => people.id, { onDelete: "restrict" })
			.notNull(),
		competitorNumber: text("competitor_number").notNull(), // Bib #, Plate #, or Car #
		rfidCode: text("rfid_code"),
		status: entrantStatusEnum("status").default("registered").notNull(),
		division: text("division").notNull(), // e.g. "Open M", "F40-49", "Pro Men DH"
		participantData: jsonb("participant_data")
			.$type<ParticipantData>()
			.notNull(),

		// Direct Emergency Contact Reference (Normalized 1:1 relation to people)
		emergencyContactPersonId: uuid("emergency_contact_person_id").references(
			() => people.id,
			{ onDelete: "set null" },
		),
		emergencyContactRelationship: text("emergency_contact_relationship"),
		emergencyContactIsOnSite: boolean("emergency_contact_is_on_site")
			.default(false)
			.notNull(),

		// Staggered / Wave Start Offsets
		scheduledStartTime: timestamp("scheduled_start_time", {
			withTimezone: true,
			mode: "date",
		}),
		actualStartTime: timestamp("actual_start_time", {
			withTimezone: true,
			mode: "date",
		}),

		// DNF / Drop Details
		droppedSplitId: uuid("dropped_split_id").references(() => courseSplits.id, {
			onDelete: "set null",
		}),
		dropReason: text("drop_reason"), // 'voluntary', 'medical', 'mechanical', 'missed_cutoff'
		dropLocationDescription: text("drop_location_description"), // Narrative if retired between stations
		comments: text("comments"),

		createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("entrants_event_competitor_idx").on(
			t.eventId,
			t.competitorNumber,
		),
		index("entrants_transponder_idx").on(t.rfidCode),
		index("entrants_status_idx").on(t.eventId, t.status),
		index("entrants_emergency_contact_person_idx").on(
			t.emergencyContactPersonId,
		),
	],
);

/**
 * 4. WRITE PLANE: THE IMMUTABLE AUDIT LEDGER (RAW INGESTION)
 * Raw timing pulses are append-only and never updated or deleted.
 * 'timingPointCode' matches the physical timingPoint (e.g. "TWIN_LAKES") where the device is located.
 * Clock drift is intentionally omitted: timestamps are recorded in true UTC.
 */
export const rawTimingEvents = pgTable(
	"raw_timing_events",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		eventGroupId: uuid("event_group_id")
			.references(() => eventGroups.id, { onDelete: "cascade" })
			.notNull(),
		competitorNumber: text("competitor_number").notNull(),
		timingPointCode: text("timing_point_code").notNull(), // Code of the physical timing point
		subSplitKind: subSplitKindEnum("sub_split_kind").notNull(),

		recordedTimeUtc: timestamp("recorded_time_utc", {
			withTimezone: true,
			precision: 3,
			mode: "date",
		}).notNull(),

		// Source Telemetry & Audit Trail
		source: timingSourceEnum("source").notNull(),
		sourceDeviceId: text("source_device_id"), // e.g. "ipad-station-4"
		recordedByPersonId: uuid("recorded_by_person_id").references(
			() => people.id,
			{ onDelete: "set null" },
		), // Null for unattended sources; radio operator handles go in rawPayload
		syncBatchId: uuid("sync_batch_id"), // Identifies batch import operations from offline caches

		withPacer: boolean("with_pacer").default(false).notNull(),
		clientPunchId: text("client_punch_id"), // Idempotency key from offline loggers
		rawPayload: jsonb("raw_payload").$type<JsonObject>(),

		// Single validation status: Replaces redundant boolean flags like isDisassociated.
		// If an official marks an entry invalid, status becomes 'rejected_invalid' with an audit note.
		status: rawTimingStatusEnum("status").default("unprocessed").notNull(),
		auditNote: text("audit_note"),

		createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		index("raw_events_eg_comp_idx").on(t.eventGroupId, t.competitorNumber),
		index("raw_events_time_idx").on(t.recordedTimeUtc),
		index("raw_events_batch_idx").on(t.syncBatchId),
		index("raw_events_status_idx").on(t.status),
		uniqueIndex("raw_events_client_punch_idx").on(
			t.eventGroupId,
			t.clientPunchId,
		),
	],
);

/**
 * 5. READ PLANE: SCORED STANDINGS (MATERIALIZED PROJECTIONS)
 * Scored splits are derived projections calculated from rawTimingEvents.
 * 'stoppedHere' indicates that this is the exact aid station where the competitor terminated their race.
 */
export const scoredSplitTimes = pgTable(
	"scored_split_times",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		entrantId: uuid("entrant_id")
			.references(() => entrants.id, { onDelete: "cascade" })
			.notNull(),
		courseSplitId: uuid("course_split_id")
			.references(() => courseSplits.id, { onDelete: "cascade" })
			.notNull(),
		lap: integer("lap").default(1).notNull(),
		subSplitKind: subSplitKindEnum("sub_split_kind").notNull(),

		// High Precision Metrics (Millisecond Precision)
		absoluteTimeUtc: timestamp("absolute_time_utc", {
			withTimezone: true,
			precision: 3,
			mode: "date",
		}).notNull(),
		elapsedSeconds: doublePrecision("elapsed_seconds").notNull(),
		dwellSeconds: integer("dwell_seconds"), // Time between IN and OUT at this checkpoint
		segmentPaceSecondsPerKm: doublePrecision("segment_pace_seconds_per_km"),

		// Motorsport / TSD Regularity Metrics
		tsdDeviationSeconds: doublePrecision("tsd_deviation_seconds"), // Actual - Target
		penaltyPoints: doublePrecision("penalty_points").default(0).notNull(),

		// Checkpoint Drop Indicator: Competitor terminated their effort here
		stoppedHere: boolean("stopped_here").default(false).notNull(),

		// Data Provenance & Verification
		dataStatus: dataStatusEnum("data_status").default("valid").notNull(),
		governingRawEventId: uuid("governing_raw_event_id").references(
			() => rawTimingEvents.id,
			{ onDelete: "set null" },
		),

		createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("scored_split_unique_idx").on(
			t.entrantId,
			t.courseSplitId,
			t.lap,
			t.subSplitKind,
		),
		index("scored_split_elapsed_idx").on(t.courseSplitId, t.elapsedSeconds),
		index("scored_split_entrant_idx").on(t.entrantId),
	],
);

/**
 * 6. DISASTER RECOVERY & TIME ALLOWANCES
 * Models mandatory medical holds (e.g. 45-min hydration hold) or weather holds.
 * Deducted from adjusted net time and automatically extends downstream aid station cutoffs.
 */
export const timeAllowances = pgTable(
	"time_allowances",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		entrantId: uuid("entrant_id")
			.references(() => entrants.id, { onDelete: "cascade" })
			.notNull(),
		splitId: uuid("split_id")
			.references(() => courseSplits.id, { onDelete: "cascade" })
			.notNull(),
		startTime: timestamp("start_time", {
			withTimezone: true,
			mode: "date",
		}).notNull(),
		endTime: timestamp("end_time", {
			withTimezone: true,
			mode: "date",
		}).notNull(),
		durationSeconds: integer("duration_seconds").notNull(),
		reason: text("reason").notNull(), // 'medical_hold', 'hazard_hold', 'gear_check'
		authorizedByPersonId: uuid("authorized_by_person_id")
			.references(() => people.id, { onDelete: "restrict" })
			.notNull(),
		notes: text("notes"),
		createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [index("time_allowances_entrant_idx").on(t.entrantId)],
);

/**
 * Forensic Audit Trail: Captures every status change or timestamp modification.
 */
export const splitTimeAudits = pgTable(
	"split_time_audits",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		entrantId: uuid("entrant_id")
			.references(() => entrants.id, { onDelete: "cascade" })
			.notNull(),
		// Kept nullable so a deleted or rebuilt split leaves its history behind.
		splitTimeId: uuid("split_time_id").references(() => scoredSplitTimes.id, {
			onDelete: "set null",
		}),
		action: text("action").notNull(), // 'CREATED', 'UPDATED', 'DELETED', 'REBUILT', 'CONFIRMED'
		previousState: jsonb("previous_state").$type<JsonObject>(),
		newState: jsonb("new_state").$type<JsonObject>(),
		changedByPersonId: uuid("changed_by_person_id")
			.references(() => people.id, { onDelete: "restrict" })
			.notNull(),
		changeReason: text("change_reason").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		index("split_time_audits_split_idx").on(t.splitTimeId),
		index("split_time_audits_entrant_idx").on(t.entrantId),
	],
);

// ============================================================================
// 7. COMPETITOR HISTORY & PROJECTIONS
// ============================================================================

/**
 * External platform profiles linked to an individual person (e.g. UltraSignup, Strava, DUV, ITRA).
 */
export const personExternalProfiles = pgTable(
	"person_external_profiles",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		personId: uuid("person_id")
			.references(() => people.id, { onDelete: "cascade" })
			.notNull(),
		platform: externalPlatformEnum("platform").notNull(),
		externalIdentifier: text("external_identifier").notNull(),
		profileUrl: text("profile_url"),
		verificationStatus: profileVerificationStatusEnum("verification_status")
			.default("unverified")
			.notNull(),
		matchConfidence: doublePrecision("match_confidence"),
		matchMetadata: jsonb("match_metadata").$type<JsonObject>(),
		scrapeStatus: scrapeStatusEnum("scrape_status")
			.default("pending")
			.notNull(),
		lastScrapedAt: timestamp("last_scraped_at", {
			withTimezone: true,
			mode: "date",
		}),
		rawPayload: jsonb("raw_payload").$type<JsonObject>(),
		errorMessage: text("error_message"),
		createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("person_external_profiles_platform_identifier_idx").on(
			t.platform,
			t.externalIdentifier,
		),
		index("person_external_profiles_person_idx").on(t.personId),
		index("person_external_profiles_scrape_status_idx").on(t.scrapeStatus),
	],
);

/**
 * Historical race performances achieved by a person across platforms and years.
 */
export const personRaceHistory = pgTable(
	"person_race_history",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		personId: uuid("person_id")
			.references(() => people.id, { onDelete: "cascade" })
			.notNull(),
		externalProfileId: uuid("external_profile_id").references(
			() => personExternalProfiles.id,
			{ onDelete: "set null" },
		),
		platform: externalPlatformEnum("platform").notNull(),
		raceName: text("race_name").notNull(),
		raceDate: text("race_date").notNull(), // ISO Date string YYYY-MM-DD
		distanceMeters: doublePrecision("distance_meters"),
		distanceLabel: text("distance_label"), // e.g. "50K", "100M", "Marathon"
		elevationGainMeters: doublePrecision("elevation_gain_meters"),
		elapsedSeconds: integer("elapsed_seconds"),
		finishTimeFormatted: text("finish_time_formatted"), // e.g. "14:22:31"
		overallPlace: integer("overall_place"),
		genderPlace: integer("gender_place"),
		categoryPlace: integer("category_place"),
		totalFinishers: integer("total_finishers"),
		status: raceHistoryStatusEnum("status").default("finished").notNull(),
		sourceUrl: text("source_url"),
		metadata: jsonb("metadata").$type<JsonObject>(),
		createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		index("person_race_history_person_idx").on(t.personId),
		index("person_race_history_date_idx").on(t.raceDate),
		index("person_race_history_distance_idx").on(t.distanceMeters),
	],
);

/**
 * Materialized 1:1 career intelligence rollup for a person.
 */
export const personHistoricalSummaries = pgTable(
	"person_historical_summaries",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		personId: uuid("person_id")
			.references(() => people.id, { onDelete: "cascade" })
			.notNull(),
		totalRaces: integer("total_races").default(0).notNull(),
		totalFinishes: integer("total_finishes").default(0).notNull(),
		totalDnfs: integer("total_dnfs").default(0).notNull(),
		dnfRate: doublePrecision("dnf_rate").default(0).notNull(), // 0.0 to 1.0
		maxDistanceMeters: doublePrecision("max_distance_meters")
			.default(0)
			.notNull(),
		maxElevationGainMeters: doublePrecision("max_elevation_gain_meters")
			.default(0)
			.notNull(),
		avgPaceSecondsPerKm: doublePrecision("avg_pace_seconds_per_km"),
		experienceTier: experienceTierEnum("experience_tier")
			.default("novice")
			.notNull(),
		ultrasignupRank: doublePrecision("ultrasignup_rank"), // e.g. 88.42%
		itraPerformanceIndex: integer("itra_performance_index"), // e.g. 640
		lastRaceDate: text("last_race_date"),
		confidenceScore: doublePrecision("confidence_score").default(1.0).notNull(),
		safetyTriageNotes: text("safety_triage_notes"),
		computedAt: timestamp("computed_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("person_historical_summaries_person_idx").on(t.personId),
		index("person_historical_summaries_tier_idx").on(t.experienceTier),
	],
);

/**
 * Event-specific materialized pacing projection and safety triage model for an entrant.
 */
export const entrantHistoricalProjections = pgTable(
	"entrant_historical_projections",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		entrantId: uuid("entrant_id")
			.references(() => entrants.id, { onDelete: "cascade" })
			.notNull(),
		personId: uuid("person_id")
			.references(() => people.id, { onDelete: "cascade" })
			.notNull(),
		projectedFinishSeconds: integer("projected_finish_seconds"),
		projectedPaceSecondsPerKm: doublePrecision("projected_pace_seconds_per_km"),
		projectedArrivalTimes: jsonb("projected_arrival_times").$type<
			Record<string, { secondsFromStart: number; projectedTimeUtc: string }>
		>(),
		confidenceBandLowSeconds: integer("confidence_band_low_seconds"),
		confidenceBandHighSeconds: integer("confidence_band_high_seconds"),
		expectedCutoffRisk: boolean("expected_cutoff_risk")
			.default(false)
			.notNull(),
		volunteersSarSafetyBadge: text("volunteers_sar_safety_badge"),
		projectionMethod: text("projection_method")
			.default("historical_pacing")
			.notNull(),
		computedAt: timestamp("computed_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("entrant_historical_projections_entrant_idx").on(t.entrantId),
		index("entrant_historical_projections_person_idx").on(t.personId),
		index("entrant_historical_projections_cutoff_risk_idx").on(
			t.expectedCutoffRisk,
		),
	],
);

// ============================================================================
// DEMO / EXISTING TABLE PRESERVATION
// ============================================================================

export const helloWorld = snakeCase.table("hello_world", {
	id: uuid().primaryKey(),
	message: varchar({ length: 255 }).notNull(),
	createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp({ withTimezone: true })
		.notNull()
		.defaultNow()
		.$onUpdate(() => new Date()),
});

// ============================================================================
// 4. DRIZZLE RELATIONS (FOR RELATIONAL QUERY API)
// ============================================================================

export const organizationsRelations = relations(organizations, ({ many }) => ({
	eventGroups: many(eventGroups),
	courses: many(courses),
	timingPoints: many(timingPoints),
	members: many(organizationMembers),
	invitations: many(organizationInvitations),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
	person: one(people),
	organizationMemberships: many(organizationMembers),
}));

export const organizationMembersRelations = relations(
	organizationMembers,
	({ one }) => ({
		organization: one(organizations, {
			fields: [organizationMembers.organizationId],
			references: [organizations.id],
		}),
		user: one(users, {
			fields: [organizationMembers.userId],
			references: [users.id],
		}),
	}),
);

export const organizationInvitationsRelations = relations(
	organizationInvitations,
	({ one }) => ({
		organization: one(organizations, {
			fields: [organizationInvitations.organizationId],
			references: [organizations.id],
		}),
		inviter: one(users, {
			fields: [organizationInvitations.inviterId],
			references: [users.id],
		}),
	}),
);

export const eventGroupStaffRelations = relations(
	eventGroupStaff,
	({ one, many }) => ({
		eventGroup: one(eventGroups, {
			fields: [eventGroupStaff.eventGroupId],
			references: [eventGroups.id],
		}),
		person: one(people, {
			fields: [eventGroupStaff.personId],
			references: [people.id],
		}),
		timingPoints: many(eventGroupStaffTimingPoints),
	}),
);

export const eventGroupStaffTimingPointsRelations = relations(
	eventGroupStaffTimingPoints,
	({ one }) => ({
		staff: one(eventGroupStaff, {
			fields: [eventGroupStaffTimingPoints.staffId],
			references: [eventGroupStaff.id],
		}),
		timingPoint: one(timingPoints, {
			fields: [eventGroupStaffTimingPoints.timingPointId],
			references: [timingPoints.id],
		}),
	}),
);

export const eventGroupsRelations = relations(eventGroups, ({ one, many }) => ({
	organization: one(organizations, {
		fields: [eventGroups.organizationId],
		references: [organizations.id],
	}),
	events: many(events),
	rawTimingEvents: many(rawTimingEvents),
	staff: many(eventGroupStaff),
}));

export const coursesRelations = relations(courses, ({ one, many }) => ({
	organization: one(organizations, {
		fields: [courses.organizationId],
		references: [organizations.id],
	}),
	copiedFromCourse: one(courses, {
		fields: [courses.copiedFromCourseId],
		references: [courses.id],
		relationName: "courseCopies",
	}),
	derivedCourses: many(courses, {
		relationName: "courseCopies",
	}),
	events: many(events),
	courseSplits: many(courseSplits),
}));

export const eventsRelations = relations(events, ({ one, many }) => ({
	eventGroup: one(eventGroups, {
		fields: [events.eventGroupId],
		references: [eventGroups.id],
	}),
	course: one(courses, {
		fields: [events.courseId],
		references: [courses.id],
	}),
	entrants: many(entrants),
}));

export const timingPointsRelations = relations(
	timingPoints,
	({ one, many }) => ({
		organization: one(organizations, {
			fields: [timingPoints.organizationId],
			references: [organizations.id],
		}),
		courseSplits: many(courseSplits),
		staffAssignments: many(eventGroupStaffTimingPoints),
	}),
);

export const courseSplitsRelations = relations(
	courseSplits,
	({ one, many }) => ({
		course: one(courses, {
			fields: [courseSplits.courseId],
			references: [courses.id],
		}),
		timingPoint: one(timingPoints, {
			fields: [courseSplits.timingPointId],
			references: [timingPoints.id],
		}),
		scoredSplitTimes: many(scoredSplitTimes),
		timeAllowances: many(timeAllowances),
	}),
);

export const peopleRelations = relations(people, ({ many, one }) => ({
	user: one(users, { fields: [people.userId], references: [users.id] }),
	staffAssignments: many(eventGroupStaff),
	entrants: many(entrants, { relationName: "entrant" }),
	emergencyContactForEntrants: many(entrants, {
		relationName: "emergencyContact",
	}),
	externalProfiles: many(personExternalProfiles),
	raceHistory: many(personRaceHistory),
	historicalSummary: one(personHistoricalSummaries),
	projections: many(entrantHistoricalProjections),
}));

export const entrantsRelations = relations(entrants, ({ one, many }) => ({
	event: one(events, {
		fields: [entrants.eventId],
		references: [events.id],
	}),
	person: one(people, {
		fields: [entrants.personId],
		references: [people.id],
		relationName: "entrant",
	}),
	emergencyContactPerson: one(people, {
		fields: [entrants.emergencyContactPersonId],
		references: [people.id],
		relationName: "emergencyContact",
	}),
	droppedSplit: one(courseSplits, {
		fields: [entrants.droppedSplitId],
		references: [courseSplits.id],
	}),
	scoredSplitTimes: many(scoredSplitTimes),
	timeAllowances: many(timeAllowances),
	historicalProjection: one(entrantHistoricalProjections),
}));

export const personExternalProfilesRelations = relations(
	personExternalProfiles,
	({ one, many }) => ({
		person: one(people, {
			fields: [personExternalProfiles.personId],
			references: [people.id],
		}),
		raceHistory: many(personRaceHistory),
	}),
);

export const personRaceHistoryRelations = relations(
	personRaceHistory,
	({ one }) => ({
		person: one(people, {
			fields: [personRaceHistory.personId],
			references: [people.id],
		}),
		externalProfile: one(personExternalProfiles, {
			fields: [personRaceHistory.externalProfileId],
			references: [personExternalProfiles.id],
		}),
	}),
);

export const personHistoricalSummariesRelations = relations(
	personHistoricalSummaries,
	({ one }) => ({
		person: one(people, {
			fields: [personHistoricalSummaries.personId],
			references: [people.id],
		}),
	}),
);

export const entrantHistoricalProjectionsRelations = relations(
	entrantHistoricalProjections,
	({ one }) => ({
		entrant: one(entrants, {
			fields: [entrantHistoricalProjections.entrantId],
			references: [entrants.id],
		}),
		person: one(people, {
			fields: [entrantHistoricalProjections.personId],
			references: [people.id],
		}),
	}),
);

export const rawTimingEventsRelations = relations(
	rawTimingEvents,
	({ one, many }) => ({
		eventGroup: one(eventGroups, {
			fields: [rawTimingEvents.eventGroupId],
			references: [eventGroups.id],
		}),
		recordedBy: one(people, {
			fields: [rawTimingEvents.recordedByPersonId],
			references: [people.id],
		}),
		governedSplitTimes: many(scoredSplitTimes),
	}),
);

export const scoredSplitTimesRelations = relations(
	scoredSplitTimes,
	({ one, many }) => ({
		entrant: one(entrants, {
			fields: [scoredSplitTimes.entrantId],
			references: [entrants.id],
		}),
		courseSplit: one(courseSplits, {
			fields: [scoredSplitTimes.courseSplitId],
			references: [courseSplits.id],
		}),
		governingRawEvent: one(rawTimingEvents, {
			fields: [scoredSplitTimes.governingRawEventId],
			references: [rawTimingEvents.id],
		}),
		audits: many(splitTimeAudits),
	}),
);

export const timeAllowancesRelations = relations(timeAllowances, ({ one }) => ({
	entrant: one(entrants, {
		fields: [timeAllowances.entrantId],
		references: [entrants.id],
	}),
	split: one(courseSplits, {
		fields: [timeAllowances.splitId],
		references: [courseSplits.id],
	}),
	authorizedBy: one(people, {
		fields: [timeAllowances.authorizedByPersonId],
		references: [people.id],
	}),
}));

export const splitTimeAuditsRelations = relations(
	splitTimeAudits,
	({ one }) => ({
		splitTime: one(scoredSplitTimes, {
			fields: [splitTimeAudits.splitTimeId],
			references: [scoredSplitTimes.id],
		}),
		changedBy: one(people, {
			fields: [splitTimeAudits.changedByPersonId],
			references: [people.id],
		}),
	}),
);

// ============================================================================
// 5. INFERRED TYPES
// ============================================================================

export type Organization = InferSelectModel<typeof organizations>;
export type NewOrganization = InferInsertModel<typeof organizations>;

export type EventGroup = InferSelectModel<typeof eventGroups>;
export type NewEventGroup = InferInsertModel<typeof eventGroups>;

export type Course = InferSelectModel<typeof courses>;
export type NewCourse = InferInsertModel<typeof courses>;

export type Event = InferSelectModel<typeof events>;
export type NewEvent = InferInsertModel<typeof events>;

export type TimingPoint = InferSelectModel<typeof timingPoints>;
export type NewTimingPoint = InferInsertModel<typeof timingPoints>;

export type CourseSplit = InferSelectModel<typeof courseSplits>;
export type NewCourseSplit = InferInsertModel<typeof courseSplits>;

export type Person = InferSelectModel<typeof people>;
export type NewPerson = InferInsertModel<typeof people>;

export type OrganizationMember = InferSelectModel<typeof organizationMembers>;

export type StaffRole = (typeof staffRoleEnum.enumValues)[number];
export type EventGroupStaff = InferSelectModel<typeof eventGroupStaff>;
export type NewEventGroupStaff = InferInsertModel<typeof eventGroupStaff>;

export type Entrant = InferSelectModel<typeof entrants>;
export type NewEntrant = InferInsertModel<typeof entrants>;

export type PersonExternalProfile = InferSelectModel<
	typeof personExternalProfiles
>;
export type NewPersonExternalProfile = InferInsertModel<
	typeof personExternalProfiles
>;

export type PersonRaceHistory = InferSelectModel<typeof personRaceHistory>;
export type NewPersonRaceHistory = InferInsertModel<typeof personRaceHistory>;

export type PersonHistoricalSummary = InferSelectModel<
	typeof personHistoricalSummaries
>;
export type NewPersonHistoricalSummary = InferInsertModel<
	typeof personHistoricalSummaries
>;

export type EntrantHistoricalProjection = InferSelectModel<
	typeof entrantHistoricalProjections
>;
export type NewEntrantHistoricalProjection = InferInsertModel<
	typeof entrantHistoricalProjections
>;

export type EntrantStatus = (typeof entrantStatusEnum.enumValues)[number];
export type RawTimingStatus = (typeof rawTimingStatusEnum.enumValues)[number];
export type SubSplitKind = (typeof subSplitKindEnum.enumValues)[number];
export type TimingSource = (typeof timingSourceEnum.enumValues)[number];
export type RawTimingEvent = InferSelectModel<typeof rawTimingEvents>;
export type NewRawTimingEvent = InferInsertModel<typeof rawTimingEvents>;

export type ScoredSplitTime = InferSelectModel<typeof scoredSplitTimes>;
export type NewScoredSplitTime = InferInsertModel<typeof scoredSplitTimes>;

export type TimeAllowance = InferSelectModel<typeof timeAllowances>;
export type NewTimeAllowance = InferInsertModel<typeof timeAllowances>;

export type SplitTimeAudit = InferSelectModel<typeof splitTimeAudits>;
export type NewSplitTimeAudit = InferInsertModel<typeof splitTimeAudits>;

export type HelloWorld = InferSelectModel<typeof helloWorld>;
export type NewHelloWorld = InferInsertModel<typeof helloWorld>;
