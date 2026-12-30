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
import { log } from "../util/log.js";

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
            httpStatus?: number;
            providerCode?: number;
            requestId?: string;
            reason?: string;
            transport?: string;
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
      const status = meta?.status;
      if (
        outcome.status !== "invalid" &&
        !(status && status >= 400 && status < 500 && status !== 408) &&
        provider?.category !== "ConfigurationError"
      )
        outcome.status = "unknown";
      if (provider?.category !== "ProviderError") throw unavailable();
      const failure = providerFailure(
        status,
        meta?.reason,
        meta?.transport,
        meta?.finish,
      );
      log("worker", "error", "provider_failure", {
        jobId: scope.jobId,
        chunkId: scope.chunkId,
        callId: call.id,
        model: config.model,
        code: failure.code,
        httpStatus: meta?.httpStatus,
        providerCode: meta?.providerCode,
        requestId: meta?.requestId,
        reason: meta?.reason,
        settlement: outcome.status,
      });
      throw failure;
    }
  };
  return { dispatch, finish };
}

function providerFailure(
  status?: number,
  reason?: string,
  transport?: string,
  finish?: string,
) {
  if (transport === "timeout")
    return new ApiError(
      504,
      "PROVIDER_TIMEOUT",
      "The provider response deadline expired. Usage is unconfirmed.",
    );
  if (transport)
    return new ApiError(
      503,
      "PROVIDER_NETWORK",
      "The provider connection failed. Usage is unconfirmed.",
    );
  if (finish === "length")
    return new ApiError(
      502,
      "OUTPUT_LIMIT",
      "The translation exceeded the model output budget. Select less text.",
    );
  if (finish === "content_filter")
    return new ApiError(
      422,
      "PROVIDER_FILTERED",
      "The provider blocked this content.",
    );
  if (status === 401)
    return new ApiError(
      503,
      "PROVIDER_AUTH",
      "Provider authentication failed. Contact the maintainer.",
    );
  if (status === 403)
    return new ApiError(
      503,
      "PROVIDER_ACCESS",
      "The provider denied access to this request.",
    );
  if (status === 402)
    return new ApiError(
      503,
      "PROVIDER_CREDITS",
      "Provider credits or spending limit exhausted. Contact the maintainer.",
    );
  if (status === 404 || reason === "model_unavailable")
    return new ApiError(
      503,
      "MODEL_UNAVAILABLE",
      "No available provider route for the configured model. Contact the maintainer.",
    );
  if (status === 400 || status === 422 || reason === "unsupported_parameter")
    return new ApiError(
      503,
      "PROVIDER_PARAMETERS",
      "The provider rejected the request parameters. Check model capabilities and token limits.",
    );
  if (status === 429)
    return new ApiError(
      429,
      "PROVIDER_RATE_LIMIT",
      "Provider rate limit reached. Try again later.",
    );
  if (status === 408 || status === 504)
    return new ApiError(
      504,
      "PROVIDER_GATEWAY_TIMEOUT",
      "The provider timed out. Try again later.",
    );
  if (status && [500, 502, 503].includes(status))
    return new ApiError(
      503,
      "PROVIDER_TEMPORARY",
      "Temporary provider failure. Try again later.",
    );
  if (status)
    return new ApiError(
      503,
      "PROVIDER_REJECTED",
      "The provider rejected this request. Contact the maintainer.",
    );
  return new ApiError(
    502,
    "PROVIDER_MALFORMED",
    "The provider returned an empty, incomplete or malformed translation.",
  );
}
