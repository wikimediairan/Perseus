import { defaultSelection } from "./selection.js";

export function canInspect(app) {
  return app.wiki && app.namespace === 0 && app.pageId > 0;
}

export async function inspectSource(app, target) {
  const requestId = ++app.sourceRequest;
  app.sourceLoading = true;
  app.render();
  try {
    const query = new URLSearchParams({
      wiki: app.wiki,
      title: app.title,
      targetWiki: target,
    });
    const source = await app.api.request(`/v1/source?${query.toString()}`);
    if (requestId !== app.sourceRequest) return;
    const oldRevision = app.source?.page.revisionId;
    app.source = source;
    app.inspectedTarget = target;
    if (!app.selection || oldRevision !== source.page.revisionId) {
      app.selection = defaultSelection(source.sections);
      if (oldRevision && oldRevision !== source.page.revisionId) {
        app.notice = "reset";
      }
    }
    app.render();
  } catch (error) {
    if (requestId === app.sourceRequest) {
      app.inspectedTarget = null;
      app.requestError(error);
    }
  } finally {
    if (requestId === app.sourceRequest) {
      app.sourceLoading = false;
      app.render();
    }
  }
}
