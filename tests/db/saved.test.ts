import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { listSaved, saveSpace, savedSlugs, unsaveSpace } from "@/features/saved/service";
import { makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
});
afterAll(() => f.cleanup());

const query = { limit: 20, locale: "en" as const };

describe("saved spaces", () => {
  it("saves a space, lists it as a card, and saving again changes nothing", async () => {
    expect(await saveSpace(f.users.member, f.slug)).toEqual({ saved: true });
    await saveSpace(f.users.member, f.slug);
    const list = await listSaved(f.users.member, query);
    expect(list.items.map((i) => i.slug)).toEqual([f.slug]);
    expect(list.items[0]).toHaveProperty("photos");
    expect(list.items[0]).toHaveProperty("busyToday");
    expect(await savedSlugs(f.users.member)).toEqual({ slugs: [f.slug] });
  });

  it("keeps each person's list to themselves", async () => {
    expect((await listSaved(f.users.otherMember, query)).items).toEqual([]);
    expect(await savedSlugs(f.users.otherMember)).toEqual({ slugs: [] });
  });

  it("does not save a space that is not approved or does not exist", async () => {
    await expect(saveSpace(f.users.member, f.pendingSlug)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(saveSpace(f.users.member, "nope-nope")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("hides a saved space that stops being approved", async () => {
    await saveSpace(f.users.member, f.slug);
    await db.execute(sql`update spaces set status = 'archived' where id = ${f.spaceId}`);
    expect((await listSaved(f.users.member, query)).items).toEqual([]);
    expect(await savedSlugs(f.users.member)).toEqual({ slugs: [] });
    await db.execute(sql`update spaces set status = 'approved' where id = ${f.spaceId}`);
    expect(await savedSlugs(f.users.member)).toEqual({ slugs: [f.slug] });
  });

  it("removes it, and removing twice is fine", async () => {
    expect(await unsaveSpace(f.users.member, f.slug)).toEqual({ saved: false });
    expect(await unsaveSpace(f.users.member, f.slug)).toEqual({ saved: false });
    expect(await unsaveSpace(f.users.member, "nope-nope")).toEqual({ saved: false });
    expect((await listSaved(f.users.member, query)).items).toEqual([]);
  });
});
