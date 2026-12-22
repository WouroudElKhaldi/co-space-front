import { bigserial, boolean, check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";
import { spaces } from "./spaces";

// Keys that let an AI assistant (over MCP) work with one space, or with the whole site for an admin.

export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull(),
    spaceId: uuid("space_id").references(() => spaces.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // The first characters, so a person can tell keys apart. The secret itself is never kept, only its hash.
    prefix: text("prefix").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    canWrite: boolean("can_write").notNull().default(false),
    // Set when the key stands for an app that was connected with OAuth, not for a key a person made.
    clientId: text("client_id"),
    clientName: text("client_name"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("api_keys_user_idx").on(t.userId),
    index("api_keys_space_idx").on(t.spaceId),
    check("api_keys_kind", sql`${t.kind} in ('space', 'admin')`),
    check("api_keys_space_kind", sql`(${t.kind} = 'space') = (${t.spaceId} is not null)`),
  ],
);

// Apps that register themselves (dynamic client registration). Public clients: no secret, PKCE instead.
export const oauthClients = pgTable("oauth_clients", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  redirectUris: text("redirect_uris").array().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// A person said yes: the code is swapped for tokens once, with the PKCE verifier.
export const oauthCodes = pgTable("oauth_codes", {
  codeHash: text("code_hash").primaryKey(),
  clientId: text("client_id").notNull().references(() => oauthClients.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  spaceId: uuid("space_id").references(() => spaces.id, { onDelete: "cascade" }),
  canWrite: boolean("can_write").notNull(),
  redirectUri: text("redirect_uri").notNull(),
  codeChallenge: text("code_challenge").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

// The tokens of a connected app. Each belongs to a row of api_keys, so revoking the app kills them.
export const oauthTokens = pgTable("oauth_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  keyId: uuid("key_id").notNull().references(() => apiKeys.id, { onDelete: "cascade" }),
  accessHash: text("access_hash").notNull().unique(),
  refreshHash: text("refresh_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  refreshExpiresAt: timestamp("refresh_expires_at", { withTimezone: true }).notNull(),
  // Set when the refresh token was swapped for a new pair. The row stays, so a second use is noticed as theft.
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Every tool call, for the owner to look back on.
export const mcpCalls = pgTable(
  "mcp_calls",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    keyId: uuid("key_id").references(() => apiKeys.id, { onDelete: "set null" }),
    userId: text("user_id"),
    server: text("server").notNull(),
    tool: text("tool").notNull(),
    ok: boolean("ok").notNull(),
    // True when a changing tool only previewed.
    preview: boolean("preview").notNull().default(false),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("mcp_calls_key_idx").on(t.keyId, t.createdAt)],
);

// The code a changing tool hands out on its preview; the second call must bring it back with the same arguments.
export const mcpConfirmations = pgTable("mcp_confirmations", {
  id: uuid("id").primaryKey().defaultRandom(),
  keyId: uuid("key_id").notNull().references(() => apiKeys.id, { onDelete: "cascade" }),
  tool: text("tool").notNull(),
  argsHash: text("args_hash").notNull(),
  code: text("code").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
