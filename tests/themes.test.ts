import { describe, expect, it } from "vitest";
import { THEMES } from "../src/content/themes";
import { THEME_IDS } from "../src/features/settings/schema";

describe("themes", () => {
  it("the picker and the API know the same themes in the same order", () => {
    expect(THEMES.map((t) => t.id)).toEqual([...THEME_IDS]);
  });
});
