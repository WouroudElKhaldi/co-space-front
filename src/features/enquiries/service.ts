import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { env } from "@/lib/env";
import { sendEmailInBackground } from "@/lib/email";
import { notFound } from "@/lib/errors";
import { decodeCursor, encodeCursor, type SessionUser } from "@/lib/http";
import { z } from "zod";
import { can } from "@/features/team/permissions";
import { enquiryEmail } from "@/emails/enquiry";
import * as repo from "./repository";
import type { ContactBody } from "./schema";

/** A message from the contact form. Anyone may send one, signed in or not. */
export async function sendEnquiry(input: { user: SessionUser | null; body: ContactBody }) {
  const { body } = input;
  const space = body.spaceSlug ? await repo.spaceBySlug(db, body.spaceSlug) : null;
  // Only approved spaces can be written to; anything else looks like it does not exist.
  if (body.spaceSlug && (!space || space.status !== "approved")) throw notFound("Space not found");

  const enquiry = await repo.insertEnquiry(db, {
    kind: space ? "yearly" : "contact",
    topic: body.topic,
    spaceId: space?.id ?? null,
    userId: input.user?.id ?? null,
    name: body.name,
    email: body.email,
    message: body.message,
    extra: body.extra ?? null,
  });

  // The owner gets enquiries about their space; the rest go to the team address, if one is set.
  const to = space ? space.ownerEmail : env.CONTACT_EMAIL;
  if (to) sendEmailInBackground(enquiryEmail({ to, spaceName: space?.nameEn ?? null, enquiry }));
  return { id: enquiry.id, status: enquiry.status, createdAt: enquiry.createdAt };
}

const cursorSchema = z.object({ createdAt: z.coerce.date(), id: z.string().uuid() });

async function page(where: ReturnType<typeof and>, query: { status?: "new" | "answered" | "closed"; limit: number; cursor?: string }) {
  const cursor = decodeCursor(query.cursor, cursorSchema);
  const rows = await repo.listFor(db, where, query.status, query.limit, cursor);
  const items = rows.slice(0, query.limit);
  const last = items[items.length - 1];
  return { items, nextCursor: rows.length > query.limit && last ? encodeCursor({ createdAt: last.createdAt, id: last.id }) : null };
}

/** The enquiries about one of my spaces. */
export async function listSpaceEnquiries(input: { user: SessionUser; slug: string; query: { status?: "new" | "answered" | "closed"; limit: number; cursor?: string } }) {
  const space = await repo.spaceBySlug(db, input.slug);
  if (!space || !(await can(input.user, space, "bookings.view"))) throw notFound("Space not found");
  return page(eq(s.enquiries.spaceId, space.id), input.query);
}

/** Messages that are not about one space: for the team (admins). */
export async function listTeamEnquiries(input: { user: SessionUser; query: { status?: "new" | "answered" | "closed"; limit: number; cursor?: string } }) {
  if (input.user.role !== "admin") throw notFound("Not found");
  return page(repo.noSpace, input.query);
}

export async function setEnquiryStatus(input: { user: SessionUser; id: string; status: "new" | "answered" | "closed" }) {
  return db.transaction(async (tx) => {
    const found = await repo.withOwner(tx, input.id);
    const allowed = found && (found.spaceId ? await can(input.user, { id: found.spaceId, ownerId: found.ownerId! }, "bookings.manage") : input.user.role === "admin");
    if (!found || !allowed) throw notFound("Enquiry not found");
    const updated = await repo.setStatus(tx, input.id, input.status);
    await writeAudit(tx, { actorId: input.user.id, action: "enquiry.status", entity: "enquiry", entityId: input.id, data: { from: found.status, to: input.status } });
    return updated;
  });
}
