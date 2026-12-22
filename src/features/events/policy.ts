import { can } from "@/features/team/permissions";
import type { SessionUser } from "@/lib/http";

// The owner and the team members with events.manage manage the events of a space; an admin manages all of them.
export const canManageEvent = (user: SessionUser, event: { spaceId?: string; id?: string; ownerId: string }) => can(user, { id: event.spaceId ?? event.id!, ownerId: event.ownerId }, "events.manage");
