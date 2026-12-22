import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bookingEmail } from "@/emails/booking";
import { LOOKS, type Look } from "@/emails/look";
import { verifyEmail } from "@/emails/templates";
import { THEME_IDS } from "@/features/settings/schema";

const css = readFileSync("src/styles/tokens.css", "utf8") + readFileSync("src/styles/themes.css", "utf8");
const names: Record<keyof Look, string> = { bg: "--bg", ink: "--ink", muted: "--muted", soft: "--soft", line: "--line", hot: "--hot", onHot: "--on-hot", deep: "--deep" };

describe("emails", () => {
  it.each(THEME_IDS)("use the same %s colours as the site", (id) => {
    const start = css.indexOf(id === "ember" ? ":root{" : `[data-palette=${id}]{`);
    const block = css.slice(start, css.indexOf("}", start));
    for (const [key, name] of Object.entries(names)) expect(block).toContain(`${name}:${LOOKS[id][key as keyof Look]}`);
  });

  it("wear the theme they are given", () => {
    const mail = verifyEmail({ to: "a@b.co", name: "Rana", url: "https://x.co/a?b=1&c=2" });
    expect(mail.html(LOOKS.ocean)).toContain(LOOKS.ocean.hot);
    expect(mail.html(LOOKS.ocean)).not.toContain(LOOKS.ember.hot);
    expect(mail.text).toContain("https://x.co/a?b=1&c=2");
  });

  it("never trust what people typed, and read right to left in Arabic", () => {
    const html = bookingEmail({ kind: "confirmed", to: "a@b.co", locale: "ar", spaceName: "<img src=x>", roomName: "A", when: "now", checkInCode: "AB12" }).html(LOOKS.ember);
    expect(html).not.toContain("<img src=x>");
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("AB12");
  });
});
