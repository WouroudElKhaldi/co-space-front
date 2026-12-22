// Sample data for development. Wipes the tables first and makes accounts with a known password, so it only runs on a local database.
// Users have no password yet: sign-in accounts come with the auth step.
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { hashPassword } from "better-auth/crypto";
import { addSpaces, spacesToSeed } from "./sample-spaces";
import { addActivity } from "./seed-activity";
import { onlyLocal } from "./only-local";
import { AMENITIES, CITIES } from "./reference-data";
import * as s from "./schema/index";

if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed in production");
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
onlyLocal(url);

const pool = new Pool({ connectionString: url });
const db = drizzle(pool, { schema: s });

const day = 24 * 60 * 60 * 1000;
const at = (daysFromNow: number, hour: number) => {
  const d = new Date(Date.now() + daysFromNow * day);
  d.setUTCHours(hour, 0, 0, 0);
  return d;
};

const demoNames = ["Hadi Mansour", "Yara Aoun", "Tarek Jabbour", "Rita Khalil", "Fadi Najjar", "Zeina Sleiman", "Elie Chahine", "Dina Hobeika", "Jad Karam", "Noor Daher", "Ghada Hamdan", "Pierre Abi Nader", "Salma Itani", "Bassam Fakhoury"];
const demoAccounts = demoNames.map((name, i) => ({ id: `u-demo-${i}`, name, email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@cospace.test`, locale: i % 4 === 3 ? "ar" : "en" }));

async function main() {
  await db.execute(sql`truncate "user", cities, amenities restart identity cascade`);

  await db.insert(s.user).values([
    { id: "u-admin", name: "Admin", email: "admin@cospace.test", emailVerified: true, role: "admin" },
    { id: "u-owner1", name: "Nour Haddad", email: "nour@cospace.test", emailVerified: true, role: "owner" },
    { id: "u-owner2", name: "Karim Saab", email: "karim@cospace.test", emailVerified: true, role: "owner" },
    { id: "u-member1", name: "Lina Khoury", email: "lina@cospace.test", emailVerified: true },
    { id: "u-member2", name: "Omar Fares", email: "omar@cospace.test", emailVerified: true, locale: "ar" },
    { id: "u-owner", name: "Maya Frem", email: "owner@cospace.test", emailVerified: true, role: "owner" },
    { id: "u-member", name: "Sami Rizk", email: "member@cospace.test", emailVerified: true },
    ...demoAccounts.map((a) => ({ ...a, emailVerified: true })),
  ]);
  // Everyone signs in with the same local password.
  const hashed = await hashPassword("correct-horse-battery");
  const everyone = await db.select({ id: s.user.id }).from(s.user);
  await db.insert(s.account).values(everyone.map((u) => ({ id: `acc-${u.id}`, userId: u.id, accountId: u.id, providerId: "credential", password: hashed })));

  await db.insert(s.cities).values(CITIES);
  await db.insert(s.amenities).values(AMENITIES);
  const { spaceId, roomIds, resourceIdsByRoom, roomInfos } = await addSpaces(db, spacesToSeed);
  const room = (key: string) => roomIds.get(key)!;
  const firstResources = (key: string, n = 1) => resourceIdsByRoom.get(room(key))!.slice(0, n);

  await db.insert(s.offers).values({
    spaceId: spaceId("warak"),
    title: "First week 20% off",
    description: "For new members in their first week.",
    percentOff: 20,
    startsAt: at(-7, 0),
    endsAt: at(60, 0),
  });

  // Bookings, each with its occupancy rows: one for a whole room, one per seat for a lounge.
  const [seatBooking] = await db
    .insert(s.bookings)
    .values({
      userId: "u-member1",
      spaceId: spaceId("shubbak"),
      roomId: room("shubbak/Garden lounge"),
      seats: 2,
      startsAt: at(-3, 8),
      endsAt: at(-3, 12),
      status: "confirmed",
      bookingMode: "instant",
      rateUnit: "hour",
      priceCents: 2000,
      checkInCode: "4821",
      publicToken: "seed-token-confirmed",
    })
    .returning();
  const [hallBooking] = await db
    .insert(s.bookings)
    .values({
      userId: "u-member2",
      spaceId: spaceId("shubbak"),
      roomId: room("shubbak/Roof hall"),
      startsAt: at(14, 16),
      endsAt: at(14, 20),
      status: "held",
      bookingMode: "approval",
      rateUnit: "hour",
      priceCents: 32000,
      checkInCode: "7305",
      publicToken: "seed-token-held",
      holdExpiresAt: at(2, 9),
    })
    .returning();
  await db.insert(s.occupancy).values([
    ...firstResources("shubbak/Garden lounge", 2).map((resourceId) => ({
      resourceId,
      startsAt: seatBooking!.startsAt,
      endsAt: seatBooking!.endsAt,
      kind: "booking" as const,
      bookingId: seatBooking!.id,
    })),
    ...firstResources("shubbak/Roof hall").map((resourceId) => ({
      resourceId,
      startsAt: hallBooking!.startsAt,
      endsAt: hallBooking!.endsAt,
      kind: "booking" as const,
      bookingId: hallBooking!.id,
    })),
    ...firstResources("warsheh/Main workshop").map((resourceId) => ({
      resourceId,
      startsAt: at(5, 8),
      endsAt: at(5, 20),
      kind: "closure" as const,
      reason: "Cleaning day",
      createdBy: "u-owner2",
    })),
  ]);

  await db.insert(s.reviews).values({ userId: "u-member1", spaceId: spaceId("shubbak"), bookingId: seatBooking!.id, rating: 5, body: "Quiet, fast Wi-Fi, great coffee." });
  await db.insert(s.savedSpaces).values([
    { userId: "u-member1", spaceId: spaceId("tawleh") },
    { userId: "u-member2", spaceId: spaceId("shubbak") },
  ]);

  const [event] = await db
    .insert(s.events)
    .values({
      spaceId: spaceId("shubbak"),
      roomId: room("shubbak/Roof hall"),
      title: "Freelancers meetup",
      titleAr: "لقاء المستقلين",
      description: "Meet other people who work on their own. Coffee included.",
      descriptionAr: "تعرّف على آخرين يعملون بشكل مستقل. القهوة علينا.",
      startsAt: at(10, 17),
      endsAt: at(10, 19),
      capacity: 40,
      kind: "social",
      hostName: "Lina Khoury",
      schedule: [
        { time: "17:00", textEn: "Doors open, coffee", textAr: "فتح الأبواب والقهوة" },
        { time: "17:30", textEn: "Short introductions", textAr: "تعارف سريع" },
        { time: "18:15", textEn: "Open tables", textAr: "طاولات مفتوحة" },
      ],
    })
    .returning();
  await db.insert(s.eventRsvps).values({ eventId: event!.id, userId: "u-member1" });
  // An event in a room holds the room, so nothing can be booked over it.
  await db.insert(s.occupancy).values(
    firstResources("shubbak/Roof hall").map((resourceId) => ({ resourceId, startsAt: event!.startsAt, endsAt: event!.endsAt, kind: "event" as const, eventId: event!.id, reason: "event", createdBy: "u-owner1" })),
  );
  // Busy days: several events on the same day, in the same space and in others, with and without a room.
  await db.insert(s.events).values([
    { spaceId: spaceId("warak"), title: "Quiet morning", titleAr: "صباح هادئ", description: "Two hours of silent work together.", descriptionAr: "ساعتان من العمل الهادئ معاً.", startsAt: at(10, 9), endsAt: at(10, 11), capacity: 12, kind: "quiet" as const },
    { spaceId: spaceId("warsheh"), title: "Calligraphy for beginners", titleAr: "الخط العربي للمبتدئين", description: "Learn the basic strokes with a pen and ink.", descriptionAr: "تعلّم الضربات الأساسية بالقلم والحبر.", startsAt: at(10, 18), endsAt: at(10, 20), capacity: 16, kind: "learn" as const, hostName: "Rima Saad" },
    { spaceId: spaceId("shubbak"), title: "Small business talk", titleAr: "حديث عن الأعمال الصغيرة", description: "Three owners share what worked and what did not.", descriptionAr: "ثلاثة أصحاب أعمال يشاركون ما نجح وما لم ينجح.", startsAt: at(10, 12), endsAt: at(10, 13), capacity: 30, kind: "talk" as const, hostName: "Karim Nasr" },
    { spaceId: spaceId("tawleh"), title: "Friday breakfast table", titleAr: "طاولة فطور الجمعة", description: "Bring your laptop or just come to eat.", descriptionAr: "أحضر حاسوبك أو تعال لتناول الفطور فقط.", startsAt: at(11, 8), endsAt: at(11, 10), capacity: 20, kind: "social" as const },
  ]);

  await db.insert(s.notifications).values({ userId: "u-owner1", type: "booking.requested", title: "New booking request", body: "Omar Fares asked for the Roof hall.", data: { bookingId: hallBooking!.id } });
  await db.insert(s.enquiries).values({ kind: "yearly", spaceId: spaceId("warak"), userId: "u-member1", name: "Lina Khoury", email: "lina@cospace.test", message: "Can I rent the Focus room for a year?" });

  const approved = spacesToSeed.filter((x) => x.status === "approved").map((x) => x.slug);
  const stats = await addActivity({
    db,
    spaceId,
    rooms: roomInfos,
    approvedSlugs: approved,
    members: ["u-member", "u-member1", "u-member2", ...demoAccounts.map((a) => a.id)],
    ownerOf: Object.fromEntries(spacesToSeed.map((x) => [x.slug, x.owner])),
    names: Object.fromEntries((await db.select({ id: s.user.id, name: s.user.name }).from(s.user)).map((u) => [u.id, u.name])),
  });
  console.log("sample data added", stats);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
