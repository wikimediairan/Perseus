import { quotaBlocked } from "../estimates.js";
import {
  deliveryMessage,
  errorText,
  eventText,
  stageText,
  warningText,
} from "../i18n/format.js";
import { ACTIVE, jobAction, setJob } from "../jobs.js";
import { copyOutput, downloadOutput, prepareOutput } from "../output.js";
import { defaultSelection } from "../selection.js";
import { canInspect } from "../source.js";
import { TARGETS } from "../wiki.js";
import { button, make } from "./dom.js";

export function renderJob(app) {
  const job = app.currentJob;
  const box = make("section", "perseus-card");
  box.append(make("h3", "", app.text("status")));
  appendProgress(app, box, job);
  const actions = make("div", "perseus-actions");
  if (ACTIVE.has(job.status)) {
    actions.append(
      button(
        app.text("cancel"),
        () => void jobAction(app, "cancel"),
        "perseus-button",
        "cancel",
        app.busy || job.status === "cancelling",
      ),
    );
  } else if (job.status === "failed" || job.status === "completed") {
    if (job.outputAvailable) appendOutput(app, box, actions, job);
    if (job.status === "failed" || job.canRetry)
      appendRecovery(app, box, actions, job);
  } else if (job.status === "expired") {
    box.append(make("p", "perseus-note", app.text("expired")));
  }
  if (!ACTIVE.has(job.status) && canInspect(app)) {
    actions.append(
      button(
        app.text("newJob"),
        () => {
          setJob(app, null);
          app.target = null;
          app.selection = app.source
            ? defaultSelection(app.source.sections)
            : null;
          app.notice = "";
          app.render();
        },
        "perseus-link-button",
        "new-job",
        app.busy,
      ),
    );
  }
  box.append(actions);
  box.append(renderDetails(app));
  return box;
}

function appendProgress(app, box, job) {
  const heading = make("p", "perseus-job-title");
  heading.append(
    make("bdi", "", job.source.title),
    app.lang === "fa" ? " ← " : " → ",
    app.text(TARGETS[job.targetWiki]),
  );
  box.append(heading);
  box.append(
    make(
      "p",
      "",
      `${stageText(job.stage, app.lang)} · ${(job.progress / 100).toLocaleString(app.lang, { style: "percent" })}`,
    ),
  );
  const progress = make("progress", "perseus-progress");
  progress.max = 100;
  progress.value = Math.max(0, Math.min(100, Number(job.progress) || 0));
  progress.setAttribute("aria-label", app.text("progress"));
  box.append(progress);
  if (job.counts?.totalUnits) {
    box.append(
      make(
        "p",
        "perseus-muted",
        app.text(
          "units",
          job.counts.translatedUnits.toLocaleString(app.lang),
          job.counts.totalUnits.toLocaleString(app.lang),
        ),
      ),
    );
  }
  if (job.error) {
    box.append(
      make(
        "p",
        "perseus-error",
        `${errorText(job.error, app.lang)} (${job.error.code})`,
      ),
    );
  }
  (job.warnings || []).forEach((warning) => {
    const note = make("details", "perseus-note");

    note.append(make("summary", "", warningText(warning, app.lang)));
    const raw = make("p", "", warning);
    raw.dir = "auto";
    note.append(raw);
    box.append(note);
  });
}

function appendRecovery(app, box, actions, job) {
  const generationOnly =
    job.counts.totalUnits > 0 &&
    job.counts.translatedUnits === job.counts.totalUnits;
  if (job.canRetry !== false)
    actions.append(
      button(
        generationOnly
          ? app.text("retryGeneration")
          : job.counts.translatedUnits
            ? app.text("retryRemaining")
            : app.text("retry"),
        () => void jobAction(app, "retry"),
        "perseus-primary",
        "retry",
        app.busy ||
          (quotaBlocked(app.quota) &&
            job.counts.translatedUnits < job.counts.totalUnits),
      ),
    );
  if (job.canFinalizePartial) {
    box.append(
      make(
        "p",
        "perseus-note",
        app.text(generationOnly ? "generationHint" : "retryHint"),
      ),
    );
    actions.append(
      button(
        app.text("requestDraft"),
        () => void jobAction(app, "finalize"),
        "perseus-button",
        "finalize",
        app.busy,
      ),
    );
  }
}

function appendOutput(app, box, actions, job) {
  box.append(
    make(
      "p",
      job.outputQuality === "complete" ? "perseus-success" : "perseus-note",
      deliveryMessage(job, app.lang),
    ),
  );
  box.append(make("p", "perseus-muted", app.text("ai")));
  if (app.outputText === null) {
    box.append(
      make(
        "p",
        "perseus-muted",
        app.outputLoading ? app.text("preparing") : app.text("outputFailed"),
      ),
    );
    if (!app.outputLoading) {
      actions.append(
        button(
          app.text("fetchAgain"),
          () => void prepareOutput(app),
          "perseus-button",
          "reload-output",
        ),
      );
    }
  } else {
    actions.append(
      button(
        app.text("copy"),
        () => void copyOutput(app),
        "perseus-primary",
        "copy",
        app.busy,
      ),
      button(
        app.text("download"),
        () => downloadOutput(app),
        "perseus-button",
        "download",
        app.busy,
      ),
    );
  }
}

function renderDetails(app) {
  const details = make("details", "perseus-details");
  details.open = app.detailsOpen;
  const summary = make("summary", "", app.text("details"));
  summary.dataset.focus = "details";
  details.append(summary);
  const log = make("pre", "perseus-log");
  log.textContent = app.events.length
    ? app.events
        .map(
          (event) =>
            new Date(event.createdAt).toLocaleTimeString(app.lang) +
            " — " +
            eventText(event, app.lang),
        )
        .join("\n")
    : app.text("noEvents");
  details.append(log);
  if (app.events.length) {
    const diagnostics = make("details");
    const raw = make(
      "pre",
      "perseus-log",
      app.events
        .map(
          (event) =>
            event.code +
            " — " +
            event.message +
            (event.data ? `\n${JSON.stringify(event.data)}` : ""),
        )
        .join("\n"),
    );
    raw.dir = "ltr";
    raw.lang = "en";
    diagnostics.append(make("summary", "", app.text("diagnostics")), raw);
    details.append(diagnostics);
  }
  details.addEventListener("toggle", () => {
    app.detailsOpen = details.open;
  });
  return details;
}
