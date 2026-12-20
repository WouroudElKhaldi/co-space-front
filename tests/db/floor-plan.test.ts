import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";

// Constraints on rooms, rates and bookings. Runs in a transaction that is rolled back.
const client = new Client({ connectionString: process.env.DATABASE_URL });
// A statement that fails aborts the transaction, so each one runs inside a savepoint that is undone on failure.
const q = async (text: string, params?: unknown[]) => {
  if (text === "begin" || text === "rollback") return client.query(text);
  await client.query("savepoint attempt");
  try {
    return await client.query(text, params);
  } catch (error) {
    await client.query("rollback to savepoint attempt");
    throw error;
  }
};
let spaceId: string;
let floorId: string;

beforeAll(() => client.connect());
afterAll(() => client.end());

beforeEach(async () => {
  await q("begin");
  await q(`insert into "user" (id, name, email) values ('u1', 'Owner', 'owner@test.local')`);
  const city = await q(`insert into cities (slug, name_en, name_ar, lat, lng) values ('t', 'T', 'ت', 33, 35) returning id`);
  const space = await q(
    `insert into spaces (owner_id, city_id, slug, address, lat, lng) values ('u1', $1, 't', 'x', 33, 35) returning id`,
    [city.rows[0].id],
  );
  spaceId = space.rows[0].id;
  const floor = await q(
    `insert into floors (space_id, name_en, name_ar, level, width_m, depth_m) values ($1, 'Basement', 'قبو', -1, 10, 10) returning id`,
    [spaceId],
  );
  floorId = floor.rows[0].id;
});
afterEach(() => q("rollback"));

const room = (type: string, capacity: number, unit = "whole", width = 4) =>
  q(
    `insert into rooms (floor_id, type, name_en, name_ar, x, y, width, depth, capacity, booking_unit)
     values ($1, $2, 'R', 'غ', 0, 0, $3, 4, $4, $5) returning id`,
    [floorId, type, width, capacity, unit],
  );

describe("floors and rooms", () => {
  it("allows a negative level and one floor per level", async () => {
    await expect(
      q(`insert into floors (space_id, name_en, name_ar, level, width_m, depth_m) values ($1, 'B', 'ب', -1, 5, 5)`, [spaceId]),
    ).rejects.toMatchObject({ code: "23505" });
  });

  it("refuses a solo room for more than one person", async () => {
    await expect(room("solo_room", 2)).rejects.toMatchObject({ code: "23514" });
    await expect(room("solo_room", 1)).resolves.toBeDefined();
  });

  it("refuses zero capacity and empty sizes", async () => {
    await expect(room("meeting_room", 0)).rejects.toMatchObject({ code: "23514" });
    await expect(room("meeting_room", 4, "whole", 0)).rejects.toMatchObject({ code: "23514" });
  });

  it("refuses fixtures that are not a list", async () => {
    await expect(q(`update floors set fixtures = '{}'::jsonb where id = $1`, [floorId])).rejects.toMatchObject({ code: "23514" });
  });
});

describe("rates", () => {
  it("belongs to a room or a resource, never both and never neither", async () => {
    const r = (await room("meeting_room", 4)).rows[0].id;
    const res = (await q(`insert into resources (room_id, name) values ($1, 'S') returning id`, [r])).rows[0].id;
    const insert = (roomId: string | null, resourceId: string | null) =>
      q(`insert into rates (room_id, resource_id, unit, price_cents) values ($1, $2, 'hour', 100)`, [roomId, resourceId]);
    await expect(insert(r, res)).rejects.toMatchObject({ code: "23514" });
    await expect(insert(null, null)).rejects.toMatchObject({ code: "23514" });
    await insert(r, null);
    await expect(insert(r, null)).rejects.toMatchObject({ code: "23505" });
    await expect(insert(null, res)).resolves.toBeDefined();
  });
});

describe("bookings", () => {
  it("one booking can hold several resources, and the rule still protects each of them", async () => {
    const r = (await room("shared_lounge", 4, "seat")).rows[0].id;
    const seats = (
      await q(`insert into resources (room_id, name) values ($1, 'S1'), ($1, 'S2') returning id`, [r])
    ).rows.map((x) => x.id);
    await q(`insert into "user" (id, name, email) values ('u2', 'M', 'm@test.local')`);
    const booking = await q(
      `insert into bookings (user_id, space_id, room_id, seats, starts_at, ends_at, status, booking_mode, rate_unit, price_cents, check_in_code, public_token)
       values ('u2', $1, $2, 2, '2030-01-01T09:00Z', '2030-01-01T11:00Z', 'confirmed', 'instant', 'hour', 500, '1234', 'tok') returning id`,
      [spaceId, r],
    );
    for (const seat of seats) {
      await q(
        `insert into occupancy (resource_id, starts_at, ends_at, kind, booking_id) values ($1, '2030-01-01T09:00Z', '2030-01-01T11:00Z', 'booking', $2)`,
        [seat, booking.rows[0].id],
      );
    }
    const rows = await q(`select count(*)::int as n from occupancy where booking_id = $1`, [booking.rows[0].id]);
    expect(rows.rows[0].n).toBe(2);
    await expect(
      q(`insert into occupancy (resource_id, starts_at, ends_at, kind) values ($1, '2030-01-01T10:00Z', '2030-01-01T12:00Z', 'closure')`, [seats[0]]),
    ).rejects.toMatchObject({ code: "23P01" });
  });
});
