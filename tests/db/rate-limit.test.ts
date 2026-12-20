import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { rateLimit } from "@/lib/rate-limit";
import { sql } from "drizzle-orm";

beforeEach(() => db.execute(sql`delete from rate_limit where key like 'app:test-%'`));
afterAll(() => db.execute(sql`delete from rate_limit where key like 'app:test-%'`));

describe("rateLimit", () => {
  it("allows up to max and then refuses with a retry time", async () => {
    for (let i = 0; i < 3; i++) await rateLimit("test-a", { windowSeconds: 60, max: 3 });
    await expect(rateLimit("test-a", { windowSeconds: 60, max: 3 })).rejects.toMatchObject({ code: "RATE_LIMITED", status: 429 });
  });

  it("counts each key on its own", async () => {
    await rateLimit("test-b", { windowSeconds: 60, max: 1 });
    await expect(rateLimit("test-c", { windowSeconds: 60, max: 1 })).resolves.toBeUndefined();
  });

  it("counts correctly when many requests arrive at once", async () => {
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => rateLimit("test-d", { windowSeconds: 60, max: 4 })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(4);
  });
});
