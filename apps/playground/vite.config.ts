import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const packages = fileURLToPath(new URL("../../packages/", import.meta.url));

export default defineConfig({
  resolve: {
    // Develop against sources for instant HMR across packages.
    alias: [
      { find: /^@nemotron\/([\w-]+)\/styles\.css$/, replacement: `${packages}$1/styles.css` },
      { find: /^@nemotron\/([\w-]+)$/, replacement: `${packages}$1/src/index.ts` },
    ],
  },
  build: { target: "es2022", sourcemap: true },
});
