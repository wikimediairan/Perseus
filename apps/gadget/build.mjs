import { deepStrictEqual } from "node:assert";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { build, context } from "esbuild";

const root = fileURLToPath(new URL(".", import.meta.url));
const banner =
  "/* Perseus gadget. Generated from apps/gadget/src by pnpm build:gadget. */";
const options = {
  absWorkingDir: root,
  entryPoints: ["src/index.js"],
  outfile: "gadget.js",
  bundle: true,
  platform: "browser",
  format: "iife",
  target: "es2020",
  charset: "utf8",
  banner: { js: banner, css: banner },
  logLevel: "info",
};

if (process.argv.includes("--watch")) {
  const watcher = await context(options);
  await watcher.watch();
} else if (process.argv.includes("--check")) {
  const { outputFiles } = await build({ ...options, write: false });
  deepStrictEqual(
    outputFiles.map((file) => basename(file.path)).sort(),
    ["gadget.css", "gadget.js"],
    "ResourceLoader deployment requires exactly two standalone files.",
  );
  for (const file of outputFiles) {
    const saved = await readFile(file.path, "utf8");
    if (saved.replaceAll("\r\n", "\n") !== file.text) {
      console.error(`${basename(file.path)} is stale. Run pnpm build:gadget.`);
      process.exitCode = 1;
    }
  }
} else {
  await build(options);
}
