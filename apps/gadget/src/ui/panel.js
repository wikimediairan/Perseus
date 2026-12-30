import { logout } from "../auth.js";
import { quotaBlocked } from "../estimates.js";
import { errorText, quotaMessage } from "../i18n/format.js";
import { languages } from "../i18n/messages.js";
import { changeLanguage } from "../preferences.js";
import { sameSource } from "../wiki.js";
import { button, make } from "./dom.js";
import { renderJob } from "./job.js";
import { renderLogin } from "./login.js";
import { renderSource } from "./source.js";

function languagePicker(app) {
  const label = make("label", "perseus-language", app.text("language"));
  const picker = make("select");
  picker.dataset.focus = "language";
  for (const [code, name] of Object.entries(languages)) {
    const option = make("option", "", name);
    option.value = code;
    option.lang = code;
    option.dir = code === "fa" ? "rtl" : "ltr";
    option.selected = code === app.lang;
    picker.append(option);
  }
  picker.addEventListener("change", () => changeLanguage(app, picker.value));
  label.append(picker);
  return label;
}

export function renderPanel(app) {
  if (!app.panel || !app.open) return;
  app.root.lang = app.panel.lang = app.lang;
  app.root.dir = app.panel.dir = app.lang === "fa" ? "rtl" : "ltr";
  app.panel.setAttribute("aria-label", app.text("panel"));

  const scrollTop = app.panel.querySelector(".perseus-body")?.scrollTop || 0;
  const active = document.activeElement;
  const focusKey = app.panel.contains(active) && active.dataset?.focus;
  const oldLog = app.panel.querySelector(".perseus-log");
  const logScroll = oldLog?.scrollTop;
  // Keep an open language selector mounted during polling and estimate updates.
  if (app.headerLanguage !== app.lang) {
    const header = make("div", "perseus-header");
    const title = make("h2", "", "Perseus");
    const close = button(
      app.text("close"),
      () => app.toggle(false),
      "perseus-close",
      "close",
    );
    header.append(title, languagePicker(app), close);
    app.headerLanguage = app.lang;
    const oldHeader = app.panel.querySelector(".perseus-header");
    if (oldHeader) oldHeader.replaceWith(header);
    else app.panel.prepend(header);
  }
  const body = make("div", "perseus-body");
  appendNotices(app, body);
  if (!app.token) {
    body.append(renderLogin(app));
  } else {
    appendAccount(app, body);
    if (app.loading)
      body.append(make("p", "perseus-muted", app.text("loading")));
    if (app.currentJob) body.append(renderJob(app));
    if (
      app.activeJob &&
      !sameSource(app.activeJob, app.wiki, app.title, app.pageId)
    ) {
      body.append(make("p", "perseus-note", app.text("active")));
    }
    body.append(renderSource(app));
  }
  const previousBody = app.panel.querySelector(".perseus-body");
  if (previousBody) previousBody.replaceWith(body);
  else app.panel.append(body);
  body.scrollTop = scrollTop;
  if (focusKey) {
    const candidate = Array.from(
      app.panel.querySelectorAll("[data-focus]"),
    ).find((node) => node.dataset.focus === focusKey);
    if (candidate) candidate.focus({ preventScroll: true });
  }
  const newLog = app.panel.querySelector(".perseus-log");
  if (newLog && logScroll != null) newLog.scrollTop = logScroll;
}

function appendNotices(app, body) {
  if (app.storageError)
    body.append(make("p", "perseus-note", app.text("localError")));
  if (app.syncError)
    body.append(
      make("p", "perseus-error", app.text("saveError")),
      button(
        app.text("retry"),
        () => changeLanguage(app, app.lang),
        "perseus-button",
        "sync",
      ),
    );
  if (app.notice)
    body.append(make("p", "perseus-notice", app.text(app.notice)));
  if (app.error) {
    const error = make(
      "p",
      "perseus-error",
      typeof app.error === "string"
        ? app.text(app.error)
        : errorText(app.error, app.lang) +
            (app.error.requestId
              ? ` ${app.text("request", app.error.requestId)}`
              : ""),
    );
    error.setAttribute("role", "alert");
    body.append(error);
  }
}

function appendAccount(app, body) {
  const account = make("div", "perseus-account");
  account.append(
    make(
      "span",
      "",
      app.user ? app.text("account", app.user.username) : app.text("connected"),
    ),
    button(
      app.text("logout"),
      () => void logout(app),
      "perseus-link-button",
      "logout",
      app.busy,
    ),
  );
  body.append(account);
  if (app.quota) {
    body.append(make("p", "perseus-muted", quotaMessage(app.quota, app.lang)));
    if (quotaBlocked(app.quota)) {
      body.append(
        button(
          app.text("checkQuota"),
          () => void app.refresh(),
          "perseus-link-button",
          "quota",
          app.busy || app.loading,
        ),
      );
    }
  }
}
