import assert from "node:assert/strict";
import test from "node:test";
import { Gadget } from "../src/controller.js";
import { changeLanguage } from "../src/preferences.js";
import { defaultSelection } from "../src/selection.js";

function device(storage = new Map()) {
  const panel = new Gadget({
    mw: { config: { get: () => null } },
    location: { hostname: "en.wikipedia.org" },
    localStorage: {
      getItem: (key) => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
  });
  panel.open = true;
  panel.render = () => {};
  return panel;
}
test("language survives reload and leaves job, target and section state intact", () => {
  const storage = new Map(),
    panel = device(storage);
  panel.target = "fa";
  const selection = defaultSelection([{ id: "sec-1" }]),
    job = { status: "running" };
  panel.selection = selection;
  panel.currentJob = job;
  changeLanguage(panel, "tg");
  changeLanguage(panel, "invalid");
  assert.equal(device(storage).lang, "tg");
  assert.equal(panel.target, "fa");
  assert.equal(panel.selection, selection);
  assert.equal(panel.currentJob, job);
});
test("account preferences sync between devices and retry interrupted writes on reload", async () => {
  let server = "en",
    offline = false;
  const storage = new Map();
  async function connect(browser) {
    const panel = device(browser);
    panel.token = "mock";
    panel.api = {
      async request(path, options) {
        if (path === "/v1/me") return { user: { id: "u", language: server } };
        if (path === "/v1/jobs") return { jobs: [] };
        assert.equal(path, "/v1/me/language");
        if (offline) throw new Error("offline");
        server = options.body.language;
        return { language: server };
      },
    };
    await panel.refresh();
    await panel.languageWrite;
    return panel;
  }
  const first = await connect(storage);
  assert.equal(first.lang, "en");
  changeLanguage(first, "fa");
  changeLanguage(first, "tg");
  await first.languageWrite;
  assert.equal((await connect(new Map())).lang, "tg");
  offline = true;
  changeLanguage(first, "fa");
  await first.languageWrite;
  assert.equal(first.syncError, true);
  offline = false;
  assert.equal((await connect(storage)).lang, "fa");
  assert.equal(server, "fa");
});
test("a late account response cannot override a selection made during sign-in", async () => {
  const panel = device();
  panel.token = "mock";
  let respond, saved;
  panel.api = {
    request(path, options) {
      if (path === "/v1/me")
        return new Promise((resolve) => {
          respond = resolve;
        });
      if (path === "/v1/me/language") saved = options.body.language;
      return {};
    },
  };
  const loading = panel.refresh();
  changeLanguage(panel, "tg");
  respond({ user: { id: "u", language: "en" } });
  await loading;
  await panel.languageWrite;
  assert.equal(panel.lang, "tg");
  assert.equal(saved, "tg");
});
