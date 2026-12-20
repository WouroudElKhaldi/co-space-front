import { randomBytes } from "node:crypto";
import { db } from "@/db/client";
import { sql } from "drizzle-orm";
import type { SessionUser } from "@/lib/http";
import { localParts, zonedInstant } from "@/lib/time";

// A small space for tests, with its own users, so tests never depend on the sample data.
// Every row carries the tag, and cleanup removes it all.

const q = async <T = Record<string, unknown>>(text: ReturnType<typeof sql>) => (await db.execute(text)).rows as T[];

export type Fixture = Awaited<ReturnType<typeof makeFixture>>;

export async function makeFixture() {
  const tag = `t${randomBytes(4).toString("hex")}`;
  const user = (suffix: string, role: SessionUser["role"]): SessionUser => ({ id: `${tag}-${suffix}`, name: suffix, email: `${tag}-${suffix}@fixture.test`, role, locale: "en" });
  const owner = user("owner", "owner");
  const otherOwner = user("other-owner", "owner");
  const member = user("member", "member");
  const otherMember = user("other-member", "member");
  const admin = user("admin", "admin");
  for (const u of [owner, otherOwner, member, otherMember, admin]) {
    await db.execute(sql`insert into "user" (id, name, email, role, email_verified) values (${u.id}, ${u.name}, ${u.email}, ${u.role}, true)`);
  }
  const [city] = await q<{ id: string }>(sql`insert into cities (slug, name_en, name_ar, lat, lng) values (${tag}, 'City', 'مدينة', 33, 35) returning id`);
  const makeSpace = async (slug: string, ownerId: string, status: string, mode: string) => {
    const [space] = await q<{ id: string }>(
      sql`insert into spaces (owner_id, city_id, slug, status, booking_mode, address, lat, lng) values (${ownerId}, ${city!.id}, ${slug}, ${status}, ${mode}, 'Somewhere', 33, 35) returning id`,
    );
    await db.execute(sql`insert into space_translations (space_id, locale, name, description) values (${space!.id}, 'en', ${`Space ${slug}`}, 'd'), (${space!.id}, 'ar', 'مساحة', 'و')`);
    for (let weekday = 0; weekday < 7; weekday++) {
      await db.execute(sql`insert into opening_hours (space_id, weekday, opens_at, closes_at) values (${space!.id}, ${weekday}, '08:00', '20:00')`);
    }
    return space!.id;
  };
  const spaceId = await makeSpace(tag, owner.id, "approved", "instant");
  const pendingId = await makeSpace(`${tag}-pending`, owner.id, "pending", "approval");
  const [floor] = await q<{ id: string }>(sql`insert into floors (space_id, name_en, name_ar, width_m, depth_m) values (${spaceId}, 'F', 'ط', 20, 20) returning id`);

  const makeRoom = async (type: string, name: string, capacity: number, unit: string, mode: string | null, seatCount: number, x: number) => {
    const [room] = await q<{ id: string }>(
      sql`insert into rooms (floor_id, type, name_en, name_ar, x, y, width, depth, capacity, booking_unit, booking_mode)
          values (${floor!.id}, ${type}, ${name}, 'غ', ${x}, 0, 5, 5, ${capacity}, ${unit}, ${mode}) returning id`,
    );
    const resources: string[] = [];
    for (let i = 1; i <= seatCount; i++) {
      const [r] = await q<{ id: string }>(sql`insert into resources (room_id, name) values (${room!.id}, ${unit === "seat" ? `Seat ${i}` : name}) returning id`);
      resources.push(r!.id);
    }
    return { id: room!.id, resources };
  };
  const lounge = await makeRoom("shared_lounge", "Lounge", 4, "seat", null, 4, 0);
  const meeting = await makeRoom("meeting_room", "Meeting", 6, "whole", null, 1, 6);
  const hall = await makeRoom("event_hall", "Hall", 50, "whole", "approval", 1, 12);
  await db.execute(sql`insert into rates (room_id, unit, price_cents) values (${lounge.id}, 'hour', 500), (${lounge.id}, 'day', 2000), (${meeting.id}, 'hour', 2000), (${hall.id}, 'hour', 10000)`);
  // The first seat of the lounge costs more than the room's price.
  await db.execute(sql`insert into rates (resource_id, unit, price_cents) values (${lounge.resources[0]!}, 'hour', 800)`);

  return {
    tag,
    slug: tag,
    pendingSlug: `${tag}-pending`,
    spaceId,
    pendingId,
    lounge,
    meeting,
    hall,
    users: { owner, otherOwner, member, otherMember, admin },
    async cleanup() {
      await db.execute(sql`delete from audit_log where actor_id like ${`${tag}-%`}`);
      await db.execute(sql`delete from notifications where user_id like ${`${tag}-%`}`);
      await db.execute(sql`delete from bookings where user_id like ${`${tag}-%`}`);
      await db.execute(sql`delete from spaces where city_id = ${city!.id}`);
      await db.execute(sql`delete from cities where id = ${city!.id}`);
      await db.execute(sql`delete from "user" where id like ${`${tag}-%`}`);
    },
  };
}

/** The local date (in Beirut) that many days from now. */
export const dayFromNow = (days: number) => localParts(new Date(Date.now() + days * 24 * 60 * 60 * 1000), "Asia/Beirut").date;
/** A time on that day, as an instant in Beirut time. */
export const at = (date: string, hour: number, minute = 0) => zonedInstant(date, hour * 60 + minute, "Asia/Beirut");
