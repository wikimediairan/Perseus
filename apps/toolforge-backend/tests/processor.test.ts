import { defaults } from "../src/quota.js";
import "./../src/runtime/dom.js";

import { describe, expect, it, vi } from "vitest";
import type { AppConfig } from "../src/config.js";
import { MemoryStore } from "../src/db/memoryStore.js";
import type { SourcePage } from "../src/domain/types.js";
import { createApp } from "../src/http/app.js";
import { processJob } from "../src/jobs/processor.js";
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
  openRouterApiKey: "test-key",
  model: "deepseek/deepseek-v4-pro",
  userAgent: "Perseus Test/0.1",
  jobRetentionHours: 24,
  jobMetadataRetentionDays: 30,
  maxArticleBytes: 2_000_000,
  maxChunks: 60,
  maxJobsPerDay: 10,
  chunkRetries: 1,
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
  title: "Test article",
  pageId: 42,
  revisionId: 101,
  url: "https://en.wikipedia.org/wiki/Test_article",
  namespace: 0,
  redirect: false,
  disambiguation: false,
  fetchedAt: new Date().toISOString(),
};

function mockFetch(wikitext: string) {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("openrouter.ai")) {
      const body = JSON.parse(String(init?.body)) as {
        messages: { role: string; content: string }[];
      };
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: body.messages[1]?.content ?? "" } }],
          usage: {
            prompt_tokens: 10,
            completion_tokens: 10,
            total_tokens: 20,
            cost: 0.0001,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("transform/html/to/wikitext")) {
      return new Response(wikitext, { status: 200 });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  });
}

describe("job processor", () => {
  it.each([
    [400, "PROVIDER_PARAMETERS"],
    [401, "PROVIDER_AUTH"],
    [402, "PROVIDER_CREDITS"],
    [403, "PROVIDER_ACCESS"],
    [404, "MODEL_UNAVAILABLE"],
    [422, "PROVIDER_PARAMETERS"],
    [429, "PROVIDER_RATE_LIMIT"],
    [503, "PROVIDER_TEMPORARY"],
    [200, "PROVIDER_MALFORMED"],
  ] as const)(
    "bounds attempts for provider status %i",
    async (status, code) => {
      const store = new MemoryStore();
      const user = await store.upsertUser("42", "Tester");
      const job = await store.createJob({
        userId: user.id,
        source,
        targetWiki: "fa",
        selection: { lead: true, sections: {} },
        sections: [],
        sourceHtml: "<p>Hello world.</p>",
        replaceExisting: false,
      });
      const claimed = await store.claimNextJob("worker-test", 60);
      if (!claimed) throw new Error("Missing claim");
      const fetchMock = vi.fn(
        async () =>
          new Response(
            status === 404
              ? JSON.stringify({
                  error: {
                    code: 404,
                    message:
                      "google/gemini-2.5-flash is no longer available on OpenRouter: no provider serves this model anymore.",
                  },
                })
              : "{}",
            { status, headers: { "x-generation-id": "gen-trace" } },
          ),
      );
      const diagnostic = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      vi.stubGlobal("fetch", fetchMock);
      try {
        await processJob(store, config, claimed);
        if (status === 404) {
          const line = diagnostic.mock.calls[0]?.[0];
          expect(JSON.parse(line)).toMatchObject({
            httpStatus: 404,
            providerCode: 404,
            reason: "model_unavailable",
            requestId: "gen-trace",
            settlement: "rejected",
          });
          expect(line).not.toContain("no provider serves");
        }
      } finally {
        diagnostic.mockRestore();
        vi.unstubAllGlobals();
      }
      expect(fetchMock).toHaveBeenCalledTimes(
        status === 429 || status === 503 ? 2 : 1,
      );
      expect((await store.getJob(job.id))?.errorCode).toBe(code);
      expect(await store.ledger.balance(user.id, defaults)).toMatchObject({
        spent: 0,
        reserved: 0,
      });
    },
  );

  it("completes when a missing segment is safely translated individually", async () => {
    const store = new MemoryStore();
    const user = await store.upsertUser("47", "FallbackSuccessTester");
    const job = await store.createJob({
      userId: user.id,
      source,
      targetWiki: "fa",
      selection: { lead: true, sections: {} },
      sections: [],
      sourceHtml: "<p>Hello world.</p>",
      replaceExisting: false,
    });
    const claimed = await store.claimNextJob("worker-test", 60);
    if (!claimed) throw new Error("Expected a claimed job");
    const providerPrompts: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("openrouter.ai")) {
          const body = JSON.parse(String(init?.body)) as {
            messages: { role: string; content: string }[];
          };
          const prompt = body.messages[0]?.content ?? "";
          const sourceText = body.messages[1]?.content ?? "";
          providerPrompts.push(prompt);
          const translatedText = sourceText.startsWith("[[PERSEUS CHUNK")
            ? (sourceText.split("\n")[0] ?? "")
            : "سلام دنیا.";
          return new Response(
            JSON.stringify({
              choices: [{ message: { content: translatedText } }],
            }),
            { status: 200 },
          );
        }
        if (url.includes("transform/html/to/wikitext")) {
          return new Response("سلام دنیا.", { status: 200 });
        }
        throw new Error(`Unexpected fetch ${url}`);
      }),
    );
    try {
      await processJob(store, config, claimed);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(providerPrompts).toHaveLength(2);
    expect(providerPrompts[0]).toContain("[[PERSEUS CHUNK");
    expect(providerPrompts[1]).not.toMatch(/\[\[PERSEUS CHUNK|\[\[SEGMENT/);
    expect((await store.getJob(job.id))?.status).toBe("completed");
    expect((await store.getJob(job.id))?.resultWikitext).toContain("سلام دنیا");
  });

  it("runs a synthetic job through translation, validation, merge, and generation", async () => {
    const store = new MemoryStore();
    const user = await store.upsertUser("42", "Tester");
    const job = await store.createJob({
      userId: user.id,
      source,
      targetWiki: "fa",
      selection: { lead: true, sections: {} },
      sections: [],
      sourceHtml: "<p>Hello world.</p>",
      replaceExisting: false,
    });

    const fetchMock = mockFetch("Hello world.\n== منابع ==\n<references />");
    vi.stubGlobal("fetch", fetchMock);

    try {
      const claimed = await store.claimNextJob("worker-test", 60);
      if (!claimed) throw new Error("Expected a claimed job");
      await processJob(store, config, claimed);
    } finally {
      vi.unstubAllGlobals();
    }

    const completed = await store.getJob(job.id);
    expect(completed?.status).toBe("completed");
    expect(completed?.progress).toBe(100);
    expect(await store.ledger.balance(user.id, defaults)).toMatchObject({
      spent: 20,
      reserved: 0,
      available: defaults.dailyTokens - 20,
    });
    const [call] = [...store.ledger.calls.values()];
    expect(call?.outcome).toMatchObject({
      status: "accepted",
      usage: { cost: 0.0001 },
    });
    expect(
      JSON.parse(
        String(
          fetchMock.mock.calls.find((args) =>
            String(args[0]).includes("openrouter.ai"),
          )?.[1]?.body,
        ),
      ),
    ).toMatchObject({
      max_tokens: call?.call.outputLimit,
      reasoning: { enabled: false },
      provider: {
        require_parameters: true,
        max_price: { prompt: 1, completion: 5, request: 0 },
      },
    });
    expect(completed?.resultWikitext).toContain("== منابع ==");
    expect(completed?.resultWikitext).not.toMatch(/⟪|\[\[PERSEUS/);

    const events = await store.listEvents(job.id, 0, 200);
    expect(events.some((event) => event.code === "JOB_COMPLETED")).toBe(true);
    expect(events.some((event) => event.code === "CHUNK_TRANSLATED")).toBe(
      true,
    );
  });

  it("does not complete when wikitext generation drops translated prose", async () => {
    const store = new MemoryStore();
    const user = await store.upsertUser("43", "Tester2");
    const job = await store.createJob({
      userId: user.id,
      source,
      targetWiki: "fa",
      selection: { lead: true, sections: {} },
      sections: [],
      sourceHtml: "<p>Hello world.</p>",
      replaceExisting: false,
    });
    vi.stubGlobal("fetch", mockFetch("== منابع ==\n<references />"));
    try {
      const claimed = await store.claimNextJob("worker-test", 60);
      if (!claimed) throw new Error("Expected a claimed job");
      await processJob(store, config, claimed);
    } finally {
      vi.unstubAllGlobals();
    }
    const failed = await store.getJob(job.id);
    expect(failed?.status).toBe("failed");
    expect(failed?.errorCode).toBe("OUTPUT_CONTENT_LOSS");
    expect(failed?.resultWikitext).toBeNull();
  });

  it("keeps a charged chunk and untouched pending chunks available for free finalization", async () => {
    const store = new MemoryStore();
    const user = await store.upsertUser("92", "Budget");
    const paragraphs = ["Apple", "Banana", "Cherry"].map((word) =>
      `${word} `.repeat(320).trim(),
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
    const first = await store.claimNextJob("quota", 60);
    if (!first) throw new Error("Missing claim");
    const fetchMock = mockFetch(paragraphs.join("\n"));
    vi.stubGlobal("fetch", fetchMock);
    // Choose a quota that covers the first call but cannot reserve the longer second chunk.
    const reserve = store.ledger.reserve.bind(store.ledger);
    let initial = 0;
    vi.spyOn(store.ledger, "reserve").mockImplementation((call, policy) => {
      initial ||= call.tokens;
      return reserve(call, { ...policy, dailyTokens: initial });
    });
    try {
      await processJob(store, config, first);
      expect(await store.getJob(job.id)).toMatchObject({
        status: "failed",
        completedChunks: 1,
        totalChunks: 3,
        errorCode: "TOKEN_QUOTA_EXHAUSTED",
      });
      expect((await store.getChunks(job.id)).map((c) => c.status)).toEqual([
        "translated",
        "failed",
        "pending",
      ]);
      await store.resetFailedChunks(job.id, true);
      const next = await store.claimNextJob("finalize", 60);
      if (!next) throw new Error("Missing claim");
      await processJob(
        store,
        {
          ...config,
          quota: { ...defaults, dailyTokens: 0, dailyCostMicros: 0 },
        },
        next,
      );
      expect(await store.getJob(job.id)).toMatchObject({
        status: "completed",
        resultMeta: { quality: "partial" },
      });
      expect(
        fetchMock.mock.calls.filter(([url]) =>
          String(url).includes("openrouter.ai"),
        ),
      ).toHaveLength(1);
      expect(await store.ledger.balance(user.id, defaults)).toMatchObject({
        spent: 20,
        reserved: 0,
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("stops automatic calls on an uncertain provider failure without user debit", async () => {
    const store = new MemoryStore();
    const user = await store.upsertUser("94", "Transport");
    const job = await store.createJob({
      userId: user.id,
      source,
      targetWiki: "fa",
      selection: { lead: true, sections: {} },
      sections: [],
      sourceHtml: "<p>Hello.</p>",
      replaceExisting: false,
    });
    const first = await store.claimNextJob("quota", 60);
    if (!first) throw new Error("Missing claim");
    const fetchMock = vi.fn().mockRejectedValue(new Error("network"));
    vi.stubGlobal("fetch", fetchMock);
    try {
      await processJob(store, config, first);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(await store.getJob(job.id)).toMatchObject({
        status: "failed",
        errorCode: "PROVIDER_NETWORK",
      });
      expect(await store.ledger.balance(user.id, defaults)).toMatchObject({
        spent: 0,
        reserved: 0,
      });
      expect([...store.ledger.calls.values()][0]?.outcome?.status).toBe(
        "unknown",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("aborts an in-flight provider call when the user cancels", async () => {
    const store = new MemoryStore();
    const user = await store.upsertUser("44", "Canceller");
    const job = await store.createJob({
      userId: user.id,
      source,
      targetWiki: "fa",
      selection: { lead: true, sections: {} },
      sections: [],
      sourceHtml: "<p>Hello world.</p>",
      replaceExisting: false,
    });
    const claimed = await store.claimNextJob("worker-test", 60);
    if (!claimed) throw new Error("Expected a claimed job");
    let providerStarted = false;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string | URL | Request, init?: RequestInit) => {
        if (!String(input).includes("openrouter.ai"))
          throw new Error(`Unexpected fetch ${input}`);
        providerStarted = true;
        void store.requestCancel(job.id, user.id);
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(new Error("cancelled")),
            { once: true },
          );
        });
      }),
    );
    try {
      await processJob(store, { ...config, aiRequestTimeoutMs: 5000 }, claimed);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(providerStarted).toBe(true);
    expect([...store.ledger.calls.values()][0]?.outcome?.status).toBe(
      "unknown",
    );
    expect(await store.ledger.balance(user.id, defaults)).toMatchObject({
      reserved: 0,
      spent: 0,
    });
    expect((await store.getJob(job.id))?.status).toBe("cancelled");
  });

  it("stores a safe provider error without upstream content", async () => {
    const store = new MemoryStore();
    const user = await store.upsertUser("45", "ErrorTester");
    const job = await store.createJob({
      userId: user.id,
      source,
      targetWiki: "fa",
      selection: { lead: true, sections: {} },
      sections: [],
      sourceHtml: "<p>Hello world.</p>",
      replaceExisting: false,
    });
    const claimed = await store.claimNextJob("worker-test", 60);
    if (!claimed) throw new Error("Expected a claimed job");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        if (String(input).includes("openrouter.ai")) {
          return new Response(
            JSON.stringify({ error: { message: "secret article content" } }),
            { status: 429 },
          );
        }
        throw new Error(`Unexpected fetch ${input}`);
      }),
    );
    try {
      await processJob(store, { ...config, chunkRetries: 0 }, claimed);
    } finally {
      vi.unstubAllGlobals();
    }
    expect((await store.getJob(job.id))?.status).toBe("failed");
    const stored = JSON.stringify({
      job: await store.getJob(job.id),
      chunks: await store.getChunks(job.id),
      events: await store.listEvents(job.id, 0, 100),
    });
    expect(stored).not.toContain("secret article content");
    expect([...store.ledger.calls.values()][0]?.outcome?.status).toBe(
      "rejected",
    );
  });

  it("does not repeat a whole chunk after two invalid individual responses", async () => {
    const store = new MemoryStore();
    const user = await store.upsertUser("46", "FallbackTester");
    const job = await store.createJob({
      userId: user.id,
      source,
      targetWiki: "fa",
      selection: { lead: true, sections: {} },
      sections: [],
      sourceHtml: "<p>Hello world.</p>",
      replaceExisting: false,
    });
    const claimed = await store.claimNextJob("worker-test", 60);
    if (!claimed) throw new Error("Expected a claimed job");
    const providerCalls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        if (!String(input).includes("openrouter.ai")) {
          throw new Error(`Unexpected fetch ${input}`);
        }
        const body = JSON.parse(String(init?.body)) as {
          messages: { role: string; content: string }[];
        };
        const sourceText = body.messages[1]?.content ?? "";
        providerCalls.push(sourceText);
        const translatedText = sourceText.startsWith("[[PERSEUS CHUNK")
          ? (sourceText.split("\n")[0] ?? "")
          : "[[SEGMENT 1]]\nسلام";
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: translatedText } }],
          }),
          { status: 200 },
        );
      }),
    );
    try {
      await processJob(store, { ...config, chunkRetries: 3 }, claimed);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(providerCalls).toHaveLength(3);
    expect(providerCalls[0]).toContain("[[PERSEUS CHUNK");
    expect(providerCalls[1]).not.toContain("[[PERSEUS CHUNK");
    expect(providerCalls[2]).toBe(providerCalls[1]);
    expect((await store.getJob(job.id))?.status).toBe("failed");
    expect((await store.getChunks(job.id))[0]?.attempts).toBe(1);
    const events = await store.listEvents(job.id, 0, 100);
    expect(events.some((event) => event.code === "CHUNK_RETRY")).toBe(false);
    expect(JSON.stringify(events)).not.toContain("Hello world.");
  });
});

describe("durable segment recovery", () => {
  it("limits model calls across missing units while checkpointing each successful repair", async () => {
    const store = new MemoryStore();
    const user = await store.upsertUser("64", "Budget");
    const job = await store.createJob({
      userId: user.id,
      source,
      targetWiki: "fa",
      selection: { lead: true, sections: {} },
      sections: [],
      sourceHtml: "<p>First</p><p>Second</p><p>Third</p>",
      replaceExisting: false,
    });
    const claimed = await store.claimNextJob("budget", 60);
    if (!claimed) throw new Error("Missing claim");
    const requests: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const input = JSON.parse(String(init.body)).messages[1].content;
      requests.push(input);
      const content =
        requests.length === 1
          ? `${input.split("\n")[0]}\n[[SEGMENT 1]]\nاولی`
          : "دومی";
      return Response.json({ choices: [{ message: { content } }] });
    });
    try {
      await processJob(store, { ...config, chunkRetries: 1 }, claimed);
      expect(requests).toEqual([expect.stringContaining("First"), "Second"]);
      expect(await store.getJob(job.id)).toMatchObject({
        status: "failed",
        translatedUnits: 2,
        totalUnits: 3,
      });
      expect((await store.getChunks(job.id))[0]?.translated).toHaveLength(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it.each(["retry", "finalize", "broken-output", "budget"])(
    "preserves successful units during %s",
    async (mode) => {
      const store = new MemoryStore();
      const user = await store.upsertUser("62", "Recovery");
      const job = await store.createJob({
        userId: user.id,
        source,
        targetWiki: "fa",
        selection: { lead: true, sections: {} },
        sections: [],
        sourceHtml: "<p>First sentence.</p><p>Second sentence.</p>",
        replaceExisting: false,
      });
      let secondRun = false;
      const calls: string[] = [];
      vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
        if (url.includes("openrouter.ai")) {
          const input = JSON.parse(String(init.body)).messages[1].content;
          calls.push(input);
          const content = secondRun
            ? "دومی"
            : input.startsWith("[[PERSEUS")
              ? input.split("\n")[0] +
                "\n[[SEGMENT 1]]\nاولی\n[[SEGMENT 2]]\n⟪*99⟫"
              : "⟪*99⟫";
          return Response.json({
            choices: [{ message: { content } }],
            usage: { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3 },
          });
        }
        if (!url.includes("transform/html/to/wikitext"))
          throw new Error("unexpected request");
        const html = JSON.parse(String(init.body)).html;
        expect(html).toContain("اولی");
        const completed = calls.length === 3;
        expect(html).toContain(completed ? "دومی" : "Second sentence.");
        return new Response(
          mode === "broken-output"
            ? "اولی"
            : completed
              ? "اولی دومی"
              : "اولی Second sentence.",
        );
      });
      try {
        const first = await store.claimNextJob("first", 60);
        if (!first) throw new Error("no job");
        // Simulate the shared budget being spent between batch and repair.
        if (mode === "budget") {
          const reserve = store.ledger.reserve.bind(store.ledger);
          vi.spyOn(store.ledger, "reserve").mockImplementation((call, policy) =>
            reserve(
              call,
              call.kind === "repair"
                ? { ...policy, dailyCostMicros: 0 }
                : policy,
            ),
          );
        }
        await processJob(store, config, first);
        const blocked = mode === "budget";
        if (blocked)
          expect((await store.getJob(job.id))?.errorCode).toBe(
            "SERVICE_BUDGET_EXHAUSTED",
          );
        expect(calls).toHaveLength(blocked ? 1 : 2);
        if (!blocked) expect(calls[1]).not.toContain("First sentence.");
        expect(await store.getJob(job.id)).toMatchObject({
          status: "failed",
          translatedUnits: 1,
          failedChunks: 1,
        });
        const [partial] = await store.getChunks(job.id);
        expect(partial?.translated).toHaveLength(1);
        expect(partial?.usage?.totalTokens).toBe(blocked ? 3 : 6);
        expect(await store.ledger.balance(user.id, defaults)).toMatchObject({
          spent: 0,
          reserved: 0,
        });
        expect(
          [...store.ledger.calls.values()].map((entry) => entry.call.kind),
        ).toEqual(blocked ? ["chunk"] : ["chunk", "repair"]);
        secondRun = true;
        await store.resetFailedChunks(job.id, mode !== "retry");
        const next = await store.claimNextJob("next", 60);
        if (!next) throw new Error("no job");
        await processJob(store, config, next);
        const result = await store.getJob(job.id);
        expect(await store.ledger.balance(user.id, defaults)).toMatchObject({
          spent: mode === "retry" ? 3 : 0,
          reserved: 0,
        });
        if (mode === "retry") {
          expect(calls.slice(2)).toEqual(["Second sentence."]);
          expect(result).toMatchObject({
            status: "completed",
            resultMeta: { quality: "complete" },
          });
          expect((await store.getChunks(job.id))[0]?.usage?.totalTokens).toBe(
            9,
          );
        } else {
          expect(calls).toHaveLength(blocked ? 1 : 2);
          if (mode === "broken-output") {
            expect(result).toMatchObject({
              status: "completed",
              resultMeta: { quality: "unverified", textOnly: true },
              resultWikitext: expect.stringContaining("Second sentence."),
            });
          } else {
            expect(result).toMatchObject({
              status: "completed",
              resultMeta: { quality: "partial", fallbackIds: ["text-2"] },
            });
            expect(result?.resultWikitext).toContain("Second sentence.");
            if (mode === "finalize") {
              const app = createApp({ store, config });
              await store.createSession(
                user.id,
                sha256("test-session"),
                new Date(Date.now() + 60000),
              );
              const headers = {
                Authorization: "Bearer test-session",
                Origin: "https://en.wikipedia.org",
              };
              const path = `/v1/jobs/${job.id}`;
              const file = await app.request(`${path}/output/article.wiki`, {
                headers,
              });
              expect(file.headers.get("X-Perseus-Output-Quality")).toBe(
                "partial",
              );
              expect(await file.text()).toContain("اولی Second sentence.");
              const retry = await app.request(`${path}/retry`, {
                method: "POST",
                headers,
              });
              expect(retry.status).toBe(202);
              const resumed = await store.claimNextJob("resume", 60);
              if (!resumed) throw new Error("Missing retry claim");
              await processJob(store, config, resumed);
              expect(calls.slice(2)).toEqual(["Second sentence."]);
              expect(await store.getJob(job.id)).toMatchObject({
                status: "completed",
                resultMeta: { quality: "complete" },
                resultWikitext: expect.stringContaining("اولی دومی"),
              });
              expect(
                await store.ledger.balance(user.id, defaults),
              ).toMatchObject({ spent: 3, reserved: 0 });
            }
          }
        }
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );
});

it("rebuilds list-backed definitions from the pinned source before accepting a complete result", async () => {
  const store = new MemoryStore();
  const user = await store.upsertUser("123", "Reference test");
  const sourceHtml = `<p>Hello world.<sup typeof="mw:Extension/ref" data-mw='{"name":"ref","attrs":{"name":"x"},"body":{"id":"body-x"}}'></sup></p><div typeof="mw:Extension/references"><span id="body-x" class="mw-reference-text">Original book</span></div>`;
  const job = await store.createJob({
    userId: user.id,
    source,
    targetWiki: "fa",
    selection: { lead: true, sections: {} },
    sections: [],
    sourceHtml,
    replaceExisting: false,
  });
  const provider = mockFetch("");
  let transforms = 0;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (!url.includes("transform/html/to/wikitext")) return provider(url, init);
    transforms++;
    const html = JSON.parse(String(init.body)).html;
    const restored =
      html.includes("Original book") && !html.includes("id&quot;:&quot;body-x");
    return new Response(
      "Hello world." +
        (restored ? "<ref name=x>Original book</ref>" : "<ref name=x/>") +
        "\n<references />",
    );
  });
  try {
    const claimed = await store.claimNextJob("worker", 60);
    if (!claimed) throw new Error("Missing claim");
    await processJob(store, config, claimed);
    expect(await store.getJob(job.id)).toMatchObject({
      status: "completed",
      resultMeta: { quality: "complete" },
      resultWikitext: expect.stringContaining("Original book"),
    });
    expect(transforms).toBe(2);
    expect(provider).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
