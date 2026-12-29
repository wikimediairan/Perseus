import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";
import { MemoryLedger } from "../src/db/quota.js";
import { meterChunk } from "../src/jobs/meteredProvider.js";
import { defaults, estimate, settlement } from "../src/quota.js";

const env = {
  PUBLIC_BASE_URL: "https://test.example",
  DB_HOST: "test",
  DB_USER: "test",
  DB_NAME: "test",
};
const config = loadConfig(env);
const scope = { userId: "a", jobId: "job", chunkId: "1", claimOwner: "worker" };
const request = {
  sourceText: "Hello",
  systemPrompt: "Translate",
  targetLanguage: "fa" as const,
};
const hold = {
  ...scope,
  ...estimate(request, defaults),
  kind: "chunk" as const,
  model: config.model,
  id: "r1",
};
const usage = {
  promptTokens: 10,
  completionTokens: 20,
  totalTokens: 30,
  cost: 0.00005,
};

afterEach(() => vi.useRealTimers());

describe("credit policy", () => {
  it("rejects unsafe settings and honors an emergency zero budget", () => {
    expect(() => loadConfig({ ...env, MAX_CALL_COST_MICROS: "-1" })).toThrow();
    expect(() => loadConfig({ ...env, MAX_OUTPUT_TOKENS: "2.5" })).toThrow();
    expect(
      loadConfig({ ...env, DAILY_SERVICE_COST_MICROS: "0" }).quota
        ?.dailyCostMicros,
    ).toBe(0);
  });

  it("counts multibyte prompts, caps output and rounds cost up in microdollars", () => {
    expect(
      estimate(
        { ...request, systemPrompt: "س" },
        { ...defaults, maxOutputTokens: 100, promptUsdPerMillion: 0.3 },
      ),
    ).toEqual({ tokens: 235, outputLimit: 100, micros: 541 });
  });

  it.each([
    [{ dailyTokens: 1 }, "TOKEN_QUOTA_EXHAUSTED"],
    [{ dailyProviderTokens: 1 }, "SERVICE_BUDGET_EXHAUSTED"],
    [{ dailyCostMicros: 1 }, "SERVICE_BUDGET_EXHAUSTED"],
    [{ maxCostMicros: 1 }, "CALL_COST_LIMIT"],
  ] as const)(
    "never dispatches when %o is insufficient",
    async (limits, code) => {
      const ledger = new MemoryLedger(() => true);
      const meter = meterChunk(
        ledger,
        { ...config, quota: { ...defaults, ...limits } },
        scope,
      );
      const send = vi.fn();
      await expect(
        meter.dispatch("chunk", request, send),
      ).rejects.toMatchObject({ code });
      expect(send).not.toHaveBeenCalled();
      expect(ledger.calls.size).toBe(0);
    },
  );

  it("uses a single service budget across users and keeps missing usage against it", async () => {
    const ledger = new MemoryLedger(() => true);
    const policy = { ...defaults, dailyCostMicros: hold.micros };
    await ledger.reserve(hold, policy);
    await expect(
      ledger.reserve({ ...hold, id: "r2", userId: "b" }, policy),
    ).rejects.toMatchObject({ code: "SERVICE_BUDGET_EXHAUSTED" });
    await ledger.settle(hold.id, { status: "accepted" });
    expect(await ledger.balance("a", policy)).toMatchObject({
      reserved: 0,
      spent: 0,
      serviceAvailable: false,
    });
    expect(await ledger.balance("b", policy)).toMatchObject({
      reserved: 0,
      spent: 0,
      serviceAvailable: false,
    });
  });

  it("keeps the original UTC budget for a response after midnight", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-04T23:59:59Z"));
    const ledger = new MemoryLedger(() => true);
    await ledger.reserve(hold, defaults);
    expect(await ledger.balance("a", defaults)).toMatchObject({
      reserved: hold.tokens,
      resetsAt: "2026-03-05T00:00:00.000Z",
    });
    vi.advanceTimersByTime(2000);
    await ledger.settle(hold.id, { status: "accepted", usage });
    expect(await ledger.balance("a", defaults)).toMatchObject({
      reserved: 0,
      spent: 0,
      resetsAt: "2026-03-06T00:00:00.000Z",
    });
  });

  it("funds repairs from the service and absorbs overages beyond the hold", () => {
    const outcome = { status: "accepted" as const, usage };
    expect(settlement({ ...hold, kind: "repair" }, outcome)).toEqual({
      charged: 0,
      exposure: 30,
      micros: 50,
    });
    expect(settlement({ ...hold, tokens: 10 }, outcome)).toEqual({
      charged: 10,
      exposure: 30,
      micros: 50,
    });
    expect(
      settlement(hold, { status: "accepted", reportedCost: 0.00005 }),
    ).toEqual({ charged: 0, exposure: hold.tokens, micros: 50 });
    expect(settlement(hold, { status: "unknown" })).toEqual({
      charged: 0,
      exposure: hold.tokens,
      micros: hold.micros,
    });
    expect(settlement(hold, { status: "rejected" })).toEqual({
      charged: 0,
      exposure: 0,
      micros: 0,
    });
  });

  it("holds until persistence and releases the unspent difference exactly once", async () => {
    const ledger = new MemoryLedger(() => true);
    const meter = meterChunk(ledger, config, scope);
    await meter.dispatch("chunk", request, async () => {
      expect(await ledger.balance("a", defaults)).toMatchObject({
        reserved: hold.tokens,
        spent: 0,
      });
      return { translatedText: "سلام", usage };
    });
    expect(await ledger.balance("a", defaults)).toMatchObject({
      reserved: hold.tokens,
      spent: 0,
    });
    await meter.finish(true, true);
    await meter.finish(true, true);
    expect(await ledger.balance("a", defaults)).toMatchObject({
      reserved: 0,
      spent: 30,
      available: defaults.dailyTokens - 30,
    });
    expect(await ledger.balance("b", defaults)).toMatchObject({ spent: 0 });
  });

  it("does not charge a response lost before the checkpoint", async () => {
    const ledger = new MemoryLedger(() => true);
    const meter = meterChunk(ledger, config, scope);
    await meter.dispatch("chunk", request, async () => ({
      translatedText: "سلام",
      usage,
    }));
    await meter.finish(false);
    expect(await ledger.balance("a", defaults)).toMatchObject({
      reserved: 0,
      spent: 0,
    });
    expect([...ledger.calls.values()][0]?.outcome?.usage).toEqual(usage);
  });

  it("records an unexpected provider overrun and stops new calls for the job", async () => {
    const ledger = new MemoryLedger(() => true);
    const meter = meterChunk(ledger, config, scope);
    await meter.dispatch("chunk", request, async () => ({
      translatedText: "سلام",
      usage: { ...usage, cost: 0.1 },
    }));
    await expect(meter.finish(true, true)).rejects.toMatchObject({
      code: "CALL_COST_LIMIT",
    });
    expect([...ledger.calls.values()][0]?.outcome?.usage?.cost).toBe(0.1);
  });

  it("fails closed if the credit database is unavailable", async () => {
    const ledger = new MemoryLedger(() => true);
    vi.spyOn(ledger, "reserve").mockRejectedValue(new Error("db offline"));
    const send = vi.fn();
    await expect(
      meterChunk(ledger, config, scope).dispatch("chunk", request, send),
    ).rejects.toMatchObject({ code: "QUOTA_UNAVAILABLE" });
    expect(send).not.toHaveBeenCalled();
  });
});
