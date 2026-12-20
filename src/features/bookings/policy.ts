import type { SessionUser } from "@/lib/http";

// Who may do what with a booking. Always checked on the server, whatever the page showed.

type BookingAccess = { userId: string; ownerId: string };

const isAdmin = (user: SessionUser) => user.role === "admin";
const isSpaceOwner = (user: SessionUser, b: BookingAccess) => user.role === "owner" && user.id === b.ownerId;

export const canViewBooking = (user: SessionUser, b: BookingAccess) => user.id === b.userId || isSpaceOwner(user, b) || isAdmin(user);
export const canCancelBooking = canViewBooking;
export const canDecideBooking = (user: SessionUser, b: BookingAccess) => isSpaceOwner(user, b) || isAdmin(user);
