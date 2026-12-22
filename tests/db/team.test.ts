import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { user as userTable } from "@/db/schema";
import { getMe } from "@/features/account/service";
import { mySpaces } from "@/features/listing/service";
import { listClosures, listSpaceBookings } from "@/features/studio/service";
import { createRole, acceptInvitation, cancelInvitation, changeMemberRole, deleteRole, getInvitation, getTeam, inviteMember, registerFromInvitation, removeMember, updateRole } from "@/features/team/service";
import { createRoleBody, inviteBody, registerBody } from "@/features/team/schema";
import { outbox } from "@/lib/email";
import { createBooking, decideBooking } from "@/features/bookings/service";
import { at, dayFromNow, makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
const newEmail = () => `${f.tag}-new@fixture.test`;
beforeAll(async () => {
  f = await makeFixture();
});
afterAll(async () => {
  await db.delete(userTable).where(eq(userTable.email, newEmail()));
  await f.cleanup();
});

const tokenFrom = (email: string) => outbox.filter((m) => m.to === email).at(-1)!.text.match(/\/invite\/([\w-]+)/)![1]!;
const invite = (user = f.users.owner, email = f.users.otherMember.email, roleId = "") => inviteMember({ user, slug: f.slug, body: inviteBody.parse({ name: "Helper", email, roleId }) });

describe("team", () => {
  let reception = "";
  let manager = "";

  it("every space has the two ready roles, and only the team sees them", async () => {
    const team = await getTeam({ user: f.users.owner, slug: f.slug });
    expect(team.roles.map((r) => r.name).sort()).toEqual(["Manager", "Reception"]);
    expect(team.me).toMatchObject({ isOwner: true });
    expect(team.members).toEqual([expect.objectContaining({ isOwner: true, isMe: true, role: { id: "owner", name: "Owner" } })]);
    reception = team.roles.find((r) => r.name === "Reception")!.id;
    manager = team.roles.find((r) => r.name === "Manager")!.id;
    await expect(getTeam({ user: f.users.member, slug: f.slug })).rejects.toMatchObject({ status: 404 });
    await expect(getTeam({ user: f.users.otherOwner, slug: f.slug })).rejects.toMatchObject({ status: 404 });
  });

  it("an invited person with an account joins with exactly that role", async () => {
    const guest = f.users.otherMember;
    outbox.length = 0;
    const made = await invite(f.users.owner, guest.email, reception);
    expect(made.status).toBe("pending");
    await expect(invite(f.users.owner, guest.email, reception)).rejects.toMatchObject({ status: 409 });
    const token = tokenFrom(guest.email);
    expect(await getInvitation({ token })).toMatchObject({ status: "pending", hasAccount: true, roleName: "Reception", email: guest.email });
    // The wrong account cannot take it.
    await expect(acceptInvitation({ user: f.users.member, token })).rejects.toMatchObject({ status: 409 });
    expect(await acceptInvitation({ user: guest, token })).toEqual({ slug: f.slug });
    await expect(acceptInvitation({ user: guest, token })).rejects.toMatchObject({ status: 409 });
    expect((await getMe(guest)).hasStudio).toBe(true);
    expect((await mySpaces(guest)).items.find((s) => s.slug === f.slug)?.access).toMatchObject({ isOwner: false, permissions: ["bookings.view", "bookings.manage"] });

    // Reception sees bookings, but cannot close dates, see the team's invitations or change anything.
    const day = new Date().toISOString().slice(0, 10);
    await expect(listSpaceBookings({ user: guest, slug: f.slug, query: { date: day } })).resolves.toBeTruthy();
    await expect(listClosures({ user: guest, slug: f.slug, query: {} })).resolves.toBeTruthy();
    await expect(invite(guest, "x@fixture.test", reception)).rejects.toMatchObject({ status: 404 });
    const seen = await getTeam({ user: guest, slug: f.slug });
    expect(seen.invitations).toEqual([]);
    expect(seen.members.map((m) => m.role.name)).toEqual(["Owner", "Reception"]);
  });

  it("a new person makes an account from the link", async () => {
    outbox.length = 0;
    await invite(f.users.owner, newEmail(), manager);
    const token = tokenFrom(newEmail());
    expect(await getInvitation({ token })).toMatchObject({ hasAccount: false, roleName: "Manager" });
    expect(registerBody.safeParse({ name: "New Person", password: "short" }).success).toBe(false);
    const done = await registerFromInvitation({ token, body: { name: "New Person", password: "correct-horse-battery" } });
    expect(done).toEqual({ email: newEmail(), slug: f.slug });
    const [row] = await db.select({ id: userTable.id, verified: userTable.emailVerified }).from(userTable).where(eq(userTable.email, newEmail()));
    expect(row!.verified).toBe(true);
    await expect(registerFromInvitation({ token, body: { name: "Again", password: "correct-horse-battery" } })).rejects.toMatchObject({ status: 409 });
    const team = await getTeam({ user: f.users.owner, slug: f.slug });
    expect(team.members).toHaveLength(3);
    expect(team.invitations.every((i) => i.status === "accepted")).toBe(true);
  });

  it("nobody hands out what they do not hold, or changes their own access", async () => {
    const lead = await createRole({ user: f.users.owner, slug: f.slug, body: createRoleBody.parse({ name: "Lead", permissions: ["bookings.view", "team.manage"] }) });
    const guest = f.users.otherMember;
    const team = await getTeam({ user: f.users.owner, slug: f.slug });
    const guestMember = team.members.find((m) => m.email === guest.email)!;
    await changeMemberRole({ user: f.users.owner, slug: f.slug, memberId: guestMember.id, roleId: lead.id });
    // The lead may manage the team but not give out plan.manage, or the Manager role that holds it.
    await expect(createRole({ user: guest, slug: f.slug, body: createRoleBody.parse({ name: "Planner", permissions: ["plan.manage"] }) })).rejects.toMatchObject({ status: 400 });
    await expect(invite(guest, "someone@fixture.test", manager)).rejects.toMatchObject({ status: 404 });
    await expect(changeMemberRole({ user: guest, slug: f.slug, memberId: guestMember.id, roleId: reception })).rejects.toMatchObject({ status: 409 });
    await expect(updateRole({ user: guest, slug: f.slug, roleId: lead.id, body: { permissions: ["bookings.view"] } })).rejects.toMatchObject({ status: 409 });
    const newbie = team.members.find((m) => m.email === newEmail())!;
    // The newcomer (Manager) holds more than the lead does in some ways: out of reach.
    await expect(removeMember({ user: guest, slug: f.slug, memberId: newbie.id })).rejects.toMatchObject({ status: 404 });
    await expect(createRole({ user: f.users.owner, slug: f.slug, body: createRoleBody.parse({ name: "lead", permissions: [] }) })).rejects.toMatchObject({ status: 409 });
    expect(createRoleBody.safeParse({ name: "Bad", permissions: ["everything"] }).success).toBe(false);
    // A role in use cannot be deleted.
    await expect(deleteRole({ user: f.users.owner, slug: f.slug, roleId: lead.id })).rejects.toMatchObject({ status: 409 });
    await changeMemberRole({ user: f.users.owner, slug: f.slug, memberId: guestMember.id, roleId: reception });
    await deleteRole({ user: f.users.owner, slug: f.slug, roleId: lead.id });
  });

  it("reception answers requests; someone without access cannot", async () => {
    const guest = f.users.otherMember;
    const day = dayFromNow(20);
    const request = await createBooking({ user: f.users.member, body: { spaceSlug: f.slug, roomId: f.hall.id, startsAt: at(day, 9), endsAt: at(day, 10), seats: 1, unit: "hour" } });
    await expect(decideBooking({ user: f.users.otherOwner, id: request.id, action: "confirm" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await decideBooking({ user: guest, id: request.id, action: "confirm" })).status).toBe("confirmed");
    const [staffNote] = (await db.execute(sql`select count(*)::int as n from notifications where user_id = ${guest.id} and type = 'booking.requested'`)).rows as { n: number }[];
    expect(staffNote!.n).toBe(1);
  });

  it("a removed employee loses access at once; a cancelled or expired invitation does not work", async () => {
    const guest = f.users.otherMember;
    const team = await getTeam({ user: f.users.owner, slug: f.slug });
    await removeMember({ user: f.users.owner, slug: f.slug, memberId: team.members.find((m) => m.email === guest.email)!.id });
    await expect(listSpaceBookings({ user: guest, slug: f.slug, query: { date: "2030-01-01" } })).rejects.toMatchObject({ status: 404 });
    expect((await mySpaces(guest)).items.find((s) => s.slug === f.slug)).toBeUndefined();

    outbox.length = 0;
    const made = await invite(f.users.owner, guest.email, reception);
    const token = tokenFrom(guest.email);
    await cancelInvitation({ user: f.users.owner, slug: f.slug, id: made.id });
    await expect(acceptInvitation({ user: guest, token })).rejects.toMatchObject({ status: 409 });
    expect((await getInvitation({ token })).status).toBe("cancelled");
    await expect(getInvitation({ token: "nope" })).rejects.toMatchObject({ status: 404 });

    await invite(f.users.owner, guest.email, reception);
    const late = tokenFrom(guest.email);
    expect((await getInvitation({ token: late, now: new Date(Date.now() + 8 * 24 * 3600 * 1000) })).status).toBe("expired");
    await expect(acceptInvitation({ user: guest, token: late, now: new Date(Date.now() + 8 * 24 * 3600 * 1000) })).rejects.toMatchObject({ status: 409 });
  });
});
