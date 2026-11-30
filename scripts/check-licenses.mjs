// Fails if any production dependency uses a license outside the allowlist.
import { execSync } from "node:child_process";

const ALLOWED =
  /^(MIT|ISC|0BSD|BSD-2-Clause|BSD-3-Clause|Apache-2\.0|MPL-2\.0|BlueOak-1\.0\.0|CC0-1\.0|Unlicense|Python-2\.0|\(?(MIT|Apache-2\.0|MPL-2\.0)( OR (MIT|Apache-2\.0|MPL-2\.0|GPL-2\.0|LGPL-2\.1))*\)?)$/;
// Reviewed exceptions. Only reachable through the OPTIONAL `mermaid` peer of
// @nemotron/blocks, which apps opt into explicitly; never bundled by our packages.
const IGNORED = {
  elkjs: "EPL-2.0 OR GPL-3.0; transitive via optional peer mermaid",
  khroma: "MIT (missing license metadata); transitive via optional peer mermaid",
};
const json = JSON.parse(
  execSync('pnpm -r --filter "!@nemotron/playground" licenses list --prod --json', {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  }),
);
const bad = Object.entries(json)
  .map(([license, pkgs]) => [license, pkgs.filter((p) => !(p.name in IGNORED))])
  .filter(([license, pkgs]) => pkgs.length > 0 && !ALLOWED.test(license));
for (const [license, pkgs] of bad) console.error(`✗ ${license}: ${pkgs.map((p) => p.name).join(", ")}`);
console.log(`${Object.values(json).flat().length} production dependencies checked; ${bad.length} disallowed license(s).`);
process.exit(bad.length ? 1 : 0);
