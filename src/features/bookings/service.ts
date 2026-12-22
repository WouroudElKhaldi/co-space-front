import { randomBytes, randomInt } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { isOverlapError, isUniqueViolation } from "@/db/errors";
import * as s from "@/db/schema";
import { bookingEmail } from "@/emails/booking";
import { sendEmailInBackground } from "@/lib/email";
import { writeAudit } from "@/lib/audit";
import { AppError, conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { decodeCursor, encodeCursor, type SessionUser } from "@/lib/http";
import { rightsIn } from "@/features/team/permissions";
import { canCancelBooking, canDecideBooking, canViewBooking, type StaffRights } from "./policy";

/** What the person may do with this booking as a member of the space's team. */
async function staffOf(user: SessionUser, booking: { spaceId: string; ownerId: string; userId: string }): Promise<StaffRights> {
  // Your own booking needs no lookup.
  if (booking.userId === user.id) return { view: false, manage: false };
  const { permissions } = await rightsIn(user, { id: booking.spaceId, ownerId: booking.ownerId });
  return { view: permissions.has("bookings.view"), manage: permissions.has("bookings.manage") };
}
import * as repo from "./repository";
import { checkBookable } from "./rules";
import type { CreateBookingBody } from "./schema";

const MINUTE = 60 * 1000;

type Booking = NonNullable<Awaited<ReturnType<typeof repo.findByIdempotencyKey>>>;

const present = ({ publicToken, ...b }: Booking) => ({ ...b, publicToken });

const when = (b: { startsAt: Date; endsAt: Date }, tz = "Asia/Beirut", locale = "en") => {
  const language = locale === "ar" ? "ar-LB-u-nu-latn" : "en-GB";
  return `${new Intl.DateTimeFormat(language, { timeZone: tz, dateStyle: "medium", timeStyle: "short" }).format(b.startsAt)} - ${new Intl.DateTimeFormat(language, { timeZone: tz, timeStyle: "short" }).format(b.endsAt)}`;
};

/** Emails and notifications are sent after the database commit, so a rolled back booking never emails anyone. */
async function announce(kind: "confirmed" | "requested" | "declined" | "cancelled", booking: Booking, spaceId: string, options: { tellMember?: boolean } = {}) {
  const [info] = await db
    .select({
      memberEmail: s.user.email,
      memberLocale: s.user.locale,
      ownerId: s.spaces.ownerId,
      timezone: s.spaces.timezone,
      spaceName: s.spaceTranslations.name,
      roomName: s.rooms.nameEn,
    })
    .from(s.bookings)
    .innerJoin(s.user, eq(s.user.id, s.bookings.userId))
    .innerJoin(s.spaces, eq(s.spaces.id, s.bookings.spaceId))
    .innerJoin(s.rooms, eq(s.rooms.id, s.bookings.roomId))
    .leftJoin(s.spaceTranslations, and(eq(s.spaceTranslations.spaceId, s.spaces.id), eq(s.spaceTranslations.locale, "en")))
    .where(eq(s.bookings.id, booking.id))
    .limit(1);
  if (!info) return;
  const base = { spaceName: info.spaceName ?? "CoSpace", roomName: info.roomName, when: when(booking, info.timezone) };
  const whenIn = (locale: string) => when(booking, info.timezone, locale);
  sendEmailInBackground(bookingEmail({ kind, to: info.memberEmail, locale: info.memberLocale, checkInCode: booking.checkInCode, ...base, when: whenIn(info.memberLocale) }));
  if (kind === "requested" || kind === "cancelled") {
    const [owner] = await db.select({ email: s.user.email, locale: s.user.locale }).from(s.user).where(eq(s.user.id, info.ownerId));
    if (owner) sendEmailInBackground(bookingEmail({ kind: kind === "requested" ? "new_request" : "cancelled", to: owner.email, locale: owner.locale, forSpace: true, ...base, when: whenIn(owner.locale) }));
    await db.insert(s.notifications).values({
      userId: info.ownerId,
      type: kind === "requested" ? "booking.requested" : "booking.cancelled",
      title: bookingEmail({ kind: kind === "requested" ? "new_request" : "cancelled", to: "", ...base }).subject,
      body: `${base.roomName}, ${base.when}`,
      data: { bookingId: booking.id, spaceId },
    });
    // The team members who answer requests hear about it too.
    const staff = await db
      .select({ id: s.user.id, email: s.user.email, locale: s.user.locale })
      .from(s.spaceMembers)
      .innerJoin(s.spaceRoles, eq(s.spaceRoles.id, s.spaceMembers.roleId))
      .innerJoin(s.user, eq(s.user.id, s.spaceMembers.userId))
      .where(and(eq(s.spaceMembers.spaceId, spaceId), sql`'bookings.manage' = any(${s.spaceRoles.permissions})`));
    for (const member of staff) {
      sendEmailInBackground(bookingEmail({ kind: kind === "requested" ? "new_request" : "cancelled", to: member.email, locale: member.locale, forSpace: true, ...base, when: whenIn(member.locale) }));
      await db.insert(s.notifications).values({
        userId: member.id,
        type: kind === "requested" ? "booking.requested" : "booking.cancelled",
        title: bookingEmail({ kind: kind === "requested" ? "new_request" : "cancelled", to: "", ...base }).subject,
        body: `${base.roomName}, ${base.when}`,
        data: { bookingId: booking.id, spaceId },
      });
    }
  }
  // When the owner answers a request, the person who asked finds the answer in their notifications too.
  if (options.tellMember && (kind === "confirmed" || kind === "declined")) {
    await db.insert(s.notifications).values({
      userId: booking.userId,
      type: kind === "confirmed" ? "booking.confirmed" : "booking.declined",
      title: bookingEmail({ kind, to: "", ...base }).subject,
      body: `${base.roomName}, ${base.when}`,
      data: { bookingId: booking.id, spaceId },
    });
  }
}

/**
 * Which places a request gets. With seat ids, exactly those: one that is not in the room is a 400, one that is taken a 409.
 * Without them, the first free ones in seat order. Returns what is missing instead of throwing, so a quote can describe it.
 */
function pickPlaces(body: CreateBookingBody, bookingUnit: string, resources: { id: string }[], busy: { resourceId: string }[]) {
  const free = resources.filter((r) => !busy.some((b) => b.resourceId === r.id));
  if (!body.resourceIds) return { free, chosen: free.slice(0, body.seats), notInRoom: false, taken: false };
  if (bookingUnit === "whole") throw invalid("This room is booked as a whole, so seats cannot be picked", { rule: "whole_room" });
  const inRoom = body.resourceIds.every((id) => resources.some((r) => r.id === id));
  const taken = inRoom && body.resourceIds.some((id) => !free.some((r) => r.id === id));
  return { free, chosen: inRoom && !taken ? resources.filter((r) => body.resourceIds!.includes(r.id)) : [], notInRoom: !inRoom, taken };
}

/** The price of taking these places for this long: each place at its own rate, or the room's rate. */
async function priceFor(ex: repo.Executor, roomId: string, resourceIds: string[], unit: "hour" | "day", minutes: number) {
  const rates = await repo.ratesFor(ex, roomId, resourceIds, unit);
  if (rates.some((r) => r === null)) throw invalid(`This room has no ${unit} price`);
  const priceCents = rates.reduce((sum, r) => sum + (unit === "hour" ? Math.round((r!.priceCents * minutes) / 60) : r!.priceCents), 0);
  return { priceCents, currency: rates[0]!.currency };
}

export async function createBooking(input: { user: SessionUser; body: CreateBookingBody; idempotencyKey?: string; now?: Date }) {
  const { user, body } = input;
  const now = input.now ?? new Date();

  const ctx = await repo.roomContext(db, body.spaceSlug, body.roomId);
  if (!ctx || ctx.status !== "approved" || !ctx.roomActive) throw notFound("Room not found");

  if (input.idempotencyKey) {
    const earlier = await repo.findByIdempotencyKey(db, user.id, input.idempotencyKey);
    if (earlier) return present(earlier);
  }

  const hours = await repo.openingHours(db, ctx.spaceId);
  const problem = checkBookable({
    space: ctx,
    room: { capacity: ctx.capacity, bookingUnit: ctx.bookingUnit, active: ctx.roomActive },
    hours,
    startsAt: body.startsAt,
    endsAt: body.endsAt,
    seats: body.seats,
    now,
  });
  if (problem) throw invalid(problem.message, { rule: problem.code });

  const mode = ctx.roomMode ?? ctx.spaceMode;
  const minutes = (body.endsAt.getTime() - body.startsAt.getTime()) / MINUTE;

  let created: Booking;
  let reused = false;
  try {
    created = await db.transaction(async (tx) => {
      // Everyone booking this room waits here, so free places are counted one booking at a time.
      await repo.lockRoom(tx, ctx.roomId);
      await repo.expireHolds(tx, now, { roomId: ctx.roomId });

      // The same request sent twice at once: the second one waits here, then returns the first one's booking.
      if (input.idempotencyKey) {
        const earlier = await repo.findByIdempotencyKey(tx, user.id, input.idempotencyKey);
        if (earlier) {
          reused = true;
          return earlier;
        }
      }

      const [resources, busy] = await Promise.all([
        repo.activeResources(tx, ctx.roomId),
        repo.busyRanges(tx, ctx.roomId, body.startsAt, body.endsAt, now),
      ]);
      const { free, chosen, notInRoom, taken } = pickPlaces(body, ctx.bookingUnit, resources, busy);
      if (notInRoom) throw invalid("One of those seats is not in this room", { rule: "seat_not_in_room" });
      if (taken) throw conflict("One of those seats was just taken");
      if (free.length < body.seats) {
        throw conflict(ctx.bookingUnit === "whole" ? "That room was just taken" : body.seats > 1 ? "Not enough free places at that time" : "That place was just taken");
      }

      const { priceCents, currency } = await priceFor(tx, ctx.roomId, chosen.map((r) => r.id), body.unit, minutes);

      const held = mode === "approval";
      const [booking] = await tx
        .insert(s.bookings)
        .values({
          userId: user.id,
          spaceId: ctx.spaceId,
          roomId: ctx.roomId,
          seats: body.seats,
          startsAt: body.startsAt,
          endsAt: body.endsAt,
          status: held ? "held" : "confirmed",
          bookingMode: mode,
          rateUnit: body.unit,
          priceCents,
          currency,
          note: body.note,
          checkInCode: String(randomInt(0, 10000)).padStart(4, "0"),
          publicToken: randomBytes(24).toString("base64url"),
          idempotencyKey: input.idempotencyKey,
          holdExpiresAt: held ? new Date(now.getTime() + ctx.holdMinutes * MINUTE) : null,
        })
        .returning(repo.bookingColumns);
      await tx.insert(s.occupancy).values(chosen.map((r) => ({ resourceId: r.id, startsAt: body.startsAt, endsAt: body.endsAt, kind: "booking" as const, bookingId: booking!.id })));
      await writeAudit(tx, { actorId: user.id, action: held ? "booking.requested" : "booking.confirmed", entity: "booking", entityId: booking!.id, data: { seats: body.seats, priceCents } });
      return booking!;
    });
  } catch (error) {
    // The database is the last line of defence: it refuses an overlap even if two requests slip past the checks.
    if (isOverlapError(error)) throw conflict("That place was just taken");
    if (input.idempotencyKey && isUniqueViolation(error)) {
      const earlier = await repo.findByIdempotencyKey(db, user.id, input.idempotencyKey);
      if (earlier) return present(earlier);
    }
    throw error;
  }

  if (!reused) await announce(created.status === "confirmed" ? "confirmed" : "requested", created, ctx.spaceId);
  return present(created);
}

export async function getBooking(user: SessionUser, id: string) {
  const booking = await repo.findBooking(db, id);
  // A booking you may not see looks exactly like one that does not exist.
  if (!booking || !canViewBooking(user, booking, await staffOf(user, booking))) throw notFound("Booking not found");
  const { ownerId: _owner, ...rest } = booking;
  return present(rest);
}

export async function getBookingByToken(user: SessionUser, token: string) {
  const id = await repo.idForToken(db, token);
  if (!id) throw notFound("Booking not found");
  // The token only finds the booking. Who is asking is still checked.
  return getBooking(user, id);
}

export async function cancelBooking(input: { user: SessionUser; id: string; now?: Date }) {
  const now = input.now ?? new Date();
  const booking = await repo.findBooking(db, input.id);
  if (!booking || !canCancelBooking(input.user, booking, await staffOf(input.user, booking))) throw notFound("Booking not found");
  if (booking.status === "confirmed" && booking.startsAt <= now) throw conflict("This booking has already started");

  const cancelled = await db.transaction(async (tx) => {
    const changed = await repo.changeStatus(tx, booking.id, ["held", "confirmed"], "cancelled", { cancelledAt: now });
    if (!changed) return null;
    await repo.deactivateOccupancy(tx, booking.id);
    await writeAudit(tx, { actorId: input.user.id, action: "booking.cancelled", entity: "booking", entityId: booking.id });
    return changed;
  });
  if (!cancelled) throw conflict(`This booking is already ${booking.status}`);
  await announce("cancelled", cancelled, booking.spaceId);
  return present(cancelled);
}

export async function decideBooking(input: { user: SessionUser; id: string; action: "confirm" | "decline"; now?: Date }) {
  const now = input.now ?? new Date();
  const booking = await repo.findBooking(db, input.id);
  if (!booking) throw notFound("Booking not found");
  const staff = await staffOf(input.user, booking);
  if (!canViewBooking(input.user, booking, staff)) throw notFound("Booking not found");
  if (!canDecideBooking(input.user, booking, staff)) throw forbidden("Only the space owner or the team can answer a request");
  if (booking.status === "held" && booking.holdExpiresAt && booking.holdExpiresAt <= now) {
    await repo.expireHolds(db, now, { roomId: booking.roomId });
    throw conflict("This request has expired");
  }

  const decided = await db.transaction(async (tx) => {
    // The old status is part of the update, so two people answering at once cannot both win.
    const changed = await repo.changeStatus(tx, booking.id, ["held"], input.action === "confirm" ? "confirmed" : "declined", {
      decidedAt: now,
      decidedBy: input.user.id,
      holdExpiresAt: null,
    });
    if (!changed) return null;
    if (input.action === "decline") await repo.deactivateOccupancy(tx, booking.id);
    await writeAudit(tx, { actorId: input.user.id, action: `booking.${input.action === "confirm" ? "confirmed" : "declined"}`, entity: "booking", entityId: booking.id });
    return changed;
  });
  if (!decided) throw conflict("This request was already answered");
  await announce(input.action === "confirm" ? "confirmed" : "declined", decided, booking.spaceId, { tellMember: true });
  return present(decided);
}

const cursorSchema = z.object({ createdAt: z.string(), id: z.string() });

export async function listMyBookings(user: SessionUser, query: { limit: number; cursor?: string }) {
  const after = decodeCursor(query.cursor, cursorSchema);
  const rows = await repo.listForUser(db, user.id, query.limit, after);
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return { // A request nobody answered in time is shown as expired, even before the daily cleanup has marked it.
    items: page.map((b) => ({ ...present(b), status: b.status === "held" && b.holdExpiresAt && b.holdExpiresAt <= new Date() ? ("expired" as const) : b.status })), nextCursor: rows.length > query.limit && last ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id }) : null };
}

/** Housekeeping for the daily cron: free the places of requests nobody answered in time. */
export async function expireOldHolds(now = new Date()) {
  const expired = await repo.expireHolds(db, now);
  return { expired: expired.length };
}

/**
 * What a booking would cost and whether it would be refused, using the same rules and prices as booking.
 * It does not lock or write anything, so it is a promise only until the booking is made.
 */
export async function quoteBooking(input: { body: CreateBookingBody; now?: Date }) {
  const { body } = input;
  const now = input.now ?? new Date();
  const ctx = await repo.roomContext(db, body.spaceSlug, body.roomId);
  if (!ctx || ctx.status !== "approved" || !ctx.roomActive) throw notFound("Room not found");
  const hours = await repo.openingHours(db, ctx.spaceId);
  const problem = checkBookable({ space: ctx, room: { capacity: ctx.capacity, bookingUnit: ctx.bookingUnit, active: ctx.roomActive }, hours, startsAt: body.startsAt, endsAt: body.endsAt, seats: body.seats, now });
  const mode = ctx.roomMode ?? ctx.spaceMode;
  const base = { mode, unit: body.unit, seats: body.seats, startsAt: body.startsAt, endsAt: body.endsAt };
  if (problem) return { ...base, bookable: false, issue: { rule: problem.code, message: problem.message }, priceCents: null, currency: null };

  const [resources, busy] = await Promise.all([repo.activeResources(db, ctx.roomId), repo.busyRanges(db, ctx.roomId, body.startsAt, body.endsAt, now)]);
  const picked = pickPlaces(body, ctx.bookingUnit, resources, busy);
  if (picked.notInRoom) throw invalid("One of those seats is not in this room", { rule: "seat_not_in_room" });
  const { free } = picked;
  const chosen = body.resourceIds ? (picked.chosen.length ? picked.chosen : resources.filter((r) => body.resourceIds!.includes(r.id))) : (free.length >= body.seats ? free : resources).slice(0, body.seats);
  const minutes = (body.endsAt.getTime() - body.startsAt.getTime()) / MINUTE;
  const price = await priceFor(db, ctx.roomId, chosen.map((r) => r.id), body.unit, minutes).catch((error) => (error instanceof AppError ? null : Promise.reject(error)));
  if (!price) return { ...base, bookable: false, issue: { rule: "no_price", message: `This room has no ${body.unit} price` }, priceCents: null, currency: null };
  const full = picked.taken || free.length < body.seats;
  return { ...base, bookable: !full, issue: full ? { rule: "full", message: picked.taken ? "One of those seats is taken" : "Not enough free places at that time" } : null, priceCents: price.priceCents, currency: price.currency };
}
