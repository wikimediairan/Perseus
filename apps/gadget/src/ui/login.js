import { finishLogin, startLogin } from "../auth.js";
import { button, make } from "./dom.js";

export function renderLogin(app) {
  const box = make("section", "perseus-card");
  box.append(
    make("h3", "", app.text("login")),
    make("p", "", app.text("loginHint")),
    button(
      app.text("wikimedia"),
      () => startLogin(app),
      "perseus-primary",
      "login",
      app.busy,
    ),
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
      app.busy,
    ),
  );
  return box;
}
