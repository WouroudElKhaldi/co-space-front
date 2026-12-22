import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import type { SessionUser } from "@/lib/http";
import { DEFAULT_THEME, themeSchema, type SiteSettings, type ThemeId } from "./schema";

// Always read fresh: public pages are kept ready (lib/refresh.ts), so an old answer here would stay on them.
// The last good answer is only used when the database cannot be reached.
let last: SiteSettings | null = null;

/** The site's settings. Never throws: if anything goes wrong the default look is used. */
export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    const [row] = await db.select({ value: s.siteSettings.value }).from(s.siteSettings).where(eq(s.siteSettings.key, "theme"));
    const parsed = themeSchema.safeParse(row?.value);
    const value: SiteSettings = { theme: parsed.success ? parsed.data : DEFAULT_THEME };
    last = value;
    return value;
  } catch {
    return last ?? { theme: DEFAULT_THEME };
  }
}

/** Admin only; anyone else gets the answer for a page that does not exist. */
export async function setTheme(input: { user: SessionUser; theme: ThemeId }): Promise<SiteSettings> {
  if (input.user.role !== "admin") throw notFound("Not found");
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .insert(s.siteSettings)
      .values({ key: "theme", value: input.theme, updatedAt: now, updatedBy: input.user.id })
      .onConflictDoUpdate({ target: s.siteSettings.key, set: { value: input.theme, updatedAt: now, updatedBy: input.user.id } });
    await writeAudit(tx, { actorId: input.user.id, action: "settings.theme", entity: "site_settings", entityId: "theme", data: { theme: input.theme } });
  });
  return { theme: input.theme };
}

/** For tests: forget the last answer. */
export const forgetSettings = () => {
  last = null;
};
