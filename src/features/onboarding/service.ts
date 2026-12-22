import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import type { SessionUser } from "@/lib/http";

const word = z.string().trim().min(1).max(80);
const words = z.array(word).max(12);

// The questions and their options live in src/content/owner-tour.json; the values are free words so they can change without a migration.
export const answersSchema = z
  .object({
    experience: word,
    spaceTypes: words,
    seats: z.number().int().min(0).max(1000),
    openingPlan: word,
    bookingStyle: z.enum(["instant", "approval", "unsure"]),
    heardFrom: word,
    goals: words,
    notes: z.string().trim().max(500),
  })
  .partial()
  .strict();

export const patchOnboardingBody = z
  .object({ answers: answersSchema, done: z.boolean() })
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, "Send answers or done");

export const tourBody = z
  .object({
    action: z.enum(["start", "step", "section", "skip", "finish", "restart"]),
    step: z.number().int().min(0).max(200).optional(),
    section: word.optional(),
  })
  .strict()
  .refine((b) => (b.action === "section" ? Boolean(b.section) : true), { message: "Say which section", path: ["section"] })
  .refine((b) => (b.action === "step" ? b.step !== undefined : true), { message: "Say which step", path: ["step"] });

export type OnboardingState = Awaited<ReturnType<typeof getOnboarding>>;

/** Owner-like: an owner by role, or anyone who has listed a space (a first-time lister is still a member while it waits). */
export async function isOwnerLike(user: Pick<SessionUser, "id" | "role">) {
  if (user.role === "owner") return true;
  const [row] = await db.select({ one: sql<number>`1` }).from(s.spaces).where(eq(s.spaces.ownerId, user.id)).limit(1);
  return Boolean(row);
}

const status = z.enum(["new", "running", "skipped", "done"]);

export async function getOnboarding(user: Pick<SessionUser, "id" | "role">) {
  const [row] = await db.select().from(s.ownerProfiles).where(eq(s.ownerProfiles.userId, user.id));
  const isOwner = await isOwnerLike(user);
  const tourStatus = status.catch("new").parse(row?.tourStatus);
  const done = row?.onboardingDone ?? false;
  return {
    isOwner,
    // Shown once: not after it is finished, and not after the person skipped the tour.
    show: isOwner && !done && tourStatus !== "skipped",
    done,
    answers: row?.answers ?? {},
    tour: { status: tourStatus, step: row?.tourStep ?? null, completedSections: row?.tourSections ?? [] },
    updatedAt: row?.updatedAt.toISOString() ?? null,
  };
}

export async function patchOnboarding(input: { user: SessionUser; body: z.infer<typeof patchOnboardingBody> }) {
  const { user, body } = input;
  const [row] = await db.select({ answers: s.ownerProfiles.answers }).from(s.ownerProfiles).where(eq(s.ownerProfiles.userId, user.id));
  const answers = { ...(row?.answers ?? {}), ...(body.answers ?? {}) };
  const values = { answers, ...(body.done === undefined ? {} : { onboardingDone: body.done }), updatedAt: new Date() };
  await db.insert(s.ownerProfiles).values({ userId: user.id, ...values }).onConflictDoUpdate({ target: s.ownerProfiles.userId, set: values });
  return getOnboarding(user);
}

export async function tourAction(input: { user: SessionUser; body: z.infer<typeof tourBody> }) {
  const { user, body } = input;
  const [row] = await db.select({ sections: s.ownerProfiles.tourSections, status: s.ownerProfiles.tourStatus }).from(s.ownerProfiles).where(eq(s.ownerProfiles.userId, user.id));
  const sections = row?.sections ?? [];
  // A step that arrives after the tour was skipped or finished (a request still on its way) must not bring it back.
  if (body.action === "step" && row?.status !== "running") return getOnboarding(user);
  const change: Partial<typeof s.ownerProfiles.$inferInsert> =
    body.action === "start" ? { tourStatus: "running", tourStep: body.step ?? 0 }
    : body.action === "step" ? { tourStatus: "running", tourStep: body.step! }
    : body.action === "section" ? { tourSections: sections.includes(body.section!) ? sections : [...sections, body.section!] }
    : body.action === "skip" ? { tourStatus: "skipped", tourStep: null }
    : body.action === "finish" ? { tourStatus: "done", tourStep: null, onboardingDone: true }
    : { tourStatus: "new", tourStep: null, tourSections: [] };
  const values = { ...change, updatedAt: new Date() };
  await db.insert(s.ownerProfiles).values({ userId: user.id, ...values }).onConflictDoUpdate({ target: s.ownerProfiles.userId, set: values });
  return getOnboarding(user);
}
