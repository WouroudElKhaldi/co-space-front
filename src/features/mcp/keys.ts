import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";
import type { SessionUser } from "@/lib/http";
import { accessSpace } from "@/features/team/permissions";
import { hashSecret, KEY_PREFIX, newSecret } from "./auth";
import { connectedAppsOf } from "./oauth";

export const createKeyBody = z
  .object({ name: z.string().trim().min(2).max(60), expiresInDays: z.number().int().min(1).max(365).nullable(), canWrite: z.boolean() })
  .strict();

const MAX_KEYS = 20;

type Scope = { kind: "space"; spaceId: string } | { kind: "admin" };

async function scopeOf(user: SessionUser, slug: string | null): Promise<Scope> {
  if (slug === null) {
    if (user.role !== "admin") throw notFound("Not found");
    return { kind: "admin" };
  }
  const space = await accessSpace(user, slug, "ai.connect");
  if (!space || space.status === "draft") throw notFound("Space not found");
  return { kind: "space", spaceId: space.id };
}

const where = (user: SessionUser, scope: Scope) =>
  and(eq(s.apiKeys.userId, user.id), isNull(s.apiKeys.clientId), eq(s.apiKeys.kind, scope.kind), scope.kind === "space" ? eq(s.apiKeys.spaceId, scope.spaceId) : isNull(s.apiKeys.spaceId), isNull(s.apiKeys.revokedAt));

/** My keys for one space (or for the whole site, as an admin). Only mine: a key is a person's own access. */
export async function listKeys(input: { user: SessionUser; slug: string | null }) {
  const scope = await scopeOf(input.user, input.slug);
  const items = await db
    .select({ id: s.apiKeys.id, name: s.apiKeys.name, prefix: s.apiKeys.prefix, canWrite: s.apiKeys.canWrite, lastUsedAt: s.apiKeys.lastUsedAt, expiresAt: s.apiKeys.expiresAt })
    .from(s.apiKeys)
    .where(where(input.user, scope))
    .orderBy(desc(s.apiKeys.createdAt));
  return { items, apps: await connectedApps(input.user, scope) };
}

async function connectedApps(user: SessionUser, scope: Scope) {
  return (await connectedAppsOf(user.id, scope.kind === "space" ? scope.spaceId : null)).map(({ id, name, connectedAt }) => ({ id, name: name ?? "AI assistant", connectedAt }));
}

export async function createKey(input: { user: SessionUser; slug: string | null; body: z.infer<typeof createKeyBody>; now?: Date }) {
  const now = input.now ?? new Date();
  const scope = await scopeOf(input.user, input.slug);
  const existing = await db.select({ id: s.apiKeys.id }).from(s.apiKeys).where(where(input.user, scope));
  if (existing.length >= MAX_KEYS) throw conflict(`You already have ${MAX_KEYS} keys. Delete one first`);
  const secret = newSecret();
  const [row] = await db
    .insert(s.apiKeys)
    .values({
      kind: scope.kind,
      spaceId: scope.kind === "space" ? scope.spaceId : null,
      userId: input.user.id,
      name: input.body.name,
      prefix: secret.slice(0, KEY_PREFIX.length + 6),
      keyHash: hashSecret(secret),
      canWrite: input.body.canWrite,
      expiresAt: input.body.expiresInDays ? new Date(now.getTime() + input.body.expiresInDays * 86_400_000) : null,
    })
    .returning({ id: s.apiKeys.id });
  await writeAudit(db, { actorId: input.user.id, action: "mcp.key_created", entity: "api_key", entityId: row!.id, data: { canWrite: input.body.canWrite, scope: scope.kind } });
  // The only time the secret is shown.
  return { id: row!.id, secret };
}

export async function deleteKey(input: { user: SessionUser; slug: string | null; id: string }) {
  const scope = await scopeOf(input.user, input.slug);
  const revoked = await db.update(s.apiKeys).set({ revokedAt: new Date() }).where(and(eq(s.apiKeys.id, input.id), where(input.user, scope))).returning({ id: s.apiKeys.id });
  if (revoked.length === 0) throw notFound("Key not found");
  await writeAudit(db, { actorId: input.user.id, action: "mcp.key_revoked", entity: "api_key", entityId: input.id });
  return { deleted: true };
}

/** Disconnects an app I connected: its tokens stop working at once. */
export async function disconnectApp(input: { user: SessionUser; slug: string | null; id: string }) {
  const scope = await scopeOf(input.user, input.slug);
  const revoked = await db
    .update(s.apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(s.apiKeys.id, input.id), eq(s.apiKeys.userId, input.user.id), isNotNull(s.apiKeys.clientId), eq(s.apiKeys.kind, scope.kind), scope.kind === "space" ? eq(s.apiKeys.spaceId, scope.spaceId) : isNull(s.apiKeys.spaceId), isNull(s.apiKeys.revokedAt)))
    .returning({ id: s.apiKeys.id });
  if (revoked.length === 0) throw notFound("App not found");
  await writeAudit(db, { actorId: input.user.id, action: "mcp.app_disconnected", entity: "api_key", entityId: input.id });
  return { deleted: true };
}
