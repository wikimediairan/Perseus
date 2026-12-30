/* Perseus gadget. Generated from apps/gadget/src by pnpm build:gadget. */
(() => {
  // src/i18n/en.js
  var en_default = {
    recovered: "Required references were recovered from omitted sections.",
    redirectWarning: "Some redirects could not be resolved. Check the original link titles.",
    duplicateCitation: "A citation name is repeated. The first definition was kept.",
    missingCitation: "A named reference has no definition. Check the references.",
    unusedCitation: "A citation is defined but unused.",
    citationWarning: "Check the preserved citation against the source.",
    ignoredPrompt: "This model ignores custom instructions.",
    persian: "Persian",
    tajik: "Tajik",
    invalidOrigin: "The service address must be a secure HTTPS origin.",
    quota: "Daily limit: {0} tokens. Available: {1}. Reserved: {2}. Used: {3}. Resets at {4} local time.",
    noBudget: "The service budget is exhausted.",
    SOURCE_CHANGED: "The article changed. Reload and select the sections again.",
    SOURCE_NOT_ELIGIBLE: "This page cannot be translated.",
    SOURCE_TOO_LARGE: "This article exceeds the size limit.",
    SOURCE_NOT_FOUND: "Source article not found.",
    SELECTION_MISMATCH: "The article structure changed. Reload the sections.",
    NO_TRANSLATABLE_CONTENT: "The selection contains no translatable text.",
    TOO_MANY_CHUNKS: "Too many chunks. Select fewer sections.",
    ESTIMATE_CONFIRMATION_REQUIRED: "Translation conditions changed. Review the new estimate.",
    EMPTY_SELECTION: "Select the introduction or at least one section.",
    ACTIVE_JOB_EXISTS: "Another translation is running on this account.",
    RESULT_EXISTS: "This article already has a result. Try again to replace it.",
    TOKEN_QUOTA_EXHAUSTED: "Not enough tokens for the next request. Select less text or wait for the quota to reset.",
    SERVICE_BUDGET_EXHAUSTED: "The service budget cannot cover the next request. Try later.",
    CALL_COST_LIMIT: "A request exceeds the cost limit. Select fewer sections.",
    QUOTA_UNAVAILABLE: "Could not confirm token usage. Check again later.",
    MODEL_UNAVAILABLE: "Translation model unavailable. Contact the maintainer.",
    PROVIDER_AUTH: "Provider authentication failed. Contact the maintainer.",
    PROVIDER_ACCESS: "The provider denied access.",
    PROVIDER_CREDITS: "Insufficient provider credit.",
    PROVIDER_PARAMETERS: "The model does not support these request settings.",
    PROVIDER_RATE_LIMIT: "Provider request limit reached. Try later.",
    PROVIDER_TIMEOUT: "The provider did not respond in time.",
    PROVIDER_GATEWAY_TIMEOUT: "The provider gateway timed out.",
    PROVIDER_NETWORK: "Lost connection to the provider.",
    PROVIDER_MALFORMED: "The provider returned an empty or invalid response.",
    PROVIDER_TEMPORARY: "The translation service is temporarily unavailable.",
    PROVIDER_FILTERED: "The provider blocked this content.",
    PROVIDER_REJECTED: "The provider rejected the request. Contact the maintainer.",
    OUTPUT_LIMIT: "The response reached the length limit. Select less text.",
    PROVIDER_UNCERTAIN: "Usage could not be confirmed. Automatic retries stopped. No tokens were deducted.",
    DAILY_LIMIT: "Daily request limit reached.",
    RATE_LIMITED: "Too many requests. Try later.",
    OUTPUT_NOT_READY: "The result is not ready or has expired.",
    TRANSLATION_INVALID: "Invalid translation structure. No output was delivered.",
    OUTPUT_PROTOCOL_LEAK: "Article reconstruction failed. No output was delivered.",
    SOURCE_REFERENCE_INVALID: "A selected citation is invalid. Check the source.",
    CHUNKS_FAILED: "Some chunks failed. Successful translations were saved.",
    PARTIAL_GENERATION_FAILED: "Could not assemble the partial draft. You can try again.",
    PARTIAL_UNAVAILABLE: "A partial draft is unavailable.",
    JOB_STALE: "These sections no longer match the article.",
    AUTH_REQUIRED: "Sign in again to continue.",
    INVALID_SESSION: "Session expired. Sign in again.",
    slow: "The server did not respond in time. Check translation status.",
    clipboard: "Clipboard access denied. Download the file instead.",
    connection: "Cannot connect. Check the service address, CORS and CSP.",
    failure: "Request failed. Try again later.",
    partialReview: "Incomplete translation. Segments still in the source language: {0}. Translate them and review the full text before publishing.",
    review: "Review and edit the translation before using it.",
    queued: "Queued",
    parsing: "Preparing article",
    translating: "Translating sections",
    generating: "Rebuilding wikitext",
    finalizing_partial: "Preparing draft with source text",
    partial: "Partial translation",
    completed: "Completed",
    failed: "Failed",
    cancelling: "Cancelling",
    cancelled: "Cancelled",
    processing: "Processing",
    panel: "Translate with Perseus",
    reset: "The article changed. Section selection was reset.",
    popup: "Sign-in window blocked. Allow pop-ups and try again.",
    manual: "If sign-in did not finish, enter the code from the sign-in window here.",
    signedIn: "Signed in.",
    signedOut: "Signed out of Perseus.",
    hold: "The largest chunk needs {0} available tokens. Select fewer sections or wait for the quota to reset.",
    short: "You may need {0} more tokens to finish.",
    budgetRisk: "The service budget may run out before completion.",
    lengthRisk: "The response may reach the output limit.",
    fits: "Your quota should cover this selection.",
    estimating: "Estimating usage and cost…",
    usage: "Estimated usage",
    cost: "Estimated service cost",
    available: "Available now",
    required: "Required balance",
    remaining: "Estimated balance after translation",
    rates: "{0} input and {1} output tokens at maximum rates, excluding retries. The required balance includes a temporary hold per chunk.",
    reload: "Reload article",
    recalculate: "Recalculate",
    riskConfirm: "Translation may stop early. Saved portions will use tokens. Continue?",
    showActive: "Showing your active translation.",
    replace: "Starting a new translation will permanently replace the previous result for this article. Continue?",
    started: "Translation started. You can close the page without stopping it.",
    OUTPUT_STRUCTURE_LOSS: "Structure or citations could not be verified. Compare the draft with the source.",
    OUTPUT_CONTENT_LOSS: "Some article text was missing from the generated output. Retry generation or request a draft.",
    GENERATION_FAILED: "Wikitext generation failed. Saved translations can be reused.",
    retryGeneration: "Retry generation",
    generationHint: "All translations are saved. Rebuilding the article uses no model tokens.",
    requestDraft: "Get best available draft",
    unverified: "Unverified draft",
    draftReview: "Unverified draft. Check references, links, templates and section order against the original. Source segments retained: {0}.",
    textOnlyReview: "Text only. Article structure and citations could not be recovered. Retry generation before using this draft. Source segments retained: {0}.",
    finalizeConfirm: "Prepare a draft without model charges? Missing translations will use source text. The result may contain structural errors or only saved text. You can retry until expiry.",
    cancelRequested: "Cancellation requested.",
    assembling: "Assembling the draft without further model requests.",
    retrying: "Retry started.",
    copied: "Wikitext copied. Review the text and references before use.",
    downloaded: "Download started. Review the text and references before use.",
    close: "Close ×",
    connected: "Account connected",
    logout: "Sign out",
    checkQuota: "Refresh quota",
    loading: "Loading status…",
    active: "Another translation is running. Wait for it to finish or cancel it first.",
    login: "Sign in to Perseus",
    loginHint: "Sign in with Wikimedia to start and track translations.",
    wikimedia: "Sign in with Wikimedia",
    handoff: "After sign-in you should return automatically. Otherwise enter the code shown in the window.",
    code: "One-time sign-in code",
    submit: "Submit code",
    status: "Translation status",
    progress: "Translation progress",
    units: "Translated segments: {0} of {1}.",
    cancel: "Cancel translation",
    retryRemaining: "Retry remaining parts",
    retry: "Retry",
    retryHint: "Retrying may use tokens. Keep untranslated parts in the source language at no extra charge.",
    finish: "Finish with source text",
    ai: "AI generated this wikitext. It has not been reviewed.",
    preparing: "Preparing output…",
    outputFailed: "Could not retrieve the result.",
    fetchAgain: "Retrieve result again",
    copy: "Copy wikitext",
    download: "Download article.wiki",
    expired: "Result expired.",
    newJob: "New translation of this article",
    details: "Show details",
    noEvents: "No events yet.",
    current: "Translate this article",
    mainOnly: "Only main-namespace articles can be translated. Manage your active translation above.",
    inspecting: "Checking article…",
    namespace: "This page is outside the article namespace.",
    redirect: "Redirects cannot be translated.",
    disambiguation: "Disambiguation pages cannot be translated.",
    unsupported: "This article cannot be translated.",
    target: "Choose the translation language",
    equivalent: "An equivalent article exists: ",
    sections: "Sections to translate",
    lead: "Introduction",
    select: "Select at least one passage.",
    disclosure: "Estimates are free. Starting sends selected text to the AI service. Only validated, saved translations count against your quota. Automatic corrections are free.",
    start: "Start translation",
    untitled: "Untitled section",
    own: "This section’s own text",
    account: "Account: {0}",
    request: "Request ID: {0}",
    estimate: "Translation estimate · {0} chunks",
    tokens: "{0} tokens",
    usd: "{0} USD",
    links: "Links resolved: {0}",
    categories: "Categories resolved: {0}",
    translated: "Chunk translated",
    chunkFail: "Chunk failed",
    warning: "Warning",
    diagnostics: "Original technical details",
    JOB_NOT_RETRYABLE: "This translation cannot be retried.",
    MODEL_NOT_ALLOWED: "This model is not available for the selected language."
  };

  // src/i18n/messages.js
  var messages = en_default;
  function msg(key, ...values) {
    return messages[key].replace(/\{(\d+)\}/g, (_, n) => String(values[n]));
  }

  // src/api.js
  var DEFAULT_API_BASE = "https://perseus.toolforge.org";
  function apiBase(raw) {
    const url = new URL(raw || DEFAULT_API_BASE);
    if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
      throw new Error(msg("invalidOrigin"));
    }
    return url.origin;
  }
  var Api = class {
    constructor(base, getToken, onUnauthorized) {
      this.base = apiBase(base);
      this.getToken = getToken;
      this.onUnauthorized = onUnauthorized;
    }
    async request(path, options) {
      options = options || {};
      const controller = options.controller || new AbortController();
      const timeout = setTimeout(() => {
        controller.abort();
      }, 3e4);
      const headers = {
        Accept: options.file ? "text/plain" : "application/json"
      };
      if (options.body !== void 0)
        headers["Content-Type"] = "application/json";
      if (options.auth !== false && this.getToken()) {
        headers.Authorization = `Bearer ${this.getToken()}`;
      }
      try {
        const response = await fetch(this.base + path, {
          method: options.method || "GET",
          headers,
          body: options.body === void 0 ? void 0 : JSON.stringify(options.body),
          credentials: "omit",
          keepalive: options.keepalive,
          signal: controller.signal
        });
        if (response.status === 401 && options.auth !== false) {
          this.onUnauthorized();
        }
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          const failure = new Error(payload.error?.message || "API error");
          failure.code = payload.error?.code || `HTTP_${response.status}`;
          failure.status = response.status;
          failure.requestId = response.headers.get("X-Request-Id");
          throw failure;
        }
        return options.file ? response.blob() : response.json();
      } finally {
        clearTimeout(timeout);
      }
    }
  };

  // src/selection.js
  function visitSections(sections, callback) {
    (sections || []).forEach((section) => {
      callback(section);
      visitSections(section.children, callback);
    });
  }
  function defaultSelection(sections) {
    const selection = { lead: true, sections: {} };
    visitSections(sections, (section) => {
      selection.sections[section.id] = { selected: true, ownText: true };
    });
    return selection;
  }
  function setBranch(selection, section, selected) {
    visitSections([section], (node) => {
      selection.sections[node.id] = { selected, ownText: selected };
    });
    return selection;
  }
  function setOwnText(selection, section, selected) {
    const current = selection.sections[section.id] || {
      selected: false,
      ownText: false
    };
    selection.sections[section.id] = {
      selected: selected ? true : current.selected,
      ownText: selected
    };
    return selection;
  }
  function branchState(selection, section) {
    const current = selection.sections[section.id] || {
      selected: false,
      ownText: false
    };
    const own = current.selected && (!section.hasOwnText || current.ownText);
    const childStates = (section.children || []).map(
      (child) => branchState(selection, child)
    );
    const all = own && childStates.every((state) => state.all);
    const some = own || childStates.some((state) => state.some);
    return { all, some };
  }
  function hasSelectedContent(selection, sections) {
    if (selection.lead) return true;
    let found = false;
    visitSections(sections, (section) => {
      const item = selection.sections[section.id];
      if (section.hasOwnText && item?.selected && item.ownText) {
        found = true;
      }
    });
    return found;
  }

  // src/estimates.js
  function quotaBlocked(quota) {
    return Boolean(quota && (quota.available === 0 || !quota.serviceAvailable));
  }
  function selectionKey(app) {
    if (!app.token || !app.open || app.loading || app.sourceLoading || app.activeJob || !app.source?.eligible || !app.target || app.inspectedTarget !== app.target || !app.selection || !hasSelectedContent(app.selection, app.source.sections))
      return null;
    return JSON.stringify({
      source: {
        wiki: app.wiki,
        title: app.source.page.title,
        revisionId: app.source.page.revisionId
      },
      targetWiki: app.target,
      selection: app.selection
    });
  }
  function clearEstimate(app) {
    if (!app.preview) return;
    clearTimeout(app.preview.timer);
    app.preview.controller.abort();
    app.preview = null;
  }
  function syncEstimate(app) {
    const key = selectionKey(app);
    if (app.preview?.key === key) return;
    clearEstimate(app);
    if (!key) return;
    const state = { key, controller: new AbortController() };
    app.preview = state;
    state.timer = setTimeout(() => void fetchEstimate(app, state), 650);
  }
  async function fetchEstimate(app, state) {
    if (state !== app.preview) return;
    try {
      const result = await app.api.request("/v1/estimate", {
        method: "POST",
        body: JSON.parse(state.key),
        controller: state.controller
      });
      if (state !== app.preview) return;
      if (result.revisionId !== app.source.page.revisionId || result.targetWiki !== app.target || !result.quota || !["fits", "risk", "blocked"].includes(result.estimate?.status)) {
        throw new Error("Invalid estimate");
      }
      state.estimate = result.estimate;
      app.quota = result.quota;
    } catch (error) {
      if (state !== app.preview) return;
      state.error = error;
      state.reload = ["SOURCE_CHANGED", "SELECTION_MISMATCH"].includes(
        error.code
      );
    }
    app.render();
  }
  function canStart(app) {
    return Boolean(
      !app.busy && !quotaBlocked(app.quota) && app.preview && app.preview.key === selectionKey(app) && ["fits", "risk"].includes(app.preview.estimate?.status)
    );
  }

  // src/i18n/format.js
  var warningRules = [
    [/منابع لازم از بخش‌های حذف/, "recovered"],
    [/^Redirect resolution/, "redirectWarning"],
    [/^Citation name /, "duplicateCitation"],
    [/^Reference to citation /, "missingCitation"],
    [/defined but never referenced/, "unusedCitation"],
    [/^Custom user prompt/, "ignoredPrompt"],
    [/citation|registry/i, "citationWarning"]
  ];
  function warningText(value) {
    const match = warningRules.find(([pattern]) => pattern.test(value));
    return msg(match?.[1] ?? "warning");
  }
  function eventText(event) {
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
      "STAGE_GENERATE-WIKITEXT": "generating"
    };
    return msg(
      Object.hasOwn(keys, event.code) ? keys[event.code] : event.level === "warn" ? "warning" : "processing"
    );
  }
  function quotaMessage(quota) {
    const number = (value) => value.toLocaleString("en");
    const reset = new Date(quota.resetsAt).toLocaleString("en", {
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
    return msg(
      "quota",
      number(quota.limit),
      number(quota.available),
      number(quota.reserved),
      number(quota.spent),
      reset
    ) + (quota.serviceAvailable ? "" : ` ${msg("noBudget").trim()}`);
  }
  function errorText(error) {
    const code = error?.code === "UNAUTHORIZED" ? "INVALID_SESSION" : error?.code;
    if (typeof code === "string" && /^[A-Z_]+$/.test(code) && Object.hasOwn(messages, code))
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
  function deliveryMessage(job) {
    if (job.outputQuality === "unverified") {
      return msg(
        job.textOnly ? "textOnlyReview" : "draftReview",
        job.fallbackCount ?? 0
      );
    }
    if (job.outputQuality === "partial") {
      const remaining = job.fallbackCount ?? job.counts.totalUnits - job.counts.translatedUnits;
      return msg("partialReview", remaining);
    }
    return msg("review");
  }
  function stageText(stage) {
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
      "expired"
    ].includes(stage) ? msg(stage) : msg("processing");
  }
  function estimateAdvice(estimate) {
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

  // src/ui/dom.js
  function make(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== void 0 && value !== null) node.textContent = String(value);
    return node;
  }
  function button(label, action, className, key, disabled) {
    const node = make("button", className || "perseus-button", label);
    node.type = "button";
    if (key) node.dataset.focus = key;
    node.disabled = Boolean(disabled);
    node.addEventListener("click", action);
    return node;
  }

  // src/output.js
  async function prepareOutput(app) {
    if (!app.currentJob || app.outputText !== null || app.outputLoading) return;
    const id = app.currentJob.id;
    const completedAt = app.currentJob.completedAt;
    app.outputLoading = true;
    app.render();
    try {
      const blob = await app.api.request(
        `/v1/jobs/${encodeURIComponent(id)}/output/article.wiki`,
        { file: true }
      );
      const wikitext = await blob.text();
      if (app.currentJob && app.currentJob.id === id && app.currentJob.completedAt === completedAt && app.currentJob.outputAvailable && wikitext.trim()) {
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
  async function copyOutput(app) {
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
  function downloadOutput(app) {
    if (!app.currentJob || app.busy || app.outputBlob === null) return;
    try {
      const url = URL.createObjectURL(app.outputBlob);
      const link = make("a");
      link.href = url;
      link.download = app.currentJob.outputQuality === "unverified" ? "unverified.wiki" : app.currentJob.outputQuality === "partial" ? "partial.wiki" : "article.wiki";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 6e4);
      app.notice = "downloaded";
      app.error = "";
    } catch (error) {
      app.requestError(error);
    }
    app.render();
  }

  // src/jobs.js
  var POLL_MS = 2500;
  var ACTIVE = /* @__PURE__ */ new Set(["queued", "running", "retrying", "cancelling"]);
  function stopPoll(app) {
    if (app.pollTimer) clearTimeout(app.pollTimer);
    app.pollTimer = null;
  }
  function schedulePoll(app) {
    stopPoll(app);
    if (!app.open || !app.currentJob || !ACTIVE.has(app.currentJob.status))
      return;
    app.pollTimer = setTimeout(async () => {
      await refreshJob(app);
      schedulePoll(app);
    }, POLL_MS);
  }
  function setJob(app, job) {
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
  async function refreshJob(app) {
    if (!app.currentJob || !app.token) return;
    const id = app.currentJob.id;
    try {
      const results = await Promise.all([
        app.api.request(`/v1/jobs/${encodeURIComponent(id)}`),
        app.api.request(
          `/v1/jobs/${encodeURIComponent(id)}/events?after=${app.eventsAfter}`
        )
      ]);
      if (!app.currentJob || app.currentJob.id !== id) return;
      app.currentJob = results[0].job;
      if (results[0].quota) app.quota = results[0].quota;
      app.activeJob = ACTIVE.has(app.currentJob.status) ? app.currentJob : null;
      app.events.push(...results[1].events || []);
      app.eventsAfter = results[1].nextAfter || app.eventsAfter;
      if (!app.currentJob.outputAvailable) {
        app.outputText = null;
        app.outputBlob = null;
      }
      app.render();
      if (app.currentJob.outputAvailable) {
        await prepareOutput(app);
      }
    } catch (error) {
      if (app.token) app.requestError(error);
    }
  }
  async function startJob(app) {
    if (!canStart(app)) return;
    const { key, estimate } = app.preview;
    const acceptQuotaRisk = estimate.status === "risk";
    if (acceptQuotaRisk && !app.win.confirm(`${estimateAdvice(estimate)}
${app.text("riskConfirm")}`))
      return;
    app.busy = true;
    app.error = "";
    app.render();
    try {
      const query = new URLSearchParams({
        wiki: app.wiki,
        title: app.source.page.title,
        targetWiki: app.target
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
        body: { ...JSON.parse(key), replaceExisting: replace, acceptQuotaRisk }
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
  async function jobAction(app, action) {
    if (!app.currentJob || app.busy) return;
    if (action === "finalize" && (!app.currentJob.canFinalizePartial || !app.win.confirm(app.text("finalizeConfirm"))))
      return;
    app.busy = true;
    app.error = "";
    app.render();
    try {
      const result = await app.api.request(
        `/v1/jobs/${encodeURIComponent(app.currentJob.id)}/${action}`,
        { method: "POST" }
      );
      app.outputBlob = null;
      app.outputText = null;
      app.currentJob = result.job;
      if (ACTIVE.has(result.job.status)) app.activeJob = result.job;
      app.notice = action === "cancel" ? "cancelRequested" : action === "finalize" ? "assembling" : "retrying";
      schedulePoll(app);
    } catch (error) {
      app.requestError(error);
    } finally {
      app.busy = false;
      app.render();
    }
  }

  // src/auth.js
  var SESSION_KEY = "perseus-toolforge-session-v1";
  function clearSession(app) {
    app.token = null;
    app.user = null;
    app.quota = null;
    app.currentJob = null;
    app.activeJob = null;
    app.source = null;
    app.inspectedTarget = null;
    app.selection = null;
    app.target = null;
    app.events = [];
    app.outputText = null;
    app.outputBlob = null;
    app.outputLoading = false;
    app.sourceRequest += 1;
    clearEstimate(app);
    app.sourceLoading = false;
    stopPoll(app);
    try {
      app.win.sessionStorage.removeItem(SESSION_KEY);
    } catch (_) {
    }
    app.render();
  }
  function startLogin(app) {
    if (app.loginPopup) return;
    app.error = "";
    const url = app.api.base + "/auth/login?origin=" + encodeURIComponent(app.win.location.origin) + "&lang=en";
    const popup = app.win.open(url, "perseus-auth", "width=520,height=640");
    if (!popup) {
      app.error = "popup";
      app.render();
      return;
    }
    app.loginPopup = popup;
    app.loginListener = (event) => {
      if (event.origin !== app.api.base || event.source !== popup || !event.data || event.data.type !== "perseus-auth" || typeof event.data.code !== "string")
        return;
      void finishLogin(app, event.data.code);
    };
    app.win.addEventListener("message", app.loginListener);
    app.loginTimer = setTimeout(() => {
      cleanupLogin(app);
      app.notice = "manual";
      app.render();
    }, 12e4);
    app.render();
  }
  function cleanupLogin(app) {
    if (app.loginListener)
      app.win.removeEventListener("message", app.loginListener);
    if (app.loginTimer) clearTimeout(app.loginTimer);
    app.loginListener = null;
    app.loginTimer = null;
    app.loginPopup = null;
  }
  async function finishLogin(app, code) {
    if (app.busy) return;
    app.busy = true;
    app.error = "";
    app.render();
    try {
      const response = await app.api.request("/auth/token", {
        method: "POST",
        body: { code: code.trim() },
        auth: false
      });
      app.token = response.token;
      try {
        app.win.sessionStorage.setItem(SESSION_KEY, app.token);
      } catch (_) {
      }
      if (app.loginPopup && !app.loginPopup.closed) app.loginPopup.close();
      cleanupLogin(app);
      app.notice = "signedIn";
      await app.refresh();
    } catch (error) {
      app.requestError(error);
    } finally {
      app.busy = false;
      app.render();
    }
  }
  async function logout(app) {
    app.busy = true;
    app.render();
    try {
      await app.api.request("/auth/logout", { method: "POST" });
    } catch (_) {
    } finally {
      clearSession(app);
      app.busy = false;
      app.notice = "signedOut";
      app.render();
    }
  }

  // src/source.js
  function canInspect(app) {
    return app.wiki && app.namespace === 0 && app.pageId > 0;
  }
  async function inspectSource(app, target) {
    const requestId = ++app.sourceRequest;
    app.sourceLoading = true;
    app.render();
    try {
      const query = new URLSearchParams({
        wiki: app.wiki,
        title: app.title,
        targetWiki: target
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

  // src/wiki.js
  var TARGETS = { fa: "persian", tg: "tajik" };
  function sourceWikiFromHost(hostname) {
    const match = /^([a-z0-9-]+)\.(?:m\.)?wikipedia\.org$/i.exec(hostname);
    if (!match || ["fa", "tg", "www"].includes(match[1].toLowerCase())) {
      return null;
    }
    return `${match[1].toLowerCase()}wiki`;
  }
  function normalizeTitle(title) {
    return String(title || "").replace(/_/g, " ").trim().toLowerCase();
  }
  function sameSource(job, wiki, title, pageId) {
    if (!job?.source || job.source.wiki !== wiki) return false;
    if (pageId > 0 && job.source.pageId > 0) {
      return job.source.pageId === pageId;
    }
    return normalizeTitle(job.source.title) === normalizeTitle(title);
  }
  function safeEquivalentUrl(raw, target) {
    try {
      const url = new URL(raw);
      if (url.protocol === "https:" && url.hostname === `${target}.wikipedia.org`)
        return url.href;
    } catch (_) {
    }
    return null;
  }

  // src/ui/job.js
  function renderJob(app) {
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
          app.busy || job.status === "cancelling"
        )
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
            app.selection = app.source ? defaultSelection(app.source.sections) : null;
            app.notice = "";
            app.render();
          },
          "perseus-link-button",
          "new-job",
          app.busy
        )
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
      " → ",
      app.text(TARGETS[job.targetWiki])
    );
    box.append(heading);
    box.append(
      make(
        "p",
        "",
        `${stageText(job.stage)} · ${(job.progress / 100).toLocaleString("en", { style: "percent" })}`
      )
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
            job.counts.translatedUnits.toLocaleString("en"),
            job.counts.totalUnits.toLocaleString("en")
          )
        )
      );
    }
    if (job.error) {
      box.append(
        make("p", "perseus-error", `${errorText(job.error)} (${job.error.code})`)
      );
    }
    (job.warnings || []).forEach((warning) => {
      const note = make("details", "perseus-note");
      note.append(make("summary", "", warningText(warning)));
      const raw = make("p", "", warning);
      raw.dir = "auto";
      note.append(raw);
      box.append(note);
    });
  }
  function appendRecovery(app, box, actions, job) {
    const generationOnly = job.counts.totalUnits > 0 && job.counts.translatedUnits === job.counts.totalUnits;
    if (job.canRetry !== false)
      actions.append(
        button(
          generationOnly ? app.text("retryGeneration") : job.counts.translatedUnits ? app.text("retryRemaining") : app.text("retry"),
          () => void jobAction(app, "retry"),
          "perseus-primary",
          "retry",
          app.busy || quotaBlocked(app.quota) && job.counts.translatedUnits < job.counts.totalUnits
        )
      );
    if (job.canFinalizePartial) {
      box.append(
        make(
          "p",
          "perseus-note",
          app.text(generationOnly ? "generationHint" : "retryHint")
        )
      );
      actions.append(
        button(
          app.text("requestDraft"),
          () => void jobAction(app, "finalize"),
          "perseus-button",
          "finalize",
          app.busy
        )
      );
    }
  }
  function appendOutput(app, box, actions, job) {
    box.append(
      make(
        "p",
        job.outputQuality === "complete" ? "perseus-success" : "perseus-note",
        deliveryMessage(job)
      )
    );
    box.append(make("p", "perseus-muted", app.text("ai")));
    if (app.outputText === null) {
      box.append(
        make(
          "p",
          "perseus-muted",
          app.outputLoading ? app.text("preparing") : app.text("outputFailed")
        )
      );
      if (!app.outputLoading) {
        actions.append(
          button(
            app.text("fetchAgain"),
            () => void prepareOutput(app),
            "perseus-button",
            "reload-output"
          )
        );
      }
    } else {
      actions.append(
        button(
          app.text("copy"),
          () => void copyOutput(app),
          "perseus-primary",
          "copy",
          app.busy
        ),
        button(
          app.text("download"),
          () => downloadOutput(app),
          "perseus-button",
          "download",
          app.busy
        )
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
    log.textContent = app.events.length ? app.events.map(
      (event) => new Date(event.createdAt).toLocaleTimeString("en") + " — " + eventText(event)
    ).join("\n") : app.text("noEvents");
    details.append(log);
    if (app.events.length) {
      const diagnostics = make("details");
      const raw = make(
        "pre",
        "perseus-log",
        app.events.map(
          (event) => event.code + " — " + event.message + (event.data ? `
${JSON.stringify(event.data)}` : "")
        ).join("\n")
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

  // src/ui/login.js
  function renderLogin(app) {
    const box = make("section", "perseus-card");
    box.append(
      make("h3", "", app.text("login")),
      make("p", "", app.text("loginHint")),
      button(
        app.text("wikimedia"),
        () => startLogin(app),
        "perseus-primary",
        "login",
        app.busy
      )
    );
    if (app.loginPopup) {
      box.append(make("p", "perseus-muted", app.text("handoff")));
    }
    const field = make("input", "perseus-code");
    field.type = "text";
    field.value = app.panel.querySelector(".perseus-code")?.value || "";
    field.placeholder = app.text("code");
    field.autocomplete = "off";
    field.dir = "ltr";
    field.setAttribute("aria-label", app.text("code"));
    field.dataset.focus = "manual-code";
    box.append(
      field,
      button(
        app.text("submit"),
        () => void finishLogin(app, field.value),
        "perseus-button",
        "submit-code",
        app.busy
      )
    );
    return box;
  }

  // src/ui/estimate.js
  function renderEstimate(app) {
    const state = app.preview;
    const panel = make("div", "perseus-estimate");
    panel.setAttribute("role", "status");
    if (state.error) {
      panel.append(make("p", "perseus-error", errorText(state.error)));
    } else if (!state.estimate) {
      panel.append(make("p", "perseus-muted", app.text("estimating")));
      return panel;
    } else {
      const e = state.estimate;
      const number = (value) => value.toLocaleString("en");
      const cost = (e.estimatedCostMicros / 1e6).toLocaleString("en", {
        maximumFractionDigits: 6
      });
      panel.append(make("strong", "", app.text("estimate", number(e.chunks))));
      const list = make("dl");
      for (const [label, value] of [
        [app.text("usage"), app.text("tokens", number(e.totalTokens))],
        [app.text("cost"), app.text("usd", cost)],
        [app.text("available"), app.text("tokens", number(app.quota.available))],
        [app.text("required"), app.text("tokens", number(e.requiredTokens))],
        [app.text("remaining"), app.text("tokens", number(e.remainingTokens))]
      ]) {
        list.append(make("dt", "", label), make("dd", "", value));
      }
      panel.append(
        list,
        make(
          "p",
          "perseus-muted",
          app.text("rates", number(e.inputTokens), number(e.outputTokens))
        )
      );
      panel.append(
        make(
          "p",
          e.status === "fits" ? "perseus-success" : e.status === "risk" ? "perseus-note" : "perseus-error",
          estimateAdvice(e)
        )
      );
    }
    panel.append(
      button(
        state.reload ? app.text("reload") : app.text("recalculate"),
        () => {
          clearEstimate(app);
          app.error = "";
          if (state.reload) void inspectSource(app, app.target);
          else app.render();
        },
        "perseus-link-button",
        "estimate",
        app.busy
      )
    );
    return panel;
  }

  // src/ui/source.js
  function renderSource(app) {
    const box = make("section", "perseus-card");
    box.append(make("h3", "", app.text("current")));
    if (!canInspect(app)) {
      box.append(make("p", "perseus-note", app.text("mainOnly")));
      return box;
    }
    const sourceTitle = make("p", "perseus-source-title", app.title);
    sourceTitle.dir = "auto";
    box.append(sourceTitle);
    if (app.sourceLoading)
      box.append(make("p", "perseus-muted", app.text("inspecting")));
    if (app.source && !app.source.eligible) {
      const reasons = {
        namespace: app.text("namespace"),
        redirect: app.text("redirect"),
        disambiguation: app.text("disambiguation")
      };
      box.append(
        make(
          "p",
          "perseus-note",
          reasons[app.source.reason] || app.text("unsupported")
        )
      );
      return box;
    }
    if (!app.source || !app.selection) return box;
    box.append(make("p", "perseus-label", app.text("target")));
    const targets = make("div", "perseus-targets");
    Object.keys(TARGETS).forEach((code) => {
      const control = button(
        app.text(TARGETS[code]),
        () => {
          app.target = code;
          app.render();
          void inspectSource(app, code);
        },
        `perseus-target${app.target === code ? " is-selected" : ""}`,
        `target-${code}`,
        app.busy || Boolean(app.activeJob)
      );
      control.setAttribute("aria-pressed", String(app.target === code));
      targets.append(control);
    });
    box.append(targets);
    const equivalentUrl = app.target && app.inspectedTarget === app.target && app.source.targetEquivalent?.found && safeEquivalentUrl(app.source.targetEquivalent.url, app.target);
    if (equivalentUrl) {
      const equivalent = make("p", "perseus-note");
      equivalent.append(app.text("equivalent"));
      const link = make("a", "", app.source.targetEquivalent.title);
      link.href = equivalentUrl;
      link.dir = "auto";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      equivalent.append(link);
      box.append(equivalent);
    }
    box.append(make("p", "perseus-label", app.text("sections")));
    const lead = make("label", "perseus-lead");
    const leadInput = make("input");
    leadInput.type = "checkbox";
    leadInput.checked = app.selection.lead;
    leadInput.disabled = app.busy || Boolean(app.activeJob);
    leadInput.dataset.focus = "lead";
    leadInput.addEventListener("change", () => {
      app.selection.lead = leadInput.checked;
      app.render();
    });
    lead.append(leadInput, make("span", "", app.text("lead")));
    box.append(lead);
    const tree = make("ul", "perseus-tree");
    (app.source.sections || []).forEach((section) => {
      tree.append(renderSection(app, section));
    });
    box.append(tree);
    if (app.preview) box.append(renderEstimate(app));
    if (!hasSelectedContent(app.selection, app.source.sections)) {
      box.append(make("p", "perseus-note", app.text("select")));
    }
    box.append(make("p", "perseus-muted", app.text("disclosure")));
    box.append(
      button(
        app.text("start"),
        () => void startJob(app),
        "perseus-primary perseus-start",
        "start",
        !canStart(app)
      )
    );
    return box;
  }
  function renderSection(app, section) {
    const item = make("li", "perseus-section");
    const row = make("div", "perseus-section-row");
    const label = make("label", "perseus-section-label");
    const input = make("input");
    input.type = "checkbox";
    const state = branchState(app.selection, section);
    input.checked = state.all;
    input.indeterminate = state.some && !state.all;
    input.disabled = app.busy || Boolean(app.activeJob);
    input.dataset.focus = `section-${section.id}`;
    input.addEventListener("change", () => {
      setBranch(app.selection, section, input.checked);
      app.render();
    });
    const sectionTitle = make("span", "", section.title || app.text("untitled"));
    sectionTitle.dir = "auto";
    label.append(input, sectionTitle);
    row.append(label);
    if (section.hasOwnText && section.children?.length) {
      const own = make("label", "perseus-own-text");
      const ownInput = make("input");
      ownInput.type = "checkbox";
      const current = app.selection.sections[section.id];
      ownInput.checked = Boolean(current?.selected && current.ownText);
      ownInput.disabled = app.busy || Boolean(app.activeJob);
      ownInput.dataset.focus = `own-${section.id}`;
      ownInput.addEventListener("change", () => {
        setOwnText(app.selection, section, ownInput.checked);
        app.render();
      });
      own.append(ownInput, make("span", "", app.text("own")));
      row.append(own);
    }
    item.append(row);
    if (section.children?.length) {
      const children = make("ul", "perseus-tree");
      section.children.forEach((child) => {
        children.append(renderSection(app, child));
      });
      item.append(children);
    }
    return item;
  }

  // src/ui/panel.js
  function renderPanel(app) {
    if (!app.panel || !app.open) return;
    app.root.lang = app.panel.lang = "en";
    app.root.dir = app.panel.dir = "ltr";
    app.panel.setAttribute("aria-label", app.text("panel"));
    const scrollTop = app.panel.querySelector(".perseus-body")?.scrollTop || 0;
    const active = document.activeElement;
    const focusKey = app.panel.contains(active) && active.dataset?.focus;
    const oldLog = app.panel.querySelector(".perseus-log");
    const logScroll = oldLog?.scrollTop;
    if (!app.panel.querySelector(".perseus-header")) {
      const header = make("div", "perseus-header");
      const title = make("h2", "", "Perseus");
      const close = button(
        app.text("close"),
        () => app.toggle(false),
        "perseus-close",
        "close"
      );
      header.append(title, close);
      app.panel.prepend(header);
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
      if (app.activeJob && !sameSource(app.activeJob, app.wiki, app.title, app.pageId)) {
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
        app.panel.querySelectorAll("[data-focus]")
      ).find((node) => node.dataset.focus === focusKey);
      if (candidate) candidate.focus({ preventScroll: true });
    }
    const newLog = app.panel.querySelector(".perseus-log");
    if (newLog && logScroll != null) newLog.scrollTop = logScroll;
  }
  function appendNotices(app, body) {
    if (app.notice)
      body.append(make("p", "perseus-notice", app.text(app.notice)));
    if (app.error) {
      const error = make(
        "p",
        "perseus-error",
        typeof app.error === "string" ? app.text(app.error) : errorText(app.error) + (app.error.requestId ? ` ${app.text("request", app.error.requestId)}` : "")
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
        app.user ? app.text("account", app.user.username) : app.text("connected")
      ),
      button(
        app.text("logout"),
        () => void logout(app),
        "perseus-link-button",
        "logout",
        app.busy
      )
    );
    body.append(account);
    if (app.quota) {
      body.append(make("p", "perseus-muted", quotaMessage(app.quota)));
      if (quotaBlocked(app.quota)) {
        body.append(
          button(
            app.text("checkQuota"),
            () => void app.refresh(),
            "perseus-link-button",
            "quota",
            app.busy || app.loading
          )
        );
      }
    }
  }

  // src/controller.js
  var Gadget = class {
    constructor(win) {
      this.win = win;
      this.mw = win.mw;
      this.wiki = sourceWikiFromHost(win.location.hostname);
      this.title = String(this.mw.config.get("wgPageName") || "").replace(
        /_/g,
        " "
      );
      this.pageId = Number(this.mw.config.get("wgArticleId") || 0);
      this.namespace = Number(this.mw.config.get("wgNamespaceNumber"));
      this.token = null;
      try {
        this.token = win.sessionStorage.getItem(SESSION_KEY);
      } catch (_) {
      }
      this.api = new Api(
        win.PerseusGadgetConfig?.apiBaseUrl,
        () => this.token,
        () => {
          clearSession(this);
          this.notice = "INVALID_SESSION";
          this.render();
        }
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
      return msg(key, ...args);
    }
    mount() {
      this.root = make("div", "perseus-root");
      this.root.id = "perseus-gadget-root";
      this.launcher = button(
        "✦ Perseus",
        () => this.toggle(),
        "perseus-launcher",
        "launcher"
      );
      this.launcher.setAttribute("aria-controls", "perseus-gadget-panel");
      this.launcher.setAttribute("aria-expanded", "false");
      this.panel = make("aside", "perseus-panel");
      this.panel.id = "perseus-gadget-panel";
      this.root.lang = "en";
      this.root.dir = "ltr";
      this.panel.hidden = true;
      this.root.append(this.launcher, this.panel);
      document.body.appendChild(this.root);
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && this.open) this.toggle(false);
      });
    }
    toggle(value) {
      this.open = value === void 0 ? !this.open : value;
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
        const token = this.token;
        const me = await this.api.request("/v1/me");
        if (token !== this.token) return;
        this.user = me.user;
        this.quota = me.quota || null;
        this.render();
        this.activeJob = me.activeJob;
        if (me.activeJob) {
          setJob(this, me.activeJob);
        } else {
          const recent = await this.api.request("/v1/jobs");
          this.recentJobs = recent.jobs || [];
          const restored = this.recentJobs.find(
            (job) => sameSource(job, this.wiki, this.title, this.pageId) && !["expired", "superseded", "cancelled"].includes(job.status)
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
  };

  // src/index.js
  if (typeof window !== "undefined" && window.mw && window.document) {
    if (sourceWikiFromHost(window.location.hostname) && !document.getElementById("perseus-gadget-root")) {
      window.mw.loader.using(["mediawiki.util"]).then(
        () => {
          if (document.getElementById("perseus-gadget-root")) return;
          try {
            new Gadget(window).mount();
          } catch (error) {
            window.mw.log.error("Perseus Gadget could not start", error);
          }
        },
        (error) => {
          window.mw.log.error("Perseus Gadget dependency failed", error);
        }
      );
    }
  }
})();
