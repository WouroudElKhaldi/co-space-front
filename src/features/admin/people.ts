import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import { mySpaces } from "@/features/listing/service";
import { type overviewQuery, studioOverview } from "@/features/studio/overview";
import { notFound } from "@/lib/errors";
import { decodeCursor, encodeCursor, pageQuery, type SessionUser } from "@/lib/http";

// The admin's view of the people on the site: who books, who owns spaces, and any owner's studio.

export const listPeopleQuery = pageQuery.extend({ kind: z.enum(["owners", "members"]).default("owners"), q: z.string().trim().max(100).default("") });

const cursorSchema = z.object({ at: z.string().max(40), id: z.string() });

function requireAdmin(user: SessionUser) {
  if (user.role !== "admin") throw notFound("Not found");
}

/** An owner is anyone who has sent in a space, or was made an owner. Drafts stay private to the person writing them. */
const isOwner = sql`(u.role = 'owner' or exists (select 1 from spaces x where x.owner_id = u.id and x.status <> 'draft'))`;

type PersonRow = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role: "member" | "owner" | "admin";
  createdAt: string;
  bookings: number;
  spaces: { slug: string; name: string; status: "pending" | "approved" | "rejected" | "archived" }[];
};

const personColumns = sql`u.id, u.name, u.email, u.email_verified as "emailVerified", u.role, u.created_at::text as "createdAt",
  (select count(*)::int from bookings b where b.user_id = u.id) as bookings,
  coalesce((
    select json_agg(json_build_object('slug', x.slug, 'name', coalesce(t.name, x.slug), 'status', x.status) order by x.created_at, x.slug)
    from spaces x left join space_translations t on t.space_id = x.id and t.locale = 'en'
    where x.owner_id = u.id and x.status <> 'draft'
  ), '[]'::json) as spaces`;

const person = (r: PersonRow) => ({ ...r, createdAt: new Date(r.createdAt).toISOString() });

/** People, newest first. Accounts that were deleted are left out. */
export async function listPeople(input: { user: SessionUser; query: z.infer<typeof listPeopleQuery> }) {
  requireAdmin(input.user);
  const { kind, q, limit, cursor } = input.query;
  const after = decodeCursor(cursor, cursorSchema);
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const { rows } = await db.execute<PersonRow>(sql`
    select ${personColumns}
    from "user" u
    where u.email not like '%@deleted.invalid'
      and ${kind === "owners" ? isOwner : sql`not ${isOwner}`}
      ${q ? sql`and (u.name ilike ${like} or u.email ilike ${like} or exists (select 1 from spaces x join space_translations t on t.space_id = x.id where x.owner_id = u.id and x.status <> 'draft' and t.name ilike ${like}))` : sql``}
      ${after ? sql`and (u.created_at, u.id) < (${after.at}::timestamptz, ${after.id})` : sql``}
    order by u.created_at desc, u.id desc
    limit ${limit + 1}
  `);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return { items: page.map(person), nextCursor: rows.length > limit && last ? encodeCursor({ at: last.createdAt, id: last.id }) : null };
}

async function findPerson(user: SessionUser, id: string) {
  requireAdmin(user);
  const { rows } = await db.execute<PersonRow>(sql`select ${personColumns} from "user" u where u.id = ${id} and u.email not like '%@deleted.invalid'`);
  if (!rows[0]) throw notFound("Person not found");
  return rows[0];
}

/** The start page of someone's studio, as they see it. */
export async function personOverview(input: { user: SessionUser; id: string; query: z.infer<typeof overviewQuery> }) {
  const found = await findPerson(input.user, input.id);
  return { person: person(found), ...(await studioOverview({ user: { ...input.user, id: found.id, role: found.role }, query: input.query })) };
}

/** The same list as the person's own "my spaces", without drafts. */
export async function personSpaces(input: { user: SessionUser; id: string }) {
  const found = await findPerson(input.user, input.id);
  const { items } = await mySpaces({ ...input.user, id: found.id, role: found.role });
  return { items: items.filter((x) => x.status !== "draft") };
}

/** Whose space this is, for an admin who opened its studio. */
export async function spaceOwner(input: { user: SessionUser; slug: string }) {
  requireAdmin(input.user);
  const [row] = await db
    .select({ slug: s.spaces.slug, name: s.spaceTranslations.name, ownerId: s.user.id, ownerName: s.user.name })
    .from(s.spaces)
    .innerJoin(s.user, eq(s.user.id, s.spaces.ownerId))
    .leftJoin(s.spaceTranslations, and(eq(s.spaceTranslations.spaceId, s.spaces.id), eq(s.spaceTranslations.locale, "en")))
    .where(and(eq(s.spaces.slug, input.slug), ne(s.spaces.status, "draft")));
  if (!row) throw notFound("Space not found");
  return { slug: row.slug, name: row.name ?? row.slug, owner: { id: row.ownerId, name: row.ownerName } };
}
