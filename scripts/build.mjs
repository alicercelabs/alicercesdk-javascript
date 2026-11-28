// Builds dist/cjs (require) and dist/esm (import) from the same sources,
// each with its own .d.ts and a package.json that tells Node which module
// format the folder holds.
//
// This file ships in the package because `prepare` calls it, and npm can
// run `prepare` again inside node_modules for a git or tarball install.
// There src/ doesn't exist and dist/ is already built, so it does nothing.
import { execFileSync } from "node:child_process";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
if (!existsSync(join(root, "src", "index.ts"))) process.exit(0);

const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");

rmSync(join(root, "dist"), { recursive: true, force: true });

for (const [config, type] of [
  ["tsconfig.cjs.json", "commonjs"],
  ["tsconfig.esm.json", "module"],
]) {
  execFileSync(process.execPath, [tsc, "-p", join(root, config)], { stdio: "inherit" });
  const outDir = join(root, "dist", type === "module" ? "esm" : "cjs");
  writeFileSync(join(outDir, "package.json"), JSON.stringify({ type }) + "\n");
}
