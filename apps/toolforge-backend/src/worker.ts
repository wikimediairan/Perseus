import "./runtime/dom.js";

import { loadConfig } from "./config.js";
import { MariaStore } from "./db/mariaStore.js";
import { processJob } from "./jobs/processor.js";
import { newWorkerId } from "./util/ids.js";
import { errorCode, log } from "./util/log.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const store = new MariaStore(config);
  await store.init();

  const workerId = newWorkerId();
  let stopping = false;
  let lastExpirySweep = 0;
  let lastPurge = 0;

  const shutdown = (signal: string): void => {
    log("worker", "info", "shutdown", { workerId, signal });
    stopping = true;
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  log("worker", "info", "started", { workerId, model: config.model });

  while (!stopping) {
    const now = Date.now();

    if (now - lastExpirySweep > 10 * 60_000) {
      lastExpirySweep = now;
      try {
        await store.ledger.sweep(config.jobMetadataRetentionDays);
        const expired = await store.expireJobs(new Date());
        if (expired > 0) {
          log("worker", "info", "expired_jobs", { workerId, count: expired });
        }
      } catch (error) {
        log("worker", "error", "expiry_failed", {
          workerId,
          code: errorCode(error),
        });
      }
    }

    if (now - lastPurge > 60 * 60_000) {
      lastPurge = now;
      try {
        const purged = await store.purgeExpiredPayloads(new Date());
        const cutoff = new Date(
          Date.now() - config.jobMetadataRetentionDays * 86_400_000,
        );
        const removed = await store.purgeOldJobs(cutoff);
        if (purged > 0) {
          log("worker", "info", "purged_chunks", { workerId, count: purged });
        }
        if (removed > 0) {
          log("worker", "info", "purged_jobs", { workerId, count: removed });
        }
      } catch (error) {
        log("worker", "error", "purge_failed", {
          workerId,
          code: errorCode(error),
        });
      }
    }

    let jobId: string | undefined;
    try {
      const job = await store.claimNextJob(workerId, config.workerLeaseSeconds);
      if (!job) {
        await new Promise((resolve) =>
          setTimeout(resolve, config.workerPollMs),
        );
        continue;
      }

      jobId = job.id;
      const started = performance.now();
      log("worker", "info", "claimed", { workerId, jobId });
      await processJob(store, config, job);
      const result = await store.getJobSummary(jobId);
      log(
        "worker",
        result?.status === "failed" ? "error" : "info",
        "finished",
        {
          workerId,
          jobId,
          status: result?.status ?? "missing",
          code: result?.errorCode ?? undefined,
          durationMs: Math.round(performance.now() - started),
        },
      );
    } catch (error) {
      log("worker", "error", "loop_failed", {
        workerId,
        jobId,
        code: errorCode(error),
      });
      await new Promise((resolve) => setTimeout(resolve, config.workerPollMs));
    }
  }

  await store.close();
  log("worker", "info", "stopped", { workerId });
}

main().catch((error) => {
  log("worker", "error", "fatal", { code: errorCode(error) });
  process.exitCode = 1;
});
