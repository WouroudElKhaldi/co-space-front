CREATE TYPE "public"."account_mode" AS ENUM('booking', 'hosting');--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "mode" "account_mode";