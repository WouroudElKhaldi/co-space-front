// Bookings and events for the demo spaces, so the floor plans show taken seats and the calendar is full.
import { and, eq, gt, inArray, like } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { randomBytes, randomUUID } from "node:crypto";
import { addDays, localParts, timeToMinutes, zonedInstant } from "../lib/time";
import * as s from "./schema/index";
import { eventTemplates } from "./seed-activity";

type Db = NodePgDatabase<typeof s>;
const tz = "Asia/Beirut";
const DAYS = 42;

export const guests = ["Lina Khoury", "Omar Fares", "Sara Mansour", "Jad Nassar", "Rana Aoun", "Hadi Sleiman", "Tala Rizk", "Ziad Karam", "Yara Daher", "Marc Ghanem", "Dana Itani", "Fadi Barakat"].map((name, i) => ({
  id: `demo-u-guest${i}`,
  name,
  email: `demo-guest${i}@cospace.test`,
}));

const moreEvents: typeof eventTemplates = [
  { kind: "learn", en: "Build your first website", ar: "أنشئ موقعك الأول", descEn: "From an empty folder to a page online, step by step.", descAr: "من مجلد فارغ إلى صفحة على الإنترنت، خطوة بخطوة.", hours: 3, start: 15, capacity: 16 },
  { kind: "talk", en: "Pricing your work", ar: "كيف تسعّر عملك", descEn: "What to ask for, and how to say it without blinking.", descAr: "ماذا تطلب، وكيف تقوله بثقة.", hours: 1, start: 17, capacity: 30 },
  { kind: "social", en: "Board games after work", ar: "ألعاب طاولة بعد العمل", descEn: "We bring the games, you bring the rivalry.", descAr: "الألعاب علينا والمنافسة عليكم.", hours: 2, start: 17, capacity: 20 },
  { kind: "quiet", en: "Morning pages", ar: "كتابة الصباح", descEn: "Write for an hour before the day starts asking for things.", descAr: "ساعة كتابة قبل أن يبدأ اليوم بطلباته.", hours: 1, start: 9, capacity: 12 },
  { kind: "learn", en: "Public speaking for shy people", ar: "التحدّث أمام الناس للخجولين", descEn: "Small group, short exercises, no microphones.", descAr: "مجموعة صغيرة وتمارين قصيرة، بلا ميكروفون.", hours: 2, start: 16, capacity: 14 },
  { kind: "talk", en: "Working with clients abroad", ar: "العمل مع عملاء في الخارج", descEn: "Contracts, time zones and getting paid.", descAr: "العقود وفروق التوقيت وتحصيل أجرك.", hours: 2, start: 17, capacity: 40 },
  { kind: "social", en: "Founders breakfast", ar: "فطور المؤسسين", descEn: "Manakish, coffee and honest stories.", descAr: "مناقيش وقهوة وقصص صادقة.", hours: 2, start: 9, capacity: 18 },
  { kind: "quiet", en: "Reading hour", ar: "ساعة قراءة", descEn: "Bring a book. Phones sleep in a basket.", descAr: "أحضر كتاباً، والهواتف تنام في سلة.", hours: 1, start: 16, capacity: 15 },
];

// The same numbers every time, so two databases get the same demo.
let seed = 77031;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
const pick = <T,>(list: T[]): T => list[Math.floor(rand() * list.length)]!;

async function inChunks<T>(rows: T[], save: (part: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += 500) await save(rows.slice(i, i + 500));
}

export async function addActivity(db: Db) {
  const now = new Date();
  const today = localParts(now, tz).date;
  const spaces = await db.select({ id: s.spaces.id, slug: s.spaces.slug, ownerId: s.spaces.ownerId, min: s.spaces.minBookingMinutes, max: s.spaces.maxBookingMinutes, ahead: s.spaces.maxAdvanceDays }).from(s.spaces).where(like(s.spaces.ownerId, "demo-u-owner%")).orderBy(s.spaces.slug);
  const ids = spaces.map((x) => x.id);
  const [hours, rooms, resources, rates, taken] = await Promise.all([
    db.select().from(s.openingHours).where(inArray(s.openingHours.spaceId, ids)),
    db.select({ id: s.rooms.id, spaceId: s.floors.spaceId, unit: s.rooms.bookingUnit }).from(s.rooms).innerJoin(s.floors, eq(s.floors.id, s.rooms.floorId)).where(inArray(s.floors.spaceId, ids)).orderBy(s.rooms.nameEn, s.rooms.id),
    db.select({ id: s.resources.id, roomId: s.resources.roomId }).from(s.resources).innerJoin(s.rooms, eq(s.rooms.id, s.resources.roomId)).innerJoin(s.floors, eq(s.floors.id, s.rooms.floorId)).where(inArray(s.floors.spaceId, ids)).orderBy(s.resources.name, s.resources.id),
    db.select({ roomId: s.rates.roomId, resourceId: s.rates.resourceId, cents: s.rates.priceCents }).from(s.rates).where(eq(s.rates.unit, "hour")),
    // What real visitors booked already stays theirs.
    db.select({ resourceId: s.occupancy.resourceId, startsAt: s.occupancy.startsAt, endsAt: s.occupancy.endsAt }).from(s.occupancy).where(and(eq(s.occupancy.active, true), gt(s.occupancy.endsAt, now))),
  ]);
  const busy = new Map<string, { from: number; to: number }[]>();
  const take = (id: string, from: Date, to: Date) => busy.set(id, [...(busy.get(id) ?? []), { from: +from, to: +to }]);
  for (const t of taken) take(t.resourceId, t.startsAt, t.endsAt);
  const isFree = (id: string, from: Date, to: Date) => !(busy.get(id) ?? []).some((b) => b.from < +to && b.to > +from);

  await db.insert(s.user).values(guests.map((g) => ({ ...g, emailVerified: true, role: "member" as const })));

  const bookings: (typeof s.bookings.$inferInsert)[] = [];
  const occupancy: (typeof s.occupancy.$inferInsert)[] = [];
  for (const space of spaces) {
    const own = rooms.filter((r) => r.spaceId === space.id);
    for (let d = 0; d < Math.min(DAYS, space.ahead); d++) {
      const date = addDays(today, d);
      const weekday = localParts(zonedInstant(date, 720, tz), tz).weekday;
      const open = hours.find((h) => h.spaceId === space.id && h.weekday === weekday);
      if (!open) continue;
      const opens = timeToMinutes(open.opensAt);
      const closes = timeToMinutes(open.closesAt);
      // Some days are nearly full and some are quiet; the coming two weeks are the busiest.
      const share = pick([0.15, 0.3, 0.45, 0.7]) * (d < 14 ? 1 : 0.5);
      for (const room of own) {
        const places = resources.filter((r) => r.roomId === room.id).map((r) => r.id);
        for (let n = Math.max(1, Math.round(places.length * share)); n > 0; n--) {
          if (room.unit === "whole" && rand() > share + 0.2) continue;
          const length = Math.min(space.max, Math.max(space.min, 60 * int(2, 5)));
          const last = closes - length;
          if (last < opens) continue;
          const start = opens + 30 * int(0, Math.floor((last - opens) / 30));
          const startsAt = zonedInstant(date, start, tz);
          const endsAt = zonedInstant(date, start + length, tz);
          if (startsAt <= now) continue;
          const chosen = places.filter((p) => isFree(p, startsAt, endsAt)).sort(() => rand() - 0.5).slice(0, room.unit === "seat" ? int(1, 2) : 1);
          const cents = chosen.map((p) => rates.find((r) => r.resourceId === p)?.cents ?? rates.find((r) => r.roomId === room.id)?.cents);
          if (!chosen.length || cents.some((c) => c === undefined)) continue;
          const id = randomUUID();
          bookings.push({
            id,
            userId: pick(guests).id,
            spaceId: space.id,
            roomId: room.id,
            seats: chosen.length,
            startsAt,
            endsAt,
            status: "confirmed",
            bookingMode: "instant",
            rateUnit: "hour",
            priceCents: Math.round((cents.reduce<number>((a, c) => a + c!, 0) * length) / 60),
            checkInCode: `CS-${int(1000, 9999)}`,
            publicToken: `demo-${randomBytes(18).toString("hex")}`,
          });
          for (const resourceId of chosen) {
            occupancy.push({ resourceId, startsAt, endsAt, kind: "booking", bookingId: id });
            take(resourceId, startsAt, endsAt);
          }
        }
      }
    }
  }
  await inChunks(bookings, (part) => db.insert(s.bookings).values(part));
  await inChunks(occupancy, (part) => db.insert(s.occupancy).values(part));

  // One event on most days and two on some, moving through the spaces. They take no room, so they block no bookings.
  const templates = [...moreEvents, ...eventTemplates];
  const events: (typeof s.events.$inferInsert)[] = [];
  for (let d = 1; d <= 60; d++) {
    const date = addDays(today, d);
    const weekday = localParts(zonedInstant(date, 720, tz), tz).weekday;
    for (let n = d % 3 === 0 ? 2 : d % 5 === 0 ? 0 : 1; n > 0; n--) {
      const t = templates[events.length % templates.length]!;
      const end = (t.start + t.hours) * 60;
      const fits = spaces.filter((x) => hours.some((h) => h.spaceId === x.id && h.weekday === weekday && timeToMinutes(h.opensAt) <= t.start * 60 && timeToMinutes(h.closesAt) >= end));
      if (!fits.length) continue;
      events.push({
        spaceId: fits[(d * 7 + n * 3) % fits.length]!.id,
        title: t.en,
        titleAr: t.ar,
        description: `${t.descEn} (Demo event)`,
        descriptionAr: `${t.descAr} (فعالية تجريبية)`,
        startsAt: zonedInstant(date, t.start * 60, tz),
        endsAt: zonedInstant(date, end, tz),
        capacity: t.capacity,
        kind: t.kind,
      });
    }
  }
  const saved = await db.insert(s.events).values(events).returning({ id: s.events.id });
  const rsvps = saved.flatMap((e) => guests.filter(() => rand() < 0.5).map((g) => ({ eventId: e.id, userId: g.id })));
  await inChunks(rsvps, (part) => db.insert(s.eventRsvps).values(part));
  return `${bookings.length} bookings and ${events.length} more events`;
}
