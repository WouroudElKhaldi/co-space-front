import { invalid } from "@/lib/errors";
import { json, parseBody, parseQuery, requireUser, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { requireMode } from "@/features/account/mode";
import { createBookingBody, idempotencyKey, listBookingsQuery } from "@/features/bookings/schema";
import { createBooking, listMyBookings } from "@/features/bookings/service";

export const GET = route(async (request) => {
  const user = await requireUser(request);
  return json(await listMyBookings(user, parseQuery(request, listBookingsQuery)));
});

export const POST = route(async (request) => {
  const user = await requireUser(request);
  await rateLimit(`book:${user.id}`, { windowSeconds: 60, max: 20 });
  const rawKey = request.headers.get("idempotency-key") ?? undefined;
  const key = rawKey === undefined ? undefined : idempotencyKey.safeParse(rawKey);
  if (key && !key.success) throw invalid("Idempotency-Key must be 8 to 100 letters, numbers, dashes or underscores");
  await requireMode(user.id, "booking");
  const body = await parseBody(request, createBookingBody);
  return json(await createBooking({ user, body, idempotencyKey: key?.data }), 201);
});
