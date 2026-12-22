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
  uniqueIndex,
  uuid,
  bigint,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { customType } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });
import { user } from "./auth";

export const spaceStatusEnum = pgEnum("space_status", ["draft", "pending", "approved", "rejected", "archived"]);
export const bookingModeEnum = pgEnum("booking_mode", ["instant", "approval"]);
export const roomTypeEnum = pgEnum("room_type", [
  "open_area",
  "shared_lounge",
  "private_lounge",
  "zoom_pod",
  "meeting_room",
  "workshop_room",
  "event_hall",
  "solo_room",
]);
// seat: one resource per seat, a guest asks for N seats. whole: the room is one resource.
export const bookingUnitEnum = pgEnum("booking_unit", ["seat", "whole"]);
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
    // Why an admin turned the space down, shown to its owner.
    reviewNote: text("review_note"),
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
    // Null means the main gallery of the space.
    roomId: uuid("room_id").references(() => rooms.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    altEn: text("alt_en").notNull().default(""),
    altAr: text("alt_ar").notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("space_images_space_idx").on(t.spaceId, t.sortOrder), index("space_images_room_idx").on(t.roomId)],
);

// Photos kept in the database until a Blob store is set up; served by /api/v1/photos/:id.
export const photoFiles = pgTable("photo_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  spaceId: uuid("space_id")
    .notNull()
    .references(() => spaces.id, { onDelete: "cascade" }),
  mimeType: text("mime_type").notNull(),
  bytes: bytea("bytes").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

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
    nameEn: text("name_en").notNull(),
    nameAr: text("name_ar").notNull(),
    // Can be negative for a basement.
    level: integer("level").notNull().default(0),
    sortOrder: integer("sort_order").notNull().default(0),
    // Goes up by one on every save, so a save made from an old copy of the floor can be refused.
    version: integer("version").notNull().default(1),
    // Size of the floor in metres. Everything on the floor is measured from its top-left corner.
    widthM: doublePrecision("width_m").notNull(),
    depthM: doublePrecision("depth_m").notNull(),
    // Things that cannot be booked: doors, stairs, lifts, toilets, kitchen, plants, windows.
    // A list of { kind, x, y, width, depth, rotation }, validated by src/features/spaces/floor-plan.ts.
    fixtures: jsonb("fixtures").$type<unknown[]>().notNull().default([]),
  },
  (t) => [
    index("floors_space_idx").on(t.spaceId, t.sortOrder),
    unique("floors_space_level").on(t.spaceId, t.level),
    check("floors_size_positive", sql`${t.widthM} > 0 and ${t.depthM} > 0`),
    check("floors_fixtures_array", sql`jsonb_typeof(${t.fixtures}) = 'array'`),
  ],
);

// A part of a floor that people book: a lounge, a pod, a meeting room, an event hall...
export const rooms = pgTable(
  "rooms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    floorId: uuid("floor_id")
      .notNull()
      .references(() => floors.id, { onDelete: "cascade" }),
    type: roomTypeEnum("type").notNull(),
    nameEn: text("name_en").notNull(),
    nameAr: text("name_ar").notNull(),
    // Rectangle on the floor, in metres from its top-left corner.
    x: doublePrecision("x").notNull(),
    y: doublePrecision("y").notNull(),
    width: doublePrecision("width").notNull(),
    depth: doublePrecision("depth").notNull(),
    capacity: integer("capacity").notNull(),
    bookingUnit: bookingUnitEnum("booking_unit").notNull(),
    // Overrides the space's mode, so an event hall can need approval while desks are instant.
    bookingMode: bookingModeEnum("booking_mode"),
    active: boolean("active").notNull().default(true),
  },
  (t) => [
    index("rooms_floor_idx").on(t.floorId),
    check("rooms_size_positive", sql`${t.width} > 0 and ${t.depth} > 0`),
    check("rooms_position_nonnegative", sql`${t.x} >= 0 and ${t.y} >= 0`),
    check("rooms_capacity_positive", sql`${t.capacity} >= 1`),
    check("rooms_solo_is_one", sql`${t.type} <> 'solo_room' or ${t.capacity} = 1`),
  ],
);

export const roomAmenities = pgTable(
  "room_amenities",
  {
    roomId: uuid("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    amenityId: uuid("amenity_id")
      .notNull()
      .references(() => amenities.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.roomId, t.amenityId] })],
);

// What a booking takes: one per seat (a seat room) or one for the whole room.
// Seat resources of a lounge are not numbered for the guest; the service takes N free ones under a lock.
export const resources = pgTable(
  "resources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    roomId: uuid("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // Where a seat sits, in metres from the floor's top-left corner, and a turn in degrees.
    x: doublePrecision("x"),
    y: doublePrecision("y"),
    rotation: integer("rotation").notNull().default(0),
    // Part of the room, for filtering (window, middle, lounge, quiet).
    zone: text("zone"),
    active: boolean("active").notNull().default(true),
  },
  (t) => [
    index("resources_room_idx").on(t.roomId),
    unique("resources_room_name").on(t.roomId, t.name),
    check("resources_rotation_range", sql`${t.rotation} between 0 and 359`),
  ],
);

// A price belongs to a room, or to one resource to override the room's price.
export const rates = pgTable(
  "rates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    roomId: uuid("room_id").references(() => rooms.id, { onDelete: "cascade" }),
    resourceId: uuid("resource_id").references(() => resources.id, { onDelete: "cascade" }),
    unit: rateUnitEnum("unit").notNull(),
    // Whole cents.
    priceCents: bigint("price_cents", { mode: "number" }).notNull(),
    currency: text("currency").notNull().default("USD"),
  },
  (t) => [
    uniqueIndex("rates_room_unit").on(t.roomId, t.unit).where(sql`${t.roomId} is not null`),
    uniqueIndex("rates_resource_unit").on(t.resourceId, t.unit).where(sql`${t.resourceId} is not null`),
    check("rates_one_owner", sql`(${t.roomId} is null) <> (${t.resourceId} is null)`),
    check("rates_price_nonnegative", sql`${t.priceCents} >= 0`),
  ],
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
