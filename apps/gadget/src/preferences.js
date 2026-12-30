import { supported } from "./i18n/messages.js";

const LANG_KEY = "perseus-interface-language-v1";

function cacheLanguage(app, lang) {
  app.lang = lang;
  try {
    app.win.localStorage.setItem(LANG_KEY, lang);
    app.storageError = false;
  } catch (_) {
    app.storageError = true;
  }
}

export function changeLanguage(app, lang) {
  if (!supported(lang)) return;
  app.explicitLanguage = true;
  app.languageRevision++;
  cacheLanguage(app, lang);
  if (!app.user) app.awaitingAccount = true;
  if (app.user) saveLanguage(app);
  app.render();
}

function saveLanguage(app) {
  const lang = app.lang,
    userId = app.user.id,
    revision = app.languageRevision;
  app.syncError = false;
  app.savingLanguage = true;
  const current = () =>
    app.user?.id === userId && app.languageRevision === revision;
  // A reload can interrupt the write. Only replay it for the same account.
  const pendingKey = `${LANG_KEY}-pending-${userId}`;
  try {
    app.win.localStorage.setItem(pendingKey, lang);
  } catch (_) {}
  app.languageWrite = app.languageWrite.then(async () => {
    if (!current()) return;
    try {
      await app.api.request("/v1/me/language", {
        method: "POST",
        body: { language: lang },
        keepalive: true,
      });
      try {
        if (app.win.localStorage.getItem(pendingKey) === lang)
          app.win.localStorage.removeItem(pendingKey);
      } catch (_) {}
    } catch (_) {
      if (current()) app.syncError = true;
    } finally {
      if (current()) {
        app.savingLanguage = false;
        app.render();
      }
    }
  });
  return app.languageWrite;
}

export function initializeLanguage(app) {
  app.lang = "fa";
  app.languageRevision = 0;
  app.languageWrite = Promise.resolve();
  try {
    const saved = app.win.localStorage.getItem(LANG_KEY);
    if (supported(saved)) {
      app.lang = saved;
      app.explicitLanguage = true;
    }
  } catch (_) {}
}

// An account read may finish after a newer selection or a pending local write.
export function restoreLanguage(app, user, revision, canLoad) {
  if (app.awaitingAccount) {
    app.awaitingAccount = false;
    saveLanguage(app);
  } else if (
    canLoad &&
    revision === app.languageRevision &&
    !app.savingLanguage
  ) {
    let pending;
    try {
      pending = app.win.localStorage.getItem(`${LANG_KEY}-pending-${user.id}`);
    } catch (_) {}
    if (supported(pending)) {
      cacheLanguage(app, pending);
      saveLanguage(app);
    } else if (supported(user.language)) cacheLanguage(app, user.language);
    else if (user.language === null && app.explicitLanguage) saveLanguage(app);
  }
}
