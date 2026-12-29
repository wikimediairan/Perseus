import {
  PerseusError,
  type RequestDispatcher,
  type TranslationUsage,
} from "@perseus/core";
import type { AppConfig } from "../config.js";
import {
  defaults,
  effectiveQuotaPolicy,
  estimate,
  type Ledger,
  type Outcome,
  type Reservation,
} from "../quota.js";
import { ApiError, isApiError } from "../util/errors.js";
import { newId } from "../util/ids.js";

function unavailable() {
  return new ApiError(
    503,
    "QUOTA_UNAVAILABLE",
    "Could not confirm the reservation or settlement.",
  );
}

// One dispatcher per sequential chunk. A successful response is still provisional
// until the processor confirms a durable, validated checkpoint.
export function meterChunk(
  ledger: Ledger,
  config: AppConfig,
  scope: Pick<Reservation, "userId" | "jobId" | "claimOwner" | "chunkId">,
) {
  const policy = effectiveQuotaPolicy(config.quota ?? defaults, config.model);
  let pending: { call: Reservation; outcome: Outcome } | undefined;
  async function finish(saved: boolean, complete = false) {
    if (!pending) return;
    const { call, outcome } = pending;
    pending = undefined;
    if (saved && (complete || call.kind !== "chunk"))
      outcome.status = "accepted";
    try {
      await ledger.settle(call.id, outcome);
    } catch {
      throw unavailable();
    }
    const cost = outcome.usage?.cost ?? outcome.reportedCost;
    if (cost !== undefined && cost > policy.maxCostMicros / 1_000_000) {
      throw new ApiError(
        503,
        "CALL_COST_LIMIT",
        "The provider reported a cost above the call limit. Further calls stopped.",
      );
    }
  }

  const dispatch: RequestDispatcher = async (kind, request, send) => {
    if (pending) throw unavailable();
    const call: Reservation = {
      ...scope,
      ...estimate(request, policy),
      kind,
      id: newId(),
      model: config.model,
    };
    try {
      await ledger.reserve(call, policy);
    } catch (error) {
      if (isApiError(error)) throw error;
      throw unavailable();
    }
    const outcome: Outcome = { status: "rejected" };
    pending = { call, outcome };
    request.signal?.throwIfAborted();
    try {
      const result = await send({
        ...request,
        limits: {
          maxTokens: call.outputLimit,
          promptUsdPerMillion: policy.promptUsdPerMillion,
          completionUsdPerMillion: policy.completionUsdPerMillion,
        },
      });
      outcome.status = "invalid";
      outcome.usage = result.usage;
      outcome.reportedCost = result.reportedCost;
      outcome.generationId = result.generationId;
      return result;
    } catch (error) {
      const provider = error instanceof PerseusError ? error : undefined;
      const meta = provider?.context as
        | {
            status?: number;
            finish?: string;
            usage?: TranslationUsage;
            generationId?: string;
            reportedCost?: number;
          }
        | undefined;
      outcome.usage = meta?.usage;
      outcome.reportedCost = meta?.reportedCost;
      outcome.generationId = meta?.generationId;
      if (meta?.usage || meta?.reportedCost !== undefined)
        outcome.status = "invalid";
      if (meta?.status === 404) {
        throw new ApiError(
          503,
          "MODEL_UNAVAILABLE",
          "The configured model has no available provider route.",
        );
      }
      if (meta?.status && [400, 401, 402, 403, 422].includes(meta.status)) {
        throw new ApiError(
          503,
          "PROVIDER_REJECTED",
          "The provider rejected the request. Check the model, credentials and billing.",
        );
      }
      if (meta?.finish === "length") {
        throw new ApiError(
          502,
          "OUTPUT_LIMIT",
          "The provider exhausted the output budget without completing the translation.",
        );
      }
      if (
        outcome.status !== "invalid" &&
        provider?.category !== "ConfigurationError" &&
        meta?.status !== 429
      ) {
        outcome.status = "unknown";
        throw new ApiError(
          503,
          "PROVIDER_UNCERTAIN",
          "Provider usage could not be confirmed. Automatic retries stopped.",
        );
      }
      throw error;
    }
  };
  return { dispatch, finish };
}
