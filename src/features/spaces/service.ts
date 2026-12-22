import { AppError, notFound } from "@/lib/errors";
import { localParts, timeToMinutes, zonedInstant } from "@/lib/time";
import { decodeCursor, encodeCursor, type SessionUser } from "@/lib/http";
import { z } from "zod";
import { canViewSpace } from "./policy";
import * as repo from "./repository";
import type { ListSpacesQuery } from "./schema";

const cursorSchema = z.object({ slug: z.string() });

const PHOTOS_PER_CARD = 4;
const HOUR = 60 * 60 * 1000;

type Hours = { spaceId: string; weekday: number; opensAt: string; closesAt: string };

/** How busy each opening hour of today is, from 0 (empty) to 1 (every place taken), in the space's own time zone. */
function busyToday(space: { id: string; timezone: string }, hours: Hours[], places: number, occupancy: { startsAt: Date; endsAt: Date }[], now: Date) {
  const today = localParts(now, space.timezone);
  const open = hours.filter((h) => h.weekday === today.weekday);
  if (places === 0 || open.length === 0) return [];
  const result: { hour: number; busy: number }[] = [];
  for (const interval of open) {
    for (let h = Math.floor(timeToMinutes(interval.opensAt) / 60); h * 60 < timeToMinutes(interval.closesAt); h++) {
      const start = zonedInstant(today.date, h * 60, space.timezone).getTime();
      const end = start + HOUR;
      const taken = occupancy.reduce((sum, o) => sum + Math.max(0, Math.min(o.endsAt.getTime(), end) - Math.max(o.startsAt.getTime(), start)) / HOUR, 0);
      result.push({ hour: h, busy: Math.round(Math.min(1, taken / places) * 100) / 100 });
    }
  }
  return result;
}

export async function listSpaces(query: ListSpacesQuery & { savedBy?: string }, now = new Date()) {
  const after = decodeCursor(query.cursor, cursorSchema);
  const rows = await repo.listApproved({ ...query, afterSlug: after?.slug });
  const page = rows.slice(0, query.limit);
  const ids = page.map((r) => r.id);
  const { prices, ratings, covers } = await repo.summaries(ids);
  // One window wide enough for every time zone, then each space picks its own day out of it.
  const [hours, placeRows, occupancy] = await Promise.all([
    repo.openingHoursFor(ids),
    repo.placeCounts(ids),
    repo.occupancyBetween(ids, new Date(now.getTime() - 36 * HOUR), new Date(now.getTime() + 36 * HOUR), now),
  ]);
  return {
    items: page.map((r) => {
      const price = prices.find((p) => p.spaceId === r.id);
      const rating = ratings.find((p) => p.spaceId === r.id);
      const photos = covers.filter((c) => c.spaceId === r.id).slice(0, PHOTOS_PER_CARD).map(({ spaceId: _s, roomId: _r, ...p }) => p);
      return {
        slug: r.slug,
        name: r.name ?? r.slug,
        description: r.description ?? "",
        address: r.address,
        lat: r.lat,
        lng: r.lng,
        bookingMode: r.bookingMode,
        city: { slug: r.citySlug, nameEn: r.cityNameEn, nameAr: r.cityNameAr },
        fromPriceCents: price?.fromCents ?? null,
        currency: price?.currency ?? "USD",
        roomTypes: price?.roomTypes ?? [],
        rating: { average: rating?.average ?? 0, count: rating?.count ?? 0 },
        cover: photos[0] ?? null,
        photos,
        busyToday: busyToday({ id: r.id, timezone: r.timezone }, hours.filter((h) => h.spaceId === r.id), placeRows.find((p) => p.spaceId === r.id)?.places ?? 0, occupancy.filter((o) => o.spaceId === r.id), now),
      };
    }),
    nextCursor: rows.length > query.limit ? encodeCursor({ slug: page.at(-1)!.slug }) : null,
  };
}

/** A live space, or null when there is none. Any other error is passed on, so a kept page is never replaced by an empty one. */
export const getPublicSpace = (slug: string) =>
  getSpaceDetail(slug, null).catch((error: unknown) => {
    if (error instanceof AppError && error.code === "NOT_FOUND") return null;
    throw error;
  });

export async function getSpaceDetail(slug: string, viewer: SessionUser | null) {
  const space = await repo.findBySlug(slug);
  // A space the viewer may not see looks exactly like one that does not exist.
  if (!space || !canViewSpace(viewer, space)) throw notFound("Space not found");
  const p = await repo.detailParts(space.id);

  const rooms = p.roomRows.map((room) => ({
    ...room,
    amenities: p.roomAmenityRows.filter((a) => a.roomId === room.id).map(({ roomId: _roomId, ...a }) => a),
    rates: p.rateRows.filter((r) => r.roomId === room.id).map(({ roomId: _r, resourceId: _x, ...r }) => r),
    resources: p.resourceRows
      .filter((r) => r.roomId === room.id)
      .map(({ roomId: _roomId, ...r }) => ({ ...r, rates: p.rateRows.filter((x) => x.resourceId === r.id).map(({ roomId: _a, resourceId: _b, ...x }) => x) })),
    images: p.images.filter((i) => i.roomId === room.id),
  }));

  return {
    slug: space.slug,
    status: space.status,
    bookingMode: space.bookingMode,
    address: space.address,
    lat: space.lat,
    lng: space.lng,
    phone: space.phone,
    email: space.email,
    timezone: space.timezone,
    rules: { minBookingMinutes: space.minBookingMinutes, maxBookingMinutes: space.maxBookingMinutes, maxAdvanceDays: space.maxAdvanceDays },
    city: { slug: space.citySlug, nameEn: space.cityNameEn, nameAr: space.cityNameAr },
    translations: p.translations,
    amenities: p.amenityRows,
    houseRules: p.rules,
    openingHours: p.hours,
    gallery: p.images.filter((i) => i.roomId === null),
    floors: p.floorRows.map((floor) => ({ ...floor, rooms: rooms.filter((r) => r.floorId === floor.id).map(({ floorId: _f, ...r }) => r) })),
    offers: p.offerRows,
    rating: p.rating,
  };
}

export async function listPhotos(slug: string, viewer: SessionUser | null, query: { limit: number; cursor?: string; roomId?: string }) {
  const space = await repo.findBySlug(slug);
  if (!space || !canViewSpace(viewer, space)) throw notFound("Space not found");
  const after = decodeCursor(query.cursor, z.object({ offset: z.number().int().min(0) }));
  const offset = after?.offset ?? 0;
  const rows = await repo.photosOf(space.id, query.limit, offset, query.roomId);
  return { items: rows.slice(0, query.limit), nextCursor: rows.length > query.limit ? encodeCursor({ offset: offset + query.limit }) : null };
}
