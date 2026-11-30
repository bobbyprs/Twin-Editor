import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { editorRoot } from "./helpers";

for (const theme of ["light", "dark", "high-contrast"]) {
  test(`no serious axe violations (${theme})`, async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Theme").selectOption(theme);
    await expect(editorRoot(page)).toBeVisible();
    await page.waitForTimeout(300);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });
}

test("toolbar supports roving tabindex keyboard navigation", async ({ page }) => {
  await page.goto("/");
  const toolbar = page.getByRole("toolbar", { name: "Formatting" });
  await expect(toolbar.locator('[tabindex="0"]')).toHaveCount(1);
  await toolbar.locator('[tabindex="0"]').focus();
  const before = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  await page.keyboard.press("ArrowRight");
  const after = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  expect(after).not.toBe(before);
  await expect(toolbar.locator('[tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press("ArrowLeft");
  expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe(before);
});

test("editor exposes textbox semantics and combobox state", async ({ page }) => {
  await page.goto("/");
  const box = page.getByRole("textbox", { name: "Document" });
  await expect(box).toHaveAttribute("aria-multiline", "true");
  await box.locator("h1").click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  await expect(box).toHaveAttribute("aria-expanded", "true");
  await expect(box).toHaveAttribute("aria-activedescendant", /ed-slash/);
});
