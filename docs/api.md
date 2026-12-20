# CoSpace API (v1)

Base path `/api/v1`. JSON in and out. Times are ISO 8601 instants; show them in the space's `timezone`.
Prices are whole cents with a `currency`. Sign-in is the cookie set by `/api/auth/*` (Better Auth).

## Errors
Every error has the same shape and the right status code:
```json
{ "error": { "code": "CONFLICT", "message": "That place was just taken", "details": null } }
```
`VALIDATION` 400, `UNAUTHENTICATED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404, `CONFLICT` 409, `RATE_LIMITED` 429 (with a `retry-after` header), `INTERNAL` 500.
A booking rule refusal is a 400 with `details.rule` (`in_the_past`, `too_far_ahead`, `too_short`, `too_long`, `outside_opening_hours`, `not_on_grid`, `over_capacity`, `bad_seat_count`, `room_inactive`, `bad_range`).
A thing you may not see is a 404, not a 403.

## Spaces (public)
- `GET /spaces?city=&q=&roomType=&locale=en|ar&limit=20&cursor=` returns `{ items, nextCursor }`. Each item: slug, name, description (in the locale), address, lat, lng, bookingMode, city, fromPriceCents, currency, roomTypes, rating {average,count}, cover.
- `GET /spaces/:slug` returns the whole space: translations (en, ar), amenities, houseRules, openingHours, gallery, floors[] with fixtures and rooms[] (type, nameEn/nameAr, x, y, width, depth in metres, capacity, bookingUnit seat|whole, bookingMode override, amenities, rates, images, resources[] with x, y, rotation, zone and their own rates), offers, rating. An unapproved space is only visible to its owner and admins.
- `GET /spaces/:slug/rooms/:roomId/availability?date=YYYY-MM-DD&seats=1&durationMinutes=` returns the start times of that local day: `{ date, timezone, durationMinutes, seats, totalPlaces, slots: [{ startsAt, endsAt, free, bookable, reason }] }`. `reason` is null, `full`, or a booking rule code. A slot with `bookable: true` will not be refused for the rules.

## Bookings (signed in)
- `POST /bookings` with header `Idempotency-Key` (8 to 100 letters, numbers, - or _; send a new one per attempt and reuse it on retry). Body `{ spaceSlug, roomId, startsAt, endsAt, seats = 1, unit = "hour" | "day", note? }`. A seat room takes `seats` places; a whole room is always 1. Returns 201 and the booking. `status` is `confirmed` (instant) or `held` (waiting for the owner until `holdExpiresAt`). 409 when the places are gone.
- `GET /bookings?limit=&cursor=` my bookings, newest first.
- `GET /bookings/:id` the member, the space owner or an admin. `GET /bookings/token/:token` finds a booking by its public token, same checks.
- `POST /bookings/:id/cancel` the member, the space owner or an admin. Not after the booking started.
- `POST /bookings/:id/decision` with `{ "action": "confirm" | "decline" }`. The space owner or an admin only (403 for the member).
- Statuses: held to confirmed, declined, expired or cancelled. Confirmed to cancelled. Nothing else.

## Limits
Reads of spaces: 120 per minute per address. Bookings: 20 per minute per user. Sign-in and the rest are in `src/lib/auth.ts`.

## Cron
`GET /api/cron/expire-holds` with `Authorization: Bearer $CRON_SECRET`, once a day. Holds also expire inside every booking.
