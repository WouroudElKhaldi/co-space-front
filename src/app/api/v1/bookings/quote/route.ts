import { z } from "zod";
import { clientIp, json, parseQuery, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { createBookingBody } from "@/features/bookings/schema";
import { quoteBooking } from "@/features/bookings/service";

// The same fields as a booking, as a query string.
const quoteQuery = z.object({
  spaceSlug: z.string().min(1).max(100),
  roomId: z.string().uuid(),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  seats: z.coerce.number().int().min(1).max(500).default(1),
  unit: z.enum(["hour", "day"]).default("hour"),
  // Seat ids separated by commas: resourceIds=a,b
  resourceIds: z.string().max(40 * 500).optional(),
});

export const GET = route(async (request) => {
  await rateLimit(`quote:${clientIp(request)}`, { windowSeconds: 60, max: 120 });
  const body = (() => {
    const { resourceIds, ...rest } = parseQuery(request, quoteQuery);
    return createBookingBody.parse({ ...rest, ...(resourceIds ? { resourceIds: resourceIds.split(",") } : {}) });
  })();
  return json(await quoteBooking({ body }));
});
