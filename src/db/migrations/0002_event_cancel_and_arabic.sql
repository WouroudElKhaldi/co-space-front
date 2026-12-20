ALTER TABLE "events" ADD COLUMN "title_ar" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "description_ar" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "cancelled_at" timestamp with time zone;