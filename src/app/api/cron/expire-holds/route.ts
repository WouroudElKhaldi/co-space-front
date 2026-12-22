import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { forbidden } from "@/lib/errors";
import { json, route } from "@/lib/http";
import { expireOldHolds } from "@/features/bookings/service";
import { cleanupOAuth } from "@/features/mcp/oauth";
import { refreshPublicPages } from "@/lib/refresh";
import { purgeOldRateLimits } from "@/lib/rate-limit";

// Daily cleanup (Vercel's free plan runs a cron once a day). Holds are also expired inside every booking,
// so this only tidies up places nobody asked for again, and old request counters.
export const GET = route(async (request) => {
  const expected = env.CRON_SECRET;
  const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const ok = expected !== undefined && given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) throw forbidden();
  refreshPublicPages(); // a new day, for the first visitor of the morning
  return json({ ...(await expireOldHolds()), rateLimitsRemoved: await purgeOldRateLimits(), ...(await cleanupOAuth()) });
});
