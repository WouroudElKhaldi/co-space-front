import type { SessionUser } from "@/lib/http";

// Who may see what. Checked on the server for every read of a space that is not public.

type SpaceAccess = { ownerId: string; status: "draft" | "pending" | "approved" | "rejected" | "archived" };

export function canViewSpace(user: SessionUser | null, space: SpaceAccess): boolean {
  if (space.status === "approved") return true;
  if (!user) return false;
  // A draft is private to the person writing it.
  if (space.status === "draft") return user.id === space.ownerId;
  return user.role === "admin" || user.id === space.ownerId;
}

export function canManageSpace(user: SessionUser | null, space: Pick<SpaceAccess, "ownerId">): boolean {
  if (!user) return false;
  // The person who listed the space manages it from the start; they become an owner when an admin approves it.
  return user.role === "admin" || user.id === space.ownerId;
}
