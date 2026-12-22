import { index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";
import { spaces } from "./spaces";

// The people who work with an owner, space by space: roles, members and invitations.

export const invitationStatusEnum = pgEnum("invitation_status", ["pending", "accepted", "cancelled"]);

export const spaceRoles = pgTable(
  "space_roles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    spaceId: uuid("space_id").notNull().references(() => spaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    permissions: text("permissions").array().notNull().default(sql`'{}'::text[]`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("space_roles_name").on(t.spaceId, sql`lower(${t.name})`)],
);

export const spaceMembers = pgTable(
  "space_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    spaceId: uuid("space_id").notNull().references(() => spaces.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    roleId: uuid("role_id").notNull().references(() => spaceRoles.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("space_members_user").on(t.spaceId, t.userId), index("space_members_by_user").on(t.userId)],
);

export const spaceInvitations = pgTable(
  "space_invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    spaceId: uuid("space_id").notNull().references(() => spaces.id, { onDelete: "cascade" }),
    roleId: uuid("role_id").notNull().references(() => spaceRoles.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    // Only the hash of the link's token is kept.
    tokenHash: text("token_hash").notNull().unique(),
    status: invitationStatusEnum("status").notNull().default("pending"),
    invitedBy: text("invited_by").notNull().references(() => user.id, { onDelete: "cascade" }),
    locale: text("locale").notNull().default("en"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("space_invitations_space").on(t.spaceId)],
);
