-- The database itself refuses double bookings.
-- Drizzle's schema language cannot express EXCLUDE constraints, so this one is written by hand.
-- tests/db/occupancy.test.ts fails if a later migration drops it.

CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint

-- Same resource, active rows only: no two time ranges may overlap.
-- '[)' means a booking that ends at 10:00 never clashes with one that starts at 10:00.
-- Bookings and owner closures live in this one table, so a closure cannot cover a booking or the other way round.
ALTER TABLE "occupancy"
  ADD CONSTRAINT "occupancy_no_overlap"
  EXCLUDE USING gist (
    "resource_id" WITH =,
    tstzrange("starts_at", "ends_at", '[)') WITH &&
  )
  WHERE ("active");
