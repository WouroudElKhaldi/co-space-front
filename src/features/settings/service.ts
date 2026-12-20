import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import type { SessionUser } from "@/lib/http";
import { DEFAULT_THEME, themeSchema, type SiteSettings, type ThemeId } from "./schema";

// Read on every page, so the answer is kept for a few seconds. A change made here shows at once on this server.
const KEEP_MS = 5000;
let cache: { at: number; value: SiteSettings } | null = null;

/** The site's settings. Never throws: if anything goes wrong the default look is used. */
export async function getSiteSettings(now = Date.now()): Promise<SiteSettings> {
  if (cache && now - cache.at < KEEP_MS) return cache.value;
  try {
    const [row] = await db.select({ value: s.siteSettings.value }).from(s.siteSettings).where(eq(s.siteSettings.key, "theme"));
    const parsed = themeSchema.safeParse(row?.value);
    const value: SiteSettings = { theme: parsed.success ? parsed.data : DEFAULT_THEME };
    cache = { at: now, value };
    return value;
  } catch {
    return { theme: DEFAULT_THEME };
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
  cache = null;
  return { theme: input.theme };
}

/** For tests: forget the kept answer. */
export const forgetSettings = () => {
  cache = null;
};
