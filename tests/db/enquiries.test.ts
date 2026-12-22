import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { LOOKS } from "@/emails/look";
import { outbox } from "@/lib/email";
import { contactBody } from "@/features/enquiries/schema";
import { listSpaceEnquiries, listTeamEnquiries, sendEnquiry, setEnquiryStatus } from "@/features/enquiries/service";
import { makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
});
afterAll(async () => {
  await db.execute(sql`delete from enquiries where email like ${`${f.tag}-%`}`);
  await f.cleanup();
});

const body = (over: Record<string, unknown> = {}) => contactBody.parse({ name: "Lina", email: `${f.tag}-lina@fixture.test`, topic: "other", message: "Hello there", ...over });
const flush = () => new Promise((r) => setTimeout(r, 20));

describe("contact messages", () => {
  it("stores a general message without an account and sends it to the team address", async () => {
    const saved = await sendEnquiry({ user: null, body: body({ topic: "listing", extra: "3 people" }) });
    expect(saved.status).toBe("new");
    const [row] = (await db.execute(sql`select kind, topic, extra, space_id, user_id from enquiries where id = ${saved.id}`)).rows;
    expect(row).toMatchObject({ kind: "contact", topic: "listing", extra: "3 people", space_id: null, user_id: null });
  });

  it("sends a message about a space to its owner, with the sender as reply address", async () => {
    outbox.length = 0;
    const saved = await sendEnquiry({ user: f.users.member, body: body({ topic: "booking", spaceSlug: f.slug, message: "Is a monthly rate possible?" }) });
    await flush();
    const mail = outbox.find((m) => m.to === f.users.owner.email);
    expect(mail?.replyTo).toBe(`${f.tag}-lina@fixture.test`);
    expect(mail?.text).toContain("monthly rate");
    const [row] = (await db.execute(sql`select kind, user_id from enquiries where id = ${saved.id}`)).rows;
    expect(row).toMatchObject({ kind: "yearly", user_id: f.users.member.id });
  });

  it("does not show a space that is not approved or does not exist", async () => {
    await expect(sendEnquiry({ user: null, body: body({ spaceSlug: f.pendingSlug }) })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(sendEnquiry({ user: null, body: body({ spaceSlug: "nope-nope" }) })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("refuses bad input and html is never trusted in the email", async () => {
    expect(contactBody.safeParse({ name: "", email: "x", topic: "spam", message: "hi" }).success).toBe(false);
    expect(contactBody.safeParse({ name: "A", email: "a@b.co", topic: "other", message: "x".repeat(2001) }).success).toBe(false);
    expect(contactBody.safeParse({ name: "A", email: "a@b.co", topic: "other", message: "hello", admin: true }).success).toBe(false);
    outbox.length = 0;
    await sendEnquiry({ user: null, body: body({ spaceSlug: f.slug, message: "<script>alert(1)</script>" }) });
    await flush();
    expect(outbox.at(-1)?.html(LOOKS.ember)).not.toContain("<script>");
  });
});

describe("reading and closing enquiries", () => {
  it("shows the owner their space's enquiries and nobody else", async () => {
    const mine = await listSpaceEnquiries({ user: f.users.owner, slug: f.slug, query: { limit: 50 } });
    expect(mine.items.length).toBeGreaterThanOrEqual(2);
    expect(mine.items.every((i) => i.spaceSlug === f.slug)).toBe(true);
    expect((await listSpaceEnquiries({ user: f.users.admin, slug: f.slug, query: { limit: 50 } })).items.length).toBe(mine.items.length);
    await expect(listSpaceEnquiries({ user: f.users.otherOwner, slug: f.slug, query: { limit: 50 } })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(listSpaceEnquiries({ user: f.users.member, slug: f.slug, query: { limit: 50 } })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("pages with a cursor", async () => {
    const first = await listSpaceEnquiries({ user: f.users.owner, slug: f.slug, query: { limit: 1 } });
    expect(first.items).toHaveLength(1);
    const second = await listSpaceEnquiries({ user: f.users.owner, slug: f.slug, query: { limit: 1, cursor: first.nextCursor! } });
    expect(second.items[0]!.id).not.toBe(first.items[0]!.id);
  });

  it("shows general messages to admins only", async () => {
    const team = await listTeamEnquiries({ user: f.users.admin, query: { limit: 50 } });
    expect(team.items.some((i) => i.email === `${f.tag}-lina@fixture.test`)).toBe(true);
    expect(team.items.every((i) => i.spaceId === null)).toBe(true);
    await expect(listTeamEnquiries({ user: f.users.owner, query: { limit: 50 } })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("lets the owner mark one answered, writes an audit entry, and keeps others out", async () => {
    const [item] = (await listSpaceEnquiries({ user: f.users.owner, slug: f.slug, query: { limit: 1 } })).items;
    await expect(setEnquiryStatus({ user: f.users.otherOwner, id: item!.id, status: "closed" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await setEnquiryStatus({ user: f.users.owner, id: item!.id, status: "answered" })).toMatchObject({ status: "answered" });
    const audit = await db.execute(sql`select 1 from audit_log where entity = 'enquiry' and entity_id = ${item!.id}`);
    expect(audit.rows).toHaveLength(1);
    const answered = await listSpaceEnquiries({ user: f.users.owner, slug: f.slug, query: { limit: 50, status: "answered" } });
    expect(answered.items.map((i) => i.id)).toEqual([item!.id]);
  });

  it("only admins can change a general message", async () => {
    const [item] = (await listTeamEnquiries({ user: f.users.admin, query: { limit: 1 } })).items;
    await expect(setEnquiryStatus({ user: f.users.owner, id: item!.id, status: "closed" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await setEnquiryStatus({ user: f.users.admin, id: item!.id, status: "closed" })).toMatchObject({ status: "closed" });
  });
});
