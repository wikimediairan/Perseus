import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Script } from "node:vm";
import { parseHTML } from "linkedom";

// Execute the distribution file like a classic script, without a module loader.
const script = new Script(
  readFileSync(new URL("../gadget.js", import.meta.url), "utf8"),
);

function browser(hostname) {
  const { document } = parseHTML("<html><body></body></html>");
  const dependencies = [];
  const window = {
    document,
    location: { hostname },
    mw: {
      config: { get: () => null },
      loader: { using: async (names) => dependencies.push(...names) },
      log: { error: assert.fail },
    },
  };
  const load = () => script.runInNewContext({ window, document, URL });
  return { document, dependencies, load };
}

test("ResourceLoader mounts one working English panel even on duplicate load", async () => {
  const { document, dependencies, load } = browser("en.m.wikipedia.org");
  load();
  load();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(dependencies[0], "mediawiki.util");
  assert.equal(document.querySelectorAll("#perseus-gadget-root").length, 1);
  const launcher = document.querySelector(".perseus-launcher");
  launcher.click();
  const panel = document.querySelector("aside");
  assert.equal(panel.lang, "en");
  assert.equal(panel.dir, "ltr");
  assert.equal(panel.querySelector("h3").textContent, "Sign in to Perseus");
  assert.equal(panel.querySelectorAll("select").length, 0);
  panel.querySelector(".perseus-close").click();
  assert.equal(launcher.getAttribute("aria-expanded"), "false");
  assert.equal(panel.hidden, true);
});

test("the bundle stays inactive outside supported source wikis", () => {
  for (const host of ["fa.wikipedia.org", "tg.wikipedia.org", "example.org"]) {
    const { load, dependencies } = browser(host);
    load();
    assert.deepEqual(dependencies, []);
  }
});
