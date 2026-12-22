import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import type { SessionUser } from "@/lib/http";

export const PERMISSIONS = ["bookings.view", "bookings.manage", "plan.manage", "space.manage", "events.manage", "reports.view", "team.manage", "ai.connect"] as const;
export type Permission = (typeof PERMISSIONS)[number];
export const isPermission = (value: string): value is Permission => (PERMISSIONS as readonly string[]).includes(value);

export const DEFAULT_ROLES: { name: string; description: string; permissions: Permission[] }[] = [
  { name: "Manager", description: "Runs the space day to day: bookings, rooms and prices, events and reports.", permissions: ["bookings.view", "bookings.manage", "plan.manage", "space.manage", "events.manage", "reports.view", "ai.connect"] },
  { name: "Reception", description: "Answers booking requests and sees who is coming.", permissions: ["bookings.view", "bookings.manage"] },
];

export type Rights = { isOwner: boolean; permissions: Set<Permission> };

type Db = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * What a person may do in one space. The person who listed it (and an admin) hold everything;
 * an employee holds what the role they were given holds; anyone else holds nothing.
 */
export async function rightsIn(user: SessionUser, space: { id: string; ownerId: string }, ex: Db = db): Promise<Rights> {
  if (user.id === space.ownerId) return { isOwner: true, permissions: new Set(PERMISSIONS) };
  if (user.role === "admin") return { isOwner: false, permissions: new Set(PERMISSIONS) };
  const [row] = await ex
    .select({ permissions: s.spaceRoles.permissions })
    .from(s.spaceMembers)
    .innerJoin(s.spaceRoles, eq(s.spaceRoles.id, s.spaceMembers.roleId))
    .where(and(eq(s.spaceMembers.spaceId, space.id), eq(s.spaceMembers.userId, user.id)));
  return { isOwner: false, permissions: new Set((row?.permissions ?? []).filter(isPermission)) };
}

/** True when the person holds the permission in that space. */
export async function can(user: SessionUser, space: { id: string; ownerId: string }, permission: Permission, ex: Db = db) {
  return (await rightsIn(user, space, ex)).permissions.has(permission);
}

/**
 * Finds a space by its slug for someone who needs a permission in it. Without the permission (or when the space
 * does not exist, or is a draft that is not theirs) the answer is the one for a space that does not exist.
 */
export async function accessSpace(user: SessionUser, slug: string, permission: Permission, ex: Db = db) {
  const [space] = await ex.select({ id: s.spaces.id, ownerId: s.spaces.ownerId, status: s.spaces.status, timezone: s.spaces.timezone }).from(s.spaces).where(eq(s.spaces.slug, slug));
  if (!space || (space.status === "draft" && space.ownerId !== user.id)) return null;
  const rights = await rightsIn(user, space, ex);
  if (!rights.permissions.has(permission)) return null;
  return { ...space, rights };
}
