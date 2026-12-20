import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uuid,
  bigint,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";

export const spaceStatusEnum = pgEnum("space_status", ["pending", "approved", "rejected", "archived"]);
export const bookingModeEnum = pgEnum("booking_mode", ["instant", "approval"]);
export const resourceTypeEnum = pgEnum("resource_type", ["desk", "office", "meeting_room"]);
export const rateUnitEnum = pgEnum("rate_unit", ["hour", "day", "month"]);

export const cities = pgTable("cities", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  nameEn: text("name_en").notNull(),
  nameAr: text("name_ar").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
});

export const spaces = pgTable(
  "spaces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    cityId: uuid("city_id")
      .notNull()
      .references(() => cities.id, { onDelete: "restrict" }),
    slug: text("slug").notNull().unique(),
    status: spaceStatusEnum("status").notNull().default("pending"),
    bookingMode: bookingModeEnum("booking_mode").notNull().default("approval"),
    address: text("address").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    phone: text("phone"),
    email: text("email"),
    timezone: text("timezone").notNull().default("Asia/Beirut"),
    // Booking rules, read by the one rule function that the availability read and the booking share.
    minBookingMinutes: integer("min_booking_minutes").notNull().default(60),
    maxBookingMinutes: integer("max_booking_minutes").notNull().default(60 * 24),
    maxAdvanceDays: integer("max_advance_days").notNull().default(90),
    holdMinutes: integer("hold_minutes").notNull().default(24 * 60),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("spaces_owner_idx").on(t.ownerId),
    index("spaces_city_status_idx").on(t.cityId, t.status),
    check("spaces_min_positive", sql`${t.minBookingMinutes} > 0`),
    check("spaces_max_ge_min", sql`${t.maxBookingMinutes} >= ${t.minBookingMinutes}`),
    check("spaces_advance_positive", sql`${t.maxAdvanceDays} > 0`),
    check("spaces_hold_positive", sql`${t.holdMinutes} > 0`),
    check("spaces_lat_range", sql`${t.lat} between -90 and 90`),
    check("spaces_lng_range", sql`${t.lng} between -180 and 180`),
  ],
);

export const spaceTranslations = pgTable(
  "space_translations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
  },
  (t) => [unique("space_translations_space_locale").on(t.spaceId, t.locale), check("space_translations_locale", sql`${t.locale} in ('en','ar')`)],
);

export const spaceImages = pgTable(
  "space_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    alt: text("alt").notNull().default(""),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("space_images_space_idx").on(t.spaceId, t.position)],
);

export const amenities = pgTable("amenities", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  nameEn: text("name_en").notNull(),
  nameAr: text("name_ar").notNull(),
  icon: text("icon").notNull().default(""),
});

export const spaceAmenities = pgTable(
  "space_amenities",
  {
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    amenityId: uuid("amenity_id")
      .notNull()
      .references(() => amenities.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.spaceId, t.amenityId] })],
);

export const spaceRules = pgTable(
  "space_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    text: text("text").notNull(),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("space_rules_space_idx").on(t.spaceId), check("space_rules_locale", sql`${t.locale} in ('en','ar')`)],
);

// Weekday 0 = Sunday. A day may have several rows (a lunch break), none means closed.
export const openingHours = pgTable(
  "opening_hours",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    weekday: smallint("weekday").notNull(),
    opensAt: time("opens_at").notNull(),
    closesAt: time("closes_at").notNull(),
  },
  (t) => [
    index("opening_hours_space_idx").on(t.spaceId, t.weekday),
    check("opening_hours_weekday", sql`${t.weekday} between 0 and 6`),
    check("opening_hours_order", sql`${t.closesAt} > ${t.opensAt}`),
  ],
);

export const floors = pgTable(
  "floors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    level: integer("level").notNull().default(0),
    // Size of the floor in metres. Positions of resources are measured from its top-left corner.
    widthM: doublePrecision("width_m").notNull(),
    depthM: doublePrecision("depth_m").notNull(),
  },
  (t) => [index("floors_space_idx").on(t.spaceId), check("floors_size_positive", sql`${t.widthM} > 0 and ${t.depthM} > 0`)],
);

export const resources = pgTable(
  "resources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    floorId: uuid("floor_id").references(() => floors.id, { onDelete: "set null" }),
    type: resourceTypeEnum("type").notNull(),
    name: text("name").notNull(),
    capacity: integer("capacity").notNull().default(1),
    // Where it sits on its floor: metres from the top-left corner, and a turn in degrees.
    x: doublePrecision("x"),
    y: doublePrecision("y"),
    rotation: integer("rotation").notNull().default(0),
    // Part of the room, for filtering and for the layout (window, middle, lounge, quiet).
    zone: text("zone"),
    active: boolean("active").notNull().default(true),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [
    index("resources_space_idx").on(t.spaceId, t.type),
    unique("resources_space_name").on(t.spaceId, t.name),
    check("resources_capacity_positive", sql`${t.capacity} > 0`),
    check("resources_rotation_range", sql`${t.rotation} between 0 and 359`),
  ],
);

export const rates = pgTable(
  "rates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    resourceId: uuid("resource_id")
      .notNull()
      .references(() => resources.id, { onDelete: "cascade" }),
    unit: rateUnitEnum("unit").notNull(),
    // Whole cents.
    priceCents: bigint("price_cents", { mode: "number" }).notNull(),
    currency: text("currency").notNull().default("USD"),
  },
  (t) => [unique("rates_resource_unit").on(t.resourceId, t.unit), check("rates_price_nonnegative", sql`${t.priceCents} >= 0`)],
);

export const offers = pgTable(
  "offers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    percentOff: integer("percent_off").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    active: boolean("active").notNull().default(true),
  },
  (t) => [
    index("offers_space_idx").on(t.spaceId),
    check("offers_percent_range", sql`${t.percentOff} between 1 and 100`),
    check("offers_dates_order", sql`${t.endsAt} > ${t.startsAt}`),
  ],
);
