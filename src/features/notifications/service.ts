import { and, count, desc, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import { notFound } from "@/lib/errors";
import { decodeCursor, encodeCursor, pageQuery, type SessionUser } from "@/lib/http";

export const listNotificationsQuery = pageQuery.extend({ unread: z.enum(["true", "false"]).optional() });
export const readBody = z.object({ ids: z.array(z.string().uuid()).min(1).max(100).optional() }).strict();

const cursorSchema = z.object({ createdAt: z.string(), id: z.string() });

const columns = { id: s.notifications.id, type: s.notifications.type, title: s.notifications.title, body: s.notifications.body, data: s.notifications.data, readAt: s.notifications.readAt, createdAt: s.notifications.createdAt };

/** My notifications, newest first, with how many are still unread. */
export async function listNotifications(user: SessionUser, query: { limit: number; cursor?: string; unread?: "true" | "false" }) {
  const after = decodeCursor(query.cursor, cursorSchema);
  const rows = await db
    .select(columns)
    .from(s.notifications)
    .where(
      and(
        eq(s.notifications.userId, user.id),
        query.unread === "true" ? isNull(s.notifications.readAt) : undefined,
        after ? or(lt(s.notifications.createdAt, new Date(after.createdAt)), and(eq(s.notifications.createdAt, new Date(after.createdAt)), lt(s.notifications.id, after.id))) : undefined,
      ),
    )
    .orderBy(desc(s.notifications.createdAt), desc(s.notifications.id))
    .limit(query.limit + 1);
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    unreadCount: await unreadCount(user),
    items: page.map((n) => ({ ...n, read: n.readAt !== null })),
    nextCursor: rows.length > query.limit && last ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id }) : null,
  };
}

export async function unreadCount(user: SessionUser) {
  const [row] = await db.select({ n: count() }).from(s.notifications).where(and(eq(s.notifications.userId, user.id), isNull(s.notifications.readAt)));
  return row!.n;
}

/** Marks some of mine (or all of them) as read. Marking twice changes nothing. */
export async function markRead(user: SessionUser, ids?: string[], now = new Date()) {
  const marked = await db
    .update(s.notifications)
    .set({ readAt: now })
    .where(and(eq(s.notifications.userId, user.id), isNull(s.notifications.readAt), ids ? inArray(s.notifications.id, ids) : undefined))
    .returning({ id: s.notifications.id });
  return { marked: marked.length, unreadCount: await unreadCount(user) };
}

export async function markOneRead(user: SessionUser, id: string, now = new Date()) {
  const [row] = await db.select({ id: s.notifications.id }).from(s.notifications).where(and(eq(s.notifications.id, id), eq(s.notifications.userId, user.id)));
  // Someone else's notification looks like one that does not exist.
  if (!row) throw notFound("Notification not found");
  return markRead(user, [id], now);
}
