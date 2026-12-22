import type { ThemeId } from "@/features/settings/schema";

/** The colours an email needs. Mail apps cannot read our CSS, so the light values of tokens.css and themes.css are repeated here; a test keeps them equal. */
export type Look = Record<"bg" | "ink" | "muted" | "soft" | "line" | "hot" | "onHot" | "deep", string>;

export const LOOKS: Record<ThemeId, Look> = {
  ember: { bg: "#fffaf6", ink: "#2a0e19", muted: "#755c66", soft: "#f7ebe3", line: "#ecdcd2", hot: "#ff6a2b", onHot: "#2a0e19", deep: "#3b1020" },
  olive: { bg: "#fbf9f1", ink: "#23301f", muted: "#667060", soft: "#eef0e1", line: "#dfe3cf", hot: "#e08a1e", onHot: "#23301f", deep: "#2b3a26" },
  ocean: { bg: "#f6fafb", ink: "#0f2a3d", muted: "#56707f", soft: "#e4f0f3", line: "#d0e3e8", hot: "#2bb8b0", onHot: "#08222f", deep: "#0f3347" },
  gold: { bg: "#faf8f2", ink: "#1c1b2e", muted: "#6b6a7d", soft: "#f1eee3", line: "#e4dfce", hot: "#e3a82b", onHot: "#1c1b2e", deep: "#1d1c33" },
  berry: { bg: "#fff7f9", ink: "#3a0f2b", muted: "#86566f", soft: "#fbe8ee", line: "#f1d3de", hot: "#e2356f", onHot: "#fff", deep: "#4a1236" },
  slate: { bg: "#f7f8f7", ink: "#1d2528", muted: "#647074", soft: "#e9edeb", line: "#d9dfdc", hot: "#9bd02b", onHot: "#1d2528", deep: "#232d31" },
};
