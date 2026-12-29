import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const biomeBin = require.resolve("@biomejs/biome/bin/biome");
const targets = process.argv.slice(2);
const args = [
  "ci",
  "--error-on-warnings",
  "--diagnostic-level=info",
  "--max-diagnostics=1000",
  ...(targets.length > 0 ? targets : ["."]),
];

const result = spawnSync(process.execPath, [biomeBin, ...args], {
  encoding: "utf8",
  maxBuffer: 20 * 1024 * 1024,
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);

const plainOutput = `${result.stdout ?? ""}\n${result.stderr ?? ""}`.replace(
  /\u001b\[[0-9;]*m/g,
  "",
);

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

if (/\bFound [1-9]\d* (?:error|warning|info)s?\./m.test(plainOutput)) {
  console.error("Biome check failed: disallowed diagnostics were reported.");
  process.exit(1);
}
