import { expect, type Page, test } from "@playwright/test";
import { editorRoot, exportAs, openEmpty, paste } from "./helpers";

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function setup(page: Page) {
  await openEmpty(page);
  await paste(page, {
    "text/html": `<table border="0" cellpadding="0" cellspacing="0"><tr>
      <td><p style="margin:0">Name</p><a href="https://x.com/a"><img src="${PNG}" alt="icon" width="24" height="24"></a></td>
      <td><img src="${PNG}" alt="banner" width="140" height="210"></td>
    </tr></table>`,
    "text/plain": "Name",
  });
}

const menu = (page: Page) => page.getByRole("menu", { name: "Context menu" });

test("right-click in a table shows Link, Image, Cell/Row/Column submenus and table actions", async ({ page }) => {
  await setup(page);
  await editorRoot(page).getByText("Name").click({ button: "right" });
  const m = menu(page);
  await expect(m).toBeVisible();
  const labels = await m.locator(":scope > [role=menuitem] .ed-menu__label").allTextContents();
  expect(labels).toEqual(["Link…", "Image…", "Cell", "Row", "Column", "Table properties…", "Delete table"]);

  await m.getByRole("menuitem", { name: /^Cell/ }).hover();
  const cell = page.getByRole("menu", { name: "Cell" });
  await expect(cell.getByRole("menuitem", { name: "Cell properties…" })).toBeVisible();
  await expect(cell.getByRole("menuitem", { name: "Merge cells" })).toHaveAttribute("aria-disabled", "true");

  await m.getByRole("menuitem", { name: /^Row/ }).hover();
  await expect(page.getByRole("menu", { name: "Row" }).getByRole("menuitem", { name: /Insert row after/ })).toBeVisible();

  const shots = process.env.SHOTS_DIR;
  if (shots) await page.screenshot({ path: `${shots}/context-menu.png` });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(m).toBeHidden();
});

test("Row ▸ Insert row after works from the menu", async ({ page }) => {
  await setup(page);
  await editorRoot(page).getByText("Name").click({ button: "right" });
  await menu(page).getByRole("menuitem", { name: /^Row/ }).hover();
  await page
    .getByRole("menu", { name: "Row" })
    .getByRole("menuitem", { name: /Insert row after/ })
    .click();
  await expect(editorRoot(page).locator("table").first().locator(":scope > tbody > tr, :scope > tr")).toHaveCount(2);
});

test("Table properties: border, padding and width apply and export", async ({ page }) => {
  await setup(page);
  await editorRoot(page).getByText("Name").click({ button: "right" });
  await menu(page).getByRole("menuitem", { name: "Table properties…" }).click();
  const dialog = page.getByRole("dialog", { name: "Table properties" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Width", { exact: true }).fill("500");
  await dialog.getByLabel("Cell padding (px)").fill("8");
  await dialog.getByLabel("Border width (px)").fill("1");
  await dialog.getByLabel("Border color", { exact: true }).fill("#cccccc");
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/table-properties.png` });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  const td = editorRoot(page).locator("td").first();
  expect(await td.evaluate((el) => getComputedStyle(el).paddingTop)).toBe("8px");
  expect(await td.evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe("solid");
  await expect(editorRoot(page).locator("table").first()).not.toHaveClass(/ed-table--layout/);
  const html = await exportAs(page, "html");
  expect(html).toContain("width: 500px");
  expect(html).toMatch(/border: 1px solid (#cccccc|rgb\(204, 204, 204\))/);
});

test("Cell properties: background and vertical alignment", async ({ page }) => {
  await setup(page);
  await editorRoot(page).getByText("Name").click({ button: "right" });
  await menu(page).getByRole("menuitem", { name: /^Cell/ }).hover();
  await page.getByRole("menu", { name: "Cell" }).getByRole("menuitem", { name: "Cell properties…" }).click();
  const dialog = page.getByRole("dialog", { name: "Cell properties" });
  await dialog.getByLabel("Background", { exact: true }).fill("#ffeeaa");
  await dialog.getByLabel("Vertical align").selectOption("top");
  await dialog.getByRole("button", { name: "Save" }).click();
  const td = editorRoot(page).locator("td").first();
  expect(await td.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 238, 170)");
  expect(await td.evaluate((el) => getComputedStyle(el).verticalAlign)).toBe("top");
});

test("right-click an image → Image… edits size (proportions locked) and alt text", async ({ page }) => {
  await setup(page);
  const banner = editorRoot(page).locator('img[alt="banner"]');
  await banner.click({ button: "right" });
  await expect(page.locator(".ed-img-resizer")).toBeVisible(); // right-click selects, like TinyMCE
  await menu(page).getByRole("menuitem", { name: "Image…" }).click();
  const dialog = page.getByRole("dialog", { name: "Image properties" });
  await expect(dialog.getByLabel("Width (px)")).toHaveValue("140");
  await dialog.getByLabel("Width (px)").fill("70");
  await expect(dialog.getByLabel("Height (px)")).toHaveValue("105");
  await dialog.getByLabel("Alternative description").fill("Holiday sale");
  await dialog.getByRole("button", { name: "Update" }).click();
  const img = editorRoot(page).locator('img[alt="Holiday sale"]');
  await expect(img).toHaveAttribute("width", "70");
  await expect(img).toHaveAttribute("height", "105");
});

test("right-click a linked icon → Open/Remove link appear; Link… edits the URL", async ({ page }) => {
  await setup(page);
  await editorRoot(page).locator('img[alt="icon"]').click({ button: "right" });
  const m = menu(page);
  await expect(m.getByRole("menuitem", { name: "Remove link" })).toBeVisible();
  await m.getByRole("menuitem", { name: /^Link…/ }).click();
  const dialog = page.getByRole("dialog", { name: "Edit link" });
  await expect(dialog.getByLabel("URL")).toHaveValue("https://x.com/a");
  await dialog.getByLabel("URL").fill("javascript:alert(1)");
  await dialog.getByRole("button", { name: "Update" }).click();
  await expect(dialog.getByRole("alert")).toContainText("valid");
  await dialog.getByLabel("URL").fill("https://example.com/me");
  await dialog.getByLabel("Open in new tab").check();
  await dialog.getByRole("button", { name: "Update" }).click();
  await expect(editorRoot(page).locator('a[href="https://example.com/me"]')).toHaveAttribute("target", "_blank");
});

test("keyboard: Shift+F10 opens the menu, arrows navigate, Escape closes", async ({ page }) => {
  await setup(page);
  await editorRoot(page).getByText("Name").click();
  await page.keyboard.press("Shift+F10");
  const m = menu(page);
  await expect(m).toBeVisible();
  await expect(m.getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(m.getByRole("menuitem", { name: /^Cell/ })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("menu", { name: "Cell" }).getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("menu", { name: "Cell" })).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(m).toBeHidden();
});

test("Ctrl+right-click keeps the browser's native menu", async ({ page }) => {
  await setup(page);
  await editorRoot(page)
    .getByText("Name")
    .click({ button: "right", modifiers: ["Control"] });
  await expect(menu(page)).toBeHidden();
});
