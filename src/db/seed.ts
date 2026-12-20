// Sample data for development. Wipes the tables first, so it refuses to run in production.
// Users have no password yet: sign-in accounts come with the auth step.
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { seatGrid } from "../features/floorplan/layout";
import { hashPassword } from "better-auth/crypto";
import { checkFloorPlan } from "../features/spaces/floor-plan";
import { addActivity, type RoomInfo } from "./seed-activity";
import { fx, type RoomType, type SeedRoom, type SeedSpace } from "./seed-types";
import { hoursBySlug, moreSpaces, secondFloors } from "./seed-spaces";
import { galleries, roomPhotos } from "./seed-photos";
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

// A lounge or open area is booked by seat; everything else is booked whole.
const seatTypes: RoomType[] = ["open_area", "shared_lounge", "private_lounge"];

// Prices in cents per room type. A private lounge costs more than a shared one for its setup.
const prices: Record<RoomType, Partial<Record<"hour" | "day" | "month", number>>> = {
  open_area: { hour: 300, day: 1500, month: 15000 },
  shared_lounge: { hour: 250, day: 1200 },
  private_lounge: { hour: 600, day: 3000, month: 30000 },
  zoom_pod: { hour: 800 },
  meeting_room: { hour: 2000, day: 12000 },
  workshop_room: { hour: 4000, day: 25000 },
  event_hall: { hour: 8000, day: 50000 },
  solo_room: { hour: 1500, day: 8000, month: 120000 },
};

const firstSpaces: SeedSpace[] = [
  {
    slug: "shubbak",
    owner: "u-owner1",
    city: "beirut",
    status: "approved",
    mode: "instant",
    address: "Armenia Street, Gemmayze, Beirut",
    lat: 33.8972,
    lng: 35.5171,
    en: ["Shubbak", "Three floors in an old Gemmayze house: desks and lounges below, workshops above, an event hall on the roof."],
    ar: ["شبّاك", "ثلاثة طوابق في بيت قديم في الجميزة: مكاتب وصالات في الأسفل، وورش في الأعلى، وقاعة فعاليات على السطح."],
    amenities: ["wifi", "coffee", "printer", "ac", "generator", "kitchen"],
    floors: [
      {
        en: "Ground floor",
        ar: "الطابق الأرضي",
        level: 0,
        w: 18,
        d: 12,
        fixtures: [fx("door", 8, 11.8, 2, 0.2), fx("stairs", 15, 8, 2.5, 3), fx("toilet", 12, 8, 2, 3), fx("kitchen", 0, 10, 5, 2), fx("plant", 9, 5.5, 0.6, 0.6)],
        rooms: [
          { type: "open_area", en: "Open desks", ar: "المكاتب المفتوحة", x: 0, y: 0, w: 10, d: 6, capacity: 12, amenities: ["screen"] },
          { type: "shared_lounge", en: "Garden lounge", ar: "صالة الحديقة", x: 10, y: 0, w: 8, d: 6, capacity: 8, amenities: ["coffee-service"] },
          { type: "zoom_pod", en: "Pod 1", ar: "كبينة 1", x: 0, y: 6, w: 3, d: 3, capacity: 1, amenities: ["soundproof", "screen"] },
          { type: "zoom_pod", en: "Pod 2", ar: "كبينة 2", x: 3, y: 6, w: 3, d: 3, capacity: 1, amenities: ["soundproof", "screen"] },
          { type: "solo_room", en: "Quiet room", ar: "الغرفة الهادئة", x: 6, y: 6, w: 3, d: 3, capacity: 1, amenities: ["soundproof"] },
        ],
      },
      {
        en: "First floor",
        ar: "الطابق الأول",
        level: 1,
        w: 18,
        d: 12,
        fixtures: [fx("stairs", 15, 8, 2.5, 3), fx("window", 0, 0, 18, 0.2), fx("lift", 12, 9, 2, 2.5)],
        rooms: [
          { type: "private_lounge", en: "Library lounge", ar: "صالة المكتبة", x: 0, y: 0, w: 9, d: 7, capacity: 10, mode: "approval", amenities: ["screen", "coffee-service", "soundproof"] },
          { type: "meeting_room", en: "Brick room", ar: "غرفة الطوب", x: 9, y: 0, w: 6, d: 5, capacity: 8, amenities: ["screen", "whiteboard"] },
          { type: "workshop_room", en: "Workshop", ar: "الورشة", x: 9, y: 5, w: 9, d: 7, capacity: 14, mode: "approval", amenities: ["projector", "whiteboard", "standing-desks"] },
        ],
      },
      {
        en: "Roof",
        ar: "السطح",
        level: 2,
        w: 16,
        d: 12,
        fixtures: [fx("stairs", 13, 9, 2.5, 3), fx("plant", 1, 11, 1, 1)],
        rooms: [
          { type: "event_hall", en: "Roof hall", ar: "قاعة السطح", x: 0, y: 0, w: 13, d: 9, capacity: 80, mode: "approval", amenities: ["sound-system", "projector", "coffee-service"] },
          { type: "solo_room", en: "Sky room", ar: "غرفة السماء", x: 13, y: 0, w: 3, d: 3, capacity: 1, amenities: ["soundproof"] },
        ],
      },
    ],
  },
  {
    slug: "warak",
    owner: "u-owner1",
    city: "beirut",
    status: "approved",
    mode: "instant",
    address: "Hamra Street, Hamra, Beirut",
    lat: 33.8959,
    lng: 35.4829,
    en: ["Warak", "A bright floor in the middle of Hamra, quiet by the windows and busy by the coffee."],
    ar: ["ورق", "طابق مشرق في قلب الحمرا، هادئ قرب النوافذ وحيوي قرب القهوة."],
    amenities: ["wifi", "coffee", "ac", "generator"],
    floors: [
      {
        en: "Main floor",
        ar: "الطابق الرئيسي",
        level: 0,
        w: 16,
        d: 10,
        fixtures: [fx("door", 7, 9.8, 2, 0.2), fx("toilet", 13, 7, 3, 3), fx("window", 0, 0, 16, 0.2)],
        rooms: [
          { type: "open_area", en: "Open desks", ar: "المكاتب المفتوحة", x: 0, y: 0, w: 10, d: 6, capacity: 12, amenities: ["screen"] },
          { type: "meeting_room", en: "Cedar room", ar: "غرفة الأرز", x: 10, y: 0, w: 6, d: 5, capacity: 6, amenities: ["screen", "whiteboard"] },
          { type: "zoom_pod", en: "Call pod", ar: "كبينة المكالمات", x: 10, y: 5, w: 3, d: 2, capacity: 1, amenities: ["soundproof"] },
          { type: "solo_room", en: "Focus room", ar: "غرفة التركيز", x: 0, y: 6, w: 3, d: 4, capacity: 1, amenities: ["soundproof"] },
        ],
      },
    ],
  },
  {
    slug: "warsheh",
    owner: "u-owner2",
    city: "tripoli",
    status: "approved",
    mode: "instant",
    address: "El Mina, Tripoli",
    lat: 34.4528,
    lng: 35.8187,
    en: ["Warsheh", "A workshop-style space near the old port of Tripoli, made for teams that build things."],
    ar: ["ورشة", "مساحة بطابع الورشة قرب الميناء القديم في طرابلس، لفرق تصنع الأشياء."],
    amenities: ["wifi", "coffee", "parking", "generator"],
    floors: [
      {
        en: "Workshop floor",
        ar: "طابق الورشة",
        level: 0,
        w: 14,
        d: 9,
        fixtures: [fx("door", 6, 8.8, 2, 0.2), fx("kitchen", 8, 6, 3, 3)],
        rooms: [
          { type: "workshop_room", en: "Main workshop", ar: "الورشة الرئيسية", x: 0, y: 0, w: 8, d: 9, capacity: 16, amenities: ["projector", "whiteboard", "standing-desks"] },
          { type: "shared_lounge", en: "Harbour lounge", ar: "صالة الميناء", x: 8, y: 0, w: 6, d: 5, capacity: 6, amenities: ["coffee-service"] },
          { type: "meeting_room", en: "Soap room", ar: "غرفة الصابون", x: 11, y: 6, w: 3, d: 3, capacity: 4, amenities: ["whiteboard"] },
        ],
      },
    ],
  },
  {
    slug: "tawleh",
    owner: "u-owner2",
    city: "beirut",
    status: "approved",
    mode: "approval",
    address: "Badaro Street, Badaro, Beirut",
    lat: 33.8748,
    lng: 35.5148,
    en: ["Tawleh", "Long shared tables in Badaro. Everyone works at the same table, and the owner approves each booking."],
    ar: ["طاولة", "طاولات مشتركة طويلة في بدارو. الجميع يعمل على الطاولة نفسها، ويوافق المالك على كل حجز."],
    amenities: ["wifi", "coffee", "ac", "printer"],
    floors: [
      {
        en: "Ground floor",
        ar: "الطابق الأرضي",
        level: 0,
        w: 12,
        d: 8,
        fixtures: [fx("door", 5, 7.8, 2, 0.2), fx("stairs", 9, 4, 2.5, 3)],
        rooms: [
          { type: "open_area", en: "The long table", ar: "الطاولة الطويلة", x: 0, y: 0, w: 12, d: 4, capacity: 14, amenities: ["screen"] },
          { type: "shared_lounge", en: "Sofa corner", ar: "ركن الأرائك", x: 0, y: 4, w: 6, d: 4, capacity: 5, amenities: ["coffee-service"] },
          { type: "zoom_pod", en: "Pod", ar: "كبينة", x: 6, y: 4, w: 2.5, d: 2.5, capacity: 1, amenities: ["soundproof"] },
        ],
      },
      {
        en: "Upstairs",
        ar: "الطابق العلوي",
        level: 1,
        w: 12,
        d: 8,
        fixtures: [fx("stairs", 9, 4, 2.5, 3)],
        rooms: [
          { type: "meeting_room", en: "Room A", ar: "غرفة أ", x: 0, y: 0, w: 5, d: 4, capacity: 6, amenities: ["screen"] },
          { type: "meeting_room", en: "Room B", ar: "غرفة ب", x: 5, y: 0, w: 5, d: 4, capacity: 6, amenities: ["whiteboard"] },
          { type: "private_lounge", en: "Quiet lounge", ar: "الصالة الهادئة", x: 0, y: 4, w: 8, d: 4, capacity: 6, mode: "approval", amenities: ["soundproof", "screen"] },
        ],
      },
    ],
  },
  {
    slug: "rasif",
    owner: "u-owner1",
    city: "byblos",
    status: "approved",
    mode: "instant",
    address: "Old Port, Byblos",
    lat: 34.121,
    lng: 35.648,
    en: ["Rasif", "Desks on the quay at the old port of Byblos, with the boats just outside."],
    ar: ["رصيف", "مكاتب على الرصيف عند الميناء القديم في جبيل، والقوارب خارج النافذة مباشرة."],
    amenities: ["wifi", "coffee", "ac"],
    floors: [
      {
        en: "Quay floor",
        ar: "طابق الرصيف",
        level: 0,
        w: 12,
        d: 8,
        fixtures: [fx("door", 5, 7.8, 2, 0.2), fx("window", 0, 0, 12, 0.2)],
        rooms: [
          { type: "open_area", en: "Sea desks", ar: "مكاتب البحر", x: 0, y: 0, w: 8, d: 8, capacity: 8, amenities: ["screen"] },
          { type: "solo_room", en: "Lighthouse room", ar: "غرفة المنارة", x: 8, y: 0, w: 4, d: 4, capacity: 1, amenities: ["soundproof"] },
          { type: "zoom_pod", en: "Pod", ar: "كبينة", x: 8, y: 4, w: 4, d: 4, capacity: 1, amenities: ["soundproof"] },
        ],
      },
    ],
  },
  {
    slug: "fanous",
    owner: "u-owner2",
    city: "batroun",
    status: "pending",
    mode: "approval",
    address: "Old Town, Batroun",
    lat: 34.2553,
    lng: 35.6585,
    en: ["Fanous", "A small lantern-lit space in the old town of Batroun, opening soon."],
    ar: ["فانوس", "مساحة صغيرة مضاءة بالفوانيس في البلدة القديمة في البترون، تفتح قريباً."],
    amenities: ["wifi", "ac"],
    floors: [
      {
        en: "Main floor",
        ar: "الطابق الرئيسي",
        level: 0,
        w: 10,
        d: 8,
        fixtures: [fx("door", 4, 7.8, 2, 0.2)],
        rooms: [
          { type: "open_area", en: "Lantern desks", ar: "مكاتب الفانوس", x: 0, y: 0, w: 6, d: 8, capacity: 6 },
          { type: "meeting_room", en: "Small room", ar: "الغرفة الصغيرة", x: 6, y: 0, w: 4, d: 4, capacity: 4, amenities: ["screen"] },
        ],
      },
    ],
  },
];

const spacesToSeed: SeedSpace[] = [...firstSpaces, ...moreSpaces].map((x) => (secondFloors[x.slug] ? { ...x, floors: [...x.floors, secondFloors[x.slug]!] } : x));

const ruleSets: { en: string; ar: string }[] = [
  { en: "Take calls in the pods or the phone areas.", ar: "الرجاء إجراء المكالمات في الكبائن المخصصة." },
  { en: "Clean your seat before you leave.", ar: "الرجاء ترك المقعد نظيفاً عند المغادرة." },
  { en: "Keep the volume low in shared rooms.", ar: "الرجاء خفض الصوت في الغرف المشتركة." },
  { en: "Food is fine at the tables, not at the desks.", ar: "الطعام مسموح على الطاولات وليس على المكاتب." },
  { en: "Please arrive within 15 minutes of your start time.", ar: "الرجاء الوصول خلال ١٥ دقيقة من موعد البدء." },
  { en: "Leave rooms the way you found them.", ar: "الرجاء ترك الغرف كما وجدتها." },
];

const demoNames = ["Hadi Mansour", "Yara Aoun", "Tarek Jabbour", "Rita Khalil", "Fadi Najjar", "Zeina Sleiman", "Elie Chahine", "Dina Hobeika", "Jad Karam", "Noor Daher", "Ghada Hamdan", "Pierre Abi Nader", "Salma Itani", "Bassam Fakhoury"];
const demoAccounts = demoNames.map((name, i) => ({ id: `u-demo-${i}`, name, email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@cospace.test`, locale: i % 4 === 3 ? "ar" : "en" }));

// Seats of a seat room, in a grid inside the room.
function seatPositions(room: SeedRoom) {
  return seatGrid({ x: room.x, y: room.y, width: room.w, depth: room.d }, room.capacity).map((p, i) => ({
    name: `Seat ${i + 1}`,
    ...p,
    zone: room.type === "open_area" ? (p.x < room.x + room.w / 2 ? "window" : "middle") : "lounge",
  }));
}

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

  const cities = await db
    .insert(s.cities)
    .values([
      { slug: "beirut", nameEn: "Beirut", nameAr: "بيروت", lat: 33.8938, lng: 35.5018 },
      { slug: "tripoli", nameEn: "Tripoli", nameAr: "طرابلس", lat: 34.4367, lng: 35.8497 },
      { slug: "byblos", nameEn: "Byblos", nameAr: "جبيل", lat: 34.123, lng: 35.6519 },
      { slug: "batroun", nameEn: "Batroun", nameAr: "البترون", lat: 34.2553, lng: 35.6581 },
      { slug: "saida", nameEn: "Saida", nameAr: "صيدا", lat: 33.5631, lng: 35.3689 },
      { slug: "zahle", nameEn: "Zahle", nameAr: "زحلة", lat: 33.8497, lng: 35.9020 },
    ])
    .returning();
  const cityId = (slug: string) => cities.find((c) => c.slug === slug)!.id;

  const amenities = await db
    .insert(s.amenities)
    .values([
      { slug: "wifi", nameEn: "Fast Wi-Fi", nameAr: "إنترنت سريع", icon: "wifi" },
      { slug: "coffee", nameEn: "Coffee and tea", nameAr: "قهوة وشاي", icon: "coffee" },
      { slug: "printer", nameEn: "Printer", nameAr: "طابعة", icon: "printer" },
      { slug: "parking", nameEn: "Parking", nameAr: "موقف سيارات", icon: "parking" },
      { slug: "ac", nameEn: "Air conditioning", nameAr: "تكييف", icon: "snowflake" },
      { slug: "generator", nameEn: "Backup power", nameAr: "كهرباء احتياطية", icon: "zap" },
      { slug: "kitchen", nameEn: "Kitchen", nameAr: "مطبخ", icon: "utensils" },
      { slug: "screen", nameEn: "Screen", nameAr: "شاشة", icon: "monitor" },
      { slug: "whiteboard", nameEn: "Whiteboard", nameAr: "سبورة", icon: "presentation" },
      { slug: "projector", nameEn: "Projector", nameAr: "جهاز عرض", icon: "projector" },
      { slug: "sound-system", nameEn: "Sound system", nameAr: "نظام صوت", icon: "speaker" },
      { slug: "soundproof", nameEn: "Soundproof", nameAr: "عازل للصوت", icon: "volume-x" },
      { slug: "coffee-service", nameEn: "Coffee service", nameAr: "خدمة قهوة", icon: "coffee" },
      { slug: "standing-desks", nameEn: "Standing desks", nameAr: "مكاتب للوقوف", icon: "arrow-up" },
    ])
    .returning();
  const amenityId = (slug: string) => amenities.find((a) => a.slug === slug)!.id;

  const spaceRows = await db
    .insert(s.spaces)
    .values(
      spacesToSeed.map((x) => ({
        ownerId: x.owner,
        cityId: cityId(x.city),
        slug: x.slug,
        status: x.status,
        bookingMode: x.mode,
        address: x.address,
        lat: x.lat,
        lng: x.lng,
      })),
    )
    .returning();
  const spaceId = (slug: string) => spaceRows.find((r) => r.slug === slug)!.id;

  await db.insert(s.spaceTranslations).values(
    spacesToSeed.flatMap((x) => [
      { spaceId: spaceId(x.slug), locale: "en", name: x.en[0], description: x.en[1] },
      { spaceId: spaceId(x.slug), locale: "ar", name: x.ar[0], description: x.ar[1] },
    ]),
  );
  await db.insert(s.spaceAmenities).values(spacesToSeed.flatMap((x) => x.amenities.map((a) => ({ spaceId: spaceId(x.slug), amenityId: amenityId(a) }))));
  await db.insert(s.spaceRules).values(
    spaceRows.flatMap((r, i) =>
      [0, 1, 2 + (i % 4)].flatMap((k, position) => [
        { spaceId: r.id, locale: "en", text: ruleSets[k]!.en, position },
        { spaceId: r.id, locale: "ar", text: ruleSets[k]!.ar, position },
      ]),
    ),
  );
  await db.insert(s.spaceImages).values(
    spacesToSeed.flatMap((x) => (galleries[x.slug] ?? []).map((photo, sortOrder) => ({ spaceId: spaceId(x.slug), ...photo, sortOrder }))),
  );
  // Monday to Friday 08:00-20:00 and Saturday 09:00-14:00 unless the space has its own hours (weekday 0 is Sunday).
  const defaultHours = [
    { weekdays: [1, 2, 3, 4, 5], opens: "08:00", closes: "20:00" },
    { weekdays: [6], opens: "09:00", closes: "14:00" },
  ];
  await db.insert(s.openingHours).values(
    spacesToSeed.flatMap((x) =>
      (x.hours ?? hoursBySlug[x.slug] ?? defaultHours).flatMap((h) => h.weekdays.map((weekday) => ({ spaceId: spaceId(x.slug), weekday, opensAt: h.opens, closesAt: h.closes }))),
    ),
  );

  // Floors, rooms, seats and prices. Every floor goes through the same plan check the owner's editor will use.
  const roomIds = new Map<string, string>(); // "slug/room name" -> id
  const resourceIdsByRoom = new Map<string, string[]>();
  const roomInfos: RoomInfo[] = [];
  for (const sp of spacesToSeed) {
    for (const [index, f] of sp.floors.entries()) {
      const problems = checkFloorPlan({
        floor: { widthM: f.w, depthM: f.d },
        rooms: f.rooms.map((r) => ({ id: r.en, x: r.x, y: r.y, width: r.w, depth: r.d })),
        fixtures: f.fixtures,
      });
      if (problems.length) throw new Error(`${sp.slug} / ${f.en}: ${JSON.stringify(problems)}`);

      const [floor] = await db
        .insert(s.floors)
        .values({ spaceId: spaceId(sp.slug), nameEn: f.en, nameAr: f.ar, level: f.level, sortOrder: index, widthM: f.w, depthM: f.d, fixtures: f.fixtures ?? [] })
        .returning();
      const rooms = await db
        .insert(s.rooms)
        .values(
          f.rooms.map((r) => ({
            floorId: floor!.id,
            type: r.type,
            nameEn: r.en,
            nameAr: r.ar,
            x: r.x,
            y: r.y,
            width: r.w,
            depth: r.d,
            capacity: r.capacity,
            bookingUnit: seatTypes.includes(r.type) ? ("seat" as const) : ("whole" as const),
            bookingMode: r.mode ?? null,
          })),
        )
        .returning();

      for (const [i, room] of rooms.entries()) {
        const def = f.rooms[i]!;
        roomIds.set(`${sp.slug}/${def.en}`, room.id);
        await db.insert(s.spaceImages).values((roomPhotos[def.type] ?? []).map((photo, sortOrder) => ({ spaceId: spaceId(sp.slug), roomId: room.id, ...photo, sortOrder })));
        if (def.amenities?.length) await db.insert(s.roomAmenities).values(def.amenities.map((a) => ({ roomId: room.id, amenityId: amenityId(a) })));
        await db.insert(s.rates).values(
          Object.entries(prices[def.type]).map(([unit, priceCents]) => ({ roomId: room.id, unit: unit as "hour" | "day" | "month", priceCents: Math.round((priceCents! * (sp.factor ?? 1)) / 50) * 50 })),
        );
        const seats =
          room.bookingUnit === "seat"
            ? seatPositions(def)
            : [{ name: def.en, x: def.x + def.w / 2, y: def.y + def.d / 2, zone: null as string | null }];
        const resources = await db.insert(s.resources).values(seats.map((p) => ({ roomId: room.id, name: p.name, x: p.x, y: p.y, zone: p.zone }))).returning();
        resourceIdsByRoom.set(room.id, resources.map((x) => x.id));
        roomInfos.push({ key: `${sp.slug}/${def.en}`, slug: sp.slug, id: room.id, type: def.type, seat: room.bookingUnit === "seat", hourCents: Math.round(((prices[def.type].hour ?? 0) * (sp.factor ?? 1)) / 50) * 50, resources: resources.map((x) => x.id) });
      }
    }
  }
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
