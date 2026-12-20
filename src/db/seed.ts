// Sample data for development. Wipes the tables first, so it refuses to run in production.
// Users have no password yet: sign-in accounts come with the auth step.
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as s from "./schema/index";

if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed in production");
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const pool = new Pool({ connectionString: url });
const db = drizzle(pool, { schema: s });

const day = 24 * 60 * 60 * 1000;
const at = (daysFromNow: number, hour: number) => {
  const d = new Date(Date.now() + daysFromNow * day);
  d.setUTCHours(hour, 0, 0, 0);
  return d;
};

async function main() {
  await db.execute(sql`truncate "user", cities, amenities restart identity cascade`);

  await db.insert(s.user).values([
    { id: "u-admin", name: "Admin", email: "admin@cospace.test", emailVerified: true, role: "admin" },
    { id: "u-owner1", name: "Nour Haddad", email: "nour@cospace.test", emailVerified: true, role: "owner" },
    { id: "u-owner2", name: "Karim Saab", email: "karim@cospace.test", emailVerified: true, role: "owner" },
    { id: "u-member1", name: "Lina Khoury", email: "lina@cospace.test", emailVerified: true },
    { id: "u-member2", name: "Omar Fares", email: "omar@cospace.test", emailVerified: true, locale: "ar" },
  ]);

  const cities = await db
    .insert(s.cities)
    .values([
      { slug: "beirut", nameEn: "Beirut", nameAr: "بيروت", lat: 33.8938, lng: 35.5018 },
      { slug: "tripoli", nameEn: "Tripoli", nameAr: "طرابلس", lat: 34.4367, lng: 35.8497 },
      { slug: "jounieh", nameEn: "Jounieh", nameAr: "جونية", lat: 33.9808, lng: 35.6178 },
      { slug: "saida", nameEn: "Saida", nameAr: "صيدا", lat: 33.5631, lng: 35.3689 },
    ])
    .returning();
  const city = (slug: string) => cities.find((c) => c.slug === slug)!.id;

  const amenities = await db
    .insert(s.amenities)
    .values([
      { slug: "wifi", nameEn: "Fast Wi-Fi", nameAr: "إنترنت سريع", icon: "wifi" },
      { slug: "coffee", nameEn: "Coffee and tea", nameAr: "قهوة وشاي", icon: "coffee" },
      { slug: "printer", nameEn: "Printer", nameAr: "طابعة", icon: "printer" },
      { slug: "parking", nameEn: "Parking", nameAr: "موقف سيارات", icon: "parking" },
      { slug: "ac", nameEn: "Air conditioning", nameAr: "تكييف", icon: "snowflake" },
      { slug: "generator", nameEn: "Backup power", nameAr: "كهرباء احتياطية", icon: "zap" },
      { slug: "phone-booth", nameEn: "Phone booths", nameAr: "كبائن هاتف", icon: "phone" },
      { slug: "kitchen", nameEn: "Kitchen", nameAr: "مطبخ", icon: "utensils" },
    ])
    .returning();
  const amenityIds = (...slugs: string[]) => slugs.map((slug) => amenities.find((a) => a.slug === slug)!.id);

  const spaceRows = await db
    .insert(s.spaces)
    .values([
      {
        ownerId: "u-owner1",
        cityId: city("beirut"),
        slug: "hamra-hub",
        status: "approved",
        bookingMode: "instant",
        address: "Hamra Street, Beirut",
        lat: 33.8959,
        lng: 35.4829,
      },
      {
        ownerId: "u-owner1",
        cityId: city("beirut"),
        slug: "gemmayze-loft",
        status: "approved",
        bookingMode: "approval",
        address: "Armenia Street, Gemmayze, Beirut",
        lat: 33.8972,
        lng: 35.5171,
      },
      {
        ownerId: "u-owner2",
        cityId: city("tripoli"),
        slug: "mina-workspace",
        status: "approved",
        bookingMode: "instant",
        address: "Al Mina, Tripoli",
        lat: 34.4528,
        lng: 35.8187,
      },
      {
        ownerId: "u-owner2",
        cityId: city("jounieh"),
        slug: "bay-desk",
        status: "pending",
        bookingMode: "approval",
        address: "Jounieh Bay Road",
        lat: 33.9745,
        lng: 35.6091,
      },
    ])
    .returning();
  const space = (slug: string) => spaceRows.find((r) => r.slug === slug)!;

  const names: Record<string, [string, string, string, string]> = {
    "hamra-hub": ["Hamra Hub", "A bright open floor in the middle of Hamra, with quiet desks by the windows.", "حمرا هب", "طابق مفتوح ومشرق في قلب الحمرا، مع مكاتب هادئة قرب النوافذ."],
    "gemmayze-loft": ["Gemmayze Loft", "A loft with exposed brick, private offices and a meeting room.", "غاليري لوفت", "لوفت بجدران من الطوب، ومكاتب خاصة وغرفة اجتماعات."],
    "mina-workspace": ["Mina Workspace", "A calm workspace near the old port of Tripoli.", "مساحة الميناء", "مساحة عمل هادئة قرب الميناء القديم في طرابلس."],
    "bay-desk": ["Bay Desk", "Desks with a sea view, opening soon.", "باي ديسك", "مكاتب مطلة على البحر، تفتح قريباً."],
  };
  await db.insert(s.spaceTranslations).values(
    Object.entries(names).flatMap(([slug, [nameEn, descEn, nameAr, descAr]]) => [
      { spaceId: space(slug).id, locale: "en", name: nameEn, description: descEn },
      { spaceId: space(slug).id, locale: "ar", name: nameAr, description: descAr },
    ]),
  );

  await db.insert(s.spaceAmenities).values([
    ...amenityIds("wifi", "coffee", "ac", "generator", "phone-booth").map((amenityId) => ({ spaceId: space("hamra-hub").id, amenityId })),
    ...amenityIds("wifi", "coffee", "printer", "ac", "generator", "kitchen").map((amenityId) => ({ spaceId: space("gemmayze-loft").id, amenityId })),
    ...amenityIds("wifi", "coffee", "parking", "generator").map((amenityId) => ({ spaceId: space("mina-workspace").id, amenityId })),
    ...amenityIds("wifi", "ac").map((amenityId) => ({ spaceId: space("bay-desk").id, amenityId })),
  ]);

  await db.insert(s.spaceRules).values(
    spaceRows.flatMap((r) => [
      { spaceId: r.id, locale: "en", text: "Keep calls to the phone booths.", position: 0 },
      { spaceId: r.id, locale: "en", text: "Clean your desk before you leave.", position: 1 },
      { spaceId: r.id, locale: "ar", text: "الرجاء إجراء المكالمات في الكبائن المخصصة.", position: 0 },
      { spaceId: r.id, locale: "ar", text: "الرجاء ترك المكتب نظيفاً عند المغادرة.", position: 1 },
    ]),
  );

  // Monday to Friday 08:00-20:00, Saturday 09:00-14:00 (weekday 0 is Sunday).
  await db.insert(s.openingHours).values(
    spaceRows.flatMap((r) => [
      ...[1, 2, 3, 4, 5].map((weekday) => ({ spaceId: r.id, weekday, opensAt: "08:00", closesAt: "20:00" })),
      { spaceId: r.id, weekday: 6, opensAt: "09:00", closesAt: "14:00" },
    ]),
  );

  // One floor per space with a grid of desks, plus an office and a meeting room where the space has them.
  const resourceIds: Record<string, string[]> = {};
  for (const r of spaceRows) {
    const [floor] = await db.insert(s.floors).values({ spaceId: r.id, name: "Main floor", level: 0, widthM: 14, depthM: 9 }).returning();
    const zones = ["window", "window", "middle", "middle", "lounge"] as const;
    const desks = Array.from({ length: 10 }, (_, i) => ({
      spaceId: r.id,
      floorId: floor!.id,
      type: "desk" as const,
      name: `Desk ${i + 1}`,
      capacity: 1,
      x: 2 + (i % 5) * 2.4,
      y: i < 5 ? 1.5 : 4,
      rotation: i < 5 ? 0 : 180,
      zone: zones[i % 5],
    }));
    const extras =
      r.slug === "gemmayze-loft"
        ? [
            { spaceId: r.id, floorId: floor!.id, type: "office" as const, name: "Office A", capacity: 4, x: 11, y: 2, rotation: 0, zone: "private" },
            { spaceId: r.id, floorId: floor!.id, type: "meeting_room" as const, name: "Brick Room", capacity: 8, x: 11, y: 6.5, rotation: 0, zone: "private" },
          ]
        : r.slug === "hamra-hub"
          ? [{ spaceId: r.id, floorId: floor!.id, type: "meeting_room" as const, name: "Cedar Room", capacity: 6, x: 11, y: 6.5, rotation: 0, zone: "private" }]
          : [];
    const rows = await db.insert(s.resources).values([...desks, ...extras]).returning();
    resourceIds[r.slug] = rows.map((x) => x.id);
    await db.insert(s.rates).values(
      rows.flatMap((x) =>
        x.type === "desk"
          ? [
              { resourceId: x.id, unit: "hour" as const, priceCents: 300 },
              { resourceId: x.id, unit: "day" as const, priceCents: 1500 },
              { resourceId: x.id, unit: "month" as const, priceCents: 15000 },
            ]
          : x.type === "office"
            ? [
                { resourceId: x.id, unit: "day" as const, priceCents: 9000 },
                { resourceId: x.id, unit: "month" as const, priceCents: 90000 },
              ]
            : [{ resourceId: x.id, unit: "hour" as const, priceCents: 2000 }],
      ),
    );
  }

  await db.insert(s.offers).values({
    spaceId: space("hamra-hub").id,
    title: "First week 20% off",
    description: "For new members in their first week.",
    percentOff: 20,
    startsAt: at(-7, 0),
    endsAt: at(60, 0),
  });

  // A confirmed booking, a held one waiting for the owner, and a closure, each with its occupancy row.
  const loftDesk = resourceIds["gemmayze-loft"]![0]!;
  const hamraDesk = resourceIds["hamra-hub"]![0]!;
  const [confirmed] = await db
    .insert(s.bookings)
    .values({
      userId: "u-member1",
      spaceId: space("hamra-hub").id,
      resourceId: hamraDesk,
      startsAt: at(-3, 8),
      endsAt: at(-3, 12),
      status: "confirmed",
      bookingMode: "instant",
      rateUnit: "hour",
      priceCents: 1200,
      checkInCode: "4821",
      publicToken: "seed-token-confirmed",
    })
    .returning();
  const [held] = await db
    .insert(s.bookings)
    .values({
      userId: "u-member2",
      spaceId: space("gemmayze-loft").id,
      resourceId: loftDesk,
      startsAt: at(2, 9),
      endsAt: at(2, 13),
      status: "held",
      bookingMode: "approval",
      rateUnit: "hour",
      priceCents: 1200,
      checkInCode: "7305",
      publicToken: "seed-token-held",
      holdExpiresAt: at(1, 9),
    })
    .returning();
  await db.insert(s.occupancy).values([
    { resourceId: hamraDesk, startsAt: confirmed!.startsAt, endsAt: confirmed!.endsAt, kind: "booking", bookingId: confirmed!.id },
    { resourceId: loftDesk, startsAt: held!.startsAt, endsAt: held!.endsAt, kind: "booking", bookingId: held!.id },
    { resourceId: resourceIds["mina-workspace"]![0]!, startsAt: at(5, 8), endsAt: at(5, 20), kind: "closure", reason: "Cleaning day", createdBy: "u-owner2" },
  ]);

  await db.insert(s.reviews).values({ userId: "u-member1", spaceId: space("hamra-hub").id, bookingId: confirmed!.id, rating: 5, body: "Quiet, fast Wi-Fi, great coffee." });
  await db.insert(s.savedSpaces).values([
    { userId: "u-member1", spaceId: space("gemmayze-loft").id },
    { userId: "u-member2", spaceId: space("hamra-hub").id },
  ]);

  const [event] = await db
    .insert(s.events)
    .values({
      spaceId: space("hamra-hub").id,
      title: "Freelancers meetup",
      description: "Meet other people who work on their own. Coffee included.",
      startsAt: at(10, 17),
      endsAt: at(10, 19),
      capacity: 20,
    })
    .returning();
  await db.insert(s.eventRsvps).values({ eventId: event!.id, userId: "u-member1" });

  await db.insert(s.notifications).values({ userId: "u-owner1", type: "booking.requested", title: "New booking request", body: "Omar Fares asked for Desk 1.", data: { bookingId: held!.id } });
  await db.insert(s.enquiries).values({ kind: "yearly", spaceId: space("gemmayze-loft").id, userId: "u-member1", name: "Lina Khoury", email: "lina@cospace.test", message: "Can I rent Office A for a year?" });

  console.log("sample data added");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
