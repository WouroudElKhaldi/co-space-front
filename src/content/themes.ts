/** The colour themes an admin can choose for the whole site. The colours themselves live in src/styles/themes.css. */
export const THEMES = [
  { id: "ember", en: "Ember", ar: "جمر", swatch: ["#fffaf6", "#2a0e19", "#ff6a2b", "#3b1020", "#f7ebe3"] },
  { id: "olive", en: "Olive grove", ar: "بستان الزيتون", swatch: ["#fbf9f1", "#23301f", "#e08a1e", "#2b3a26", "#eef0e1"] },
  { id: "ocean", en: "Ocean breeze", ar: "نسيم البحر", swatch: ["#f6fafb", "#0f2a3d", "#2bb8b0", "#0f3347", "#e4f0f3"] },
  { id: "gold", en: "Midnight gold", ar: "ذهب منتصف الليل", swatch: ["#faf8f2", "#1c1b2e", "#e3a82b", "#1d1c33", "#f1eee3"] },
  { id: "berry", en: "Berry blush", ar: "توت وردي", swatch: ["#fff7f9", "#3a0f2b", "#e2356f", "#4a1236", "#fbe8ee"] },
  { id: "slate", en: "Slate and lime", ar: "رمادي وليموني", swatch: ["#f7f8f7", "#1d2528", "#9bd02b", "#232d31", "#e9edeb"] },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];
export const isThemeId = (v: unknown): v is ThemeId => THEMES.some((t) => t.id === v);
