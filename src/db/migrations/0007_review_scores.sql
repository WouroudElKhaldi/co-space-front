ALTER TABLE "reviews" ADD COLUMN "internet" smallint;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "quiet" smallint;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "daylight" smallint;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "coffee" smallint;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_scores_range" CHECK (coalesce("reviews"."internet" between 1 and 5, true) and coalesce("reviews"."quiet" between 1 and 5, true) and coalesce("reviews"."daylight" between 1 and 5, true) and coalesce("reviews"."coffee" between 1 and 5, true));