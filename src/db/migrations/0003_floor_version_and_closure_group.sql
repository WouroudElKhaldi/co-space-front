ALTER TABLE "floors" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "occupancy" ADD COLUMN "group_id" uuid;--> statement-breakpoint
CREATE INDEX "occupancy_group_idx" ON "occupancy" USING btree ("group_id");