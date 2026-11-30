import { expect, type Page, test } from "@playwright/test";
import { editorRoot, exportAs, openEmpty, paste } from "./helpers";

const shots = process.env.SHOTS_DIR;

/** Toolbar control by name, opening the "…" overflow drawer if it lives there. */
async function tool(page: Page, name: string, exact = true) {
  const btn = page.getByRole("button", { name, exact });
  if (!(await btn.isVisible())) await page.getByRole("button", { name: "More…" }).click();
  return btn;
}

test("numbered list style picker (1. a. α. i. A. I.) like TinyMCE", async ({ page }) => {
  await openEmpty(page);
  await page.keyboard.type("first");
  await (await tool(page, "Numbered list styles")).click();
  const picker = page.getByRole("menu", { name: "Numbered list styles" });
  await expect(picker.getByRole("menuitemradio")).toHaveCount(6);
  if (shots) await page.screenshot({ path: `${shots}/toolbar-list-styles.png` });
  await picker.getByRole("menuitemradio", { name: "Lower alpha" }).click();
  const ol = editorRoot(page).locator("ol");
  await expect(ol).toHaveCount(1);
  expect(await ol.evaluate((el) => getComputedStyle(el).listStyleType)).toBe("lower-alpha");
  // Selection was kept: typing continues in the list item.
  await page.keyboard.type(" item");
  await expect(editorRoot(page).locator("li")).toHaveText("first item");
});

test("bullet list split button: main toggles, arrow picks square", async ({ page }) => {
  await openEmpty(page);
  await page.keyboard.type("dot");
  await (await tool(page, "Bullet list")).click();
  await expect(editorRoot(page).locator("ul")).toHaveCount(1);
  await (await tool(page, "Bullet list styles")).click();
  await page.getByRole("menuitemradio", { name: "Square" }).click();
  expect(
    await editorRoot(page)
      .locator("ul")
      .evaluate((el) => getComputedStyle(el).listStyleType),
  ).toBe("square");
});

test("block format dropdown shows and changes the current block", async ({ page }) => {
  await openEmpty(page);
  await page.keyboard.type("Heading text");
  const blocks = page.locator(".ed-toolbar .ed-tb-select").first();
  await expect(blocks).toHaveAttribute("aria-label", "Blocks: Paragraph");
  await blocks.click();
  await page.getByRole("menuitemradio", { name: "Heading 2" }).click();
  await expect(editorRoot(page).locator("h2")).toHaveText("Heading text");
  await expect(blocks).toHaveAttribute("aria-label", "Blocks: Heading 2");
});

test("highlight color split button with palette", async ({ page }) => {
  await openEmpty(page);
  await page.keyboard.type("mark me");
  await page.keyboard.press("Shift+Home");
  await (await tool(page, "Background color options")).click();
  if (shots) await page.screenshot({ path: `${shots}/toolbar-palette.png` });
  await page.locator('.ed-swatch[aria-label="#fbeeb8"]').click();
  expect(await exportAs(page, "html")).toMatch(/background-color: (#fbeeb8|rgb\(251, 238, 184\))/);
});

test("narrow editor: overflow '…' drawer holds the remaining tools", async ({ page }) => {
  await page.setViewportSize({ width: 560, height: 800 });
  await openEmpty(page);
  const more = page.getByRole("button", { name: "More…" });
  await expect(more).toBeVisible();
  await expect(page.getByRole("button", { name: "Help" })).toBeHidden();
  await more.click();
  await expect(more).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Help" })).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/toolbar-overflow.png` });
  await page.getByRole("button", { name: "Help" }).click();
  await expect(page.getByRole("dialog", { name: "Help" })).toContainText("Keyboard shortcuts");
});

test("floating table toolbar appears in tables and edits structure", async ({ page }) => {
  await openEmpty(page);
  await paste(page, {
    "text/html": "<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>",
    "text/plain": "a\tb",
  });
  const toolbar = page.getByRole("toolbar", { name: "Table" });
  // Hidden while the caret is outside the table…
  await editorRoot(page).click({ position: { x: 600, y: 20 } });
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("after");
  await expect(toolbar).toBeHidden();
  // …shown as soon as it is inside.
  await editorRoot(page).getByText("a", { exact: true }).click();
  await expect(toolbar).toBeVisible();
  // Positioned just below the table.
  const tb = (await toolbar.boundingBox())!;
  const table = (await editorRoot(page).locator("table").boundingBox())!;
  expect(tb.y).toBeGreaterThan(table.y + table.height - 1);
  const editorBox = (await editorRoot(page).boundingBox())!;
  expect(tb.x).toBeGreaterThanOrEqual(editorBox.x);
  expect(Math.abs(tb.x - table.x)).toBeLessThan(2); // aligned with a narrow table
  if (shots) await page.screenshot({ path: `${shots}/table-toolbar.png` });

  await toolbar.getByRole("button", { name: "Insert row after" }).click();
  await expect(editorRoot(page).locator("tr")).toHaveCount(3);
  await toolbar.getByRole("button", { name: "Insert column after" }).click();
  await expect(editorRoot(page).locator("tr").first().locator("td, th")).toHaveCount(3);
  await toolbar.getByRole("button", { name: "Delete column" }).click();
  await expect(editorRoot(page).locator("tr").first().locator("td, th")).toHaveCount(2);
  await toolbar.getByRole("button", { name: "Table properties" }).click();
  await expect(page.getByRole("dialog", { name: "Table properties" })).toBeVisible();
  await page.keyboard.press("Escape");
  await toolbar.getByRole("button", { name: "Delete table" }).click();
  await expect(editorRoot(page).locator("table")).toHaveCount(0);
  await expect(toolbar).toBeHidden();
});

test("keyboard: Alt+F10 focuses the toolbar, Ctrl+F9 the table toolbar, Escape returns", async ({ page }) => {
  await openEmpty(page);
  await paste(page, { "text/html": "<table><tr><td>x</td></tr></table>", "text/plain": "x" });
  await editorRoot(page).getByText("x", { exact: true }).click();
  await page.keyboard.press("Alt+F10");
  await expect(page.getByRole("toolbar", { name: "Formatting" }).locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(editorRoot(page)).toBeFocused();
  await page.keyboard.press("Control+F9");
  await expect(page.getByRole("toolbar", { name: "Table" }).locator(":focus")).toHaveCount(1);
});
