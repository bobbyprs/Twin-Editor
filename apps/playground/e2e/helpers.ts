import { expect, type Page } from "@playwright/test";

type Win = {
  editor: { import(c: string, f: string): void; export(f: string): string; metrics(): { commands: { p95: number } } };
};

export const editorRoot = (page: Page) => page.locator(".ed-root");

export async function openEmpty(page: Page, query = "") {
  await page.goto(`/${query}`);
  await expect(editorRoot(page)).toBeVisible();
  await page.evaluate(() => (window as unknown as Win).editor.import("", "text"));
  await editorRoot(page).click();
}

export const exportAs = (page: Page, format: string) => page.evaluate((f) => (window as unknown as Win).editor.export(f), format);

export async function paste(page: Page, data: Record<string, string>) {
  await page.evaluate((entries) => {
    const dt = new DataTransfer();
    for (const [type, value] of Object.entries(entries)) dt.setData(type, value);
    document
      .querySelector(".ed-root")!
      .dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, data);
}

export type { Win };
