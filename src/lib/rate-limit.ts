import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { rateLimited } from "./errors";

/**
 * Counts requests per key in the database, so every server instance shares the count.
 * Throws a 429 (with retry-after) once `max` requests were made inside `windowSeconds`.
 */
export async function rateLimit(key: string, options: { windowSeconds: number; max: number }): Promise<void> {
  const now = Date.now();
  const windowMs = options.windowSeconds * 1000;
  // One atomic statement: start a new window if the old one ended, otherwise count one more.
  const result = await db.execute<{ count: number; last_request: string }>(sql`
    insert into rate_limit (id, key, count, last_request)
    values (${`app:${key}`}, ${`app:${key}`}, 1, ${now})
    on conflict (key) do update set
      count = case when rate_limit.last_request < ${now - windowMs} then 1 else rate_limit.count + 1 end,
      last_request = case when rate_limit.last_request < ${now - windowMs} then ${now} else rate_limit.last_request end
    returning count, last_request`);
  const row = result.rows[0]!;
  if (row.count > options.max) {
    throw rateLimited(Math.max(1, Math.ceil((Number(row.last_request) + windowMs - now) / 1000)));
  }
}

/** Removes counters nobody has touched for two days (the daily cron calls this). */
export async function purgeOldRateLimits(now = Date.now()): Promise<number> {
  const result = await db.execute(sql`delete from rate_limit where last_request < ${now - 2 * 24 * 60 * 60 * 1000}`);
  return result.rowCount ?? 0;
}
