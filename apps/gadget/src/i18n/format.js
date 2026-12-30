import { messages, msg } from "./messages.js";

const warningRules = [
  [/منابع لازم از بخش‌های حذف/, "recovered"],
  [/^Redirect resolution/, "redirectWarning"],
  [/^Citation name /, "duplicateCitation"],
  [/^Reference to citation /, "missingCitation"],
  [/defined but never referenced/, "unusedCitation"],
  [/^Custom user prompt/, "ignoredPrompt"],
  [/citation|registry/i, "citationWarning"],
];
export function warningText(value) {
  const match = warningRules.find(([pattern]) => pattern.test(value));
  return msg(match?.[1] ?? "warning");
}

export function eventText(event) {
  if (event.level === "warn" && event.code.startsWith("STAGE_"))
    return warningText(event.message);
  const match = /Resolved (\d+\/\d+) (links|categories)/i.exec(event.message);
  if (match) return msg(match[2].toLowerCase(), match[1]);
  const keys = {
    JOB_STARTED: "parsing",
    JOB_COMPLETED: "completed",
    CHUNK_FAILED: "chunkFail",
    CHUNK_RETRY: "retrying",
    CHUNK_TRANSLATED: "translated",
    JOB_FAILED: "failed",
    GENERATING: "generating",
    JOB_RETRY_REQUESTED: "retrying",
    DRAFT_READY: "unverified",
    PARTIAL_READY: "partial",
    PARTIAL_REQUESTED: "finalizing_partial",
    JOB_CANCEL_REQUESTED: "cancelRequested",
    JOB_CANCELLED: "cancelled",
    "STAGE_PARSE-WITH-PARSOID": "parsing",
    STAGE_TRANSLATION: "translating",
    "STAGE_GENERATE-WIKITEXT": "generating",
  };
  return msg(
    Object.hasOwn(keys, event.code)
      ? keys[event.code]
      : event.level === "warn"
        ? "warning"
        : "processing",
  );
}

export function quotaMessage(quota) {
  const number = (value) => value.toLocaleString("en");
  const reset = new Date(quota.resetsAt).toLocaleString("en", {
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    msg(
      "quota",
      number(quota.limit),
      number(quota.available),
      number(quota.reserved),
      number(quota.spent),
      reset,
    ) + (quota.serviceAvailable ? "" : ` ${msg("noBudget").trim()}`)
  );
}

export function errorText(error) {
  const code = error?.code === "UNAUTHORIZED" ? "INVALID_SESSION" : error?.code;
  if (
    typeof code === "string" &&
    /^[A-Z_]+$/.test(code) &&
    Object.hasOwn(messages, code)
  )
    return msg(code);
  if (error && error.name === "AbortError") {
    return msg("slow");
  }
  if (error && error.name === "NotAllowedError") {
    return msg("clipboard");
  }
  if (error instanceof TypeError) {
    return msg("connection");
  }
  return msg("failure");
}

export function deliveryMessage(job) {
  if (job.outputQuality === "unverified") {
    return msg(
      job.textOnly ? "textOnlyReview" : "draftReview",
      job.fallbackCount ?? 0,
    );
  }
  if (job.outputQuality === "partial") {
    const remaining =
      job.fallbackCount ?? job.counts.totalUnits - job.counts.translatedUnits;
    return msg("partialReview", remaining);
  }
  return msg("review");
}

export function stageText(stage) {
  return [
    "queued",
    "parsing",
    "translating",
    "generating",
    "finalizing_partial",
    "partial",
    "unverified",
    "completed",
    "failed",
    "cancelling",
    "cancelled",
    "retrying",
    "expired",
  ].includes(stage)
    ? msg(stage)
    : msg("processing");
}

export function estimateAdvice(estimate) {
  if (estimate.blockedBy === "TOKEN_QUOTA_EXHAUSTED") {
    return msg("hold", estimate.largestHold.toLocaleString("en"));
  }
  if (estimate.blockedBy) return errorText({ code: estimate.blockedBy });
  const warnings = [];
  if (estimate.shortfall)
    warnings.push(msg("short", estimate.shortfall.toLocaleString("en")));
  if (estimate.serviceRisk) warnings.push(msg("budgetRisk"));
  if (estimate.outputLimited) warnings.push(msg("lengthRisk"));
  return warnings.join(" ") || msg("fits");
}
