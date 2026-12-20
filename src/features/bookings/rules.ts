import { localParts, timeToMinutes } from "@/lib/time";

// What can be booked. One function, used by the availability read and by the booking itself,
// so the app never offers a time that it then refuses.

export type OpeningInterval = { weekday: number; opensAt: string; closesAt: string };

export type SpaceRules = {
  minBookingMinutes: number;
  maxBookingMinutes: number;
  maxAdvanceDays: number;
  timezone: string;
};

export type RoomRules = { capacity: number; bookingUnit: "seat" | "whole"; active: boolean };

export type RuleProblem = {
  code:
    | "bad_range"
    | "room_inactive"
    | "not_on_grid"
    | "in_the_past"
    | "too_far_ahead"
    | "too_short"
    | "too_long"
    | "outside_opening_hours"
    | "bad_seat_count"
    | "over_capacity";
  message: string;
};

const GRID_MINUTES = 30;
const MINUTE = 60 * 1000;

export function checkBookable(input: {
  space: SpaceRules;
  room: RoomRules;
  hours: OpeningInterval[];
  startsAt: Date;
  endsAt: Date;
  seats: number;
  now: Date;
}): RuleProblem | null {
  const { space, room, hours, startsAt, endsAt, seats, now } = input;
  const minutes = (endsAt.getTime() - startsAt.getTime()) / MINUTE;

  if (!(minutes > 0)) return { code: "bad_range", message: "The end must be after the start" };
  if (!room.active) return { code: "room_inactive", message: "This room is not available" };
  if (startsAt.getTime() % (GRID_MINUTES * MINUTE) !== 0 || endsAt.getTime() % (GRID_MINUTES * MINUTE) !== 0) {
    return { code: "not_on_grid", message: `Times must be on the hour or half hour` };
  }
  if (startsAt < now) return { code: "in_the_past", message: "That time has already started" };
  if (startsAt.getTime() > now.getTime() + space.maxAdvanceDays * 24 * 60 * MINUTE) {
    return { code: "too_far_ahead", message: `You can book up to ${space.maxAdvanceDays} days ahead` };
  }
  if (minutes < space.minBookingMinutes) return { code: "too_short", message: `The shortest booking is ${space.minBookingMinutes} minutes` };
  if (minutes > space.maxBookingMinutes) return { code: "too_long", message: `The longest booking is ${space.maxBookingMinutes} minutes` };

  // Must start and end on the same local day, inside one opening interval of that day.
  const start = localParts(startsAt, space.timezone);
  const end = localParts(endsAt, space.timezone);
  const endMinutes = end.date === start.date ? end.minutes : null;
  const open =
    endMinutes !== null &&
    hours.some((h) => h.weekday === start.weekday && timeToMinutes(h.opensAt) <= start.minutes && endMinutes <= timeToMinutes(h.closesAt));
  if (!open) return { code: "outside_opening_hours", message: "The space is closed at that time" };

  if (room.bookingUnit === "whole" ? seats !== 1 : !Number.isInteger(seats) || seats < 1) {
    return { code: "bad_seat_count", message: room.bookingUnit === "whole" ? "A whole room is booked as one" : "Choose at least one seat" };
  }
  if (seats > room.capacity) return { code: "over_capacity", message: `This room has ${room.capacity} places` };
  return null;
}
