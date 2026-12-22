import { expect, test } from "@playwright/test";
import { makeOwner, removeUser, signIn } from "./helpers";

test("the welcome shows on the first sign-in only, even if the owner leaves it unfinished", async ({ page }) => {
  const owner = await makeOwner();
  try {
    await signIn(page, owner.email);
    await expect(page).toHaveURL(/\/en\/welcome/);
    // Leave without answering anything, then sign in again.
    await expect.poll(async () => (await (await page.request.get("/api/v1/me/onboarding")).json()).show, { timeout: 10_000 }).toBe(false);
    await page.context().clearCookies();
    await signIn(page, owner.email);
    await expect(page).not.toHaveURL(/welcome/);
    // The Help menu can still bring it back.
    await page.getByRole("button", { name: "Help" }).click();
    await page.getByRole("menuitem", { name: "Read the welcome again" }).click();
    await expect(page).toHaveURL(/\/en\/welcome/);
  } finally {
    await removeUser(owner.id);
  }
});
