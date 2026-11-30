import { expect, test } from "@playwright/test";
import { editorRoot, exportAs, openEmpty, paste } from "./helpers";

test("loads the sample document with all block types", async ({ page }) => {
  await page.goto("/");
  await expect(editorRoot(page).locator("h1")).toHaveText("Welcome to the editor");
  await expect(editorRoot(page).locator("table")).toBeVisible();
  await expect(editorRoot(page).locator("aside[data-callout='tip']")).toBeVisible();
});

test("typing and markdown shortcuts", async ({ page }) => {
  await openEmpty(page);
  await page.keyboard.type("## Section");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- item one");
  await expect(editorRoot(page).locator("h2")).toHaveText("Section");
  await expect(editorRoot(page).locator("li")).toHaveText("item one");
  expect(await exportAs(page, "markdown")).toContain("## Section");
});

test("slash menu: keyboard navigation inserts a block", async ({ page }) => {
  await openEmpty(page);
  await page.keyboard.type("/h3");
  const menu = page.getByRole("listbox", { name: "Insert block" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("option", { selected: true })).toContainText("Heading 3");
  await page.keyboard.press("Enter");
  await expect(menu).toBeHidden();
  await page.keyboard.type("Hello");
  await expect(editorRoot(page).locator("h3")).toHaveText("Hello");
});

test("slash menu: Escape dismisses and keeps the text", async ({ page }) => {
  await openEmpty(page);
  await page.keyboard.type("/tab");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox", { name: "Insert block" })).toBeHidden();
  expect(await exportAs(page, "text")).toBe("/tab");
});

test("toolbar bold reflects pressed state", async ({ page }) => {
  await openEmpty(page);
  await page.keyboard.type("bold me");
  await page.keyboard.press("Shift+Home");
  const bold = page.getByRole("button", { name: "Bold", exact: true });
  await bold.click();
  await expect(bold).toHaveAttribute("aria-pressed", "true");
  await expect(editorRoot(page).locator(".ed-bold")).toHaveText("bold me");
});

test("table formulas show computed results", async ({ page }) => {
  await page.goto("/");
  const results = editorRoot(page).locator("[data-formula-result]");
  await expect(results.first()).toHaveAttribute("data-formula-result", "4.5");
  await expect(results.last()).toHaveAttribute("data-formula-result", "14.5");
});

test("paste from a spreadsheet creates a table", async ({ page }) => {
  await openEmpty(page);
  await paste(page, {
    "text/html": "<table><tr><td>a</td><td>b</td></tr><tr><td>1</td><td>2</td></tr></table>",
    "text/plain": "a\tb\n1\t2",
  });
  await expect(editorRoot(page).locator("table td")).toHaveCount(4);
});

test("pasted HTML is sanitized", async ({ page }) => {
  await openEmpty(page);
  await paste(page, {
    "text/html": `<p>ok<img src=x onerror="window.__xss=1"><a href="javascript:window.__xss=1">x</a></p>`,
    "text/plain": "ok x",
  });
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  expect(await exportAs(page, "html")).not.toMatch(/onerror|javascript:/);
});

test("theme switching updates tokens", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Theme").selectOption("dark");
  await expect(page.locator(".ed-shell")).toHaveAttribute("data-ed-theme", "dark");
  const bg = await page.locator(".ed-shell").evaluate((el) => getComputedStyle(el).getPropertyValue("--ed-bg").trim());
  expect(bg).toBe("#0d1117");
});
