import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.tsx"],
  format: ["esm"],
  target: "es2022",
  sourcemap: true,
  clean: true,
  treeshake: true,
  dts: false,
});
