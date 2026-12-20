import { describe, expect, it } from "vitest";
import { zonedInstant } from "@/lib/time";
import { checkBookable, type OpeningInterval } from "./rules";

const tz = "Asia/Beirut";
const space = { minBookingMinutes: 60, maxBookingMinutes: 600, maxAdvanceDays: 30, timezone: tz };
const room = { capacity: 4, bookingUnit: "seat" as const, active: true };
const hours: OpeningInterval[] = [
  ...[1, 2, 3, 4, 5].map((weekday) => ({ weekday, opensAt: "08:00:00", closesAt: "20:00:00" })),
  { weekday: 6, opensAt: "09:00:00", closesAt: "14:00:00" },
];
// Wednesday 2031-01-01 is the booking day; "now" is the Monday before.
const now = zonedInstant("2030-12-30", 12 * 60, tz);
const at = (date: string, h: number, m = 0) => zonedInstant(date, h * 60 + m, tz);

const check = (over: Partial<Parameters<typeof checkBookable>[0]> = {}) =>
  checkBookable({ space, room, hours, startsAt: at("2031-01-01", 9), endsAt: at("2031-01-01", 11), seats: 1, now, ...over });

describe("zonedInstant and time zones", () => {
  it("uses Beirut winter and summer time", () => {
    expect(zonedInstant("2031-01-01", 9 * 60, tz).toISOString()).toBe("2031-01-01T07:00:00.000Z");
    expect(zonedInstant("2031-07-01", 9 * 60, tz).toISOString()).toBe("2031-07-01T06:00:00.000Z");
  });
});

describe("checkBookable", () => {
  it("accepts a normal booking", () => {
    expect(check()).toBeNull();
  });

  it("accepts a booking that ends exactly at closing time and one that starts at opening time", () => {
    expect(check({ startsAt: at("2031-01-01", 8), endsAt: at("2031-01-01", 9) })).toBeNull();
    expect(check({ startsAt: at("2031-01-01", 19), endsAt: at("2031-01-01", 20) })).toBeNull();
  });

  it("refuses a bad range, the past and too far ahead", () => {
    expect(check({ endsAt: at("2031-01-01", 9) })?.code).toBe("bad_range");
    expect(check({ startsAt: at("2030-12-30", 9), endsAt: at("2030-12-30", 11) })?.code).toBe("in_the_past");
    expect(check({ startsAt: at("2031-03-03", 9), endsAt: at("2031-03-03", 11) })?.code).toBe("too_far_ahead");
  });

  it("refuses times off the half hour grid", () => {
    expect(check({ startsAt: at("2031-01-01", 9, 10) })?.code).toBe("not_on_grid");
  });

  it("refuses too short and too long", () => {
    expect(check({ endsAt: at("2031-01-01", 9, 30) })?.code).toBe("too_short");
    expect(check({ startsAt: at("2031-01-01", 8), endsAt: at("2031-01-01", 19) })?.code).toBe("too_long");
  });

  it("refuses outside opening hours, on a closed day and across midnight", () => {
    expect(check({ startsAt: at("2031-01-01", 19), endsAt: at("2031-01-01", 21) })?.code).toBe("outside_opening_hours");
    expect(check({ startsAt: at("2031-01-05", 9), endsAt: at("2031-01-05", 11) })?.code).toBe("outside_opening_hours"); // Sunday
    expect(check({ startsAt: at("2031-01-01", 19), endsAt: at("2031-01-02", 1) })?.code).toBe("outside_opening_hours");
  });

  it("uses the Saturday hours", () => {
    expect(check({ startsAt: at("2031-01-04", 13), endsAt: at("2031-01-04", 15) })?.code).toBe("outside_opening_hours");
    expect(check({ startsAt: at("2031-01-04", 12), endsAt: at("2031-01-04", 14) })).toBeNull();
  });

  it("checks seats against the room", () => {
    expect(check({ seats: 4 })).toBeNull();
    expect(check({ seats: 5 })?.code).toBe("over_capacity");
    expect(check({ seats: 0 })?.code).toBe("bad_seat_count");
    expect(check({ seats: 1.5 })?.code).toBe("bad_seat_count");
    expect(check({ room: { capacity: 8, bookingUnit: "whole", active: true }, seats: 2 })?.code).toBe("bad_seat_count");
    expect(check({ room: { ...room, active: false } })?.code).toBe("room_inactive");
  });
});
