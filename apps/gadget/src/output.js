import { make } from "./ui/dom.js";

export async function prepareOutput(app) {
  if (!app.currentJob || app.outputText !== null || app.outputLoading) return;
  const id = app.currentJob.id;
  const completedAt = app.currentJob.completedAt;
  app.outputLoading = true;
  app.render();
  try {
    const blob = await app.api.request(
      `/v1/jobs/${encodeURIComponent(id)}/output/article.wiki`,
      { file: true },
    );
    const wikitext = await blob.text();
    if (
      app.currentJob &&
      app.currentJob.id === id &&
      app.currentJob.completedAt === completedAt &&
      app.currentJob.outputAvailable &&
      wikitext.trim()
    ) {
      app.outputBlob = blob;
      app.outputText = wikitext;
    }
  } catch (error) {
    if (app.token) app.requestError(error);
  } finally {
    app.outputLoading = false;
    app.render();
  }
}

export async function copyOutput(app) {
  if (!app.currentJob || app.busy || app.outputText === null) return;
  const wikitext = app.outputText;
  app.busy = true;
  app.render();
  try {
    if (app.win.navigator.clipboard?.writeText) {
      await app.win.navigator.clipboard.writeText(wikitext);
    } else {
      const field = make("textarea", "perseus-copy-fallback");
      field.value = wikitext;
      document.body.appendChild(field);
      let copied;
      try {
        field.select();
        copied = document.execCommand("copy");
      } finally {
        field.remove();
      }
      if (!copied) throw new Error("Clipboard unavailable");
    }
    app.notice = "copied";
    app.error = "";
  } catch (error) {
    app.requestError(error);
  } finally {
    app.busy = false;
    app.render();
  }
}

export function downloadOutput(app) {
  if (!app.currentJob || app.busy || app.outputBlob === null) return;
  try {
    const url = URL.createObjectURL(app.outputBlob);
    const link = make("a");
    link.href = url;
    link.download =
      app.currentJob.outputQuality === "unverified"
        ? "unverified.wiki"
        : app.currentJob.outputQuality === "partial"
          ? "partial.wiki"
          : "article.wiki";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 60000);
    app.notice = "downloaded";
    app.error = "";
  } catch (error) {
    app.requestError(error);
  }
  app.render();
}
