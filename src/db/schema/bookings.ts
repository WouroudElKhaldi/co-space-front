import { bigint, boolean, check, index, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";
import { bookingModeEnum, rateUnitEnum, resources, spaces } from "./spaces";

export const bookingStatusEnum = pgEnum("booking_status", ["held", "confirmed", "declined", "expired", "cancelled"]);
export const occupancyKindEnum = pgEnum("occupancy_kind", ["booking", "closure"]);

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "restrict" }),
    resourceId: uuid("resource_id")
      .notNull()
      .references(() => resources.id, { onDelete: "restrict" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    status: bookingStatusEnum("status").notNull(),
    // Copied from the space and the rate when the booking is made, so later changes never touch it.
    bookingMode: bookingModeEnum("booking_mode").notNull(),
    rateUnit: rateUnitEnum("rate_unit").notNull(),
    priceCents: bigint("price_cents", { mode: "number" }).notNull(),
    currency: text("currency").notNull().default("USD"),
    note: text("note"),
    // Short code the member shows at the door, and a random token for the public booking link.
    checkInCode: text("check_in_code").notNull(),
    publicToken: text("public_token").notNull().unique(),
    // Stops a double click from booking twice.
    idempotencyKey: text("idempotency_key"),
    holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedBy: text("decided_by").references(() => user.id, { onDelete: "set null" }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("bookings_user_idx").on(t.userId, t.startsAt),
    index("bookings_space_idx").on(t.spaceId, t.startsAt),
    index("bookings_resource_idx").on(t.resourceId, t.startsAt),
    index("bookings_hold_idx").on(t.holdExpiresAt).where(sql`${t.status} = 'held'`),
    unique("bookings_user_idempotency").on(t.userId, t.idempotencyKey),
    check("bookings_valid_range", sql`${t.endsAt} > ${t.startsAt}`),
    check("bookings_price_nonnegative", sql`${t.priceCents} >= 0`),
    check("bookings_held_has_expiry", sql`${t.status} <> 'held' or ${t.holdExpiresAt} is not null`),
  ],
);

// Everything that takes a resource for a time range: a booking or an owner closure.
// The exclusion constraint on this table (custom migration) is what makes double bookings impossible.
export const occupancy = pgTable(
  "occupancy",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    resourceId: uuid("resource_id")
      .notNull()
      .references(() => resources.id, { onDelete: "cascade" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    kind: occupancyKindEnum("kind").notNull(),
    // False once the booking is declined, expired or cancelled; the row stays for history.
    active: boolean("active").notNull().default(true),
    bookingId: uuid("booking_id")
      .unique()
      .references(() => bookings.id, { onDelete: "cascade" }),
    reason: text("reason"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("occupancy_resource_idx").on(t.resourceId, t.startsAt),
    check("occupancy_valid_range", sql`${t.endsAt} > ${t.startsAt}`),
    check("occupancy_kind_link", sql`(${t.kind} = 'booking') = (${t.bookingId} is not null)`),
  ],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_entity_idx").on(t.entity, t.entityId), index("audit_actor_idx").on(t.actorId)],
);
