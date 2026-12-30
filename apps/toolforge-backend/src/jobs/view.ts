import type {
  JobRecord,
  JobView,
  OutputQuality,
  SectionNode,
  SectionSelection,
} from "../domain/types.js";
import { permanentFailures } from "../quota.js";

export function outputQuality(job: JobRecord): OutputQuality {
  const quality = job.resultMeta?.quality;
  return quality === "partial" || quality === "unverified"
    ? quality
    : "complete";
}

export function toJobView(job: JobRecord): JobView {
  const quality = outputQuality(job);
  const retryableDraft =
    job.status === "completed" && job.resultMeta?.recoverable === true;
  const live = !job.expiresAt || Date.parse(job.expiresAt) > Date.now();
  const outputAvailable =
    (job.status === "completed" ||
      (job.status === "failed" && quality !== "complete")) &&
    job.resultWikitext !== null &&
    live;

  return {
    id: job.id,
    status: job.status,
    stage: job.stage,
    progress: job.progress,
    source: {
      wiki: job.sourceWiki,
      title: job.sourceTitle,
      pageId: job.sourcePageId,
      revisionId: job.sourceRevisionId,
      url: job.sourceUrl,
    },
    targetWiki: job.targetWiki,
    counts: {
      totalChunks: job.totalChunks,
      completedChunks: job.completedChunks,
      failedChunks: job.failedChunks,
      totalUnits: job.totalUnits,
      translatedUnits: job.translatedUnits,
    },
    error: job.errorCode
      ? { code: job.errorCode, message: job.errorMessage ?? "" }
      : null,
    warnings: job.warnings,
    createdAt: job.createdAt,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    expiresAt: job.expiresAt,
    cancelRequested: Boolean(job.cancelRequestedAt),
    outputAvailable,
    canRetry:
      live &&
      (retryableDraft ||
        (job.status === "failed" &&
          !permanentFailures.includes(job.errorCode ?? ""))),
    canFinalizePartial:
      job.status === "failed" &&
      !!job.expiresAt &&
      live &&
      job.translatedUnits > 0 &&
      job.errorCode !== "JOB_STALE" &&
      job.errorCode !== "SOURCE_UNAVAILABLE",
    outputQuality: outputAvailable ? quality : "none",
    textOnly: job.resultMeta?.textOnly === true,
    fallbackCount: Array.isArray(job.resultMeta?.fallbackIds)
      ? job.resultMeta.fallbackIds.length
      : 0,
    validationIssue:
      typeof job.resultMeta?.validationIssue === "string"
        ? job.resultMeta.validationIssue
        : null,
  };
}

export function flattenSections(sections: SectionNode[]): SectionNode[] {
  const result: SectionNode[] = [];
  const visit = (nodes: SectionNode[]): void => {
    for (const node of nodes) {
      result.push(node);
      visit(node.children);
    }
  };
  visit(sections);
  return result;
}

export function defaultSelection(sections: SectionNode[]): SectionSelection {
  const state: SectionSelection = { lead: true, sections: {} };
  for (const section of flattenSections(sections)) {
    state.sections[section.id] = { selected: true, ownText: true };
  }
  return state;
}

export function normalizeSelection(
  sections: SectionNode[],
  requested: SectionSelection | undefined,
): SectionSelection {
  const selection = defaultSelection(sections);
  if (!requested) return selection;

  selection.lead = requested.lead;
  for (const section of flattenSections(sections)) {
    const item = requested.sections[section.id];
    if (item) {
      selection.sections[section.id] = {
        selected: item.selected,
        ownText: item.ownText,
      };
    }
  }
  return selection;
}
