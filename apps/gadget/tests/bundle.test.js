import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Script } from "node:vm";
import { parseHTML } from "linkedom";

// Execute the distribution file like a classic script, without a module loader.
const script = new Script(
  readFileSync(new URL("../gadget.js", import.meta.url), "utf8"),
);

function browser(hostname, language) {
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
    localStorage: { getItem: () => language },
  };
  const load = () => script.runInNewContext({ window, document, URL });
  return { document, dependencies, load };
}

for (const [language, direction, title] of [
  ["fa", "rtl", "ورود به Perseus"],
  ["tg", "ltr", "Воридшавӣ ба Perseus"],
  ["en", "ltr", "Sign in to Perseus"],
]) {
  test(`ResourceLoader mounts one working ${language} panel even on duplicate load`, async () => {
    const { document, dependencies, load } = browser(
      "en.m.wikipedia.org",
      language,
    );
    load();
    load();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(dependencies[0], "mediawiki.util");
    assert.equal(document.querySelectorAll("#perseus-gadget-root").length, 1);
    const launcher = document.querySelector(".perseus-launcher");
    launcher.click();
    const panel = document.querySelector("aside");
    assert.equal(panel.lang, language);
    assert.equal(panel.dir, direction);
    assert.equal(panel.querySelector("h3").textContent, title);
    assert.equal(panel.querySelectorAll("option").length, 3);
    panel.querySelector(".perseus-close").click();
    assert.equal(launcher.getAttribute("aria-expanded"), "false");
    assert.equal(panel.hidden, true);
  });
}

test("the bundle stays inactive outside supported source wikis", () => {
  for (const host of ["fa.wikipedia.org", "tg.wikipedia.org", "example.org"]) {
    const { load, dependencies } = browser(host, "en");
    load();
    assert.deepEqual(dependencies, []);
  }
});
