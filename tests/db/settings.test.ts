import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { THEME_IDS, updateSettingsBody } from "@/features/settings/schema";
import { forgetSettings, getSiteSettings, setTheme } from "@/features/settings/service";
import { makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
  await db.execute(sql`delete from site_settings where key = 'theme'`);
  forgetSettings();
});
afterAll(async () => {
  await db.execute(sql`delete from site_settings where key = 'theme'`);
  await db.execute(sql`delete from audit_log where actor_id like ${`${f.tag}-%`}`);
  forgetSettings();
  await f.cleanup();
});

describe("site theme", () => {
  it("is the default look until an admin chooses, and the list is fixed", async () => {
    expect(THEME_IDS).toEqual(["ember", "olive", "ocean", "gold", "berry", "slate"]);
    expect(await getSiteSettings()).toEqual({ theme: "ember" });
  });

  it("only an admin can change it, and the next read sees the change", async () => {
    await expect(setTheme({ user: f.users.owner, theme: "ocean" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(setTheme({ user: f.users.member, theme: "ocean" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await getSiteSettings()).toEqual({ theme: "ember" });
    expect(await setTheme({ user: f.users.admin, theme: "ocean" })).toEqual({ theme: "ocean" });
    expect(await getSiteSettings()).toEqual({ theme: "ocean" });
    const [audit] = (await db.execute(sql`select data from audit_log where actor_id = ${f.users.admin.id} and action = 'settings.theme'`)).rows;
    expect(audit).toMatchObject({ data: { theme: "ocean" } });
  });

  it("survives the kept answer being dropped, and an unknown stored value falls back to the default", async () => {
    forgetSettings();
    expect(await getSiteSettings()).toEqual({ theme: "ocean" });
    await db.execute(sql`update site_settings set value = '"neon"'::jsonb where key = 'theme'`);
    forgetSettings();
    expect(await getSiteSettings()).toEqual({ theme: "ember" });
  });

  it("refuses an unknown theme, extra keys and an empty body", () => {
    expect(updateSettingsBody.safeParse({ theme: "neon" }).success).toBe(false);
    expect(updateSettingsBody.safeParse({ theme: "olive", extra: 1 }).success).toBe(false);
    expect(updateSettingsBody.safeParse({}).success).toBe(false);
    for (const id of THEME_IDS) expect(updateSettingsBody.safeParse({ theme: id }).success).toBe(true);
  });
});
