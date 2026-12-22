import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getMe } from "@/features/account/service";
import { getOnboarding, patchOnboarding, patchOnboardingBody, tourAction, tourBody } from "@/features/onboarding/service";
import { makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
});
afterAll(async () => {
  await f.cleanup();
});

describe("owner welcome and tour", () => {
  it("starts empty for someone with no row, and only owner-like people are shown the welcome", async () => {
    expect(await getOnboarding(f.users.owner)).toEqual({ isOwner: true, show: true, done: false, answers: {}, tour: { status: "new", step: null, completedSections: [] }, updatedAt: null });
    // A plain member with no space is not an owner.
    expect(await getOnboarding(f.users.member)).toMatchObject({ isOwner: false, show: false });
    expect((await getMe(f.users.owner)).onboarding).toEqual({ show: true, done: false });
  });

  it("merges answers, checks them, and ends the welcome when it is done", async () => {
    await patchOnboarding({ user: f.users.owner, body: patchOnboardingBody.parse({ answers: { experience: "first-time", seats: 12 } }) });
    const after = await patchOnboarding({ user: f.users.owner, body: patchOnboardingBody.parse({ answers: { bookingStyle: "approval", goals: ["more-members"] } }) });
    expect(after.answers).toEqual({ experience: "first-time", seats: 12, bookingStyle: "approval", goals: ["more-members"] });
    expect(after.show).toBe(true);
    expect((await patchOnboarding({ user: f.users.owner, body: { done: true } })).show).toBe(false);
    expect((await getMe(f.users.owner)).onboarding).toEqual({ show: false, done: true });

    expect(patchOnboardingBody.safeParse({ answers: { role: "admin" } }).success).toBe(false);
    expect(patchOnboardingBody.safeParse({ answers: { seats: -1 } }).success).toBe(false);
    expect(patchOnboardingBody.safeParse({ answers: { notes: "x".repeat(501) } }).success).toBe(false);
    expect(patchOnboardingBody.safeParse({ answers: { goals: Array(13).fill("a") } }).success).toBe(false);
    expect(patchOnboardingBody.safeParse({ answers: { bookingStyle: "free" } }).success).toBe(false);
    expect(patchOnboardingBody.safeParse({}).success).toBe(false);
  });

  it("each person has their own row", async () => {
    expect((await getOnboarding(f.users.otherOwner)).answers).toEqual({});
    expect((await getOnboarding(f.users.owner)).answers).toMatchObject({ experience: "first-time" });
  });

  it("tracks the tour: start, step, sections, skip, finish and restart", async () => {
    const u = f.users.otherOwner;
    expect((await tourAction({ user: u, body: { action: "start" } })).tour).toMatchObject({ status: "running", step: 0 });
    expect((await tourAction({ user: u, body: { action: "step", step: 4 } })).tour.step).toBe(4);
    await tourAction({ user: u, body: { action: "section", section: "studio-list" } });
    expect((await tourAction({ user: u, body: { action: "section", section: "studio-list" } })).tour.completedSections).toEqual(["studio-list"]);
    const skipped = await tourAction({ user: u, body: { action: "skip" } });
    expect(skipped).toMatchObject({ show: false, tour: { status: "skipped", step: null } });
    // A step still on its way after the skip does not bring the tour back.
    expect(await tourAction({ user: u, body: { action: "step", step: 4 } })).toMatchObject({ tour: { status: "skipped", step: null } });
    expect((await tourAction({ user: u, body: { action: "restart" } })).tour).toEqual({ status: "new", step: null, completedSections: [] });
    const finished = await tourAction({ user: u, body: { action: "finish" } });
    expect(finished).toMatchObject({ done: true, show: false, tour: { status: "done" } });

    expect(tourBody.safeParse({ action: "step" }).success).toBe(false);
    expect(tourBody.safeParse({ action: "section" }).success).toBe(false);
    expect(tourBody.safeParse({ action: "step", step: 201 }).success).toBe(false);
    expect(tourBody.safeParse({ action: "dance" }).success).toBe(false);
  });
});
