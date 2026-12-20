import { z } from "zod";
import { db } from "@/db/client";
import { notFound } from "@/lib/errors";
import type { SessionUser } from "@/lib/http";
import { localParts, timeToMinutes, zonedInstant } from "@/lib/time";
import { canViewSpace } from "@/features/spaces/policy";
import { availabilityQuery } from "@/features/spaces/schema";
import * as repo from "./repository";
import { checkBookable } from "./rules";

const MINUTE = 60 * 1000;
const STEP_MINUTES = 30;

export type Slot = { startsAt: string; endsAt: string; free: number; bookable: boolean; reason: string | null };

/**
 * The start times of one local day for one room, each with how many places are free.
 * It uses the same rule function as the booking, so a slot marked bookable is never refused for the rules.
 */
export async function getAvailability(input: { slug: string; roomId: string; query: z.infer<typeof availabilityQuery>; viewer: SessionUser | null; now?: Date }) {
  const now = input.now ?? new Date();
  const ctx = await repo.roomContext(db, input.slug, input.roomId);
  if (!ctx || !canViewSpace(input.viewer, ctx) || !ctx.roomActive) throw notFound("Room not found");

  const { date, seats } = input.query;
  const duration = input.query.durationMinutes ?? ctx.minBookingMinutes;
  const [hours, resources] = await Promise.all([repo.openingHours(db, ctx.spaceId), repo.activeResources(db, ctx.roomId)]);

  const dayStart = zonedInstant(date, 0, ctx.timezone);
  const dayEnd = new Date(dayStart.getTime() + 26 * 60 * MINUTE);
  const busy = await repo.busyRanges(db, ctx.roomId, dayStart, dayEnd, now);

  const weekday = localParts(zonedInstant(date, 12 * 60, ctx.timezone), ctx.timezone).weekday;
  const slots: Slot[] = [];
  for (const interval of hours.filter((h) => h.weekday === weekday)) {
    for (let m = timeToMinutes(interval.opensAt); m + duration <= timeToMinutes(interval.closesAt); m += STEP_MINUTES) {
      const startsAt = zonedInstant(date, m, ctx.timezone);
      const endsAt = new Date(startsAt.getTime() + duration * MINUTE);
      const free = resources.filter((r) => !busy.some((b) => b.resourceId === r.id && b.startsAt < endsAt && b.endsAt > startsAt)).length;
      const problem = checkBookable({ space: ctx, room: { capacity: ctx.capacity, bookingUnit: ctx.bookingUnit, active: ctx.roomActive }, hours, startsAt, endsAt, seats, now });
      const reason = problem?.code ?? (free < seats ? "full" : null);
      slots.push({ startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), free, bookable: reason === null, reason });
    }
  }
  return { date, timezone: ctx.timezone, durationMinutes: duration, seats, totalPlaces: resources.length, slots };
}
