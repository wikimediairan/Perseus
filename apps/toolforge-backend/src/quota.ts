import {
  getModelProfile,
  type RequestDispatcher,
  type TranslationRequest,
  type TranslationUsage,
} from "@perseus/core";
import { ApiError } from "./util/errors.js";

export const permanentFailures = [
  "PROVIDER_AUTH",
  "PROVIDER_ACCESS",
  "PROVIDER_CREDITS",
  "PROVIDER_PARAMETERS",
  "PROVIDER_FILTERED",
  "MODEL_UNAVAILABLE",
  "PROVIDER_REJECTED",
  "OUTPUT_LIMIT",
];
export const budgetStops = [
  ...permanentFailures,
  "PROVIDER_RATE_LIMIT",
  "PROVIDER_TEMPORARY",
  "PROVIDER_GATEWAY_TIMEOUT",
  "PROVIDER_NETWORK",
  "PROVIDER_TIMEOUT",
  "PROVIDER_MALFORMED",
  "TOKEN_QUOTA_EXHAUSTED",
  "SERVICE_BUDGET_EXHAUSTED",
  "CALL_COST_LIMIT",
  "QUOTA_UNAVAILABLE",
  "PROVIDER_UNCERTAIN",
];
export const partialErrors = [
  "CHUNKS_FAILED",
  "PARTIAL_GENERATION_FAILED",
  ...budgetStops,
];

export const defaults = {
  dailyTokens: 100_000,
  dailyProviderTokens: 150_000,
  dailyCostMicros: 10_000_000,
  maxCostMicros: 50_000,
  maxOutputTokens: 8192,
  promptUsdPerMillion: 1,
  completionUsdPerMillion: 5,
};
export type QuotaPolicy = typeof defaults;
export type CallKind = Parameters<RequestDispatcher>[0];

export function effectiveQuotaPolicy(
  policy: QuotaPolicy,
  model?: string,
): QuotaPolicy {
  const profile = getModelProfile(model);
  if (!profile) return policy;
  return {
    ...policy,
    maxOutputTokens: Math.min(policy.maxOutputTokens, profile.maxOutputTokens),
  };
}

export interface Reservation {
  id: string;
  userId: string;
  jobId: string;
  chunkId: string;
  claimOwner: string;
  model: string;
  kind: CallKind;
  tokens: number;
  micros: number;
  outputLimit: number;
}
export interface Outcome {
  status: "accepted" | "invalid" | "rejected" | "unknown";
  usage?: TranslationUsage;
  generationId?: string;
  reportedCost?: number;
}

export function costMicros(input: number, output: number, policy: QuotaPolicy) {
  return Math.ceil(
    input * policy.promptUsdPerMillion +
      output * policy.completionUsdPerMillion,
  );
}

export function requestBudget(
  request: TranslationRequest,
  policy: QuotaPolicy,
) {
  // Conservative UTF-8 estimate plus chat framing. Provider tokenization varies.
  const sourceBytes = Buffer.byteLength(request.sourceText);
  const input = Buffer.byteLength(request.systemPrompt) + sourceBytes + 128;
  const outputLimit = Math.min(
    policy.maxOutputTokens,
    Math.max(1024, 2 * sourceBytes + 512),
  );
  return {
    tokens: input + outputLimit,
    micros: costMicros(input, outputLimit, policy),
    outputLimit,
  };
}

export function estimate(request: TranslationRequest, policy: QuotaPolicy) {
  const budget = requestBudget(request, policy);
  if (budget.micros > policy.maxCostMicros) {
    throw new ApiError(
      413,
      "CALL_COST_LIMIT",
      "This request exceeds the per-call cost limit.",
    );
  }
  return budget;
}

export function quotaView(
  policy: QuotaPolicy,
  day: string,
  spent: number,
  reserved: number,
  exposure: number,
  serviceMicros: number,
) {
  return {
    limit: policy.dailyTokens,
    spent,
    reserved,
    available: Math.max(0, policy.dailyTokens - spent - reserved),
    resetsAt: new Date(Date.parse(`${day}T00:00:00Z`) + 86400000).toISOString(),
    serviceAvailable:
      exposure < policy.dailyProviderTokens &&
      serviceMicros < policy.dailyCostMicros,
  };
}
export type QuotaView = ReturnType<typeof quotaView>;

export function requireCredit(view: QuotaView, tokens = 1) {
  if (tokens > view.available)
    throw new ApiError(
      429,
      "TOKEN_QUOTA_EXHAUSTED",
      "Insufficient available tokens for this reservation.",
      { quota: view, required: tokens },
    );
  if (!view.serviceAvailable) throw budgetError();
}
export function budgetError() {
  return new ApiError(
    429,
    "SERVICE_BUDGET_EXHAUSTED",
    "The service budget cannot cover this call.",
  );
}

export function settlement(
  hold: Pick<Reservation, "kind" | "tokens" | "micros">,
  outcome: Outcome,
) {
  const { usage } = outcome;
  const cost = usage?.cost ?? outcome.reportedCost;
  const rejected =
    !usage && cost === undefined && outcome.status === "rejected";
  const charged =
    usage && outcome.status === "accepted" && hold.kind !== "repair"
      ? Math.min(hold.tokens, usage.totalTokens)
      : 0;
  // A missing bill cannot be interpreted as a free request.
  const micros = rejected
    ? 0
    : cost === undefined
      ? hold.micros
      : Math.ceil(cost * 1_000_000);
  const exposure = rejected ? 0 : (usage?.totalTokens ?? hold.tokens);
  return { charged, micros, exposure };
}

// Service balances are internal. Only return the account's quota and a decision to the client.
export interface BudgetSnapshot {
  quota: QuotaView;
  providerTokens: number;
  serviceMicros: number;
}
export interface Ledger {
  snapshot(userId: string, policy: QuotaPolicy): Promise<BudgetSnapshot>;
  balance(userId: string, policy: QuotaPolicy): Promise<QuotaView>;
  reserve(call: Reservation, policy: QuotaPolicy): Promise<void>;
  settle(id: string, outcome: Outcome): Promise<void>;
}

export function utcDay() {
  return new Date().toISOString().slice(0, 10);
}
