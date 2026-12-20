CREATE TYPE "public"."enquiry_topic" AS ENUM('booking', 'listing', 'event', 'other');--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "topic" "enquiry_topic" DEFAULT 'other' NOT NULL;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "extra" text;