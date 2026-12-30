import { hasSelectedContent } from "./selection.js";

export function quotaBlocked(quota) {
  return Boolean(quota && (quota.available === 0 || !quota.serviceAvailable));
}

// The same serialized selection identifies the quote and pins the job payload.
export function selectionKey(app) {
  if (
    !app.token ||
    !app.open ||
    app.loading ||
    app.sourceLoading ||
    app.activeJob ||
    !app.source?.eligible ||
    !app.target ||
    app.inspectedTarget !== app.target ||
    !app.selection ||
    !hasSelectedContent(app.selection, app.source.sections)
  )
    return null;
  return JSON.stringify({
    source: {
      wiki: app.wiki,
      title: app.source.page.title,
      revisionId: app.source.page.revisionId,
    },
    targetWiki: app.target,
    selection: app.selection,
  });
}

export function clearEstimate(app) {
  if (!app.preview) return;
  clearTimeout(app.preview.timer);
  app.preview.controller.abort();
  app.preview = null;
}

export function syncEstimate(app) {
  const key = selectionKey(app);
  if (app.preview?.key === key) return;
  clearEstimate(app);
  if (!key) return;
  const state = { key, controller: new AbortController() };
  app.preview = state;
  state.timer = setTimeout(() => void fetchEstimate(app, state), 650);
}

export async function fetchEstimate(app, state) {
  if (state !== app.preview) return;
  try {
    const result = await app.api.request("/v1/estimate", {
      method: "POST",
      body: JSON.parse(state.key),
      controller: state.controller,
    });
    if (state !== app.preview) return;
    if (
      result.revisionId !== app.source.page.revisionId ||
      result.targetWiki !== app.target ||
      !result.quota ||
      !["fits", "risk", "blocked"].includes(result.estimate?.status)
    ) {
      throw new Error("Invalid estimate");
    }
    state.estimate = result.estimate;
    app.quota = result.quota;
  } catch (error) {
    if (state !== app.preview) return;
    state.error = error;
    state.reload = ["SOURCE_CHANGED", "SELECTION_MISMATCH"].includes(
      error.code,
    );
  }
  app.render();
}

export function canStart(app) {
  return Boolean(
    !app.busy &&
      !quotaBlocked(app.quota) &&
      app.preview &&
      app.preview.key === selectionKey(app) &&
      ["fits", "risk"].includes(app.preview.estimate?.status),
  );
}
