import { notFound } from "@/lib/errors";
import { decodeCursor, encodeCursor, type SessionUser } from "@/lib/http";
import { z } from "zod";
import { canViewSpace } from "./policy";
import * as repo from "./repository";
import type { ListSpacesQuery } from "./schema";

const cursorSchema = z.object({ slug: z.string() });

export async function listSpaces(query: ListSpacesQuery) {
  const after = decodeCursor(query.cursor, cursorSchema);
  const rows = await repo.listApproved({ ...query, afterSlug: after?.slug });
  const page = rows.slice(0, query.limit);
  const { prices, ratings, covers } = await repo.summaries(page.map((r) => r.id));
  return {
    items: page.map((r) => {
      const price = prices.find((p) => p.spaceId === r.id);
      const rating = ratings.find((p) => p.spaceId === r.id);
      const cover = covers.find((c) => c.spaceId === r.id);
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
        cover: cover ? { url: cover.url, altEn: cover.altEn, altAr: cover.altAr } : null,
      };
    }),
    nextCursor: rows.length > query.limit ? encodeCursor({ slug: page.at(-1)!.slug }) : null,
  };
}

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
