import { randomUUID } from "node:crypto";
import { and, eq, gt, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { auth } from "@/lib/auth";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import type { SessionUser } from "@/lib/http";
import { modeOf } from "./mode";
import { getOnboarding } from "@/features/onboarding/service";

export const updateMeBody = z
  .object({ name: z.string().trim().min(1).max(80), locale: z.enum(["en", "ar"]), mode: z.enum(["booking", "hosting"]) })
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, "Send a name, a locale or a mode");

export const deleteMeBody = z.object({ password: z.string().min(1).max(200) }).strict();

const mine = async (user: SessionUser) => {
  const [row] = await db
    .select({ id: s.user.id, name: s.user.name, email: s.user.email, emailVerified: s.user.emailVerified, image: s.user.image, role: s.user.role, locale: s.user.locale, createdAt: s.user.createdAt })
    .from(s.user)
    .where(eq(s.user.id, user.id));
  if (!row) throw notFound("Account not found");
  return row;
};

/** The account, plus whether the welcome screen should be shown (owners who have not finished it). */
export async function getMe(user: SessionUser) {
  const me = await mine(user);
  const { show, done } = await getOnboarding({ id: me.id, role: me.role });
  // `hasStudio`: they list a space, or they work in one.
  return { ...me, onboarding: { show, done }, ...(await modeOf(me.id)) };
}

/** Only the name, the language and booking or hosting can be changed here. The email and the role never can. */
export async function updateMe(user: SessionUser, body: z.infer<typeof updateMeBody>) {
  await db.update(s.user).set({ ...body, updatedAt: new Date() }).where(eq(s.user.id, user.id));
  return { ...(await mine(user)), ...(await modeOf(user.id)) };
}

/**
 * Deletes the account the way the privacy page says: the sign-in, saved spaces, notifications, messages and places at
 * events go; coming bookings are cancelled; what other people need (their past bookings, reviews) stays under the
 * name "Deleted user". It needs the password, so a stolen session cannot do it. A person who still has a space
 * must archive or hand it over first.
 */
export async function deleteMe(input: { user: SessionUser; password: string; now?: Date }) {
  const now = input.now ?? new Date();
  const [credential] = await db.select({ hash: s.account.password }).from(s.account).where(and(eq(s.account.userId, input.user.id), eq(s.account.providerId, "credential")));
  if (!credential?.hash) throw invalid("This account signs in with Google and has no password. Ask us by email to delete it.");
  const { password } = await auth.$context;
  if (!(await password.verify({ hash: credential.hash, password: input.password }))) throw forbidden("Wrong password");

  await db.transaction(async (tx) => {
    const spaces = await tx.select({ id: s.spaces.id }).from(s.spaces).where(and(eq(s.spaces.ownerId, input.user.id), ne(s.spaces.status, "archived")));
    if (spaces.length) throw conflict("You still have spaces. Archive them or ask us to hand them over first.", { spaces: spaces.length });

    const coming = await tx
      .select({ id: s.bookings.id })
      .from(s.bookings)
      .where(and(eq(s.bookings.userId, input.user.id), inArray(s.bookings.status, ["held", "confirmed"]), gt(s.bookings.endsAt, now)));
    if (coming.length) {
      const ids = coming.map((b) => b.id);
      await tx.update(s.bookings).set({ status: "cancelled", cancelledAt: now }).where(inArray(s.bookings.id, ids));
      await tx.update(s.occupancy).set({ active: false }).where(inArray(s.occupancy.bookingId, ids));
    }
    await tx.delete(s.spaceMembers).where(eq(s.spaceMembers.userId, input.user.id));
    await tx.delete(s.ownerProfiles).where(eq(s.ownerProfiles.userId, input.user.id));
    await tx.delete(s.eventRsvps).where(eq(s.eventRsvps.userId, input.user.id));
    await tx.delete(s.savedSpaces).where(eq(s.savedSpaces.userId, input.user.id));
    await tx.delete(s.notifications).where(eq(s.notifications.userId, input.user.id));
    await tx.delete(s.enquiries).where(eq(s.enquiries.userId, input.user.id));
    await tx.delete(s.session).where(eq(s.session.userId, input.user.id));
    await tx.delete(s.account).where(eq(s.account.userId, input.user.id));
    await tx.delete(s.verification).where(eq(s.verification.identifier, input.user.email));
    await tx
      .update(s.user)
      .set({ name: "Deleted user", email: `deleted-${randomUUID()}@deleted.invalid`, emailVerified: false, image: null, role: "member", updatedAt: now })
      .where(eq(s.user.id, input.user.id));
    await writeAudit(tx, { actorId: input.user.id, action: "account.deleted", entity: "user", entityId: input.user.id, data: { cancelledBookings: coming.length } });
  });
  return { deleted: true };
}
