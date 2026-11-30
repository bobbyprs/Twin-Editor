import { expect, type Page, test } from "@playwright/test";
import { editorRoot, type Win } from "./helpers";

const LINE = "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore.";

/** Keystroke → next frame latency, measured in-page (includes the frame wait). */
async function keystrokeLatency(page: Page): Promise<{ p50: number; p95: number }> {
  return page.evaluate(async () => {
    const times: number[] = [];
    for (let i = 0; i < 20; i++) {
      const t0 = performance.now();
      document.execCommand("insertText", false, "x");
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    return { p50: times[10]!, p95: times[19]! };
  });
}

test("1M-character document: editor overhead over a plain contenteditable stays small", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/");
  await expect(editorRoot(page)).toBeVisible();

  const importMs = await page.evaluate((line) => {
    const text = Array.from({ length: 10_000 }, () => line).join("\n");
    const t0 = performance.now();
    (window as unknown as Win).editor.import(text, "text");
    return performance.now() - t0;
  }, LINE);
  await editorRoot(page).locator("p").first().click();
  const editor = await keystrokeLatency(page);
  for (let i = 0; i < 10; i++) await page.keyboard.press("Control+Shift+x");
  const commandP95 = await page.evaluate(() => (window as unknown as Win).editor.metrics().commands.p95);

  // Same DOM size with no editor at all: the browser's own floor on this machine.
  await page.setContent(`<div contenteditable id="r">${Array.from({ length: 10_000 }, () => `<p>${LINE}</p>`).join("")}</div>`);
  await page.locator("#r p").first().click();
  const baseline = await keystrokeLatency(page);

  const overhead = editor.p50 - baseline.p50;
  console.log(
    `import 1M chars ${importMs.toFixed(0)} ms · keystroke p50/p95 editor ${editor.p50.toFixed(1)}/${editor.p95.toFixed(1)} ms` +
      ` vs baseline ${baseline.p50.toFixed(1)}/${baseline.p95.toFixed(1)} ms · overhead ${overhead.toFixed(1)} ms · command p95 ${commandP95.toFixed(2)} ms`,
  );
  expect(importMs).toBeLessThan(5_000);
  expect(commandP95).toBeLessThan(50);
  expect(overhead).toBeLessThan(16); // editor work per keystroke must fit in a frame
});
