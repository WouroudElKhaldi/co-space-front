import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { listPeople, listPeopleQuery, personOverview, personSpaces, spaceOwner } from "@/features/admin/people";
import { makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
});
afterAll(async () => {
  await f.cleanup();
});

const ask = (query: Record<string, unknown>) => listPeople({ user: f.users.admin, query: listPeopleQuery.parse(query) });

describe("the admin's people", () => {
  it("looks like a missing page to everyone else", async () => {
    for (const user of [f.users.owner, f.users.member]) {
      await expect(listPeople({ user, query: listPeopleQuery.parse({}) })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(personOverview({ user, id: f.users.owner.id, query: { locale: "en" } })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(personSpaces({ user, id: f.users.owner.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(spaceOwner({ user, slug: f.slug })).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
  });

  it("puts owners with their spaces on one list and people who book on the other", async () => {
    const owners = await ask({ kind: "owners", q: f.users.owner.email });
    expect(owners.items).toHaveLength(1);
    expect(owners.items[0]!.spaces.map((s) => [s.slug, s.status]).sort()).toEqual([[f.slug, "approved"], [f.pendingSlug, "pending"]].sort());
    expect((await ask({ kind: "members", q: f.users.owner.email })).items).toEqual([]);
    expect((await ask({ kind: "members", q: f.users.member.email })).items.map((p) => p.id)).toEqual([f.users.member.id]);
    // A space's name finds its owner, and % is a letter like any other.
    expect((await ask({ kind: "owners", q: `Space ${f.pendingSlug}` })).items.map((p) => p.id)).toEqual([f.users.owner.id]);
    expect((await ask({ kind: "owners", q: `${f.tag}%zz%` })).items).toEqual([]);
  });

  it("pages through everyone once", async () => {
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await ask({ kind: "members", q: f.tag, limit: 1, cursor });
      seen.push(...page.items.map((p) => p.id));
      cursor = page.nextCursor ?? undefined;
    } while (cursor && seen.length < 20);
    expect(seen).toContain(f.users.member.id);
    expect(seen).toContain(f.users.otherMember.id);
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("opens an owner's dashboard, but never a draft", async () => {
    await db.execute(sql`update spaces set status = 'draft' where id = ${f.pendingId}`);
    const view = await personOverview({ user: f.users.admin, id: f.users.owner.id, query: { locale: "en" } });
    expect(view.person.email).toBe(f.users.owner.email);
    expect(view.spaces.map((s) => s.slug)).toEqual([f.slug]);
    expect((await personSpaces({ user: f.users.admin, id: f.users.owner.id })).items.map((s) => s.slug)).toEqual([f.slug]);
    expect(await spaceOwner({ user: f.users.admin, slug: f.slug })).toMatchObject({ owner: { id: f.users.owner.id } });
    await expect(spaceOwner({ user: f.users.admin, slug: f.pendingSlug })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(personOverview({ user: f.users.admin, id: "nobody", query: { locale: "en" } })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
