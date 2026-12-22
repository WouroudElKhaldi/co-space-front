// The sample spaces with their floors, rooms, seats, prices and photos. Used by `db:seed` (local) and `db:demo` (any database).
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { seatGrid } from "../features/floorplan/layout";
import { checkFloorPlan } from "../features/spaces/floor-plan";
import type { RoomInfo } from "./seed-activity";
import { galleries, roomPhotos } from "./seed-photos";
import { hoursBySlug, moreSpaces, secondFloors } from "./seed-spaces";
import { fx, type RoomType, type SeedRoom, type SeedSpace } from "./seed-types";
import * as s from "./schema/index";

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

export const spacesToSeed: SeedSpace[] = [...firstSpaces, ...moreSpaces].map((x) => (secondFloors[x.slug] ? { ...x, floors: [...x.floors, secondFloors[x.slug]!] } : x));

const ruleSets: { en: string; ar: string }[] = [
  { en: "Take calls in the pods or the phone areas.", ar: "الرجاء إجراء المكالمات في الكبائن المخصصة." },
  { en: "Clean your seat before you leave.", ar: "الرجاء ترك المقعد نظيفاً عند المغادرة." },
  { en: "Keep the volume low in shared rooms.", ar: "الرجاء خفض الصوت في الغرف المشتركة." },
  { en: "Food is fine at the tables, not at the desks.", ar: "الطعام مسموح على الطاولات وليس على المكاتب." },
  { en: "Please arrive within 15 minutes of your start time.", ar: "الرجاء الوصول خلال ١٥ دقيقة من موعد البدء." },
  { en: "Leave rooms the way you found them.", ar: "الرجاء ترك الغرف كما وجدتها." },
];

// Seats of a seat room, in a grid inside the room.
function seatPositions(room: SeedRoom) {
  return seatGrid({ x: room.x, y: room.y, width: room.w, depth: room.d }, room.capacity).map((p, i) => ({
    name: `Seat ${i + 1}`,
    ...p,
    zone: room.type === "open_area" ? (p.x < room.x + room.w / 2 ? "window" : "middle") : "lounge",
  }));
}

/** Adds the spaces. Their owners, the cities and the amenities must be there already. */
export async function addSpaces(db: Pick<NodePgDatabase<typeof s>, "select" | "insert">, list: SeedSpace[]) {
  const cities = await db.select().from(s.cities);
  const cityId = (slug: string) => cities.find((c) => c.slug === slug)!.id;
  const amenities = await db.select().from(s.amenities);
  const amenityId = (slug: string) => amenities.find((a) => a.slug === slug)!.id;

  const spaceRows = await db
    .insert(s.spaces)
    .values(
      list.map((x) => ({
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
    list.flatMap((x) => [
      { spaceId: spaceId(x.slug), locale: "en", name: x.en[0], description: x.en[1] },
      { spaceId: spaceId(x.slug), locale: "ar", name: x.ar[0], description: x.ar[1] },
    ]),
  );
  await db.insert(s.spaceAmenities).values(list.flatMap((x) => x.amenities.map((a) => ({ spaceId: spaceId(x.slug), amenityId: amenityId(a) }))));
  await db.insert(s.spaceRules).values(
    spaceRows.flatMap((r, i) =>
      [0, 1, 2 + (i % 4)].flatMap((k, position) => [
        { spaceId: r.id, locale: "en", text: ruleSets[k]!.en, position },
        { spaceId: r.id, locale: "ar", text: ruleSets[k]!.ar, position },
      ]),
    ),
  );
  await db.insert(s.spaceImages).values(
    list.flatMap((x) => (galleries[x.slug] ?? []).map((photo, sortOrder) => ({ spaceId: spaceId(x.slug), ...photo, sortOrder }))),
  );
  // Monday to Friday 08:00-20:00 and Saturday 09:00-14:00 unless the space has its own hours (weekday 0 is Sunday).
  const defaultHours = [
    { weekdays: [1, 2, 3, 4, 5], opens: "08:00", closes: "20:00" },
    { weekdays: [6], opens: "09:00", closes: "14:00" },
  ];
  await db.insert(s.openingHours).values(
    list.flatMap((x) =>
      (x.hours ?? hoursBySlug[x.slug] ?? defaultHours).flatMap((h) => h.weekdays.map((weekday) => ({ spaceId: spaceId(x.slug), weekday, opensAt: h.opens, closesAt: h.closes }))),
    ),
  );

  // Floors, rooms, seats and prices. Every floor goes through the same plan check the owner's editor will use.
  const roomIds = new Map<string, string>(); // "slug/room name" -> id
  const resourceIdsByRoom = new Map<string, string[]>();
  const roomInfos: RoomInfo[] = [];
  for (const sp of list) {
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
  return { spaceId, roomIds, resourceIdsByRoom, roomInfos };
}
