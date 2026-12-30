import assert from "node:assert/strict";
import test from "node:test";
import { Api } from "../src/api.js";
import { cleanupLogin, startLogin } from "../src/auth.js";
import { refreshJob, setJob } from "../src/jobs.js";
import { inspectSource } from "../src/source.js";

test("only authenticated calls attach credentials and invalidate sessions on 401", async (t) => {
  let expired = 0;
  const api = new Api(
    "https://example.org",
    () => "fixture",
    () => expired++,
  );
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json(
      { error: { code: "INVALID_SESSION" } },
      { status: 401, headers: { "X-Request-Id": "trace" } },
    ),
  );
  for (const auth of [false, true]) {
    await assert.rejects(api.request("/test", { auth }), {
      code: "INVALID_SESSION",
      status: 401,
      requestId: "trace",
    });
    const options = fetch.mock.calls.at(-1).arguments[1];
    assert.equal(options.credentials, "omit");
    assert.equal(
      options.headers.Authorization,
      auth ? "Bearer fixture" : undefined,
    );
    assert.equal(expired, auth ? 1 : 0);
  }
});

test("OAuth messages must match both the popup and the backend origin", async (t) => {
  const popup = { closed: true };
  const base = "https://example.org";
  const win = Object.assign(new EventTarget(), {
    location: { origin: "https://en.wikipedia.org" },
    open: () => popup,
  });
  const calls = [];
  const app = {
    win,
    lang: "en",
    render() {},
    refresh() {},
    api: {
      base,
      async request(path, options) {
        calls.push([path, options]);
        return { token: "test" };
      },
    },
  };
  startLogin(app);
  t.after(() => cleanupLogin(app));
  const data = { type: "perseus-auth", code: "one-time" };
  app.loginListener({ data, origin: base, source: {} });
  app.loginListener({ data, origin: "https://other.example", source: popup });
  assert.equal(calls.length, 0);
  app.loginListener({ data, origin: base, source: popup });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, [
    [
      "/auth/token",
      { method: "POST", body: { code: "one-time" }, auth: false },
    ],
  ]);
  assert.equal(app.token, "test");
  assert.equal(app.loginListener, null);
});

test("a late inspection cannot replace a newer target or reset its selection", async () => {
  const replies = [];
  const app = {
    sourceRequest: 0,
    render() {},
    api: { request: () => new Promise((resolve) => replies.push(resolve)) },
  };
  const earlier = inspectSource(app, "fa");
  const later = inspectSource(app, "tg");
  replies[1]({ page: { revisionId: 2 }, sections: [] });
  await later;
  app.selection.lead = false;
  replies[0]({ page: { revisionId: 1 }, sections: [] });
  await earlier;
  assert.equal(app.inspectedTarget, "tg");
  assert.equal(app.source.page.revisionId, 2);
  assert.equal(app.selection.lead, false);
});

test("job polling advances the event cursor and fetches completed wikitext once", async () => {
  const blob = new Blob(["Example wikitext"]);
  const calls = [];
  let status = "running";
  const app = {
    token: "test",
    render() {},
    api: {
      async request(path) {
        calls.push(path);
        if (path.endsWith(".wiki")) return blob;
        if (path.includes("/events")) return { events: [], nextAfter: 5 };
        return {
          job: { id: "a", status, outputAvailable: status === "completed" },
        };
      },
    },
  };
  setJob(app, { id: "a", status });
  await refreshJob(app);
  assert.equal(app.outputBlob, null);
  status = "completed";
  await refreshJob(app);
  await refreshJob(app);
  assert.ok(calls.includes("/v1/jobs/a/events?after=5"));
  assert.equal(calls.filter((path) => path.endsWith(".wiki")).length, 1);
  assert.equal(app.outputBlob, blob);
  assert.equal(app.outputText, "Example wikitext");
  setJob(app, { id: "b", status: "queued" });
  assert.equal(app.outputText, null);
  assert.equal(app.eventsAfter, 0);
});
