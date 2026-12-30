import mysql from "mysql2/promise";
import { describe, expect, it } from "vitest";
import type { AppConfig } from "../src/config.js";
import { MariaStore } from "../src/db/mariaStore.js";
import type { SourcePage } from "../src/domain/types.js";
import { defaults } from "../src/quota.js";
import { newId } from "../src/util/ids.js";

const enabled = Boolean(process.env.PERSEUS_TEST_DB_NAME);

describe.skipIf(!enabled)(
  "MariaDB claim/cancel integration (disposable migrated DB)",
  () => {
    it("fences old workers, serializes cancellation, and cascades cleanup", async () => {
      const config: AppConfig = {
        publicBaseUrl: "https://perseus.test",
        port: 8000,
        db: {
          host: process.env.PERSEUS_TEST_DB_HOST ?? "127.0.0.1",
          port: Number(process.env.PERSEUS_TEST_DB_PORT ?? 3306),
          user: process.env.PERSEUS_TEST_DB_USER ?? "root",
          password: process.env.PERSEUS_TEST_DB_PASSWORD ?? "",
          database: process.env.PERSEUS_TEST_DB_NAME ?? "",
        },
        oauth: {
          clientId: "",
          clientSecret: "",
          redirectUri: "https://perseus.test/auth/callback",
          scope: "",
        },
        openRouterApiKey: "",
        model: "deepseek/deepseek-v4-pro",
        userAgent: "Perseus Test/0.1",
        jobRetentionHours: 24,
        jobMetadataRetentionDays: 30,
        maxArticleBytes: 2_000_000,
        maxChunks: 60,
        maxJobsPerDay: 10,
        chunkRetries: 0,
        aiRequestTimeoutMs: 120_000,
        workerPollMs: 100,
        workerLeaseSeconds: 60,
        sessionTtlDays: 30,
        oauthStateTtlMinutes: 10,
        gadgetCodeTtlSeconds: 120,
        corsExtraOrigins: [],
      };
      const firstStore = new MariaStore(config);
      const secondStore = new MariaStore(config);
      const connection = await mysql.createConnection(config.db);
      let userId: string | null = null;
      let otherId: string | null = null;
      try {
        await firstStore.init();
        await secondStore.init();
        const user = await firstStore.upsertUser(newId(), "IntegrationTester");
        userId = user.id;
        expect(user.language).toBeNull();
        await firstStore.setLanguage(user.id, "tg");
        expect((await secondStore.findUserById(user.id))?.language).toBe("tg");
        const source: SourcePage = {
          wiki: "enwiki",
          domain: "en.wikipedia.org",
          title: "Lease test",
          pageId: 11,
          revisionId: 22,
          url: "https://en.wikipedia.org/wiki/Lease_test",
          namespace: 0,
          redirect: false,
          disambiguation: false,
          fetchedAt: new Date().toISOString(),
        };
        const job = await firstStore.createJob({
          userId: user.id,
          source,
          targetWiki: "fa",
          selection: { lead: true, sections: {} },
          sections: [],
          sourceHtml: "<p>Hello.</p>",
          replaceExisting: false,
        });
        const first = await firstStore.claimNextJob("worker-a", 60);
        if (!first?.leaseOwner)
          throw new Error("First worker did not claim the job");
        expect(
          await firstStore.saveChunkPlan(job.id, first.leaseOwner, [
            {
              id: "chunk-1",
              fingerprint: "12345678",
              units: [
                { nodeId: "node-1", sourceText: "Hello." },
                { nodeId: "node-2", sourceText: "World." },
              ],
            },
          ]),
        ).toBe(true);
        const partial = {
          id: "chunk-1",
          units: [
            { nodeId: "node-1", sourceText: "Hello.", translatedText: "سلام" },
          ],
        };
        expect(
          await firstStore.markChunkTranslating(
            job.id,
            first.leaseOwner,
            "chunk-1",
          ),
        ).toBe(true);
        const [start] = await connection.query<mysql.RowDataPacket[]>(
          "SELECT committed_micros FROM service_budget WHERE budget_day=UTC_DATE()",
        );
        const baseline = Number(start[0]?.committed_micros ?? 0);
        const policy = {
          ...defaults,
          dailyTokens: 100,
          dailyCostMicros: baseline + 100,
        };
        const hold = {
          userId: user.id,
          jobId: job.id,
          chunkId: "chunk-1",
          claimOwner: first.leaseOwner,
          model: config.model,
          kind: "chunk" as const,
          tokens: 75,
          micros: 60,
          outputLimit: 30,
        };
        // Two independent user locks still contend for the same service funds.
        const other = await secondStore.upsertUser(newId(), "SecondTester");
        otherId = other.id;
        const otherJob = await secondStore.createJob({
          userId: other.id,
          source,
          targetWiki: "fa",
          selection: { lead: true, sections: {} },
          sections: [],
          sourceHtml: "<p>Hello.</p>",
          replaceExisting: false,
        });
        const peer = await secondStore.claimNextJob("peer", 60);
        if (!peer?.leaseOwner || peer.id !== otherJob.id)
          throw new Error("Missing peer claim");
        await secondStore.saveChunkPlan(peer.id, peer.leaseOwner, [
          {
            id: "chunk-1",
            fingerprint: "12345678",
            units: [{ nodeId: "node-1", sourceText: "Hello." }],
          },
        ]);
        await secondStore.markChunkTranslating(
          peer.id,
          peer.leaseOwner,
          "chunk-1",
        );
        const a = { ...hold, id: newId() };
        const b = {
          ...hold,
          id: newId(),
          jobId: peer.id,
          claimOwner: peer.leaseOwner,
          userId: other.id,
        };
        const race = await Promise.allSettled([
          firstStore.ledger.reserve(a, policy),
          secondStore.ledger.reserve(b, policy),
        ]);
        expect(race.filter((x) => x.status === "fulfilled")).toHaveLength(1);
        expect(race.find((x) => x.status === "rejected")).toMatchObject({
          reason: { code: "SERVICE_BUDGET_EXHAUSTED" },
        });
        await firstStore.ledger.settle(
          race[0].status === "fulfilled" ? a.id : b.id,
          { status: "rejected" },
        );
        await secondStore.requestCancel(peer.id, other.id);
        await secondStore.finishCancelledJob(peer.id, peer.leaseOwner);
        const ids = [newId(), newId()] as const;
        const results = await Promise.allSettled([
          firstStore.ledger.reserve({ ...hold, id: ids[0] }, policy),
          secondStore.ledger.reserve({ ...hold, id: ids[1] }, policy),
        ]);
        expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
        expect(results.find((x) => x.status === "rejected")).toMatchObject({
          reason: { code: "TOKEN_QUOTA_EXHAUSTED" },
        });
        const heldId = results[0].status === "fulfilled" ? ids[0] : ids[1];
        expect(await secondStore.ledger.balance(user.id, policy)).toMatchObject(
          { available: 25, reserved: 75, spent: 0 },
        );
        await expect(
          secondStore.ledger.reserve(
            { ...hold, id: newId(), kind: "repair" },
            policy,
          ),
        ).rejects.toMatchObject({ code: "SERVICE_BUDGET_EXHAUSTED" });
        const bill = {
          status: "accepted" as const,
          usage: {
            promptTokens: 10,
            completionTokens: 10,
            totalTokens: 20,
            cost: 0.00002,
          },
        };
        await Promise.all([
          firstStore.ledger.settle(heldId, bill),
          secondStore.ledger.settle(heldId, bill),
        ]);
        expect(await secondStore.ledger.balance(user.id, policy)).toMatchObject(
          { available: 80, reserved: 0, spent: 20 },
        );
        const orphan = newId();
        await secondStore.ledger.reserve({ ...hold, id: orphan }, policy);
        await connection.execute(
          "UPDATE model_calls SET created_at=UTC_TIMESTAMP(3)-INTERVAL 16 MINUTE WHERE id=?",
          [orphan],
        );
        await firstStore.ledger.sweep(30);
        await secondStore.ledger.settle(orphan, bill);
        expect(await secondStore.ledger.balance(user.id, policy)).toMatchObject(
          { available: 80, reserved: 0, spent: 20 },
        );
        const [budgets] = await connection.query(
          "SELECT committed_micros FROM service_budget WHERE budget_day=UTC_DATE()",
        );
        expect(budgets).toMatchObject([{ committed_micros: baseline + 80 }]);
        expect(
          await firstStore.saveChunkTranslation(
            job.id,
            first.leaseOwner,
            "chunk-1",
            partial,
            1,
            true,
          ),
        ).toBe(true);
        await firstStore.updateJob(job.id, {
          leaseExpiresAt: new Date(Date.now() - 1000).toISOString(),
        });
        const second = await secondStore.claimNextJob("worker-b", 60);
        if (!second?.leaseOwner)
          throw new Error("Second worker did not reclaim the job");
        expect(second.leaseOwner).not.toBe(first.leaseOwner);
        await expect(
          firstStore.ledger.reserve({ ...hold, id: newId() }, policy),
        ).rejects.toMatchObject({ code: "JOB_STALE" });
        expect(
          await firstStore.updateJob(
            job.id,
            { status: "completed" },
            first.leaseOwner,
          ),
        ).toBe(false);
        expect(
          await firstStore.markChunkTranslating(
            job.id,
            first.leaseOwner,
            "chunk-1",
          ),
        ).toBe(false);
        expect(
          await secondStore.markChunkTranslating(
            job.id,
            second.leaseOwner,
            "chunk-1",
          ),
        ).toBe(true);
        expect(
          await firstStore.saveChunkTranslation(
            job.id,
            first.leaseOwner,
            "chunk-1",
            partial,
            2,
            true,
          ),
        ).toBe(false);
        expect(
          await secondStore.markChunkFailed(
            job.id,
            second.leaseOwner,
            "chunk-1",
            "invalid",
            2,
          ),
        ).toBe(true);
        expect(
          await secondStore.updateJob(
            job.id,
            {
              status: "failed",
              errorCode: "TOKEN_QUOTA_EXHAUSTED",
              translatedUnits: 1,
              totalUnits: 2,
              failedChunks: 1,
              expiresAt: new Date(Date.now() + 3600000).toISOString(),
              leaseOwner: null,
              leaseExpiresAt: null,
            },
            second.leaseOwner,
          ),
        ).toBe(true);
        expect(await firstStore.resetFailedChunks(job.id, true)).toBe(0);
        await expect(
          secondStore.resetFailedChunks(job.id),
        ).rejects.toMatchObject({ code: "JOB_NOT_RETRYABLE" });
        const finalizer = await secondStore.claimNextJob("worker-c", 60);
        if (!finalizer?.leaseOwner)
          throw new Error("Missing partial finalization claim");
        expect(finalizer.stage).toBe("finalizing_partial");
        expect((await firstStore.getChunks(job.id))[0]).toMatchObject({
          status: "failed",
          translated: partial.units,
        });
        expect(
          await secondStore.updateJob(
            job.id,
            {
              status: "completed",
              stage: "partial",
              resultWikitext: "Saved draft",
              resultMeta: { quality: "partial", recoverable: true },
              expiresAt: new Date(Date.now() + 3600000).toISOString(),
              leaseOwner: null,
              leaseExpiresAt: null,
            },
            finalizer.leaseOwner,
          ),
        ).toBe(true);
        await expect(
          firstStore.resetFailedChunks(job.id, true),
        ).rejects.toMatchObject({ code: "JOB_NOT_RETRYABLE" });
        expect(await firstStore.resetFailedChunks(job.id)).toBe(1);
        const resumed = await firstStore.claimNextJob("worker-d", 60);
        if (!resumed?.leaseOwner) throw new Error("Missing retry claim");
        expect(resumed.resultWikitext).toBe("Saved draft");
        expect((await firstStore.getChunks(job.id))[0]?.translated).toEqual(
          partial.units,
        );
        expect((await firstStore.requestCancel(job.id, user.id))?.status).toBe(
          "cancelling",
        );
        expect(
          await secondStore.updateJob(
            job.id,
            { status: "completed" },
            finalizer.leaseOwner,
          ),
        ).toBe(false);
        expect(
          await secondStore.finishCancelledJob(job.id, resumed.leaseOwner),
        ).toBe(true);
        expect((await firstStore.getJob(job.id))?.status).toBe("cancelled");
      } finally {
        if (otherId)
          await connection.execute("DELETE FROM users WHERE id = ?", [otherId]);
        if (userId)
          await connection.execute("DELETE FROM users WHERE id = ?", [userId]);
        await connection.end();
        await firstStore.close();
        await secondStore.close();
      }
    });
  },
);
