import {
  type Chunk,
  computeChunkFingerprint,
  getModelProfile,
  segmentProblem,
} from "@perseus/core";
import type { AppConfig } from "../config.js";
import type { Store } from "../db/store.js";
import type {
  ChunkPlan,
  ChunkRecord,
  JobRecord,
  TranslatedChunkRecord,
} from "../domain/types.js";
import {
  assemble,
  createTranslator,
  type PreparedArticle,
  planSelectedArticle,
  prepareSelectedArticle,
} from "../perseus/flow.js";
import { selectSections } from "../perseus/sections.js";
import {
  validateFinalWikitext,
  validateTranslatedChunk,
} from "../perseus/validate.js";
import { budgetStops } from "../quota.js";
import { ApiError, isApiError } from "../util/errors.js";
import { JobLogger } from "../util/jobLogger.js";
import { addHours } from "../util/time.js";
import { domainFromWiki } from "../wikimedia/client.js";

import { meterChunk } from "./meteredProvider.js";

const MAX_EVENT_MESSAGE = 1000;

class ClaimLost extends Error {}

function requireClaim(written: boolean): void {
  if (!written) throw new ClaimLost("The worker no longer owns this job.");
}

class LeaseKeeper {
  private timer: NodeJS.Timeout | null = null;
  lost = false;

  constructor(
    private readonly store: Store,
    private readonly jobId: string,
    private readonly workerId: string,
    private readonly leaseSeconds: number,
    private readonly onLost: () => void,
  ) {}

  start(): void {
    const intervalMs = Math.max(
      1500,
      Math.floor((this.leaseSeconds * 1000) / 3),
    );
    this.timer = setInterval(() => {
      void this.store
        .renewLease(this.jobId, this.workerId, this.leaseSeconds)
        .then((ok) => {
          if (!ok) {
            this.lost = true;
            this.onLost();
          }
        })
        .catch(() => {
          this.lost = true;
          this.onLost();
        });
    }, intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

function errorMessage(error: unknown): string {
  if (isApiError(error)) return error.message;
  const category = (error as { category?: string } | null)?.category;
  if (category === "ProviderError")
    return "The provider could not complete the translation.";
  if (category === "GenerationError") return "Wikitext generation failed.";
  if (category === "TranslationError")
    return "The translation response could not be accepted.";
  if (category === "MergeError")
    return "Translated content could not be merged.";
  return "Translation processing failed. Please retry or contact the maintainer.";
}

function isRetryable(error: unknown): boolean {
  if (isApiError(error)) {
    return [
      "PROVIDER_RATE_LIMIT",
      "PROVIDER_TEMPORARY",
      "PROVIDER_GATEWAY_TIMEOUT",
    ].includes(error.code);
  }

  const category = (error as { category?: string } | null)?.category;
  const retryable = (error as { context?: { retryable?: boolean } } | null)
    ?.context?.retryable;
  if (retryable === false) return false;
  if (category === "ChunkIdentityError") return false;
  if (category === "ConfigurationError" || category === "InputError") {
    return false;
  }
  return true;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function uniqueWarnings(warnings: string[]): string[] {
  return [...new Set(warnings.filter(Boolean))].slice(0, 50);
}

function chunkPlan(chunks: Chunk[]): ChunkPlan[] {
  return chunks.map((chunk) => ({
    id: chunk.id,
    units: chunk.units.map((unit) => ({
      nodeId: unit.nodeId,
      sourceText: unit.sourceText,
    })),
    fingerprint: computeChunkFingerprint(chunk),
  }));
}

function samePlan(stored: ChunkRecord[], planned: ChunkPlan[]): boolean {
  if (stored.length !== planned.length) return false;
  for (const [i, left] of stored.entries()) {
    const right = planned[i];
    if (
      !right ||
      left.chunkId !== right.id ||
      left.fingerprint !== right.fingerprint ||
      left.ordinal !== i
    ) {
      return false;
    }
  }
  return true;
}

// Last resort when Parsoid returns no usable article. Keep ordered prose
// inert, since it no longer has the link, citation or template context.
function recoverText(translations: TranslatedChunkRecord[]): string {
  const paragraphs = translations
    .flatMap((chunk) =>
      chunk.units.map((unit) =>
        unit.translatedText.replace(/⟪(?:\*|\/)?\d+⟫/g, " ").trim(),
      ),
    )
    .filter(Boolean);
  if (!paragraphs.length)
    throw new ApiError(422, "OUTPUT_EMPTY", "No usable text remains.");
  return validateFinalWikitext(
    paragraphs
      .map(
        (text) =>
          `<nowiki>${text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</nowiki>`,
      )
      .join("\n\n"),
  );
}

async function generateOutput(
  prepared: PreparedArticle,
  translations: TranslatedChunkRecord[],
  target: JobRecord["targetWiki"],
  logger: JobLogger,
  allowDraft: boolean,
  rebuild: () => Promise<{ fresh: PreparedArticle; source: Element }>,
) {
  const stage = logger.forStage("generate-wikitext");
  let draft: { text: string; issue: string } | undefined;

  async function generate(article: PreparedArticle, source?: Element) {
    let candidate = "";
    try {
      const text = await assemble(
        article.ir,
        article.chunks,
        translations,
        target,
        stage,
        article.needsReferencesList,
        {
          source,
          onCandidate: (value) => {
            candidate = value;
          },
        },
      );
      return {
        wikitext: validateFinalWikitext(text, translations),
        validationIssue: null,
        textOnly: false,
      };
    } catch (error) {
      // Preserve a structurally suspect candidate only if it includes all
      // requested prose. A later transform can fail or return less content.
      if (
        allowDraft &&
        candidate &&
        isApiError(error) &&
        error.code === "OUTPUT_STRUCTURE_LOSS"
      ) {
        try {
          draft = {
            text: validateFinalWikitext(candidate, translations),
            issue: error.message,
          };
        } catch (validationError) {
          if (!isApiError(validationError)) throw validationError;
        }
      }
      throw error;
    }
  }

  try {
    return await generate(prepared);
  } catch (error) {
    if (!isRecoverableGenerationError(error)) throw error;
    if (!allowDraft && !isApiError(error)) throw error;
    // Merge mutates the document. Rebuild once from the pinned source,
    // without link resolution or model calls.
    const { fresh, source } = await rebuild();
    try {
      const result = await generate(fresh, source);
      logger.info("Rebuilt wikitext from the saved source and translations.");
      return result;
    } catch (secondError) {
      if (!allowDraft || !isRecoverableGenerationError(secondError))
        throw error;
      const validationIssue =
        draft?.issue ??
        "Text only. Wikitext reconstruction failed. Links, templates, references and layout are missing.";
      const text = draft?.text ?? recoverText(translations);
      return {
        wikitext: `<!-- UNVERIFIED DRAFT: ${validationIssue} Compare with the source before use. -->\n${text}`,
        validationIssue,
        textOnly: !draft,
      };
    }
  }
}

function isRecoverableGenerationError(error: unknown) {
  if (isApiError(error)) return error.code.startsWith("OUTPUT_");
  const category = (error as { category?: string } | null)?.category;
  return category === "GenerationError" || category === "MergeError";
}

function assembleTranslations(
  plans: ChunkPlan[],
  records: ChunkRecord[],
  keepSource: boolean,
) {
  const fallbackIds: string[] = [];
  const translations = plans.map((plan, index) => {
    const record = records[index];
    if (
      !record ||
      record.chunkId !== plan.id ||
      (!keepSource && record.status !== "translated")
    ) {
      throw new ApiError(
        409,
        "TRANSLATION_INCOMPLETE",
        "Missing or unfinished chunk.",
      );
    }
    const accepted = new Map(
      (record.translated ?? []).map((unit) => [unit.nodeId, unit]),
    );
    const units = plan.units.map((unit) => {
      const saved = accepted.get(unit.nodeId);
      if (
        saved &&
        (!keepSource ||
          (saved.sourceText === unit.sourceText &&
            !segmentProblem(unit.sourceText, saved.translatedText)))
      )
        return saved;
      if (!keepSource) {
        throw new ApiError(
          409,
          "TRANSLATION_INCOMPLETE",
          "A translated unit is missing.",
        );
      }
      fallbackIds.push(unit.nodeId);
      return { ...unit, translatedText: unit.sourceText };
    });
    return validateTranslatedChunk(plan, {
      id: plan.id,
      units,
      usage: record.usage ?? undefined,
    });
  });
  return { translations, fallbackIds };
}

async function isCancellationRequested(
  store: Store,
  job: JobRecord,
): Promise<boolean> {
  const latest = await store.getJobSummary(job.id);
  return Boolean(
    !latest ||
      latest.cancelRequestedAt ||
      latest.status === "cancelling" ||
      latest.status === "cancelled",
  );
}

async function cancelJob(
  store: Store,
  job: JobRecord,
  claimOwner: string,
  logger: JobLogger,
): Promise<void> {
  const finished = await store.finishCancelledJob(job.id, claimOwner);
  if (finished) logger.info("Job cancelled by the user");
  await logger.flush();
}

export async function processJob(
  store: Store,
  config: AppConfig,
  job: JobRecord,
): Promise<void> {
  // Preserve the explicit, no-model operation across a worker restart.
  const keepSource = job.stage === "finalizing_partial";
  const claimOwner = job.leaseOwner;
  if (!claimOwner) {
    throw new Error("A job must be claimed before processing.");
  }
  const logger = new JobLogger(async (level, code, message, data) => {
    await store.appendEvent(
      job.id,
      level,
      code,
      message.slice(0, MAX_EVENT_MESSAGE),
      data ?? null,
    );
  });
  const abortController = new AbortController();
  const keeper = new LeaseKeeper(
    store,
    job.id,
    claimOwner,
    config.workerLeaseSeconds,
    () => abortController.abort(),
  );
  keeper.start();
  let checkingCancellation = false;
  const cancellationTimer = setInterval(() => {
    if (checkingCancellation || abortController.signal.aborted) return;
    checkingCancellation = true;
    void isCancellationRequested(store, job)
      .then((requested) => {
        if (requested) abortController.abort();
      })
      .catch(() => undefined)
      .finally(() => {
        checkingCancellation = false;
      });
  }, 1000);
  cancellationTimer.unref();

  try {
    if (await isCancellationRequested(store, job)) {
      await cancelJob(store, job, claimOwner, logger);
      return;
    }

    if (!job.sourceHtml) {
      throw new ApiError(
        409,
        "SOURCE_UNAVAILABLE",
        "The source snapshot for this job is no longer available.",
      );
    }

    await store.appendEvent(
      job.id,
      "info",
      "JOB_STARTED",
      "Preparing the selected article.",
    );
    if (!keepSource)
      requireClaim(
        await store.updateJob(
          job.id,
          { stage: "parsing", progress: 2 },
          claimOwner,
        ),
      );

    const prepared = keepSource
      ? await planSelectedArticle(
          config,
          job.sourceHtml,
          job.sourceTitle,
          domainFromWiki(job.sourceWiki),
          job.selection,
          logger.forStage("parse-with-parsoid"),
        )
      : await prepareSelectedArticle(
          config,
          job.sourceHtml,
          job.sourceTitle,
          domainFromWiki(job.sourceWiki),
          job.targetWiki,
          job.selection,
          logger.forStage("parse-with-parsoid"),
        );

    const planned = chunkPlan(prepared.chunks);
    const stored = await store.getChunks(job.id);

    if (stored.length === 0 && !keepSource) {
      requireClaim(await store.saveChunkPlan(job.id, claimOwner, planned));
    } else if (!samePlan(stored, planned)) {
      throw new ApiError(
        409,
        "JOB_STALE",
        "The article structure changed since this job was created. Start a new translation job.",
      );
    }

    const chunks = prepared.chunks;
    const current = await store.getChunks(job.id);
    const totalChunks = chunks.length;
    const totalUnits = chunks.reduce(
      (sum, chunk) => sum + chunk.units.length,
      0,
    );

    let stop: ApiError | undefined;
    if (
      !keepSource &&
      current.some((record) => record.status !== "translated")
    ) {
      requireClaim(
        await store.updateJob(
          job.id,
          {
            stage: "translating",
            progress: 5,
            totalChunks,
            totalUnits,
            completedChunks: current.filter(
              (item) => item.status === "translated",
            ).length,
            failedChunks: 0,
          },
          claimOwner,
        ),
      );

      const translator = createTranslator(
        config,
        job.targetWiki,
        logger.forStage("translation"),
      );

      const maxAttempts = config.chunkRetries + 1;

      for (let index = 0; index < chunks.length; index++) {
        if (keeper.lost) return;
        if (await isCancellationRequested(store, job)) {
          await cancelJob(store, job, claimOwner, logger);
          return;
        }

        const chunk = chunks[index];
        const plannedChunk = planned[index];
        if (!chunk || !plannedChunk) {
          throw new ApiError(
            409,
            "CHUNK_PLAN_MISMATCH",
            `Chunk ${index + 1} is missing from the in-memory plan.`,
          );
        }
        const existing = current.find((item) => item.chunkId === chunk.id);
        if (!existing) {
          throw new ApiError(
            409,
            "CHUNK_PLAN_MISMATCH",
            `Chunk ${chunk.id} is missing from the persisted plan.`,
          );
        }
        if (existing.status === "translated") continue;

        let resume: TranslatedChunkRecord | undefined = existing.translated
          ? {
              id: chunk.id,
              units: existing.translated,
              usage: existing.usage ?? undefined,
            }
          : undefined;
        const meter = meterChunk(store.ledger, config, {
          userId: job.userId,
          jobId: job.id,
          chunkId: chunk.id,
          claimOwner,
        });
        let saved = false;
        // All model calls share one budget across transport and format retries.
        // Plain-text single-segment models issue one request per remaining unit.
        const remainingUnits = Math.max(
          0,
          chunk.units.length - (resume?.units.length ?? 0),
        );
        let requestsLeft = getModelProfile(config.model)
          ?.plainTextSegmentProtocol
          ? remainingUnits + config.chunkRetries
          : maxAttempts;

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          if (keeper.lost) return;
          if (await isCancellationRequested(store, job)) {
            await cancelJob(store, job, claimOwner, logger);
            return;
          }

          try {
            requireClaim(
              await store.markChunkTranslating(job.id, claimOwner, chunk.id),
            );
            const record = await translator.translateChunk(chunk, {
              signal: abortController.signal,
              timeoutMs: config.aiRequestTimeoutMs,
              dispatch: meter.dispatch,
              beforeRequest: () => {
                if (!requestsLeft) {
                  throw new ApiError(
                    409,
                    "REQUEST_LIMIT",
                    "Chunk request limit reached.",
                  );
                }
                requestsLeft--;
              },
              resume,
              checkpoint: async (progress) => {
                const added =
                  progress.units.length > (resume?.units.length ?? 0);
                requireClaim(
                  await store.saveChunkTranslation(
                    job.id,
                    claimOwner,
                    chunk.id,
                    progress,
                    existing.attempts + attempt,
                    true,
                  ),
                );
                resume = progress;
                await meter.finish(added);
              },
            });
            validateTranslatedChunk(plannedChunk, record);
            requireClaim(
              await store.saveChunkTranslation(
                job.id,
                claimOwner,
                chunk.id,
                record,
                existing.attempts + attempt,
              ),
            );
            saved = true;
            await meter.finish(true, true);
            await store.appendEvent(
              job.id,
              "info",
              "CHUNK_TRANSLATED",
              `Chunk ${index + 1} of ${totalChunks} translated.`,
              { chunkId: chunk.id, attempt },
            );
            break;
          } catch (failure) {
            let error = failure;
            try {
              await meter.finish(false);
            } catch (settlementError) {
              error = settlementError;
            }
            if (
              isApiError(error) &&
              budgetStops.includes(error.code) &&
              !isRetryable(error)
            )
              stop = error;
            if (saved) break; // A logging failure must never resubmit a committed translation.
            if (error instanceof ClaimLost) throw error;
            if (keeper.lost || abortController.signal.aborted) {
              if (await isCancellationRequested(store, job)) {
                await cancelJob(store, job, claimOwner, logger);
              }
              return;
            }
            const retryable = !stop && isRetryable(error);
            const willRetry =
              retryable && requestsLeft > 0 && attempt < maxAttempts;

            if (willRetry) {
              await store.appendEvent(
                job.id,
                "warn",
                "CHUNK_RETRY",
                `Chunk ${index + 1} failed; retrying.`,
                {
                  chunkId: chunk.id,
                  attempt,
                  error: errorMessage(error).slice(0, 300),
                },
              );
              await sleep(Math.min(8000, 500 * 2 ** (attempt - 1)));
              continue;
            }

            if (isApiError(error) && error.code.startsWith("PROVIDER_"))
              stop = error;
            requireClaim(
              await store.markChunkFailed(
                job.id,
                claimOwner,
                chunk.id,
                errorMessage(error),
                existing.attempts + attempt,
              ),
            );
            await store.appendEvent(
              job.id,
              "error",
              "CHUNK_FAILED",
              `Chunk ${index + 1} failed after ${attempt} attempt(s).`,
              {
                chunkId: chunk.id,
                error: errorMessage(error).slice(0, 300),
                retryable,
              },
            );
            break;
          }
        }

        const refreshed = await store.getChunks(job.id);
        const completed = refreshed.filter(
          (item) => item.status === "translated",
        ).length;
        const failed = refreshed.filter(
          (item) => item.status === "failed",
        ).length;
        const translatedUnits = refreshed.reduce(
          (sum, item) => sum + (item.translated?.length ?? 0),
          0,
        );

        requireClaim(
          await store.updateJob(
            job.id,
            {
              completedChunks: completed,
              failedChunks: failed,
              translatedUnits,
              progress:
                totalChunks === 0
                  ? 5
                  : Math.round(5 + (90 * translatedUnits) / totalUnits),
            },
            claimOwner,
          ),
        );
        if (stop && translatedUnits < totalUnits) break;
      }
    }

    if (keeper.lost) return;
    if (await isCancellationRequested(store, job)) {
      await cancelJob(store, job, claimOwner, logger);
      return;
    }

    const finalChunks = await store.getChunks(job.id);
    const failedChunks = finalChunks.filter((item) => item.status === "failed");
    if (
      !keepSource &&
      (failedChunks.length > 0 ||
        (stop && finalChunks.some((c) => c.status !== "translated")))
    ) {
      const message =
        stop?.message ??
        `${failedChunks.length} chunk(s) failed. Use retry to process only the failed chunks.`;
      requireClaim(
        await store.updateJob(
          job.id,
          {
            status: "failed",
            stage: "failed",
            errorCode: stop?.code ?? "CHUNKS_FAILED",
            errorMessage: message,
            completedAt: new Date().toISOString(),
            expiresAt: addHours(
              new Date(),
              config.jobRetentionHours,
            ).toISOString(),
            leaseOwner: null,
            leaseExpiresAt: null,
            warnings: uniqueWarnings([
              ...prepared.warnings,
              ...logger.warnings,
              ...(job.warnings ?? []),
            ]),
          },
          claimOwner,
        ),
      );
      await store.appendEvent(job.id, "error", "JOB_FAILED", message);
      await logger.flush();
      return;
    }

    if (!keepSource)
      requireClaim(
        await store.updateJob(
          job.id,
          { stage: "generating", progress: 97 },
          claimOwner,
        ),
      );
    await store.appendEvent(
      job.id,
      "info",
      "GENERATING",
      keepSource
        ? "Generating a partial draft with untranslated source text."
        : "Generating wikitext.",
    );

    const { translations, fallbackIds } = assembleTranslations(
      planned,
      finalChunks,
      keepSource,
    );
    if (keepSource && fallbackIds.length >= totalUnits) {
      throw new ApiError(
        409,
        "PARTIAL_UNAVAILABLE",
        "No usable partial translation.",
      );
    }

    const { wikitext, validationIssue, textOnly } = await generateOutput(
      prepared,
      translations,
      job.targetWiki,
      logger,
      keepSource,
      async () => {
        if (keeper.lost || (await isCancellationRequested(store, job)))
          throw new ClaimLost();
        if (!job.sourceHtml)
          throw new ApiError(409, "SOURCE_UNAVAILABLE", "Source expired.");
        const original = selectSections(job.sourceHtml, job.selection);
        const fresh = await planSelectedArticle(
          config,
          job.sourceHtml,
          job.sourceTitle,
          domainFromWiki(job.sourceWiki),
          job.selection,
          logger.forStage("generate-wikitext"),
        );
        if (!samePlan(finalChunks, chunkPlan(fresh.chunks)))
          throw new ApiError(
            409,
            "JOB_STALE",
            "Saved translations no longer match the source.",
          );
        return { fresh, source: original.root };
      },
    );
    const quality = validationIssue
      ? "unverified"
      : fallbackIds.length
        ? "partial"
        : "complete";
    const completedAt = new Date();
    const expiresAt = addHours(completedAt, config.jobRetentionHours);
    const warnings = uniqueWarnings([
      ...(validationIssue ? [validationIssue] : []),
      ...prepared.warnings,
      ...logger.warnings,
      ...(job.warnings ?? []).filter(
        (warning) => warning !== job.resultMeta?.validationIssue,
      ),
    ]);

    requireClaim(
      await store.updateJob(
        job.id,
        {
          status: "completed",
          stage: quality === "complete" ? "completed" : quality,
          progress: keepSource
            ? Math.floor((100 * (totalUnits - fallbackIds.length)) / totalUnits)
            : 100,
          resultWikitext: wikitext,
          resultMeta: {
            quality,
            recoverable: quality !== "complete",
            textOnly,
            validationIssue,
            fallbackIds,
            model: config.model,
            targetWiki: job.targetWiki,
            source: {
              wiki: job.sourceWiki,
              title: job.sourceTitle,
              revisionId: job.sourceRevisionId,
              url: job.sourceUrl,
            },
            totalChunks,
            totalUnits,
            completedAt: completedAt.toISOString(),
            expiresAt: expiresAt.toISOString(),
          },
          warnings,
          errorCode: null,
          errorMessage: null,
          completedAt: completedAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
          sourceHtml: quality === "complete" ? null : job.sourceHtml,
          leaseOwner: null,
          leaseExpiresAt: null,
        },
        claimOwner,
      ),
    );
    await store.appendEvent(
      job.id,
      "info",
      validationIssue
        ? "DRAFT_READY"
        : fallbackIds.length
          ? "PARTIAL_READY"
          : "JOB_COMPLETED",
      validationIssue ??
        (fallbackIds.length
          ? "Partial draft prepared with source-language text."
          : "Wikitext is ready for human review."),
    );
    await logger.flush();
  } catch (error) {
    if (keeper.lost || error instanceof ClaimLost) {
      await cancelJob(store, job, claimOwner, logger);
      return;
    }
    if (await isCancellationRequested(store, job)) {
      await cancelJob(store, job, claimOwner, logger);
      return;
    }

    const message = errorMessage(error).slice(0, 1000);
    const code = keepSource
      ? "PARTIAL_GENERATION_FAILED"
      : isApiError(error)
        ? error.code
        : (error as { category?: string })?.category === "GenerationError"
          ? "GENERATION_FAILED"
          : "JOB_FAILED";
    const savedChunks = await store.getChunks(job.id);
    const failed = await store.updateJob(
      job.id,
      {
        status: "failed",
        stage: "failed",
        translatedUnits: savedChunks.reduce(
          (count, chunk) => count + (chunk.translated?.length ?? 0),
          0,
        ),
        completedChunks: savedChunks.filter(
          (chunk) => chunk.status === "translated",
        ).length,
        errorCode: code,
        errorMessage: message,
        completedAt: new Date().toISOString(),
        expiresAt: addHours(new Date(), config.jobRetentionHours).toISOString(),
        leaseOwner: null,
        leaseExpiresAt: null,
        warnings: uniqueWarnings([...(job.warnings ?? [])]),
      },
      claimOwner,
    );
    if (!failed) {
      await cancelJob(store, job, claimOwner, logger);
      return;
    }
    await store.appendEvent(job.id, "error", code, message);
    await logger.flush();
  } finally {
    clearInterval(cancellationTimer);
    keeper.stop();
  }
}
