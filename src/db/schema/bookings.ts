import { bigint, boolean, check, index, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";
import { bookingModeEnum, rateUnitEnum, resources, rooms, spaces } from "./spaces";
import { events } from "./community";

export const bookingStatusEnum = pgEnum("booking_status", ["held", "confirmed", "declined", "expired", "cancelled"]);
export const occupancyKindEnum = pgEnum("occupancy_kind", ["booking", "closure", "event"]);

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
    roomId: uuid("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "restrict" }),
    // How many seats, for a seat room. A whole room is always 1.
    seats: integer("seats").notNull().default(1),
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
    index("bookings_room_idx").on(t.roomId, t.startsAt),
    check("bookings_seats_positive", sql`${t.seats} >= 1`),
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
    // One booking can hold several resources (several seats of a lounge).
    bookingId: uuid("booking_id")
      .references(() => bookings.id, { onDelete: "cascade" }),
    reason: text("reason"),
    // Closing a whole room writes one row per seat; they share a group so they can be shown and removed together.
    groupId: uuid("group_id"),
    // An event that uses a room takes its places the same way, so nothing else can be booked meanwhile.
    eventId: uuid("event_id").references(() => events.id, { onDelete: "cascade" }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("occupancy_resource_idx").on(t.resourceId, t.startsAt),
    index("occupancy_booking_idx").on(t.bookingId),
    index("occupancy_group_idx").on(t.groupId),
    index("occupancy_event_idx").on(t.eventId),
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
