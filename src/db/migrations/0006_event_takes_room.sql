ALTER TYPE "public"."occupancy_kind" ADD VALUE 'event';--> statement-breakpoint
ALTER TABLE "occupancy" ADD COLUMN "event_id" uuid;--> statement-breakpoint
ALTER TABLE "occupancy" ADD CONSTRAINT "occupancy_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "occupancy_event_idx" ON "occupancy" USING btree ("event_id");