/** Free-licence photos from Unsplash that the site itself uses (spaces bring their own, from the database). */
export const unsplash = (id: string) => `https://images.unsplash.com/photo-${id}`;

/** One picture for each kind of room, used on the home page and in filters. */
export const ROOM_PHOTO = {
  pod: unsplash("1497366754035-f200968a6e72"),
  solo: unsplash("1497215842964-222b430dc094"),
  open: unsplash("1600508774634-4e11d34730e2"),
  lounge: unsplash("1524758631624-e2822e304c36"),
  plounge: unsplash("1604328698692-f76ea9498e76"),
  meeting: unsplash("1571624436279-b272aff752b5"),
  workshop: unsplash("1542744173-8e7e53415bb0"),
  event: unsplash("1505373877841-8d25f7d46678"),
} as const;

export const SITE_PHOTO = {
  contact: unsplash("1524758631624-e2822e304c36"),
  aboutLaughing: unsplash("1522202176988-66273c2fd55f"),
  aboutDesk: unsplash("1527192491265-7e15c55b1ed2"),
  aboutCoffee: unsplash("1495474472287-4d71bcdd2085"),
  aboutCafe: unsplash("1522071820081-009f0129c71c"),
  aboutLights: unsplash("1481627834876-b7833e8f5570"),
  eventsHall: unsplash("1523580494863-6f3031224c94"),
  ownersCafe: unsplash("1600508774634-4e11d34730e2"),
  ownersKeyboard: unsplash("1497215728101-856f4ea42174"),
  ownersHighFive: unsplash("1524758631624-e2822e304c36"),
  ownersLoft: unsplash("1497366811353-6870744d04b2"),
} as const;

/** About: a day at a space, hour by hour. */
export const DAY_PHOTO = [
  unsplash("1453614512568-c4024d13c247"),
  unsplash("1564069114553-7215e1ff1890"),
  unsplash("1528605248644-14dd04022da1"),
  unsplash("1552664730-d307ca884978"),
  unsplash("1507842217343-583bb7270b66"),
  unsplash("1554118811-1e0d58224f24"),
] as const;

/** Pictures for events that have none of their own, by what kind of event it is. */
const EVENT_PHOTOS: Record<string, string[]> = {
  social: [SITE_PHOTO.aboutLaughing, DAY_PHOTO[0], SITE_PHOTO.aboutCafe],
  learn: [ROOM_PHOTO.workshop, DAY_PHOTO[3]],
  talk: [SITE_PHOTO.eventsHall, ROOM_PHOTO.event],
  quiet: [DAY_PHOTO[4], SITE_PHOTO.aboutLights],
};

/** The event's own photo, or one that suits it. The same event always gets the same one. */
export function eventPhoto(e: { coverUrl: string | null; kind: string | null; title: string }) {
  const pool = EVENT_PHOTOS[e.kind ?? ""] ?? [ROOM_PHOTO.event];
  return e.coverUrl ?? pool[[...e.title].reduce((n, c) => n + c.charCodeAt(0), 0) % pool.length]!;
}

/** Puts a different photo first on each space, as long as it has one that no space before it leads with. */
export function spreadCovers<P extends { url: string }, S extends { photos: P[]; cover: P | null }>(spaces: S[]): S[] {
  const used = new Set<string>();
  return spaces.map((s) => {
    const own = [...new Map(s.photos.map((p) => [p.url, p])).values()];
    const first = own.find((p) => !used.has(p.url)) ?? own[0] ?? s.cover;
    if (!first) return s;
    used.add(first.url);
    return { ...s, cover: first, photos: [first, ...own.filter((p) => p !== first)] };
  });
}
