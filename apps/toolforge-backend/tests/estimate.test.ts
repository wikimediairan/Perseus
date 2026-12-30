import "../src/runtime/dom.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";
import { MemoryStore } from "../src/db/memoryStore.js";
import { createApp } from "../src/http/app.js";
import { processJob } from "../src/jobs/processor.js";
import { buildSections } from "../src/perseus/sections.js";
import { defaults } from "../src/quota.js";
import { sha256 } from "../src/util/ids.js";

const page = { wiki: "enwiki", title: "Example", revisionId: 101 };
const body = { source: page, targetWiki: "fa" };
const intro = "Introductory paragraph.";
const longHtml = `<p>${"Alpha ".repeat(310)}</p><p>${"Bravo ".repeat(310)}</p>`;
const html = `<p>${intro}</p><h2>History</h2><p>${"Old history. ".repeat(180)}</p><h3>Recent</h3><p>Modern era.</p>`;
const config = loadConfig({
  PUBLIC_BASE_URL: "https://test.example",
  PERSEUS_MODEL: "deepseek/deepseek-v4-pro",
  DB_HOST: "test",
  DB_USER: "test",
  DB_NAME: "test",
  OPENROUTER_API_KEY: "mock",
});
afterEach(() => vi.unstubAllGlobals());

async function fixture(content = html) {
  const store = new MemoryStore();
  const user = await store.upsertUser("123", "Reader");
  await store.createSession(
    user.id,
    sha256("token"),
    new Date(Date.now() + 60000),
  );
  const quota = { ...defaults };
  const app = createApp({ store, config: { ...config, quota } });
  const media = vi.fn(async (url: string) => {
    if (url.includes("en.wikipedia.org/w/api.php"))
      return Response.json({
        query: {
          pages: [{ pageid: 1, title: page.title, lastrevid: 101, ns: 0 }],
        },
      });
    if (url.includes("/revision/101/html")) return new Response(content);
    throw new Error("Unexpected network request");
  });
  vi.stubGlobal("fetch", media);
  function post(payload: object = body, path = "/v1/estimate") {
    return app.request(path, {
      method: "POST",
      headers: {
        Authorization: "Bearer token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
  }
  async function quote(payload: object = body) {
    const response = await post(payload);
    expect(response.status).toBe(200);
    return (await response.json()) as {
      estimate: {
        totalTokens: number;
        inputTokens: number;
        outputTokens: number;
        chunks: number;
        units: number;
        estimatedCostMicros: number;
        largestHold: number;
        requiredTokens: number;
        status: string;
        remainingTokens: number;
      };
      quota: { available: number };
    };
  }
  return { store, user, app, post, quote, quota, media };
}

describe("translation estimates", () => {
  it("uses the chosen lead, branch and own-text flags with no model, credit or job side effects", async () => {
    const { store, user, quote, media } = await fixture();
    const section = buildSections(html).tree[0];
    if (!section) throw new Error("Missing heading");
    const full = await quote();
    const subset = await quote({
      ...body,
      selection: {
        lead: false,
        sections: { [section.id]: { selected: true, ownText: false } },
      },
    });
    const withLead = await quote({
      ...body,
      selection: {
        lead: true,
        sections: { [section.id]: { selected: true, ownText: false } },
      },
    });
    expect(subset.estimate.totalTokens).toBeLessThan(
      withLead.estimate.totalTokens,
    );
    expect(withLead.estimate.totalTokens).toBeLessThan(
      full.estimate.totalTokens,
    );
    expect(full.estimate.estimatedCostMicros).toBeGreaterThan(
      subset.estimate.estimatedCostMicros,
    );
    expect(full.estimate.totalTokens).toBe(
      full.estimate.inputTokens + full.estimate.outputTokens,
    );
    expect(full.estimate.remainingTokens).toBe(
      full.quota.available - full.estimate.totalTokens,
    );
    expect(JSON.stringify(full)).not.toContain(intro);
    expect(JSON.stringify(full)).not.toMatch(
      /providerTokens|serviceMicros|systemPrompt/,
    );
    expect(await store.listRecentJobs(user.id, 10)).toHaveLength(0);
    expect(store.ledger.calls.size).toBe(0);
    expect(
      media.mock.calls.every(([url]) =>
        url.startsWith("https://en.wikipedia.org/"),
      ),
    ).toBe(true);
  });

  it("reuses revision HTML while checking current metadata, and reloads HTML before creation", async () => {
    const { quote, media, post } = await fixture("<p>Hello.</p>");
    await quote();
    await quote();
    const htmlLoads = () =>
      media.mock.calls.filter(([url]) => url.includes("/revision/"));
    expect(htmlLoads()).toHaveLength(1);
    expect(
      media.mock.calls.filter(([url]) => url.includes("/w/api.php")),
    ).toHaveLength(2);
    media.mockResolvedValueOnce(
      Response.json({
        query: {
          pages: [{ pageid: 1, title: page.title, lastrevid: 102, ns: 0 }],
        },
      }),
    );
    expect((await post()).status).toBe(409);
    expect((await post(body, "/v1/jobs")).status).toBe(202);
    expect(htmlLoads()).toHaveLength(2);
  });

  it.each(["fa", "tg"])(
    "matches the real %s worker hold including the prompt and protocol",
    async (targetWiki) => {
      const { quote, post, store } = await fixture("<p>Hello.</p>");
      const payload = { ...body, targetWiki };
      const { estimate } = await quote(payload);
      expect(estimate.status).toBe("fits");
      expect((await post(payload, "/v1/jobs")).status).toBe(202);
      const job = await store.claimNextJob("w", 60);
      if (!job) throw new Error("Missing claim");
      vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
        if (url.includes("openrouter.ai")) {
          const content = JSON.parse(String(init.body)).messages[1].content;
          return Response.json({
            choices: [{ message: { content } }],
            usage: {
              prompt_tokens: 200,
              completion_tokens: 10,
              total_tokens: 210,
              cost: 0.0001,
            },
          });
        }
        if (url.includes("transform/html/to/wikitext"))
          return new Response("Hello.");
        throw new Error("Unexpected fetch");
      });
      await processJob(store, config, job);
      expect((await store.getJob(job.id))?.status).toBe("completed");
      const [entry] = [...store.ledger.calls.values()];
      expect(estimate.largestHold).toBe(entry?.call.tokens);
      expect(estimate.requiredTokens).toBe(entry?.call.tokens);
      expect(estimate.estimatedCostMicros).toBeLessThanOrEqual(
        entry?.call.micros ?? 0,
      );
    },
  );

  it("projects sequential reservations and asks before risking a partial result", async () => {
    const { post, quote, quota, store, user } = await fixture(longHtml);
    const { estimate } = await quote();
    expect(estimate.chunks).toBe(2);
    expect(estimate.requiredTokens).toBeGreaterThan(estimate.largestHold);
    expect(estimate.requiredTokens).toBeLessThan(2 * estimate.largestHold);
    quota.dailyTokens = estimate.requiredTokens;
    expect((await quote()).estimate.status).toBe("fits");
    quota.dailyTokens--;
    expect((await quote()).estimate).toMatchObject({
      status: "risk",
      shortfall: 1,
    });
    const rejected = await post(body, "/v1/jobs");
    expect(rejected.status).toBe(409);
    expect(await rejected.json()).toMatchObject({
      error: { code: "ESTIMATE_CONFIRMATION_REQUIRED" },
    });
    expect(await store.getActiveJob(user.id)).toBeNull();
    expect(
      (await post({ ...body, acceptQuotaRisk: true }, "/v1/jobs")).status,
    ).toBe(202);
  });

  it("includes live holds and spend and checks again before replacing an existing job", async () => {
    const { store, user, post, quote, quota } = await fixture("<p>Hello.</p>");
    const { estimate } = await quote();
    quota.dailyTokens = estimate.largestHold + 10;
    await post(body, "/v1/jobs");
    const job = await store.claimNextJob("w", 60);
    if (!job?.leaseOwner) throw new Error("Missing claim");
    await store.saveChunkPlan(job.id, job.leaseOwner, [
      {
        id: "chunk-1",
        fingerprint: "12345678",
        units: [{ nodeId: "a", sourceText: "Hello." }],
      },
    ]);
    await store.markChunkTranslating(job.id, job.leaseOwner, "chunk-1");
    await store.ledger.reserve(
      {
        id: "hold",
        userId: user.id,
        jobId: job.id,
        chunkId: "chunk-1",
        claimOwner: job.leaseOwner,
        model: config.model,
        kind: "chunk",
        tokens: 100,
        micros: 300,
        outputLimit: 50,
      },
      quota,
    );
    expect(await quote()).toMatchObject({
      estimate: { blockedBy: "TOKEN_QUOTA_EXHAUSTED" },
      quota: { reserved: 100, spent: 0 },
    });
    await store.ledger.settle("hold", {
      status: "accepted",
      usage: {
        promptTokens: 10,
        completionTokens: 10,
        totalTokens: 20,
        cost: 0.00003,
      },
    });
    await store.updateJob(job.id, {
      status: "completed",
      resultWikitext: "old",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    });
    const result = await post(
      { ...body, replaceExisting: true, acceptQuotaRisk: true },
      "/v1/jobs",
    );
    expect(result.status).toBe(429);
    expect(await result.json()).toMatchObject({
      error: {
        code: "TOKEN_QUOTA_EXHAUSTED",
        details: { quota: { spent: 20, reserved: 0 } },
      },
    });
    expect(await store.getJob(job.id)).toMatchObject({
      status: "completed",
      resultWikitext: "old",
    });
  });

  it("applies service and call limits without disclosing global balances", async () => {
    const { quote, quota, post } = await fixture();
    quota.dailyCostMicros = 1;
    expect((await quote()).estimate).toMatchObject({
      status: "blocked",
      blockedBy: "SERVICE_BUDGET_EXHAUSTED",
    });
    quota.dailyCostMicros = defaults.dailyCostMicros;
    quota.maxCostMicros = 1;
    expect((await quote()).estimate).toMatchObject({
      status: "blocked",
      blockedBy: "CALL_COST_LIMIT",
    });
    expect(
      (await post({ ...body, acceptQuotaRisk: true }, "/v1/jobs")).status,
    ).toBe(413);
    quota.maxCostMicros = defaults.maxCostMicros;
    quota.maxOutputTokens = 1;
    expect((await quote()).estimate).toMatchObject({
      status: "risk",
      outputLimited: true,
    });
  });

  it("rejects anonymous, stale and empty requests", async () => {
    const { app, media, post } = await fixture("<p>Hello.</p>");
    expect((await app.request("/v1/estimate", { method: "POST" })).status).toBe(
      401,
    );
    expect(media).not.toHaveBeenCalled();
    for (const [request, code] of [
      [{ ...body, source: { ...page, revisionId: 100 } }, "SOURCE_CHANGED"],
      [
        { ...body, selection: { lead: false, sections: {} } },
        "EMPTY_SELECTION",
      ],
      [
        {
          ...body,
          selection: { sections: { stale: { ownText: true, selected: true } } },
        },
        "SELECTION_MISMATCH",
      ],
    ] as const) {
      expect(await (await post(request)).json()).toMatchObject({
        error: { code },
      });
    }
  });
});
