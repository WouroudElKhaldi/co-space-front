// Adds demo spaces, bookings and events to a database without touching anything else, for a site that has no real spaces yet.
// The demo owners and guests have no password, so nobody can sign in as them. There are no made-up reviews.
//   npm run db:demo             adds what is missing
//   npm run db:demo -- remove   takes it all away again, with any bookings people made in the demo spaces
import { inArray, like } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { addDays, localParts, zonedInstant } from "../lib/time";
import { addActivity, guests } from "./demo-activity";
import { addSpaces, spacesToSeed } from "./sample-spaces";
import { eventTemplates } from "./seed-activity";
import * as s from "./schema/index";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const pool = new Pool({ connectionString: url });
const db = drizzle(pool, { schema: s });

const tz = "Asia/Beirut";
const owners = [
  { id: "demo-u-owner", name: "Maya Frem", email: "demo-maya@cospace.test" },
  { id: "demo-u-owner1", name: "Nour Haddad", email: "demo-nour@cospace.test" },
  { id: "demo-u-owner2", name: "Karim Saab", email: "demo-karim@cospace.test" },
];

// Visitors can see these, so each one says what it is.
const spaces = spacesToSeed
  .filter((x) => x.status === "approved")
  .map((x) => ({ ...x, owner: `demo-${x.owner}`, en: [x.en[0], `${x.en[1]} (Demo space)`] as [string, string], ar: [x.ar[0], `${x.ar[1]} (مساحة تجريبية)`] as [string, string] }));

const has = async (id: string) => (await db.select({ id: s.user.id }).from(s.user).where(like(s.user.id, id))).length > 0;

async function add() {
  const done: string[] = [];
  if (!(await has("demo-u-owner%"))) done.push(await addTheSpaces());
  if (!(await has("demo-u-guest%"))) done.push(await db.transaction((tx) => addActivity(tx)));
  return done.length ? `added ${done.join(", ")}` : "the demo data is already there";
}

function addTheSpaces() {
  return db.transaction(async (tx) => {
    await tx.insert(s.user).values(owners.map((o) => ({ ...o, emailVerified: true, role: "owner" as const })));
    const { spaceId } = await addSpaces(tx, spaces);

    // Two events a week for six weeks. They take no room, so they block no bookings.
    const today = localParts(new Date(), tz).date;
    const events = Array.from({ length: 12 }, (_, i) => {
      const t = eventTemplates[i % eventTemplates.length]!;
      const date = addDays(today, 2 + Math.floor(i / 2) * 7 + (i % 2) * 3);
      return {
        spaceId: spaceId(spaces[(i * 3) % spaces.length]!.slug),
        title: t.en,
        titleAr: t.ar,
        description: `${t.descEn} (Demo event)`,
        descriptionAr: `${t.descAr} (فعالية تجريبية)`,
        startsAt: zonedInstant(date, t.start * 60, tz),
        endsAt: zonedInstant(date, (t.start + t.hours) * 60, tz),
        capacity: t.capacity,
        kind: t.kind,
      };
    });
    await tx.insert(s.events).values(events);
    return `${spaces.length} demo spaces and ${events.length} demo events`;
  });
}

async function remove() {
  return db.transaction(async (tx) => {
    const ids = (await tx.select({ id: s.spaces.id }).from(s.spaces).where(like(s.spaces.ownerId, "demo-u-owner%"))).map((x) => x.id);
    if (ids.length) {
      await tx.delete(s.bookings).where(inArray(s.bookings.spaceId, ids));
      await tx.delete(s.spaces).where(inArray(s.spaces.id, ids));
    }
    await tx.delete(s.user).where(inArray(s.user.id, [...owners, ...guests].map((o) => o.id)));
    return `removed ${ids.length} demo spaces`;
  });
}

(process.argv[2] === "remove" ? remove() : add())
  .then((message) => console.log(message))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
