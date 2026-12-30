import { catalogs, msg } from "./messages.js";

const warningRules = [
  [/منابع لازم از بخش‌های حذف/, "recovered"],
  [/^Redirect resolution/, "redirectWarning"],
  [/^Citation name /, "duplicateCitation"],
  [/^Reference to citation /, "missingCitation"],
  [/defined but never referenced/, "unusedCitation"],
  [/^Custom user prompt/, "ignoredPrompt"],
  [/citation|registry/i, "citationWarning"],
];
export function warningText(value, lang) {
  const match = warningRules.find(([pattern]) => pattern.test(value));
  return msg(lang, match?.[1] ?? "warning");
}

export function eventText(event, lang) {
  if (event.level === "warn" && event.code.startsWith("STAGE_"))
    return warningText(event.message, lang);
  const match = /Resolved (\d+\/\d+) (links|categories)/i.exec(event.message);
  if (match) return msg(lang, match[2].toLowerCase(), match[1]);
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
    lang,
    Object.hasOwn(keys, event.code)
      ? keys[event.code]
      : event.level === "warn"
        ? "warning"
        : "processing",
  );
}

export function quotaMessage(quota, lang = "fa") {
  const number = (value) => value.toLocaleString(lang);
  const reset = new Date(quota.resetsAt).toLocaleString(lang, {
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    msg(
      lang,
      "quota",
      number(quota.limit),
      number(quota.available),
      number(quota.reserved),
      number(quota.spent),
      reset,
    ) + (quota.serviceAvailable ? "" : ` ${msg(lang, "noBudget").trim()}`)
  );
}

export function errorText(error, lang = "fa") {
  const code = error?.code === "UNAUTHORIZED" ? "INVALID_SESSION" : error?.code;
  if (
    typeof code === "string" &&
    /^[A-Z_]+$/.test(code) &&
    Object.hasOwn(catalogs.en, code)
  )
    return msg(lang, code);
  if (error && error.name === "AbortError") {
    return msg(lang, "slow");
  }
  if (error && error.name === "NotAllowedError") {
    return msg(lang, "clipboard");
  }
  if (error instanceof TypeError) {
    return msg(lang, "connection");
  }
  return msg(lang, "failure");
}

export function deliveryMessage(job, lang = "fa") {
  if (job.outputQuality === "unverified") {
    return msg(
      lang,
      job.textOnly ? "textOnlyReview" : "draftReview",
      job.fallbackCount ?? 0,
    );
  }
  if (job.outputQuality === "partial") {
    const remaining =
      job.fallbackCount ?? job.counts.totalUnits - job.counts.translatedUnits;
    return msg(lang, "partialReview", remaining);
  }
  return msg(lang, "review");
}

export function stageText(stage, lang = "fa") {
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
    ? msg(lang, stage)
    : msg(lang, "processing");
}

export function estimateAdvice(estimate, lang = "fa") {
  if (estimate.blockedBy === "TOKEN_QUOTA_EXHAUSTED") {
    return msg(lang, "hold", estimate.largestHold.toLocaleString(lang));
  }
  if (estimate.blockedBy) return errorText({ code: estimate.blockedBy }, lang);
  const warnings = [];
  if (estimate.shortfall)
    warnings.push(msg(lang, "short", estimate.shortfall.toLocaleString(lang)));
  if (estimate.serviceRisk) warnings.push(msg(lang, "budgetRisk"));
  if (estimate.outputLimited) warnings.push(msg(lang, "lengthRisk"));
  return warnings.join(" ") || msg(lang, "fits");
}
