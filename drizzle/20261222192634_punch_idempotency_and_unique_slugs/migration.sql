ALTER TABLE "raw_timing_events" ADD COLUMN "client_punch_id" text;--> statement-breakpoint
UPDATE "raw_timing_events" r SET "client_punch_id" = r."raw_payload"->>'clientPunchId' WHERE r."raw_payload" ? 'clientPunchId' AND r."id" = (SELECT f."id" FROM "raw_timing_events" f WHERE f."event_group_id" = r."event_group_id" AND f."raw_payload"->>'clientPunchId' = r."raw_payload"->>'clientPunchId' ORDER BY f."created_at", f."id" LIMIT 1);--> statement-breakpoint
UPDATE "event_groups" g SET "slug" = g."slug" || '-' || left(g."id"::text, 8) WHERE EXISTS (SELECT 1 FROM "event_groups" o WHERE o."slug" = g."slug" AND (o."created_at", o."id") < (g."created_at", g."id"));--> statement-breakpoint
DROP INDEX "event_groups_slug_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "event_groups_slug_unique_idx" ON "event_groups" ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "raw_events_client_punch_idx" ON "raw_timing_events" ("event_group_id","client_punch_id");
