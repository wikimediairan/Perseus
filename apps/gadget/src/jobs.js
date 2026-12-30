import { canStart, clearEstimate } from "./estimates.js";
import { estimateAdvice } from "./i18n/format.js";
import { prepareOutput } from "./output.js";

const POLL_MS = 2500;
export const ACTIVE = new Set(["queued", "running", "retrying", "cancelling"]);

export function stopPoll(app) {
  if (app.pollTimer) clearTimeout(app.pollTimer);
  app.pollTimer = null;
}

export function schedulePoll(app) {
  stopPoll(app);
  if (!app.open || !app.currentJob || !ACTIVE.has(app.currentJob.status))
    return;
  app.pollTimer = setTimeout(async () => {
    await refreshJob(app);
    schedulePoll(app);
  }, POLL_MS);
}

export function setJob(app, job) {
  if (app.currentJob && job && app.currentJob.id === job.id) {
    app.currentJob = job;
    return;
  }
  app.currentJob = job;
  app.events = [];
  app.eventsAfter = 0;
  app.outputText = null;
  app.outputBlob = null;
  app.outputLoading = false;
  app.detailsOpen = false;
  if (job && !ACTIVE.has(job.status)) app.activeJob = null;
}

export async function refreshJob(app) {
  if (!app.currentJob || !app.token) return;
  const id = app.currentJob.id;
  try {
    const results = await Promise.all([
      app.api.request(`/v1/jobs/${encodeURIComponent(id)}`),
      app.api.request(
        `/v1/jobs/${encodeURIComponent(id)}/events?after=${app.eventsAfter}`,
      ),
    ]);
    if (!app.currentJob || app.currentJob.id !== id) return;
    app.currentJob = results[0].job;
    if (results[0].quota) app.quota = results[0].quota;
    app.activeJob = ACTIVE.has(app.currentJob.status) ? app.currentJob : null;
    app.events.push(...(results[1].events || []));
    app.eventsAfter = results[1].nextAfter || app.eventsAfter;
    if (
      app.currentJob.status !== "completed" ||
      !app.currentJob.outputAvailable
    ) {
      app.outputText = null;
      app.outputBlob = null;
    }
    app.render();
    if (
      app.currentJob.status === "completed" &&
      app.currentJob.outputAvailable
    ) {
      await prepareOutput(app);
    }
  } catch (error) {
    if (app.token) app.requestError(error);
  }
}

export async function startJob(app) {
  if (!canStart(app)) return;
  const { key, estimate } = app.preview;
  const acceptQuotaRisk = estimate.status === "risk";
  if (
    acceptQuotaRisk &&
    !app.win.confirm(
      `${estimateAdvice(estimate, app.lang)}\n${app.text("riskConfirm")}`,
    )
  )
    return;
  app.busy = true;
  app.error = "";
  app.render();
  try {
    const query = new URLSearchParams({
      wiki: app.wiki,
      title: app.source.page.title,
      targetWiki: app.target,
    });
    const lookup = await app.api.request(`/v1/jobs/lookup?${query.toString()}`);
    if (lookup.kind === "active") {
      setJob(app, lookup.job);
      app.activeJob = lookup.job;
      app.notice = "showActive";
      await refreshJob(app);
      schedulePoll(app);
      return;
    }
    const replace = lookup.kind === "restorable";
    if (replace && !app.win.confirm(app.text("replace"))) return;
    const result = await app.api.request("/v1/jobs", {
      method: "POST",
      body: { ...JSON.parse(key), replaceExisting: replace, acceptQuotaRisk },
    });
    setJob(app, result.job);
    app.activeJob = result.job;
    app.notice = "started";
    schedulePoll(app);
  } catch (error) {
    clearEstimate(app);
    app.requestError(error);
  } finally {
    app.busy = false;
    app.render();
  }
}

export async function jobAction(app, action) {
  if (!app.currentJob || app.busy) return;
  if (
    action === "finalize" &&
    (!app.currentJob.canFinalizePartial ||
      !app.win.confirm(app.text("finalizeConfirm")))
  )
    return;
  app.busy = true;
  app.error = "";
  app.render();
  try {
    const result = await app.api.request(
      `/v1/jobs/${encodeURIComponent(app.currentJob.id)}/${action}`,
      { method: "POST" },
    );
    app.currentJob = result.job;
    if (ACTIVE.has(result.job.status)) app.activeJob = result.job;
    app.notice =
      action === "cancel"
        ? "cancelRequested"
        : action === "finalize"
          ? "assembling"
          : "retrying";
    schedulePoll(app);
  } catch (error) {
    app.requestError(error);
  } finally {
    app.busy = false;
    app.render();
  }
}
