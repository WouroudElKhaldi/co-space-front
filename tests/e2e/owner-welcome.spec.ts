import { expect, test } from "@playwright/test";
import { makeOwner, removeUser, signIn } from "./helpers";

let owner: { id: string; email: string };
test.beforeAll(async () => {
  owner = await makeOwner();
});
test.afterAll(async () => {
  await removeUser(owner.id);
});

test("a new owner is sent to the welcome, answers, takes the tour and skips it", async ({ page }) => {
  await signIn(page, owner.email);
  await expect(page).toHaveURL(/\/en\/welcome/);

  // Cards and questions, until the last screen.
  for (let i = 0; i < 40 && !(await page.getByRole("button", { name: "Show me around" }).isVisible()); i++) {
    const options = page.locator(".ask .opts button");
    if (await options.count()) await options.first().click();
    const number = page.locator(".ask input.wnum");
    if (await number.count()) await number.fill("12");
    await page.getByRole("button", { name: /^(Next|Skip)$/ }).click();
  }
  await page.getByRole("button", { name: "Show me around" }).click();

  // The tour starts on the studio and the owner can step through and skip it.
  await expect(page).toHaveURL(/\/en\/studio/);
  const card = page.locator(".tourcard");
  await expect(card).toBeVisible();
  await expect(card).toContainText("Step 1 of");
  for (let i = 0; i < 3; i++) {
    await card.getByRole("button", { name: "Next", exact: true }).click();
    await expect(card).toContainText(`Step ${i + 2} of`);
  }
  await card.getByRole("button", { name: "Back", exact: true }).click();
  await expect(card).toContainText("Step 3 of");
  await page.getByRole("button", { name: "Skip the tour" }).click();
  await expect(card).toBeHidden();

  // What the server kept.
  // Give any last request of the tour time to land, then read what the server kept.
  await expect.poll(async () => (await (await page.request.get("/api/v1/me/onboarding")).json()).tour.status, { timeout: 8000 }).toBe("skipped");
  const saved = await (await page.request.get("/api/v1/me/onboarding")).json();
  expect(saved).toMatchObject({ done: true, show: false });
  expect(saved.answers.experience).toBeTruthy();
  expect(saved.answers.seats).toBe(12);

  // Signing in again goes straight to the dashboard.
  await page.context().clearCookies();
  await signIn(page, owner.email);
  await expect(page).not.toHaveURL(/welcome/);
  await expect(page.getByRole("button", { name: "Help" })).toBeVisible();
});
