import * as z from "zod";

export const ENTRANT_STATUSES = [
	"registered", // Signed up, bib/plate assigned
	"checked_in", // Verified at venue, gear inspected
	"dns", // Did Not Start (withdrew before start)
	"in_progress", // Currently active on course
	"finished", // Completed all required splits legally
	"dnf", // Did Not Finish: Dropped at an official checkpoint (in custody)
	"retired", // Retired on Course: Withdrew between checkpoints (unaccounted / SAR alert)
	"dq", // Disqualified by stewards for infractions
	"otl", // Over Time Limit: Cut off by station departure threshold
] as const;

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
