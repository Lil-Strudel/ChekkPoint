ALTER TABLE "split_time_audits" ADD COLUMN "entrant_id" uuid;--> statement-breakpoint
UPDATE "split_time_audits" a SET "entrant_id" = s."entrant_id" FROM "scored_split_times" s WHERE s."id" = a."split_time_id";--> statement-breakpoint
ALTER TABLE "split_time_audits" ALTER COLUMN "entrant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "split_time_audits" ALTER COLUMN "split_time_id" DROP NOT NULL;--> statement-breakpoint
CREATE INDEX "split_time_audits_entrant_idx" ON "split_time_audits" ("entrant_id");--> statement-breakpoint
ALTER TABLE "split_time_audits" ADD CONSTRAINT "split_time_audits_entrant_id_entrants_id_fkey" FOREIGN KEY ("entrant_id") REFERENCES "entrants"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "split_time_audits" DROP CONSTRAINT "split_time_audits_split_time_id_scored_split_times_id_fkey", ADD CONSTRAINT "split_time_audits_split_time_id_scored_split_times_id_fkey" FOREIGN KEY ("split_time_id") REFERENCES "scored_split_times"("id") ON DELETE SET NULL;