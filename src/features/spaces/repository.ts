import { and, asc, eq, gt, ilike, inArray, sql } from "drizzle-orm";
import { db } from "@/db/client";
import * as s from "@/db/schema";

// Database queries only. Every query names the columns it returns, so a private field (an owner's email,
// a password hash) cannot slip into a response by accident.

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function listApproved(filters: { city?: string; q?: string; roomType?: string; locale: string; limit: number; afterSlug?: string; savedBy?: string }) {
  const roomTypeFilter = filters.roomType
    ? sql`exists (select 1 from rooms r join floors f on f.id = r.floor_id where f.space_id = ${s.spaces.id} and r.active and r.type = ${filters.roomType})`
    : undefined;
  return db
    .select({
      id: s.spaces.id,
      slug: s.spaces.slug,
      address: s.spaces.address,
      lat: s.spaces.lat,
      lng: s.spaces.lng,
      bookingMode: s.spaces.bookingMode,
      timezone: s.spaces.timezone,
      citySlug: s.cities.slug,
      cityNameEn: s.cities.nameEn,
      cityNameAr: s.cities.nameAr,
      name: s.spaceTranslations.name,
      description: s.spaceTranslations.description,
    })
    .from(s.spaces)
    .innerJoin(s.cities, eq(s.cities.id, s.spaces.cityId))
    .leftJoin(s.spaceTranslations, and(eq(s.spaceTranslations.spaceId, s.spaces.id), eq(s.spaceTranslations.locale, filters.locale)))
    .where(
      and(
        eq(s.spaces.status, "approved"),
        filters.city ? eq(s.cities.slug, filters.city) : undefined,
        filters.q ? ilike(s.spaceTranslations.name, `%${escapeLike(filters.q)}%`) : undefined,
        filters.afterSlug ? gt(s.spaces.slug, filters.afterSlug) : undefined,
        roomTypeFilter,
        filters.savedBy ? sql`exists (select 1 from saved_spaces v where v.space_id = ${s.spaces.id} and v.user_id = ${filters.savedBy})` : undefined,
      ),
    )
    .orderBy(asc(s.spaces.slug))
    .limit(filters.limit + 1);
}

/** Lowest hourly price, the room types on offer, and the rating, for a set of spaces. */
export async function summaries(spaceIds: string[]) {
  if (spaceIds.length === 0) return { prices: [], ratings: [], covers: [] };
  const [prices, ratings, covers] = await Promise.all([
    db
      .select({
        spaceId: s.floors.spaceId,
        fromCents: sql<number>`min(${s.rates.priceCents})::bigint`.mapWith(Number),
        currency: sql<string>`min(${s.rates.currency})`,
        roomTypes: sql<string[]>`array_agg(distinct ${s.rooms.type}::text)`,
      })
      .from(s.rooms)
      .innerJoin(s.floors, eq(s.floors.id, s.rooms.floorId))
      .leftJoin(s.rates, and(eq(s.rates.roomId, s.rooms.id), eq(s.rates.unit, "hour")))
      .where(and(inArray(s.floors.spaceId, spaceIds), eq(s.rooms.active, true)))
      .groupBy(s.floors.spaceId),
    db
      .select({
        spaceId: s.reviews.spaceId,
        average: sql<number>`round(avg(${s.reviews.rating})::numeric, 1)`.mapWith(Number),
        count: sql<number>`count(*)::int`,
      })
      .from(s.reviews)
      .where(inArray(s.reviews.spaceId, spaceIds))
      .groupBy(s.reviews.spaceId),
    // Photos of the main gallery first, then of the rooms; the service keeps the first few of each space.
    db
      .select({ spaceId: s.spaceImages.spaceId, url: s.spaceImages.url, altEn: s.spaceImages.altEn, altAr: s.spaceImages.altAr, roomId: s.spaceImages.roomId })
      .from(s.spaceImages)
      .where(inArray(s.spaceImages.spaceId, spaceIds))
      .orderBy(s.spaceImages.spaceId, sql`${s.spaceImages.roomId} is not null`, asc(s.spaceImages.sortOrder), asc(s.spaceImages.id)),
  ]);
  return { prices, ratings, covers };
}

export async function findBySlug(slug: string) {
  const [row] = await db
    .select({
      id: s.spaces.id,
      ownerId: s.spaces.ownerId,
      slug: s.spaces.slug,
      status: s.spaces.status,
      bookingMode: s.spaces.bookingMode,
      address: s.spaces.address,
      lat: s.spaces.lat,
      lng: s.spaces.lng,
      phone: s.spaces.phone,
      email: s.spaces.email,
      timezone: s.spaces.timezone,
      minBookingMinutes: s.spaces.minBookingMinutes,
      maxBookingMinutes: s.spaces.maxBookingMinutes,
      maxAdvanceDays: s.spaces.maxAdvanceDays,
      citySlug: s.cities.slug,
      cityNameEn: s.cities.nameEn,
      cityNameAr: s.cities.nameAr,
    })
    .from(s.spaces)
    .innerJoin(s.cities, eq(s.cities.id, s.spaces.cityId))
    .where(eq(s.spaces.slug, slug));
  return row ?? null;
}

/** Everything shown on a space page, in a few parallel queries. */
export async function detailParts(spaceId: string) {
  const [translations, amenityRows, rules, hours, images, floorRows, roomRows, roomAmenityRows, rateRows, resourceRows, offerRows, ratingRows] = await Promise.all([
    db.select({ locale: s.spaceTranslations.locale, name: s.spaceTranslations.name, description: s.spaceTranslations.description }).from(s.spaceTranslations).where(eq(s.spaceTranslations.spaceId, spaceId)),
    db
      .select({ slug: s.amenities.slug, nameEn: s.amenities.nameEn, nameAr: s.amenities.nameAr, icon: s.amenities.icon })
      .from(s.spaceAmenities)
      .innerJoin(s.amenities, eq(s.amenities.id, s.spaceAmenities.amenityId))
      .where(eq(s.spaceAmenities.spaceId, spaceId)),
    db.select({ locale: s.spaceRules.locale, text: s.spaceRules.text, position: s.spaceRules.position }).from(s.spaceRules).where(eq(s.spaceRules.spaceId, spaceId)).orderBy(asc(s.spaceRules.position)),
    db.select({ weekday: s.openingHours.weekday, opensAt: s.openingHours.opensAt, closesAt: s.openingHours.closesAt }).from(s.openingHours).where(eq(s.openingHours.spaceId, spaceId)).orderBy(asc(s.openingHours.weekday), asc(s.openingHours.opensAt)),
    db
      .select({ id: s.spaceImages.id, roomId: s.spaceImages.roomId, url: s.spaceImages.url, altEn: s.spaceImages.altEn, altAr: s.spaceImages.altAr, sortOrder: s.spaceImages.sortOrder })
      .from(s.spaceImages)
      .where(eq(s.spaceImages.spaceId, spaceId))
      .orderBy(asc(s.spaceImages.sortOrder)),
    db
      .select({ id: s.floors.id, nameEn: s.floors.nameEn, nameAr: s.floors.nameAr, level: s.floors.level, widthM: s.floors.widthM, depthM: s.floors.depthM, fixtures: s.floors.fixtures })
      .from(s.floors)
      .where(eq(s.floors.spaceId, spaceId))
      .orderBy(asc(s.floors.sortOrder)),
    db
      .select({
        id: s.rooms.id,
        floorId: s.rooms.floorId,
        type: s.rooms.type,
        nameEn: s.rooms.nameEn,
        nameAr: s.rooms.nameAr,
        x: s.rooms.x,
        y: s.rooms.y,
        width: s.rooms.width,
        depth: s.rooms.depth,
        capacity: s.rooms.capacity,
        bookingUnit: s.rooms.bookingUnit,
        bookingMode: s.rooms.bookingMode,
      })
      .from(s.rooms)
      .innerJoin(s.floors, eq(s.floors.id, s.rooms.floorId))
      .where(and(eq(s.floors.spaceId, spaceId), eq(s.rooms.active, true))),
    db
      .select({ roomId: s.roomAmenities.roomId, slug: s.amenities.slug, nameEn: s.amenities.nameEn, nameAr: s.amenities.nameAr, icon: s.amenities.icon })
      .from(s.roomAmenities)
      .innerJoin(s.amenities, eq(s.amenities.id, s.roomAmenities.amenityId))
      .innerJoin(s.rooms, eq(s.rooms.id, s.roomAmenities.roomId))
      .innerJoin(s.floors, eq(s.floors.id, s.rooms.floorId))
      .where(eq(s.floors.spaceId, spaceId)),
    db
      .select({ roomId: s.rates.roomId, resourceId: s.rates.resourceId, unit: s.rates.unit, priceCents: s.rates.priceCents, currency: s.rates.currency })
      .from(s.rates)
      .leftJoin(s.rooms, eq(s.rooms.id, s.rates.roomId))
      .leftJoin(s.resources, eq(s.resources.id, s.rates.resourceId))
      .innerJoin(s.floors, sql`${s.floors.id} = coalesce(${s.rooms.floorId}, (select r.floor_id from rooms r where r.id = ${s.resources.roomId}))`)
      .where(eq(s.floors.spaceId, spaceId)),
    db
      .select({ id: s.resources.id, roomId: s.resources.roomId, name: s.resources.name, x: s.resources.x, y: s.resources.y, rotation: s.resources.rotation, zone: s.resources.zone })
      .from(s.resources)
      .innerJoin(s.rooms, eq(s.rooms.id, s.resources.roomId))
      .innerJoin(s.floors, eq(s.floors.id, s.rooms.floorId))
      .where(and(eq(s.floors.spaceId, spaceId), eq(s.resources.active, true))),
    db
      .select({ id: s.offers.id, title: s.offers.title, description: s.offers.description, percentOff: s.offers.percentOff, startsAt: s.offers.startsAt, endsAt: s.offers.endsAt })
      .from(s.offers)
      .where(and(eq(s.offers.spaceId, spaceId), eq(s.offers.active, true), sql`${s.offers.endsAt} > now()`)),
    db
      .select({ average: sql<number>`coalesce(round(avg(${s.reviews.rating})::numeric, 1), 0)`.mapWith(Number), count: sql<number>`count(*)::int` })
      .from(s.reviews)
      .where(eq(s.reviews.spaceId, spaceId)),
  ]);
  return { translations, amenityRows, rules, hours, images, floorRows, roomRows, roomAmenityRows, rateRows, resourceRows, offerRows, rating: ratingRows[0]! };
}

export const openingHoursFor = (spaceIds: string[]) =>
  spaceIds.length === 0
    ? Promise.resolve([])
    : db.select({ spaceId: s.openingHours.spaceId, weekday: s.openingHours.weekday, opensAt: s.openingHours.opensAt, closesAt: s.openingHours.closesAt }).from(s.openingHours).where(inArray(s.openingHours.spaceId, spaceIds));

export const placeCounts = (spaceIds: string[]) =>
  spaceIds.length === 0
    ? Promise.resolve([])
    : db
        .select({ spaceId: s.floors.spaceId, places: sql<number>`count(*)::int` })
        .from(s.resources)
        .innerJoin(s.rooms, eq(s.rooms.id, s.resources.roomId))
        .innerJoin(s.floors, eq(s.floors.id, s.rooms.floorId))
        .where(and(inArray(s.floors.spaceId, spaceIds), eq(s.rooms.active, true), eq(s.resources.active, true)))
        .groupBy(s.floors.spaceId);

/** Occupancy (bookings and closures) that touches a window, for a set of spaces. An unanswered request that ran out is free. */
export const occupancyBetween = (spaceIds: string[], from: Date, to: Date, now: Date) =>
  spaceIds.length === 0
    ? Promise.resolve([])
    : db
        .select({ spaceId: s.floors.spaceId, startsAt: s.occupancy.startsAt, endsAt: s.occupancy.endsAt })
        .from(s.occupancy)
        .innerJoin(s.resources, eq(s.resources.id, s.occupancy.resourceId))
        .innerJoin(s.rooms, eq(s.rooms.id, s.resources.roomId))
        .innerJoin(s.floors, eq(s.floors.id, s.rooms.floorId))
        .leftJoin(s.bookings, eq(s.bookings.id, s.occupancy.bookingId))
        .where(
          and(
            inArray(s.floors.spaceId, spaceIds),
            eq(s.occupancy.active, true),
            sql`${s.occupancy.startsAt} < ${to} and ${s.occupancy.endsAt} > ${from}`,
            sql`not coalesce(${s.bookings.status} = 'held' and ${s.bookings.holdExpiresAt} <= ${now}, false)`,
          ),
        );

/** The photos of a space, gallery first and then room by room, with the room each one belongs to. */
export const photosOf = (spaceId: string, limit: number, offset: number, roomId?: string) =>
  db
    .select({
      id: s.spaceImages.id,
      url: s.spaceImages.url,
      altEn: s.spaceImages.altEn,
      altAr: s.spaceImages.altAr,
      sortOrder: s.spaceImages.sortOrder,
      roomId: s.spaceImages.roomId,
      roomNameEn: s.rooms.nameEn,
      roomNameAr: s.rooms.nameAr,
      roomType: s.rooms.type,
    })
    .from(s.spaceImages)
    .leftJoin(s.rooms, eq(s.rooms.id, s.spaceImages.roomId))
    .where(and(eq(s.spaceImages.spaceId, spaceId), roomId ? eq(s.spaceImages.roomId, roomId) : undefined))
    .orderBy(sql`${s.spaceImages.roomId} is not null`, asc(s.rooms.nameEn), asc(s.spaceImages.sortOrder), asc(s.spaceImages.id))
    .limit(limit + 1)
    .offset(offset);
