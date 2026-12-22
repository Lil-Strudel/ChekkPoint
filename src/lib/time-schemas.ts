import * as z from "zod";

/** An ISO 8601 timestamp with a zone; rejects strings that would become Invalid Date. */
export const isoInstant = z.iso.datetime({ offset: true });

/** A Date, or an ISO timestamp parsed into one. */
export const instant = z.union([
	z.date(),
	isoInstant.transform((value) => new Date(value)),
]);
