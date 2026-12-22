import { createHash, randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import { rightsIn } from "@/features/team/permissions";
import { McpAuthError } from "@/lib/mcp";
import { ACCESS_PREFIX, keyForAccessToken } from "./oauth";
import type { SessionUser } from "@/lib/http";

export const KEY_PREFIX = "csk_";
export const hashSecret = (secret: string) => createHash("sha256").update(secret).digest("hex");
export const newSecret = () => `${KEY_PREFIX}${randomBytes(32).toString("base64url")}`;

export type KeyContext = {
  keyId: string;
  kind: "space" | "admin";
  user: SessionUser;
  canWrite: boolean;
  space: { id: string; slug: string; ownerId: string; timezone: string } | null;
};

const bearer = (request: Request) => {
  const header = request.headers.get("authorization") ?? "";
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
};

/**
 * Who a bearer key speaks for, checked again on every request: the key must be live, and the person behind it must
 * still be allowed. A removed employee, or someone who lost ai.connect, or an admin who is no longer one, is turned away.
 */
export async function authenticateKey(request: Request, kind: "space" | "admin", now = new Date()): Promise<KeyContext> {
  const secret = bearer(request);
  // A key a person made (csk_), or the access token of a connected app (cso_), which stands for a key row too.
  let byId: string | null = null;
  if (secret.startsWith(ACCESS_PREFIX)) {
    byId = await keyForAccessToken(secret, now);
    if (!byId) throw new McpAuthError("Invalid token");
  } else if (!secret.startsWith(KEY_PREFIX)) throw new McpAuthError("Missing key");
  const [row] = await db
    .select({
      id: s.apiKeys.id, kind: s.apiKeys.kind, canWrite: s.apiKeys.canWrite, expiresAt: s.apiKeys.expiresAt, revokedAt: s.apiKeys.revokedAt, spaceId: s.apiKeys.spaceId,
      userId: s.user.id, name: s.user.name, email: s.user.email, role: s.user.role, locale: s.user.locale,
    })
    .from(s.apiKeys)
    .innerJoin(s.user, eq(s.user.id, s.apiKeys.userId))
    .where(byId ? eq(s.apiKeys.id, byId) : eq(s.apiKeys.keyHash, hashSecret(secret)));
  if (!row || row.revokedAt || (row.expiresAt && row.expiresAt <= now) || row.kind !== kind) throw new McpAuthError("Invalid key");
  const user: SessionUser = { id: row.userId, name: row.name, email: row.email, role: row.role, locale: row.locale };
  let space: KeyContext["space"] = null;
  if (kind === "admin") {
    if (user.role !== "admin") throw new McpAuthError("Invalid key");
  } else {
    const [found] = await db.select({ id: s.spaces.id, slug: s.spaces.slug, ownerId: s.spaces.ownerId, timezone: s.spaces.timezone, status: s.spaces.status }).from(s.spaces).where(eq(s.spaces.id, row.spaceId!));
    if (!found || found.status === "draft" || found.status === "archived") throw new McpAuthError("Invalid key");
    const rights = await rightsIn(user, found);
    if (!rights.permissions.has("ai.connect")) throw new McpAuthError("Invalid key");
    space = found;
  }
  // Remembered at most once a minute, so a busy assistant does not write on every call.
  await db.update(s.apiKeys).set({ lastUsedAt: now }).where(and(eq(s.apiKeys.id, row.id), sql`(${s.apiKeys.lastUsedAt} is null or ${s.apiKeys.lastUsedAt} < ${new Date(now.getTime() - 60_000)})`));
  return { keyId: row.id, kind, user, canWrite: row.canWrite, space };
}

