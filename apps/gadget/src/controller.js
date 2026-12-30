import { Api } from "./api.js";
import { clearSession, SESSION_KEY } from "./auth.js";
import { clearEstimate, syncEstimate } from "./estimates.js";
import { msg } from "./i18n/messages.js";
import { refreshJob, schedulePoll, setJob, stopPoll } from "./jobs.js";
import { initializeLanguage, restoreLanguage } from "./preferences.js";
import { canInspect, inspectSource } from "./source.js";
import { button, make } from "./ui/dom.js";
import { renderPanel } from "./ui/panel.js";
import { sameSource, sourceWikiFromHost } from "./wiki.js";

/** One instance per page owns the UI, account and in-flight request state. */
export class Gadget {
  constructor(win) {
    this.win = win;
    this.mw = win.mw;
    initializeLanguage(this);
    this.wiki = sourceWikiFromHost(win.location.hostname);
    this.title = String(this.mw.config.get("wgPageName") || "").replace(
      /_/g,
      " ",
    );
    this.pageId = Number(this.mw.config.get("wgArticleId") || 0);
    this.namespace = Number(this.mw.config.get("wgNamespaceNumber"));
    this.token = null;
    try {
      this.token = win.sessionStorage.getItem(SESSION_KEY);
    } catch (_) {}
    this.api = new Api(
      win.PerseusGadgetConfig?.apiBaseUrl,
      () => this.token,
      () => {
        clearSession(this);
        this.notice = "INVALID_SESSION";
        this.render();
      },
    );
    this.open = false;
    this.busy = false;
    this.loading = false;
    this.error = "";
    this.notice = "";
    this.user = null;
    this.quota = null;
    this.source = null;
    this.inspectedTarget = null;
    this.sourceLoading = false;
    this.sourceRequest = 0;
    this.preview = null;
    this.target = null;
    this.selection = null;
    this.currentJob = null;
    this.activeJob = null;
    this.recentJobs = [];
    this.events = [];
    this.eventsAfter = 0;
    this.outputText = null;
    this.outputBlob = null;
    this.outputLoading = false;
    this.detailsOpen = false;
    this.pollTimer = null;
    this.loginPopup = null;
    this.loginListener = null;
    this.loginTimer = null;
  }

  text(key, ...args) {
    return msg(this.lang, key, ...args);
  }

  mount() {
    this.root = make("div", "perseus-root");
    this.root.id = "perseus-gadget-root";
    this.launcher = button(
      "✦ Perseus",
      () => this.toggle(),
      "perseus-launcher",
      "launcher",
    );
    this.launcher.setAttribute("aria-controls", "perseus-gadget-panel");
    this.launcher.setAttribute("aria-expanded", "false");
    this.panel = make("aside", "perseus-panel");
    this.panel.id = "perseus-gadget-panel";
    this.root.lang = this.lang;
    this.root.dir = this.lang === "fa" ? "rtl" : "ltr";
    this.panel.hidden = true;
    this.root.append(this.launcher, this.panel);
    document.body.appendChild(this.root);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.open) this.toggle(false);
    });
  }

  toggle(value) {
    this.open = value === undefined ? !this.open : value;
    this.panel.hidden = !this.open;
    this.launcher.setAttribute("aria-expanded", String(this.open));
    if (this.open) {
      this.render();
      if (this.token) void this.refresh();
      this.panel.querySelector(".perseus-close")?.focus();
    } else {
      stopPoll(this);
      clearEstimate(this);
      this.launcher.focus();
    }
  }

  requestError(error) {
    this.error = error;
    this.render();
  }

  async refresh() {
    if (!this.token || !this.open) return;
    this.loading = true;
    this.error = "";
    this.render();
    try {
      const revision = this.languageRevision,
        token = this.token,
        canLoad = !this.savingLanguage && !this.syncError;
      const me = await this.api.request("/v1/me");
      if (token !== this.token) return;
      this.user = me.user;
      restoreLanguage(this, me.user, revision, canLoad);
      this.quota = me.quota || null;
      this.render();
      this.activeJob = me.activeJob;
      if (me.activeJob) {
        setJob(this, me.activeJob);
      } else {
        const recent = await this.api.request("/v1/jobs");
        this.recentJobs = recent.jobs || [];
        const restored = this.recentJobs.find(
          (job) =>
            sameSource(job, this.wiki, this.title, this.pageId) &&
            !["expired", "superseded", "cancelled"].includes(job.status),
        );
        setJob(this, restored || null);
      }
      if (canInspect(this)) await inspectSource(this, this.target || "fa");
      if (this.currentJob) await refreshJob(this);
    } catch (error) {
      if (this.token) this.requestError(error);
    } finally {
      this.loading = false;
      this.render();
      schedulePoll(this);
    }
  }

  render() {
    if (!this.panel || !this.open) return;
    syncEstimate(this);
    renderPanel(this);
  }
}
