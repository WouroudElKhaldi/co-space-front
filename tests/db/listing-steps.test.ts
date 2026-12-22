import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { spaces } from "@/db/schema";
import { decideSpace } from "@/features/approvals/service";
import { deletePhoto, orderPhotos, readPhotoFile, uploadPhoto } from "@/features/listing/photos";
import { createDraftBody, createSpaceOrDraftBody } from "@/features/listing/schema";
import { createSpaceOrDraft, deleteDraft, getStudioSpace, mySpaces, resubmitSpace, updateSpace } from "@/features/listing/service";
import { getSpaceDetail, listSpaces } from "@/features/spaces/service";
import { makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
});
afterAll(async () => {
  await f.cleanup();
});

const png = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const jpg = () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

describe("listing a space in steps", () => {
  it("starts as a private draft that nobody else can see", async () => {
    const owner = f.users.owner;
    const made = await createSpaceOrDraft({ user: owner, body: createSpaceOrDraftBody.parse({ draft: true, name: `Steps ${f.tag}`, citySlug: f.tag }) });
    expect(made.status).toBe("draft");
    const slug = made.slug;
    const draft = await getStudioSpace({ user: owner, slug });
    expect(draft).toMatchObject({ status: "draft", address: null, lat: null, lng: null, roomCount: 0, ready: false, citySlug: f.tag });
    expect(draft.steps.filter((s) => !s.done).map((s) => s.key)).toEqual(["where", "describe", "photos", "rooms", "hours", "contact"]);
    // Hidden from the public, from other owners and from admins.
    await expect(getSpaceDetail(slug, null)).rejects.toMatchObject({ status: 404 });
    await expect(getSpaceDetail(slug, f.users.admin)).rejects.toMatchObject({ status: 404 });
    await expect(getStudioSpace({ user: f.users.otherOwner, slug })).rejects.toMatchObject({ status: 404 });
    await expect(decideSpace({ user: f.users.admin, slug, body: { action: "approve" } })).rejects.toMatchObject({ status: 404 });
    expect((await listSpaces({ limit: 50, locale: "en", city: f.tag } as Parameters<typeof listSpaces>[0])).items.some((s) => s.slug === slug)).toBe(false);
    expect((await mySpaces(owner)).items.find((s) => s.slug === slug)?.status).toBe("draft");
    expect(createDraftBody.safeParse({ draft: true, name: "x y", citySlug: f.tag, address: "no" }).success).toBe(false);
    await expect(createSpaceOrDraft({ user: owner, body: { draft: true, name: "Nope", citySlug: "nowhere" } })).rejects.toMatchObject({ status: 400 });
    await deleteDraft({ user: owner, slug });
  });

  it("is sent only when every step is done, then waits for an admin", async () => {
    const owner = f.users.owner;
    const { slug } = await createSpaceOrDraft({ user: owner, body: { draft: true, name: `Ready ${f.tag}`, citySlug: f.tag } });
    await expect(resubmitSpace({ user: owner, slug })).rejects.toMatchObject({ status: 409, details: { missing: ["where", "describe", "photos", "rooms", "hours", "contact"] } });

    await updateSpace({ user: owner, slug, body: { address: "Main street 1", lat: 33.9, lng: 35.5, description: "Quiet", phone: "+9611234567", openingHours: [{ weekday: 1, opensAt: "08:00", closesAt: "18:00" }] } });
    await uploadPhoto({ user: owner, slug, bytes: png() });
    await expect(resubmitSpace({ user: owner, slug })).rejects.toMatchObject({ details: { missing: ["rooms"] } });
    const [space] = await db.select({ id: spaces.id }).from(spaces).where(eq(spaces.slug, slug));
    const [floor] = (await db.execute(sql`insert into floors (space_id, name_en, name_ar, width_m, depth_m) values (${space!.id}, 'F', 'ط', 10, 10) returning id`)).rows as { id: string }[];
    await db.execute(sql`insert into rooms (floor_id, type, name_en, name_ar, x, y, width, depth, capacity, booking_unit) values (${floor!.id}, 'meeting_room', 'M', 'م', 0, 0, 4, 4, 4, 'whole')`);

    const ready = await getStudioSpace({ user: owner, slug });
    expect(ready).toMatchObject({ ready: true, address: "Main street 1", roomCount: 1 });
    // A draft does not count toward the waiting limit, and others cannot send it.
    await expect(resubmitSpace({ user: f.users.otherOwner, slug })).rejects.toMatchObject({ status: 404 });
    expect(await resubmitSpace({ user: owner, slug })).toEqual({ slug, status: "pending" });
    await expect(deleteDraft({ user: owner, slug })).rejects.toMatchObject({ status: 409 });
    expect((await getSpaceDetail(slug, owner)).status).toBe("pending");
  });
});

describe("photos", () => {
  it("are checked by content, ordered, served only where allowed and deleted with their file", async () => {
    const owner = f.users.owner;
    const { slug } = await createSpaceOrDraft({ user: owner, body: { draft: true, name: `Photos ${f.tag}`, citySlug: f.tag } });
    await expect(uploadPhoto({ user: owner, slug, bytes: new TextEncoder().encode("<html>not an image</html>") })).rejects.toMatchObject({ status: 400 });
    await expect(uploadPhoto({ user: owner, slug, bytes: new Uint8Array(0) })).rejects.toMatchObject({ status: 400 });
    await expect(uploadPhoto({ user: owner, slug, bytes: new Uint8Array(2_600_000).fill(0xff) })).rejects.toMatchObject({ status: 400 });
    await expect(uploadPhoto({ user: f.users.otherOwner, slug, bytes: png() })).rejects.toMatchObject({ status: 404 });

    const a = await uploadPhoto({ user: owner, slug, bytes: png() });
    const b = await uploadPhoto({ user: owner, slug, bytes: jpg() });
    expect((await getStudioSpace({ user: owner, slug })).photos.map((p) => p.id)).toEqual([a.id, b.id]);
    await orderPhotos({ user: owner, slug, ids: [b.id, a.id] });
    expect((await getStudioSpace({ user: owner, slug })).photos.map((p) => p.id)).toEqual([b.id, a.id]);
    await expect(orderPhotos({ user: owner, slug, ids: [a.id] })).rejects.toMatchObject({ status: 400 });
    await expect(orderPhotos({ user: owner, slug, ids: [a.id, a.id] })).rejects.toMatchObject({ status: 400 });
    await expect(orderPhotos({ user: f.users.otherOwner, slug, ids: [a.id, b.id] })).rejects.toMatchObject({ status: 404 });

    const file = await readPhotoFile(a.url.split("/").pop()!);
    expect(file).toMatchObject({ mimeType: "image/png", status: "draft", ownerId: owner.id });
    await expect(deletePhoto({ user: f.users.otherOwner, slug, photoId: a.id })).rejects.toMatchObject({ status: 404 });
    await deletePhoto({ user: owner, slug, photoId: a.id });
    expect(await readPhotoFile(a.url.split("/").pop()!)).toBeNull();
    expect((await getStudioSpace({ user: owner, slug })).photos.map((p) => p.id)).toEqual([b.id]);
  });
});
