import { clearEstimate } from "../estimates.js";
import { errorText, estimateAdvice } from "../i18n/format.js";
import { inspectSource } from "../source.js";
import { button, make } from "./dom.js";

export function renderEstimate(app) {
  const state = app.preview;
  const panel = make("div", "perseus-estimate");
  panel.setAttribute("role", "status");
  if (state.error) {
    panel.append(make("p", "perseus-error", errorText(state.error, app.lang)));
  } else if (!state.estimate) {
    panel.append(make("p", "perseus-muted", app.text("estimating")));
    return panel;
  } else {
    const e = state.estimate;
    const number = (value) => value.toLocaleString(app.lang);
    const cost = (e.estimatedCostMicros / 1000000).toLocaleString(app.lang, {
      maximumFractionDigits: 6,
    });
    panel.append(make("strong", "", app.text("estimate", number(e.chunks))));
    const list = make("dl");
    for (const [label, value] of [
      [app.text("usage"), app.text("tokens", number(e.totalTokens))],
      [app.text("cost"), app.text("usd", cost)],
      [app.text("available"), app.text("tokens", number(app.quota.available))],
      [app.text("required"), app.text("tokens", number(e.requiredTokens))],
      [app.text("remaining"), app.text("tokens", number(e.remainingTokens))],
    ]) {
      list.append(make("dt", "", label), make("dd", "", value));
    }
    panel.append(
      list,
      make(
        "p",
        "perseus-muted",
        app.text("rates", number(e.inputTokens), number(e.outputTokens)),
      ),
    );
    panel.append(
      make(
        "p",
        e.status === "fits"
          ? "perseus-success"
          : e.status === "risk"
            ? "perseus-note"
            : "perseus-error",
        estimateAdvice(e, app.lang),
      ),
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
      app.busy,
    ),
  );
  return panel;
}
