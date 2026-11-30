import { expect, test } from "@playwright/test";

test("multi-tab collaboration via BroadcastChannel (no server)", async ({ context }) => {
  const a = await context.newPage();
  await a.goto("/?collab=1");
  await expect(a.locator(".ed-root h1")).toBeVisible();
  const b = await context.newPage();
  await b.goto("/?collab=1");
  await expect(b.locator(".ed-root h1")).toHaveText("Welcome to the editor");

  await a.locator(".ed-root h1").click();
  await a.keyboard.press("End");
  await a.keyboard.type(" (edited in tab A)");
  await expect(b.locator(".ed-root h1")).toHaveText("Welcome to the editor (edited in tab A)");
  await expect(b.locator("#presence")).toContainText("2 online");
});
