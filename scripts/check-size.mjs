// Gzipped size budgets for each package's ESM bundle (dependencies are external).
import { existsSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const budgets = {
  core: 30,
  markdown: 6,
  tables: 12,
  media: 12,
  blocks: 12,
  ai: 8,
  collaboration: 6,
  comments: 5,
  export: 8,
  react: 4,
  vue: 3,
  svelte: 2,
}; // KB gzip

let failed = false;
const rows = [];
for (const [pkg, kb] of Object.entries(budgets)) {
  const file = `packages/${pkg}/dist/index.js`;
  if (!existsSync(file)) {
    rows.push({ pkg, size: "missing", budget: `${kb} KB`, ok: "✗" });
    failed = true;
    continue;
  }
  const size = gzipSync(readFileSync(file)).length / 1024;
  const ok = size <= kb;
  if (!ok) failed = true;
  rows.push({ pkg, size: `${size.toFixed(1)} KB`, budget: `${kb} KB`, ok: ok ? "✓" : "✗" });
}
console.table(rows);
if (failed) {
  console.error("Size budget exceeded (or bundle missing — run pnpm build).");
  process.exit(1);
}
