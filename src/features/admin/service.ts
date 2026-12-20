import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { notFound } from "@/lib/errors";
import type { SessionUser } from "@/lib/http";

type Row = Record<string, unknown>;

/**
 * Numbers for the admin desk: the last 14 days (Beirut days, today last), totals, and the five busiest spaces of the last 30 days.
 * A "booking" is any booking made that day; a "request" is one of them that needed the owner's answer.
 */
export async function adminStats(input: { user: SessionUser }) {
  if (input.user.role !== "admin") throw notFound("Not found");

  const days = await db.execute<Row>(sql`
    with d as (
      select generate_series((now() at time zone 'Asia/Beirut')::date - 13, (now() at time zone 'Asia/Beirut')::date, interval '1 day')::date as day
    )
    select to_char(d.day, 'YYYY-MM-DD') as date,
      (select count(*)::int from "user" u where (u.created_at at time zone 'Asia/Beirut')::date = d.day) as signups,
      (select count(*)::int from bookings b where (b.created_at at time zone 'Asia/Beirut')::date = d.day) as bookings,
      (select count(*)::int from bookings b where (b.created_at at time zone 'Asia/Beirut')::date = d.day and b.booking_mode = 'approval') as requests,
      (select count(*)::int from spaces s where (s.created_at at time zone 'Asia/Beirut')::date = d.day) as "spacesSubmitted"
    from d order by d.day
  `);

  const totals = await db.execute<Row>(sql`
    select
      (select count(*)::int from "user") as users,
      (select count(*)::int from spaces where status = 'approved') as "approvedSpaces",
      (select count(*)::int from bookings where status in ('held', 'confirmed') and starts_at >= date_trunc('week', now() at time zone 'Asia/Beirut') at time zone 'Asia/Beirut' and starts_at < (date_trunc('week', now() at time zone 'Asia/Beirut') + interval '7 days') at time zone 'Asia/Beirut') as "bookingsThisWeek",
      (select count(*)::int from bookings where status in ('held', 'confirmed') and starts_at >= (date_trunc('week', now() at time zone 'Asia/Beirut') - interval '7 days') at time zone 'Asia/Beirut' and starts_at < date_trunc('week', now() at time zone 'Asia/Beirut') at time zone 'Asia/Beirut') as "bookingsLastWeek"
  `);

  const topSpaces = await db.execute<Row>(sql`
    select s.slug, coalesce(en.name, s.slug) as "nameEn", coalesce(ar.name, en.name, s.slug) as "nameAr", count(b.id)::int as bookings
    from bookings b
    join spaces s on s.id = b.space_id
    left join space_translations en on en.space_id = s.id and en.locale = 'en'
    left join space_translations ar on ar.space_id = s.id and ar.locale = 'ar'
    where b.status in ('held', 'confirmed') and b.created_at >= now() - interval '30 days'
    group by s.slug, en.name, ar.name
    order by count(b.id) desc, s.slug
    limit 5
  `);

  return { timezone: "Asia/Beirut", days: days.rows, totals: totals.rows[0], topSpaces: topSpaces.rows };
}
