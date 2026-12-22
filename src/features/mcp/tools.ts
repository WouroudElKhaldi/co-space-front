import { createHash, randomInt } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import { adminStats } from "@/features/admin/service";
import { decideSpace, listSpacesForAdmin } from "@/features/approvals/service";
import { getAvailability } from "@/features/bookings/availability";
import * as bookingRepo from "@/features/bookings/repository";
import { cancelBooking, decideBooking } from "@/features/bookings/service";
import { listTeamEnquiries } from "@/features/enquiries/service";
import { listEvents } from "@/features/events/service";
import { getSpaceDetail, listSpaces } from "@/features/spaces/service";
import { createClosure, listClosures, listSpaceBookings, occupancyStats, removeClosure } from "@/features/studio/service";
import { env } from "@/lib/env";
import { notFound } from "@/lib/errors";
import { handleMcp, McpAuthError, textResult, type Tool, type ToolResult } from "@/lib/mcp";
import { addDays, localParts, zonedInstant } from "@/lib/time";
import type { KeyContext } from "./auth";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const confirm = z.string().max(20).optional().describe("The confirm code from the preview. Leave out on the first call.");
const CONFIRM_MINUTES = 5;
const PREVIEW_NOTE = "Nothing was changed yet. Show this to the person, and if they agree call the tool again with the same arguments and this confirm code.";

const hashArgs = (args: Record<string, unknown>) => {
  const { confirm: _c, ...rest } = args;
  return createHash("sha256").update(JSON.stringify(Object.keys(rest).sort().map((k) => [k, rest[k]]))).digest("hex");
};

/** Runs a tool, writes it into the call log, and for changing tools does the preview first and the change only with the code. */
async function runTool<Ctx extends { keyId?: string; user?: { id: string } }>(server: string, ctx: Ctx, tool: Tool<Ctx>, args: Record<string, unknown>, now = new Date()): Promise<ToolResult> {
  const log = (ok: boolean, preview: boolean, error?: string) =>
    db.insert(s.mcpCalls).values({ keyId: ctx.keyId ?? null, userId: ctx.user?.id ?? null, server, tool: tool.name, ok, preview, error: error ?? null }).catch(() => undefined);
  try {
    if (tool.writes) {
      const keyId = ctx.keyId!;
      const code = typeof args.confirm === "string" ? args.confirm : "";
      if (!code) {
        const summary = await tool.preview!(ctx, args);
        const fresh = String(randomInt(100000, 1000000));
        await db.delete(s.mcpConfirmations).where(and(eq(s.mcpConfirmations.keyId, keyId), eq(s.mcpConfirmations.tool, tool.name)));
        await db.insert(s.mcpConfirmations).values({ keyId, tool: tool.name, argsHash: hashArgs(args), code: fresh, expiresAt: new Date(now.getTime() + CONFIRM_MINUTES * 60_000) });
        await log(true, true);
        return textResult({ preview: true, summary, confirm: fresh, expiresInMinutes: CONFIRM_MINUTES, note: PREVIEW_NOTE });
      }
      const used = await db
        .delete(s.mcpConfirmations)
        .where(and(eq(s.mcpConfirmations.keyId, keyId), eq(s.mcpConfirmations.tool, tool.name), eq(s.mcpConfirmations.code, code), eq(s.mcpConfirmations.argsHash, hashArgs(args)), gt(s.mcpConfirmations.expiresAt, now)))
        .returning({ id: s.mcpConfirmations.id });
      if (used.length === 0) throw new Error("That confirm code is wrong or expired, or the arguments changed. Call the tool without a code to get a new preview.");
    }
    const result = await tool.run(ctx, args);
    await log(true, false);
    return textResult(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Something went wrong";
    await log(false, false, message.slice(0, 300));
    return textResult(message, true);
  }
}

const site = (path: string) => `${env.BETTER_AUTH_URL}/en${path}`;
const money = (cents: number | null, currency: string) => (cents === null ? null : `${(cents / 100).toFixed(2)} ${currency}`);

// ---------- Visitors ----------

type Guest = { keyId?: undefined; user?: undefined };

const guestTools: Tool<Guest>[] = [
  {
    name: "search_spaces",
    description: "Search coworking spaces in Lebanon by city, name or kind of room. Returns the best matches with their prices and links.",
    input: z.object({ query: z.string().max(80).optional(), city: z.string().max(60).optional().describe("City slug, such as beirut"), roomType: z.enum(["open_area", "shared_lounge", "private_lounge", "zoom_pod", "meeting_room", "workshop_room", "event_hall", "solo_room"]).optional(), limit: z.number().int().min(1).max(20).default(8) }),
    async run(_ctx, a) {
      const page = await listSpaces({ limit: (a.limit as number) ?? 8, q: a.query as string | undefined, city: a.city as string | undefined, roomType: a.roomType as never, locale: "en" });
      return page.items.map((i) => ({ slug: i.slug, name: i.name, city: i.city.nameEn, address: i.address, from: money(i.fromPriceCents, i.currency), roomTypes: i.roomTypes, rating: i.rating, link: site(`/spaces/${i.slug}`) }));
    },
  },
  {
    name: "get_space",
    description: "Everything about one space: rooms, prices, opening hours, amenities and house rules.",
    input: z.object({ slug: z.string().min(1).max(100) }),
    async run(_ctx, a) {
      const d = await getSpaceDetail(a.slug as string, null);
      return { ...d, link: site(`/spaces/${d.slug}`) };
    },
  },
  {
    name: "check_availability",
    description: "The start times of one day for one room, with how many places are free. Use get_space first to find the room id.",
    input: z.object({ slug: z.string().min(1).max(100), roomId: z.string().uuid(), date: day, seats: z.number().int().min(1).max(500).default(1), durationMinutes: z.number().int().min(30).max(1440).optional() }),
    async run(_ctx, a) {
      return getAvailability({ slug: a.slug as string, roomId: a.roomId as string, query: { date: a.date as string, seats: (a.seats as number) ?? 1, durationMinutes: a.durationMinutes as number | undefined }, viewer: null });
    },
  },
  {
    name: "list_events",
    description: "Upcoming events at coworking spaces, optionally for one space, city or kind.",
    input: z.object({ spaceSlug: z.string().max(100).optional(), city: z.string().max(60).optional(), kind: z.enum(["social", "learn", "talk", "quiet"]).optional(), limit: z.number().int().min(1).max(30).default(10) }),
    async run(_ctx, a) {
      const page = await listEvents({ limit: (a.limit as number) ?? 10, spaceSlug: a.spaceSlug as string | undefined, city: a.city as string | undefined, kind: a.kind as never, locale: "en" });
      return page.items;
    },
  },
];

export const guestServer = (body: unknown) =>
  handleMcp<Guest>({
    body,
    serverName: "cospace-guest",
    instructions: "Find and compare coworking spaces and events in Lebanon. Read only: you cannot book. Give people the link to book on the site.",
    authorize: async () => ({}),
    tools: () => guestTools,
    call: (ctx, tool, args) => runTool("guest", ctx, tool, args),
  });

// ---------- Owners and employees ----------

const spaceOf = (ctx: KeyContext) => ctx.space!;

/** A booking must belong to the space the key is for. */
async function bookingInSpace(ctx: KeyContext, id: string) {
  const booking = await bookingRepo.findBooking(db, id);
  if (!booking || booking.spaceSlug !== spaceOf(ctx).slug) throw notFound("Booking not found");
  return booking;
}

const describeBooking = (b: { startsAt: Date; endsAt: Date; status: string; seats: number }, tz: string) => {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, dateStyle: "medium", timeStyle: "short" });
  return `${f.format(b.startsAt)} to ${f.format(b.endsAt)}, ${b.seats} place(s), now ${b.status}`;
};

const bookingId = z.object({ bookingId: z.string().uuid(), confirm });

const ownerTools: Tool<KeyContext>[] = [
  {
    name: "list_bookings",
    description: "Bookings and booking requests of this space for one day (date) or a range (from and to, at most 62 days). Default status: held and confirmed.",
    input: z.object({ date: day.optional(), from: day.optional(), to: day.optional(), roomId: z.string().uuid().optional(), status: z.enum(["held", "confirmed", "declined", "expired", "cancelled"]).optional() }),
    async run(ctx, a) {
      const tz = spaceOf(ctx).timezone;
      const query = a.date || (a.from && a.to) ? (a as never) : ({ date: localParts(new Date(), tz).date } as never);
      return listSpaceBookings({ user: ctx.user, slug: spaceOf(ctx).slug, query });
    },
  },
  {
    name: "get_calendar",
    description: "Bookings, closed dates and events of this space between two days (from, to; at most 62 days; to is not included).",
    input: z.object({ from: day, to: day }),
    async run(ctx, a) {
      const slug = spaceOf(ctx).slug;
      const [bookings, closures, events] = await Promise.all([
        listSpaceBookings({ user: ctx.user, slug, query: { from: a.from as string, to: a.to as string } }),
        listClosures({ user: ctx.user, slug, query: { from: a.from as string, to: a.to as string } }),
        listEvents({ limit: 50, spaceSlug: slug, from: a.from as string, to: addDays(a.to as string, -1), locale: "en" }),
      ]);
      return { bookings: bookings.items, closures: closures.items, events: events.items };
    },
  },
  {
    name: "list_rooms",
    description: "The rooms of this space with their type, capacity and prices. Use the room ids with the other tools.",
    input: z.object({}),
    async run(ctx) {
      const d = await getSpaceDetail(spaceOf(ctx).slug, ctx.user);
      return d.floors.flatMap((f) => f.rooms.map((r) => ({ id: r.id, floor: f.nameEn, name: r.nameEn, type: r.type, capacity: r.capacity, bookingUnit: r.bookingUnit, rates: r.rates })));
    },
  },
  {
    name: "check_availability",
    description: "The start times of one day for one room, with how many places are free.",
    input: z.object({ roomId: z.string().uuid(), date: day, seats: z.number().int().min(1).max(500).default(1) }),
    async run(ctx, a) {
      return getAvailability({ slug: spaceOf(ctx).slug, roomId: a.roomId as string, query: { date: a.date as string, seats: (a.seats as number) ?? 1 }, viewer: ctx.user });
    },
  },
  {
    name: "get_report",
    description: "How full the space was, per day: booked hours against hours on offer (from, to; at most 62 days; to is not included). Defaults to the last 14 days.",
    input: z.object({ from: day.optional(), to: day.optional() }),
    async run(ctx, a) {
      const today = localParts(new Date(), spaceOf(ctx).timezone).date;
      const to = (a.to as string | undefined) ?? addDays(today, 1);
      const from = (a.from as string | undefined) ?? addDays(to, -14);
      return occupancyStats({ user: ctx.user, slug: spaceOf(ctx).slug, query: { from, to } });
    },
  },
  {
    name: "confirm_booking",
    description: "Confirm a booking request that is waiting. Changing: the first call only previews.",
    writes: true,
    input: bookingId,
    async preview(ctx, a) {
      const b = await bookingInSpace(ctx, a.bookingId as string);
      return `Confirm the request: ${describeBooking(b, spaceOf(ctx).timezone)}. The guest is told by email.`;
    },
    async run(ctx, a) {
      await bookingInSpace(ctx, a.bookingId as string);
      const done = await decideBooking({ user: ctx.user, id: a.bookingId as string, action: "confirm" });
      return { id: done.id, status: done.status };
    },
  },
  {
    name: "decline_booking",
    description: "Decline a booking request that is waiting. Changing: the first call only previews.",
    writes: true,
    input: bookingId,
    async preview(ctx, a) {
      const b = await bookingInSpace(ctx, a.bookingId as string);
      return `Decline the request: ${describeBooking(b, spaceOf(ctx).timezone)}. The guest is told by email.`;
    },
    async run(ctx, a) {
      await bookingInSpace(ctx, a.bookingId as string);
      const done = await decideBooking({ user: ctx.user, id: a.bookingId as string, action: "decline" });
      return { id: done.id, status: done.status };
    },
  },
  {
    name: "cancel_booking",
    description: "Cancel a booking or a request. Changing: the first call only previews.",
    writes: true,
    input: bookingId,
    async preview(ctx, a) {
      const b = await bookingInSpace(ctx, a.bookingId as string);
      return `Cancel the booking: ${describeBooking(b, spaceOf(ctx).timezone)}. The guest is told by email.`;
    },
    async run(ctx, a) {
      await bookingInSpace(ctx, a.bookingId as string);
      const done = await cancelBooking({ user: ctx.user, id: a.bookingId as string });
      return { id: done.id, status: done.status };
    },
  },
  {
    name: "close_dates",
    description: "Close the whole space, or one room, from one day to another (both included). Refused if the time is already booked. Changing: the first call only previews.",
    writes: true,
    input: z.object({ startDate: day, endDate: day, roomId: z.string().uuid().optional(), reason: z.string().max(200).optional(), confirm }),
    async preview(_ctx, a) {
      return `Close ${a.roomId ? "one room" : "the whole space"} from ${a.startDate} to ${a.endDate} (both days included)${a.reason ? `, reason: ${a.reason}` : ""}. Nobody can book it in that time.`;
    },
    async run(ctx, a) {
      const tz = spaceOf(ctx).timezone;
      return createClosure({ user: ctx.user, slug: spaceOf(ctx).slug, body: { roomId: a.roomId as string | undefined, startsAt: zonedInstant(a.startDate as string, 0, tz), endsAt: zonedInstant(addDays(a.endDate as string, 1), 0, tz), reason: a.reason as string | undefined } });
    },
  },
  {
    name: "reopen_dates",
    description: "Open closed dates again. Use get_calendar to find the closure's groupId. Changing: the first call only previews.",
    writes: true,
    input: z.object({ groupId: z.string().uuid(), confirm }),
    async preview(_ctx, a) {
      return `Open the closure ${a.groupId} again, so the time can be booked.`;
    },
    async run(ctx, a) {
      return removeClosure({ user: ctx.user, slug: spaceOf(ctx).slug, groupId: a.groupId as string });
    },
  },
];

export const ownerToolsFor = (ctx: KeyContext) => ownerTools.filter((t) => !t.writes || ctx.canWrite);

export const ownerServer = (body: unknown, authorize: () => Promise<KeyContext>) =>
  handleMcp<KeyContext>({
    body,
    serverName: "cospace-studio",
    instructions: "You help the team of one coworking space. Read bookings, the calendar and reports. Tools that change something show a preview first; tell the person what will happen and only call again with the confirm code when they agree.",
    authorize,
    authorizeAtInitialize: true,
    tools: ownerToolsFor,
    call: async (ctx, tool, args) => {
      if (tool.writes && !ctx.canWrite) return textResult("This key can only read.", true);
      return runTool("studio", ctx, tool, args);
    },
  });

// ---------- Admins ----------

const adminTools: Tool<KeyContext>[] = [
  {
    name: "platform_stats",
    description: "Numbers for the site: the last 14 days, totals and the busiest spaces.",
    input: z.object({}),
    run: (ctx) => adminStats({ user: ctx.user }),
  },
  {
    name: "list_spaces",
    description: "Spaces by status (pending by default), the longest waiting first.",
    input: z.object({ status: z.enum(["pending", "approved", "rejected", "archived"]).default("pending"), limit: z.number().int().min(1).max(50).default(20) }),
    run: async (ctx, a) => (await listSpacesForAdmin({ user: ctx.user, query: { status: (a.status as never) ?? "pending", limit: (a.limit as number) ?? 20 } })).items,
  },
  {
    name: "list_enquiries",
    description: "Messages from the contact page that are not about one space.",
    input: z.object({ status: z.enum(["new", "answered", "closed"]).optional(), limit: z.number().int().min(1).max(50).default(20) }),
    run: async (ctx, a) => (await listTeamEnquiries({ user: ctx.user, query: { status: a.status as never, limit: (a.limit as number) ?? 20 } })).items,
  },
  {
    name: "approve_space",
    description: "Approve a space that is waiting, so it goes live. Changing: the first call only previews.",
    writes: true,
    input: z.object({ slug: z.string().min(1).max(100), confirm }),
    preview: async (_ctx, a) => `Approve the space ${a.slug}. It goes live and its owner is told by email.`,
    run: async (ctx, a) => decideSpace({ user: ctx.user, slug: a.slug as string, body: { action: "approve" } }),
  },
  {
    name: "reject_space",
    description: "Turn a waiting space down with a reason the owner will read. Changing: the first call only previews.",
    writes: true,
    input: z.object({ slug: z.string().min(1).max(100), note: z.string().trim().min(3).max(500), confirm }),
    preview: async (_ctx, a) => `Turn down the space ${a.slug} with the note: "${a.note}". Its owner is told by email.`,
    run: async (ctx, a) => decideSpace({ user: ctx.user, slug: a.slug as string, body: { action: "reject", note: a.note as string } }),
  },
];

export const adminServer = (body: unknown, authorize: () => Promise<KeyContext>) =>
  handleMcp<KeyContext>({
    body,
    serverName: "cospace-admin",
    instructions: "You help the CoSpace admins: platform numbers, the spaces waiting for approval and the contact messages. Tools that change something show a preview first.",
    authorize,
    authorizeAtInitialize: true,
    tools: (ctx) => adminTools.filter((t) => !t.writes || ctx.canWrite),
    call: async (ctx, tool, args) => {
      if (tool.writes && !ctx.canWrite) return textResult("This key can only read.", true);
      return runTool("admin", ctx, tool, args);
    },
  });

export { McpAuthError };
