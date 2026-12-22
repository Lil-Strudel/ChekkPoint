CREATE TYPE "field_device_kind" AS ENUM('personal', 'station');--> statement-breakpoint
CREATE TABLE "field_device_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"event_group_id" uuid NOT NULL,
	"kind" "field_device_kind" NOT NULL,
	"label" text NOT NULL,
	"timing_point_ids" uuid[] NOT NULL,
	"token_hash" text NOT NULL,
	"person_id" uuid,
	"join_link_id" uuid,
	"created_by_person_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "field_join_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"event_group_id" uuid NOT NULL,
	"label" text NOT NULL,
	"timing_point_ids" uuid[] NOT NULL,
	"code_hash" text NOT NULL,
	"pin_hash" text,
	"created_by_person_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "raw_timing_events" ADD COLUMN "source_operator" text;--> statement-breakpoint
CREATE UNIQUE INDEX "field_device_grants_token_hash_idx" ON "field_device_grants" ("token_hash");--> statement-breakpoint
CREATE INDEX "field_device_grants_event_group_idx" ON "field_device_grants" ("event_group_id");--> statement-breakpoint
CREATE UNIQUE INDEX "field_join_links_code_hash_idx" ON "field_join_links" ("code_hash");--> statement-breakpoint
CREATE INDEX "field_join_links_event_group_idx" ON "field_join_links" ("event_group_id");--> statement-breakpoint
ALTER TABLE "field_device_grants" ADD CONSTRAINT "field_device_grants_event_group_id_event_groups_id_fkey" FOREIGN KEY ("event_group_id") REFERENCES "event_groups"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "field_device_grants" ADD CONSTRAINT "field_device_grants_person_id_people_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "field_device_grants" ADD CONSTRAINT "field_device_grants_join_link_id_field_join_links_id_fkey" FOREIGN KEY ("join_link_id") REFERENCES "field_join_links"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "field_device_grants" ADD CONSTRAINT "field_device_grants_created_by_person_id_people_id_fkey" FOREIGN KEY ("created_by_person_id") REFERENCES "people"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "field_join_links" ADD CONSTRAINT "field_join_links_event_group_id_event_groups_id_fkey" FOREIGN KEY ("event_group_id") REFERENCES "event_groups"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "field_join_links" ADD CONSTRAINT "field_join_links_created_by_person_id_people_id_fkey" FOREIGN KEY ("created_by_person_id") REFERENCES "people"("id") ON DELETE SET NULL;