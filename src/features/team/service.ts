import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import type { z } from "zod";
import { db } from "@/db/client";
import { isUniqueViolation } from "@/db/errors";
import * as s from "@/db/schema";
import { invitationEmail } from "@/emails/team";
import { writeAudit } from "@/lib/audit";
import { sendEmailInBackground } from "@/lib/email";
import { env } from "@/lib/env";
import { conflict, invalid, notFound } from "@/lib/errors";
import type { SessionUser } from "@/lib/http";
import { accessSpace, DEFAULT_ROLES, isPermission, type Permission } from "./permissions";
import type { createRoleBody, inviteBody, registerBody, updateRoleBody } from "./schema";

const INVITATION_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Ctx = NonNullable<Awaited<ReturnType<typeof accessSpace>>>;

async function teamAccess(user: SessionUser, slug: string): Promise<Ctx> {
  const ctx = await accessSpace(user, slug, "team.manage");
  if (!ctx) throw notFound("Space not found");
  // A draft has no team yet.
  if (ctx.status === "draft") throw notFound("Space not found");
  return ctx;
}

/** Every space starts with two ready roles, made the first time someone looks. */
async function ensureDefaultRoles(ex: typeof db | Tx, spaceId: string) {
  const [{ n }] = (await ex.select({ n: count() }).from(s.spaceRoles).where(eq(s.spaceRoles.spaceId, spaceId))) as [{ n: number }];
  if (n > 0) return;
  await ex.insert(s.spaceRoles).values(DEFAULT_ROLES.map((r) => ({ spaceId, ...r }))).onConflictDoNothing();
}

const cleanPermissions = (list: string[]) => list.filter(isPermission);
const holds = (mine: Set<Permission>, wanted: string[]) => wanted.every((p) => isPermission(p) && mine.has(p));

const statusOf = (i: { status: "pending" | "accepted" | "cancelled"; expiresAt: Date }, now: Date) => (i.status === "pending" && i.expiresAt <= now ? ("expired" as const) : i.status);

export async function getTeam(input: { user: SessionUser; slug: string; now?: Date }) {
  const now = input.now ?? new Date();
  const ctx = await accessSpace(input.user, input.slug, "bookings.view");
  // Anyone who works in the space may see who else does; only team.manage sees invitations.
  if (!ctx || ctx.status === "draft") throw notFound("Space not found");
  await ensureDefaultRoles(db, ctx.id);
  const canManage = ctx.rights.permissions.has("team.manage");
  const [ownerRow] = await db.select({ id: s.user.id, name: s.user.name, email: s.user.email }).from(s.user).where(eq(s.user.id, ctx.ownerId));
  const members = await db
    .select({ id: s.spaceMembers.id, userId: s.user.id, name: s.user.name, email: s.user.email, roleId: s.spaceRoles.id, roleName: s.spaceRoles.name })
    .from(s.spaceMembers)
    .innerJoin(s.user, eq(s.user.id, s.spaceMembers.userId))
    .innerJoin(s.spaceRoles, eq(s.spaceRoles.id, s.spaceMembers.roleId))
    .where(eq(s.spaceMembers.spaceId, ctx.id))
    .orderBy(asc(s.spaceMembers.createdAt));
  const roles = await db.select().from(s.spaceRoles).where(eq(s.spaceRoles.spaceId, ctx.id)).orderBy(asc(s.spaceRoles.createdAt), asc(s.spaceRoles.name));
  const counts = await db.select({ roleId: s.spaceMembers.roleId, n: count() }).from(s.spaceMembers).where(eq(s.spaceMembers.spaceId, ctx.id)).groupBy(s.spaceMembers.roleId);
  const invites = canManage
    ? await db
        .select({ id: s.spaceInvitations.id, name: s.spaceInvitations.name, email: s.spaceInvitations.email, roleId: s.spaceRoles.id, roleName: s.spaceRoles.name, status: s.spaceInvitations.status, expiresAt: s.spaceInvitations.expiresAt, invitedBy: s.user.name, createdAt: s.spaceInvitations.createdAt })
        .from(s.spaceInvitations)
        .innerJoin(s.spaceRoles, eq(s.spaceRoles.id, s.spaceInvitations.roleId))
        .innerJoin(s.user, eq(s.user.id, s.spaceInvitations.invitedBy))
        .where(eq(s.spaceInvitations.spaceId, ctx.id))
        .orderBy(desc(s.spaceInvitations.createdAt))
    : [];
  return {
    me: { isOwner: ctx.rights.isOwner, permissions: [...ctx.rights.permissions] },
    members: [
      { id: "owner", name: ownerRow!.name, email: ownerRow!.email, role: { id: "owner", name: "Owner" }, isOwner: true, isMe: ownerRow!.id === input.user.id },
      ...members.map((m) => ({ id: m.id, name: m.name, email: m.email, role: { id: m.roleId, name: m.roleName }, isOwner: false, isMe: m.userId === input.user.id })),
    ],
    invitations: invites.map((i) => ({ id: i.id, name: i.name, email: i.email, role: { id: i.roleId, name: i.roleName }, status: statusOf(i, now), invitedBy: i.invitedBy, createdAt: i.createdAt })),
    roles: roles.map((r) => ({ id: r.id, name: r.name, description: r.description, permissions: cleanPermissions(r.permissions), memberCount: counts.find((c) => c.roleId === r.id)?.n ?? 0 })),
  };
}

async function assignableRole(ctx: Ctx, roleId: string, ex: typeof db | Tx = db) {
  const [role] = await ex.select().from(s.spaceRoles).where(and(eq(s.spaceRoles.id, roleId), eq(s.spaceRoles.spaceId, ctx.id)));
  if (!role) throw notFound("Role not found");
  // Nobody hands out what they do not hold themselves.
  if (!holds(ctx.rights.permissions, role.permissions)) throw notFound("Role not found");
  return role;
}

export async function inviteMember(input: { user: SessionUser; slug: string; body: z.infer<typeof inviteBody>; locale?: string; now?: Date }) {
  const now = input.now ?? new Date();
  const ctx = await teamAccess(input.user, input.slug);
  const role = await assignableRole(ctx, input.body.roleId);
  const email = input.body.email;
  const [existing] = await db.select({ id: s.user.id }).from(s.user).where(sql`lower(${s.user.email}) = ${email}`);
  if (existing) {
    if (existing.id === ctx.ownerId) throw conflict("This person owns the space");
    const [member] = await db.select({ id: s.spaceMembers.id }).from(s.spaceMembers).where(and(eq(s.spaceMembers.spaceId, ctx.id), eq(s.spaceMembers.userId, existing.id)));
    if (member) throw conflict("This person is already on the team. Change their role from the team list instead");
  }
  const [open] = await db
    .select({ id: s.spaceInvitations.id })
    .from(s.spaceInvitations)
    .where(and(eq(s.spaceInvitations.spaceId, ctx.id), sql`lower(${s.spaceInvitations.email}) = ${email}`, eq(s.spaceInvitations.status, "pending"), sql`${s.spaceInvitations.expiresAt} > ${now}`));
  if (open) throw conflict("This person already has an invitation waiting. Cancel it to send a new one");

  const token = randomBytes(32).toString("base64url");
  const [space] = await db.select({ name: s.spaceTranslations.name }).from(s.spaceTranslations).where(and(eq(s.spaceTranslations.spaceId, ctx.id), eq(s.spaceTranslations.locale, "en")));
  const locale = input.locale === "ar" ? "ar" : "en";
  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(s.spaceInvitations)
      .values({ spaceId: ctx.id, roleId: role.id, name: input.body.name, email, tokenHash: hash(token), invitedBy: input.user.id, locale, expiresAt: new Date(now.getTime() + INVITATION_DAYS * DAY) })
      .returning({ id: s.spaceInvitations.id, expiresAt: s.spaceInvitations.expiresAt, createdAt: s.spaceInvitations.createdAt });
    await writeAudit(tx, { actorId: input.user.id, action: "team.invited", entity: "space", entityId: ctx.id, data: { invitationId: row!.id, roleId: role.id } });
    return row!;
  });
  sendEmailInBackground(invitationEmail({ to: email, name: input.body.name, locale, url: `${env.BETTER_AUTH_URL}/${locale}/invite/${token}`, spaceName: space?.name ?? input.slug, roleName: role.name, invitedBy: input.user.name }));
  return { id: created.id, name: input.body.name, email, role: { id: role.id, name: role.name }, status: "pending" as const, createdAt: created.createdAt };
}

export async function cancelInvitation(input: { user: SessionUser; slug: string; id: string }) {
  const ctx = await teamAccess(input.user, input.slug);
  const [inv] = await db.select({ id: s.spaceInvitations.id, roleId: s.spaceInvitations.roleId }).from(s.spaceInvitations).where(and(eq(s.spaceInvitations.id, input.id), eq(s.spaceInvitations.spaceId, ctx.id), eq(s.spaceInvitations.status, "pending")));
  if (!inv) throw notFound("Invitation not found");
  await db.transaction(async (tx) => {
    await tx.update(s.spaceInvitations).set({ status: "cancelled" }).where(eq(s.spaceInvitations.id, inv.id));
    await writeAudit(tx, { actorId: input.user.id, action: "team.invitation_cancelled", entity: "space", entityId: ctx.id, data: { invitationId: inv.id } });
  });
  return { cancelled: true };
}

async function memberOf(ctx: Ctx, memberId: string, ex: typeof db | Tx = db) {
  const [m] = await ex
    .select({ id: s.spaceMembers.id, userId: s.spaceMembers.userId, roleId: s.spaceMembers.roleId, permissions: s.spaceRoles.permissions })
    .from(s.spaceMembers)
    .innerJoin(s.spaceRoles, eq(s.spaceRoles.id, s.spaceMembers.roleId))
    .where(and(eq(s.spaceMembers.id, memberId), eq(s.spaceMembers.spaceId, ctx.id)));
  if (!m) throw notFound("Member not found");
  return m;
}

/** Changes the role of a team member. Not your own, and not someone who holds more than you. */
export async function changeMemberRole(input: { user: SessionUser; slug: string; memberId: string; roleId: string }) {
  const ctx = await teamAccess(input.user, input.slug);
  const member = await memberOf(ctx, input.memberId);
  if (member.userId === input.user.id) throw conflict("You cannot change your own access");
  if (!holds(ctx.rights.permissions, member.permissions)) throw notFound("Member not found");
  const role = await assignableRole(ctx, input.roleId);
  await db.transaction(async (tx) => {
    await tx.update(s.spaceMembers).set({ roleId: role.id }).where(eq(s.spaceMembers.id, member.id));
    await writeAudit(tx, { actorId: input.user.id, action: "team.role_changed", entity: "space", entityId: ctx.id, data: { memberId: member.id, roleId: role.id } });
  });
  return { id: member.id, role: { id: role.id, name: role.name } };
}

export async function removeMember(input: { user: SessionUser; slug: string; memberId: string }) {
  const ctx = await teamAccess(input.user, input.slug);
  const member = await memberOf(ctx, input.memberId);
  if (member.userId === input.user.id) throw conflict("You cannot remove yourself");
  if (!holds(ctx.rights.permissions, member.permissions)) throw notFound("Member not found");
  await db.transaction(async (tx) => {
    await tx.delete(s.spaceMembers).where(eq(s.spaceMembers.id, member.id));
    await writeAudit(tx, { actorId: input.user.id, action: "team.removed", entity: "space", entityId: ctx.id, data: { userId: member.userId } });
  });
  return { removed: true };
}

export async function createRole(input: { user: SessionUser; slug: string; body: z.infer<typeof createRoleBody> }) {
  const ctx = await teamAccess(input.user, input.slug);
  if (!holds(ctx.rights.permissions, input.body.permissions)) throw invalid("You can only give permissions you hold yourself", { field: "permissions" });
  try {
    const [role] = await db.insert(s.spaceRoles).values({ spaceId: ctx.id, name: input.body.name, description: input.body.description, permissions: input.body.permissions }).returning();
    await writeAudit(db, { actorId: input.user.id, action: "team.role_created", entity: "space", entityId: ctx.id, data: { roleId: role!.id } });
    return { id: role!.id, name: role!.name, description: role!.description, permissions: cleanPermissions(role!.permissions), memberCount: 0 };
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("A role with that name already exists");
    throw error;
  }
}

async function editableRole(ctx: Ctx, userId: string, roleId: string, ex: typeof db | Tx = db) {
  const [role] = await ex.select().from(s.spaceRoles).where(and(eq(s.spaceRoles.id, roleId), eq(s.spaceRoles.spaceId, ctx.id)));
  if (!role) throw notFound("Role not found");
  // A role above your own access is out of reach, and so is the role you work under.
  if (!holds(ctx.rights.permissions, role.permissions)) throw notFound("Role not found");
  const [mine] = await ex.select({ id: s.spaceMembers.id }).from(s.spaceMembers).where(and(eq(s.spaceMembers.spaceId, ctx.id), eq(s.spaceMembers.userId, userId), eq(s.spaceMembers.roleId, role.id)));
  if (mine) throw conflict("You cannot change the role you work under");
  return role;
}

export async function updateRole(input: { user: SessionUser; slug: string; roleId: string; body: z.infer<typeof updateRoleBody> }) {
  const ctx = await teamAccess(input.user, input.slug);
  const role = await editableRole(ctx, input.user.id, input.roleId);
  if (input.body.permissions && !holds(ctx.rights.permissions, input.body.permissions)) throw invalid("You can only give permissions you hold yourself", { field: "permissions" });
  try {
    const [updated] = await db.update(s.spaceRoles).set(input.body).where(eq(s.spaceRoles.id, role.id)).returning();
    await writeAudit(db, { actorId: input.user.id, action: "team.role_updated", entity: "space", entityId: ctx.id, data: { roleId: role.id } });
    const [{ n }] = (await db.select({ n: count() }).from(s.spaceMembers).where(eq(s.spaceMembers.roleId, role.id))) as [{ n: number }];
    return { id: updated!.id, name: updated!.name, description: updated!.description, permissions: cleanPermissions(updated!.permissions), memberCount: n };
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("A role with that name already exists");
    throw error;
  }
}

export async function deleteRole(input: { user: SessionUser; slug: string; roleId: string }) {
  const ctx = await teamAccess(input.user, input.slug);
  const role = await editableRole(ctx, input.user.id, input.roleId);
  const [members] = await db.select({ n: count() }).from(s.spaceMembers).where(eq(s.spaceMembers.roleId, role.id));
  const [invites] = await db.select({ n: count() }).from(s.spaceInvitations).where(and(eq(s.spaceInvitations.roleId, role.id), eq(s.spaceInvitations.status, "pending")));
  if (members!.n > 0 || invites!.n > 0) throw conflict("People or invitations still use this role. Move them to another role first");
  await db.transaction(async (tx) => {
    // Old invitations only keep the role for history, so they go with it.
    await tx.delete(s.spaceInvitations).where(eq(s.spaceInvitations.roleId, role.id));
    await tx.delete(s.spaceRoles).where(eq(s.spaceRoles.id, role.id));
    await writeAudit(tx, { actorId: input.user.id, action: "team.role_deleted", entity: "space", entityId: ctx.id, data: { roleId: role.id } });
  });
  return { deleted: true };
}

// ---------- The invited person ----------

async function findInvitation(token: string) {
  const [row] = await db
    .select({
      id: s.spaceInvitations.id,
      spaceId: s.spaceInvitations.spaceId,
      roleId: s.spaceInvitations.roleId,
      name: s.spaceInvitations.name,
      email: s.spaceInvitations.email,
      status: s.spaceInvitations.status,
      expiresAt: s.spaceInvitations.expiresAt,
      locale: s.spaceInvitations.locale,
      slug: s.spaces.slug,
      roleName: s.spaceRoles.name,
      invitedByName: s.user.name,
      spaceStatus: s.spaces.status,
    })
    .from(s.spaceInvitations)
    .innerJoin(s.spaces, eq(s.spaces.id, s.spaceInvitations.spaceId))
    .innerJoin(s.spaceRoles, eq(s.spaceRoles.id, s.spaceInvitations.roleId))
    .innerJoin(s.user, eq(s.user.id, s.spaceInvitations.invitedBy))
    .where(eq(s.spaceInvitations.tokenHash, hash(token)));
  return row ?? null;
}

async function spaceNameOf(spaceId: string, fallback: string) {
  const [t] = await db.select({ name: s.spaceTranslations.name }).from(s.spaceTranslations).where(and(eq(s.spaceTranslations.spaceId, spaceId), eq(s.spaceTranslations.locale, "en")));
  return t?.name ?? fallback;
}

/** The invitation page: where, which role, who invited, and whether the person already has an account. */
export async function getInvitation(input: { token: string; now?: Date }) {
  const now = input.now ?? new Date();
  const inv = await findInvitation(input.token);
  if (!inv) throw notFound("Invitation not found");
  const [account] = await db.select({ id: s.user.id }).from(s.user).where(sql`lower(${s.user.email}) = ${inv.email}`);
  return {
    status: statusOf(inv, now),
    spaceName: await spaceNameOf(inv.spaceId, inv.slug),
    slug: inv.slug,
    roleName: inv.roleName,
    invitedByName: inv.invitedByName,
    email: inv.email,
    name: inv.name,
    hasAccount: Boolean(account),
  };
}

async function openInvitation(token: string, now: Date) {
  const inv = await findInvitation(token);
  if (!inv) throw notFound("Invitation not found");
  const status = statusOf(inv, now);
  if (status === "expired") throw conflict("This invitation has expired. Ask the owner to send a new one");
  if (status !== "pending") throw conflict("This invitation can no longer be used");
  return inv;
}

async function join(tx: Tx, inv: NonNullable<Awaited<ReturnType<typeof findInvitation>>>, userId: string) {
  // The invitation is used once: the update only succeeds while it is still pending.
  const used = await tx.update(s.spaceInvitations).set({ status: "accepted" }).where(and(eq(s.spaceInvitations.id, inv.id), eq(s.spaceInvitations.status, "pending"))).returning({ id: s.spaceInvitations.id });
  if (used.length === 0) throw conflict("This invitation can no longer be used");
  await tx.insert(s.spaceMembers).values({ spaceId: inv.spaceId, userId, roleId: inv.roleId }).onConflictDoUpdate({ target: [s.spaceMembers.spaceId, s.spaceMembers.userId], set: { roleId: inv.roleId } });
  await writeAudit(tx, { actorId: userId, action: "team.joined", entity: "space", entityId: inv.spaceId, data: { invitationId: inv.id } });
}

/** A signed-in person takes the place. It has to be the account the invitation was sent to. */
export async function acceptInvitation(input: { user: SessionUser; token: string; now?: Date }) {
  const inv = await openInvitation(input.token, input.now ?? new Date());
  if (input.user.email.toLowerCase() !== inv.email) throw conflict(`This invitation is for ${inv.email}. Sign in with that email`);
  const [owner] = await db.select({ ownerId: s.spaces.ownerId }).from(s.spaces).where(eq(s.spaces.id, inv.spaceId));
  if (owner?.ownerId === input.user.id) throw conflict("You own this space");
  await db.transaction((tx) => join(tx, inv, input.user.id));
  return { slug: inv.slug };
}

/** A new person makes an account from the invitation. The link proves the email, so it starts verified. */
export async function registerFromInvitation(input: { token: string; body: z.infer<typeof registerBody>; now?: Date }) {
  const inv = await openInvitation(input.token, input.now ?? new Date());
  const [existing] = await db.select({ id: s.user.id }).from(s.user).where(sql`lower(${s.user.email}) = ${inv.email}`);
  if (existing) throw conflict("There is already an account with this email. Sign in to accept the invitation");
  const userId = randomUUID();
  const password = await hashPassword(input.body.password);
  try {
    await db.transaction(async (tx) => {
      await tx.insert(s.user).values({ id: userId, name: input.body.name, email: inv.email, emailVerified: true, role: "member", locale: inv.locale });
      await tx.insert(s.account).values({ id: randomUUID(), userId, accountId: userId, providerId: "credential", password });
      await join(tx, inv, userId);
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("There is already an account with this email. Sign in to accept the invitation");
    throw error;
  }
  return { email: inv.email, slug: inv.slug };
}

/** The spaces where the person is on the team, with what they may do there. */
export async function workingSpaces(userId: string) {
  const rows = await db
    .select({ slug: s.spaces.slug, status: s.spaces.status, permissions: s.spaceRoles.permissions, roleName: s.spaceRoles.name })
    .from(s.spaceMembers)
    .innerJoin(s.spaces, eq(s.spaces.id, s.spaceMembers.spaceId))
    .innerJoin(s.spaceRoles, eq(s.spaceRoles.id, s.spaceMembers.roleId))
    .where(and(eq(s.spaceMembers.userId, userId), inArray(s.spaces.status, ["pending", "approved", "rejected"])));
  return rows;
}
