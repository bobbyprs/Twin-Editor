import { expect, type Page, test } from "@playwright/test";
import { editorRoot, exportAs, openEmpty, paste } from "./helpers";

/** Build a realistic signature in-page, with real (canvas) images so they load. */
async function signatureHtml(page: Page): Promise<string> {
  return page.evaluate(() => {
    const png = (w: number, h: number, color: string, label = "") => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d")!;
      g.fillStyle = color;
      g.beginPath();
      g.roundRect(0, 0, w, h, Math.min(w, h) / 5);
      g.fill();
      g.fillStyle = "#fff";
      g.font = `bold ${Math.round(h / 2)}px sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(label, w / 2, h / 2);
      return c.toDataURL("image/png");
    };
    const icon = (href: string, label: string) =>
      `<td style="padding-right: 6px;"><a href="${href}"><img src="${png(24, 24, "#e8283c", label)}" alt="${label}" width="24" height="24" style="display: block;"></a></td>`;
    return `
<table cellpadding="0" cellspacing="0" border="0" style="font-family: Arial, sans-serif; font-size: 14px; color: #000000;">
  <tbody><tr>
    <td valign="top" style="padding: 0 12px 0 0;">
      <p style="margin: 0;"><strong>John Doe</strong></p>
      <p style="margin: 0;"><strong>Sales &amp; Marketing Director</strong></p>
      <table cellpadding="0" cellspacing="0" border="0" style="margin: 6px 0;"><tbody><tr>
        ${icon("https://facebook.com/x", "f")}${icon("https://x.com/x", "X")}${icon("https://youtube.com/x", "▶")}${icon("https://linkedin.com/x", "in")}${icon("https://instagram.com/x", "◎")}
      </tr></tbody></table>
      <p style="margin: 0;"><strong>M:</strong> (800) 555-0299</p>
      <p style="margin: 0;"><strong>P:</strong> (800) 555-0199</p>
      <p style="margin: 0;"><strong>E:</strong> john.doe@my-company.com</p>
      <p style="margin: 0;"><strong>A:</strong> <font color="#555555">My Company, Street, City, Zip Code, Country</font></p>
      <p style="margin: 0;"><a href="https://www.my-company.com" style="color: #1a0dab; font-weight: bold;">www.my-company.com</a></p>
    </td>
    <td valign="top" bgcolor="#1b0b0b" width="140"><img src="${png(140, 210, "#c4162a", "SALE")}" alt="Sale banner" width="140" height="210"></td>
  </tr></tbody>
</table>`;
  });
}

test("pasted email signature keeps images, layout and styles", async ({ page }) => {
  await openEmpty(page);
  const html = await signatureHtml(page);
  await paste(page, { "text/html": html, "text/plain": "John Doe" });

  const root = editorRoot(page);
  const images = root.locator(".ed-inline-image img");
  await expect(images).toHaveCount(6);
  for (let i = 0; i < 6; i++)
    expect(await images.nth(i).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(root.locator("table.ed-table--layout")).toHaveCount(2);

  const firstCell = root.locator("td").first();
  expect(await firstCell.evaluate((td) => getComputedStyle(td).paddingRight)).toBe("12px");
  expect(await firstCell.evaluate((td) => getComputedStyle(td).borderTopStyle)).toBe("none");
  // Lines are tight (margin: 0), like the source.
  const p = root.locator("td p").first();
  expect(await p.evaluate((el) => getComputedStyle(el).marginBottom)).toBe("0px");
  // Banner keeps its size; icons are 24px.
  expect(await images.nth(5).evaluate((img) => img.getBoundingClientRect().width)).toBe(140);
  expect(await images.nth(0).evaluate((img) => img.getBoundingClientRect().width)).toBe(24);

  const out = await exportAs(page, "html");
  expect(out).toContain('border="0"');
  expect(out).not.toContain("ed-table--layout");

  const shots = process.env.SHOTS_DIR;
  if (shots) {
    await page.locator(".ed-shell").screenshot({ path: `${shots}/signature-editor.png` });
    await page.evaluate((h) => {
      const div = document.createElement("div");
      div.id = "source-render";
      div.style.cssText = "background:#fff;padding:16px;display:inline-block";
      div.innerHTML = h;
      document.body.prepend(div);
    }, html);
    await page.locator("#source-render").screenshot({ path: `${shots}/signature-source.png` });
  }
});

test("inline images can be resized with handles and the keyboard", async ({ page }) => {
  await openEmpty(page);
  await paste(page, { "text/html": await signatureHtml(page), "text/plain": "x" });
  const banner = editorRoot(page).locator(".ed-inline-image img").nth(5);
  await banner.click();

  const handle = page.locator(".ed-img-resizer__handle--se");
  await expect(handle).toBeVisible();
  await expect(page.locator(".ed-img-resizer__size")).toHaveText("140 × 210");

  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 40, box.y + box.height / 2 - 10, { steps: 6 });
  await page.mouse.up();

  await expect.poll(() => banner.evaluate((img) => Math.round(img.getBoundingClientRect().width))).toBe(100);
  expect(await banner.evaluate((img) => Math.round(img.getBoundingClientRect().height))).toBe(150); // ratio kept
  expect(await exportAs(page, "html")).toContain('width="100" height="150"');

  const shots = process.env.SHOTS_DIR;
  if (shots) await page.locator(".ed-shell").screenshot({ path: `${shots}/signature-resize.png` });

  // Keyboard: focus a handle, ArrowRight grows by 10px keeping the ratio.
  await handle.focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() =>
      editorRoot(page)
        .locator(".ed-inline-image img")
        .nth(5)
        .evaluate((img) => Math.round(img.getBoundingClientRect().width)),
    )
    .toBe(110);
});
