import {
  buildChunkRequest,
  buildPlainSegmentRequest,
  type Chunk,
  DefaultPromptManager,
  getModelProfile,
  getTargetWiki,
  type TranslationRequest,
} from "@perseus/core";
import type { TargetWikiCode } from "../domain/types.js";
import {
  type BudgetSnapshot,
  costMicros,
  effectiveQuotaPolicy,
  type QuotaPolicy,
  requestBudget,
} from "../quota.js";

// Planning weights, not a model tokenizer. Count the protocol and instruction
// text too. Compact scripts often expand when translated to Persian or Tajik.
function textTokens(text: string, translated = false) {
  let quarters = 0;
  for (const char of text) {
    if (/\s/u.test(char)) quarters += 1;
    else if (
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(
        char,
      )
    )
      quarters += translated ? 8 : 4;
    else if (/[a-zA-Z0-9]/.test(char)) quarters += translated ? 2 : 1;
    else if (/\p{L}/u.test(char)) quarters += 2;
    else quarters += 3;
  }
  return Math.ceil(quarters / 4);
}

export function estimateTranslation(
  chunks: Chunk[],
  target: TargetWikiCode,
  policy: QuotaPolicy,
  snapshot: BudgetSnapshot,
  model?: string,
) {
  const wiki = getTargetWiki(target);
  const prompts = new DefaultPromptManager();
  const profile = getModelProfile(model);
  const effectivePolicy = effectiveQuotaPolicy(policy, model);
  let inputTokens = 0,
    outputTokens = 0,
    estimatedCostMicros = 0,
    units = 0;
  let largestHold = 0,
    largestCost = 0,
    requiredTokens = 0,
    requiredMicros = 0;
  let outputLimited = false;

  const accountRequest = (
    request: TranslationRequest,
    predictionText: string,
  ) => {
    const hold = requestBudget(request, effectivePolicy);
    // Previous calls have settled by the time the next one is reserved.
    requiredTokens = Math.max(
      requiredTokens,
      inputTokens + outputTokens + hold.tokens,
    );
    requiredMicros = Math.max(
      requiredMicros,
      estimatedCostMicros + hold.micros,
    );
    largestHold = Math.max(largestHold, hold.tokens);
    largestCost = Math.max(largestCost, hold.micros);
    const input =
      (request.systemPrompt ? 16 + textTokens(request.systemPrompt) : 8) +
      textTokens(request.sourceText);
    const predicted = textTokens(predictionText, true);
    const output = Math.min(predicted, hold.outputLimit);
    if (
      predicted > hold.outputLimit ||
      (profile && input + hold.outputLimit > profile.contextWindowTokens)
    ) {
      outputLimited = true;
    }
    inputTokens += input;
    outputTokens += output;
    estimatedCostMicros += costMicros(input, output, effectivePolicy);
  };

  for (const chunk of chunks) {
    if (profile?.plainTextSegmentProtocol) {
      for (const unit of chunk.units) {
        accountRequest(
          buildPlainSegmentRequest(unit.sourceText, wiki),
          unit.sourceText,
        );
      }
    } else {
      const request = buildChunkRequest(chunk, wiki, prompts);
      accountRequest(request, request.sourceText);
    }
    units += chunk.units.length;
  }

  const available = snapshot.quota.available;
  const serviceFits = (tokens: number, micros: number) =>
    tokens <= snapshot.providerTokens && micros <= snapshot.serviceMicros;
  const blockedBy =
    largestCost > effectivePolicy.maxCostMicros
      ? "CALL_COST_LIMIT"
      : largestHold > available
        ? "TOKEN_QUOTA_EXHAUSTED"
        : !serviceFits(largestHold, largestCost)
          ? "SERVICE_BUDGET_EXHAUSTED"
          : null;
  const shortfall = Math.max(0, requiredTokens - available);
  const serviceRisk = !serviceFits(requiredTokens, requiredMicros);
  const status = blockedBy
    ? "blocked"
    : shortfall || serviceRisk || outputLimited
      ? "risk"
      : "fits";
  const totalTokens = inputTokens + outputTokens;
  return {
    status,
    blockedBy,
    serviceRisk,
    outputLimited,
    chunks: chunks.length,
    units,
    inputTokens,
    outputTokens,
    totalTokens,
    estimatedCostMicros,
    largestHold,
    requiredTokens,
    shortfall,
    remainingTokens: Math.max(0, available - totalTokens),
  };
}
