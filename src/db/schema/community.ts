import { boolean, check, index, integer, smallint, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";
import { bookings } from "./bookings";
import { rooms, spaces } from "./spaces";

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    // A review always points at a booking, so only people who booked can review.
    bookingId: uuid("booking_id")
      .notNull()
      .unique()
      .references(() => bookings.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(),
    body: text("body").notNull().default(""),
    // Optional scores from 1 to 5 for what people look for in a place to work.
    internet: smallint("internet"),
    quiet: smallint("quiet"),
    daylight: smallint("daylight"),
    coffee: smallint("coffee"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("reviews_space_idx").on(t.spaceId, t.createdAt),
    check("reviews_rating_range", sql`${t.rating} between 1 and 5`),
    check("reviews_scores_range", sql`coalesce(${t.internet} between 1 and 5, true) and coalesce(${t.quiet} between 1 and 5, true) and coalesce(${t.daylight} between 1 and 5, true) and coalesce(${t.coffee} between 1 and 5, true)`),
  ],
);

export const savedSpaces = pgTable(
  "saved_spaces",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.spaceId] })],
);

export const eventKindEnum = pgEnum("event_kind", ["social", "learn", "talk", "quiet"]);

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    roomId: uuid("room_id").references(() => rooms.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    titleAr: text("title_ar"),
    description: text("description").notNull().default(""),
    descriptionAr: text("description_ar"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    capacity: integer("capacity").notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    // All optional: what kind of event it is, one cover photo, who hosts it, and a short schedule.
    kind: eventKindEnum("kind"),
    coverUrl: text("cover_url"),
    hostName: text("host_name"),
    // A list of { time: "18:30", textEn, textAr }, checked by src/features/events/schema.ts.
    schedule: jsonb("schedule").$type<unknown[]>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("events_space_idx").on(t.spaceId, t.startsAt),
    // The events list and the calendar read across spaces by start time.
    index("events_start_idx").on(t.startsAt).where(sql`${t.cancelledAt} is null`),
    check("events_dates_order", sql`${t.endsAt} > ${t.startsAt}`),
    check("events_capacity_positive", sql`${t.capacity} > 0`),
    check("events_schedule_array", sql`${t.schedule} is null or jsonb_typeof(${t.schedule}) = 'array'`),
  ],
);

export const rsvpStatusEnum = pgEnum("rsvp_status", ["going", "cancelled"]);

export const eventRsvps = pgTable(
  "event_rsvps",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    status: rsvpStatusEnum("status").notNull().default("going"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.userId] }), index("event_rsvps_event_idx").on(t.eventId, t.status)],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);

export const enquiryKindEnum = pgEnum("enquiry_kind", ["yearly", "contact"]);
export const enquiryTopicEnum = pgEnum("enquiry_topic", ["booking", "listing", "event", "other"]);
export const enquiryStatusEnum = pgEnum("enquiry_status", ["new", "answered", "closed"]);

export const enquiries = pgTable(
  "enquiries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: enquiryKindEnum("kind").notNull(),
    spaceId: uuid("space_id").references(() => spaces.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    message: text("message").notNull(),
    topic: enquiryTopicEnum("topic").notNull().default("other"),
    // One optional detail: a booking code, a space name or a number of people.
    extra: text("extra"),
    status: enquiryStatusEnum("status").notNull().default("new"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("enquiries_space_idx").on(t.spaceId, t.status), index("enquiries_created_idx").on(t.createdAt)],
);

// What an owner told us when they started, and how far they got in the guided tour. One row per person.
export const ownerProfiles = pgTable("owner_profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  onboardingDone: boolean("onboarding_done").notNull().default(false),
  // Checked by src/features/onboarding/service.ts: free answers, but only the known keys and sizes.
  answers: jsonb("answers").$type<Record<string, unknown>>().notNull().default({}),
  tourStatus: text("tour_status").notNull().default("new"),
  tourStep: integer("tour_step"),
  tourSections: jsonb("tour_sections").$type<string[]>().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Settings for the whole site, one row per key. Today only "theme".
export const siteSettings = pgTable("site_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
});
