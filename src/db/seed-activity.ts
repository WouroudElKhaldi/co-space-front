// Lived-in sample data: past and coming bookings, reviews, events, RSVPs, notifications and enquiries.
// Everything is generated from a fixed seed, so a reset always gives the same data.
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { addDays, localParts, zonedInstant } from "../lib/time";
import * as s from "./schema/index";

type Db = NodePgDatabase<typeof s>;
export type RoomInfo = { key: string; slug: string; id: string; type: string; seat: boolean; hourCents: number; resources: string[] };
export type ActivityContext = {
  db: Db;
  spaceId: (slug: string) => string;
  rooms: RoomInfo[];
  approvedSlugs: string[];
  members: string[];
  ownerOf: Record<string, string>;
  names: Record<string, string>;
};

const tz = "Asia/Beirut";
let seed = 20240607;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
const pick = <T,>(list: T[]): T => list[Math.floor(rand() * list.length)]!;

const goodEn = [
  "Quiet, fast Wi-Fi, and the coffee is better than the one I make at home.",
  "Got a full day of deep work done. Seats are comfortable and the light is lovely.",
  "Friendly staff and a calm room. I will come back next week.",
  "Great place for calls: the pod was properly soundproof.",
  "Easy to book, easy to find, and the desk was ready when I arrived.",
  "Good light in the morning, a bit warm in the afternoon but the AC helped.",
  "Perfect for a day away from the noise at home. Power never cut once.",
  "The meeting room was exactly as described and the screen just worked.",
  "Nice mix of people. Everyone keeps to themselves, which is what I wanted.",
  "Clean, bright and quiet. The generator switched on without us noticing.",
];
const goodAr = [
  "مكان هادئ وإنترنت سريع، والقهوة أطيب من قهوتي في البيت.",
  "أنجزت يوماً كاملاً من العمل المركّز. المقاعد مريحة والإضاءة جميلة.",
  "فريق لطيف وغرفة هادئة. سأعود الأسبوع القادم.",
  "ممتاز للمكالمات: الكبينة عازلة للصوت فعلاً.",
  "الحجز سهل والمكان واضح وكان المكتب جاهزاً عند وصولي.",
  "نظيف ومشرق وهادئ. المولّد اشتغل دون أن نشعر.",
];
const okEn = [
  "Good place overall. Gets loud around lunch, so come early.",
  "Nice room but the Wi-Fi dropped twice in the afternoon.",
  "Does the job. Would like more power sockets near the window seats.",
];
const okAr = ["مكان جيد عموماً، لكنه يصبح صاخباً وقت الغداء فتعال باكراً.", "الغرفة جميلة لكن الإنترنت انقطع مرتين بعد الظهر."];

type Slot = { startsAt: Date; endsAt: Date };
const busy = new Map<string, Slot[]>();
const free = (resource: string, a: Date, b: Date) => !(busy.get(resource) ?? []).some((x) => a < x.endsAt && b > x.startsAt);
const take = (resource: string, a: Date, b: Date) => {
  const list = busy.get(resource) ?? [];
  list.push({ startsAt: a, endsAt: b });
  busy.set(resource, list);
};

const code = () => String(int(1000, 9999));
let tokenCounter = 0;

export async function addActivity(ctx: ActivityContext) {
  const { db } = ctx;
  const today = localParts(new Date(), tz).date;
  const at = (offset: number, hour: number, minute = 0) => zonedInstant(addDays(today, offset), hour * 60 + minute, tz);
  const weekdayOf = (offset: number) => localParts(at(offset, 12), tz).weekday;

  // What the earlier seed already holds.
  const existing = await db.select({ r: s.occupancy.resourceId, a: s.occupancy.startsAt, b: s.occupancy.endsAt }).from(s.occupancy);
  for (const e of existing) take(e.r, e.a, e.b);

  const approvedRooms = ctx.rooms.filter((r) => ctx.approvedSlugs.includes(r.slug));
  const bookable = approvedRooms.filter((r) => r.type !== "event_hall");

  // A booking with its occupancy rows. Returns null when the places are taken.
  async function book(room: RoomInfo, userId: string, offset: number, startHour: number, hours: number, status: "confirmed" | "held" | "cancelled", seats = 1) {
    const startsAt = at(offset, startHour);
    const endsAt = at(offset, startHour + hours);
    const chosen = room.seat ? [...room.resources].sort(() => rand() - 0.5).slice(0, seats) : room.resources.slice(0, 1);
    if (chosen.length < (room.seat ? seats : 1) || !chosen.every((r) => free(r, startsAt, endsAt))) return null;
    const mode = room.seat ? "instant" : "approval";
    const [row] = await db
      .insert(s.bookings)
      .values({
        userId,
        spaceId: ctx.spaceId(room.slug),
        roomId: room.id,
        seats: chosen.length,
        startsAt,
        endsAt,
        status,
        bookingMode: status === "held" ? "approval" : mode === "approval" && status === "confirmed" ? "approval" : "instant",
        rateUnit: "hour",
        priceCents: room.hourCents * hours * chosen.length,
        checkInCode: code(),
        publicToken: `seed-${++tokenCounter}-${int(100000, 999999)}`,
        holdExpiresAt: status === "held" ? at(2, 12) : null,
        decidedAt: status === "confirmed" ? at(offset - 1, 10) : null,
        decidedBy: status === "confirmed" ? ctx.ownerOf[room.slug] : null,
        cancelledAt: status === "cancelled" ? at(offset - 1, 15) : null,
        createdAt: at(offset - int(1, 4), int(8, 18)),
      })
      .returning();
    await db.insert(s.occupancy).values(
      chosen.map((resourceId) => ({ resourceId, startsAt, endsAt, kind: "booking" as const, bookingId: row!.id, active: status !== "cancelled" })),
    );
    if (status !== "cancelled") for (const r of chosen) take(r, startsAt, endsAt);
    return row!;
  }

  // Past confirmed bookings, most of which get a review.
  const slots = [
    { h: 10, len: [1, 2] },
    { h: 11, len: [1, 2] },
    { h: 15, len: [1, 2] },
    { h: 16, len: [1, 2] },
  ];
  const past: { id: string; userId: string; spaceId: string }[] = [];
  let guard = 0;
  while (past.length < 70 && guard++ < 1000) {
    const offset = -int(1, 45);
    const wd = weekdayOf(offset);
    if (wd === 0) continue;
    const slot = pick(slots);
    if (wd === 6 && slot.h > 12) continue;
    const room = pick(bookable);
    const userId = pick(ctx.members);
    const row = await book(room, userId, offset, slot.h, int(slot.len[0]!, slot.len[1]!), "confirmed", room.seat ? int(1, 2) : 1);
    if (row) past.push({ id: row.id, userId, spaceId: row.spaceId });
  }

  // Reviews: skewed to 4 and 5 stars, some with scores, some in Arabic.
  const reviewRows = [];
  for (const [i, p] of past.entries()) {
    if (i % 7 === 6) continue; // not everyone reviews
    const roll = rand();
    const rating = roll < 0.55 ? 5 : roll < 0.88 ? 4 : roll < 0.97 ? 3 : 2;
    const arabic = rand() < 0.3;
    const body = rating >= 4 ? pick(arabic ? goodAr : goodEn) : pick(arabic ? okAr : okEn);
    const scored = rand() < 0.7;
    const score = () => Math.max(1, Math.min(5, rating + int(-1, 0)));
    reviewRows.push({
      userId: p.userId,
      spaceId: p.spaceId,
      bookingId: p.id,
      rating,
      body: rand() < 0.1 ? "" : body,
      internet: scored ? score() : null,
      quiet: scored ? score() : null,
      daylight: scored && rand() < 0.8 ? score() : null,
      coffee: scored && rand() < 0.6 ? score() : null,
      createdAt: at(-int(0, 40), int(9, 21)),
    });
  }
  await db.insert(s.reviews).values(reviewRows);

  // This week and next: confirmed, waiting for an answer, and cancelled.
  const owned = (slug: string) => bookable.filter((r) => r.slug === slug);
  const plan: [string, string, number, number, number, "confirmed" | "held" | "cancelled", number?][] = [
    // [space, member, day offset, start hour, hours, status, seats]
    ["hawsh", "u-member", 1, 10, 3, "confirmed", 1],
    ["shubbak", "u-member", 3, 15, 2, "confirmed", 2],
    ["warak", "u-member", 6, 10, 2, "confirmed", 1],
    ["burj", "u-member", 8, 11, 2, "held", 1],
    ["sahat", "u-member", 4, 15, 2, "held", 1],
    ["khan", "u-member", 9, 11, 1, "cancelled", 1],
    ["zaytoun", "u-member1", 2, 10, 2, "confirmed", 1],
    ["tawleh", "u-member1", 5, 15, 1, "held", 1],
    ["hawsh", "u-member2", 2, 16, 2, "held", 1],
    ["warsheh", "u-member2", 7, 11, 2, "confirmed", 1],
    ["rasif", "u-member2", 10, 10, 2, "cancelled", 1],
    ["hawsh", "u-demo-0", 3, 10, 2, "held", 1],
    ["sahat", "u-demo-1", 5, 10, 2, "held", 1],
    ["hawsh", "u-demo-2", 4, 11, 1, "confirmed", 1],
    ["sahat", "u-demo-3", 6, 15, 2, "confirmed", 1],
    ["khan", "u-demo-4", 3, 11, 2, "held", 1],
  ];
  const heldIds: { id: string; slug: string; user: string }[] = [];
  for (const [slug, userId, offset, hour, hours, status, seats] of plan) {
    const user = userId;
    for (const room of owned(slug)) {
      // Held requests go on rooms that really need approval, the rest on seats.
      if (status === "held" && room.seat) continue;
      const row = await book(room, user, offset, hour, hours, status, seats ?? 1);
      if (row) {
        if (status === "held") heldIds.push({ id: row.id, slug, user });
        break;
      }
    }
  }

  // Events over the next six weeks, several on the same days.
  const templates: { kind: "social" | "learn" | "talk" | "quiet"; en: string; ar: string; descEn: string; descAr: string; host?: string; room?: string[]; hours: number; start: number; capacity: number }[] = [
    { kind: "social", en: "Freelancers coffee morning", ar: "صباح قهوة المستقلين", descEn: "Meet other freelancers over a long coffee. No agenda.", descAr: "تعرّف على مستقلين آخرين على فنجان قهوة طويل. بلا جدول.", hours: 2, start: 9, capacity: 25 },
    { kind: "learn", en: "Intro to Arabic calligraphy", ar: "مدخل إلى الخط العربي", descEn: "Pen, ink and the first five strokes.", descAr: "القلم والحبر وأول خمس ضربات.", host: "Rima Saad", room: ["workshop_room", "meeting_room"], hours: 2, start: 17, capacity: 14 },
    { kind: "talk", en: "How I got my first ten clients", ar: "كيف حصلت على أول عشرة عملاء", descEn: "A short talk and open questions.", descAr: "حديث قصير وأسئلة مفتوحة.", host: "Karim Nasr", room: ["event_hall", "workshop_room"], hours: 2, start: 18, capacity: 40 },
    { kind: "quiet", en: "Silent work session", ar: "جلسة عمل صامتة", descEn: "Two hours of shared silence, phones away.", descAr: "ساعتان من الصمت المشترك والهواتف بعيداً.", hours: 2, start: 10, capacity: 12 },
    { kind: "learn", en: "Spreadsheets without fear", ar: "الجداول الحسابية دون خوف", descEn: "Formulas, pivots and tidy tables for non-accountants.", descAr: "المعادلات والجداول المحورية لغير المحاسبين.", host: "Dalia Younes", room: ["workshop_room", "meeting_room"], hours: 3, start: 16, capacity: 16 },
    { kind: "social", en: "Remote workers dinner", ar: "عشاء العاملين عن بُعد", descEn: "Bring a friend, share a table.", descAr: "أحضر صديقاً وشاركنا الطاولة.", hours: 2, start: 19, capacity: 30 },
    { kind: "talk", en: "Design for people who can't design", ar: "التصميم لمن لا يجيد التصميم", descEn: "Five rules that fix most slides and posters.", descAr: "خمس قواعد تصلح معظم الشرائح والملصقات.", host: "Maya Frem", room: ["event_hall", "meeting_room"], hours: 1, start: 12, capacity: 35 },
    { kind: "learn", en: "Photography with your phone", ar: "التصوير بالهاتف", descEn: "Light, framing and simple edits.", descAr: "الضوء والتكوين وتعديلات بسيطة.", host: "Nadim Haddad", hours: 2, start: 16, capacity: 18 },
    { kind: "quiet", en: "Deep work Saturday", ar: "سبت العمل العميق", descEn: "One long block, one goal each.", descAr: "فترة طويلة واحدة وهدف لكل شخص.", hours: 3, start: 9, capacity: 14 },
    { kind: "social", en: "Language exchange evening", ar: "أمسية تبادل اللغات", descEn: "Arabic, English and French at the same tables.", descAr: "العربية والإنجليزية والفرنسية على الطاولات نفسها.", hours: 2, start: 18, capacity: 24 },
  ];
  const spaces = ctx.approvedSlugs;
  const covers = ["https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=1200&q=70", "https://images.unsplash.com/photo-1517048676732-d65bc937f952?auto=format&fit=crop&w=1200&q=70", "https://images.unsplash.com/photo-1528605248644-14dd04022da1?auto=format&fit=crop&w=1200&q=70"];
  const eventRows: { id: string; spaceId: string; slug: string; capacity: number }[] = [];
  let ei = 0;
  for (let offset = 1; offset <= 42; offset++) {
    // Two events on most days, three on a few, none on Sundays.
    if (weekdayOf(offset) === 0) continue;
    const count = offset % 7 === 3 ? 3 : offset % 3 === 0 ? 1 : 2;
    for (let k = 0; k < count; k++) {
      const t = templates[ei++ % templates.length]!;
      const slug = spaces[(ei * 5 + k * 3) % spaces.length]!;
      const wd = weekdayOf(offset);
      const start = wd === 6 ? Math.min(t.start, 10) : t.start;
      const startsAt = at(offset, start);
      const endsAt = at(offset, start + t.hours);
      const room = t.room ? ctx.rooms.find((r) => r.slug === slug && t.room!.includes(r.type)) : undefined;
      if (room && !room.resources.every((r) => free(r, startsAt, endsAt))) continue;
      const [row] = await db
        .insert(s.events)
        .values({
          spaceId: ctx.spaceId(slug),
          roomId: room?.id ?? null,
          title: t.en,
          titleAr: t.ar,
          description: t.descEn,
          descriptionAr: t.descAr,
          startsAt,
          endsAt,
          capacity: room ? Math.min(t.capacity, Math.max(room.resources.length, t.capacity)) : t.capacity,
          kind: t.kind,
          hostName: t.host ?? null,
          coverUrl: ei % 2 === 0 ? covers[ei % covers.length] : null,
          schedule: t.hours > 1 ? [
            { time: `${String(start).padStart(2, "0")}:00`, textEn: "Doors open", textAr: "فتح الأبواب" },
            { time: `${String(start).padStart(2, "0")}:30`, textEn: "Main part", textAr: "الفقرة الرئيسية" },
            { time: `${String(start + t.hours - 1).padStart(2, "0")}:30`, textEn: "Questions and chat", textAr: "أسئلة ونقاش" },
          ] : null,
        })
        .returning();
      eventRows.push({ id: row!.id, spaceId: row!.spaceId, slug, capacity: row!.capacity });
      if (room) {
        await db.insert(s.occupancy).values(room.resources.map((resourceId) => ({ resourceId, startsAt, endsAt, kind: "event" as const, eventId: row!.id, reason: "event", createdBy: ctx.ownerOf[slug] })));
        for (const r of room.resources) take(r, startsAt, endsAt);
      }
    }
  }

  // RSVPs: a few people on most events, the demo members on the first ones.
  const rsvps: { eventId: string; userId: string }[] = [];
  for (const [i, e] of eventRows.entries()) {
    const going = new Set<string>();
    const n = Math.min(e.capacity, int(2, 9));
    while (going.size < n) going.add(pick(ctx.members));
    if (i % 4 === 0) going.add("u-member");
    if (i % 5 === 0) going.add("u-member1");
    for (const userId of going) rsvps.push({ eventId: e.id, userId });
  }
  await db.insert(s.eventRsvps).values(rsvps).onConflictDoNothing();

  // Saved spaces.
  await db
    .insert(s.savedSpaces)
    .values(
      ctx.members.flatMap((userId) => [pick(spaces), pick(spaces), pick(spaces)]
        .filter((v, i, a) => a.indexOf(v) === i)
        .map((slug) => ({ userId, spaceId: ctx.spaceId(slug) }))),
    )
    .onConflictDoNothing();
  await db.insert(s.savedSpaces).values(["hawsh", "burj", "zaytoun"].map((slug) => ({ userId: "u-member", spaceId: ctx.spaceId(slug) }))).onConflictDoNothing();

  // Notifications for the three known accounts.
  const first = (id: string) => ctx.names[id]!.split(" ")[0]!;
  await db.insert(s.notifications).values([
    { userId: "u-owner", type: "space.approved", title: "Your space was approved", body: "Hawsh is now live.", createdAt: at(-20, 11), readAt: at(-20, 12) },
    { userId: "u-owner", type: "space.approved", title: "Your space was approved", body: "Sahat is now live.", createdAt: at(-9, 11) },
    ...heldIds.filter((h) => ctx.ownerOf[h.slug] === "u-owner").map((h) => ({ userId: "u-owner", type: "booking.requested", title: "New booking request", body: `${first(h.user)} asked to book a room at ${h.slug[0]!.toUpperCase()}${h.slug.slice(1)}.`, data: { bookingId: h.id }, createdAt: at(-1, 14) })),
    { userId: "u-member", type: "booking.confirmed", title: "Booking confirmed", body: "Your desk at Hawsh is confirmed.", createdAt: at(-1, 9) },
    { userId: "u-member", type: "booking.confirmed", title: "Booking confirmed", body: "Your seats at Shubbak are confirmed.", createdAt: at(-2, 16), readAt: at(-2, 18) },
    { userId: "u-member", type: "booking.declined", title: "Booking was declined", body: "The Gallery hall is closed that day.", createdAt: at(-5, 10), readAt: at(-5, 12) },
    { userId: "u-admin", type: "space.submitted", title: "A space needs review", body: "Karm is waiting for approval.", createdAt: at(-1, 13) },
    { userId: "u-admin", type: "space.submitted", title: "A space needs review", body: "Fanous is waiting for approval.", createdAt: at(-3, 10), readAt: at(-3, 11) },
  ]);

  // Enquiries of every topic and status.
  const people: [string, string][] = [["Hadi Mansour", "hadi.m@cospace.test"], ["Yara Aoun", "yara.a@cospace.test"], ["Tarek Jabbour", "tarek.j@cospace.test"], ["Maya Frem", "owner@cospace.test"]];
  await db.insert(s.enquiries).values([
    { kind: "contact", userId: null, name: people[0]![0], email: people[0]![1], topic: "booking", extra: "SEED-4821", message: "I booked a desk but the check-in code does not show on my phone. Can you resend it?", status: "new", createdAt: at(-1, 10) },
    { kind: "contact", userId: null, name: people[1]![0], email: people[1]![1], topic: "listing", extra: "Jounieh", message: "I have a floor above a bakery in Jounieh. How do I list it?", status: "new", createdAt: at(-2, 17) },
    { kind: "contact", userId: null, name: people[2]![0], email: people[2]![1], topic: "event", extra: null, message: "Can a community group of thirty book the Terrace hall for a monthly meetup?", status: "answered", createdAt: at(-6, 12) },
    { kind: "contact", userId: null, name: people[0]![0], email: people[0]![1], topic: "other", extra: null, message: "Do you plan to open in Zgharta?", status: "closed", createdAt: at(-12, 9) },
    { kind: "yearly", spaceId: ctx.spaceId("hawsh"), userId: "u-owner", name: people[3]![0], email: people[3]![1], message: "I would like to rent the Loft lounge for a year for a team of six.", status: "new", createdAt: at(-1, 8) },
    { kind: "yearly", spaceId: ctx.spaceId("burj"), userId: "u-member", name: "Sami Rizk", email: "member@cospace.test", message: "Is a yearly private desk possible with a sea view?", status: "new", createdAt: at(-4, 15) },
    { kind: "yearly", spaceId: ctx.spaceId("sahat"), userId: null, name: "Wael Itani", email: "wael.i@cospace.test", message: "Our NGO needs a room for twelve people for a year, three days a week.", status: "answered", createdAt: at(-8, 11) },
  ]);

  // Sign-ups and listings arrive over time, not all today, so the admin charts have a shape.
  for (const [i, id] of ctx.members.entries()) await db.update(s.user).set({ createdAt: at(-((i * 5) % 40), int(8, 20)) }).where(eq(s.user.id, id));
  for (const [i, slug] of ctx.approvedSlugs.entries()) await db.update(s.spaces).set({ createdAt: at(-(i * 4 + 1), 11) }).where(eq(s.spaces.id, ctx.spaceId(slug)));

  return { pastBookings: past.length, reviews: reviewRows.length, events: eventRows.length, rsvps: rsvps.length, held: heldIds.length };
}

