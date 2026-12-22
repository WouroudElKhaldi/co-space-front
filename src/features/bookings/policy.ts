import type { SessionUser } from "@/lib/http";

// Who may do what with a booking. Always checked on the server, whatever the page showed.

type BookingAccess = { userId: string; ownerId: string };
// What the person may do with the bookings of the space (the owner and team members), worked out by the service.
export type StaffRights = { view: boolean; manage: boolean };

const isAdmin = (user: SessionUser) => user.role === "admin";
const isSpaceOwner = (user: SessionUser, b: BookingAccess) => user.role === "owner" && user.id === b.ownerId;

export const canViewBooking = (user: SessionUser, b: BookingAccess, staff: StaffRights) => user.id === b.userId || isSpaceOwner(user, b) || isAdmin(user) || staff.view;
export const canCancelBooking = (user: SessionUser, b: BookingAccess, staff: StaffRights) => user.id === b.userId || isSpaceOwner(user, b) || isAdmin(user) || staff.manage;
export const canDecideBooking = (user: SessionUser, b: BookingAccess, staff: StaffRights) => isSpaceOwner(user, b) || isAdmin(user) || staff.manage;
