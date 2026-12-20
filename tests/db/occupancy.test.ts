import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from "vitest";
import { Client } from "pg";

// Runs against a real Postgres (npm run db:start, or docker compose up -d), inside a transaction that is rolled back.
const client = new Client({ connectionString: process.env.DATABASE_URL });
let resourceId: string;

beforeAll(() => client.connect());
afterAll(() => client.end());

beforeEach(async () => {
  await client.query("begin");
  await client.query(`insert into "user" (id, name, email) values ('u1', 'Owner', 'owner@test.local')`);
  const city = await client.query(`insert into cities (slug, name_en, name_ar, lat, lng) values ('t', 'T', 'ت', 33, 35) returning id`);
  const space = await client.query(
    `insert into spaces (owner_id, city_id, slug, address, lat, lng) values ('u1', $1, 't', 'x', 33, 35) returning id`,
    [city.rows[0].id],
  );
  const floor = await client.query(`insert into floors (space_id, name_en, name_ar, width_m, depth_m) values ($1, 'F', 'ط', 10, 10) returning id`, [space.rows[0].id]);
  const room = await client.query(
    `insert into rooms (floor_id, type, name_en, name_ar, x, y, width, depth, capacity, booking_unit) values ($1, 'open_area', 'R', 'غ', 0, 0, 5, 5, 4, 'seat') returning id`,
    [floor.rows[0].id],
  );
  const resource = await client.query(`insert into resources (room_id, name) values ($1, 'Seat 1') returning id`, [room.rows[0].id]);
  resourceId = resource.rows[0].id;
});
afterEach(() => client.query("rollback"));

const closure = (from: string, to: string, active = true) =>
  client.query(
    `insert into occupancy (resource_id, starts_at, ends_at, kind, active) values ($1, $2, $3, 'closure', $4)`,
    [resourceId, from, to, active],
  );

describe("occupancy overlap constraint", () => {
  it("refuses two active rows that overlap on the same resource", async () => {
    await closure("2030-01-01T09:00Z", "2030-01-01T12:00Z");
    await expect(closure("2030-01-01T11:00Z", "2030-01-01T13:00Z")).rejects.toMatchObject({ code: "23P01" });
  });

  it("allows a row that starts exactly when another ends", async () => {
    await closure("2030-01-01T09:00Z", "2030-01-01T12:00Z");
    await expect(closure("2030-01-01T12:00Z", "2030-01-01T14:00Z")).resolves.toBeDefined();
  });

  it("ignores rows that are no longer active", async () => {
    await closure("2030-01-01T09:00Z", "2030-01-01T12:00Z", false);
    await expect(closure("2030-01-01T10:00Z", "2030-01-01T11:00Z")).resolves.toBeDefined();
  });

  it("refuses a range that ends before it starts", async () => {
    await expect(closure("2030-01-01T12:00Z", "2030-01-01T09:00Z")).rejects.toMatchObject({ code: "23514" });
  });
});
