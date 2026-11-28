// Packs the SDK the way npm would publish it, installs the tarball into an
// empty project and uses it from ESM, CommonJS and TypeScript (node16
// resolution, both module formats), against a local HTTP server.
//
//   node scripts/pack-smoke.mjs [work-dir]
//
// work-dir defaults to a fresh folder under the OS temp dir.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.argv[2] ? resolve(process.argv[2]) : mkdtempSync(join(tmpdir(), "alicercelabs-pack-"));
mkdirSync(work, { recursive: true });
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

function run(cmd, args, cwd) {
  return execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
}

const packOutput = JSON.parse(run(npm, ["pack", "--json", "--pack-destination", work], root));
// npm <= 11 prints an array, npm 12 an object keyed by package name.
const packed = Array.isArray(packOutput) ? packOutput[0] : Object.values(packOutput)[0];
const files = packed.files.map((f) => f.path);
for (const required of [
  "dist/cjs/index.js",
  "dist/cjs/index.d.ts",
  "dist/cjs/package.json",
  "dist/esm/index.js",
  "dist/esm/index.d.ts",
  "dist/esm/package.json",
]) {
  if (!files.includes(required)) throw new Error(`tarball is missing ${required}`);
}
const stray = files.filter(
  (f) => f.startsWith("src/") || f.startsWith("test/") || f.startsWith("node_modules/") || (f.startsWith("scripts/") && f !== "scripts/build.mjs")
);
if (stray.length) throw new Error(`tarball should not ship: ${stray.join(", ")}`);
console.log(`packed ${packed.filename}: ${files.length} files`);

const app = join(work, "app");
mkdirSync(app, { recursive: true });
writeFileSync(join(app, "package.json"), JSON.stringify({ name: "smoke-app", version: "0.0.0", private: true }) + "\n");
run(npm, ["install", "--no-audit", "--no-fund", "--no-package-lock", join(work, packed.filename)], app);

const server = `
const http = require("node:http");
function start() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: true, data: { cep: "01310100", auth: req.headers.authorization, ua: req.headers["user-agent"] } }));
    });
    srv.listen(0, "127.0.0.1", () => resolve(srv));
  });
}
module.exports = { start };
`;
writeFileSync(join(app, "server.cjs"), server);

const checks = (client, ns) => `
  if (typeof ${client} !== "function") throw new Error("AlicerceLabs is not a constructor");
  if (${ns}.AlicerceLabs !== ${client}) throw new Error("named and default export differ");
  if (typeof ${ns}.VERSION !== "string") throw new Error("VERSION missing");
  for (const name of ["AlicerceLabsError", "ValidationError", "StorageQuotaError", "ServiceUnavailableError", "ConnectionError", "TimeoutError"]) {
    if (typeof ${ns}[name] !== "function") throw new Error(name + " missing");
  }
  const srv = await start();
  const c = new ${client}({ apiKey: "alk_smoke", apiBase: "http://127.0.0.1:" + srv.address().port });
  const r = await c.cep.get("01310100");
  srv.close();
  if (r.cep !== "01310100" || r.auth !== "Bearer alk_smoke") throw new Error("bad response " + JSON.stringify(r));
  if (!String(r.ua).startsWith("alicercelabs-js/" + ${ns}.VERSION)) throw new Error("bad user-agent " + r.ua);
  if (new ${client}("alk_str").apiKey !== "alk_str") throw new Error("string constructor");
`;

writeFileSync(
  join(app, "esm.mjs"),
  `import * as ns from "alicercelabs";
import AlicerceLabs from "alicercelabs";
import { createRequire } from "node:module";
const { start } = createRequire(import.meta.url)("./server.cjs");
${checks("AlicerceLabs", "ns")}
console.log("esm ok");
`
);
writeFileSync(
  join(app, "cjs.cjs"),
  `const ns = require("alicercelabs");
const { start } = require("./server.cjs");
(async () => {
const AlicerceLabs = ns.default;
${checks("AlicerceLabs", "ns")}
console.log("cjs ok");
})().catch((err) => { console.error(err); process.exit(1); });
`
);
process.stdout.write(run(process.execPath, ["esm.mjs"], app));
process.stdout.write(run(process.execPath, ["cjs.cjs"], app));

const tsUsage = `
const client = new AlicerceLabs({ apiKey: "alk_x" });
const job: CronJobInput = { name: "n", schedule: "0 0 * * *", image_source: "fn" };
export const pending: Promise<CronJob> = client.cron.create(job);
export const q: Promise<EdgeDBQueryResult> = client.edgedb.query("db", "SELECT 1");
export const isQuota = (e: unknown) => e instanceof StorageQuotaError;
`;
const tsImports = `AlicerceLabs, StorageQuotaError, type CronJob, type CronJobInput, type EdgeDBQueryResult`;
writeFileSync(join(app, "usage-esm.mts"), `import { ${tsImports} } from "alicercelabs";\n${tsUsage}`);
writeFileSync(join(app, "usage-cjs.cts"), `import { ${tsImports} } from "alicercelabs";\n${tsUsage}`);
writeFileSync(
  join(app, "tsconfig.json"),
  JSON.stringify(
    {
      compilerOptions: {
        target: "ES2020",
        module: "node16",
        moduleResolution: "node16",
        lib: ["ES2020", "DOM"],
        strict: true,
        noEmit: true,
        skipLibCheck: false,
        types: [],
      },
      files: ["usage-esm.mts", "usage-cjs.cts"],
    },
    null,
    2
  )
);
const tsc = createRequire(join(root, "package.json")).resolve("typescript/bin/tsc");
run(process.execPath, [tsc, "-p", join(app, "tsconfig.json")], app);
console.log("types ok (node16, esm + cjs)");
console.log(`smoke test passed in ${work}`);
