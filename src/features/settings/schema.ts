import { z } from "zod";

/** The colour themes the admin can choose from. "ember" is the default and the current look. */
export const THEME_IDS = ["ember", "olive", "ocean", "gold", "berry", "slate"] as const;
export type ThemeId = (typeof THEME_IDS)[number];
export const DEFAULT_THEME: ThemeId = "ember";

export const themeSchema = z.enum(THEME_IDS);
export const updateSettingsBody = z.object({ theme: themeSchema }).strict();
export type SiteSettings = { theme: ThemeId };
