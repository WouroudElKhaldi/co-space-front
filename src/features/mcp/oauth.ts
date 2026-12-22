import { createHash, randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, exists, gt, isNotNull, isNull, lt, notExists, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import { accessSpace } from "@/features/team/permissions";
import { writeAudit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";
import type { SessionUser } from "@/lib/http";

// A small OAuth 2.1 for AI apps: dynamic registration, authorization code with PKCE (S256) and refresh tokens.
// The signed-in person picks a workspace (one space, or the admin desk) and whether the app may change things.

export const ACCESS_PREFIX = "cso_";
export const REFRESH_PREFIX = "csr_";
const ACCESS_SECONDS = 3600;
const REFRESH_DAYS = 30;
const CODE_MINUTES = 10;
const MAX_CLIENTS = 5000;
const REUSE_GRACE_SECONDS = 30;

const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const token = (prefix: string) => `${prefix}${randomBytes(32).toString("base64url")}`;

/** Apps run on the person's own computer (localhost) or on the web (https). Nothing else may receive a code. */
const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];
// Only the apps we know open their own links. Anything else (ms-msdt:, search-ms:, intent: ...) is refused.
const APP_SCHEMES = ["cursor:", "vscode:", "vscode-insiders:", "windsurf:", "claude:"];
const redirectUri = z
  .string()
  .max(500)
  .url()
  .refine((u) => {
    const url = URL.canParse(u) ? new URL(u) : null;
    if (!url || url.hash || url.username || url.password) return false;
    if (url.protocol === "https:") return true;
    if (url.protocol === "http:") return LOOPBACK.includes(url.hostname);
    return APP_SCHEMES.includes(url.protocol);
  }, "Use an https address, a localhost address or the link of a known app");

// Control, invisible and right-to-left characters could make one app look like another on the approval screen.
const SNEAKY = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cn}]/u;
const clientName = z.string().trim().min(1).max(80).refine((v) => !SNEAKY.test(v), "The name has characters that are not allowed");

export const registerClientBody = z
  .object({ client_name: clientName.default("AI assistant"), redirect_uris: z.array(redirectUri).min(1).max(5) })
  .passthrough();

export async function registerClient(input: z.infer<typeof registerClientBody>) {
  const [{ n }] = (await db.select({ n: count() }).from(s.oauthClients)) as [{ n: number }];
  if (n >= MAX_CLIENTS) throw conflict("Too many apps are registered");
  const id = `cs-${randomBytes(12).toString("base64url")}`;
  await db.insert(s.oauthClients).values({ id, name: input.client_name, redirectUris: input.redirect_uris });
  return { client_id: id, client_name: input.client_name, redirect_uris: input.redirect_uris, token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] };
}

async function clientFor(clientId: string, redirect: string) {
  const [client] = await db.select().from(s.oauthClients).where(eq(s.oauthClients.id, clientId));
  // An unknown app, or an address it did not register, never gets to see a code.
  if (!client || !client.redirectUris.includes(redirect)) throw notFound("Unknown app");
  return client;
}

export const requestQuery = z.object({ client_id: z.string().min(1).max(100), redirect_uri: z.string().max(500) });

/** What the workspace page shows: which app asks, and which workspaces this person can connect it to. */
export async function describeRequest(input: { user: SessionUser; query: z.infer<typeof requestQuery> }) {
  const client = await clientFor(input.query.client_id, input.query.redirect_uri);
  // Only the spaces this person owns or works in, not every space on the site.
  const rows = await db
    .select({ slug: s.spaces.slug, status: s.spaces.status, name: s.spaceTranslations.name })
    .from(s.spaces)
    .where(or(eq(s.spaces.ownerId, input.user.id), exists(db.select({ one: sql`1` }).from(s.spaceMembers).where(and(eq(s.spaceMembers.spaceId, s.spaces.id), eq(s.spaceMembers.userId, input.user.id))))))
    .leftJoin(s.spaceTranslations, and(eq(s.spaceTranslations.spaceId, s.spaces.id), eq(s.spaceTranslations.locale, "en")))
    .orderBy(asc(s.spaces.slug));
  const spaces: { slug: string; name: string }[] = [];
  for (const r of rows) {
    if (r.status === "draft" || r.status === "archived") continue;
    // Only spaces where the person may connect an assistant: the same check every key goes through.
    if (!(await accessSpace(input.user, r.slug, "ai.connect"))) continue;
    spaces.push({ slug: r.slug, name: r.name ?? r.slug });
  }
  return { client: { id: client.id, name: client.name }, spaces, admin: input.user.role === "admin" };
}

export const authorizeBody = z
  .object({
    clientId: z.string().min(1).max(100),
    redirectUri: z.string().max(500),
    codeChallenge: z.string().min(43).max(128).regex(/^[A-Za-z0-9_-]+$/),
    state: z.string().max(500).optional(),
    target: z.discriminatedUnion("kind", [z.object({ kind: z.literal("space"), slug: z.string().min(1).max(100) }), z.object({ kind: z.literal("admin") })]),
    canWrite: z.boolean().default(false),
    deny: z.boolean().default(false),
  })
  .strict();

const back = (uri: string, params: Record<string, string | undefined>) => {
  const url = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, v);
  return url.toString();
};

/** The person agreed (or refused). Returns where to send the browser: back to the app with a code. */
export async function authorize(input: { user: SessionUser; body: z.infer<typeof authorizeBody>; now?: Date }) {
  const now = input.now ?? new Date();
  const { body } = input;
  const client = await clientFor(body.clientId, body.redirectUri);
  if (body.deny) return { redirectTo: back(body.redirectUri, { error: "access_denied", state: body.state }) };
  let spaceId: string | null = null;
  if (body.target.kind === "admin") {
    if (input.user.role !== "admin") throw notFound("Not found");
  } else {
    const space = await accessSpace(input.user, body.target.slug, "ai.connect");
    if (!space || space.status === "draft") throw notFound("Space not found");
    spaceId = space.id;
  }
  const code = token("cs_code_");
  await db.insert(s.oauthCodes).values({
    codeHash: sha(code), clientId: client.id, userId: input.user.id, kind: body.target.kind, spaceId, canWrite: body.canWrite,
    redirectUri: body.redirectUri, codeChallenge: body.codeChallenge, expiresAt: new Date(now.getTime() + CODE_MINUTES * 60_000),
  });
  return { redirectTo: back(body.redirectUri, { code, state: body.state }) };
}

export const tokenBody = z.discriminatedUnion("grant_type", [
  z.object({ grant_type: z.literal("authorization_code"), code: z.string().max(200), code_verifier: z.string().min(43).max(128), redirect_uri: z.string().max(500), client_id: z.string().max(100) }),
  z.object({ grant_type: z.literal("refresh_token"), refresh_token: z.string().max(200), client_id: z.string().min(1).max(100) }),
]);

export class OAuthError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

async function issue(keyId: string, now: Date, ex: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0] = db) {
  const access = token(ACCESS_PREFIX);
  const refresh = token(REFRESH_PREFIX);
  await ex.insert(s.oauthTokens).values({ keyId, accessHash: sha(access), refreshHash: sha(refresh), expiresAt: new Date(now.getTime() + ACCESS_SECONDS * 1000), refreshExpiresAt: new Date(now.getTime() + REFRESH_DAYS * 86_400_000) });
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_SECONDS, refresh_token: refresh };
}

/** Swaps a code (with the verifier it was made for) or a refresh token for new tokens. A code and a refresh token work once. */
export async function exchange(body: z.infer<typeof tokenBody>, now = new Date()) {
  if (body.grant_type === "authorization_code") {
    const [row] = await db.delete(s.oauthCodes).where(eq(s.oauthCodes.codeHash, sha(body.code))).returning();
    if (!row || row.expiresAt <= now || row.clientId !== body.client_id || row.redirectUri !== body.redirect_uri) throw new OAuthError("invalid_grant", "The code is wrong or expired");
    const challenge = createHash("sha256").update(body.code_verifier).digest("base64url");
    if (challenge !== row.codeChallenge) throw new OAuthError("invalid_grant", "The code verifier does not match");
    const [client] = await db.select({ name: s.oauthClients.name }).from(s.oauthClients).where(eq(s.oauthClients.id, row.clientId));
    const [key] = await db
      .insert(s.apiKeys)
      .values({ kind: row.kind, spaceId: row.spaceId, userId: row.userId, name: client?.name ?? "AI assistant", prefix: "oauth", keyHash: sha(randomBytes(32).toString("hex")), canWrite: row.canWrite, clientId: row.clientId, clientName: client?.name ?? "AI assistant" })
      .returning({ id: s.apiKeys.id });
    await writeAudit(db, { actorId: row.userId, action: "mcp.app_connected", entity: "api_key", entityId: key!.id, data: { clientId: row.clientId, canWrite: row.canWrite } });
    return issue(key!.id, now);
  }
  const hash = sha(body.refresh_token);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: s.oauthTokens.id, keyId: s.oauthTokens.keyId, usedAt: s.oauthTokens.usedAt, refreshExpiresAt: s.oauthTokens.refreshExpiresAt, clientId: s.apiKeys.clientId, revokedAt: s.apiKeys.revokedAt })
      .from(s.oauthTokens)
      .innerJoin(s.apiKeys, eq(s.apiKeys.id, s.oauthTokens.keyId))
      .where(eq(s.oauthTokens.refreshHash, hash))
      .for("update", { of: s.oauthTokens });
    if (!row || row.refreshExpiresAt <= now || row.revokedAt) throw new OAuthError("invalid_grant", "The refresh token is wrong or expired");
    // Another app's token is not spent by asking with the wrong client.
    if (row.clientId !== body.client_id) throw new OAuthError("invalid_grant", "The refresh token is wrong or expired");
    if (row.usedAt) {
      // Two parallel refreshes by an honest app land within moments; a token used again later was copied.
      if (now.getTime() - row.usedAt.getTime() > REUSE_GRACE_SECONDS * 1000) {
        await tx.update(s.apiKeys).set({ revokedAt: now }).where(eq(s.apiKeys.id, row.keyId));
        await tx.delete(s.oauthTokens).where(eq(s.oauthTokens.keyId, row.keyId));
        await writeAudit(tx, { actorId: null, action: "mcp.app_revoked_reuse", entity: "api_key", entityId: row.keyId });
        // The delete above must survive the error, so it is thrown after the commit below.
        return { revoked: true as const };
      }
      throw new OAuthError("invalid_grant", "The refresh token is wrong or expired");
    }
    await tx.update(s.oauthTokens).set({ usedAt: now }).where(eq(s.oauthTokens.id, row.id));
    return issue(row.keyId, now, tx);
  }).then((result) => {
    if ("revoked" in result) throw new OAuthError("invalid_grant", "The refresh token is wrong or expired");
    return result;
  });
}

/** The key behind an access token, or null when it is unknown or ran out. */
export async function keyForAccessToken(secret: string, now: Date) {
  const [row] = await db
    .select({ keyId: s.oauthTokens.keyId })
    .from(s.oauthTokens)
    .where(and(eq(s.oauthTokens.accessHash, sha(secret)), gt(s.oauthTokens.expiresAt, now), isNull(s.oauthTokens.usedAt)));
  return row?.keyId ?? null;
}

/** The apps this person connected for one space (or for the admin desk when spaceId is null). */
export async function connectedAppsOf(userId: string, spaceId: string | null) {
  return db
    .select({ id: s.apiKeys.id, name: s.apiKeys.clientName, connectedAt: s.apiKeys.createdAt, canWrite: s.apiKeys.canWrite })
    .from(s.apiKeys)
    .where(and(eq(s.apiKeys.userId, userId), isNotNull(s.apiKeys.clientId), isNull(s.apiKeys.revokedAt), spaceId ? eq(s.apiKeys.spaceId, spaceId) : isNull(s.apiKeys.spaceId)))
    .orderBy(desc(s.apiKeys.createdAt));
}


/**
 * The daily tidy-up: spent codes, tokens past their refresh time (used ones are kept until then, they are how a stolen
 * token is noticed), and apps that registered but never connected anything for a day.
 */
export async function cleanupOAuth(now = new Date()) {
  const dayAgo = new Date(now.getTime() - 86_400_000);
  const codes = await db.delete(s.oauthCodes).where(lt(s.oauthCodes.expiresAt, now)).returning({ c: s.oauthCodes.codeHash });
  const tokens = await db.delete(s.oauthTokens).where(lt(s.oauthTokens.refreshExpiresAt, now)).returning({ id: s.oauthTokens.id });
  const clients = await db
    .delete(s.oauthClients)
    .where(
      and(
        lt(s.oauthClients.createdAt, dayAgo),
        notExists(db.select({ one: sql`1` }).from(s.apiKeys).where(and(eq(s.apiKeys.clientId, s.oauthClients.id), isNull(s.apiKeys.revokedAt)))),
        notExists(db.select({ one: sql`1` }).from(s.oauthCodes).where(eq(s.oauthCodes.clientId, s.oauthClients.id))),
      ),
    )
    .returning({ id: s.oauthClients.id });
  return { oauthCodesRemoved: codes.length, oauthTokensRemoved: tokens.length, oauthClientsRemoved: clients.length };
}

