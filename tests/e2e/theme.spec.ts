import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("an admin picks a theme and a signed-out visitor sees it", async ({ page, browser }) => {
  await signIn(page, "admin@cospace.test");
  await page.goto("/en/admin/settings");
  try {
    await page.getByRole("button", { name: /Ocean breeze/ }).click();
    await page.getByRole("button", { name: "Save for everyone" }).click();
    await expect(page.getByText("Saved. Everyone sees this theme now.")).toBeVisible();

    const visitor = await browser.newContext();
    const tab = await visitor.newPage();
    await tab.goto("/en");
    // The page keeps the setting for a few seconds (in dev the page and the API are separate bundles), so reload until it shows.
    await expect
      .poll(async () => (await tab.reload(), await tab.locator("html").getAttribute("data-palette")), { timeout: 20_000, intervals: [500, 1000, 2000] })
      .toBe("ocean");
    await visitor.close();
  } finally {
    // Put the site back to its normal colours.
    await page.request.patch("/api/v1/admin/settings", { data: { theme: "ember" }, headers: { origin: "http://localhost:3195" } });
  }
  const after = await (await page.request.get("/api/v1/settings")).json();
  expect(after).toEqual({ theme: "ember" });
});
