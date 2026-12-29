import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const target = join(root, "apps/toolforge-backend/toolforge-dist");
const args = process.argv.slice(2);
const mode = args[0] ?? "--deploy";
if (
  args.length > 1 ||
  !["--deploy", "--check", "--rollback", "--reviewed-migrations"].includes(mode)
) {
  throw new Error(
    "Usage: pnpm deploy:toolforge [--check | --rollback | --reviewed-migrations]",
  );
}

function run(command, params, options = {}) {
  const result = spawnSync(command, params, {
    cwd: root,
    stdio: "inherit",
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`${command} failed (${result.status ?? result.signal})`);
  return result.stdout;
}

function pnpm(...params) {
  const cli = process.env.npm_execpath;
  if (!cli) throw new Error("Run this script with pnpm deploy:toolforge");
  if (cli.endsWith(".exe")) run(cli, params);
  else run(process.execPath, [cli, ...params]);
}

function ssh(command, input) {
  const key = join(homedir(), ".ssh", "id_ed25519_wikimedia");
  run(
    "ssh",
    [
      "-o",
      "IdentitiesOnly=yes",
      "-o",
      "BatchMode=yes",
      "-o",
      "StrictHostKeyChecking=yes",
      "-o",
      "ConnectTimeout=15",
      "-i",
      key,
      "nedamani@login.toolforge.org",
      `become perseus ${command}`,
    ],
    { input, stdio: ["pipe", "inherit", "inherit"] },
  );
}

const release = randomUUID();
const script = readFileSync(
  new URL("./release.sh", import.meta.url),
  "utf8",
).replaceAll("\r\n", "\n");
if (mode !== "--rollback") {
  pnpm("run", "build:toolforge");
  pnpm("--filter", "perseus-toolforge-backend", "typecheck");
  pnpm(
    "--filter",
    "@perseus/core",
    "--filter",
    "perseus-toolforge-backend",
    "test",
  );
  pnpm("audit", "--prod", "--filter", "perseus-toolforge-backend");
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const options = { cwd: target, shell: process.platform === "win32" };
  run(
    npm,
    [
      "install",
      "--package-lock-only",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--workspaces=false",
    ],
    options,
  );
  run(npm, ["audit", "--omit=dev", "--workspaces=false"], options);
  if (mode === "--check") process.exit(0);

  const archive = run(
    "tar",
    [
      "-cf",
      "-",
      "dist",
      "migrations",
      "package.json",
      "package-lock.json",
      "README.md",
      "service.template",
    ],
    {
      cwd: target,
      stdio: ["ignore", "pipe", "inherit"],
      maxBuffer: 32 * 1024 * 1024,
    },
  );
  const stage = `/data/project/perseus/www/.perseus-releases/${release}`;
  console.log(`Staging ${release}`);
  ssh(`sh -c 'umask 077; mkdir -p ${stage} && tar -xf - -C ${stage}'`, archive);
}
// Parse the whole script before any Toolforge CLI can consume SSH stdin.
ssh(`bash -s -- ${mode} ${release}`, `{\n${script}\n} </dev/null\n`);
