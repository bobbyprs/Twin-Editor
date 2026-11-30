import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const packagesDir = fileURLToPath(new URL("./packages/", import.meta.url));

/** Resolve @editor/* to sources so tests never run against a stale dist. */
export default defineConfig({
  resolve: {
    alias: [{ find: /^@editor\/([\w-]+)$/, replacement: `${packagesDir}$1/src/index.ts` }],
  },
  test: { environment: "jsdom", setupFiles: [fileURLToPath(new URL("./vitest.setup.ts", import.meta.url))] },
});
