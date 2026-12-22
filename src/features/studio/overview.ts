import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import type { SessionUser } from "@/lib/http";
import { localeSchema } from "@/features/spaces/schema";

export const overviewQuery = z.object({ locale: localeSchema });

type Row = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0);

// The same short name the reviews list shows: the first name and the first letter of the last.
const shortName = (name: string) => {
  if (name === "Deleted user") return name;
  const [first = "", ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${[...last][0]}.` : first;
};

/** Owner, or a team member whose role holds the permission, for the spaces row s. */
const holds = (me: string, permission: string) =>
  sql`(s.owner_id = ${me} or exists (select 1 from space_members m join space_roles r on r.id = m.role_id where m.space_id = s.id and m.user_id = ${me} and ${permission} = any(r.permissions)))`;
const onTeam = (me: string) => sql`(s.owner_id = ${me} or exists (select 1 from space_members m where m.space_id = s.id and m.user_id = ${me}))`;

/**
 * Everything the studio start page shows, for the spaces the person owns and nobody else's: today, this week
 * (Monday to Sunday, on each space's own clock), what waits for an answer, the next arrivals and the latest reviews.
 * Three queries, however many spaces there are. Someone with no space gets zeros and empty lists.
 */
export async function studioOverview(input: { user: SessionUser; query: z.infer<typeof overviewQuery>; now?: Date }) {
  const me = input.user.id;
  const locale = input.query.locale;
  const now = (input.now ?? new Date()).toISOString();

  const [spaceRows, upcomingRows, reviewRows] = await Promise.all([
    db.execute<Row>(sql`
      select s.slug, s.status, coalesce(t.name, te.name, s.slug) as name, c.name_en as "cityEn", c.name_ar as "cityAr",
        (select i.url from space_images i where i.space_id = s.id and i.room_id is null order by i.sort_order, i.id limit 1) as cover,
        r.average, r.count as "reviewCount",
        b.today, b.people, b.week, b.revenue, b.waiting, b.currency,
        ${holds(me, "bookings.view")} as "canBook", ${holds(me, "reports.view")} as "canReport"
      from spaces s
      join cities c on c.id = s.city_id
      left join space_translations t on t.space_id = s.id and t.locale = ${locale}
      left join space_translations te on te.space_id = s.id and te.locale = 'en'
      left join lateral (select round(avg(rating)::numeric, 1) as average, count(*)::int as count from reviews where space_id = s.id) r on true
      left join lateral (
        select
          count(*) filter (where status in ('held', 'confirmed') and (starts_at at time zone s.timezone)::date = (${now}::timestamptz at time zone s.timezone)::date)::int as today,
          coalesce(sum(seats) filter (where status in ('held', 'confirmed') and (starts_at at time zone s.timezone)::date = (${now}::timestamptz at time zone s.timezone)::date), 0)::int as people,
          count(*) filter (where status in ('held', 'confirmed') and date_trunc('week', starts_at at time zone s.timezone) = date_trunc('week', ${now}::timestamptz at time zone s.timezone))::int as week,
          coalesce(sum(price_cents) filter (where status = 'confirmed' and date_trunc('week', starts_at at time zone s.timezone) = date_trunc('week', ${now}::timestamptz at time zone s.timezone)), 0)::bigint as revenue,
          count(*) filter (where status = 'held' and hold_expires_at > ${now}::timestamptz and starts_at > ${now}::timestamptz)::int as waiting,
          (array_agg(currency order by created_at desc))[1] as currency
        from bookings where space_id = s.id
      ) b on true
      where ${onTeam(me)} and s.status not in ('archived', 'draft')
      order by s.created_at, s.slug
    `),
    db.execute<Row>(sql`
      select b.id, s.slug as "spaceSlug", coalesce(t.name, te.name, s.slug) as "spaceName", u.name as "memberName",
        coalesce(${locale === "ar" ? sql`r.name_ar,` : sql``} r.name_en) as "roomName", b.starts_at as "startsAt", b.ends_at as "endsAt", b.seats as people, b.status
      from bookings b
      join spaces s on s.id = b.space_id and ${holds(me, "bookings.view")} and s.status not in ('archived', 'draft')
      join "user" u on u.id = b.user_id
      join rooms r on r.id = b.room_id
      left join space_translations t on t.space_id = s.id and t.locale = ${locale}
      left join space_translations te on te.space_id = s.id and te.locale = 'en'
      where b.ends_at > ${now}::timestamptz and (b.status = 'confirmed' or (b.status = 'held' and b.hold_expires_at > ${now}::timestamptz))
      order by b.starts_at, b.id
      limit 8
    `),
    db.execute<Row>(sql`
      select s.slug as "spaceSlug", coalesce(t.name, te.name, s.slug) as "spaceName", rv.rating, rv.body as text, u.name as "memberName", rv.created_at as "createdAt"
      from reviews rv
      join spaces s on s.id = rv.space_id and ${holds(me, "reports.view")} and s.status not in ('archived', 'draft')
      join "user" u on u.id = rv.user_id
      left join space_translations t on t.space_id = s.id and t.locale = ${locale}
      left join space_translations te on te.space_id = s.id and te.locale = 'en'
      order by rv.created_at desc, rv.id
      limit 3
    `),
  ]);

  const spaces = spaceRows.rows.map((r) => ({
    slug: r.slug as string,
    name: r.name as string,
    status: r.status as string,
    coverUrl: (r.cover as string | null) ?? null,
    city: { nameEn: r.cityEn as string, nameAr: (r.cityAr as string | null) ?? (r.cityEn as string) },
    rating: r.average === null ? null : Number(r.average),
    reviewCount: num(r.reviewCount),
    canReport: Boolean(r.canReport),
    todayBookings: r.canBook ? num(r.today) : 0,
    todayPeople: r.canBook ? num(r.people) : 0,
    weekBookings: r.canBook ? num(r.week) : 0,
    // Earnings need reports.view; without it the figure is null, not zero.
    weekRevenueCents: r.canReport ? num(r.revenue) : (null as number | null),
    waitingForAnswer: r.canBook ? num(r.waiting) : 0,
    currency: (r.currency as string | null) ?? "USD",
  }));
  const sum = (key: "todayBookings" | "todayPeople" | "weekBookings" | "waitingForAnswer") => spaces.reduce((n, x) => n + x[key], 0);
  const earned = spaces.some((x) => x.canReport) ? spaces.reduce((n, x) => n + (x.weekRevenueCents ?? 0), 0) : null;

  return {
    currency: spaces.find((x) => (x.weekRevenueCents ?? 0) > 0)?.currency ?? spaces[0]?.currency ?? "USD",
    totals: { todayBookings: sum("todayBookings"), todayPeople: sum("todayPeople"), weekBookings: sum("weekBookings"), weekRevenueCents: earned, waitingForAnswer: sum("waitingForAnswer") },
    spaces: spaces.map(({ todayPeople: _people, currency: _currency, canReport: _report, ...rest }) => rest),
    upcoming: upcomingRows.rows.map((r) => ({
      id: r.id as string,
      spaceSlug: r.spaceSlug as string,
      spaceName: r.spaceName as string,
      memberName: r.memberName as string,
      roomName: r.roomName as string,
      startsAt: new Date(r.startsAt as string | Date).toISOString(),
      endsAt: new Date(r.endsAt as string | Date).toISOString(),
      people: num(r.people),
      status: r.status as string,
    })),
    reviews: reviewRows.rows.map((r) => ({
      spaceSlug: r.spaceSlug as string,
      spaceName: r.spaceName as string,
      rating: num(r.rating),
      text: (r.text as string) ?? "",
      memberName: shortName(r.memberName as string),
      createdAt: new Date(r.createdAt as string | Date).toISOString(),
    })),
  };
}
