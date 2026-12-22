export const PERMISSIONS = ["bookings.view", "bookings.manage", "plan.manage", "space.manage", "events.manage", "reports.view", "team.manage", "ai.connect"] as const;
export type Permission = (typeof PERMISSIONS)[number];
/** The same names as translation keys, where a dot would mean a nested message. */
export const permissionKey = (p: Permission) => p.replace(".", "_") as "bookings_view";

export type Access = { isOwner: boolean; permissions: Permission[] };
export type RoleChoice = { id: string; name: string };
export type Role = RoleChoice & { description: string | null; permissions: Permission[]; memberCount: number };
export type Member = { id: string; name: string; email: string; role: RoleChoice; isOwner: boolean; isMe: boolean };
export type Invitation = { id: string; name: string; email: string; role: RoleChoice; status: "pending" | "accepted" | "expired" | "cancelled"; invitedBy: string; createdAt: string };
export type Team = { me: Access; members: Member[]; invitations: Invitation[]; roles: Role[] };

/** Whether this person may do something in a space. Only decides what to show: the server checks every call. */
export const may = (access: Access | undefined, p: Permission) => !access || access.isOwner || access.permissions.includes(p);
