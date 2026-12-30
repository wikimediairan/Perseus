import { describe, expect, it, vi } from "vitest";
import manifest from "../package.json" with { type: "json" };
import { issueGadgetCode } from "../src/auth/gadgetCode.js";
import type { AppConfig } from "../src/config.js";
import { MemoryStore } from "../src/db/memoryStore.js";
import type { SourcePage } from "../src/domain/types.js";
import { createApp } from "../src/http/app.js";
import { processJob } from "../src/jobs/processor.js";
import { defaults } from "../src/quota.js";
import { sha256 } from "../src/util/ids.js";

const config: AppConfig = {
  publicBaseUrl: "https://perseus.test",
  port: 8000,
  db: {
    host: "localhost",
    port: 3306,
    user: "test",
    password: "",
    database: "test",
  },
  oauth: {
    clientId: "client",
    clientSecret: "secret",
    redirectUri: "https://perseus.test/auth/callback",
    scope: "",
  },
  openRouterApiKey: "test",
  model: "deepseek/deepseek-v4-pro",
  userAgent: "Perseus Test/0.1",
  jobRetentionHours: 24,
  jobMetadataRetentionDays: 30,
  maxArticleBytes: 2_000_000,
  maxChunks: 60,
  maxJobsPerDay: 10,
  chunkRetries: 2,
  aiRequestTimeoutMs: 120_000,
  workerPollMs: 100,
  workerLeaseSeconds: 60,
  sessionTtlDays: 30,
  oauthStateTtlMinutes: 10,
  gadgetCodeTtlSeconds: 120,
  corsExtraOrigins: [],
};

const source: SourcePage = {
  wiki: "enwiki",
  domain: "en.wikipedia.org",
  title: "Bibimbap",
  pageId: 42,
  revisionId: 101,
  url: "https://en.wikipedia.org/wiki/Bibimbap",
  namespace: 0,
  redirect: false,
  disambiguation: false,
  fetchedAt: new Date().toISOString(),
};

async function fixture() {
  const store = new MemoryStore();
  const user = await store.upsertUser("42", "Tester");
  const token = "ps_test-token";
  await store.createSession(
    user.id,
    sha256(token),
    new Date(Date.now() + 3600_000),
  );
  const app = createApp({ store, config });
  return { store, user, token, app };
}

function bearer(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    Origin: "https://en.wikipedia.org",
  };
}

describe("API auth and ownership", () => {
  it("reports the package version without authentication", async () => {
    const { app } = await fixture();
    const response = await app.request("/v1/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      version: manifest.version,
    });
  });

  it("logs the route template and excludes request data and exception text", async () => {
    const { app, store, token } = await fixture();
    vi.spyOn(store, "getJobSummary").mockRejectedValue(
      new Error("private-error"),
    );
    const output = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await app.request(
        "/v1/jobs/private-id?key=private-query",
        {
          headers: { ...bearer(token), "X-Request-Id": "test-request" },
        },
      );
      expect(response.status).toBe(500);
      const lines = output.mock.calls.map(([line]) => JSON.parse(line));
      expect(lines).toContainEqual(
        expect.objectContaining({
          event: "request",
          route: "/v1/jobs/:id",
          requestId: "test-request",
          status: 500,
        }),
      );
      expect(JSON.stringify(lines)).not.toMatch(/private-|ps_test-token/);
    } finally {
      output.mockRestore();
    }
  });

  it("shows only the current account balance and refuses creation before fetching the article", async () => {
    const { store, token } = await fixture();
    const app = createApp({
      store,
      config: { ...config, quota: { ...defaults, dailyTokens: 0 } },
    });
    const me = await app.request("/v1/me", { headers: bearer(token) });
    expect(await me.json()).toMatchObject({
      quota: {
        limit: 0,
        available: 0,
        spent: 0,
        reserved: 0,
        serviceAvailable: true,
      },
    });
    const response = await app.request("/v1/jobs", {
      method: "POST",
      headers: { ...bearer(token), "Content-Type": "application/json" },
      body: JSON.stringify({
        source: { wiki: "enwiki", title: "Bibimbap", revisionId: 101 },
        targetWiki: "fa",
      }),
    });
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({
      error: { code: "TOKEN_QUOTA_EXHAUSTED" },
    });
  });

  it("serves health without auth", async () => {
    const { app } = await fixture();
    const response = await app.request("/v1/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true });
  });

  it("rejects unauthenticated API calls", async () => {
    const { app } = await fixture();
    const response = await app.request("/v1/me");
    expect(response.status).toBe(401);
  });

  it("answers CORS preflight without a bearer token", async () => {
    const { app } = await fixture();
    const response = await app.request("/v1/jobs", {
      method: "OPTIONS",
      headers: {
        Origin: "https://en.wikipedia.org",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,content-type",
      },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe(
      "https://en.wikipedia.org",
    );
  });

  it("returns the current user and active job", async () => {
    const { app, token } = await fixture();
    const response = await app.request("/v1/me", {
      headers: bearer(token),
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      user: { username: string };
      activeJob: unknown;
    };
    expect(body.user.username).toBe("Tester");
    expect(body.activeJob).toBeNull();
  });

  it("exchanges a one-time gadget code for a bearer session", async () => {
    const { app, store, user } = await fixture();
    const issued = await issueGadgetCode(
      store,
      user.id,
      "https://en.wikipedia.org",
      120,
    );

    const response = await app.request("/auth/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://en.wikipedia.org",
      },
      body: JSON.stringify({ code: issued.code }),
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as { token: string };
    expect(body.token).toMatch(/^ps_/);

    const me = await app.request("/v1/me", {
      headers: bearer(body.token),
    });
    expect(me.status).toBe(200);
  });

  it("rejects a gadget code from another origin", async () => {
    const { app, store, user } = await fixture();
    const issued = await issueGadgetCode(
      store,
      user.id,
      "https://de.wikipedia.org",
      120,
    );

    const response = await app.request("/auth/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://en.wikipedia.org",
      },
      body: JSON.stringify({ code: issued.code }),
    });
    expect(response.status).toBe(401);
  });

  it("requires an Origin when exchanging a gadget code", async () => {
    const { app, store, user } = await fixture();
    const issued = await issueGadgetCode(
      store,
      user.id,
      "https://en.wikipedia.org",
      120,
    );
    const response = await app.request("/auth/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: issued.code }),
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { code: "ORIGIN_REQUIRED" },
    });
  });
});

describe("job API", () => {
  it("rejects a stale section ID before normalizing selection", async () => {
    const { app, token } = await fixture();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes("/w/api.php")) {
          return new Response(
            JSON.stringify({
              query: {
                pages: [
                  {
                    pageid: 42,
                    ns: 0,
                    title: "Bibimbap",
                    lastrevid: 101,
                  },
                ],
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes("/revision/101/html")) {
          return new Response(
            "<html><body><p>Article text.</p></body></html>",
            { status: 200 },
          );
        }
        throw new Error(`Unexpected fetch ${url}`);
      }),
    );
    try {
      const response = await app.request("/v1/jobs", {
        method: "POST",
        headers: { ...bearer(token), "Content-Type": "application/json" },
        body: JSON.stringify({
          source: { wiki: "enwiki", title: "Bibimbap", revisionId: 101 },
          targetWiki: "fa",
          selection: {
            lead: true,
            sections: { stale_section: { selected: true, ownText: true } },
          },
        }),
      });
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({
        error: { code: "SELECTION_MISMATCH" },
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("lets an owner read and cancel a queued job", async () => {
    const { app, store, user, token } = await fixture();
    const job = await store.createJob({
      userId: user.id,
      source,
      targetWiki: "fa",
      selection: { lead: true, sections: {} },
      sections: [],
      sourceHtml: "<p>Hello</p>",
      replaceExisting: false,
    });

    const read = await app.request(`/v1/jobs/${job.id}`, {
      headers: bearer(token),
    });
    expect(read.status).toBe(200);
    const readBody = (await read.json()) as {
      job: { status: string; outputAvailable: boolean };
    };
    expect(readBody.job.status).toBe("queued");
    expect(readBody.job.outputAvailable).toBe(false);

    const cancel = await app.request(`/v1/jobs/${job.id}/cancel`, {
      method: "POST",
      headers: bearer(token),
    });
    expect(cancel.status).toBe(202);
    const cancelBody = (await cancel.json()) as { job: { status: string } };
    expect(cancelBody.job.status).toBe("cancelled");
  });

  it("does not expose another user's job", async () => {
    const { app, store, token } = await fixture();
    const other = await store.upsertUser("99", "Other");
    const job = await store.createJob({
      userId: other.id,
      source,
      targetWiki: "fa",
      selection: { lead: true, sections: {} },
      sections: [],
      sourceHtml: "<p>Hello</p>",
      replaceExisting: false,
    });

    const response = await app.request(`/v1/jobs/${job.id}`, {
      headers: bearer(token),
    });
    expect(response.status).toBe(404);
  });

  it("refuses a second active job", async () => {
    const { store, user } = await fixture();
    await store.createJob({
      userId: user.id,
      source,
      targetWiki: "fa",
      selection: { lead: true, sections: {} },
      sections: [],
      sourceHtml: "<p>Hello</p>",
      replaceExisting: false,
    });

    await expect(
      store.createJob({
        userId: user.id,
        source,
        targetWiki: "fa",
        selection: { lead: true, sections: {} },
        sections: [],
        sourceHtml: "<p>Hello</p>",
        replaceExisting: false,
      }),
    ).rejects.toMatchObject({ code: "ACTIVE_JOB_EXISTS" });
  });

  it("returns 409 for an output that is not ready", async () => {
    const { app, store, user, token } = await fixture();
    const job = await store.createJob({
      userId: user.id,
      source,
      targetWiki: "fa",
      selection: { lead: true, sections: {} },
      sections: [],
      sourceHtml: "<p>Hello</p>",
      replaceExisting: false,
    });

    const response = await app.request(`/v1/jobs/${job.id}/output`, {
      headers: bearer(token),
    });
    expect(response.status).toBe(409);
  });
});

it("only lets the owner explicitly finalize a recoverable partial job once", async () => {
  const { app, store, user, token } = await fixture();
  const job = await store.createJob({
    userId: user.id,
    source,
    targetWiki: "fa",
    selection: { lead: true, sections: {} },
    sections: [],
    sourceHtml: "<p>Text</p>",
    replaceExisting: false,
  });
  const path = `/v1/jobs/${job.id}/finalize`;
  const exhausted = createApp({
    store,
    config: {
      ...config,
      quota: { ...defaults, dailyTokens: 0, dailyCostMicros: 0 },
    },
  });
  const request = () =>
    exhausted.request(path, { method: "POST", headers: bearer(token) });
  expect((await request()).status).toBe(409);
  await store.updateJob(job.id, {
    status: "failed",
    errorCode: "MODEL_UNAVAILABLE",
    totalUnits: 3,
    translatedUnits: 0,
    expiresAt: new Date(Date.now() + 60000).toISOString(),
  });
  expect((await request()).status).toBe(409);
  expect(
    (
      await app.request(`/v1/jobs/${job.id}/retry`, {
        method: "POST",
        headers: bearer(token),
      })
    ).status,
  ).toBe(409);
  await store.updateJob(job.id, {
    translatedUnits: 2,
    errorCode: "TOKEN_QUOTA_EXHAUSTED",
  });
  expect(
    (
      await exhausted.request(`/v1/jobs/${job.id}/retry`, {
        method: "POST",
        headers: bearer(token),
      })
    ).status,
  ).toBe(429);
  expect((await app.request(path, { method: "POST" })).status).toBe(401);
  const other = await store.upsertUser("99", "Other");
  await store.createSession(
    other.id,
    sha256("other-token"),
    new Date(Date.now() + 3600000),
  );
  expect(
    (
      await app.request(path, {
        method: "POST",
        headers: bearer("other-token"),
      })
    ).status,
  ).toBe(404);
  const response = await request();
  expect(response.status).toBe(202);
  expect(await response.json()).toMatchObject({
    job: { stage: "finalizing_partial", outputAvailable: false },
  });
  expect((await request()).status).toBe(409);
});

it("persists interface language across sessions without changing other accounts", async () => {
  const { app, store, user, token } = await fixture();
  const path = "/v1/me/language";
  const change = (language: string) =>
    app.request(path, {
      method: "POST",
      headers: { ...bearer(token), "Content-Type": "application/json" },
      body: JSON.stringify({ language }),
    });
  expect((await app.request(path, { method: "POST" })).status).toBe(401);
  for (const language of ["fa", "en", "tg"])
    expect((await change(language)).status).toBe(200);
  expect((await change("fr")).status).toBe(400);
  await store.upsertUser("42", "Renamed");
  await store.createSession(
    user.id,
    sha256("second"),
    new Date(Date.now() + 60000),
  );
  const me = await app.request("/v1/me", { headers: bearer("second") });
  expect(await me.json()).toMatchObject({ user: { language: "tg" } });
  expect((await store.upsertUser("43", "Other")).language).toBeNull();
});
it.each(["en", "fa", "tg"])(
  "localizes sign-in failures for %s",
  async (lang) => {
    const { app } = await fixture();
    const response = await app.request(`/auth/complete?lang=${lang}`);
    expect(await response.text()).toContain(
      `lang="${lang}" dir="${lang === "fa" ? "rtl" : "ltr"}"`,
    );
  },
);

it("recovers 18 saved chunks through owner routes without paying again", async () => {
  const { app, store, user, token } = await fixture();
  const paragraphs = Array.from({ length: 18 }, (_, i) =>
    `Apple ${i} `.repeat(260).trim(),
  );
  const job = await store.createJob({
    userId: user.id,
    source,
    targetWiki: "fa",
    selection: { lead: true, sections: {} },
    sections: [],
    sourceHtml: paragraphs.map((text) => `<p>${text}</p>`).join(""),
    replaceExisting: false,
  });
  const path = `/v1/jobs/${job.id}`;
  const get = (suffix = "") =>
    app.request(path + suffix, { headers: bearer(token) });
  const post = (suffix: string) =>
    app.request(path + suffix, { method: "POST", headers: bearer(token) });
  const run = async () => {
    const claimed = await store.claimNextJob("worker", 60);
    if (!claimed) throw new Error("Missing job");
    await processJob(store, config, claimed);
    return (await (await get()).json()).job;
  };
  let mode = "undefined";
  let calls = 0;
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    if (input.includes("openrouter.ai")) {
      calls++;
      const content = JSON.parse(
        String(init.body),
      ).messages[1].content.replaceAll("Apple", "سیب");
      return Response.json({
        choices: [{ message: { content } }],
        usage: {
          prompt_tokens: 10,
          completion_tokens: 10,
          total_tokens: 20,
          cost: 0.0001,
        },
      });
    }
    if (!input.includes("transform/html/to/wikitext"))
      throw new Error("Unexpected request");
    if (mode === "offline") return new Response("", { status: 503 });
    return new Response(
      paragraphs.join("\n").replaceAll("Apple", "سیب") +
        (mode === "undefined" ? "<ref name=missing/>" : ""),
    );
  });
  try {
    expect(await run()).toMatchObject({
      status: "failed",
      error: { code: "OUTPUT_STRUCTURE_LOSS" },
      counts: { completedChunks: 18 },
      canFinalizePartial: true,
    });
    const chunks = await store.getChunks(job.id);
    const balance = await store.ledger.balance(user.id, defaults);
    expect(calls).toBe(18);
    expect(balance.spent).toBe(360);
    expect((await get("/output")).status).toBe(409);
    for (let attempt = 0; attempt < 2; attempt++) {
      expect((await post("/retry")).status).toBe(202);
      expect((await run()).status).toBe("failed");
    }
    expect((await post("/finalize")).status).toBe(202);
    expect((await post("/finalize")).status).toBe(409);
    expect(await run()).toMatchObject({
      outputQuality: "unverified",
      canRetry: true,
      outputAvailable: true,
    });
    const draft = await (await get("/output")).json();
    expect(draft).toMatchObject({
      outputQuality: "unverified",
      validationIssue: expect.stringMatching(/undefined named/),
      fallbackCount: 0,
    });
    const file = await get("/output/article.wiki");
    expect(file.headers.get("X-Perseus-Output-Quality")).toBe("unverified");
    expect(await file.text()).toBe(draft.wikitext);
    expect(draft.wikitext).toContain("UNVERIFIED DRAFT");
    mode = "offline";
    expect((await post("/retry")).status).toBe(202);
    expect(await run()).toMatchObject({
      status: "failed",
      outputAvailable: true,
      error: { code: "GENERATION_FAILED" },
    });
    expect((await (await get("/output")).json()).wikitext).toBe(draft.wikitext);
    mode = "fixed";
    expect((await post("/retry")).status).toBe(202);
    expect(await run()).toMatchObject({
      status: "completed",
      outputQuality: "complete",
      canRetry: false,
    });
    expect((await post("/retry")).status).toBe(409);
    expect(await store.getChunks(job.id)).toEqual(chunks);
    expect(calls).toBe(18);
    expect(await store.ledger.balance(user.id, defaults)).toEqual(balance);
  } finally {
    vi.unstubAllGlobals();
  }
});
