CREATE TYPE "public"."event_kind" AS ENUM('social', 'learn', 'talk', 'quiet');--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "kind" "event_kind";--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "cover_url" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "host_name" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "schedule" jsonb;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_schedule_array" CHECK ("events"."schedule" is null or jsonb_typeof("events"."schedule") = 'array');