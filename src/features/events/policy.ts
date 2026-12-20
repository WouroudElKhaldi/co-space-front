import type { SessionUser } from "@/lib/http";

// An owner manages the events of their own spaces; an admin manages all of them.
export const canManageEvent = (user: SessionUser, event: { ownerId: string }) => user.role === "admin" || (user.role === "owner" && user.id === event.ownerId);
