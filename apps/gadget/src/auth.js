import { clearEstimate } from "./estimates.js";
import { stopPoll } from "./jobs.js";

export const SESSION_KEY = "perseus-toolforge-session-v1";

export function clearSession(app) {
  app.token = null;
  app.languageRevision++;
  app.savingLanguage = app.syncError = app.awaitingAccount = false;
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
  } catch (_) {}
  app.render();
}

export function startLogin(app) {
  if (app.loginPopup) return;
  app.error = "";
  const url =
    app.api.base +
    "/auth/login?origin=" +
    encodeURIComponent(app.win.location.origin) +
    "&lang=" +
    app.lang;
  const popup = app.win.open(url, "perseus-auth", "width=520,height=640");
  if (!popup) {
    app.error = "popup";
    app.render();
    return;
  }
  app.loginPopup = popup;
  app.loginListener = (event) => {
    if (
      event.origin !== app.api.base ||
      event.source !== popup ||
      !event.data ||
      event.data.type !== "perseus-auth" ||
      typeof event.data.code !== "string"
    )
      return;
    void finishLogin(app, event.data.code);
  };
  app.win.addEventListener("message", app.loginListener);
  app.loginTimer = setTimeout(() => {
    cleanupLogin(app);
    app.notice = "manual";
    app.render();
  }, 120000);
  app.render();
}

export function cleanupLogin(app) {
  if (app.loginListener)
    app.win.removeEventListener("message", app.loginListener);
  if (app.loginTimer) clearTimeout(app.loginTimer);
  app.loginListener = null;
  app.loginTimer = null;
  app.loginPopup = null;
}

export async function finishLogin(app, code) {
  if (app.busy) return;
  app.busy = true;
  app.error = "";
  app.render();
  try {
    const response = await app.api.request("/auth/token", {
      method: "POST",
      body: { code: code.trim() },
      auth: false,
    });
    app.token = response.token;
    try {
      app.win.sessionStorage.setItem(SESSION_KEY, app.token);
    } catch (_) {}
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

export async function logout(app) {
  app.busy = true;
  app.render();
  try {
    await app.api.request("/auth/logout", { method: "POST" });
  } catch (_) {
    // Local session removal still wins if the server is unavailable.
  } finally {
    clearSession(app);
    app.busy = false;
    app.notice = "signedOut";
    app.render();
  }
}
